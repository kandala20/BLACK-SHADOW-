import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import config from '../config.js';
import { attachMessageHandler } from './handler.js';
import { getPairingReconnectPlan } from './pairing-reconnect.js';
import { getSocket, setSocket } from './store.js';
import { isValidPhone, normalizePhone, sleep } from './utils.js';

const logger = pino({ level: 'silent' });
const sessions = new Map();
const pairingRequests = new Map();
const pairingConnections = new Map();
const requestCounts = new Map();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const PHONE_REQUEST_LIMIT = 3;
const IP_REQUEST_LIMIT = 10;
const MAX_ACTIVE_REQUESTS = 5;

function safeTokenMatch(expected, actual) {
  const expectedBuffer = Buffer.from(expected || '');
  const actualBuffer = Buffer.from(actual || '');
  return expectedBuffer.length === actualBuffer.length &&
    expectedBuffer.length === 64 &&
    timingSafeEqual(expectedBuffer, actualBuffer);
}

function incrementRequestCount(key, now) {
  const current = requestCounts.get(key);
  const timestamps = (current || []).filter((timestamp) => now - timestamp < RATE_WINDOW_MS);
  if (timestamps.length >= (key.startsWith('ip:') ? IP_REQUEST_LIMIT : PHONE_REQUEST_LIMIT)) {
    requestCounts.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  requestCounts.set(key, timestamps);
  return true;
}

export function createPairingRequest(rawPhone, ipAddress = 'unknown') {
  const phone = normalizePhone(rawPhone);
  if (!isValidPhone(phone)) throw new Error('INVALID_PHONE');

  const activeRequests = [...pairingRequests.values()].filter(
    (request) => request.status === 'pending' || request.status === 'code_ready',
  ).length;
  if (activeRequests >= MAX_ACTIVE_REQUESTS) throw new Error('SERVICE_BUSY');

  const now = Date.now();
  if (!incrementRequestCount(`ip:${ipAddress}`, now)) throw new Error('IP_RATE_LIMIT');
  if (!incrementRequestCount(`phone:${phone}`, now)) throw new Error('PHONE_RATE_LIMIT');

  const id = randomUUID();
  const token = randomBytes(32).toString('hex');
  const request = {
    id,
    token,
    phone,
    status: 'pending',
    code: null,
    error: null,
    createdAt: now,
  };
  pairingRequests.set(id, request);

  requestPairingCode(phone, id, { attempts: 2 })
    .then(({ code }) => {
      if (request.status === 'pending') {
        request.status = 'code_ready';
        request.code = code;
      }
    })
    .catch((error) => {
      request.status = 'failed';
      console.error('[pairing] pairing code request failed:', error?.message || 'Unknown error');
      request.error =
        error?.message === 'INVALID_PHONE'
          ? 'That phone number is not valid. Use the full international format.'
          : 'WhatsApp refused the pairing request. Try again in a few minutes.';
    });

  return { id, token };
}

export function getPairingRequest(id, token) {
  const request = pairingRequests.get(String(id));
  if (!request || !safeTokenMatch(request.token, token)) return null;
  return {
    id: request.id,
    phone: request.phone,
    status: request.status,
    code: request.status === 'code_ready' || request.status === 'paired' ? request.code : null,
    error: request.error,
  };
}

/**
 * The `qr` event is the only reliable "socket is ready" signal: it fires after
 * the Noise handshake finishes and WhatsApp is waiting for authentication.
 * Calling requestPairingCode() before that closes the socket with 401.
 */
export function waitForQr(sock, timeoutMs = 30000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    sock.ev.on('connection.update', (update) => {
      if (update.qr) finish(update.qr);
      else if (update.connection === 'open') finish('open');
      else if (update.connection === 'close') finish(null);
    });
  });
}

/** Kept for callers that only need to know the socket is usable. */
export async function waitForSocketReady(sock, timeoutMs = 30000) {
  const signal = await waitForQr(sock, timeoutMs);
  return Boolean(signal);
}

/** Retries the code request — WhatsApp occasionally drops the first attempt. */
export async function requestCodeWithRetry(sock, phone, attempts = 3, gapMs = 2000) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const code = await sock.requestPairingCode(phone);
      if (code) return code;
    } catch (err) {
      lastError = err;
    }
    if (attempt < attempts) await sleep(gapMs);
  }
  throw lastError ?? new Error('PAIRING_CODE_UNAVAILABLE');
}

function closeSocket(sock) {
  try {
    sock?.end?.(undefined);
  } catch {
    try {
      sock?.ws?.close();
    } catch {
      /* already closed */
    }
  }
}

async function resolveVersion() {
  try {
    const { version } = await fetchLatestBaileysVersion();
    return version;
  } catch {
    return undefined;
  }
}

export async function findLatestPairedSession(rootDir = config.sessionDir) {
  const pairRoot = path.join(rootDir, 'pair');
  let entries;
  try {
    entries = await fs.promises.readdir(pairRoot, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const sessions = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(pairRoot, entry.name);
    try {
      const creds = JSON.parse(await fs.promises.readFile(path.join(directory, 'creds.json'), 'utf8'));
      if (creds.registered) {
        const stats = await fs.promises.stat(path.join(directory, 'creds.json'));
        sessions.push({ directory, modifiedAt: stats.mtimeMs });
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
  }
  sessions.sort((left, right) => right.modifiedAt - left.modifiedAt);
  return sessions[0]?.directory || null;
}

async function openPairingSocket(phone, requestId, dir, pairingConnection) {
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const version = await resolveVersion();

  const sock = makeWASocket({
    ...(version ? { version } : {}),
    logger,
    printQRInTerminal: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
  });

  pairingConnection.sock = sock;
  attachMessageHandler(sock);
  sock.ev.on('creds.update', saveCreds);

  // Registered BEFORE the code request so a fast link is never missed.
  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect } = update;
    if (pairingConnection.finished || pairingConnection.sock !== sock) return;

    if (connection === 'open' && !pairingConnection.linked) {
      pairingConnection.linked = true;
      clearTimeout(pairingConnection.reconnectTimer);
      try {
        await markPaired(requestId);
        const previousSocket = getSocket();
        setSocket(sock);
        if (previousSocket && previousSocket !== sock) closeSocket(previousSocket);
        process.emit('pairing:linked', sock);
      } catch {
        await markFailed(requestId, 'Linked, but the pairing status could not be updated.');
      }
      sessions.delete(requestId);
      pairingConnections.delete(requestId);
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const request = pairingRequests.get(requestId);
      if (request?.status === 'paired' && getSocket() === sock) {
        process.emit('pairing:disconnected');
        return;
      }

      const reconnect = getPairingReconnectPlan(statusCode, pairingConnection.reconnects);
      if (reconnect.action === 'reconnect') {
        pairingConnection.reconnects += 1;
        console.log(`[pairing] WhatsApp requested a pairing restart; reconnecting in ${reconnect.delayMs}ms.`);
        pairingConnection.reconnectTimer = setTimeout(() => {
          openPairingSocket(phone, requestId, dir, pairingConnection).catch((error) => {
            failPairingConnection(
              requestId,
              dir,
              pairingConnection,
              `Could not resume the pairing connection: ${error.message}`,
            );
          });
        }, reconnect.delayMs);
      } else if (pairingConnection.codeIssued || request?.status === 'code_ready') {
        const message = statusCode === DisconnectReason.loggedOut
          ? 'WhatsApp logged out before linking finished. Request a new code.'
          : 'WhatsApp closed the pairing connection. Request a fresh code and link it immediately.';
        await failPairingConnection(requestId, dir, pairingConnection, message);
      }
    }
  });
  return sock;
}

async function failPairingConnection(requestId, dir, pairingConnection, message) {
  if (pairingConnection.finished) return;
  pairingConnection.finished = true;
  clearTimeout(pairingConnection.reconnectTimer);
  closeSocket(pairingConnection.sock);
  sessions.delete(requestId);
  pairingConnections.delete(requestId);
  await markFailed(requestId, message);
  fs.rmSync(dir, { recursive: true, force: true });
}

/** One code per session; 515 reconnects reuse the same credentials and code. */
async function openAndRequest(phone, requestId) {
  const dir = path.join(config.sessionDir, 'pair', requestId);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const pairingConnection = {
    sock: null,
    reconnectTimer: null,
    reconnects: 0,
    createdAt: Date.now(),
    codeIssued: false,
    linked: false,
    finished: false,
  };
  pairingConnections.set(requestId, pairingConnection);

  try {
    const sock = await openPairingSocket(phone, requestId, dir, pairingConnection);
    const signal = await waitForQr(sock);
    if (!signal) throw new Error('SOCKET_NOT_READY');

    const code = await requestCodeWithRetry(sock, phone);
    pairingConnection.codeIssued = true;
    const request = pairingRequests.get(requestId);
    if (request?.status === 'pending') {
      request.status = 'code_ready';
      request.code = code;
    }

    if (!pairingConnection.finished && !pairingConnection.linked) {
      sessions.set(requestId, {
        sock: pairingConnection.sock,
        phone,
        dir,
        code,
        createdAt: Date.now(),
      });
    }
    return { code, phone };
  } catch (err) {
    pairingConnection.finished = true;
    clearTimeout(pairingConnection.reconnectTimer);
    closeSocket(pairingConnection.sock);
    sessions.delete(requestId);
    pairingConnections.delete(requestId);
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
}

/**
 * Opens a dedicated Baileys socket for one phone number and asks WhatsApp for
 * an 8-digit pairing code. The socket stays alive so the link can complete.
 */
export async function requestPairingCode(rawPhone, requestId, { attempts = 3 } = {}) {
  const phone = normalizePhone(rawPhone);
  if (!isValidPhone(phone)) {
    throw new Error('INVALID_PHONE');
  }

  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await openAndRequest(phone, requestId);
    } catch (err) {
      lastError = err;
      if (attempt < attempts) await sleep(3000);
    }
  }
  throw lastError ?? new Error('PAIRING_CODE_UNAVAILABLE');
}

async function markPaired(requestId) {
  const request = pairingRequests.get(requestId);
  if (request) request.status = 'paired';
}

async function markFailed(requestId, message) {
  const request = pairingRequests.get(requestId);
  if (request) {
    request.status = 'failed';
    request.error = message;
  }
}

/** Closes sockets whose code was never used, so the process does not leak. */
function sweepSessions() {
  const ttlMs = config.pairingTtlMinutes * 60 * 1000;
  const now = Date.now();
  for (const [requestId, connection] of pairingConnections) {
    if (now - connection.createdAt < ttlMs) continue;
    connection.finished = true;
    clearTimeout(connection.reconnectTimer);
    closeSocket(connection.sock);
    fs.rmSync(path.join(config.sessionDir, 'pair', requestId), { recursive: true, force: true });
    sessions.delete(requestId);
    pairingConnections.delete(requestId);
    void markFailed(requestId, 'The pairing code expired before it was used.');
  }

  for (const [requestId, request] of pairingRequests) {
    if (now - request.createdAt > ttlMs) pairingRequests.delete(requestId);
  }
  for (const [key, timestamps] of requestCounts) {
    const active = timestamps.filter((timestamp) => now - timestamp < RATE_WINDOW_MS);
    if (active.length) requestCounts.set(key, active);
    else requestCounts.delete(key);
  }
}

export function startPairingCleanup() {
  sweepSessions();
  setInterval(sweepSessions, 30_000);
  console.log('[pairing] local pairing service ready');
}

export async function waitForSession(requestId, timeoutMs = 120000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const entry = sessions.get(requestId);
    if (!entry) return null;
    if (entry.sock?.authState?.creds?.registered) return entry;
    await sleep(2000);
  }
  return null;
}

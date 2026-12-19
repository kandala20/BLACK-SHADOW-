import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import config from './config.js';
import { attachMessageHandler } from './lib/handler.js';
import {
  findLatestPairedSession,
  requestCodeWithRetry,
  startPairingCleanup,
} from './lib/pairing.js';
import { startTelegramBot } from './lib/telegram.js';
import { startPortalServer } from './portal/server.js';
import { getSocket, initializeStore, setSocket } from './lib/store.js';
import { jidToNumber } from './lib/utils.js';
import { getBotReconnectPlan } from './lib/pairing-reconnect.js';
import { clearBaileysAuthFiles } from './lib/auth-state.js';
import { commandCount, reloadCommandModules } from './commands/index.js';

const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });
const wantsPairFlag = process.argv.includes('--pair');
const usePairingCode = Boolean(config.pairPhone);

// FIX 1: codeRequested is OUTSIDE start() so it does not reset to false on every restart
let codeRequested = false;
let isConnected = false;
let reconnectTimer = null;
let expiredCodeRetries = 0;
let reconnectAttempts = 0;
let sessionDirOverride = null;

async function resolveVersion() {
  try {
    const { version } = await fetchLatestBaileysVersion();
    return version;
  } catch {
    return undefined;
  }
}

async function start() {
  const sessionDir = sessionDirOverride || await findLatestPairedSession() || config.sessionDir;
  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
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
    markOnlineOnConnect: true,
    generateHighQualityLinkPreview: true,
  });

  let hasRegisteredCredentials = state.creds.registered;
  setSocket(sock);
  sock.ev.on('creds.update', async () => {
    hasRegisteredCredentials = state.creds.registered;
    await saveCreds();
  });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    // `qr` fires once the Noise handshake is done and WhatsApp awaits auth.
    // That is the only safe moment to ask for a pairing code.
    if (qr) {
      if (usePairingCode) {
        if (!codeRequested) {
          codeRequested = true;
          try {
            const code = await requestCodeWithRetry(sock, config.pairPhone);
            console.log('');
            console.log('==============================================');
            console.log(` PAIRING CODE for ${config.pairPhone}: ${code}`);
            console.log('==============================================');
            console.log(' WhatsApp > Linked devices > Link with phone number');
            console.log(' Enter the code above within 60 seconds.');
            console.log('');
          } catch (err) {
            console.error('Pairing code request failed:', err?.message);
            console.error('Restart with a fresh session folder, or unset PAIR_PHONE to use the QR code.');
            // If it fails, allow retry after 30 seconds
            setTimeout(() => { codeRequested = false; }, 30000);
          }
        }
      } else {
        console.log('');
        console.log(' Scan this QR in WhatsApp > Linked devices > Link a device');
        console.log('');
        qrcode.generate(qr, { small: true });
      }
    }

    if (connection === 'open') {
      isConnected = true;
      codeRequested = false; // Connected, reset for next time
      expiredCodeRetries = 0;
      reconnectAttempts = 0;
      sessionDirOverride = null;
      console.log('STATUS: ONLINE');
      console.log(`OWNER: ${config.ownerName}`);
      console.log(`MODE: ${config.mode.toUpperCase()}`);
      console.log('SYSTEM: FULLY OPERATIONAL');
      console.log(`[${config.botName}] connected as ${jidToNumber(sock.user?.id)}`);
    }

    if (connection === 'close') {
      if (getSocket() !== sock) return;
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      isConnected = false;
      console.log(`[${config.botName}] connection closed (${statusCode ?? 'unknown'})`);

      const reconnectPlan = getBotReconnectPlan(
        statusCode,
        codeRequested,
        expiredCodeRetries,
        reconnectAttempts,
        hasRegisteredCredentials,
      );
      if (reconnectPlan.action === 'stop') {
        console.log('Session logged out. Delete the session folder and pair again.');
        codeRequested = false;
        isConnected = false;
        return;
      }

      if (reconnectPlan.action === 'refresh-pairing') {
        console.log('Unregistered pairing expired; resetting WhatsApp auth files and showing a fresh pairing method...');
        await clearBaileysAuthFiles(config.sessionDir);
        expiredCodeRetries += 1;
        codeRequested = false;
        sessionDirOverride = config.sessionDir;
      } else if (codeRequested) {
        console.log(
          statusCode === DisconnectReason.restartRequired
            ? 'WhatsApp requested the normal pairing restart; reconnecting without changing the displayed code...'
            : 'Pairing code is still active; reconnecting without requesting a new code...',
        );
      }
      reconnectAttempts += 1;
      scheduleReconnect(reconnectPlan.delayMs, `WhatsApp disconnected (${statusCode ?? 'unknown'})`);
    }
  });

  attachMessageHandler(sock);

  sock.ev.on('call', async (calls) => {
    for (const call of calls) {
      if (call.status === 'offer') {
        await sock.rejectCall(call.id, call.from).catch(() => {});
      }
    }
  });

  return sock;
}

function scheduleReconnect(delayMs, reason) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  console.log(`[reconnect] ${reason}; retrying in ${delayMs}ms.`);
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    try {
      await start();
    } catch (error) {
      reconnectAttempts += 1;
      console.error('[reconnect] startup failed:', error?.message);
      const retryPlan = getBotReconnectPlan(
        undefined,
        codeRequested,
        expiredCodeRetries,
        reconnectAttempts,
        true,
      );
      scheduleReconnect(retryPlan.delayMs, 'startup retry');
    }
  }, delayMs);
}

process.on('pairing:linked', (sock) => {
  setSocket(sock);
  isConnected = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  console.log('STATUS: ONLINE');
  console.log(`OWNER: ${config.ownerName}`);
  console.log(`MODE: ${config.mode.toUpperCase()}`);
  console.log('SYSTEM: FULLY OPERATIONAL');
  console.log(`[${config.botName}] linked from web pairing portal`);
});

process.on('pairing:disconnected', () => {
  isConnected = false;
  reconnectAttempts += 1;
  const retryPlan = getBotReconnectPlan(
    undefined,
    false,
    expiredCodeRetries,
    reconnectAttempts,
    true,
  );
  scheduleReconnect(retryPlan.delayMs, 'active WhatsApp socket disconnected');
});

if (wantsPairFlag && !config.pairPhone) {
  console.error('Missing PAIR_PHONE.');
  console.error('Usage: PAIR_PHONE=254712345678 npm run pair');
  process.exit(1);
}

initializeStore();
await reloadCommandModules();

console.log('╔════════════════════════════╗');
console.log(` ${config.ownerName}`);
console.log(` ${config.botName}`);
console.log('╚════════════════════════════╝');
console.log('STATUS: CONNECTING');
console.log('SYSTEM: INITIALIZING');
console.log('PLUGINS: LOADING TRUSTED COMMAND MODULES');
console.log(`COMMANDS: ${commandCount} REGISTERED`);
console.log(`DATABASE: ${config.sessionDir}`);
console.log(`Starting ${config.botName} ${config.version} on ${config.platform}`);
console.log(
  usePairingCode
    ? `Link method: pairing code for ${config.pairPhone}`
    : 'Link method: QR code (set PAIR_PHONE to use a pairing code instead)',
);

start().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});

startPairingCleanup();
startTelegramBot();
startPortalServer();

process.on('uncaughtException', (err) => console.error('uncaughtException:', err?.message));
process.on('unhandledRejection', (err) => console.error('unhandledRejection:', err?.message));

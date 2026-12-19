import { DisconnectReason } from '@whiskeysockets/baileys';

const MAX_PAIRING_RECONNECTS = 5;
const MAX_EXPIRED_CODE_RETRIES = 3;

export function getPairingReconnectPlan(statusCode, reconnectCount = 0) {
  if (statusCode === DisconnectReason.loggedOut) return { action: 'fail' };
  if (statusCode === DisconnectReason.restartRequired) {
    if (reconnectCount >= MAX_PAIRING_RECONNECTS) return { action: 'fail' };
    return {
      action: 'reconnect',
      delayMs: Math.min(1000 * (2 ** reconnectCount), 8000),
    };
  }
  return { action: 'fail' };
}

export function getBotReconnectPlan(
  statusCode,
  pairingCodeRequested,
  expiredCodeRetries = 0,
  reconnectAttempts = 0,
  hasRegisteredCredentials = true,
) {
  if (statusCode === DisconnectReason.loggedOut) {
    if (!hasRegisteredCredentials && expiredCodeRetries < MAX_EXPIRED_CODE_RETRIES) {
      return { action: 'refresh-pairing', delayMs: 3000 };
    }
    return { action: 'stop' };
  }
  if (pairingCodeRequested) {
    return {
      action: 'reconnect',
      delayMs: statusCode === DisconnectReason.restartRequired ? 1000 : 3000,
    };
  }
  return {
    action: 'reconnect',
    delayMs: Math.min(3000 * (2 ** reconnectAttempts), 60000),
  };
}

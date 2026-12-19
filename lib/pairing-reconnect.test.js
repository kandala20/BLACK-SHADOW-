import test from 'node:test';
import assert from 'node:assert/strict';
import { DisconnectReason } from '@whiskeysockets/baileys';
import { getBotReconnectPlan, getPairingReconnectPlan } from './pairing-reconnect.js';

test('restarts promptly after Baileys 515 without discarding the active pairing code', () => {
  assert.deepEqual(getBotReconnectPlan(DisconnectReason.restartRequired, true), {
    action: 'reconnect',
    delayMs: 1000,
  });
  assert.deepEqual(getPairingReconnectPlan(DisconnectReason.restartRequired), {
    action: 'reconnect',
    delayMs: 1000,
  });
  assert.deepEqual(getPairingReconnectPlan(DisconnectReason.restartRequired, 2), {
    action: 'reconnect',
    delayMs: 4000,
  });
});

test('refreshes expired pairing codes but stops after repeated failures or logout', () => {
  assert.deepEqual(getBotReconnectPlan(DisconnectReason.loggedOut, false), { action: 'stop' });
  assert.deepEqual(getBotReconnectPlan(DisconnectReason.loggedOut, true), {
    action: 'fresh-code',
    delayMs: 3000,
  });
  assert.deepEqual(getBotReconnectPlan(DisconnectReason.loggedOut, true, 3), {
    action: 'stop',
  });
  assert.deepEqual(getPairingReconnectPlan(DisconnectReason.loggedOut), { action: 'fail' });
  assert.deepEqual(getPairingReconnectPlan(DisconnectReason.restartRequired, 5), {
    action: 'fail',
  });
});

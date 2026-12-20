import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  addCustomCommand,
  getBroadcastOptIns,
  getEconomyAccount,
  updateEconomyAccount,
  listCustomCommands,
  getGroupSettings,
  getSettings,
  initializeStore,
  setBroadcastOptIn,
  setGroupSetting,
  setSetting,
} from './store.js';

test('persists settings, group protections, and opt-ins across store initialization', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'bot-state-test-'));
  const file = path.join(directory, 'state.json');
  try {
    initializeStore(file);
    setSetting('menuTheme', 'cyber');
    setGroupSetting('test@g.us', 'antilink', true);
    setBroadcastOptIn('user@s.whatsapp.net', true);
    addCustomCommand('greeting', 'Hello');
    updateEconomyAccount('254700000001@s.whatsapp.net', { balance: 640 });

    initializeStore(file);
    assert.equal(getSettings().menuTheme, 'cyber');
    assert.equal(getGroupSettings('test@g.us').antilink, true);
    assert.deepEqual(getBroadcastOptIns(), ['user@s.whatsapp.net']);
    assert.equal(listCustomCommands().greeting.response, 'Hello');
    assert.equal(getEconomyAccount('254700000001@s.whatsapp.net').balance, 640);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { installPlugin, initializeStore, deletePlugin } from '../lib/store.js';
import { registry, reloadCommandModules, resolve } from './index.js';

test('registers and removes persisted response-only plugin commands without executing code', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'plugin-registry-test-'));
  try {
    initializeStore(path.join(directory, 'state.json'));
    installPlugin({
      name: 'test-plugin',
      description: 'Test responses',
      installedAt: new Date().toISOString(),
      commands: [{
        name: 'greettest',
        description: 'Return a greeting',
        response: 'Hello, {user}!',
        aliases: ['greet-test'],
      }],
    });
    await reloadCommandModules();
    assert.equal(resolve('greet-test'), registry.greettest);
    const sent = [];
    await registry.greettest.run({
      sender: '12345@s.whatsapp.net',
      reply: async (text) => sent.push(text),
    });
    assert.deepEqual(sent, ['Hello, @12345!']);

    deletePlugin('test-plugin');
    await reloadCommandModules();
    assert.equal(resolve('greettest'), null);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

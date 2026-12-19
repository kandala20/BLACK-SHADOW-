import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { clearBaileysAuthFiles } from './auth-state.js';

test('clears only root Baileys authentication files when refreshing an expired code', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'auth-state-test-'));
  try {
    await mkdir(path.join(directory, 'pair'), { recursive: true });
    await writeFile(path.join(directory, 'creds.json'), '{}');
    await writeFile(path.join(directory, 'pre-key-1.json'), '{}');
    await writeFile(path.join(directory, 'session-1.json'), '{}');
    await writeFile(path.join(directory, 'bot-state.json'), '{"settings":{}}');
    await writeFile(path.join(directory, 'menu-image.png'), 'image');
    await writeFile(path.join(directory, 'pair', 'creds.json'), '{"registered":true}');

    await clearBaileysAuthFiles(directory);

    await assert.rejects(readFile(path.join(directory, 'creds.json')), { code: 'ENOENT' });
    await assert.rejects(readFile(path.join(directory, 'pre-key-1.json')), { code: 'ENOENT' });
    assert.equal(await readFile(path.join(directory, 'bot-state.json'), 'utf8'), '{"settings":{}}');
    assert.equal(await readFile(path.join(directory, 'menu-image.png'), 'utf8'), 'image');
    assert.equal(await readFile(path.join(directory, 'pair', 'creds.json'), 'utf8'), '{"registered":true}');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import config from '../config.js';
import { buildMenuImage } from './menu-image.js';
import { deleteMenuImage, readMenuImage, saveMenuImage } from './menu-media.js';

test('stores a valid custom menu image and rejects non-image payloads', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'menu-media-test-'));
  const originalDirectory = config.sessionDir;
  config.sessionDir = directory;
  try {
    const image = buildMenuImage();
    await saveMenuImage(image);
    assert.deepEqual(await readMenuImage(), image);
    await assert.rejects(saveMenuImage(Buffer.from('not an image')), /PNG, JPEG, or WebP/);
    await deleteMenuImage();
    assert.equal(await readMenuImage(), null);
  } finally {
    config.sessionDir = originalDirectory;
    await rm(directory, { recursive: true, force: true });
  }
});

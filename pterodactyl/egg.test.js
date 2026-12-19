import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

test('Pterodactyl egg declares the Node 22 image and persistent panel startup defaults', async () => {
  const file = fileURLToPath(new URL('./egg-kandala-tech-ultimate-bot.json', import.meta.url));
  const egg = JSON.parse(await readFile(file, 'utf8'));

  assert.equal(egg.meta.version, 'PTDL_v2');
  assert.ok(Object.values(egg.docker_images).includes('ghcr.io/parkervcp/yolks:nodejs_22'));
  assert.match(egg.startup, /npm ci --omit=dev/);
  assert.match(egg.startup, /npm start/);
  assert.ok(egg.variables.some((variable) =>
    variable.env_variable === 'SESSION_DIR' &&
    variable.default_value === '/home/container/session',
  ));
});

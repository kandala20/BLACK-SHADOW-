import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { findLatestPairedSession } from './pairing.js';

test('restores the newest registered web-paired session and ignores unregistered folders', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'pair-session-test-'));
  try {
    const pairRoot = path.join(directory, 'pair');
    const older = path.join(pairRoot, 'older');
    const newer = path.join(pairRoot, 'newer');
    const pending = path.join(pairRoot, 'pending');
    for (const session of [older, newer, pending]) await mkdir(session, { recursive: true });
    await writeFile(path.join(older, 'creds.json'), JSON.stringify({ registered: true }));
    await writeFile(path.join(newer, 'creds.json'), JSON.stringify({ registered: true }));
    await writeFile(path.join(pending, 'creds.json'), JSON.stringify({ registered: false }));
    await utimes(path.join(older, 'creds.json'), 1, 1);
    await utimes(path.join(newer, 'creds.json'), 2, 2);

    assert.equal(await findLatestPairedSession(directory), newer);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

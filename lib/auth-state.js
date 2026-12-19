import fs from 'node:fs/promises';
import path from 'node:path';

const authFilePattern = /^(?:creds\.json$|pre-key-|session-|sender-key-|app-state-sync-key-|app-state-sync-version|sender-key-memory-|device-list-|lid-mapping-|tctoken-)/;

export async function clearBaileysAuthFiles(directory) {
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }

  await Promise.all(entries
    .filter((entry) => entry.isFile() && authFilePattern.test(entry.name))
    .map((entry) => fs.rm(path.join(directory, entry.name), { force: true })));
}

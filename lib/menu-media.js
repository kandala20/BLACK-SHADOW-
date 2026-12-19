import fs from 'node:fs/promises';
import path from 'node:path';
import config from '../config.js';

const maxImageBytes = 5 * 1024 * 1024;
const formats = [
  { extension: 'png', matches: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  { extension: 'jpg', matches: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  { extension: 'webp', matches: (buffer) => buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP' },
];

export async function saveMenuImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > maxImageBytes) {
    throw new Error('Menu image must be a non-empty image under 5 MiB.');
  }
  const format = formats.find(({ matches }) => matches(buffer));
  if (!format) throw new Error('Menu image must be a PNG, JPEG, or WebP image.');

  await fs.mkdir(config.sessionDir, { recursive: true });
  const destination = path.join(config.sessionDir, `menu-image.${format.extension}`);
  const temporary = `${destination}.${process.pid}.tmp`;
  await fs.writeFile(temporary, buffer, { mode: 0o600 });
  for (const { extension } of formats) {
    const oldPath = path.join(config.sessionDir, `menu-image.${extension}`);
    if (oldPath !== destination) await fs.rm(oldPath, { force: true });
  }
  await fs.rename(temporary, destination);
  return destination;
}

export async function readMenuImage() {
  for (const { extension } of formats) {
    try {
      return await fs.readFile(path.join(config.sessionDir, `menu-image.${extension}`));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return null;
}

export async function deleteMenuImage() {
  await Promise.all(formats.map(({ extension }) =>
    fs.rm(path.join(config.sessionDir, `menu-image.${extension}`), { force: true }),
  ));
}

import { deflateSync } from 'node:zlib';
import { commandCount } from './command-registry.js';

const WIDTH = 960;
const HEIGHT = 520;
const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
};

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function setPixel(pixels, x, y, color) {
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
  const index = (y * WIDTH + x) * 4;
  pixels[index] = color[0];
  pixels[index + 1] = color[1];
  pixels[index + 2] = color[2];
  pixels[index + 3] = 255;
}

function fillRect(pixels, x, y, width, height, color) {
  for (let row = y; row < y + height; row += 1) {
    for (let column = x; column < x + width; column += 1) {
      setPixel(pixels, column, row, color);
    }
  }
}

function drawText(pixels, text, x, y, scale, color) {
  let offset = x;
  for (const character of text.toUpperCase()) {
    const glyph = GLYPHS[character];
    if (glyph) {
      for (let row = 0; row < glyph.length; row += 1) {
        for (let column = 0; column < glyph[row].length; column += 1) {
          if (glyph[row][column] === '1') {
            fillRect(pixels, offset + column * scale, y + row * scale, scale, scale, color);
          }
        }
      }
    }
    offset += 6 * scale;
  }
}

function encodePng(pixels) {
  const rows = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    const rowStart = y * (WIDTH * 4 + 1);
    rows[rowStart] = 0;
    pixels.copy(rows, rowStart + 1, y * WIDTH * 4, (y + 1) * WIDTH * 4);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header[8] = 8;
  header[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const themes = {
  'black-gold': { accent: [231, 190, 96], background: [36, 27, 16], panel: [27, 25, 24] },
  'black-silver': { accent: [190, 202, 220], background: [24, 29, 38], panel: [25, 31, 42] },
  'purple-neon': { accent: [196, 115, 255], background: [35, 18, 55], panel: [29, 23, 48] },
  cyber: { accent: [69, 255, 184], background: [9, 28, 29], panel: [13, 36, 38] },
  eagle: { accent: [242, 122, 64], background: [44, 24, 18], panel: [34, 28, 27] },
};

export function buildMenuImage({
  mode = 'public',
  prefix = '.',
  total = commandCount,
  theme = 'black-gold',
  botName = 'KANDALA TECH',
} = {}) {
  const colors = themes[theme] || themes['black-gold'];
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y += 1) {
    const blend = y / HEIGHT;
    const color = [
      Math.round(colors.background[0] * (1 - blend) + 18 * blend),
      Math.round(colors.background[1] * (1 - blend) + 22 * blend),
      Math.round(colors.background[2] * (1 - blend) + 34 * blend),
    ];
    fillRect(pixels, 0, y, WIDTH, 1, color);
  }

  fillRect(pixels, 40, 40, 880, 440, colors.panel);
  fillRect(pixels, 40, 40, 880, 8, colors.accent);
  fillRect(pixels, 86, 150, 6, 250, colors.accent);
  fillRect(pixels, 110, 325, 740, 2, colors.accent.map((color) => Math.round(color * 0.45)));
  fillRect(pixels, 110, 370, 330, 72, colors.background);
  fillRect(pixels, 460, 370, 390, 72, colors.background);

  drawText(pixels, botName.replace(/[^a-z0-9 .-]/gi, '').slice(0, 14), 110, 80, 8, [246, 249, 255]);
  drawText(pixels, 'ULTIMATE BOT', 112, 190, 5, colors.accent);
  drawText(pixels, `MODE ${mode}`, 132, 393, 4, [246, 249, 255]);
  drawText(pixels, `${total} COMMANDS`, 482, 393, 4, [246, 249, 255]);
  drawText(pixels, `PREFIX ${prefix.slice(0, 3)}`, 112, 275, 3, colors.accent);
  drawText(pixels, 'SEND MENU TO BEGIN', 112, 337, 3, [190, 198, 211]);

  return encodePng(pixels);
}

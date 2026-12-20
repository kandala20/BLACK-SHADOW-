import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from './index.js';

test('wame builds a WhatsApp link and safely URL-encodes an optional message', async () => {
  let response = '';
  await resolve('wame').run({
    args: ['254712345678', 'Hello', 'there!'],
    reply: async (text) => { response = text; },
  });
  assert.equal(response, 'https://wa.me/254712345678?text=Hello%20there!');
});

test('wame rejects malformed phone numbers', async () => {
  let response = '';
  await resolve('wame').run({
    args: ['abc'],
    reply: async (text) => { response = text; },
  });
  assert.match(response, /^Usage: wame/);
});

test('timezone command validates IANA timezone names before saving', async () => {
  const command = resolve('settimezone');
  const replies = [];
  const initialZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  await command.run({
    query: 'not/a-real-zone',
    reply: async (text) => replies.push(text),
  });
  assert.match(replies[0], /Invalid timezone/);
  assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, initialZone);
});

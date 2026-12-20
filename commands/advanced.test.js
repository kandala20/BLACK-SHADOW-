import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from './index.js';

test('economy balance is deterministic for a new account', async () => {
  let response = '';
  await resolve('balance').run({
    sender: '254700000099@s.whatsapp.net',
    reply: async (text) => { response = text; },
  });
  assert.match(response, /Balance: 100 coins/);
});

test('security URL scanner rejects URLs without a scheme', async () => {
  let response = '';
  await resolve('safelink').run({
    args: ['example.com'],
    reply: async (text) => { response = text; },
  });
  assert.match(response, /^Usage: safelink/);
});

test('education acronym lookup returns a known expansion', async () => {
  let response = '';
  await resolve('acronyms').run({
    query: 'api',
    reply: async (text) => { response = text; },
  });
  assert.equal(response, 'API — Application Programming Interface');
});

test('tool JSON formatter validates malformed input', async () => {
  let response = '';
  await resolve('jsonformat').run({
    query: '{bad',
    reply: async (text) => { response = text; },
  });
  assert.equal(response, 'Invalid JSON input.');
});

test('sports and religion categories register real commands', () => {
  assert.ok(resolve('sportz'));
  assert.ok(resolve('sportschedule'));
  assert.ok(resolve('quran'));
  assert.ok(resolve('bible'));
  assert.ok(resolve('dua'));
});

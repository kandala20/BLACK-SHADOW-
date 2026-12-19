import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryOrder, commandCount, registry, resolve } from './index.js';

test('auto-loads command modules, aliases, and categories from commands/', () => {
  assert.ok(commandCount > 0);
  assert.equal(commandCount, Object.keys(registry).length);
  assert.ok(categoryOrder.includes('DOWNLOAD-CMD'));
  assert.equal(resolve('m'), registry.menu);
  assert.equal(resolve('hello'), null);
});

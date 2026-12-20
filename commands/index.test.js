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

test('resolves supplied catalog names to equivalent implemented commands', () => {
  for (const name of [
    'botinfo', 'botstatus', 'pinger', 'getjid', 'all', 'groupstats', 'setgname', 'setgdesc',
    'revokelink', 'grouplink', 'staff', 'readreceipts', 'setbotname',
    'news2', 'wame', 'img', 'image2', 'ssweb', 'testsnapshot', 'play2',
    'video2', 'video3', 'igs', 'tt', 'tiktok2', 'spotify2', 'hwaifu',
    'hneko', 'husby', 'quotes', 'flirt', 'pickupline', 'getgroupdesc',
    'getgroupprofile', 'setgroupprofile', 'soundcloud', 'snapchat',
  ]) {
    assert.ok(resolve(name), `expected ${name} to resolve`);
  }
  assert.equal(resolve('setprofile').ownerOnly, true);
  assert.equal(resolve('getsettings').ownerOnly, true);
  assert.equal(resolve('settimezone').ownerOnly, true);
});

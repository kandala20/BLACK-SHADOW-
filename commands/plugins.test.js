import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePluginManifest } from './plugins.js';

test('accepts a bounded declarative text-response plugin', () => {
  const plugin = validatePluginManifest({
    name: 'greetings',
    description: 'Greeting responses',
    commands: [{
      name: 'hello',
      description: 'Say hello',
      response: 'Hello, {user}!',
      aliases: ['hi'],
    }],
  });
  assert.equal(plugin.name, 'greetings');
  assert.equal(plugin.commands[0].response, 'Hello, {user}!');
});

test('rejects invalid names, empty implementations, and oversized plugin command lists', () => {
  assert.throws(() => validatePluginManifest({
    name: '../unsafe',
    description: 'Bad name',
    commands: [{ name: 'hello', description: 'Hi', response: 'Hello' }],
  }), /Plugin name/);
  assert.throws(() => validatePluginManifest({
    name: 'empty',
    description: 'No command response',
    commands: [{ name: 'hello', description: 'Hi', response: '' }],
  }), /response/);
  assert.throws(() => validatePluginManifest({
    name: 'too-many',
    description: 'too many commands',
    commands: Array.from({ length: 51 }, (_, index) => ({
      name: `cmd${index}`,
      description: 'A response',
      response: 'ok',
    })),
  }), /between 1 and 50/);
});

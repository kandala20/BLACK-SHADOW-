import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  listCustomCommands,
  listPlugins,
} from '../lib/store.js';
import {
  categoryOrder,
  commandCount,
  registry,
  replaceCommandRegistry,
} from '../lib/command-registry.js';

const commandDirectory = path.dirname(fileURLToPath(import.meta.url));
let aliasMap = {};
export { categoryOrder, commandCount, registry };

function register(target, aliases, category, name, command) {
  if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(name)) {
    throw new Error(`Invalid command name "${name}" in ${category}`);
  }
  if (!command || typeof command.run !== 'function') {
    throw new Error(`Command "${name}" in ${category} must have a run function`);
  }
  if (target[name] || aliases[name]) throw new Error(`Duplicate command or alias "${name}"`);
  target[name] = { ...command, name, category };
  for (const rawAlias of command.aliases || []) {
    const alias = String(rawAlias).toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(alias) || target[alias] || aliases[alias]) {
      throw new Error(`Invalid or duplicate alias "${rawAlias}" in ${category}`);
    }
    aliases[alias] = name;
  }
}

function registerStoredCommands(target, aliases) {
  for (const [name, entry] of Object.entries(listCustomCommands())) {
    register(target, aliases, 'CUSTOM', name, {
      description: 'Owner-authored text response',
      usage: name,
      run: async ({ reply, sender }) => reply(
        String(entry.response).replaceAll('{user}', `@${String(sender).split('@')[0]}`),
      ),
    });
  }

  for (const [pluginName, plugin] of Object.entries(listPlugins())) {
    const category = `PLUGIN-${pluginName.toUpperCase()}`;
    for (const command of plugin.commands) {
      register(target, aliases, category, command.name, {
        description: command.description,
        aliases: command.aliases,
        usage: command.name,
        run: async ({ reply, sender }) => reply(
          String(command.response).replaceAll('{user}', `@${String(sender).split('@')[0]}`),
        ),
      });
    }
  }
}

export async function reloadCommandModules() {
  const files = (await readdir(commandDirectory))
    .filter((name) => name.endsWith('.js') && name !== 'index.js' && !name.endsWith('.test.js'))
    .sort();
  const modules = await Promise.all(files.map((name) =>
    import(`${new URL(`./${name}`, import.meta.url).href}?reload=${Date.now()}`),
  ));
  const nextRegistry = {};
  const nextAliases = {};
  const nextCategories = [];

  for (let index = 0; index < modules.length; index += 1) {
    const mod = modules[index].default;
    if (!mod || typeof mod.category !== 'string' || !mod.commands || typeof mod.commands !== 'object') {
      throw new Error(`Invalid command module: ${files[index]}`);
    }
    nextCategories.push(mod.category);
    for (const [name, command] of Object.entries(mod.commands)) {
      register(nextRegistry, nextAliases, mod.category, name.toLowerCase(), command);
    }
  }
  registerStoredCommands(nextRegistry, nextAliases);

  aliasMap = nextAliases;
  const categories = [...new Set(nextCategories.concat(
    Object.values(nextRegistry).filter((command) => command.category.startsWith('PLUGIN-'))
      .map((command) => command.category),
    Object.values(nextRegistry).some((command) => command.category === 'CUSTOM') ? ['CUSTOM'] : [],
  ))];
  replaceCommandRegistry(nextRegistry, categories);
  return { files, commandCount: Object.keys(registry).length };
}

export function resolve(name) {
  const key = String(name || '').toLowerCase();
  return registry[key] || registry[aliasMap[key]] || null;
}

await reloadCommandModules();

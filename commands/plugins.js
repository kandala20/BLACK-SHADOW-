import {
  deleteCustomCommand,
  deletePlugin,
  installPlugin,
  listCustomCommands,
  listPlugins,
} from '../lib/store.js';

const commandSystem = () => import('./index.js');

const commandName = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const pluginName = /^[a-z0-9][a-z0-9-]{0,31}$/;
const maxManifestBytes = 256 * 1024;
const reservedNames = new Set([
  'addcmd', 'addplugin', 'delcmd', 'delplugin', 'install', 'plugininfo',
  'plugins', 'reloadplugins', 'updateplugin',
]);

export function validatePluginManifest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Plugin manifest must be a JSON object.');
  }
  const name = String(input.name || '').toLowerCase();
  if (!pluginName.test(name)) throw new Error('Plugin name must use lowercase letters, numbers, and hyphens.');
  const description = String(input.description || '').trim();
  if (!description || description.length > 160) throw new Error('Plugin description is required and must be under 160 characters.');
  if (!Array.isArray(input.commands) || input.commands.length < 1 || input.commands.length > 50) {
    throw new Error('A plugin must define between 1 and 50 commands.');
  }

  const names = new Set();
  const commands = input.commands.map((command) => {
    const name = String(command?.name || '').toLowerCase();
    const commandDescription = String(command?.description || '').trim();
    const response = String(command?.response || '');
    const aliases = Array.isArray(command?.aliases)
      ? command.aliases.map((alias) => String(alias).toLowerCase())
      : [];
    if (!commandName.test(name) || names.has(name) || reservedNames.has(name)) {
      throw new Error(`Invalid or duplicate plugin command name: ${name || '(empty)'}`);
    }
    if (!commandDescription || commandDescription.length > 160) {
      throw new Error(`Command "${name}" needs a description under 160 characters.`);
    }
    if (!response.trim() || response.length > 2000) {
      throw new Error(`Command "${name}" needs a response of 1–2000 characters.`);
    }
    names.add(name);
    for (const alias of aliases) {
      if (!commandName.test(alias) || names.has(alias) || reservedNames.has(alias)) {
        throw new Error(`Invalid or duplicate alias: ${alias}`);
      }
      names.add(alias);
    }
    return { name, description: commandDescription, response, aliases };
  });
  return { name, description, commands, installedAt: new Date().toISOString() };
}

function repliedAttachment(msg) {
  const context = msg.message?.extendedTextMessage?.contextInfo;
  const quotedMessage = context?.quotedMessage;
  if (!quotedMessage) return null;
  const mediaMessage = quotedMessage.documentMessage || quotedMessage.imageMessage;
  if (!mediaMessage) return null;
  const quotedKey = {
    remoteJid: msg.key.remoteJid,
    id: context.stanzaId,
    participant: context.participant,
  };
  return {
    quotedMessage,
    mediaMessage,
    quotedKey,
    fileName: String(mediaMessage.fileName || ''),
    mimeType: String(mediaMessage.mimetype || ''),
  };
}

async function loadManifestFromReply(sock, msg, reply) {
  const attachment = repliedAttachment(msg);
  if (!attachment) {
    await reply('Reply to a JSON plugin manifest file. Executable JavaScript plugins are not supported.');
    return null;
  }
  if (attachment.fileName.toLowerCase().endsWith('.js') ||
      /javascript|ecmascript/i.test(attachment.mimeType)) {
    await reply('JavaScript plugin files are rejected: a scanner cannot safely sandbox arbitrary code. Use the documented JSON response-only plugin format.');
    return null;
  }
  if (!attachment.fileName.toLowerCase().endsWith('.json') &&
      !/json/i.test(attachment.mimeType)) {
    await reply('Only JSON response-only plugin manifests are supported.');
    return null;
  }

  const buffer = await sock.downloadMediaMessage({
    message: attachment.quotedMessage,
    key: attachment.quotedKey,
  });
  if (!Buffer.isBuffer(buffer) || buffer.length > maxManifestBytes) {
    await reply('Plugin manifest is too large or could not be downloaded (maximum 256 KiB).');
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(buffer.toString('utf8'));
  } catch {
    await reply('Plugin manifest must contain valid JSON.');
    return null;
  }
  return validatePluginManifest(parsed);
}

async function installFromReply({ sock, msg, reply }, replace = false) {
  const manifest = await loadManifestFromReply(sock, msg, reply);
  if (!manifest) return;
  const { registry, resolve, reloadCommandModules } = await commandSystem();
  const existing = listPlugins()[manifest.name];
  if (replace && !existing) return reply(`No installed plugin named "${manifest.name}" to update.`);
  const oldNames = new Set(existing?.commands.flatMap((command) => [command.name, ...command.aliases]) || []);
  if (manifest.commands.some((command) => [command.name, ...command.aliases].some((name) =>
    resolve(name) && !oldNames.has(name),
  ))) {
    return reply('Plugin contains a command or alias that is already registered.');
  }
  installPlugin(manifest, { replace });
  await reloadCommandModules();
  await reply(`${replace ? 'Updated' : 'Installed'} response-only plugin "${manifest.name}" (${manifest.commands.length} commands).`);
}

export default {
  category: 'PLUGIN-MGMT',
  commands: {
    install: {
      description: 'Install a JSON response-only plugin from a replied-to file',
      usage: 'install (reply to a .json manifest)',
      ownerOnly: true,
      run: (ctx) => installFromReply(ctx),
    },
    addplugin: {
      description: 'Add a JSON response-only plugin from a replied-to file',
      usage: 'addplugin (reply to a .json manifest)',
      ownerOnly: true,
      run: (ctx) => installFromReply(ctx),
    },
    updateplugin: {
      description: 'Replace an installed response-only plugin with a JSON manifest',
      usage: 'updateplugin (reply to a .json manifest)',
      ownerOnly: true,
      run: (ctx) => installFromReply(ctx, true),
    },
    plugins: {
      description: 'List installed response-only plugins and bundled command categories',
      usage: 'plugins',
      ownerOnly: true,
      run: async ({ reply }) => {
        const installed = Object.values(listPlugins());
        const { registry } = await commandSystem();
        const bundled = [...new Set(Object.values(registry)
          .filter((command) => !command.category.startsWith('PLUGIN-'))
          .map((command) => command.category))];
        const lines = [
          `Bundled categories: ${bundled.join(', ')}`,
          `Response-only plugins: ${installed.length}`,
        ];
        lines.push(...installed.map((plugin) =>
          `- ${plugin.name}: ${plugin.commands.length} commands (${plugin.description})`,
        ));
        await reply(lines.join('\n'));
      },
    },
    delplugin: {
      description: 'Remove an installed response-only plugin',
      usage: 'delplugin <plugin-name>',
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const name = String(args[0] || '').toLowerCase();
        if (!deletePlugin(name)) return reply(`No installed plugin named "${name}".`);
        const { reloadCommandModules } = await commandSystem();
        await reloadCommandModules();
        await reply(`Removed plugin "${name}".`);
      },
    },
    reloadplugins: {
      description: 'Reload trusted command modules from the commands folder',
      usage: 'reloadplugins',
      ownerOnly: true,
      run: async ({ reply }) => {
        const { reloadCommandModules } = await commandSystem();
        const result = await reloadCommandModules();
        await reply(`Reloaded ${result.files.length} trusted command modules; ${result.commandCount} commands registered.`);
      },
    },
    plugininfo: {
      description: 'Show metadata for an installed response-only plugin',
      usage: 'plugininfo <plugin-name>',
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const plugin = listPlugins()[String(args[0] || '').toLowerCase()];
        if (!plugin) return reply('Installed response-only plugin not found.');
        await reply([
          `Name: ${plugin.name}`,
          `Description: ${plugin.description}`,
          `Commands: ${plugin.commands.map((command) => command.name).join(', ')}`,
          `Installed: ${plugin.installedAt}`,
        ].join('\n'));
      },
    },
    cmds: {
      description: 'List registered commands by category',
      usage: 'cmds [category]',
      aliases: ['listcmd'],
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const { registry } = await commandSystem();
        const category = String(args[0] || '').toUpperCase();
        const commands = Object.values(registry).filter((command) =>
          !category || command.category === category || command.category.endsWith(`-${category}`),
        );
        if (!commands.length) return reply(`No commands found${category ? ` in ${category}` : ''}.`);
        const lines = [...new Set(commands.map((command) => command.category))]
          .map((name) => `${name}: ${commands.filter((command) => command.category === name)
            .map((command) => command.name).join(', ')}`);
        await reply(`${commands.length} registered commands\n${lines.join('\n')}`);
      },
    },
    addcmd: {
      description: 'Create a persistent text-only custom command',
      usage: 'addcmd <name> | <response>',
      ownerOnly: true,
      run: async ({ reply, query }) => {
        const separator = query.indexOf('|');
        const name = query.slice(0, separator).trim().toLowerCase();
        const response = query.slice(separator + 1).trim();
        if (separator < 0 || !commandName.test(name) || !response || response.length > 2000) {
          return reply('Usage: addcmd <name> | <response> (maximum 2000 response characters)');
        }
        const { resolve, reloadCommandModules } = await commandSystem();
        if (resolve(name)) return reply(`"${name}" is already registered.`);
        try {
          const { addCustomCommand } = await import('../lib/store.js');
          addCustomCommand(name, response);
          await reloadCommandModules();
          await reply(`Created text-only command "${name}".`);
        } catch (error) {
          if (error.message === 'COMMAND_EXISTS') return reply(`"${name}" already exists.`);
          throw error;
        }
      },
    },
    delcmd: {
      description: 'Delete a persistent text-only custom command',
      usage: 'delcmd <name>',
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const name = String(args[0] || '').toLowerCase();
        if (!deleteCustomCommand(name)) return reply(`No custom command named "${name}".`);
        const { reloadCommandModules } = await commandSystem();
        await reloadCommandModules();
        await reply(`Deleted custom command "${name}".`);
      },
    },
  },
};

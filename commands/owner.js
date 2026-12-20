import config from '../config.js';
import {
  createConfigurationBackup,
  exportSafeSettings,
  getBroadcastOptIns,
  getSettings,
  setSetting,
  uptimeSeconds,
} from '../lib/store.js';
import { formatUptime, jidToNumber } from '../lib/utils.js';

export default {
  category: 'OWNER-CMD',
  commands: {
    mode: {
      description: 'Switch between public and private mode',
      usage: 'mode public|private',
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const next = (args[0] || '').toLowerCase();
        if (!['public', 'private'].includes(next)) return reply('Usage: mode public|private');
        setSetting('mode', next);
        reply(`Mode set to ${next}.`);
      },
    },
    setprefix: {
      description: 'Change the command prefix',
      usage: 'setprefix <symbol>',
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const next = args[0];
        if (!next || next.length > 2) return reply('Usage: setprefix .');
        config.prefix = next;
        setSetting('prefix', next);
        reply(`Prefix set to [${next}].`);
      },
    },
    setname: {
      description: 'Change the bot display name',
      usage: 'setname <name>',
      aliases: ['setbotname'],
      ownerOnly: true,
      run: async ({ reply, query }) => {
        if (!query) return reply('Usage: setname BLACK SHADOW');
        config.botName = query;
        setSetting('botName', query);
        reply(`Bot name set to ${query}.`);
      },
    },
    setowner: {
      description: 'Show the configured owner numbers',
      usage: 'setowner',
      ownerOnly: true,
      run: async ({ reply }) => reply(`Owner numbers:\n${config.ownerNumbers.join('\n')}`),
    },
    setownername: {
      description: 'Change the displayed owner name',
      usage: 'setownername <name>',
      ownerOnly: true,
      run: async ({ reply, query }) => {
        if (!query || query.length > 80) return reply('Usage: setownername <name> (maximum 80 characters)');
        config.ownerName = query;
        setSetting('ownerName', query);
        await reply(`Owner name set to ${query}.`);
      },
    },
    settimezone: {
      description: 'Set the bot timezone',
      usage: 'settimezone <IANA timezone>',
      ownerOnly: true,
      run: async ({ reply, query }) => {
        if (!query) return reply('Usage: settimezone Africa/Nairobi');
        try {
          new Intl.DateTimeFormat('en', { timeZone: query });
        } catch {
          return reply('Invalid timezone. Use an IANA timezone such as Africa/Nairobi.');
        }
        config.timezone = query;
        setSetting('timezone', query);
        await reply(`Timezone set to ${query}.`);
      },
    },
    getsettings: {
      description: 'Show non-secret bot settings',
      usage: 'getsettings',
      ownerOnly: true,
      run: async ({ reply }) => {
        const settings = getSettings();
        reply([
          `Name: ${settings.botName || config.botName}`,
          `Mode: ${settings.mode || config.mode}`,
          `Prefix: ${settings.prefix || config.prefix}`,
          `Timezone: ${settings.timezone || config.timezone}`,
          `Auto-read: ${(settings.autoRead ?? config.autoRead) ? 'on' : 'off'}`,
          `Auto-typing: ${(settings.autoTyping ?? config.autoTyping) ? 'on' : 'off'}`,
        ].join('\n'));
      },
    },
    broadcast: {
      description: 'Send an announcement only to chats that explicitly opted in',
      usage: 'broadcast <message>',
      ownerOnly: true,
      run: async ({ sock, reply, query }) => {
        if (!query) return reply('Usage: broadcast <message>');
        const chats = getBroadcastOptIns();
        if (!chats.length) return reply('No chats have opted in. Chats can use .broadcastoptin to subscribe.');
        let sent = 0;
        let failed = 0;
        for (const chat of chats) {
          try {
            await sock.sendMessage(chat, { text: query });
            sent += 1;
          } catch (error) {
            failed += 1;
            console.error(`[broadcast] failed for ${chat}:`, error?.message);
          }
        }
        reply(`Announcement sent to ${sent} opted-in chats; ${failed} failed.`);
      },
    },
    restart: {
      description: 'Restart the bot process',
      usage: 'restart',
      ownerOnly: true,
      run: async ({ reply }) => {
        await reply('Restarting…');
        setTimeout(() => process.exit(0), 800);
      },
    },
    shutdown: {
      description: 'Stop the bot process',
      usage: 'shutdown',
      ownerOnly: true,
      run: async ({ reply }) => {
        await reply('Shutting down.');
        setTimeout(() => process.exit(0), 800);
      },
    },
    join: {
      description: 'Join a group from an invite link',
      usage: 'join https://chat.whatsapp.com/...',
      ownerOnly: true,
      run: async ({ sock, reply, args }) => {
        const link = args[0];
        if (!link?.includes('chat.whatsapp.com')) return reply('Send a valid invite link.');
        const code = link.split('/').pop();
        await sock.groupAcceptInvite(code);
        reply('Joined the group.');
      },
    },
    leave: {
      description: 'Leave the current group',
      usage: 'leave',
      ownerOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        await reply('Leaving this group.');
        await sock.groupLeave(from);
      },
    },
    autoread: {
      description: 'Toggle automatic read receipts',
      usage: 'autoread on|off',
      aliases: ['readreceipts'],
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const on = args[0] !== 'off';
        setSetting('autoRead', on);
        reply(`Auto-read ${on ? 'enabled' : 'disabled'}.`);
      },
    },
    autotyping: {
      description: 'Toggle typing indicator before replies',
      usage: 'autotyping on|off',
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const on = args[0] !== 'off';
        setSetting('autoTyping', on);
        reply(`Auto-typing ${on ? 'enabled' : 'disabled'}.`);
      },
    },
    autostatus: {
      description: 'Toggle automatic status viewing',
      usage: 'autostatus on|off',
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const on = args[0] !== 'off';
        setSetting('autoStatusView', on);
        reply(`Auto status view ${on ? 'enabled' : 'disabled'}.`);
      },
    },
    setbio: {
      description: 'Update the bot profile bio',
      usage: 'setbio <text>',
      ownerOnly: true,
      run: async ({ sock, reply, query }) => {
        if (!query) return reply('Usage: setbio <text>');
        await sock.updateProfileStatus(query);
        reply('Profile bio updated.');
      },
    },
    setprofile: {
      description: 'Set the bot profile photo from a replied-to image',
      usage: 'setprofile (reply to an image)',
      aliases: ['setbotpp'],
      ownerOnly: true,
      run: async ({ sock, msg, reply }) => {
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const image = quoted?.imageMessage || msg.message?.imageMessage;
        if (!image) return reply('Reply to an image with .setprofile.');
        if (Number(image.fileLength || 0) > 5 * 1024 * 1024) {
          return reply('The profile image must be 5 MB or smaller.');
        }
        const message = quoted ? { imageMessage: image } : msg.message;
        const buffer = await sock.downloadMediaMessage({ message, key: msg.key });
        await sock.updateProfilePicture(sock.user.id, buffer);
        await reply('Bot profile photo updated.');
      },
    },
    setstatus: {
      description: 'Post a text status',
      usage: 'setstatus <text>',
      aliases: ['textstatus', 'tostatus'],
      ownerOnly: true,
      run: async ({ sock, reply, query }) => {
        if (!query) return reply('Usage: setstatus <text>');
        await sock.sendMessage('status@broadcast', { text: query });
        reply('Status posted.');
      },
    },
    devicestatus: {
      description: 'Show authorized WhatsApp device and runtime status',
      usage: 'devicestatus',
      ownerOnly: true,
      run: async ({ sock, reply }) => {
        await reply([
          `Device number: ${jidToNumber(sock.user?.id) || '—'}`,
          `Linked device: ${sock.user?.lid ? 'yes' : 'single-device/unknown'}`,
          `Runtime: ${process.platform} ${process.arch}`,
          `Node: ${process.version}`,
          `Uptime: ${formatUptime(uptimeSeconds())}`,
        ].join('\n'));
      },
    },
    sessions: {
      description: 'Show session and runtime details',
      usage: 'sessions',
      ownerOnly: true,
      run: async ({ sock, reply }) => {
        const settings = getSettings();
        reply(
          [
            `Account: ${jidToNumber(sock.user?.id) || '—'}`,
            `Uptime: ${formatUptime(uptimeSeconds())}`,
            `Mode: ${settings.mode || config.mode}`,
            `Prefix: ${settings.prefix || config.prefix}`,
            `Platform: ${config.platform}`,
          ].join('\n'),
        );
      },
    },
    logs: {
      description: 'Show recent runtime information',
      usage: 'logs',
      ownerOnly: true,
      run: async ({ reply }) =>
        reply(
          [
            `Node: ${process.version}`,
            `Memory: ${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB`,
            `Uptime: ${formatUptime(uptimeSeconds())}`,
            `Platform: ${process.platform}`,
          ].join('\n'),
        ),
    },
    backup: {
      description: 'Create a timestamped configuration backup',
      usage: 'backup',
      ownerOnly: true,
      run: async ({ reply }) => {
        try {
          const backup = createConfigurationBackup();
          await reply([
            `Configuration backup created: ${backup.backupFile}`,
            `Session folder: ${config.sessionDir}`,
            `Retained backups: ${backup.backupCount}`,
          ].join('\n'));
        } catch (error) {
          await reply(`Could not create backup: ${error.message}`);
        }
      },
    },
    exportsafe: {
      description: 'Export non-secret bot configuration as JSON',
      usage: 'exportsafe',
      aliases: ['exportsettings'],
      ownerOnly: true,
      run: async ({ reply }) => {
        await reply(JSON.stringify(exportSafeSettings(), null, 2));
      },
    },
    clearcache: {
      description: 'Clear the in-memory cache',
      usage: 'clearcache',
      ownerOnly: true,
      run: async ({ reply }) => {
        if (global.gc) global.gc();
        reply('Cache cleared.');
      },
    },
  },
};

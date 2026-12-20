import config from '../config.js';
import { buildMenu } from '../lib/menu.js';
import { buildMenuImage } from '../lib/menu-image.js';
import { getSettings, setSetting, uptimeSeconds } from '../lib/store.js';
import { deleteMenuImage, readMenuImage, saveMenuImage } from '../lib/menu-media.js';
import { formatUptime } from '../lib/utils.js';
import { setBroadcastOptIn } from '../lib/store.js';
import { isGroupJid, jidToNumber } from '../lib/utils.js';

async function isGroupAdmin(sock, groupJid, sender) {
  const metadata = await sock.groupMetadata(groupJid);
  const participant = metadata.participants.find(
    (entry) => jidToNumber(entry.id) === jidToNumber(sender),
  );
  return participant?.admin === 'admin' || participant?.admin === 'superadmin';
}

const RULES = [
  'BLACK SHADOW — group rules',
  '',
  '1. No spam, no flooding, no repeated stickers.',
  '2. Respect every member. No insults or harassment.',
  '3. No links or forwards without admin approval.',
  '4. Keep conversations in the group language.',
  '5. Follow admin instructions at all times.',
  '',
  'Breaking a rule earns a warning. Three warnings and an admin will review your access.',
].join('\n');

export default {
  category: 'GENERAL-CMD',
  commands: {
    menu: {
      description: 'Show the full BLACK SHADOW menu',
      usage: 'menu',
      aliases: ['start', 'm'],
      run: async ({ sock, from, prefix, settings, latency }) => {
        const caption = buildMenu({ prefix, mode: settings.mode, speed: latency });
        const image = await readMenuImage();
        await sock.sendMessage(from, {
          image: image || buildMenuImage({
            prefix,
            mode: settings.mode,
            theme: settings.menuTheme,
            botName: config.botName,
          }),
          caption,
        });
      },
    },
    setmenuimage: {
      description: 'Save a replied-to photo as the persistent menu image',
      usage: 'setmenuimage (reply to a photo)',
      aliases: ['setmenupic'],
      ownerOnly: true,
      run: async ({ sock, msg, reply }) => {
        const context = msg.message?.extendedTextMessage?.contextInfo;
        const quotedMessage = context?.quotedMessage;
        const imageMessage = quotedMessage?.imageMessage || msg.message?.imageMessage;
        if (!imageMessage) return reply('Reply to a photo with .setmenuimage.');
        const message = quotedMessage
          ? { imageMessage: imageMessage }
          : msg.message;
        const buffer = await sock.downloadMediaMessage({ message, key: msg.key });
        const saved = await saveMenuImage(buffer);
        await reply(`Menu image saved persistently (${saved.split('.').pop().toUpperCase()}).`);
      },
    },
    delmenuimage: {
      description: 'Remove the saved menu image and restore the generated default',
      usage: 'delmenuimage',
      ownerOnly: true,
      run: async ({ reply }) => {
        await deleteMenuImage();
        await reply('Saved menu image removed; the generated default is active.');
      },
    },
    settheme: {
      description: 'Set the menu theme',
      usage: 'settheme black-gold|black-silver|purple-neon|cyber|eagle',
      ownerOnly: true,
      run: async ({ reply, args }) => {
        const themes = ['black-gold', 'black-silver', 'purple-neon', 'cyber', 'eagle'];
        const theme = String(args[0] || '').toLowerCase();
        if (!themes.includes(theme)) return reply(`Choose a theme: ${themes.join(', ')}`);
        setSetting('menuTheme', theme);
        await reply(`Menu theme set to ${theme}.`);
      },
    },
    setmenutext: {
      description: 'Set an optional line displayed in the menu',
      usage: 'setmenutext <text>',
      aliases: ['setmenu', 'setbanner'],
      ownerOnly: true,
      run: async ({ reply, query }) => {
        if (!query || query.length > 200) return reply('Usage: setmenutext <text> (maximum 200 characters)');
        setSetting('menuText', query);
        await reply('Menu text saved.');
      },
    },
    resetmenu: {
      description: 'Reset menu customization to its defaults',
      usage: 'resetmenu',
      ownerOnly: true,
      run: async ({ reply }) => {
        setSetting('menuTheme', 'black-gold');
        setSetting('menuText', '');
        await deleteMenuImage();
        await reply('Menu settings reset.');
      },
    },
    help: {
      description: 'Show help for a command',
      usage: 'help <command>',
      aliases: ['h'],
      run: async ({ reply, args, prefix }) => {
        const { buildCommandHelp } = await import('../lib/menu.js');
        const help = args[0] ? buildCommandHelp(args[0].toLowerCase(), prefix) : null;
        reply(help || `Send ${prefix}menu to see every category.`);
      },
    },
    ping: {
      description: 'Check bot response time',
      usage: 'ping',
      aliases: ['pinger'],
      run: async ({ reply, latency }) => reply(`Pong! ${latency} ms`),
    },
    alive: {
      description: 'Confirm the bot is online',
      usage: 'alive',
      run: async ({ reply }) =>
        reply(`${config.botName} is alive.\nUptime: ${formatUptime(uptimeSeconds())}`),
    },
    info: {
      description: 'Show bot information',
      usage: 'info',
      aliases: ['botinfo'],
      run: async ({ reply }) =>
        reply(
          [
            `Name: ${config.botName}`,
            `Owner: ${config.ownerName}`,
            `Version: ${config.version}`,
            `Prefix: ${config.prefix}`,
            `Mode: ${config.mode}`,
            `Platform: ${config.platform}`,
            `Portal: ${config.webPortal || 'Use the bot service public URL'}`,
          ].join('\n'),
        ),
    },
    owner: {
      description: 'Show the owner contact',
      usage: 'owner',
      run: async ({ reply }) =>
        reply(
          [
            `Owner: ${config.ownerName}`,
            ...config.ownerNumbers.map((n) => `wa.me/${n}`),
          ].join('\n'),
        ),
    },
    rules: {
      description: 'Show the group rules',
      usage: 'rules',
      run: async ({ reply }) => reply(RULES),
    },
    cat: {
      description: 'Share a cat fact',
      usage: 'cat',
      run: async ({ reply }) => {
        const facts = [
          'Cats have three eyelids.',
          'A cat purr occurs around 25–150 Hz.',
          'Cats spend much of their day resting.',
        ];
        await reply(facts[Math.floor(Math.random() * facts.length)]);
      },
    },
    google: {
      description: 'Create a Google search link',
      usage: 'google <query>',
      run: async ({ reply, query }) => {
        if (!query) return reply('Usage: google <search terms>');
        await reply(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
      },
    },
    emix: {
      description: 'Combine two emoji',
      usage: 'emix <emoji1> <emoji2>',
      aliases: ['emojimix'],
      run: async ({ reply, args }) => {
        if (args.length < 2) return reply('Usage: emix 🔥 💧');
        await reply(`${args[0]} + ${args[1]} = try searching this combination in a sticker app.`);
      },
    },
    about: {
      description: 'About this bot',
      usage: 'about',
      run: async ({ reply }) =>
        reply(
          `${config.botName} ${config.version} is a NodeJS + Baileys WhatsApp bot.\n` +
            `It links devices through a web portal or the Telegram bot @BlackShadowOfficial_bot.`,
        ),
    },
    version: {
      description: 'Show the bot version',
      usage: 'version',
      run: async ({ reply }) => reply(`${config.botName} ${config.version}`),
    },
    uptime: {
      description: 'Show how long the bot has been running',
      usage: 'uptime',
      run: async ({ reply }) => reply(`Uptime: ${formatUptime(uptimeSeconds())}`),
    },
    speed: {
      description: 'Measure command latency',
      usage: 'speed',
      run: async ({ reply, latency }) => reply(`Latency: ${latency} ms`),
    },
    report: {
      description: 'Report a problem to the owner',
      usage: 'report <message>',
      run: async ({ reply, query, sock, sender }) => {
        if (!query) return reply('Usage: report <what went wrong>');
        for (const number of config.ownerNumbers) {
          await sock.sendMessage(`${number}@s.whatsapp.net`, {
            text: `Report from ${sender}\n\n${query}`,
          });
        }
        reply('Report sent to the owner. Thank you.');
      },
    },
    feedback: {
      description: 'Send feedback to the owner',
      usage: 'feedback <message>',
      run: async ({ reply, query, sock }) => {
        if (!query) return reply('Usage: feedback <your message>');
        for (const number of config.ownerNumbers) {
          await sock.sendMessage(`${number}@s.whatsapp.net`, {
            text: `Feedback\n\n${query}`,
          });
        }
        reply('Feedback delivered. Thank you.');
      },
    },
    donate: {
      description: 'Support the bot',
      usage: 'donate',
      run: async ({ reply }) =>
        reply('Support keeps the servers running. Contact the owner for details.'),
    },
    support: {
      description: 'Get support links',
      usage: 'support',
      run: async ({ reply }) =>
        reply(`Portal: ${config.webPortal}\nTelegram: @${config.telegramUsername}`),
    },
    broadcastoptin: {
      description: 'Opt this private chat or admin-controlled group in to owner announcements',
      usage: 'broadcastoptin',
      run: async ({ sock, from, sender, reply }) => {
        if (isGroupJid(from) && !(await isGroupAdmin(sock, from, sender))) {
          return reply('Only a group admin can opt the group in.');
        }
        setBroadcastOptIn(from, true);
        await reply('This chat has opted in to owner announcements. Use .broadcastoptout to leave.');
      },
    },
    broadcastoptout: {
      description: 'Opt this chat out of owner announcements',
      usage: 'broadcastoptout',
      run: async ({ sock, from, sender, reply }) => {
        if (isGroupJid(from) && !(await isGroupAdmin(sock, from, sender))) {
          return reply('Only a group admin can opt the group out.');
        }
        setBroadcastOptIn(from, false);
        await reply('This chat has opted out of owner announcements.');
      },
    },
    changelog: {
      description: 'Show recent changes',
      usage: 'changelog',
      run: async ({ reply }) =>
        reply(
          [
            `${config.version}`,
            '- Web portal pairing with 8-digit codes',
            '- Telegram device link bot',
            '- 278 registered command names across 18 categories',
            '- Group moderation and text tools',
          ].join('\n'),
        ),
    },
    credits: {
      description: 'Show credits',
      usage: 'credits',
      run: async ({ reply }) =>
        reply(`Built by ${config.ownerName}\nRuntime: NodeJS + Baileys`),
    },
    status: {
      description: 'Show runtime status',
      usage: 'status',
      aliases: ['botstatus'],
      run: async ({ reply, sock }) =>
        reply(
          [
            `Connected: ${sock.user ? 'yes' : 'no'}`,
            `Account: ${sock.user?.id?.split(':')[0] || '—'}`,
            `Uptime: ${formatUptime(uptimeSeconds())}`,
            `Mode: ${config.mode}`,
          ].join('\n'),
        ),
    },
    inviteinfo: {
      description: 'Show details for a WhatsApp group invite link',
      usage: 'inviteinfo https://chat.whatsapp.com/...',
      run: async ({ sock, reply, args }) => {
        const match = String(args[0] || '').match(/^https:\/\/chat\.whatsapp\.com\/([a-zA-Z0-9_-]+)$/);
        if (!match) return reply('Usage: inviteinfo https://chat.whatsapp.com/INVITECODE');
        const info = await sock.groupGetInviteInfo(match[1]);
        await reply([
          `Name: ${info.subject || '—'}`,
          `Members: ${info.size ?? '—'}`,
          `Description: ${info.desc || '—'}`,
        ].join('\n'));
      },
    },
    id: {
      description: 'Show the current chat id',
      usage: 'id',
      aliases: ['getjid'],
      run: async ({ reply, from }) => reply(`Chat id: ${from}`),
    },
    myid: {
      description: 'Show your own WhatsApp id',
      usage: 'myid',
      run: async ({ reply, sender }) => reply(`Your id: ${sender}`),
    },
    getpp: {
      description: 'Show a member’s public profile photo',
      usage: 'getpp (reply to a member)',
      run: async ({ sock, from, msg, sender, reply }) => {
        const context = msg.message?.extendedTextMessage?.contextInfo;
        const target = context?.participant || sender;
        try {
          const url = await sock.profilePictureUrl(target, 'image');
          await sock.sendMessage(from, { image: { url }, caption: 'Public profile photo' });
        } catch {
          await reply('This account has no visible profile photo or it cannot be retrieved.');
        }
      },
    },
  },
};

import config from '../config.js';
import { registry, resolve } from '../commands/index.js';
import { buildMenu, buildCategoryMenu, buildCommandHelp } from './menu.js';
import { getGroupSettings, getSettings, bumpCommandCount } from './store.js';
import { argsOf, isGroupJid, isOwner, jidToNumber, textOf } from './utils.js';

const recentGroupMessages = new Map();
const spamWindowMs = 10_000;
const spamMessageLimit = 5;

async function isSenderAdmin(sock, groupJid, senderJid) {
  try {
    const metadata = await sock.groupMetadata(groupJid);
    const participant = metadata.participants.find(
      (p) => jidToNumber(p.id) === jidToNumber(senderJid),
    );
    return participant?.admin === 'admin' || participant?.admin === 'superadmin';
  } catch {
    return false;
  }
}

function containsLink(text) {
  return /(?:https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?)/i.test(text);
}

function messageMediaType(message) {
  if (message?.imageMessage) return 'image';
  if (message?.videoMessage) return 'video';
  if (message?.audioMessage) return 'audio';
  if (message?.documentMessage) return 'document';
  if (message?.stickerMessage) return 'sticker';
  if (message?.contactMessage || message?.contactsArrayMessage) return 'contact';
  if (message?.animatedImageMessage) return 'gif';
  return null;
}

function mentionsEveryone(text, context) {
  const textMentionsAll = /\b(all|everybody|everyone|here)\b/i.test(text || '');
  const mentions = context?.mentionedJid || [];
  return textMentionsAll || mentions.length >= 10;
}

function isViewOnce(message) {
  const image = message?.imageMessage;
  const video = message?.videoMessage;
  return Boolean(image?.viewOnce || video?.viewOnce || message?.viewOnceMessage || message?.viewOnceMessageV2);
}

function isAnimatedGif(message) {
  return Boolean(
    message?.videoMessage?.gifPlayback ||
    message?.animatedImageMessage ||
    message?.documentMessage?.mimetype?.startsWith('image/gif'),
  );
}

function isForeignNumber(sender) {
  const number = jidToNumber(sender);
  return /^\d+$/.test(number) && !number.startsWith('254');
}

async function moderateGroupMessage(sock, msg, text, sender) {
  const from = msg.key.remoteJid;
  if (!isGroupJid(from)) return false;
  const groupSettings = getGroupSettings(from);
  if (!Object.entries(groupSettings).some(([key, value]) =>
    ['antilink', 'antispam', 'antibot', 'antitag', 'antiforward', 'antigif',
      'antiimage', 'antivideo', 'antiaudio', 'anticontact', 'antigroupmention',
      'antiviewonce', 'antiforeign', 'antisticker'].includes(key) && value,
  )) return false;
  if (isOwner(sender) || await isSenderAdmin(sock, from, sender)) return false;
  const message = msg.message || {};
  const context = message.extendedTextMessage?.contextInfo;

  if (groupSettings.antilink && text && containsLink(text)) {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antiforward && (context?.isForwarded || text?.includes('chat.whatsapp.com'))) {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antitag && mentionsEveryone(text, context)) {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antigroupmention && text && /@(?:everyone|all|admins)\b/i.test(text)) {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antiforeign && isForeignNumber(sender)) {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antiviewonce && isViewOnce(message)) {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.anticontact && messageMediaType(message) === 'contact') {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antisticker && messageMediaType(message) === 'sticker') {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antigif && isAnimatedGif(message)) {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antiimage && messageMediaType(message) === 'image') {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antivideo && messageMediaType(message) === 'video') {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antiaudio && messageMediaType(message) === 'audio') {
    try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
    return true;
  }
  if (groupSettings.antibot && msg.key.remoteJid !== sender && msg.key.id?.startsWith('BAE')) {
    try {
      await sock.sendMessage(from, { delete: msg.key });
    } catch (error) {
      console.error('[moderation] failed to remove group link:', error?.message);
    }
    return true;
  }

  if (groupSettings.antispam) {
    const now = Date.now();
    const key = `${from}:${sender}`;
    const timestamps = (recentGroupMessages.get(key) || [])
      .filter((timestamp) => now - timestamp < spamWindowMs);
    timestamps.push(now);
    if (timestamps.length > spamMessageLimit) {
      recentGroupMessages.set(key, timestamps);
      try {
        await sock.sendMessage(from, { delete: msg.key });
      } catch (error) {
        console.error('[moderation] failed to remove spam message:', error?.message);
      }
      return true;
    }
    recentGroupMessages.set(key, timestamps);
    if (recentGroupMessages.size > 5000) {
      const oldest = recentGroupMessages.keys().next().value;
      recentGroupMessages.delete(oldest);
    }
  }
  return false;
}

function isSelfChat(sock, jid) {
  const selfNumbers = [sock.user?.id, sock.user?.lid]
    .map(jidToNumber)
    .filter(Boolean);
  return !isGroupJid(jid) && selfNumbers.includes(jidToNumber(jid));
}

export async function handleMessage(sock, msg) {
  const startedAt = Date.now();
  const from = msg.key.remoteJid;
  if (!from || from === 'status@broadcast') return;

  const text = textOf(msg.message);
  if (!text) return;

  const settings = getSettings();
  const prefix = settings.prefix || config.prefix;
  const mode = settings.mode || config.mode;
  const selfChat = isSelfChat(sock, from);
  const isCategorySelection = /^\d{1,2}$/.test(text.trim());
  if (msg.key.fromMe && !text.startsWith(prefix) && !(selfChat && isCategorySelection)) return;
  const sender = msg.key.participant || msg.key.remoteJid;
  const isGroup = isGroupJid(from);
  const owner = isOwner(sender) || selfChat || Boolean(msg.key.fromMe);
  if (await moderateGroupMessage(sock, msg, text, sender)) return;

  const { command, args, query } = argsOf(text, prefix);

  const reply = async (body) => {
    if (settings.autoTyping) {
      try {
        await sock.sendPresenceUpdate('composing', from);
      } catch (error) {
        console.error('[presence] composing update failed:', error?.message);
      }
    }
    try {
      return await sock.sendMessage(from, { text: body }, { quoted: msg });
    } finally {
      if (settings.autoTyping) {
        try {
          await sock.sendPresenceUpdate('paused', from);
        } catch (error) {
          console.error('[presence] paused update failed:', error?.message);
        }
      }
    }
  };
  const react = (emoji) =>
    sock.sendMessage(from, { react: { text: emoji, key: msg.key } }).catch(() => {});

  // Category number selection from the menu
  if (/^\d{1,2}$/.test(command)) {
    const { categoryOrder } = await import('../commands/index.js');
    const category = categoryOrder[Number(command) - 1];
    if (category) {
      await reply(buildCategoryMenu(category, prefix));
      return;
    }
  }

  if (!command) return;

  if (command === 'menu' || command === 'help') {
    if (args[0]) {
      const help = buildCommandHelp(args[0].toLowerCase(), prefix);
      if (help) {
        await reply(help);
        return;
      }
    }
    await reply(buildMenu({ prefix, mode, speed: Date.now() - startedAt }));
    return;
  }

  const cmd = resolve(command);
  if (!cmd) return;

  if (mode === 'private' && !owner) return;

  if (cmd.ownerOnly && !owner) {
    await reply('This command is restricted to the bot owner.');
    return;
  }

  if (cmd.adminOnly) {
    if (!isGroup) {
      await reply('This command only works inside a group.');
      return;
    }
    const admin = owner || (await isSenderAdmin(sock, from, sender));
    if (!admin) {
      await reply('You need to be a group admin to use this command.');
      return;
    }
  }

  if (cmd.groupOnly && !isGroup) {
    await reply('This command only works inside a group.');
    return;
  }

  const ctx = {
    sock,
    msg,
    from,
    sender,
    isGroup,
    isOwner: owner,
    args,
    query,
    text,
    prefix,
    settings,
    reply,
    react,
    latency: Date.now() - startedAt,
  };

  try {
    await cmd.run(ctx);
    bumpCommandCount();
  } catch (err) {
    console.error(`[command:${command}]`, err?.message);
    await reply(`Command failed: ${err?.message || 'unknown error'}`);
  }
}

export function attachMessageHandler(sock) {
  const handledMessageIds = new Set();
  sock.ev.on('group-participants.update', async (update) => {
    const settings = getGroupSettings(update.id);
    const isWelcome = update.action === 'add' && settings.welcome;
    const isGoodbye = update.action === 'remove' && settings.goodbye;
    if (!isWelcome && !isGoodbye) return;
    const template = isWelcome ? settings.welcomeText : settings.goodbyeText;
    for (const participant of update.participants || []) {
      try {
        const text = String(template)
          .replaceAll('{user}', `@${jidToNumber(participant)}`)
          .replaceAll('{group}', update.id);
        await sock.sendMessage(update.id, { text, mentions: [participant] });
      } catch (error) {
        console.error('[group-events] greeting failed:', error?.message);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;
    for (const msg of messages) {
      const from = msg.key.remoteJid;
      if (!msg.message || !from) continue;
      const selfChat = isSelfChat(sock, from);
      if (msg.key.fromMe) {
        if (type !== 'notify' && type !== 'append') continue;
        if (type === 'append') {
          const timestamp = Number(msg.messageTimestamp?.toNumber?.() ?? msg.messageTimestamp ?? 0);
          const ageSeconds = Date.now() / 1000 - timestamp;
          if (!timestamp || ageSeconds > 120 || ageSeconds < -120) continue;
        }
      } else if (type !== 'notify') {
        continue;
      }

      const messageId = msg.key.id ? `${from}:${msg.key.id}` : null;
      if (messageId && handledMessageIds.has(messageId)) continue;
      if (messageId) {
        handledMessageIds.add(messageId);
        if (handledMessageIds.size > 1000) {
          handledMessageIds.delete(handledMessageIds.values().next().value);
        }
      }

      try {
        if (getSettings().autoRead && typeof sock.readMessages === 'function') {
          try {
            await sock.readMessages([msg.key]);
          } catch (error) {
            console.error('[presence] read receipt failed:', error?.message);
          }
        }
        await handleMessage(sock, msg);
      } catch (err) {
        console.error('Handler error:', err?.message);
      }
    }
  });
}

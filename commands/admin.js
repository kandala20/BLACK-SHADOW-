import { jidToNumber } from '../lib/utils.js';
import {
  addGroupWarning,
  getGroupWarning,
  resetGroupWarning,
  setGroupSetting,
} from '../lib/store.js';

function mentionList(participants) {
  return participants.map((p) => p.id);
}

function protectionToggle(setting, description) {
  return {
    description,
    usage: `${setting} on|off`,
    aliases: [`${setting}-toggle`],
    adminOnly: true,
    groupOnly: true,
    run: async ({ from, reply, args }) => {
      if (!['on', 'off'].includes(String(args[0] || '').toLowerCase())) {
        return reply(`Usage: ${setting} on|off`);
      }
      const enabled = String(args[0]).toLowerCase() === 'on';
      setGroupSetting(from, setting, enabled);
      await reply(`${description.replace(/^Toggle /, '')} is now ${enabled ? 'enabled' : 'disabled'}.`);
    },
  };
}

export default {
  category: 'ADMIN-CMD',
  commands: {
    protectionstatus: {
      description: 'Show every enabled group protection',
      usage: 'protectionstatus',
      aliases: ['securitystatus'],
      adminOnly: true,
      groupOnly: true,
      run: async ({ from, reply }) => {
        const settings = await import('../lib/store.js').then((module) => module.getGroupSettings(from));
        const enabled = ['antilink', 'antispam', 'antibot', 'antitag', 'antiforward',
          'antigif', 'antiimage', 'antivideo', 'antiaudio', 'anticontact',
          'antigroupmention', 'antiviewonce', 'antiforeign', 'antisticker']
          .filter((name) => settings[name]);
        await reply(enabled.length ? `Enabled protections:\n${enabled.join('\n')}` : 'No group protections are enabled.');
      },
      groupactivity: {
        description: 'Show group size and admin counts',
        usage: 'groupactivity',
        aliases: ['members'],
        groupOnly: true,
        run: async ({ sock, from, reply }) => {
          const metadata = await sock.groupMetadata(from);
          const participants = metadata.participants || [];
          const admins = participants.filter((participant) => participant.admin);
          await reply([
            `Group: ${metadata.subject || '—'}`,
            `Members: ${participants.length}`,
            `Admins: ${admins.length}`,
            `Description: ${metadata.desc ? `${metadata.desc.slice(0, 160)}${metadata.desc.length > 160 ? '…' : ''}` : '—'}`,
          ].join('\n'));
        },
      },
      approve: {
        description: 'Approve join requests in the current group',
        usage: 'approve',
        aliases: ['approverequest'],
        adminOnly: true,
        groupOnly: true,
        run: async ({ sock, from, reply }) => {
          if (typeof sock.groupRequestParticipantsList !== 'function') {
            return reply('Join-request approval is not available on this connection.');
          }
          const requests = await sock.groupRequestParticipantsList(from);
          if (!requests.length) return reply('There are no pending join requests.');
          await sock.groupRequestParticipantsUpdate(from, requests.map((request) => request.jid), 'approve');
          await reply(`Approved ${requests.length} join request(s).`);
        },
      },
    },
    antibot: protectionToggle('antibot', 'Toggle bot-message filtering'),
    antitag: protectionToggle('antitag', 'Toggle mass-tag protection'),
    antiforeign: protectionToggle('antiforeign', 'Toggle protection against non-Kenya phone numbers'),
    antiforward: protectionToggle('antiforward', 'Toggle forwarded-message protection'),
    antigif: protectionToggle('antigif', 'Toggle GIF protection'),
    antiimage: protectionToggle('antiimage', 'Toggle image protection'),
    antivideo: protectionToggle('antivideo', 'Toggle video protection'),
    antiaudio: protectionToggle('antiaudio', 'Toggle audio protection'),
    anticontact: protectionToggle('anticontact', 'Toggle contact-card protection'),
    antigroupmention: protectionToggle('antigroupmention', 'Toggle group-wide text mention protection'),
    antiviewonce: protectionToggle('antiviewonce', 'Toggle view-once media protection'),
    antisticker: protectionToggle('antisticker', 'Toggle sticker protection'),
    tagall: {
      description: 'Mention every member in the group',
      usage: 'tagall [message]',
      aliases: ['all'],
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply, query }) => {
        const meta = await sock.groupMetadata(from);
        const ids = mentionList(meta.participants);
        await sock.sendMessage(from, {
          text: `${query || 'Attention everyone'}\n\n${ids.map((id) => `@${jidToNumber(id)}`).join(' ')}`,
          mentions: ids,
        });
      },
    },
    hidetag: {
      description: 'Mention everyone without showing the list',
      usage: 'hidetag [message]',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, query }) => {
        const meta = await sock.groupMetadata(from);
        const ids = mentionList(meta.participants);
        await sock.sendMessage(from, { text: query || 'Attention everyone', mentions: ids });
      },
    },
    promote: {
      description: 'Make a member a group admin',
      usage: 'promote @member',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, msg, reply }) => {
        const target = msg.message?.extendedTextMessage?.contextInfo?.participant;
        if (!target) return reply('Reply to the member you want to promote.');
        await sock.groupParticipantsUpdate(from, [target], 'promote');
        reply('Member promoted to admin.');
      },
    },
    demote: {
      description: 'Remove admin rights from a member',
      usage: 'demote @member',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, msg, reply }) => {
        const target = msg.message?.extendedTextMessage?.contextInfo?.participant;
        if (!target) return reply('Reply to the admin you want to demote.');
        await sock.groupParticipantsUpdate(from, [target], 'demote');
        reply('Admin rights removed.');
      },
    },
    kick: {
      description: 'Remove a member from the group',
      usage: 'kick @member',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, msg, reply }) => {
        const target = msg.message?.extendedTextMessage?.contextInfo?.participant;
        if (!target) return reply('Reply to the member you want to remove.');
        await sock.groupParticipantsUpdate(from, [target], 'remove');
        reply('Member removed from the group.');
      },
    },
    add: {
      description: 'Add a number to the group',
      usage: 'add 254712345678',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply, args }) => {
        const number = String(args[0] || '').replace(/[^0-9]/g, '');
        if (!number) return reply('Usage: add 254712345678');
        await sock.groupParticipantsUpdate(from, [`${number}@s.whatsapp.net`], 'add');
        reply('Member added.');
      },
    },
    mute: {
      description: 'Only admins can send messages',
      usage: 'mute',
      aliases: ['close'],
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        await sock.groupSettingUpdate(from, 'announcement');
        reply('Group muted. Only admins can post.');
      },
    },
    unmute: {
      description: 'Let every member send messages',
      usage: 'unmute',
      aliases: ['open'],
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        await sock.groupSettingUpdate(from, 'not_announcement');
        reply('Group unmuted. Everyone can post.');
      },
    },
    antilink: {
      description: 'Toggle link blocking in this group',
      usage: 'antilink on|off',
      adminOnly: true,
      groupOnly: true,
      run: async ({ from, reply, args }) => {
        const enabled = args[0] !== 'off';
        setGroupSetting(from, 'antilink', enabled);
        reply(`Anti-link is now ${enabled ? 'on' : 'off'}.`);
      },
    },
    antispam: {
      description: 'Toggle spam detection in this group',
      usage: 'antispam on|off',
      adminOnly: true,
      groupOnly: true,
      run: async ({ from, reply, args }) => {
        const enabled = args[0] !== 'off';
        setGroupSetting(from, 'antispam', enabled);
        reply(`Anti-spam is now ${enabled ? 'on' : 'off'}.`);
      },
    },
    welcome: {
      description: 'Toggle welcome messages',
      usage: 'welcome on|off',
      adminOnly: true,
      groupOnly: true,
      run: async ({ from, reply, args }) => {
        const enabled = args[0] !== 'off';
        setGroupSetting(from, 'welcome', enabled);
        reply(`Welcome messages ${enabled ? 'enabled' : 'disabled'}.`);
      },
    },
    goodbye: {
      description: 'Toggle goodbye messages',
      usage: 'goodbye on|off',
      adminOnly: true,
      groupOnly: true,
      run: async ({ from, reply, args }) => {
        const enabled = args[0] !== 'off';
        setGroupSetting(from, 'goodbye', enabled);
        reply(`Goodbye messages ${enabled ? 'enabled' : 'disabled'}.`);
      },
    },
    setwelcome: {
      description: 'Set the welcome message',
      usage: 'setwelcome <text>',
      adminOnly: true,
      groupOnly: true,
      run: async ({ from, reply, query }) => {
        if (!query) return reply('Usage: setwelcome Welcome to the group!');
        setGroupSetting(from, 'welcomeText', query);
        reply('Welcome message saved.');
      },
    },
    setgoodbye: {
      description: 'Set the goodbye message',
      usage: 'setgoodbye <text>',
      adminOnly: true,
      groupOnly: true,
      run: async ({ from, reply, query }) => {
        if (!query) return reply('Usage: setgoodbye See you soon!');
        setGroupSetting(from, 'goodbyeText', query);
        reply('Goodbye message saved.');
      },
    },
    groupinfo: {
      description: 'Show group details',
      usage: 'groupinfo',
      aliases: ['groupstats'],
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        const meta = await sock.groupMetadata(from);
        reply(
          [
            `Name: ${meta.subject}`,
            `Members: ${meta.participants.length}`,
            `Admins: ${meta.participants.filter((p) => p.admin).length}`,
            `Created: ${new Date(meta.creation * 1000).toDateString()}`,
            `Description: ${meta.desc || '—'}`,
          ].join('\n'),
        );
      },
    },
    getgroupdesc: {
      description: 'Show the current group description',
      usage: 'getgroupdesc',
      aliases: ['getgdesc'],
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        const meta = await sock.groupMetadata(from);
        await reply(meta.desc || 'This group has no description.');
      },
    },
    getgroupprofile: {
      description: 'Show the group profile photo',
      usage: 'getgroupprofile',
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        try {
          const url = await sock.profilePictureUrl(from, 'image');
          await sock.sendMessage(from, { image: { url }, caption: 'Group profile photo' });
        } catch {
          await reply('Could not retrieve the group profile photo right now.');
        }
      },
    },
    setgroupprofile: {
      description: 'Set the group profile photo from a replied-to image',
      usage: 'setgroupprofile (reply to an image)',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, msg, reply }) => {
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const image = quoted?.imageMessage || msg.message?.imageMessage;
        if (!image) return reply('Reply to an image with .setgroupprofile.');
        if (Number(image.fileLength || 0) > 5 * 1024 * 1024) {
          return reply('The group profile image must be 5 MB or smaller.');
        }
        const message = quoted ? { imageMessage: image } : msg.message;
        const buffer = await sock.downloadMediaMessage({ message, key: msg.key });
        await sock.updateProfilePicture(from, buffer);
        await reply('Group profile photo updated.');
      },
    },
    groupname: {
      description: 'Rename the group',
      usage: 'groupname <new name>',
      aliases: ['setgname'],
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply, query }) => {
        if (!query) return reply('Usage: groupname New group name');
        await sock.groupUpdateSubject(from, query);
        reply('Group renamed.');
      },
    },
    groupdesc: {
      description: 'Change the group description',
      usage: 'groupdesc <text>',
      aliases: ['setdesc', 'setgdesc'],
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply, query }) => {
        if (!query) return reply('Usage: groupdesc New description');
        await sock.groupUpdateDescription(from, query);
        reply('Group description updated.');
      },
    },
    lockgroup: {
      description: 'Lock group settings to admins only',
      usage: 'lockgroup',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        await sock.groupSettingUpdate(from, 'locked');
        reply('Group settings locked to admins.');
      },
    },
    unlockgroup: {
      description: 'Let members change group settings',
      usage: 'unlockgroup',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        await sock.groupSettingUpdate(from, 'unlocked');
        reply('Group settings unlocked.');
      },
    },
    resetlink: {
      description: 'Generate a fresh invite link',
      usage: 'resetlink',
      aliases: ['revoke', 'revokelink'],
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        const code = await sock.groupRevokeInvite(from);
        reply(`New invite link:\nhttps://chat.whatsapp.com/${code}`);
      },
    },
    link: {
      description: 'Show the current group invite link',
      usage: 'link',
      aliases: ['grouplink'],
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        const code = await sock.groupInviteCode(from);
        await reply(`Group invite link:\nhttps://chat.whatsapp.com/${code}`);
      },
    },
    poll: {
      description: 'Create a group poll with two or more choices',
      usage: 'poll Question | Choice 1 | Choice 2',
      groupOnly: true,
      run: async ({ sock, from, reply, query }) => {
        const [name, ...values] = query.split('|').map((part) => part.trim()).filter(Boolean);
        if (!name || values.length < 2 || values.length > 12) {
          return reply('Usage: poll Question | Choice 1 | Choice 2 (up to 12 choices)');
        }
        await sock.sendMessage(from, {
          poll: { name: name.slice(0, 256), values: values.map((value) => value.slice(0, 100)), selectableCount: 1 },
        });
      },
    },
    listadmins: {
      description: 'List the group admins',
      usage: 'listadmins',
      aliases: ['staff'],
      groupOnly: true,
      run: async ({ sock, from, reply }) => {
        const meta = await sock.groupMetadata(from);
        const admins = meta.participants.filter((p) => p.admin);
        reply(
          admins.length
            ? admins.map((p) => `@${jidToNumber(p.id)}`).join('\n')
            : 'This group has no admins.',
        );
      },
    },
    warn: {
      description: 'Record a warning for a member',
      usage: 'warn @member [reason]',
      adminOnly: true,
      groupOnly: true,
      run: async ({ sock, from, msg, reply, query }) => {
        const target = msg.message?.extendedTextMessage?.contextInfo?.participant;
        if (!target) return reply('Reply to the member you want to warn.');
        const count = addGroupWarning(from, target);
        await sock.sendMessage(from, {
          text: `Warning ${count} for @${jidToNumber(target)}${query ? `\nReason: ${query}` : ''}`,
          mentions: [target],
        });
        if (count >= 3) {
          await sock.sendMessage(from, {
            text: `@${jidToNumber(target)} has reached 3 warnings. An admin will review this member.`,
            mentions: [target],
          });
        }
      },
    },
    warnings: {
      description: 'Show a member warning count',
      usage: 'warnings (reply to a member)',
      groupOnly: true,
      run: async ({ msg, from, sender, reply }) => {
        const target = msg.message?.extendedTextMessage?.contextInfo?.participant || sender;
        await reply(`Warnings for @${jidToNumber(target)}: ${getGroupWarning(from, target)}`);
      },
    },
    resetwarn: {
      description: 'Reset a member warning count',
      usage: 'resetwarn (reply to a member)',
      adminOnly: true,
      groupOnly: true,
      run: async ({ msg, from, reply }) => {
        const target = msg.message?.extendedTextMessage?.contextInfo?.participant;
        if (!target) return reply('Reply to the member whose warnings should be reset.');
        resetGroupWarning(from, target);
        await reply('Member warning count reset.');
      },
    },
  },
};

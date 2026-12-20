import { getEconomyAccount, updateEconomyAccount } from '../lib/store.js';

function formatCoins(balance) {
  return `${Number(balance).toLocaleString()} coins`;
}

export default {
  category: 'ECONOMY-CMD',
  commands: {
    balance: {
      description: 'Show your bot economy balance',
      usage: 'balance',
      aliases: ['bal', 'wallet'],
      run: async ({ reply, sender }) => {
        const account = getEconomyAccount(sender);
        await reply(`Balance: ${formatCoins(account.balance)}`);
      },
    },
    daily: {
      description: 'Claim a daily coin reward',
      usage: 'daily',
      run: async ({ reply, sender }) => {
        const account = getEconomyAccount(sender);
        const now = Date.now();
        const elapsed = now - Number(account.lastDaily || 0);
        if (elapsed < 24 * 60 * 60 * 1000) {
          const hours = Math.ceil((24 * 60 * 60 * 1000 - elapsed) / 3600000);
          return reply(`Daily reward available again in ${hours} hour(s).`);
        }
        const reward = 250;
        const next = updateEconomyAccount(sender, {
          balance: account.balance + reward,
          lastDaily: now,
        });
        await reply(`Daily reward claimed: ${formatCoins(reward)}\nBalance: ${formatCoins(next.balance)}`);
      },
    },
    work: {
      description: 'Complete a local work task for coins',
      usage: 'work',
      run: async ({ reply, sender }) => {
        const account = getEconomyAccount(sender);
        const now = Date.now();
        const elapsed = now - Number(account.lastWork || 0);
        if (elapsed < 10 * 60 * 1000) {
          const minutes = Math.ceil((10 * 60 * 1000 - elapsed) / 60000);
          return reply(`Work again in ${minutes} minute(s).`);
        }
        const earnings = 25 + Math.floor(Math.random() * 76);
        const next = updateEconomyAccount(sender, {
          balance: account.balance + earnings,
          lastWork: now,
        });
        await reply(`Work completed: ${formatCoins(earnings)}\nBalance: ${formatCoins(next.balance)}`);
      },
    },
    shop: {
      description: 'Show local shop items',
      usage: 'shop',
      run: async ({ reply }) => reply([
        '1. Sticker Pack — 500 coins',
        '2. Profile Badge — 1,000 coins',
        'Use these commands as fun economy records; no real money is involved.',
      ].join('\n')),
    },
  },
};

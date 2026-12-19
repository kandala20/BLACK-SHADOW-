/**
 * BLACK SHADOW — central configuration.
 * Every value can be overridden with an environment variable so the same
 * application can be deployed to Railway, Render, Pterodactyl, or a VPS.
 */
const env = process.env;

const ownerNumbers = (env.OWNER_NUMBERS || '254743760083')
  .split(',')
  .map((n) => n.replace(/[^0-9]/g, ''))
  .filter(Boolean);

export default {
  botName: env.BOT_NAME || 'KANDALA TECH® ULTIMATE BOT',
  ownerName: env.OWNER_NAME || 'KANDALA TECH',
  ownerNumbers,
  prefix: env.PREFIX || '.',
  mode: (env.MODE || 'public').toLowerCase(),
  version: env.VERSION || 'v1.0.0',
  platform: env.PLATFORM || 'Pterodactyl',
  timezone: env.TZ || 'Africa/Nairobi',

  // Session storage
  // On Railway this must match the Volume Mount Path: /app/session
  sessionDir: env.SESSION_DIR || '/app/session',
  pairPhone: (env.PAIR_PHONE || '').replace(/[^0-9]/g, ''),

  // Pairing request expiration
  pairingTtlMinutes: Number(env.PAIRING_TTL_MINUTES || 10),

  // Telegram device-link bot
  telegramToken: env.TELEGRAM_BOT_TOKEN || '',
  telegramUsername: env.TELEGRAM_BOT_USERNAME || 'BlackShadowOfficial_bot',

  // Optional third-party API used by the download / anime / AI commands
  apiBase: env.API_BASE || '',
  apiKey: env.API_KEY || '',
  aiBase: env.AI_BASE || '',
  aiKey: env.AI_KEY || '',
  aiModel: env.AI_MODEL || 'gemini-2.5-flash',

  // Behaviour switches
  autoRead: env.AUTO_READ !== 'false',
  autoTyping: env.AUTO_TYPING === 'true',
  autoStatusView: env.AUTO_STATUS_VIEW === 'true',
  maxWarn: Number(env.MAX_WARN || 3),

  webPortal: env.WEB_PORTAL || '',
  repoUrl: env.REPO_URL || 'https://github.com/kandala20/BLACK-SHADOW-',
};

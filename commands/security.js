const suspiciousPatterns = [
  /\b(?:free-?gift|win-?(?:cash|phone|prize)|verify(?:-?account)?|claim-?(?:now|prize))\b/i,
  /\b(?:login|signin|password|otp|seed-?phrase|wallet)\b/i,
  /(?:bit\.ly|tinyurl\.com|t\.co|is\.gd|cutt\.ly)\//i,
];

export default {
  category: 'SECURITY-CMD',
  commands: {
    safelink: {
      description: 'Run local suspicious-link heuristics',
      usage: 'safelink <url>',
      aliases: ['linkcheck', 'scanlink'],
      run: async ({ reply, args }) => {
        const url = String(args[0] || '');
        if (!/^https?:\/\//i.test(url)) return reply('Usage: safelink https://example.com');
        const suspicious = suspiciousPatterns.some((pattern) => pattern.test(url));
        await reply([
          `URL: ${url}`,
          `Risk: ${suspicious ? 'Suspicious — do not enter credentials' : 'No obvious credential-lure pattern found'}`,
          'This is a local heuristic only, not a malware or phishing guarantee.',
          'Verify the domain manually and open unknown links in a sandboxed browser.',
        ].join('\n'));
      },
    },
    suspiciouslink: {
      description: 'Explain suspicious patterns in a link',
      usage: 'suspiciouslink <url>',
      run: async ({ reply, args }) => {
        const url = String(args[0] || '');
        if (!/^https?:\/\//i.test(url)) return reply('Usage: suspiciouslink https://example.com');
        const matches = suspiciousPatterns
          .filter((pattern) => pattern.test(url))
          .length;
        await reply(matches
          ? `Suspicious signals found: ${matches}. Do not enter a password or verification code.`
          : 'No suspicious keywords or shorteners were found locally. Verify the domain manually.');
      },
    },
    accountsecurity: {
      description: 'Show safe account security recommendations',
      usage: 'accountsecurity',
      aliases: ['securitytips', 'securitycheck'],
      run: async ({ reply }) => reply([
        '1. Never share WhatsApp pairing or verification codes.',
        '2. Enable WhatsApp two-step verification.',
        '3. Review linked devices regularly.',
        '4. Protect the session volume and hosting credentials.',
        '5. Use unique passwords and rotate API keys periodically.',
      ].join('\n')),
    },
    recoveryguide: {
      description: 'Show legitimate WhatsApp account recovery steps',
      usage: 'recoveryguide',
      aliases: ['accountrecovery'],
      run: async ({ reply }) => reply([
        '1. Keep the SIM active and verify your number with WhatsApp.',
        '2. Use WhatsApp’s official “Forgot PIN” or account-support flow.',
        '3. Review and remove unknown linked devices.',
        '4. Contact WhatsApp Support only through the official app or website.',
        '5. Never pay an unsolicited agent or provide pairing codes.',
      ].join('\n')),
    },
    privacycheck: {
      description: 'Review the bot privacy-related settings',
      usage: 'privacycheck',
      run: async ({ reply, settings }) => reply([
        `Auto-read: ${(settings.autoRead ?? true) ? 'on' : 'off'}`,
        `Auto-status-view: ${(settings.autoStatusView ?? false) ? 'on' : 'off'}`,
        `Auto-typing: ${(settings.autoTyping ?? false) ? 'on' : 'off'}`,
        'Recommendation: keep status-view off unless explicitly needed.',
      ].join('\n')),
    },
    abuseprevention: {
      description: 'Show responsible automation and abuse-prevention guidance',
      usage: 'abuseprevention',
      run: async ({ reply }) => reply([
        'Send broadcasts only to opted-in chats.',
        'Apply rate limits and retain audit logs.',
        'Do not scrape, track, impersonate, or bypass privacy controls.',
        'Remove consent information promptly when it is withdrawn.',
      ].join('\n')),
    },
  },
};

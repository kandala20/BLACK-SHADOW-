export default {
  category: 'SEARCH-CMD',
  commands: {
    search: {
      description: 'Show a privacy-friendly public search link',
      usage: 'search <query>',
      run: async ({ reply, query }) => {
        if (!query) return reply('Usage: search <terms>');
        await reply(`Search result link:\nhttps://duckduckgo.com/?q=${encodeURIComponent(query)}`);
      },
    },
    duckduckgo: {
      description: 'Create a DuckDuckGo search link',
      usage: 'duckduckgo <query>',
      run: async ({ reply, query }) => {
        if (!query) return reply('Usage: duckduckgo <terms>');
        await reply(`https://duckduckgo.com/?q=${encodeURIComponent(query)}`);
      },
    },
  },
};

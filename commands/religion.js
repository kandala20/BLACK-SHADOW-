import axios from 'axios';

export default {
  category: 'RELIGION-CMD',
  commands: {
    quran: {
      description: 'Read a Quran verse by surah and ayah',
      usage: 'quran <surah> <ayah>',
      run: async ({ reply, args }) => {
        const surah = Number(args[0] || 1);
        const ayah = Number(args[1] || 1);
        if (!Number.isInteger(surah) || surah < 1 || surah > 114 ||
            !Number.isInteger(ayah) || ayah < 1) {
          return reply('Usage: quran <surah 1-114> <ayah>');
        }
        try {
          const { data } = await axios.get(
            `https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/en.asad`,
            { timeout: 15000 },
          );
          const verse = data?.data;
          if (!verse) return reply('That verse could not be found.');
          await reply(`Surah ${verse.surah?.englishName || surah}, Ayah ${verse.numberInSurah}\n${verse.text}`);
        } catch {
          await reply('The public Quran API is unavailable right now.');
        }
      },
    },
    bible: {
      description: 'Look up a Bible verse through a public API',
      usage: 'bible <book chapter:verse>',
      run: async ({ reply, query }) => {
        if (!query) return reply('Usage: bible John 3:16');
        try {
          const { data } = await axios.get(
            `https://bible-api.com/${encodeURIComponent(query)}`,
            { timeout: 15000 },
          );
          if (!data?.text) return reply('That verse could not be found.');
          await reply(`${data.reference}\n${data.text.trim()}`);
        } catch {
          await reply('The public Bible API is unavailable right now.');
        }
      },
    },
    dua: {
      description: 'Share a general supplication in English',
      usage: 'dua',
      run: async ({ reply }) => reply(
        'اللهم اهدنا ووفقنا وارزقنا الخير في الدنيا والآخرة.\n'
        + 'O Allah, guide us, grant us success, and give us good in this life and the next.',
      ),
    },
  },
};

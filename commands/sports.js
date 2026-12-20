import axios from 'axios';

async function espnScores(sport, league) {
  const { data } = await axios.get(
    `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/scoreboard`,
    { timeout: 15000 },
  );
  return data?.events || [];
}

export default {
  category: 'SPORT-CMD',
  commands: {
    sportsleagues: {
      description: 'List leagues supported by public sports score feeds',
      usage: 'sportsleagues',
      aliases: ['sportzleagues'],
      run: async ({ reply }) => reply([
        'Football: EPL',
        'Football: Champions League',
        'Basketball: NBA',
        'Baseball: MLB',
      ].join('\n')),
    },
    sportz: {
      description: 'Show recent EPL football scores',
      usage: 'sportz',
      aliases: ['epl'],
      run: async ({ reply }) => {
        try {
          const events = await espnScores('soccer', 'eng.1');
          if (!events.length) return reply('No EPL score data is available right now.');
          await reply(events.slice(0, 8).map((event) => {
            const competitors = event.competitions?.[0]?.competitors || [];
            const teams = competitors.map((team) =>
              `${team.team?.abbreviation || team.team?.shortDisplayName}: ${team.score ?? '-'}`,
            ).join(' — ');
            return `${event.name || 'Match'}\n${teams}`;
          }).join('\n\n'));
        } catch {
          await reply('The public sports scoreboard is unavailable right now.');
        }
      },
    },
    sportschedule: {
      description: 'Show upcoming EPL fixtures',
      usage: 'sportschedule',
      aliases: ['sportzfixtures'],
      run: async ({ reply }) => {
        try {
          const events = await espnScores('soccer', 'eng.1');
          const upcoming = events
            .filter((event) => event.status?.type?.state !== 'post')
            .slice(0, 8);
          if (!upcoming.length) return reply('No upcoming EPL fixtures are available.');
          await reply(upcoming.map((event) =>
            `${String(event.date || '').slice(0, 16).replace('T', ' ')} — ${event.name}`,
          ).join('\n'));
        } catch {
          await reply('The public sports schedule is unavailable right now.');
        }
      },
    },
    sportsnews: {
      description: 'Show public EPL headline links',
      usage: 'sportsnews',
      aliases: ['sportznews'],
      run: async ({ reply }) => {
        try {
          const { data } = await axios.get(
            'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news',
            { timeout: 15000 },
          );
          const articles = data?.articles || [];
          if (!articles.length) return reply('No public sports news is available right now.');
          await reply(articles.slice(0, 5).map((article, index) =>
            `${index + 1}. ${article.headline}\n${article.links?.web?.href || ''}`,
          ).join('\n\n'));
        } catch {
          await reply('The public sports news feed is unavailable right now.');
        }
      },
    },
  },
};

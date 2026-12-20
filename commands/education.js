export default {
  category: 'EDUCATION-CMD',
  commands: {
    studytimer: {
      description: 'Create a Pomodoro-style study timer plan',
      usage: 'studytimer [minutes]',
      run: async ({ reply, args }) => {
        const minutes = Math.min(120, Math.max(1, Number(args[0]) || 25));
        await reply([
          `Study timer: ${minutes} minutes`,
          'During the session: phone on Do Not Disturb.',
          `Break: ${Math.max(5, Math.round(minutes / 5))} minutes.`,
        ].join('\n'));
      },
    },
    timetable: {
      description: 'Create a simple study timetable',
      usage: 'timetable',
      run: async ({ reply }) => reply([
        'MON  — 7:00–8:00 Focus',
        'TUE  — 7:00–8:00 Revision',
        'WED  — 7:00–8:00 Practice',
        'THU  — 7:00–8:00 Review',
        'FRI  — 7:00–8:00 Projects',
        'SAT  — 9:00–11:00 Weekly review',
        'SUN  — Rest and planning',
      ].join('\n')),
    },
    quiz: {
      description: 'Ask a local general knowledge quiz',
      usage: 'quiz',
      run: async ({ reply }) => {
        const questions = [
          'Which planet is known as the Red Planet? A) Venus B) Mars C) Jupiter',
          'What is the capital of Kenya? A) Nairobi B) Mombasa C) Kisumu',
          'How many sides does a triangle have? A) 2 B) 3 C) 4',
        ];
        await reply(questions[Math.floor(Math.random() * questions.length)]);
      },
    },
    acronyms: {
      description: 'Explain common common technology acronyms',
      usage: 'acronyms <term>',
      run: async ({ reply, query }) => {
        const lookup = {
          api: 'Application Programming Interface',
          otp: 'One-Time Password',
          qr: 'Quick Response',
          url: 'Uniform Resource Locator',
          vpn: 'Virtual Private Network',
          json: 'JavaScript Object Notation',
        };
        const term = String(query || '').trim().toLowerCase();
        if (!term) return reply('Usage: acronyms api');
        await reply(lookup[term] ? `${term.toUpperCase()} — ${lookup[term]}` : `No local definition found for ${term}.`);
      },
    },
  },
};

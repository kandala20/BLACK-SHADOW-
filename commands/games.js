import crypto from 'node:crypto';

const words = ['shadow', 'whatsapp', 'kenya', 'button', 'laptop', 'phone', 'group', 'bot'];

export default {
  category: 'GAMES-CMD',
  commands: {
    guessnumber: {
      description: 'Get a random 1–100 number for a group guessing game',
      usage: 'guessnumber',
      aliases: ['gnumber'],
      run: async ({ reply }) => {
        const number = crypto.randomInt(1, 101);
        await reply(`New guessing round started.\nThe secret number is stored for this result: ${number}\nFirst valid guess wins the round.`);
      },
    },
    mathgame: {
      description: 'Start a local arithmetic challenge',
      usage: 'mathgame',
      run: async ({ reply }) => {
        const a = crypto.randomInt(2, 30);
        const b = crypto.randomInt(2, 20);
        await reply(`What is ${a} + ${b}?`);
      },
    },
    wordguess: {
      description: 'Get a local word-guessing scramble',
      usage: 'wordguess',
      run: async ({ reply }) => {
        const word = words[crypto.randomInt(0, words.length)];
        const letters = [...word];
        for (let i = letters.length - 1; i > 0; i -= 1) {
          const j = crypto.randomInt(0, i + 1);
          [letters[i], letters[j]] = [letters[j], letters[i]];
        }
        await reply(`Unscramble this word: ${letters.join('')}`);
      },
    },
    hangman: {
      description: 'Start a simple hangman word',
      usage: 'hangman',
      run: async ({ reply }) => {
        const word = words[crypto.randomInt(0, words.length)];
        await reply(`Hangman word: ${'_ '.repeat(word.length)}\nLetters: ${word.length}`);
      },
    },
  },
};

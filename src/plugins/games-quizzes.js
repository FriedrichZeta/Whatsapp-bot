// Guess-the-answer quizzes: type the answer in the chat, first one right wins.
import { quizCommand } from './lib/games-quiz.js';
import { shuffle } from './lib/games-engine.js';
import { TEBAK_KATA, SUSUN_KATA } from './data/games-words.js';
import { ASAH_OTAK, CAK_LONTONG, SIAPAKAH_AKU } from './data/games-riddles.js';
import { COUNTRIES } from './data/games-countries.js';
import { ELEMENTS } from './data/games-elements.js';
import { TEBAK_EMOJI } from './data/games-emoji.js';
import { PERIBAHASA } from './data/games-peribahasa.js';
import { TRIVIA } from './data/games-trivia.js';

/** Scrambles each word's letters (never giving back the word itself). */
export function scramble(word, rng) {
  return word
    .split(' ')
    .map((w) => {
      if (new Set(w).size < 2) return w;
      for (let i = 0; i < 10; i++) {
        const s = shuffle([...w], rng).join('');
        if (s !== w) return s;
      }
      return [...w].reverse().join('');
    })
    .join(' / ');
}

const up = (s) => s.toUpperCase();

export default {
  category: 'game',
  commands: [
    quizCommand({
      name: 'tebakkata', aliases: ['guessword'], desc: 'Guess the word from a clue (Indonesian)',
      game: 'tebakkata', title: 'Tebak Kata', emoji: '🔤', bank: TEBAK_KATA, prize: 40,
      ask: (e) => `📝 Petunjuk: *${e.clue}*\n🔠 ${e.answer.replace(/\S/g, '_ ').trim()} (${e.answer.replace(/ /g, '').length} huruf)`,
      answers: (e) => [e.answer, ...(e.alts || [])],
    }),
    quizCommand({
      name: 'asahotak', aliases: ['brainteaser'], desc: 'Brain teaser (Indonesian)',
      game: 'asahotak', title: 'Asah Otak', emoji: '🧠', bank: ASAH_OTAK, prize: 50,
      ask: (e) => `🤔 ${e.q}`,
      answers: (e) => [e.a, ...(e.alts || [])],
    }),
    quizCommand({
      name: 'caklontong', aliases: ['trickriddle'], desc: 'Silly trick riddle with a funny explanation (Indonesian)',
      game: 'caklontong', title: 'Cak Lontong', emoji: '🤪', bank: CAK_LONTONG, prize: 50,
      ask: (e) => `😜 ${e.q}\n_Jawaban nyeleneh diterima, asal benar!_`,
      answers: (e) => [e.a, ...(e.alts || [])],
      explain: (e) => e.why,
    }),
    quizCommand({
      name: 'susunkata', aliases: ['unscramble'], desc: 'Unscramble the letters into a word (Indonesian)',
      game: 'susunkata', title: 'Susun Kata', emoji: '🔀', bank: SUSUN_KATA, prize: 40,
      ask: (e, ctx) => `🔀 Susun huruf ini: *${up(scramble(e.word, ctx.rng))}*\n🏷️ Kategori: ${e.cat}`,
      answers: (e) => [e.word],
    }),
    quizCommand({
      name: 'tebakbendera', aliases: ['guessflag'], desc: 'Which country has this flag?',
      game: 'tebakbendera', title: 'Tebak Bendera', emoji: '🏳️', bank: COUNTRIES, prize: 30,
      ask: (e) => `Bendera negara apa ini?\n\n${e.flag}`,
      display: (e) => (e.name === e.en ? e.name : `${e.name} (${e.en})`),
      answers: (e) => [e.name, e.en, ...(e.alts || [])],
    }),
    quizCommand({
      name: 'tebakibukota', aliases: ['capital', 'ibukota'], desc: 'Name the capital city of a country',
      game: 'tebakibukota', title: 'Tebak Ibukota', emoji: '🏙️', bank: COUNTRIES, prize: 30,
      ask: (e) => `Apa ibu kota negara *${e.name}* ${e.flag}?`,
      display: (e) => e.capital,
      answers: (e) => [e.capital, ...(e.capAlts || [])],
    }),
    quizCommand({
      name: 'tebakkimia', aliases: ['element', 'kimia'], desc: 'Name the chemical element from its symbol',
      game: 'tebakkimia', title: 'Tebak Kimia', emoji: '⚗️', bank: ELEMENTS, prize: 35,
      ask: (e) => `Unsur kimia apa yang lambangnya *${e.symbol}*? 🧪\n_(Nomor atom ${e.number}. Nama Indonesia atau Inggris boleh.)_`,
      display: (e) => (e.name === e.en ? e.name : `${e.name} (${e.en})`),
      answers: (e) => [e.name, e.en, ...e.alts],
    }),
    quizCommand({
      name: 'tebakemoji', aliases: ['emojiquiz'], desc: 'Guess the thing, film or phrase from emojis',
      game: 'tebakemoji', title: 'Tebak Emoji', emoji: '😎', bank: TEBAK_EMOJI, prize: 40,
      ask: (e) => `${e.e}\n\n🏷️ Kategori: ${e.cat}`,
      answers: (e) => [e.a, ...(e.alts || [])],
    }),
    quizCommand({
      name: 'siapakahaku', aliases: ['whoami', 'siapaaku'], desc: 'Guess who or what I am from the clues (Indonesian)',
      game: 'siapakahaku', title: 'Siapakah Aku', emoji: '🕵️', bank: SIAPAKAH_AKU, prize: 45,
      ask: (e) => `${e.clues.map((c, i) => `${i + 1}. ${c}`).join('\n')}\n\n❓ *Siapakah aku?*`,
      answers: (e) => [e.a, ...(e.alts || [])],
    }),
    quizCommand({
      name: 'lengkapikalimat', aliases: ['peribahasa'], desc: 'Complete the Indonesian proverb',
      game: 'lengkapikalimat', title: 'Lengkapi Peribahasa', emoji: '📜', bank: PERIBAHASA, prize: 40,
      ask: (e) => `Lengkapi peribahasa ini:\n\n_"${e.q}"_`,
      answers: (e) => [e.a, ...(e.alts || [])],
      explain: (e) => `Artinya: ${e.arti}`,
    }),
    quizCommand({
      name: 'trivia', aliases: ['quiz'], desc: 'General knowledge quiz (English)',
      game: 'trivia', title: 'Trivia', emoji: '❓', bank: TRIVIA, prize: 40,
      ask: (e) => `🧐 ${e.q}`,
      answers: (e) => [e.a, ...(e.alts || [])],
    }),
  ],
};

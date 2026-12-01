// Phonetic English -> Kannada transliteration helper for newsroom writing.

const INDEPENDENT_VOWELS = [
  ['aa', 'ಆ'],
  ['ee', 'ಈ'],
  ['ii', 'ಈ'],
  ['oo', 'ಊ'],
  ['uu', 'ಊ'],
  ['ai', 'ಐ'],
  ['au', 'ಔ'],
  ['ou', 'ಔ'],
  ['ru', 'ಋ'],
  ['A', 'ಆ'],
  ['I', 'ಈ'],
  ['U', 'ಊ'],
  ['E', 'ಏ'],
  ['O', 'ಓ'],
  ['R', 'ಋ'],
  ['a', 'ಅ'],
  ['i', 'ಇ'],
  ['u', 'ಉ'],
  ['e', 'ಎ'],
  ['o', 'ಒ'],
];

const MATRAS = [
  ['aa', 'ಾ'],
  ['ee', 'ೀ'],
  ['ii', 'ೀ'],
  ['oo', 'ೂ'],
  ['uu', 'ೂ'],
  ['ai', 'ೈ'],
  ['au', 'ೌ'],
  ['ou', 'ೌ'],
  ['ru', 'ೃ'],
  ['A', 'ಾ'],
  ['I', 'ೀ'],
  ['U', 'ೂ'],
  ['E', 'ೇ'],
  ['O', 'ೋ'],
  ['R', 'ೃ'],
  ['a', ''],
  ['i', 'ಿ'],
  ['u', 'ು'],
  ['e', 'ೆ'],
  ['o', 'ೊ'],
];

const CONSONANTS = [
  ['ksh', 'ಕ್ಷ'],
  ['chh', 'ಛ'],
  ['kh', 'ಖ'],
  ['gh', 'ಘ'],
  ['ng', 'ಙ'],
  ['ch', 'ಚ'],
  ['jh', 'ಝ'],
  ['ny', 'ಞ'],
  ['Th', 'ಠ'],
  ['Dh', 'ಢ'],
  ['th', 'ಥ'],
  ['dh', 'ಧ'],
  ['ph', 'ಫ'],
  ['bh', 'ಭ'],
  ['sh', 'ಶ'],
  ['Sh', 'ಷ'],
  ['gn', 'ಜ್ಞ'],
  ['gy', 'ಜ್ಞ'],
  ['k', 'ಕ'],
  ['g', 'ಗ'],
  ['c', 'ಚ'],
  ['j', 'ಜ'],
  ['T', 'ಟ'],
  ['D', 'ಡ'],
  ['N', 'ಣ'],
  ['t', 'ತ'],
  ['d', 'ದ'],
  ['n', 'ನ'],
  ['p', 'ಪ'],
  ['f', 'ಫ'],
  ['b', 'ಬ'],
  ['m', 'ಮ'],
  ['y', 'ಯ'],
  ['r', 'ರ'],
  ['l', 'ಲ'],
  ['L', 'ಳ'],
  ['v', 'ವ'],
  ['w', 'ವ'],
  ['s', 'ಸ'],
  ['S', 'ಶ'],
  ['h', 'ಹ'],
];

const VIRAMA = '್';

function matchPrefix(str, pos, table) {
  for (const [key, val] of table) {
    if (str.startsWith(key, pos)) {
      return { key, val, len: key.length };
    }
  }
  return null;
}

/** Transliterate a single ASCII phonetic word into Kannada script. */
export function transliterateKannadaWord(word) {
  const input = String(word || '');
  if (!input || !/^[A-Za-z]+$/.test(input)) return input;

  let out = '';
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (ch === 'M') {
      out += 'ಂ';
      i += 1;
      continue;
    }
    if (ch === 'H') {
      out += 'ಃ';
      i += 1;
      continue;
    }

    const cons = matchPrefix(input, i, CONSONANTS);
    if (cons) {
      i += cons.len;
      // Handle 'n' + consonant nasalization? Keep natural conjuncts with virama unless vowel follows.
      const matra = matchPrefix(input, i, MATRAS);
      if (matra) {
        out += cons.val + matra.val;
        i += matra.len;
      } else {
        out += cons.val + VIRAMA;
      }
      continue;
    }

    const vowel = matchPrefix(input, i, INDEPENDENT_VOWELS);
    if (vowel) {
      out += vowel.val;
      i += vowel.len;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Given text and caret offset right before a delimiter (space/punctuation),
 * transliterates the trailing ASCII word before caret and returns { text, cursor }.
 */
export function transliterateTrailingWord(text, cursorPos) {
  const before = text.slice(0, cursorPos);
  const after = text.slice(cursorPos);
  const match = before.match(/([A-Za-z]+)$/);
  if (!match) return null;
  const asciiWord = match[1];
  const kannada = transliterateKannadaWord(asciiWord);
  if (kannada === asciiWord) return null;
  const nextBefore = before.slice(0, before.length - asciiWord.length) + kannada;
  return {
    text: nextBefore + after,
    cursor: nextBefore.length,
  };
}

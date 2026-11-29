/** Trim, collapse whitespace, strip control characters. */
export function sanitizeText(input: string): string {
  return input
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalise a person's name for matching: lower-case, strip diacritics,
 * drop punctuation, collapse whitespace. "  Pelé " -> "pele", "O'Neal" -> "o neal".
 */
export function normalizeName(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9ऀ-ॿЀ-ӿ一-鿿]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const BAD_WORDS = [
  'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch', 'asshole', 'bastard',
  'cunt', 'slut', 'whore', 'nigger', 'nigga', 'faggot', 'retard', 'porn', 'cock', 'pussy',
  'chutiya', 'madarchod', 'bhosdike', 'randi', 'gaandu', 'harami',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

/** Basic whole-word profanity filter (with simple leetspeak and repeated-letter folding). */
export function containsProfanity(input: string): boolean {
  const folded = input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[013457@$!]/g, (c) => LEET[c] ?? c);
  const words = folded.split(/[^a-z]+/).filter(Boolean);
  const collapse = (w: string) => w.replace(/(.)\1+/g, '$1');
  const bad = new Set(BAD_WORDS.map(collapse));
  if (words.some((w) => bad.has(collapse(w)))) return true;
  // catch "f u c k" style spacing for the short worst offenders
  const squashed = collapse(folded.replace(/[^a-z]/g, ''));
  return ['fuck', 'nigger', 'nigga', 'cunt', 'faggot'].some((w) => squashed.includes(collapse(w)));
}

export function generateId(prefix = ''): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return prefix + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

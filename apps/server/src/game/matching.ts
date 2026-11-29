import { normalizeName } from '@7nos/shared';

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Strip lead-ins like "Is it", "Is this person" and trailing punctuation. */
export function extractGuess(text: string): string {
  let t = text.trim().replace(/[?!.\s]+$/g, '');
  const leads = [
    /^(?:is|was|are)\s+(?:it|this|that|he|she|they|the\s+person|this\s+person|the\s+answer)\s+(?:person\s+)?(?:is\s+)?/i,
    /^(?:it(?:'s|\s+is)|this\s+is|that\s+is|i\s+think\s+it(?:'s|\s+is)|my\s+guess\s+is|we\s+guess|could\s+it\s+be|maybe)\s+/i,
  ];
  for (let i = 0; i < 3; i++) {
    const before = t;
    for (const re of leads) t = t.replace(re, '');
    if (t === before) break;
  }
  return t;
}

function tokenMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 5) return false;
  const d = levenshtein(a, b);
  return d <= 1 || (min >= 8 && d <= 2);
}

/**
 * Simple fuzzy match between a guess ("Is it virat kohli?") and the secret name.
 * Accepts typos, spacing/diacritic differences, surname-only guesses, and extra middle names.
 */
export function isGuessCorrect(guessText: string, secretName: string): boolean {
  const g = normalizeName(extractGuess(guessText));
  const s = normalizeName(secretName);
  if (!g || !s) return false;
  if (g === s) return true;
  if (g.replace(/ /g, '') === s.replace(/ /g, '')) return true;

  const maxLen = Math.max(g.length, s.length);
  if (Math.min(g.length, s.length) >= 5 && 1 - levenshtein(g, s) / maxLen >= 0.86) return true;

  const gt = g.split(' ');
  const st = s.split(' ');
  const last = st[st.length - 1];

  // Surname only ("Kohli" for "Virat Kohli").
  if (st.length > 1 && gt.length === 1 && gt[0].length >= 3 && tokenMatch(gt[0], last)) return true;
  // Guess contains every token of the secret (extra middle names are fine).
  if (st.every((t) => gt.some((x) => tokenMatch(x, t)))) return true;
  // Guess is a subset of the secret's tokens (>=2 words) that includes the surname.
  if (gt.length >= 2 && gt.every((x) => st.some((t) => tokenMatch(x, t))) && gt.some((x) => tokenMatch(x, last))) {
    return true;
  }
  return false;
}

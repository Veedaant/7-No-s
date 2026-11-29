import { describe, expect, it } from 'vitest';
import { extractGuess, isGuessCorrect } from '../src/game/matching';

describe('extractGuess', () => {
  it('strips lead-ins and punctuation', () => {
    expect(extractGuess('Is it Virat Kohli?')).toBe('Virat Kohli');
    expect(extractGuess("it's messi")).toBe('messi');
    expect(extractGuess('Is this person Taylor Swift ?')).toBe('Taylor Swift');
    expect(extractGuess('Shah Rukh Khan')).toBe('Shah Rukh Khan');
  });
});

describe('isGuessCorrect', () => {
  it('matches ignoring case, spacing and diacritics', () => {
    expect(isGuessCorrect('is it VIRAT   kohli?', 'Virat Kohli')).toBe(true);
    expect(isGuessCorrect('Is it pele?', 'Pelé')).toBe(true);
    expect(isGuessCorrect('Is it shahrukh khan', 'Shah Rukh Khan')).toBe(true);
  });
  it('tolerates small typos', () => {
    expect(isGuessCorrect('Is it Cristiano Ronalda?', 'Cristiano Ronaldo')).toBe(true);
    expect(isGuessCorrect('Is it Rihana?', 'Rihanna')).toBe(true);
  });
  it('accepts surname-only and extra middle names', () => {
    expect(isGuessCorrect('Is it Kohli?', 'Virat Kohli')).toBe(true);
    expect(isGuessCorrect('Is it Lionel Andres Messi?', 'Lionel Messi')).toBe(true);
    expect(isGuessCorrect('Is it Messi?', 'Lionel Messi')).toBe(true);
  });
  it('rejects wrong people', () => {
    expect(isGuessCorrect('Is it Rohit Sharma?', 'Virat Kohli')).toBe(false);
    expect(isGuessCorrect('Is it Michael?', 'Michael Jordan')).toBe(false);
    expect(isGuessCorrect('Is it Michael Jackson?', 'Michael Jordan')).toBe(false);
    expect(isGuessCorrect('', 'Virat Kohli')).toBe(false);
  });
});

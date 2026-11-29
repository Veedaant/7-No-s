import { describe, expect, it } from 'vitest';
import { containsProfanity, normalizeName, sanitizeText } from './text';

describe('normalizeName', () => {
  it('ignores case, spaces, diacritics and punctuation', () => {
    expect(normalizeName('  Pelé ')).toBe('pele');
    expect(normalizeName('VIRAT   Kohli')).toBe('virat kohli');
    expect(normalizeName("Shaquille O'Neal")).toBe('shaquille o neal');
    expect(normalizeName('Zoë  Saldaña')).toBe('zoe saldana');
  });
});

describe('sanitizeText', () => {
  it('collapses whitespace and strips control characters', () => {
    expect(sanitizeText('  hi\u0000   there\n')).toBe('hi there');
  });
});

describe('containsProfanity', () => {
  it('flags obvious profanity, including simple obfuscation', () => {
    expect(containsProfanity('what the fuck')).toBe(true);
    expect(containsProfanity('sh1t')).toBe(true);
    expect(containsProfanity('fuuuck')).toBe(true);
  });
  it('lets normal text through', () => {
    expect(containsProfanity('Is he a cricketer?')).toBe(false);
    expect(containsProfanity('Dick Van Dyke')).toBe(false);
    expect(containsProfanity('Classic Assistant')).toBe(false);
  });
});

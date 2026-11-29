import {
  INTERESTS,
  LIMITS,
  containsProfanity,
  sanitizeText,
  type ErrorCode,
  type GameError,
  type Interest,
} from '@7nos/shared';

export type Res<T extends object = object> = ({ ok: true } & T) | { ok: false; error: GameError };

export function fail(code: ErrorCode, message: string): { ok: false; error: GameError } {
  return { ok: false, error: { code, message } };
}

export function ok(): { ok: true };
export function ok<T extends object>(extra: T): { ok: true } & T;
export function ok(extra?: object) {
  return { ok: true as const, ...(extra ?? {}) };
}

const NAME_RE = /^[\p{L}\p{M}\p{N} .'_-]+$/u;
const PERSON_RE = /^[\p{L}\p{M}\p{N} .,'&_-]+$/u;

export function validateDisplayName(raw: unknown): Res<{ value: string }> {
  if (typeof raw !== 'string') return fail('invalid_name', 'Enter a display name.');
  const value = sanitizeText(raw);
  if (value.length < 1) return fail('invalid_name', 'Enter a display name.');
  if (value.length > LIMITS.displayName) {
    return fail('invalid_name', `Names can be at most ${LIMITS.displayName} characters.`);
  }
  if (!NAME_RE.test(value)) return fail('invalid_name', 'Use letters, numbers, spaces and . - _ only.');
  if (containsProfanity(value)) return fail('profanity', 'Please pick a friendlier name.');
  return ok({ value });
}

export function validateInterests(raw: unknown): Res<{ value: Interest[] }> {
  if (!Array.isArray(raw)) return fail('invalid_interests', 'Pick at least one interest.');
  const valid = new Set<string>(INTERESTS);
  const out: Interest[] = [];
  for (const i of raw) {
    if (typeof i !== 'string' || !valid.has(i)) return fail('invalid_interests', 'Unknown interest.');
    if (!out.includes(i as Interest)) out.push(i as Interest);
  }
  if (out.length < 1) return fail('invalid_interests', 'Pick at least one interest.');
  return ok({ value: out });
}

export function validateSecretName(raw: unknown): Res<{ value: string }> {
  if (typeof raw !== 'string') return fail('invalid_text', 'Enter a name.');
  const value = sanitizeText(raw);
  if (value.length < 2) return fail('invalid_text', 'Enter the name of a famous person.');
  if (value.length > LIMITS.secretName) return fail('invalid_text', `Keep it under ${LIMITS.secretName} characters.`);
  if (!PERSON_RE.test(value)) return fail('invalid_text', 'Use letters, numbers and spaces only.');
  return ok({ value });
}

export function validateMessage(raw: unknown, max: number, label: string): Res<{ value: string }> {
  if (typeof raw !== 'string') return fail('invalid_text', `${label} can't be empty.`);
  const value = sanitizeText(raw);
  if (!value) return fail('invalid_text', `${label} can't be empty.`);
  if (value.length > max) return fail('invalid_text', `${label} can be at most ${max} characters.`);
  if (containsProfanity(value)) return fail('profanity', 'Please keep it friendly.');
  return ok({ value });
}

export function isInterest(x: unknown): x is Interest {
  return typeof x === 'string' && (INTERESTS as readonly string[]).includes(x);
}

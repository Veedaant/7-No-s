export const MAX_NOS = 7;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 20;
export const ROOM_CODE_LENGTH = 5;
/** No 0/O/1/I/L so codes are easy to read out loud. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const INTERESTS = [
  'Bollywood',
  'Hollywood',
  'Politicians',
  'Cricket',
  'Football',
  'Other sports',
  'Music',
  'Business and tech',
  'History',
  'Scientists',
  'Social media and YouTubers',
  'Authors and literature',
  'Anime and cartoons',
  'Gaming',
  'Art and fashion',
  'Other',
] as const;

export type Interest = (typeof INTERESTS)[number];

export const LIMITS = {
  displayName: 20,
  secretName: 60,
  chat: 200,
  question: 140,
} as const;

export const SETTINGS_RANGE = {
  discussionSeconds: { min: 10, max: 180 },
  askSeconds: { min: 15, max: 120 },
} as const;

export const DEFAULT_SETTINGS = {
  discussionSeconds: 60,
  askSeconds: 45,
} as const;

export const SETTER_DISCONNECT_GRACE_MS = 60_000;
export const HOST_DISCONNECT_GRACE_MS = 15_000;
export const LOBBY_DISCONNECT_GRACE_MS = 30_000;

/** Chat rate limit: burst of 5, then 1 message every 2 seconds. */
export const CHAT_RATE = { capacity: 5, refillPerSec: 0.5 } as const;

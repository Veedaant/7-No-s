import type { Interest } from './constants';

export type Phase =
  | 'lobby'
  | 'setter_entry'
  | 'discussion'
  | 'ask'
  | 'review'
  | 'answer'
  | 'round_result'
  | 'game_over';

export type Role = 'setter' | 'guesser' | 'spectator';
export type Answer = 'yes' | 'no';

export interface RoomSettings {
  discussionSeconds: number;
  askSeconds: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  interests: Interest[];
  connected: boolean;
  isHost: boolean;
  score: number;
  /** Late joiner waiting for the next round. */
  spectator: boolean;
}

export interface InterestCount {
  interest: Interest;
  count: number;
}

export interface HistoryEntry {
  turn: number;
  askerId: string;
  askerName: string;
  text: string;
  isGuess: boolean;
  /** The effective answer (after server correction). */
  answer: Answer;
  /** True when the server corrected the Setter's answer on a guess. */
  overridden: boolean;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  name: string;
  text: string;
  at: number;
}

export interface QuestionView {
  text: string;
  isGuess: boolean;
  askerId: string;
}

export interface QuestionDraft {
  text: string;
  isGuess: boolean;
}

export type RoundWinner = 'setter' | 'guessers';

export interface RoundResult {
  winner: RoundWinner;
  reason: 'seven_nos' | 'guessed';
  secretName: string;
  category: Interest;
  winningAskerId: string | null;
  /** playerId -> points earned this round */
  points: Record<string, number>;
}

export type PauseReason = 'setter_disconnected' | 'not_enough_players';

export interface PauseInfo {
  reason: PauseReason;
  /** Epoch ms at which the round is cancelled (setter_disconnected only). */
  until: number | null;
}

export interface RoundView {
  number: number;
  setterId: string;
  category: Interest | null;
  turn: number;
  noCount: number;
  maxNo: number;
  history: HistoryEntry[];
  askerId: string | null;
  /** Epoch ms (server clock) when the current timed phase ends. */
  phaseEndsAt: number | null;
  readyIds: string[];
  question: QuestionView | null;
  /** Peer review votes on the pending question (playerId -> approve). */
  votes: Record<string, boolean>;
  /** Live typed question. Never sent to the Setter. */
  draft: QuestionDraft | null;
  /** Guesser-only team chat. Empty for everyone else. */
  chat: ChatMessage[];
  /**
   * The secret name. Only ever present for the Setter during the round,
   * and for everybody once `result` exists.
   */
  secretName: string | null;
  result: RoundResult | null;
}

export type TimelineKind = 'join' | 'leave' | 'disconnect' | 'reconnect' | 'host' | 'game';

export interface TimelineEvent {
  id: number;
  /** Epoch ms (server clock). */
  at: number;
  kind: TimelineKind;
  message: string;
}

export interface RoomView {
  code: string;
  phase: Phase;
  hostId: string;
  you: { id: string; role: Role | null; isHost: boolean };
  players: PublicPlayer[];
  settings: RoomSettings;
  /** Most common shared interests (group suggestions). */
  topInterests: InterestCount[];
  pause: PauseInfo | null;
  /** Recent joins, leaves, reconnects and game milestones (newest last). */
  timeline: TimelineEvent[];
  /** Open chat visible to everyone while in the lobby. */
  lobbyChat: ChatMessage[];
  roundNumber: number;
  round: RoundView | null;
  serverNow: number;
  minPlayers: number;
  maxPlayers: number;
}

export type ErrorCode =
  | 'bad_request'
  | 'not_found'
  | 'room_full'
  | 'name_taken'
  | 'invalid_name'
  | 'invalid_interests'
  | 'invalid_text'
  | 'profanity'
  | 'rate_limited'
  | 'not_host'
  | 'not_setter'
  | 'not_asker'
  | 'already_claimed'
  | 'not_guesser'
  | 'wrong_phase'
  | 'paused'
  | 'not_enough_players'
  | 'not_in_room'
  | 'already_in_room'
  | 'invalid_session';

export interface GameError {
  code: ErrorCode;
  message: string;
}

export type Ack<T = Record<string, never>> = ({ ok: true } & T) | { ok: false; error: GameError };

export interface JoinedInfo {
  code: string;
  playerId: string;
  token: string;
}

export interface NoticePayload {
  kind: 'info' | 'warn';
  message: string;
}

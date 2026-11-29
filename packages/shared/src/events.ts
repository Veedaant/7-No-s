import type { Interest } from './constants';
import type {
  Ack,
  Answer,
  JoinedInfo,
  NoticePayload,
  QuestionDraft,
  RoomSettings,
  RoomView,
} from './types';

/** Client -> server event names. */
export const C2S = {
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  SESSION_RESUME: 'session:resume',
  ROOM_LEAVE: 'room:leave',
  PROFILE_UPDATE: 'profile:update',
  SETTINGS_UPDATE: 'settings:update',
  GAME_START: 'game:start',
  SETTER_SUBMIT: 'setter:submit',
  CHAT_SEND: 'chat:send',
  TURN_READY: 'turn:ready',
  ASK_CLAIM: 'ask:claim',
  QUESTION_DRAFT: 'question:draft',
  QUESTION_SUBMIT: 'question:submit',
  REVIEW_VOTE: 'review:vote',
  SETTER_ANSWER: 'setter:answer',
  ROUND_NEXT: 'round:next',
  GAME_END: 'game:end',
  GAME_RESET: 'game:reset',
} as const;

/** Server -> client event names. */
export const S2C = {
  STATE: 'room:state',
  DRAFT: 'question:draft',
  NOTICE: 'notice',
  REPLACED: 'session:replaced',
} as const;

export interface ProfilePayload {
  name: string;
  interests: Interest[];
}

export interface ClientToServerEvents {
  [C2S.ROOM_CREATE]: (p: ProfilePayload, ack: (r: Ack<JoinedInfo>) => void) => void;
  [C2S.ROOM_JOIN]: (p: ProfilePayload & { code: string }, ack: (r: Ack<JoinedInfo>) => void) => void;
  [C2S.SESSION_RESUME]: (p: { code: string; token: string }, ack: (r: Ack<JoinedInfo>) => void) => void;
  [C2S.ROOM_LEAVE]: (ack?: (r: Ack) => void) => void;
  [C2S.PROFILE_UPDATE]: (p: { interests: Interest[] }, ack?: (r: Ack) => void) => void;
  [C2S.SETTINGS_UPDATE]: (p: Partial<RoomSettings>, ack?: (r: Ack) => void) => void;
  [C2S.GAME_START]: (ack?: (r: Ack) => void) => void;
  [C2S.SETTER_SUBMIT]: (p: { name: string; category: Interest }, ack?: (r: Ack) => void) => void;
  [C2S.CHAT_SEND]: (p: { text: string }, ack?: (r: Ack) => void) => void;
  [C2S.TURN_READY]: (p: { ready: boolean }, ack?: (r: Ack) => void) => void;
  [C2S.ASK_CLAIM]: (ack?: (r: Ack) => void) => void;
  [C2S.QUESTION_DRAFT]: (p: QuestionDraft) => void;
  [C2S.QUESTION_SUBMIT]: (p: QuestionDraft, ack?: (r: Ack) => void) => void;
  [C2S.REVIEW_VOTE]: (p: { approve: boolean }, ack?: (r: Ack) => void) => void;
  [C2S.SETTER_ANSWER]: (p: { answer: Answer }, ack?: (r: Ack) => void) => void;
  [C2S.ROUND_NEXT]: (ack?: (r: Ack) => void) => void;
  [C2S.GAME_END]: (ack?: (r: Ack) => void) => void;
  [C2S.GAME_RESET]: (ack?: (r: Ack) => void) => void;
}

export interface ServerToClientEvents {
  [S2C.STATE]: (view: RoomView) => void;
  [S2C.DRAFT]: (draft: QuestionDraft) => void;
  [S2C.NOTICE]: (n: NoticePayload) => void;
  [S2C.REPLACED]: () => void;
}

/** Response of GET /api/rooms/:code */
export interface RoomLookup {
  exists: boolean;
  joinable: boolean;
  /** True once the game left the lobby (new players spectate the current round). */
  started: boolean;
  players: number;
  maxPlayers: number;
}

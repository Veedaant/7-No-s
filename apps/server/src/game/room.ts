import { randomBytes } from 'node:crypto';
import {
  CHAT_RATE,
  DEFAULT_SETTINGS,
  HOST_DISCONNECT_GRACE_MS,
  INTERESTS,
  LOBBY_DISCONNECT_GRACE_MS,
  MAX_NOS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  SETTER_DISCONNECT_GRACE_MS,
  SETTINGS_RANGE,
  LIMITS,
  type Answer,
  type ChatMessage,
  type HistoryEntry,
  type Interest,
  type InterestCount,
  type NoticePayload,
  type PauseInfo,
  type PauseReason,
  type Phase,
  type PublicPlayer,
  type QuestionDraft,
  type QuestionView,
  type Role,
  type RoomSettings,
  type RoomView,
  type RoundResult,
  type RoundView,
  type RoundWinner,
  type TimelineEvent,
  type TimelineKind,
} from '@7nos/shared';
import { isGuessCorrect } from './matching';
import { TokenBucket } from './rateLimit';
import {
  fail,
  isInterest,
  ok,
  validateDisplayName,
  validateInterests,
  validateMessage,
  validateSecretName,
  type Res,
} from './validation';

export interface RoomOptions {
  setterGraceMs?: number;
  hostGraceMs?: number;
  lobbyGraceMs?: number;
}

export interface RoomListener {
  /** State changed: send every connected player a fresh personalised view. */
  change(): void;
  notice(n: NoticePayload): void;
  /** Live question draft; deliver to these player ids only. */
  draft(recipientIds: string[], draft: QuestionDraft): void;
}

interface PlayerRec {
  id: string;
  seq: number;
  token: string;
  name: string;
  interests: Interest[];
  connected: boolean;
  everConnected: boolean;
  socketId: string | null;
  score: number;
  spectator: boolean;
  chatBucket: TokenBucket;
  draftBucket: TokenBucket;
}

interface RoundRec {
  number: number;
  setterId: string;
  secretName: string | null;
  category: Interest | null;
  turn: number;
  noCount: number;
  history: HistoryEntry[];
  askerId: string | null;
  votes: Map<string, boolean>;
  readyIds: Set<string>;
  question: QuestionView | null;
  draft: QuestionDraft;
  chat: ChatMessage[];
  result: RoundResult | null;
}

type Timer = ReturnType<typeof setTimeout>;
const NOOP_LISTENER: RoomListener = { change() {}, notice() {}, draft() {} };
const ACTIVE_PHASES: Phase[] = ['setter_entry', 'discussion', 'ask', 'review', 'answer'];

export class Room {
  readonly code: string;
  readonly createdAt = Date.now();
  lastActivity = Date.now();
  listener: RoomListener = NOOP_LISTENER;

  phase: Phase = 'lobby';
  hostId = '';
  settings: RoomSettings = { ...DEFAULT_SETTINGS };

  private players = new Map<string, PlayerRec>();
  private seqCounter = 0;
  private round: RoundRec | null = null;
  private roundNumber = 0;
  private lastSetterSeq = -1;
  private pause: PauseInfo | null = null;
  private phaseEndsAt: number | null = null;
  private frozenRemaining: number | null = null;
  private phaseTimer: Timer | null = null;
  private graceTimer: Timer | null = null;
  private hostTimer: Timer | null = null;
  private lobbyTimers = new Map<string, Timer>();
  private chatCounter = 0;
  private lobbyChat: ChatMessage[] = [];
  private timeline: TimelineEvent[] = [];
  private timelineId = 0;
  private readonly opts: Required<RoomOptions>;

  constructor(code: string, opts: RoomOptions = {}) {
    this.code = code;
    this.opts = {
      setterGraceMs: opts.setterGraceMs ?? SETTER_DISCONNECT_GRACE_MS,
      hostGraceMs: opts.hostGraceMs ?? HOST_DISCONNECT_GRACE_MS,
      lobbyGraceMs: opts.lobbyGraceMs ?? LOBBY_DISCONNECT_GRACE_MS,
    };
  }

  // ───────────────────────────── membership ─────────────────────────────

  join(nameRaw: unknown, interestsRaw: unknown): Res<{ playerId: string; token: string }> {
    const name = validateDisplayName(nameRaw);
    if (!name.ok) return name;
    const interests = validateInterests(interestsRaw);
    if (!interests.ok) return interests;
    if (this.players.size >= MAX_PLAYERS) return fail('room_full', 'This room is full (20 players max).');
    const lower = name.value.toLowerCase();
    for (const p of this.players.values()) {
      if (p.name.toLowerCase() === lower) return fail('name_taken', 'That name is already taken in this room.');
    }
    const rec: PlayerRec = {
      id: randomBytes(6).toString('hex'),
      seq: this.seqCounter++,
      token: randomBytes(18).toString('base64url'),
      name: name.value,
      interests: interests.value,
      connected: false,
      everConnected: false,
      socketId: null,
      score: 0,
      // Anyone arriving after the game started waits for the next round.
      spectator: this.phase !== 'lobby',
      chatBucket: new TokenBucket(CHAT_RATE.capacity, CHAT_RATE.refillPerSec),
      draftBucket: new TokenBucket(40, 20),
    };
    this.players.set(rec.id, rec);
    if (!this.hostId) this.hostId = rec.id;
    this.log('join', rec.spectator ? `${rec.name} joined (watching until the next round)` : `${rec.name} joined the room`);
    this.touch();
    return ok({ playerId: rec.id, token: rec.token });
  }

  findByToken(token: unknown): PlayerRec | null {
    if (typeof token !== 'string' || !token) return null;
    for (const p of this.players.values()) if (p.token === token) return p;
    return null;
  }

  hasPlayer(id: string): boolean {
    return this.players.has(id);
  }

  socketIdOf(id: string): string | null {
    return this.players.get(id)?.socketId ?? null;
  }

  connectedPlayerIds(): string[] {
    return [...this.players.values()].filter((p) => p.connected).map((p) => p.id);
  }

  get playerCount() {
    return this.players.size;
  }

  get connectedCount() {
    return this.connectedPlayerIds().length;
  }

  get isEmpty() {
    return this.players.size === 0;
  }

  setConnected(id: string, connected: boolean, socketId: string | null = null) {
    const p = this.players.get(id);
    if (!p) return;
    const wasConnected = p.connected;
    p.connected = connected;
    p.socketId = connected ? socketId : null;
    if (connected && !wasConnected) {
      if (p.everConnected) this.log('reconnect', `${p.name} reconnected`);
      p.everConnected = true;
    } else if (!connected && wasConnected) {
      this.log('disconnect', `${p.name} lost connection`);
    }
    this.touch();

    if (connected) {
      if (id === this.hostId && this.hostTimer) {
        clearTimeout(this.hostTimer);
        this.hostTimer = null;
      }
      const lt = this.lobbyTimers.get(id);
      if (lt) {
        clearTimeout(lt);
        this.lobbyTimers.delete(id);
      }
    } else {
      if (id === this.hostId) {
        if (this.hostTimer) clearTimeout(this.hostTimer);
        this.hostTimer = setTimeout(() => {
          this.hostTimer = null;
          const host = this.players.get(this.hostId);
          if (host && !host.connected) {
            this.transferHost(host.seq);
            this.listener.change();
          }
        }, this.opts.hostGraceMs);
      }
      if (this.phase === 'lobby') {
        this.lobbyTimers.set(
          id,
          setTimeout(() => {
            this.lobbyTimers.delete(id);
            const q = this.players.get(id);
            if (q && !q.connected) {
              this.leave(id);
            }
          }, this.opts.lobbyGraceMs),
        );
      }
    }
    this.afterMembershipChange();
    this.changed();
  }

  leave(id: string): Res {
    const p = this.players.get(id);
    if (!p) return ok();
    const activeRound = this.isActiveRound();
    const wasSetter = activeRound && this.round?.setterId === id;
    const lt = this.lobbyTimers.get(id);
    if (lt) clearTimeout(lt);
    this.lobbyTimers.delete(id);
    this.players.delete(id);
    this.round?.readyIds.delete(id);
    this.log('leave', `${p.name} left the room`);

    if (this.players.size === 0) {
      this.dispose();
      return ok();
    }
    if (this.hostId === id) this.transferHost(p.seq);

    if (wasSetter) {
      this.notice('warn', `${p.name} (the Setter) left, so the round was cancelled.`);
      this.startRound();
    } else {
      this.afterMembershipChange();
    }
    this.changed();
    return ok();
  }

  private transferHost(fromSeq: number) {
    const all = [...this.players.values()];
    const pool = all.some((p) => p.connected) ? all.filter((p) => p.connected) : all;
    const next = pool.find((p) => p.seq > fromSeq && p.id !== this.hostId) ?? pool.find((p) => p.id !== this.hostId) ?? pool[0];
    if (!next) return;
    this.hostId = next.id;
    this.log('host', `${next.name} is now the host`);
    this.notice('info', `${next.name} is now the host.`);
  }

  updateProfile(id: string, interestsRaw: unknown): Res {
    const p = this.players.get(id);
    if (!p) return fail('not_in_room', 'You are not in this room.');
    if (this.phase !== 'lobby' && this.phase !== 'round_result') return fail('wrong_phase', 'You can change interests in the lobby.');
    const interests = validateInterests(interestsRaw);
    if (!interests.ok) return interests;
    p.interests = interests.value;
    this.changed();
    return ok();
  }

  updateSettings(id: string, patch: unknown): Res {
    if (id !== this.hostId) return fail('not_host', 'Only the host can change settings.');
    if (this.phase !== 'lobby' && this.phase !== 'round_result') return fail('wrong_phase', 'Settings are locked during a round.');
    if (typeof patch !== 'object' || patch === null) return fail('bad_request', 'Invalid settings.');
    const next = { ...this.settings };
    for (const key of ['discussionSeconds', 'askSeconds'] as const) {
      const v = (patch as Record<string, unknown>)[key];
      if (v === undefined) continue;
      const range = SETTINGS_RANGE[key];
      if (typeof v !== 'number' || !Number.isInteger(v) || v < range.min || v > range.max) {
        return fail('bad_request', `${key} must be between ${range.min} and ${range.max}.`);
      }
      next[key] = v;
    }
    this.settings = next;
    this.changed();
    return ok();
  }

  // ───────────────────────────── game flow ─────────────────────────────

  start(id: string): Res {
    if (id !== this.hostId) return fail('not_host', 'Only the host can start the game.');
    if (this.phase !== 'lobby') return fail('wrong_phase', 'The game has already started.');
    if (this.connectedCount < MIN_PLAYERS) return fail('not_enough_players', `You need at least ${MIN_PLAYERS} players.`);
    for (const t of this.lobbyTimers.values()) clearTimeout(t);
    this.lobbyTimers.clear();
    this.startRound();
    this.changed();
    return ok();
  }

  nextRound(id: string): Res {
    if (id !== this.hostId) return fail('not_host', 'Only the host can start the next round.');
    if (this.phase !== 'round_result') return fail('wrong_phase', 'The round is not over yet.');
    this.startRound();
    this.changed();
    return ok();
  }

  endGame(id: string): Res {
    if (id !== this.hostId) return fail('not_host', 'Only the host can end the game.');
    if (this.phase === 'lobby' || this.phase === 'game_over') return fail('wrong_phase', 'There is no game to end.');
    this.clearPhaseTimer();
    this.clearGrace();
    this.pause = null;
    this.round = null;
    this.log('game', 'The host ended the game');
    this.phase = 'game_over';
    this.changed();
    return ok();
  }

  resetToLobby(id: string): Res {
    if (id !== this.hostId) return fail('not_host', 'Only the host can reset the game.');
    if (this.phase !== 'game_over') return fail('wrong_phase', 'The game is not over yet.');
    for (const p of this.players.values()) {
      p.score = 0;
      p.spectator = false;
    }
    this.round = null;
    this.roundNumber = 0;
    this.lastSetterSeq = -1;
    this.phase = 'lobby';
    this.changed();
    return ok();
  }

  private startRound() {
    this.clearPhaseTimer();
    this.clearGrace();
    this.pause = null;
    for (const p of this.players.values()) p.spectator = false;
    const setter = this.pickNextSetter();
    if (!setter) return;
    this.lastSetterSeq = setter.seq;
    this.roundNumber++;
    this.log('game', `Round ${this.roundNumber} started. ${setter.name} is the Setter`);
    this.round = {
      number: this.roundNumber,
      setterId: setter.id,
      secretName: null,
      category: null,
      turn: 0,
      noCount: 0,
      history: [],
      askerId: null,
      votes: new Map(),
      readyIds: new Set(),
      question: null,
      draft: { text: '', isGuess: false },
      chat: [],
      result: null,
    };
    this.phase = 'setter_entry';
    this.evaluatePause();
  }

  private pickNextSetter(): PlayerRec | null {
    const all = [...this.players.values()];
    const pool = all.some((p) => p.connected) ? all.filter((p) => p.connected) : all;
    return pool.find((p) => p.seq > this.lastSetterSeq) ?? pool[0] ?? null;
  }

  submitSecret(id: string, nameRaw: unknown, categoryRaw: unknown): Res {
    const r = this.activeRound(['setter_entry']);
    if (!r.ok) return r;
    if (id !== r.round.setterId) return fail('not_setter', 'Only the Setter can choose the name.');
    if (this.pause) return fail('paused', 'The game is paused.');
    const name = validateSecretName(nameRaw);
    if (!name.ok) return name;
    if (!isInterest(categoryRaw)) return fail('invalid_interests', 'Pick a category.');
    r.round.secretName = name.value;
    r.round.category = categoryRaw;
    r.round.turn = 1;
    this.enterDiscussion();
    this.changed();
    return ok();
  }

  sendChat(id: string, textRaw: unknown): Res {
    if (this.phase === 'lobby') return this.sendLobbyChat(id, textRaw);
    const r = this.activeRound(['setter_entry', 'discussion', 'ask', 'review', 'answer']);
    if (!r.ok) return r;
    const p = this.players.get(id);
    if (!p || p.spectator || id === r.round.setterId) return fail('not_guesser', 'Only Guessers can use the team chat.');
    if (!p.chatBucket.take()) return fail('rate_limited', "You're typing too fast. Slow down a little.");
    const text = validateMessage(textRaw, LIMITS.chat, 'Message');
    if (!text.ok) return text;
    r.round.chat.push({ id: `${r.round.number}-${++this.chatCounter}`, playerId: id, name: p.name, text: text.value, at: Date.now() });
    if (r.round.chat.length > 200) r.round.chat.splice(0, r.round.chat.length - 200);
    this.changed();
    return ok();
  }

  /** Everyone in the lobby can chat openly. */
  private sendLobbyChat(id: string, textRaw: unknown): Res {
    const p = this.players.get(id);
    if (!p) return fail('not_in_room', 'You are not in this room.');
    if (!p.chatBucket.take()) return fail('rate_limited', "You're typing too fast. Slow down a little.");
    const text = validateMessage(textRaw, LIMITS.chat, 'Message');
    if (!text.ok) return text;
    this.lobbyChat.push({ id: `lobby-${++this.chatCounter}`, playerId: id, name: p.name, text: text.value, at: Date.now() });
    if (this.lobbyChat.length > 100) this.lobbyChat.splice(0, this.lobbyChat.length - 100);
    this.changed();
    return ok();
  }

  setReady(id: string, ready: unknown): Res {
    const r = this.activeRound(['discussion']);
    if (!r.ok) return r;
    if (!this.isGuesser(id)) return fail('not_guesser', 'Only Guessers can do that.');
    if (this.pause) return fail('paused', 'The game is paused.');
    if (ready) r.round.readyIds.add(id);
    else r.round.readyIds.delete(id);
    if (!this.checkReadyMajority()) this.changed();
    return ok();
  }

  setDraft(id: string, text: unknown, isGuess: unknown): Res {
    const r = this.activeRound(['ask']);
    if (!r.ok) return r;
    if (id !== r.round.askerId) return fail('not_asker', 'Tap "I\'ll ask" first to write the question.');
    if (this.pause) return fail('paused', 'The game is paused.');
    const p = this.players.get(id);
    if (!p?.draftBucket.take()) return fail('rate_limited', 'Slow down.');
    if (typeof text !== 'string') return fail('bad_request', 'Invalid draft.');
    const clean: QuestionDraft = { text: text.slice(0, LIMITS.question), isGuess: !!isGuess };
    r.round.draft = clean;
    const recipients = [...this.players.values()].filter((q) => q.connected && q.id !== id && q.id !== r.round.setterId).map((q) => q.id);
    this.listener.draft(recipients, clean);
    return ok();
  }

  submitQuestion(id: string, textRaw: unknown, isGuess: unknown): Res {
    const r = this.activeRound(['ask']);
    if (!r.ok) return r;
    if (id !== r.round.askerId) return fail('not_asker', 'Tap "I\'ll ask" first to write the question.');
    if (this.pause) return fail('paused', 'The game is paused.');
    const text = validateMessage(textRaw, LIMITS.question, 'Question');
    if (!text.ok) return text;
    r.round.question = { text: text.value, isGuess: !!isGuess, askerId: id };
    r.round.draft = { text: text.value, isGuess: !!isGuess };
    r.round.votes.clear();
    if (this.reviewers().length === 0) {
      // Nobody else to verify it (e.g. a 2-player game): straight to the Setter.
      this.approveQuestion();
    } else {
      this.phase = 'review';
      this.armPhaseTimer(this.settings.askSeconds * 1000);
    }
    this.changed();
    return ok();
  }

  /** First Guesser to tap "I'll ask" gets to write the team's question. */
  claimAsk(id: string): Res {
    const r = this.activeRound(['ask']);
    if (!r.ok) return r;
    if (this.pause) return fail('paused', 'The game is paused.');
    if (!this.isGuesser(id)) return fail('not_guesser', 'Only Guessers can ask.');
    if (r.round.askerId) return fail('already_claimed', 'Someone else is already asking.');
    r.round.askerId = id;
    r.round.draft = { text: '', isGuess: false };
    this.armPhaseTimer(this.settings.askSeconds * 1000);
    this.notice('info', `${this.players.get(id)?.name ?? 'Someone'} will ask the question.`);
    this.changed();
    return ok();
  }

  /** Other Guessers approve or reject the pending question before the Setter sees it. */
  vote(id: string, approve: unknown): Res {
    const r = this.activeRound(['review']);
    if (!r.ok) return r;
    if (this.pause) return fail('paused', 'The game is paused.');
    if (!this.isGuesser(id) || id === r.round.askerId) return fail('not_guesser', 'Only the other Guessers can verify.');
    if (typeof approve !== 'boolean') return fail('bad_request', 'Vote approve or reject.');
    r.round.votes.set(id, approve);
    if (!this.evaluateReview()) this.changed();
    return ok();
  }

  private reviewers(): PlayerRec[] {
    const asker = this.round?.askerId;
    return this.guessers().filter((p) => p.connected && p.id !== asker);
  }

  private tally() {
    const round = this.round!;
    const rs = this.reviewers();
    return {
      total: rs.length,
      approve: rs.filter((p) => round.votes.get(p.id) === true).length,
      reject: rs.filter((p) => round.votes.get(p.id) === false).length,
    };
  }

  /** Decide as soon as the outcome is certain. Returns true if the phase changed. */
  private evaluateReview(): boolean {
    if (this.phase !== 'review' || !this.round || this.pause) return false;
    const { total, approve, reject } = this.tally();
    if (total === 0 || approve * 2 > total) {
      this.approveQuestion();
      this.changed();
      return true;
    }
    if (reject * 2 >= total) {
      this.rejectQuestion();
      this.changed();
      return true;
    }
    return false;
  }

  private approveQuestion() {
    this.clearPhaseTimer();
    this.phase = 'answer';
  }

  private rejectQuestion() {
    const round = this.round!;
    const asker = round.askerId ? this.players.get(round.askerId) : null;
    round.question = null;
    round.votes.clear();
    this.phase = 'ask';
    this.armPhaseTimer(this.settings.askSeconds * 1000);
    this.notice('warn', `Your team didn't accept that. ${asker?.name ?? 'The asker'}, try again.`);
  }

  answer(id: string, answerRaw: unknown): Res {
    const r = this.activeRound(['answer']);
    if (!r.ok) return r;
    const round = r.round;
    if (id !== round.setterId) return fail('not_setter', 'Only the Setter can answer.');
    if (this.pause) return fail('paused', 'The game is paused.');
    if (answerRaw !== 'yes' && answerRaw !== 'no') return fail('bad_request', 'Answer YES or NO.');
    const q = round.question;
    if (!q || round.secretName === null) return fail('wrong_phase', 'There is no question to answer.');

    let effective: Answer = answerRaw;
    let overridden = false;
    if (q.isGuess) {
      // Anti-cheat: the server's fuzzy match is the source of truth for guesses.
      effective = isGuessCorrect(q.text, round.secretName) ? 'yes' : 'no';
      overridden = effective !== answerRaw;
    }
    const asker = this.players.get(q.askerId);
    round.history.push({
      turn: round.turn,
      askerId: q.askerId,
      askerName: asker?.name ?? 'Someone',
      text: q.text,
      isGuess: q.isGuess,
      answer: effective,
      overridden,
    });
    if (overridden) {
      this.notice('warn', 'The server checked that guess and corrected the answer.');
    }

    if (q.isGuess && effective === 'yes') {
      this.endRound('guessers', 'guessed', q.askerId);
    } else if (effective === 'no') {
      round.noCount++;
      if (round.noCount >= MAX_NOS) this.endRound('setter', 'seven_nos', null);
      else this.nextTurn();
    } else {
      this.nextTurn();
    }
    this.changed();
    return ok();
  }

  private nextTurn() {
    if (!this.round) return;
    this.round.turn++;
    this.enterDiscussion();
  }

  private endRound(winner: RoundWinner, reason: 'seven_nos' | 'guessed', winningAskerId: string | null) {
    const round = this.round;
    if (!round || round.secretName === null || round.category === null) return;
    const points: Record<string, number> = {};
    const award = (id: string, n: number) => {
      const p = this.players.get(id);
      if (!p) return;
      p.score += n;
      points[id] = (points[id] ?? 0) + n;
    };
    if (winner === 'setter') {
      award(round.setterId, 1);
    } else {
      for (const g of this.guessers()) award(g.id, 1);
      if (winningAskerId) award(winningAskerId, 1); // bonus for the winning guess
    }
    round.result = { winner, reason, secretName: round.secretName, category: round.category, winningAskerId, points };
    this.clearPhaseTimer();
    this.clearGrace();
    this.pause = null;
    this.phase = 'round_result';
    this.log('game', winner === 'setter' ? `Round ${round.number} over. The Setter wins` : `Round ${round.number} over. The Guessers win`);
  }

  private enterDiscussion() {
    const round = this.round!;
    round.readyIds.clear();
    round.question = null;
    round.draft = { text: '', isGuess: false };
    round.askerId = null;
    round.votes.clear();
    this.phase = 'discussion';
    this.armPhaseTimer(this.settings.discussionSeconds * 1000);
  }

  private enterAsk() {
    const round = this.round!;
    this.phase = 'ask';
    round.draft = { text: '', isGuess: false };
    round.askerId = null;
    this.armPhaseTimer(this.settings.askSeconds * 1000);
    this.changed();
  }

  /** The asker timed out or dropped: let any Guesser claim the question again. */
  private releaseAsker(reason: 'timeout' | 'disconnect') {
    const round = this.round!;
    const old = round.askerId ? this.players.get(round.askerId) : null;
    round.askerId = null;
    round.question = null;
    round.votes.clear();
    round.draft = { text: '', isGuess: false };
    this.phase = 'ask';
    this.armPhaseTimer(this.settings.askSeconds * 1000);
    this.notice('info', `${old?.name ?? 'The asker'} ${reason === 'timeout' ? 'ran out of time' : 'disconnected'}. Anyone can ask now.`);
  }

  /** Returns true if the phase advanced (and state was broadcast). */
  private checkReadyMajority(): boolean {
    if (this.phase !== 'discussion' || !this.round || this.pause) return false;
    const connected = this.guessers().filter((p) => p.connected);
    if (connected.length === 0) return false;
    const ready = connected.filter((p) => this.round!.readyIds.has(p.id)).length;
    if (ready * 2 > connected.length) {
      this.clearPhaseTimer();
      this.enterAsk();
      return true;
    }
    return false;
  }

  private onPhaseTimeout() {
    this.phaseTimer = null;
    this.phaseEndsAt = null;
    if (this.pause || !this.round) return;
    if (this.phase === 'discussion') {
      this.enterAsk();
    } else if (this.phase === 'ask') {
      if (this.round.askerId) {
        this.releaseAsker('timeout');
      } else {
        this.notice('info', "Nobody has stepped up yet. Tap \"I'll ask\" to take the question.");
        this.armPhaseTimer(this.settings.askSeconds * 1000);
      }
      this.changed();
    } else if (this.phase === 'review') {
      // Out of time: whatever votes are in decide it, ties go back to the asker.
      const { approve, reject } = this.tally();
      if (approve > reject) this.approveQuestion();
      else this.rejectQuestion();
      this.changed();
    }
  }

  // ───────────────────────────── pause / disconnects ─────────────────────────────

  private afterMembershipChange() {
    this.evaluatePause();
    if (this.pause || !this.round || !this.isActiveRound()) return;
    const askerId = this.round.askerId;
    const asker = askerId ? this.players.get(askerId) : null;
    // If whoever claimed the question drops, anyone may claim it again.
    if ((this.phase === 'ask' || this.phase === 'review') && askerId && (!asker || !asker.connected)) {
      this.releaseAsker('disconnect');
    } else if (this.phase === 'review') {
      this.evaluateReview();
    }
    this.checkReadyMajority();
  }

  private evaluatePause() {
    const round = this.round;
    let desired: PauseReason | null = null;
    if (round && this.isActiveRound()) {
      const setter = this.players.get(round.setterId);
      if (!setter || !setter.connected) desired = 'setter_disconnected';
      else if ([...this.players.values()].filter((p) => !p.spectator && p.connected).length < MIN_PLAYERS) {
        desired = 'not_enough_players';
      }
    }
    const current = this.pause?.reason ?? null;
    if (desired === current) return;

    if (current === 'setter_disconnected') this.clearGrace();
    if (desired === null) {
      this.pause = null;
      this.resumeTimer();
      this.notice('info', 'The game is back on!');
      return;
    }
    if (current === null) this.freezeTimer();
    if (desired === 'setter_disconnected') {
      const until = Date.now() + this.opts.setterGraceMs;
      this.pause = { reason: desired, until };
      this.graceTimer = setTimeout(() => this.onSetterGraceExpired(), this.opts.setterGraceMs);
      this.notice('warn', 'The Setter disconnected. Waiting up to 60 seconds for them to return.');
    } else {
      this.pause = { reason: desired, until: null };
      this.notice('warn', 'Not enough players. The game is paused.');
    }
  }

  private onSetterGraceExpired() {
    this.graceTimer = null;
    const round = this.round;
    if (!round || !this.isActiveRound()) return;
    const setter = this.players.get(round.setterId);
    if (setter?.connected) return;
    this.notice('warn', 'The Setter did not come back. The round was cancelled and the next Setter takes over.');
    this.startRound();
    this.changed();
  }

  private freezeTimer() {
    if (this.phaseEndsAt === null) return;
    this.frozenRemaining = Math.max(0, this.phaseEndsAt - Date.now());
    this.phaseEndsAt = null;
    if (this.phaseTimer) clearTimeout(this.phaseTimer);
    this.phaseTimer = null;
  }

  private resumeTimer() {
    if (this.frozenRemaining === null) return;
    const ms = this.frozenRemaining;
    this.frozenRemaining = null;
    this.armPhaseTimer(ms);
  }

  private armPhaseTimer(ms: number) {
    if (this.phaseTimer) clearTimeout(this.phaseTimer);
    this.frozenRemaining = null;
    this.phaseEndsAt = Date.now() + ms;
    this.phaseTimer = setTimeout(() => this.onPhaseTimeout(), ms);
  }

  private clearPhaseTimer() {
    if (this.phaseTimer) clearTimeout(this.phaseTimer);
    this.phaseTimer = null;
    this.phaseEndsAt = null;
    this.frozenRemaining = null;
  }

  private clearGrace() {
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = null;
  }

  dispose() {
    this.clearPhaseTimer();
    this.clearGrace();
    if (this.hostTimer) clearTimeout(this.hostTimer);
    for (const t of this.lobbyTimers.values()) clearTimeout(t);
    this.lobbyTimers.clear();
  }

  // ───────────────────────────── helpers ─────────────────────────────

  private isActiveRound(): boolean {
    return !!this.round && !this.round.result && ACTIVE_PHASES.includes(this.phase);
  }

  private activeRound(phases: Phase[]): Res<{ round: RoundRec }> {
    if (!this.round || !phases.includes(this.phase)) return fail('wrong_phase', "That isn't possible right now.");
    return ok({ round: this.round });
  }

  private guessers(): PlayerRec[] {
    const sid = this.round?.setterId;
    return [...this.players.values()].filter((p) => !p.spectator && p.id !== sid);
  }

  private isGuesser(id: string): boolean {
    return this.guessers().some((p) => p.id === id);
  }

  private log(kind: TimelineKind, message: string) {
    this.timeline.push({ id: ++this.timelineId, at: Date.now(), kind, message });
    if (this.timeline.length > 60) this.timeline.splice(0, this.timeline.length - 60);
  }

  private notice(kind: NoticePayload['kind'], message: string) {
    this.listener.notice({ kind, message });
  }

  private touch() {
    this.lastActivity = Date.now();
  }

  private changed() {
    this.touch();
    this.listener.change();
  }

  // ───────────────────────────── views ─────────────────────────────

  topInterests(pool: PlayerRec[]): InterestCount[] {
    if (pool.length === 0) return [];
    const counts = new Map<Interest, number>();
    for (const p of pool) for (const i of p.interests) counts.set(i, (counts.get(i) ?? 0) + 1);
    const threshold = Math.min(2, pool.length);
    return [...counts.entries()]
      .filter(([, c]) => c >= threshold)
      .sort((a, b) => b[1] - a[1] || INTERESTS.indexOf(a[0]) - INTERESTS.indexOf(b[0]))
      .slice(0, 5)
      .map(([interest, count]) => ({ interest, count }));
  }

  private roleOf(p: PlayerRec): Role | null {
    if (!this.round || this.phase === 'lobby' || this.phase === 'game_over') return null;
    if (p.id === this.round.setterId) return 'setter';
    return p.spectator ? 'spectator' : 'guesser';
  }

  /** The personalised, leak-free state sent to one player. */
  viewFor(id: string): RoomView | null {
    const me = this.players.get(id);
    if (!me) return null;
    const role = this.roleOf(me);
    const round = this.round;

    let roundView: RoundView | null = null;
    if (round) {
      const showSecret = round.result !== null || role === 'setter';
      roundView = {
        number: round.number,
        setterId: round.setterId,
        category: round.category,
        turn: round.turn,
        noCount: round.noCount,
        maxNo: MAX_NOS,
        history: round.history,
        askerId: round.askerId,
        phaseEndsAt: this.phaseEndsAt,
        readyIds: [...round.readyIds],
        question: role === 'setter' && this.phase === 'review' ? null : round.question,
        votes: Object.fromEntries(round.votes),
        draft: role === 'setter' ? null : round.draft,
        chat: role === 'guesser' ? round.chat : [],
        secretName: showSecret ? round.secretName : null,
        result: round.result,
      };
    }

    const pool =
      round && this.phase !== 'round_result'
        ? this.guessers()
        : [...this.players.values()];

    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      you: { id, role, isHost: id === this.hostId },
      players: [...this.players.values()].map(
        (p): PublicPlayer => ({
          id: p.id,
          name: p.name,
          interests: p.interests,
          connected: p.connected,
          isHost: p.id === this.hostId,
          score: p.score,
          spectator: p.spectator,
        }),
      ),
      settings: this.settings,
      topInterests: this.topInterests(this.phase === 'lobby' ? [...this.players.values()] : pool),
      pause: this.pause,
      timeline: this.timeline,
      lobbyChat: this.phase === 'lobby' ? this.lobbyChat : [],
      roundNumber: this.roundNumber,
      round: roundView,
      serverNow: Date.now(),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
    };
  }
}

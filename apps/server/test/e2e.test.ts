import type { AddressInfo } from 'node:net';
import { io as connectClient, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  C2S,
  S2C,
  type Ack,
  type ClientToServerEvents,
  type Interest,
  type JoinedInfo,
  type QuestionDraft,
  type RoomLookup,
  type RoomView,
  type ServerToClientEvents,
} from '@7nos/shared';
import { createApp, type App } from '../src/app';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: App;
let url: string;

beforeAll(async () => {
  app = createApp();
  await new Promise<void>((r) => app.httpServer.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(app.httpServer.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await app.close();
});

class Player {
  socket: Client;
  state: RoomView | null = null;
  drafts: QuestionDraft[] = [];
  /** Every raw payload this client ever received, for leak checks. */
  received: string[] = [];
  joined: JoinedInfo | null = null;

  constructor(public label: string) {
    this.socket = this.open();
  }

  private open(): Client {
    const s: Client = connectClient(url, { transports: ['websocket'], forceNew: true });
    s.onAny((_ev: string, ...args: unknown[]) => void this.received.push(JSON.stringify(args)));
    s.on(S2C.STATE, (v) => (this.state = v));
    s.on(S2C.DRAFT, (d) => this.drafts.push(d));
    return s;
  }

  ready() {
    return new Promise<void>((r) => (this.socket.connected ? r() : this.socket.once('connect', () => r())));
  }

  emit<T = object>(event: keyof ClientToServerEvents, payload?: unknown): Promise<Ack<T>> {
    return new Promise((resolve) => {
      const s = this.socket as unknown as { emit: (...a: unknown[]) => void };
      if (payload === undefined) s.emit(event, resolve);
      else s.emit(event, payload, resolve);
    });
  }

  async create(interests: Interest[] = ['Cricket']) {
    await this.ready();
    const r = await this.emit<JoinedInfo>(C2S.ROOM_CREATE, { name: this.label, interests });
    if (!r.ok) throw new Error(r.error.message);
    this.joined = r;
    return r.code;
  }

  async join(code: string, interests: Interest[] = ['Cricket']) {
    await this.ready();
    const r = await this.emit<JoinedInfo>(C2S.ROOM_JOIN, { code, name: this.label, interests });
    if (!r.ok) throw new Error(r.error.message);
    this.joined = r;
  }

  async until(pred: (v: RoomView) => boolean, what = 'state') {
    const end = Date.now() + 4000;
    while (Date.now() < end) {
      if (this.state && pred(this.state)) return this.state;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`${this.label}: timed out waiting for ${what}. Last: ${this.state?.phase}`);
  }

  async reconnect() {
    this.socket.disconnect();
    this.state = null;
    this.socket = this.open();
    await this.ready();
    const r = await this.emit<JoinedInfo>(C2S.SESSION_RESUME, { code: this.joined!.code, token: this.joined!.token });
    if (!r.ok) throw new Error(r.error.message);
  }

  close() {
    this.socket.disconnect();
  }
}

describe('end to end: 3 players, full round over real sockets', () => {
  it('plays a round, keeps the secret hidden, corrects a lying Setter, and restores sessions', async () => {
    const alice = new Player('Alice');
    const bob = new Player('Bob');
    const cara = new Player('Cara');

    // --- create & join via room code ---
    const code = await alice.create();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
    const lookup = (await (await fetch(`${url}/api/rooms/${code}`)).json()) as RoomLookup;
    expect(lookup).toMatchObject({ exists: true, joinable: true, players: 1 });
    await bob.join(code.toLowerCase());
    await cara.join(code);
    expect(await bob.emit(C2S.GAME_START)).toMatchObject({ ok: false, error: { code: 'not_host' } });
    await alice.until((v) => v.players.length === 3, 'lobby with 3 players');
    expect((await alice.until((v) => v.topInterests.length > 0)).topInterests[0]).toMatchObject({ interest: 'Cricket', count: 3 });

    // --- start: host is the first Setter ---
    expect(await alice.emit(C2S.GAME_START)).toMatchObject({ ok: true });
    const v0 = await bob.until((v) => v.phase === 'setter_entry');
    expect(v0.round!.setterId).toBe(alice.joined!.playerId);
    expect(v0.you.role).toBe('guesser');

    // --- Setter secretly picks a name ---
    expect(await bob.emit(C2S.SETTER_SUBMIT, { name: 'Nope', category: 'Cricket' })).toMatchObject({ ok: false });
    expect(await alice.emit(C2S.SETTER_SUBMIT, { name: 'Sachin Tendulkar', category: 'Cricket' })).toMatchObject({ ok: true });
    await cara.until((v) => v.phase === 'discussion');
    expect((await alice.until((v) => v.phase === 'discussion')).round!.secretName).toBe('Sachin Tendulkar');

    // --- private team chat: Guessers only ---
    expect(await alice.emit(C2S.CHAT_SEND, { text: 'hello?' })).toMatchObject({ ok: false, error: { code: 'not_guesser' } });
    expect(await bob.emit(C2S.CHAT_SEND, { text: 'secret plan: ask about sports' })).toMatchObject({ ok: true });
    await cara.until((v) => v.round!.chat.length === 1, 'chat delivered to Guessers');
    expect(alice.received.join('')).not.toContain('secret plan');

    // --- majority ready -> ask phase; the first Guesser to tap "I'll ask" gets the question ---
    await bob.emit(C2S.TURN_READY, { ready: true });
    await cara.emit(C2S.TURN_READY, { ready: true });
    const askView = await bob.until((v) => v.phase === 'ask');
    expect(askView.round!.askerId).toBeNull();
    expect(await alice.emit(C2S.ASK_CLAIM)).toMatchObject({ ok: false, error: { code: 'not_guesser' } });
    expect(await bob.emit(C2S.ASK_CLAIM)).toMatchObject({ ok: true });
    expect(await cara.emit(C2S.ASK_CLAIM)).toMatchObject({ ok: false, error: { code: 'already_claimed' } });
    expect((await cara.until((v) => v.round!.askerId !== null)).round!.askerId).toBe(bob.joined!.playerId);

    // Live typing: Guessers see the draft, the Setter does not.
    expect(await cara.emit(C2S.QUESTION_SUBMIT, { text: 'Hijack?', isGuess: false })).toMatchObject({ error: { code: 'not_asker' } });
    bob.socket.emit(C2S.QUESTION_DRAFT, { text: 'Is he a crick', isGuess: false });
    const end = Date.now() + 2000;
    while (cara.drafts.length === 0 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    expect(cara.drafts.at(-1)).toEqual({ text: 'Is he a crick', isGuess: false });
    expect(alice.drafts).toHaveLength(0);

    // --- peer review: the Setter must not see the question until the team approves it ---
    expect(await bob.emit(C2S.QUESTION_SUBMIT, { text: 'Rejected question?', isGuess: false })).toMatchObject({ ok: true });
    const review = await cara.until((v) => v.phase === 'review');
    expect(review.round!.question).toMatchObject({ text: 'Rejected question?' });
    expect((await alice.until((v) => v.phase === 'review')).round!.question).toBeNull();
    expect(await bob.emit(C2S.REVIEW_VOTE, { approve: true })).toMatchObject({ ok: false, error: { code: 'not_guesser' } });
    expect(await alice.emit(C2S.REVIEW_VOTE, { approve: true })).toMatchObject({ ok: false, error: { code: 'not_guesser' } });
    expect(await cara.emit(C2S.REVIEW_VOTE, { approve: false })).toMatchObject({ ok: true });
    // rejected: straight back to the same asker, nothing reached the Setter, no No was spent
    const retry = await bob.until((v) => v.phase === 'ask' && v.round!.askerId === bob.joined!.playerId);
    expect(retry.round!.draft).toEqual({ text: 'Rejected question?', isGuess: false });
    expect(retry.round!.noCount).toBe(0);
    expect(alice.received.join('')).not.toContain('Rejected question');

    expect(await bob.emit(C2S.QUESTION_SUBMIT, { text: 'Is he an actor?', isGuess: false })).toMatchObject({ ok: true });
    await cara.until((v) => v.phase === 'review');
    expect(await cara.emit(C2S.REVIEW_VOTE, { approve: true })).toMatchObject({ ok: true });
    const ans = await alice.until((v) => v.phase === 'answer');
    expect(ans.round!.question).toMatchObject({ text: 'Is he an actor?', isGuess: false });
    expect(await bob.emit(C2S.SETTER_ANSWER, { answer: 'no' })).toMatchObject({ ok: false, error: { code: 'not_setter' } });
    expect(await alice.emit(C2S.SETTER_ANSWER, { answer: 'no' })).toMatchObject({ ok: true });
    const t2 = await cara.until((v) => v.phase === 'discussion' && v.round!.noCount === 1);
    expect(t2.round!.history[0]).toMatchObject({ text: 'Is he an actor?', answer: 'no' });

    // --- the secret must never have reached a Guesser so far ---
    for (const p of [bob, cara]) {
      const all = p.received.join('');
      expect(all).not.toContain('Tendulkar');
      expect(all).not.toContain('Sachin');
    }

    // --- a Guesser refreshes the page mid-round and gets their state back ---
    await cara.reconnect();
    const restored = await cara.until((v) => v.phase === 'discussion');
    expect(restored.you.id).toBe(cara.joined!.playerId);
    expect(restored.round!.history).toHaveLength(1);
    expect(restored.round!.chat).toHaveLength(1);

    // --- second turn: Cara guesses correctly, the Setter lies with NO, server corrects ---
    await bob.emit(C2S.TURN_READY, { ready: true });
    await cara.emit(C2S.TURN_READY, { ready: true });
    await cara.until((v) => v.phase === 'ask');
    expect(await cara.emit(C2S.ASK_CLAIM)).toMatchObject({ ok: true }); // Cara is first this time
    expect(await bob.emit(C2S.ASK_CLAIM)).toMatchObject({ ok: false, error: { code: 'already_claimed' } });
    expect(await cara.emit(C2S.QUESTION_SUBMIT, { text: 'Is it sachin tendulkar?', isGuess: true })).toMatchObject({ ok: true });
    await bob.until((v) => v.phase === 'review');
    expect(await bob.emit(C2S.REVIEW_VOTE, { approve: true })).toMatchObject({ ok: true });
    await alice.until((v) => v.phase === 'answer');
    expect(await alice.emit(C2S.SETTER_ANSWER, { answer: 'no' })).toMatchObject({ ok: true });

    // --- round result: name revealed, scores updated ---
    const result = await bob.until((v) => v.phase === 'round_result');
    expect(result.round!.result).toMatchObject({ winner: 'guessers', reason: 'guessed', secretName: 'Sachin Tendulkar' });
    expect(result.round!.history[1]).toMatchObject({ answer: 'yes', overridden: true });
    const score = (id: string) => result.players.find((p) => p.id === id)!.score;
    expect(score(alice.joined!.playerId)).toBe(0);
    expect(score(bob.joined!.playerId)).toBe(1);
    expect(score(cara.joined!.playerId)).toBe(2); // 1 + winning-guess bonus

    // --- host starts the next round: Setter rotates to Bob ---
    expect(await bob.emit(C2S.ROUND_NEXT)).toMatchObject({ ok: false, error: { code: 'not_host' } });
    expect(await alice.emit(C2S.ROUND_NEXT)).toMatchObject({ ok: true });
    const r2 = await bob.until((v) => v.phase === 'setter_entry');
    expect(r2.round!.setterId).toBe(bob.joined!.playerId);
    expect(r2.you.role).toBe('setter');

    // --- host ends the game -> final leaderboard ---
    expect(await alice.emit(C2S.GAME_END)).toMatchObject({ ok: true });
    const over = await cara.until((v) => v.phase === 'game_over');
    expect(over.players.map((p) => p.score).sort()).toEqual([0, 1, 2]);

    for (const p of [alice, bob, cara]) p.close();
  });

  it('rejects joining unknown rooms and handles a lost session gracefully', async () => {
    const dave = new Player('Dave');
    await dave.ready();
    expect(await dave.emit(C2S.ROOM_JOIN, { code: 'ZZZZZ', name: 'Dave', interests: ['Music'] })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
    expect(await dave.emit(C2S.SESSION_RESUME, { code: 'ZZZZZ', token: 'nope' })).toMatchObject({
      ok: false,
      error: { code: 'invalid_session' },
    });
    expect(await dave.emit(C2S.GAME_START)).toMatchObject({ ok: false, error: { code: 'not_in_room' } });
    expect(await dave.emit(C2S.ROOM_CREATE, { name: 'Dave', interests: [] })).toMatchObject({
      ok: false,
      error: { code: 'invalid_interests' },
    });
    dave.close();
  });
});

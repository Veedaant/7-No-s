import { expect } from 'vitest';
import type { Interest, NoticePayload } from '@7nos/shared';
import { Room, type RoomOptions } from '../src/game/room';

export interface Harness {
  room: Room;
  ids: string[];
  notices: NoticePayload[];
  changes: () => number;
}

export function makeRoom(n = 3, interests: Interest[] = ['Cricket'], opts: RoomOptions = {}): Harness {
  const room = new Room('ABCDE', opts);
  const notices: NoticePayload[] = [];
  let changes = 0;
  room.listener = {
    change: () => void changes++,
    notice: (x) => void notices.push(x),
    draft: () => {},
  };
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = room.join(`Player${i}`, interests);
    if (!r.ok) throw new Error(r.error.message);
    ids.push(r.playerId);
    room.setConnected(r.playerId, true, `sock${i}`);
  }
  return { room, ids, notices, changes: () => changes };
}

export function must<T extends { ok: boolean }>(r: T): T {
  if (!r.ok) throw new Error(`Expected ok, got ${JSON.stringify(r)}`);
  return r;
}

export function view(room: Room, id: string) {
  const v = room.viewFor(id);
  if (!v) throw new Error('no view');
  return v;
}

/** Start the game and have the current Setter lock in a name -> discussion phase. */
export function toDiscussion(room: Room, secret = 'Virat Kohli', category: Interest = 'Cricket') {
  const host = room.hostId;
  if (room.phase === 'lobby') must(room.start(host));
  const setterId = view(room, host).round!.setterId;
  must(room.submitSecret(setterId, secret, category));
  return setterId;
}

/** Everyone ready -> ask phase, then `claimer` (default: first Guesser) taps "I'll ask". Returns the asker id. */
export function toAsk(room: Room, claimer?: string): string {
  const v0 = view(room, room.hostId);
  const guessers = v0.players.filter((p) => p.id !== v0.round!.setterId && !p.spectator && p.connected);
  for (const p of guessers) room.setReady(p.id, true);
  expect(room.phase).toBe('ask');
  expect(view(room, room.hostId).round!.askerId).toBeNull();
  const asker = claimer ?? guessers[0].id;
  must(room.claimAsk(asker));
  return asker;
}

/** Every other Guesser approves the pending question. */
export function approveAll(room: Room) {
  const v = view(room, room.hostId);
  expect(room.phase).toBe('review');
  for (const p of v.players) {
    if (p.id !== v.round!.setterId && p.id !== v.round!.askerId && !p.spectator && p.connected) must(room.vote(p.id, true));
  }
}

/** Run one full turn: discussion -> claim -> ask -> review -> answer. */
export function playTurn(room: Room, text: string, isGuess: boolean, answer: 'yes' | 'no', claimer?: string) {
  const asker = toAsk(room, claimer);
  must(room.submitQuestion(asker, text, isGuess));
  if (room.phase === 'review') approveAll(room);
  expect(room.phase).toBe('answer');
  const setterId = view(room, room.hostId).round!.setterId;
  must(room.answer(setterId, answer));
  return asker;
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_NOS, MAX_PLAYERS } from '@7nos/shared';
import { approveAll, makeRoom, must, playTurn, toAsk, toDiscussion, view } from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('joining and validation', () => {
  it('rejects duplicate names, bad interests, profanity and over-long names', () => {
    const { room } = makeRoom(1);
    expect(room.join('player0', ['Cricket'])).toMatchObject({ ok: false, error: { code: 'name_taken' } });
    expect(room.join('Zed', [])).toMatchObject({ ok: false, error: { code: 'invalid_interests' } });
    expect(room.join('Zed', ['Nonsense'])).toMatchObject({ ok: false, error: { code: 'invalid_interests' } });
    expect(room.join('what the fuck', ['Cricket'])).toMatchObject({ ok: false, error: { code: 'profanity' } });
    expect(room.join('x'.repeat(21), ['Cricket'])).toMatchObject({ ok: false, error: { code: 'invalid_name' } });
    expect(room.join('<script>', ['Cricket'])).toMatchObject({ ok: false, error: { code: 'invalid_name' } });
  });

  it('caps the room at 20 players', () => {
    const { room } = makeRoom(MAX_PLAYERS);
    expect(room.join('OneTooMany', ['Cricket'])).toMatchObject({ ok: false, error: { code: 'room_full' } });
  });

  it('only the host can start, and needs 2 connected players', () => {
    const { room, ids } = makeRoom(2);
    expect(room.start(ids[1])).toMatchObject({ ok: false, error: { code: 'not_host' } });
    room.setConnected(ids[1], false);
    expect(room.start(ids[0])).toMatchObject({ ok: false, error: { code: 'not_enough_players' } });
    room.setConnected(ids[1], true, 'x');
    must(room.start(ids[0]));
    expect(room.phase).toBe('setter_entry');
  });

  it('suggests the most common shared interests', () => {
    const { room, ids } = makeRoom(3, ['Cricket', 'Music']);
    room.updateProfile(ids[2], ['Cricket', 'Football']);
    const top = view(room, ids[0]).topInterests;
    expect(top[0]).toEqual({ interest: 'Cricket', count: 3 });
    expect(top.map((t) => t.interest)).toContain('Music');
    expect(top.map((t) => t.interest)).not.toContain('Football');
  });
});

describe('setter rotation', () => {
  it('starts with the host and rotates each round, wrapping around', () => {
    const { room, ids } = makeRoom(3);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push(toDiscussion(room));
      playTurn(room, 'Is it Virat Kohli?', true, 'yes');
      expect(room.phase).toBe('round_result');
      must(room.nextRound(ids[0]));
    }
    expect(seen).toEqual([ids[0], ids[1], ids[2], ids[0]]);
  });

  it('skips disconnected players when picking the next setter', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    playTurn(room, 'Is it Virat Kohli?', true, 'yes');
    room.setConnected(ids[1], false);
    must(room.nextRound(ids[0]));
    expect(view(room, ids[0]).round!.setterId).toBe(ids[2]);
  });
});

describe('scoring and the 7-No limit', () => {
  it('ends the round with a Setter win on the 7th No', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    for (let i = 1; i <= MAX_NOS; i++) {
      playTurn(room, `Question ${i}?`, false, 'no');
      const v = view(room, ids[0]);
      expect(v.round!.noCount).toBe(i);
    }
    expect(room.phase).toBe('round_result');
    const v = view(room, ids[1]);
    expect(v.round!.result).toMatchObject({ winner: 'setter', reason: 'seven_nos', secretName: 'Virat Kohli' });
    expect(v.players.find((p) => p.id === ids[0])!.score).toBe(1);
    expect(v.players.find((p) => p.id === ids[1])!.score).toBe(0);
  });

  it('a YES to a normal question does not add a No', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    playTurn(room, 'Is he alive?', false, 'yes');
    expect(view(room, ids[0]).round!.noCount).toBe(0);
    expect(room.phase).toBe('discussion');
    expect(view(room, ids[0]).round!.turn).toBe(2);
  });

  it('a wrong guess counts as a No', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    playTurn(room, 'Is it Rohit Sharma?', true, 'no');
    expect(view(room, ids[0]).round!.noCount).toBe(1);
    expect(room.phase).toBe('discussion');
  });

  it('a correct guess ends the round; Guessers get 1 point each and the asker a bonus', () => {
    const { room, ids } = makeRoom(4);
    toDiscussion(room);
    const asker = playTurn(room, 'Is it Virat Kohli?', true, 'yes');
    expect(room.phase).toBe('round_result');
    const v = view(room, ids[0]);
    const result = v.round!.result!;
    expect(result.winner).toBe('guessers');
    expect(result.winningAskerId).toBe(asker);
    const score = (id: string) => v.players.find((p) => p.id === id)!.score;
    expect(score(ids[0])).toBe(0);
    expect(score(asker)).toBe(2);
    for (const g of ids.slice(1).filter((id) => id !== asker)) expect(score(g)).toBe(1);
  });

  it('the server wins when the Setter answers a guess wrongly', () => {
    // Setter says NO to a correct guess -> Guessers still win.
    const a = makeRoom(3);
    toDiscussion(a.room);
    playTurn(a.room, 'Is it virat kohli?', true, 'no');
    expect(a.room.phase).toBe('round_result');
    expect(view(a.room, a.ids[0]).round!.result!.winner).toBe('guessers');
    expect(view(a.room, a.ids[0]).round!.history[0]).toMatchObject({ answer: 'yes', overridden: true });

    // Setter says YES to a wrong guess -> counted as a No.
    const b = makeRoom(3);
    toDiscussion(b.room);
    playTurn(b.room, 'Is it Sachin Tendulkar?', true, 'yes');
    expect(b.room.phase).toBe('discussion');
    expect(view(b.room, b.ids[0]).round!.noCount).toBe(1);
    expect(view(b.room, b.ids[0]).round!.history[0]).toMatchObject({ answer: 'no', overridden: true });
  });

  it('keeps scores across rounds and the host can end the game', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    playTurn(room, 'Is it Virat Kohli?', true, 'yes');
    must(room.nextRound(ids[0]));
    toDiscussion(room, 'Taylor Swift', 'Music');
    playTurn(room, 'Is it Taylor Swift?', true, 'yes');
    expect(view(room, ids[0]).players.reduce((s, p) => s + p.score, 0)).toBe(3 + 3);
    expect(room.endGame(ids[1])).toMatchObject({ ok: false, error: { code: 'not_host' } });
    must(room.endGame(ids[0]));
    expect(room.phase).toBe('game_over');
    must(room.resetToLobby(ids[0]));
    expect(room.phase).toBe('lobby');
    expect(view(room, ids[0]).players.every((p) => p.score === 0)).toBe(true);
  });
});

describe('who may do what', () => {
  it('enforces roles and phases', () => {
    const { room, ids } = makeRoom(3);
    must(room.start(ids[0]));
    // setter_entry
    expect(room.submitSecret(ids[1], 'Messi', 'Football')).toMatchObject({ error: { code: 'not_setter' } });
    expect(room.submitSecret(ids[0], 'x', 'Football')).toMatchObject({ error: { code: 'invalid_text' } });
    expect(room.submitSecret(ids[0], 'Messi', 'Nope')).toMatchObject({ ok: false });
    expect(room.setReady(ids[1], true)).toMatchObject({ error: { code: 'wrong_phase' } });
    must(room.submitSecret(ids[0], 'Lionel Messi', 'Football'));
    // discussion
    expect(room.submitSecret(ids[0], 'Other', 'Football')).toMatchObject({ error: { code: 'wrong_phase' } });
    expect(room.setReady(ids[0], true)).toMatchObject({ error: { code: 'not_guesser' } });
    expect(room.submitQuestion(ids[1], 'Is he alive?', false)).toMatchObject({ error: { code: 'wrong_phase' } });
    const asker = toAsk(room);
    const other = ids.find((i) => i !== ids[0] && i !== asker)!;
    // ask
    expect(room.submitQuestion(other, 'Sneaky?', false)).toMatchObject({ error: { code: 'not_asker' } });
    expect(room.submitQuestion(ids[0], 'Setter asks?', false)).toMatchObject({ error: { code: 'not_asker' } });
    expect(room.submitQuestion(asker, '   ', false)).toMatchObject({ error: { code: 'invalid_text' } });
    expect(room.submitQuestion(asker, 'a'.repeat(141), false)).toMatchObject({ error: { code: 'invalid_text' } });
    expect(room.submitQuestion(asker, 'What the fuck is this?', false)).toMatchObject({ error: { code: 'profanity' } });
    expect(room.answer(ids[0], 'yes')).toMatchObject({ error: { code: 'wrong_phase' } });
    must(room.submitQuestion(asker, 'Is he alive?', false));
    expect(room.answer(ids[0], 'yes')).toMatchObject({ error: { code: 'wrong_phase' } }); // still being verified
    approveAll(room);
    // answer
    expect(room.answer(asker, 'yes')).toMatchObject({ error: { code: 'not_setter' } });
    expect(room.answer(ids[0], 'maybe')).toMatchObject({ error: { code: 'bad_request' } });
    must(room.answer(ids[0], 'yes'));
  });

  it('never exposes the secret name to Guessers or spectators before the round ends', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room, 'Zendaya Coleman', 'Hollywood');
    const late = room.join('Latecomer', ['Cricket']);
    if (!late.ok) throw new Error('join failed');
    room.setConnected(late.playerId, true, 'late');
    playTurn(room, 'Is she an actress?', false, 'yes');
    expect(JSON.stringify(view(room, ids[0]))).toContain('Zendaya Coleman'); // the Setter knows
    for (const id of [ids[1], ids[2], late.playerId]) {
      expect(JSON.stringify(view(room, id))).not.toContain('Zendaya');
      expect(view(room, id).round!.secretName).toBeNull();
    }
    playTurn(room, 'Is it Zendaya Coleman?', true, 'yes');
    expect(room.phase).toBe('round_result');
    for (const id of ids) expect(view(room, id).round!.secretName).toBe('Zendaya Coleman');
  });
});

describe('discussion and ask phases', () => {
  it('ends discussion early when a majority of Guessers is ready', () => {
    const { room, ids } = makeRoom(5); // 4 guessers -> need 3
    toDiscussion(room);
    room.setReady(ids[1], true);
    room.setReady(ids[2], true);
    expect(room.phase).toBe('discussion');
    room.setReady(ids[2], false);
    room.setReady(ids[3], true);
    room.setReady(ids[4], true);
    expect(room.phase).toBe('ask');
  });

  it('moves to the ask phase when the discussion timer runs out', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    const v = view(room, ids[1]);
    expect(v.round!.phaseEndsAt! - v.serverNow).toBe(60_000);
    vi.advanceTimersByTime(59_999);
    expect(room.phase).toBe('discussion');
    vi.advanceTimersByTime(1);
    expect(room.phase).toBe('ask');
  });

  it('honours a configurable discussion timer', () => {
    const { room, ids } = makeRoom(3);
    must(room.updateSettings(ids[0], { discussionSeconds: 20, askSeconds: 15 }));
    expect(room.updateSettings(ids[1], { discussionSeconds: 30 })).toMatchObject({ error: { code: 'not_host' } });
    expect(room.updateSettings(ids[0], { discussionSeconds: 5 })).toMatchObject({ ok: false });
    toDiscussion(room);
    vi.advanceTimersByTime(20_000);
    expect(room.phase).toBe('ask');
  });

  it('releases the question when the asker times out, so anyone can claim it', () => {
    const { room, ids, notices } = makeRoom(4);
    toDiscussion(room);
    const first = toAsk(room);
    expect(first).toBe(ids[1]);
    vi.advanceTimersByTime(45_000);
    expect(room.phase).toBe('ask');
    expect(view(room, ids[0]).round!.askerId).toBeNull();
    expect(notices.some((n) => n.message.includes('ran out of time'))).toBe(true);
    expect(room.submitQuestion(first, 'Late?', false)).toMatchObject({ error: { code: 'not_asker' } });
    must(room.claimAsk(ids[3]));
    expect(view(room, ids[0]).round!.askerId).toBe(ids[3]);
  });

  it('keeps waiting (and re-arms the timer) if nobody claims the question', () => {
    const { room, ids, notices } = makeRoom(3);
    toDiscussion(room);
    for (const id of ids.slice(1)) room.setReady(id, true);
    vi.advanceTimersByTime(45_000);
    expect(room.phase).toBe('ask');
    expect(view(room, ids[0]).round!.askerId).toBeNull();
    expect(notices.some((n) => n.message.includes('Nobody has stepped up'))).toBe(true);
    must(room.claimAsk(ids[2]));
  });

  it('releases the question if the asker disconnects', () => {
    const { room, ids } = makeRoom(4);
    toDiscussion(room);
    expect(toAsk(room)).toBe(ids[1]);
    room.setConnected(ids[1], false);
    expect(view(room, ids[0]).round!.askerId).toBeNull();
    expect(room.phase).toBe('ask');
    must(room.claimAsk(ids[2]));
  });

  it('only Guessers can chat, the Setter cannot see it, and chat is rate limited', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    expect(room.sendChat(ids[0], 'psst')).toMatchObject({ error: { code: 'not_guesser' } });
    for (let i = 0; i < 5; i++) must(room.sendChat(ids[1], `hello ${i}`));
    expect(room.sendChat(ids[1], 'too many')).toMatchObject({ error: { code: 'rate_limited' } });
    expect(room.sendChat(ids[2], 'fuck')).toMatchObject({ error: { code: 'profanity' } });
    expect(view(room, ids[2]).round!.chat).toHaveLength(5);
    expect(view(room, ids[0]).round!.chat).toHaveLength(0);
    vi.advanceTimersByTime(2100);
    must(room.sendChat(ids[1], 'back again'));
  });

  it('shows the live draft only to non-setters and only the asker can type', () => {
    const { room, ids } = makeRoom(3);
    const drafts: Array<[string[], string]> = [];
    room.listener = { ...room.listener, draft: (to, d) => void drafts.push([to, d.text]) };
    toDiscussion(room);
    const asker = toAsk(room);
    expect(room.setDraft(ids[2], 'hijack', false)).toMatchObject({ error: { code: 'not_asker' } });
    must(room.setDraft(asker, 'Is he', false));
    expect(drafts[0][0]).not.toContain(ids[0]);
    expect(drafts[0][0]).not.toContain(asker);
    expect(view(room, ids[0]).round!.draft).toBeNull();
    expect(view(room, ids[2]).round!.draft).toEqual({ text: 'Is he', isGuess: false });
  });
});

describe('disconnects and edge cases', () => {
  it('pauses when the Setter drops, resumes on return with the remaining time', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    vi.advanceTimersByTime(20_000);
    room.setConnected(ids[0], false);
    expect(view(room, ids[1]).pause).toMatchObject({ reason: 'setter_disconnected' });
    expect(view(room, ids[1]).round!.phaseEndsAt).toBeNull();
    vi.advanceTimersByTime(50_000); // longer than the discussion would have lasted
    expect(room.phase).toBe('discussion');
    expect(room.setReady(ids[1], true)).toMatchObject({ error: { code: 'paused' } });
    room.setConnected(ids[0], true, 'back');
    const v = view(room, ids[1]);
    expect(v.pause).toBeNull();
    expect(v.round!.phaseEndsAt! - v.serverNow).toBe(40_000);
    vi.advanceTimersByTime(40_000);
    expect(room.phase).toBe('ask');
  });

  it('cancels the round after 60s without the Setter and rotates', () => {
    const { room, ids, notices } = makeRoom(3);
    toDiscussion(room);
    playTurn(room, 'Is he alive?', false, 'no');
    room.setConnected(ids[0], false);
    vi.advanceTimersByTime(59_000);
    expect(view(room, ids[1]).round!.setterId).toBe(ids[0]);
    vi.advanceTimersByTime(1_000);
    const v = view(room, ids[1]);
    expect(v.round!.setterId).toBe(ids[1]);
    expect(v.phase).toBe('setter_entry');
    expect(v.round!.noCount).toBe(0);
    expect(v.pause).toBeNull();
    expect(v.players.every((p) => p.score === 0)).toBe(true);
    expect(notices.some((n) => n.message.includes('cancelled'))).toBe(true);
  });

  it('pauses with fewer than 2 players and resumes when they return', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    room.setConnected(ids[1], false);
    expect(view(room, ids[0]).pause).toBeNull(); // setter + 1 guesser is still 2
    room.setConnected(ids[2], false);
    expect(view(room, ids[0]).pause).toMatchObject({ reason: 'not_enough_players' });
    room.setConnected(ids[2], true, 'again');
    expect(view(room, ids[0]).pause).toBeNull();
  });

  it('transfers host when the host leaves, and after a disconnect grace period', () => {
    const { room, ids } = makeRoom(3);
    must(room.leave(ids[0]));
    expect(room.hostId).toBe(ids[1]);
    room.setConnected(ids[1], false);
    expect(room.hostId).toBe(ids[1]); // grace period for refreshes
    vi.advanceTimersByTime(15_000);
    expect(room.hostId).toBe(ids[2]);
  });

  it('cancels the round immediately if the Setter leaves for good', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    must(room.leave(ids[0]));
    expect(room.phase).toBe('setter_entry');
    expect(view(room, ids[1]).round!.setterId).toBe(ids[1]);
  });

  it('makes late joiners spectators until the next round', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    const late = room.join('Late', ['Cricket']);
    if (!late.ok) throw new Error();
    room.setConnected(late.playerId, true, 'late');
    expect(view(room, late.playerId).you.role).toBe('spectator');
    expect(room.sendChat(late.playerId, 'hi')).toMatchObject({ error: { code: 'not_guesser' } });
    const asker = toAsk(room);
    expect(asker).not.toBe(late.playerId);
    must(room.submitQuestion(asker, 'Is it Virat Kohli?', true));
    approveAll(room);
    must(room.answer(ids[0], 'yes'));
    must(room.nextRound(ids[0]));
    expect(view(room, late.playerId).you.role).not.toBe('spectator');
  });

  it('restores a player from their session token', () => {
    const { room, ids } = makeRoom(3);
    const rec = room.join('Reconnector', ['Music']);
    if (!rec.ok) throw new Error();
    room.setConnected(rec.playerId, true, 's1');
    room.setConnected(rec.playerId, false);
    const found = room.findByToken(rec.token);
    expect(found?.id).toBe(rec.playerId);
    room.setConnected(found!.id, true, 's2');
    expect(view(room, rec.playerId).you.id).toBe(rec.playerId);
    expect(room.findByToken('bogus')).toBeNull();
    expect(ids).toHaveLength(3);
  });

  it('removes lobby players who stay disconnected', () => {
    const { room, ids } = makeRoom(3);
    room.setConnected(ids[2], false);
    expect(room.playerCount).toBe(3);
    vi.advanceTimersByTime(30_000);
    expect(room.playerCount).toBe(2);
  });
});

describe('activity timeline', () => {
  it('records joins, disconnects, reconnects and leaves', () => {
    const { room, ids } = makeRoom(2);
    const kinds = () => view(room, ids[0]).timeline.map((e) => e.kind);
    expect(kinds()).toEqual(['join', 'join']);
    room.setConnected(ids[1], false);
    room.setConnected(ids[1], true, 'again');
    must(room.leave(ids[1]));
    expect(kinds()).toEqual(['join', 'join', 'disconnect', 'reconnect', 'leave']);
    const last = view(room, ids[0]).timeline.at(-1)!;
    expect(last.message).toBe('Player1 left the room');
  });

  it('records game milestones', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    playTurn(room, 'Is it Virat Kohli?', true, 'yes');
    const msgs = view(room, ids[0]).timeline.map((e) => e.message);
    expect(msgs).toContain('Round 1 started. Player0 is the Setter');
    expect(msgs).toContain('Round 1 over. The Guessers win');
  });
});

describe('lobby chat', () => {
  it('lets everyone chat in the lobby, with the same limits, and hides it in rounds', () => {
    const { room, ids } = makeRoom(3);
    must(room.sendChat(ids[0], 'hello all'));
    must(room.sendChat(ids[2], 'hey!'));
    expect(room.sendChat(ids[1], 'what the fuck')).toMatchObject({ error: { code: 'profanity' } });
    expect(room.sendChat(ids[1], '   ')).toMatchObject({ error: { code: 'invalid_text' } });
    for (const id of ids) expect(view(room, id).lobbyChat.map((m) => m.text)).toEqual(['hello all', 'hey!']);
    for (let i = 0; i < 4; i++) must(room.sendChat(ids[0], `spam ${i}`));
    expect(room.sendChat(ids[0], 'one too many')).toMatchObject({ error: { code: 'rate_limited' } });
    toDiscussion(room);
    expect(view(room, ids[1]).lobbyChat).toEqual([]);
  });
});

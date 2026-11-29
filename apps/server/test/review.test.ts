import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { approveAll, makeRoom, must, toAsk, toDiscussion, view } from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('first-to-claim asking and peer review', () => {
  it('only the first Guesser to claim can ask; everyone else is locked out', () => {
    const { room, ids } = makeRoom(4);
    toDiscussion(room);
    for (const id of ids.slice(1)) room.setReady(id, true);
    expect(room.phase).toBe('ask');
    expect(room.claimAsk(ids[0])).toMatchObject({ error: { code: 'not_guesser' } }); // Setter can't
    must(room.claimAsk(ids[3])); // first click wins, not seat order
    expect(room.claimAsk(ids[1])).toMatchObject({ error: { code: 'already_claimed' } });
    expect(room.setDraft(ids[1], 'hijack', false)).toMatchObject({ error: { code: 'not_asker' } });
    expect(room.submitQuestion(ids[1], 'Hijack?', false)).toMatchObject({ error: { code: 'not_asker' } });
    expect(view(room, ids[0]).round!.askerId).toBe(ids[3]);
  });

  it('cannot claim outside the ask phase', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    expect(room.claimAsk(ids[1])).toMatchObject({ error: { code: 'wrong_phase' } });
  });

  it('hides the pending question from the Setter until the team approves it', () => {
    const { room, ids } = makeRoom(3);
    toDiscussion(room);
    const asker = toAsk(room);
    must(room.submitQuestion(asker, 'Is it Virat Kohli?', true));
    expect(room.phase).toBe('review');
    expect(view(room, ids[0]).round!.question).toBeNull();
    expect(JSON.stringify(view(room, ids[0]))).not.toContain('Is it Virat Kohli?');
    expect(view(room, ids[2]).round!.question).toMatchObject({ text: 'Is it Virat Kohli?', isGuess: true });
    expect(room.answer(ids[0], 'yes')).toMatchObject({ error: { code: 'wrong_phase' } });
    expect(room.vote(asker, true)).toMatchObject({ error: { code: 'not_guesser' } }); // asker can't self-approve
    expect(room.vote(ids[0], true)).toMatchObject({ error: { code: 'not_guesser' } }); // nor can the Setter
    must(room.vote(ids[2], true));
    expect(room.phase).toBe('answer');
    expect(view(room, ids[0]).round!.question).toMatchObject({ text: 'Is it Virat Kohli?' });
  });

  it('sends a rejected question back to the same asker to try again, at no cost', () => {
    const { room, ids, notices } = makeRoom(4); // reviewers: 2
    toDiscussion(room);
    const asker = toAsk(room);
    must(room.submitQuestion(asker, 'Is it Rohit Sharma?', true));
    must(room.vote(ids[2], false)); // 1 of 2 rejecting means a majority can no longer approve
    expect(room.phase).toBe('ask');
    expect(view(room, ids[0]).round!.askerId).toBe(asker);
    expect(view(room, ids[0]).round!.noCount).toBe(0);
    expect(view(room, asker).round!.draft).toEqual({ text: 'Is it Rohit Sharma?', isGuess: true });
    expect(notices.some((n) => n.message.includes("didn't accept"))).toBe(true);
    must(room.submitQuestion(asker, 'Is it Virat Kohli?', true));
    must(room.vote(ids[2], true));
    expect(room.phase).toBe('review'); // needs a majority of the 2 reviewers
    must(room.vote(ids[3], true));
    expect(room.phase).toBe('answer');
  });

  it('needs a strict majority of reviewers', () => {
    const { room, ids } = makeRoom(5); // 4 guessers: asker + 3 reviewers
    toDiscussion(room);
    const asker = toAsk(room);
    must(room.submitQuestion(asker, 'Is he alive?', false));
    const reviewers = ids.slice(1).filter((i) => i !== asker);
    must(room.vote(reviewers[0], true));
    must(room.vote(reviewers[1], false));
    expect(room.phase).toBe('review');
    must(room.vote(reviewers[2], true));
    expect(room.phase).toBe('answer');
  });

  it('skips the review when nobody else can verify (2-player game)', () => {
    const { room, ids } = makeRoom(2);
    toDiscussion(room);
    const asker = toAsk(room);
    expect(asker).toBe(ids[1]);
    must(room.submitQuestion(asker, 'Is he alive?', false));
    expect(room.phase).toBe('answer');
  });

  it('decides by the votes cast when the review times out; no votes means try again', () => {
    const { room, ids } = makeRoom(4);
    toDiscussion(room);
    const asker = toAsk(room);
    must(room.submitQuestion(asker, 'Is he alive?', false));
    vi.advanceTimersByTime(45_000);
    expect(room.phase).toBe('ask');
    must(room.submitQuestion(asker, 'Is he alive?', false));
    must(room.vote(ids[2], true));
    vi.advanceTimersByTime(45_000);
    expect(room.phase).toBe('answer');
  });

  it('re-evaluates when a reviewer drops, and releases the claim if the asker drops', () => {
    const a = makeRoom(4);
    toDiscussion(a.room);
    const asker = toAsk(a.room);
    must(a.room.submitQuestion(asker, 'Is he alive?', false));
    must(a.room.vote(a.ids[2], true)); // 1 of 2 approved
    a.room.setConnected(a.ids[3], false); // the only remaining reviewer already approved
    expect(a.room.phase).toBe('answer');

    const b = makeRoom(4);
    toDiscussion(b.room);
    const asker2 = toAsk(b.room);
    must(b.room.submitQuestion(asker2, 'Is he alive?', false));
    b.room.setConnected(asker2, false);
    expect(b.room.phase).toBe('ask');
    expect(view(b.room, b.ids[0]).round!.askerId).toBeNull();
  });

  it('approveAll helper drives a normal turn to the Setter', () => {
    const { room } = makeRoom(4);
    toDiscussion(room);
    const asker = toAsk(room);
    must(room.submitQuestion(asker, 'Is he alive?', false));
    approveAll(room);
    expect(room.phase).toBe('answer');
  });
});

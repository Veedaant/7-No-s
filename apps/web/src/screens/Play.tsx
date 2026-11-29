import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LIMITS, type RoomView, type RoundView } from '@7nos/shared';
import { Panel, Timer } from '../components/common';
import { InterestIcon } from '../components/pixel';
import { TeamChat } from '../components/game';
import { play } from '../lib/feedback';
import { useGame } from '../state/GameProvider';

const QUICK_QUESTIONS = [
  'Is this person alive?',
  'Is this person a man?',
  'Is this person a woman?',
  'Is this person Indian?',
  'Is this person still active today?',
];

function nameOf(view: RoomView, id: string | null | undefined) {
  return view.players.find((p) => p.id === id)?.name ?? 'Someone';
}

function CategoryChip({ round }: { round: RoundView }) {
  if (!round.category) return null;
  return (
    <span className="chip !border-neon !bg-neon/15 !text-lime-100">
      <InterestIcon interest={round.category} />
      Category: {round.category}
    </span>
  );
}

function ModeSelect({ isGuess, onChange }: { isGuess: boolean; onChange: (v: boolean) => void }) {
  const base = 'min-h-12 flex-1 rounded-md px-3 py-2 text-sm font-extrabold uppercase tracking-wide transition';
  return (
    <div role="radiogroup" aria-label="What are you sending?" className="flex gap-2 rounded-lg border-2 border-blue-500/60 bg-navy-950 p-1.5">
      <button
        type="button"
        role="radio"
        aria-checked={!isGuess}
        onClick={() => onChange(false)}
        className={`${base} ${!isGuess ? 'bg-pix-blue text-white shadow-[0_3px_0_#0a1030]' : 'text-white hover:bg-white/10'}`}
      >
        Ask a question
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={isGuess}
        onClick={() => onChange(true)}
        className={`${base} ${isGuess ? 'bg-neon text-navy-900 shadow-[0_3px_0_#0a1030]' : 'text-white hover:bg-white/10'}`}
      >
        Make a guess
      </button>
    </div>
  );
}

/** The asker types the team's single question. */
function Composer() {
  const { view, sendDraft, submitQuestion } = useGame();
  const [retry] = useState(() => !!view?.round?.draft?.text);
  const [text, setText] = useState(view?.round?.draft?.text ?? '');
  const [isGuess, setIsGuess] = useState(view?.round?.draft?.isGuess ?? false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => sendDraft({ text, isGuess }), 70);
    return () => window.clearTimeout(timer.current);
  }, [text, isGuess, sendDraft]);

  if (!view?.round) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const r = await submitQuestion({ text, isGuess });
    if (r.ok) play('ready');
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      {retry && (
        <p role="alert" className="rounded-lg border-2 border-amber-300 bg-amber-950 p-2 text-sm text-amber-100">
          Your team didn’t accept that. Fix it and send it again.
        </p>
      )}
      <ModeSelect isGuess={isGuess} onChange={setIsGuess} />
      <p className="text-xs text-slate-300">
        {isGuess ? 'Name the person directly. If you are wrong, it counts as a No.' : 'A yes/no question. Switch to “Make a guess” to name the person.'}
      </p>
      <div>
        <label htmlFor="question" className="label">
          {isGuess ? 'Your guess' : 'Your team’s question'}
        </label>
        <input
          id="question"
          className={`input ${isGuess ? '!border-neon' : ''}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={LIMITS.question}
          placeholder={isGuess ? 'Is it Virat Kohli?' : 'Is this person alive?'}
          autoComplete="off"
          enterKeyHint="send"
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
        />
      </div>
      {!isGuess && (
        <div className="flex flex-wrap gap-2" aria-label="Quick questions">
          {QUICK_QUESTIONS.map((q) => (
            <button key={q} type="button" className="chip hover:bg-white/20" onClick={() => setText(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
      <button type="submit" className={`btn w-full !min-h-14 text-lg ${isGuess ? 'btn-pink' : 'btn-primary'}`} disabled={busy || !text.trim()}>
        {isGuess ? 'Send guess to your team' : 'Send question to your team'}
      </button>
    </form>
  );
}

export function GuesserPlay() {
  const { view, liveDraft, setReady, claimAsk, vote } = useGame();
  const [claiming, setClaiming] = useState(false);
  if (!view?.round) return null;
  const round = view.round;
  const me = view.you.id;
  const myVote = round.votes[me];
  const reviewers = view.players.filter((p) => !p.spectator && p.id !== round.setterId && p.id !== round.askerId && p.connected);
  const voted = reviewers.filter((p) => round.votes[p.id] !== undefined).length;
  const setter = nameOf(view, round.setterId);
  const asker = nameOf(view, round.askerId);
  const iAmAsker = round.askerId === me;
  const guessers = view.players.filter((p) => !p.spectator && p.id !== round.setterId && p.connected);
  const readyCount = guessers.filter((p) => round.readyIds.includes(p.id)).length;
  const iAmReady = round.readyIds.includes(me);
  const draft = liveDraft ?? round.draft ?? { text: '', isGuess: false };

  return (
    <>
      <Panel art={round.category}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <CategoryChip round={round} />
          <span className="chip">Turn {round.turn}</span>
        </div>

        {view.phase === 'discussion' && (
          <div className="space-y-3">
            <Timer endsAt={round.phaseEndsAt} total={view.settings.discussionSeconds} label="Discuss with your team" />
            <p className="text-sm text-slate-200">
              Agree on <strong>one</strong> question. Next, the first of you to tap <strong>I’ll ask</strong> writes it, and the rest of the team approves it before the Setter sees it.
            </p>
            <button
              type="button"
              aria-pressed={iAmReady}
              aria-label={iAmReady ? 'Ready to ask. Tap to undo' : 'Tap when you are ready to ask'}
              onClick={() => {
                play('ready');
                void setReady(!iAmReady);
              }}
              disabled={!!view.pause}
              className={`btn w-full !min-h-14 text-lg ${iAmReady ? 'btn-yes' : 'btn-primary'}`}
            >
              {iAmReady ? 'Ready (tap to undo)' : 'Ready to ask'}
            </button>
            <p className="text-center text-sm text-slate-300" aria-live="polite">
              {readyCount} of {guessers.length} ready. A majority starts the question early.
            </p>
          </div>
        )}

        {view.phase === 'ask' && (
          <div className="space-y-3">
            <Timer
              endsAt={round.phaseEndsAt}
              total={view.settings.askSeconds}
              label={!round.askerId ? 'Who will ask?' : iAmAsker ? 'Your turn to ask' : `${asker} is asking`}
            />
            {!round.askerId ? (
              <div className="space-y-2 text-center">
                <p className="text-sm text-slate-200">First to tap writes the team’s question. Everyone else then approves it.</p>
                <button
                  type="button"
                  className="btn btn-pink w-full !min-h-16 text-xl"
                  disabled={claiming || !!view.pause}
                  onClick={async () => {
                    setClaiming(true);
                    await claimAsk();
                    setClaiming(false);
                  }}
                >
                  I’ll ask!
                </button>
              </div>
            ) : iAmAsker ? (
              <Composer key={`${round.number}-${round.turn}-${round.askerId}`} />
            ) : (
              <div aria-live="polite">
                <p className="label">{asker} is typing the team’s question…</p>
                <div className={`min-h-16 rounded-lg border bg-navy-950/70 p-4 text-lg font-semibold ${draft.isGuess ? 'border-neon' : 'border-blue-500/50'}`}>
                  {draft.text || <span className="animate-pulse-soft text-slate-400">…</span>}
                  {draft.isGuess && <span className="ml-2 rounded-sm bg-neon px-2 py-0.5 text-xs font-bold text-navy-900">GUESS</span>}
                </div>
                <p className="mt-2 text-xs text-slate-400">Only {asker} can edit this. You’ll get to approve it before it goes to the Setter.</p>
              </div>
            )}
          </div>
        )}

        {view.phase === 'review' && round.question && (
          <div className="space-y-3" aria-live="polite">
            <Timer endsAt={round.phaseEndsAt} total={view.settings.askSeconds} label="Team vote" />
            <p className="text-sm text-slate-300">
              {asker} wants to {round.question.isGuess ? 'guess' : 'ask'}:
            </p>
            <div className={`rounded-lg border-2 bg-navy-950/70 p-4 text-xl font-bold ${round.question.isGuess ? 'border-neon' : 'border-blue-500/60'}`}>
              {round.question.text}
              {round.question.isGuess && <span className="ml-2 rounded-sm bg-neon px-2 py-0.5 text-xs font-bold text-navy-900">GUESS</span>}
            </div>
            {iAmAsker ? (
              <p className="animate-pulse-soft text-center text-slate-200">
                Waiting for your team to verify… ({voted} of {reviewers.length} voted)
              </p>
            ) : (
              <>
                <p className="text-sm text-slate-200">Is this a legit {round.question.isGuess ? 'guess' : 'question'}? A majority has to approve before the Setter sees it.</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    className={`btn btn-yes !min-h-14 ${myVote === true ? 'ring-4 ring-white' : ''}`}
                    aria-pressed={myVote === true}
                    disabled={!!view.pause}
                    onClick={() => void vote(true)}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className={`btn btn-no !min-h-14 ${myVote === false ? 'ring-4 ring-white' : ''}`}
                    aria-pressed={myVote === false}
                    disabled={!!view.pause}
                    onClick={() => void vote(false)}
                  >
                    Reject
                  </button>
                </div>
                <p className="text-center text-sm text-slate-300">
                  {voted} of {reviewers.length} voted{myVote !== undefined ? ' (you can change your vote)' : ''}
                </p>
              </>
            )}
          </div>
        )}

        {view.phase === 'answer' && round.question && (
          <div className="space-y-3 text-center" aria-live="polite">
            <p className="text-sm text-slate-300">
              {nameOf(view, round.question.askerId)} {round.question.isGuess ? 'guessed' : 'asked'}:
            </p>
            <p className="text-2xl font-black leading-snug">{round.question.text}</p>
            <p className="animate-pulse-soft text-slate-300">Waiting for {setter} to answer YES or NO…</p>
          </div>
        )}
      </Panel>

      <TeamChat messages={round.chat} canSend />
    </>
  );
}

export function SetterPlay() {
  const { view, answer } = useGame();
  const [reveal, setReveal] = useState(true);
  const [busy, setBusy] = useState(false);
  const turnKey = view?.round ? `${view.round.number}-${view.round.turn}` : '';
  useEffect(() => setBusy(false), [turnKey]);
  if (!view?.round) return null;
  const round = view.round;
  const asker = nameOf(view, round.askerId);

  const respond = async (a: 'yes' | 'no') => {
    setBusy(true);
    const r = await answer(a);
    if (!r.ok) setBusy(false);
  };

  return (
    <>
      <Panel art={round.category}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-300">Your secret person</p>
            <p className="truncate text-2xl font-black" aria-live="off">
              {reveal ? round.secretName : '••••••••'}
            </p>
          </div>
          <button type="button" className="btn btn-ghost !min-h-11 shrink-0" aria-pressed={!reveal} onClick={() => setReveal((r) => !r)}>
            {reveal ? 'Hide' : 'Show'}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <CategoryChip round={round} />
          <span className="chip">Turn {round.turn}</span>
        </div>
      </Panel>

      {view.phase === 'discussion' && (
        <Panel>
          <div className="space-y-3 text-center">
            <p className="text-lg font-black">The Guessers are huddling…</p>
            <Timer endsAt={round.phaseEndsAt} total={view.settings.discussionSeconds} label="Discussion" />
            <p className="text-sm text-slate-300">You can’t see their chat.</p>
          </div>
        </Panel>
      )}

      {view.phase === 'ask' && (
        <Panel>
          <div className="space-y-3 text-center">
            <p className="text-lg font-black">{round.askerId ? `${asker} is typing the question…` : 'The Guessers are deciding who asks…'}</p>
            <Timer endsAt={round.phaseEndsAt} total={view.settings.askSeconds} label="Asking" />
          </div>
        </Panel>
      )}

      {view.phase === 'review' && (
        <Panel>
          <div className="space-y-3 text-center">
            <p className="text-lg font-black">The Guessers are verifying their question…</p>
            <Timer endsAt={round.phaseEndsAt} total={view.settings.askSeconds} label="Team vote" />
            <p className="text-sm text-slate-300">You’ll see it once most of the team approves it.</p>
          </div>
        </Panel>
      )}

      {view.phase === 'answer' && round.question && (
        <Panel className="animate-rise !border-amber-300/40">
          <div className="space-y-4">
            <div className="text-center">
              <p className="text-sm text-slate-300">
                {nameOf(view, round.question.askerId)} {round.question.isGuess ? 'is guessing' : 'asks'}:
              </p>
              <p className="mt-1 text-3xl font-black leading-snug" aria-live="assertive">
                {round.question.text}
              </p>
              {round.question.isGuess && (
                <p className="mx-auto mt-3 max-w-sm rounded-lg border-2 border-neon/60 bg-neon/10 p-3 text-sm text-lime-100">
                  This is a <strong>guess</strong>! The server double-checks guesses, so answer honestly.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className="btn btn-yes !min-h-24 text-3xl" disabled={busy || !!view.pause} onClick={() => respond('yes')} aria-label="Answer YES">
                YES
              </button>
              <button type="button" className="btn btn-no !min-h-24 text-3xl" disabled={busy || !!view.pause} onClick={() => respond('no')} aria-label="Answer NO">
                NO
              </button>
            </div>
            <p className="text-center text-xs text-slate-300">A NO moves the counter closer to 7. A YES to a regular question doesn’t.</p>
          </div>
        </Panel>
      )}
    </>
  );
}

export function SpectatorPlay() {
  const { view } = useGame();
  if (!view?.round) return null;
  const round = view.round;
  const asker = nameOf(view, round.askerId);
  const text =
    view.phase === 'discussion'
      ? 'The Guessers are discussing their next question.'
      : view.phase === 'ask'
        ? round.askerId
          ? `${asker} is writing the question.`
          : 'The Guessers are deciding who asks.'
        : view.phase === 'review'
          ? 'The team is voting on the question.'
          : view.phase === 'answer'
          ? 'The Setter is answering.'
          : 'The Setter is choosing a secret person.';
  return (
    <Panel>
      <div className="space-y-3 py-2 text-center">
        <p className="text-lg font-black">{text}</p>
        <CategoryChip round={round} />
        {round.question && view.phase === 'answer' && <p className="text-xl font-bold">“{round.question.text}”</p>}
        <p className="text-sm text-slate-300">You’ll be part of the next round.</p>
      </div>
    </Panel>
  );
}

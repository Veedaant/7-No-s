import { useState, type FormEvent } from 'react';
import { INTERESTS, LIMITS, type Interest } from '@7nos/shared';
import { Panel } from '../components/common';
import { InterestTile } from '../components/pixel';
import { TeamChat } from '../components/game';
import { useGame } from '../state/GameProvider';

/** Setter: secretly choose a famous person and a category. */
export function SetterEntry() {
  const { view, submitSecret } = useGame();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Interest | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!view) return null;

  const top = view.topInterests.map((t) => t.interest);
  const warn = category !== null && !top.includes(category);
  const guesserCount = view.players.filter((p) => !p.spectator && p.id !== view.you.id).length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!category) return;
    setBusy(true);
    setError(null);
    const r = await submitSecret(name, category);
    setBusy(false);
    if (!r.ok) setError(r.error.message);
  };

  return (
    <Panel title="Choose your secret person" art={category}>
      <form onSubmit={submit} className="space-y-4" aria-describedby="secret-help">
        <p id="secret-help" className="text-sm text-slate-300">
          Think of a famous person that <strong>everyone</strong> will know. Only you can see this name until the round ends.
        </p>
        <div>
          <label htmlFor="secret" className="label">
            Famous person’s name
          </label>
          <div className="flex gap-2">
            <input
              id="secret"
              className="input"
              type={hidden ? 'password' : 'text'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={LIMITS.secretName}
              placeholder="e.g. Virat Kohli"
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              required
              minLength={2}
            />
            <button
              type="button"
              className="btn btn-ghost shrink-0 !px-3"
              onClick={() => setHidden((h) => !h)}
              aria-pressed={hidden}
              aria-label={hidden ? 'Show the name' : 'Hide the name while typing'}
            >
              {hidden ? 'Show' : 'Hide'}
            </button>
          </div>
        </div>

        <fieldset>
          <legend className="label">Category</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Category">
            {INTERESTS.map((i) => (
              <InterestTile
                key={i}
                interest={i}
                role="radio"
                selected={category === i}
                highlight={false}
                badge={top.includes(i) ? '★ group fave' : undefined}
                onClick={() => setCategory(i)}
              />
            ))}
          </div>
          {top.length > 0 && <p className="mt-2 text-xs text-slate-300">★ = shared by most Guessers ({top.join(', ')})</p>}
        </fieldset>

        {warn && (
          <div role="alert" className="rounded-lg border border-amber-300/50 bg-amber-950/70 p-3 text-sm text-amber-100">
            <strong>Heads up:</strong> “{category}” isn’t one of the group’s top shared interests
            {top.length > 0 ? ` (${top.join(', ')})` : ''}. Some Guessers may not know this person. You can still continue.
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-lg border-2 border-red-400 bg-red-950 p-3 text-sm font-semibold text-red-200">
            {error}
          </p>
        )}

        <button type="submit" className="btn btn-pink w-full !min-h-14 text-lg" disabled={busy || !category || name.trim().length < 2}>
          Lock it in
        </button>
        <p className="text-center text-xs text-slate-400">
          {guesserCount} Guesser{guesserCount === 1 ? '' : 's'} will try to find out who it is.
        </p>
      </form>
    </Panel>
  );
}

/** Guessers/spectators while the Setter is typing. */
export function WaitingForSetter() {
  const { view } = useGame();
  if (!view?.round) return null;
  const setter = view.players.find((p) => p.id === view.round!.setterId);
  const isGuesser = view.you.role === 'guesser';
  return (
    <>
      <Panel>
        <div className="py-4 text-center">
          <p className="mt-3 text-xl font-black">{setter?.name ?? 'The Setter'} is picking a secret person…</p>
          <p className="mt-1 text-sm text-slate-300">Round {view.round.number}. Get your team chat ready!</p>
        </div>
      </Panel>
      {isGuesser && <TeamChat messages={view.round.chat} canSend />}
    </>
  );
}

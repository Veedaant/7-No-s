import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LIMITS, ROOM_CODE_LENGTH, type RoomLookup } from '@7nos/shared';
import { InterestPicker, Logo, Spinner } from '../components/common';
import { loadProfile, saveProfile } from '../lib/session';
import { API_BASE } from '../lib/socket';
import { useGame } from '../state/GameProvider';

/** Name + interests, then create or join a room. */
export default function Profile({ mode }: { mode: 'create' | 'join' }) {
  const params = useParams();
  const code = (params.code ?? '').toUpperCase();
  const navigate = useNavigate();
  const { createRoom, joinRoom, view, leave, connected } = useGame();
  const initial = loadProfile();
  const [name, setName] = useState(initial.name);
  const [interests, setInterests] = useState(initial.interests);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<RoomLookup | null | undefined>(mode === 'join' ? undefined : null);

  useEffect(() => {
    if (mode !== 'join') return;
    if (code.length !== ROOM_CODE_LENGTH) {
      setLookup({ exists: false, joinable: false, started: false, players: 0, maxPlayers: 20 });
      return;
    }
    let cancelled = false;
    fetch(`${API_BASE}/api/rooms/${code}`)
      .then((r) => r.json() as Promise<RoomLookup>)
      .then((r) => !cancelled && setLookup(r))
      .catch(() => !cancelled && setLookup(null));
    return () => {
      cancelled = true;
    };
  }, [mode, code]);

  if (view) {
    return (
      <Shell title="You’re already in a game">
        <div className="card flex flex-col gap-3">
          <p>
            You’re in room <span className="font-mono font-bold tracking-widest">{view.code}</span>.
          </p>
          <button className="btn btn-primary" onClick={() => navigate(`/room/${view.code}`)}>
            Return to that game
          </button>
          <button className="btn btn-ghost" onClick={() => void leave()}>
            Leave it and continue
          </button>
        </div>
      </Shell>
    );
  }

  if (mode === 'join' && lookup === undefined) return <Spinner label="Looking for the room" />;
  if (mode === 'join' && lookup && (!lookup.exists || !lookup.joinable)) {
    return (
      <Shell title={lookup.exists ? 'Room is full' : 'Room not found'}>
        <div className="card flex flex-col gap-3 text-center">
          <p className="text-slate-200">
            {lookup.exists
              ? 'This room already has 20 players.'
              : `We couldn’t find a room with code ${code || '—'}. Check the code, or ask the host for a fresh link.`}
          </p>
          <Link to="/" className="btn btn-primary">
            Back to home
          </Link>
        </div>
      </Shell>
    );
  }

  const valid = name.trim().length >= 1 && interests.length >= 1;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const r = mode === 'create' ? await createRoom(name, interests) : await joinRoom(code, name, interests);
    setBusy(false);
    if (!r.ok) {
      setError(r.error.message);
      return;
    }
    saveProfile(name.trim(), interests);
    navigate(`/room/${r.code}`, { replace: true });
  };

  return (
    <Shell title={mode === 'create' ? 'Create a room' : `Join room ${code}`}>
      <form onSubmit={submit} className="flex flex-col gap-5">
        {mode === 'join' && lookup && (
          <p className="card text-sm text-slate-200">
            {lookup.players} player{lookup.players === 1 ? '' : 's'} in this room.
            {lookup.started && ' A game is in progress. You’ll watch this round and join the next one.'}
          </p>
        )}
        <section className="card">
          <label htmlFor="name" className="label">
            1. Your display name
          </label>
          <input
            id="name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIMITS.displayName}
            placeholder="e.g. Aarav"
            autoComplete="nickname"
            autoCapitalize="words"
            required
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus={!initial.name}
          />
          <p className="mt-1 text-xs text-slate-400">Up to {LIMITS.displayName} characters.</p>
        </section>

        <section className="card">
          <h2 className="label">2. Pick your interests (at least 1)</h2>
          <p className="mb-3 text-xs text-slate-400">
            We use these to find people everyone knows, so the Setter picks someone the whole group can guess.
          </p>
          <InterestPicker value={interests} onChange={setInterests} />
        </section>

        {error && (
          <p role="alert" className="rounded-lg border-2 border-red-400 bg-red-950 p-3 text-sm font-semibold text-red-200">
            {error}
          </p>
        )}
        {!connected && <p className="text-center text-sm text-amber-200">Connecting to the server…</p>}
        <button type="submit" className="btn btn-pink !min-h-14 text-lg" disabled={!valid || busy || !connected}>
          {busy ? 'One moment…' : mode === 'create' ? 'Create room' : 'Join room'}
        </button>
      </form>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between">
        <Link to="/" aria-label="Back to home">
          <Logo />
        </Link>
        <Link to="/" className="btn btn-ghost !min-h-10 !px-3 text-sm">
          ← Back
        </Link>
      </header>
      <h1 className="sky-text text-3xl font-bold uppercase">{title}</h1>
      {children}
    </div>
  );
}

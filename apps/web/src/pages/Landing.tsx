import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { MAX_NOS, ROOM_CODE_LENGTH } from '@7nos/shared';
import { Logo, MuteButton } from '../components/common';
import { PixelArt } from '../components/pixel';
import { useGame } from '../state/GameProvider';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function useInstallPrompt() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const h = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  return evt
    ? async () => {
        await evt.prompt();
        setEvt(null);
      }
    : null;
}

export default function Landing() {
  const navigate = useNavigate();
  const { view, savedSession, resumeSaved, pushToast, status } = useGame();
  const [code, setCode] = useState('');
  const install = useInstallPrompt();
  const [rejoining, setRejoining] = useState(false);

  const join = (e: FormEvent) => {
    e.preventDefault();
    if (code.length === ROOM_CODE_LENGTH) navigate(`/join/${code}`);
  };

  const rejoin = async () => {
    setRejoining(true);
    const ok = await resumeSaved();
    setRejoining(false);
    if (ok && savedSession) navigate(`/room/${savedSession.code}`);
    else pushToast('That game has ended or you were removed.', 'warn');
  };

  const activeCode = view?.code;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="flex justify-end">
        <MuteButton />
      </div>

      <header className="flex flex-col items-center gap-3 pt-2 text-center">
        <PixelArt name="pin" className="size-24 animate-bob drop-shadow-[0_6px_0_rgba(10,16,48,0.5)]" />
        <Logo size="xl" />
        <p className="sky-text max-w-xs text-lg font-bold">
          Guess the famous person before the Setter says <strong className="text-neon">No</strong> {MAX_NOS} times.
        </p>
      </header>

      {activeCode && (
        <div className="card flex flex-col gap-3 ">
          <p className="font-semibold">You’re in room <span className="font-mono tracking-widest">{activeCode}</span></p>
          <button type="button" className="btn btn-primary" onClick={() => navigate(`/room/${activeCode}`)}>
            Return to your game
          </button>
        </div>
      )}

      {!activeCode && savedSession && status === 'ready' && (
        <div className="card flex flex-col gap-3 ">
          <p className="font-semibold">
            Rejoin room <span className="font-mono tracking-widest">{savedSession.code}</span> as {savedSession.name}?
          </p>
          <button type="button" className="btn btn-primary" onClick={rejoin} disabled={rejoining}>
            {rejoining ? 'Rejoining…' : 'Rejoin game'}
          </button>
        </div>
      )}

      <section className="card flex flex-col gap-4">
        <button type="button" className="btn btn-pink !min-h-14 text-lg" onClick={() => navigate('/create')}>
          Create a room
        </button>
        <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-400" aria-hidden="true">
          <span className="h-px flex-1 bg-white/20" />
          or join
          <span className="h-px flex-1 bg-white/20" />
        </div>
        <form onSubmit={join} className="flex flex-col gap-3">
          <label htmlFor="code" className="label">
            Room code
          </label>
          <input
            id="code"
            className="input text-center font-mono text-2xl uppercase tracking-[0.4em]"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH))}
            placeholder="ABCDE"
            maxLength={ROOM_CODE_LENGTH}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
          />
          <button type="submit" className="btn btn-primary !min-h-14" disabled={code.length !== ROOM_CODE_LENGTH}>
            Join room
          </button>
        </form>
      </section>

      <details className="card">
        <summary className="cursor-pointer select-none font-bold">How to play</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-200">
          <li>One player (the <strong>Setter</strong>) secretly picks a famous person.</li>
          <li>Everyone else (the <strong>Guessers</strong>) chats privately, then asks one yes/no question per turn, or makes a direct guess.</li>
          <li>The Setter can only answer <strong>YES</strong> or <strong>NO</strong>.</li>
          <li>Every NO (including a wrong guess) fills a slot. At <strong>{MAX_NOS} No’s</strong> the Setter wins.</li>
          <li>Guess the person correctly first and the Guessers win. The Setter role rotates every round.</li>
        </ol>
      </details>

      {install && (
        <button type="button" className="btn btn-ghost" onClick={install}>
          Install the app
        </button>
      )}
      <p className="card mt-auto !py-2 text-center font-pixel text-xs uppercase">2–20 players · best with friends in the same room or on a call</p>
    </div>
  );
}

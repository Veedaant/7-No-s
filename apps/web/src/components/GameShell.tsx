import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { copyText, inviteLink } from '../lib/share';
import { useGame } from '../state/GameProvider';
import { useState } from 'react';
import { ConfirmDialog, Logo, MuteButton, useCountdown } from './common';
import { HistoryList, NoCounter, PlayerRow, Timeline } from './game';
import { Panel } from './common';

function RoleBanner() {
  const { view } = useGame();
  if (!view) return null;
  const { phase, you } = view;
  let tone = 'from-navy-800 to-navy-700';
    let title = 'You are in the lobby';
  let sub = you.isHost ? 'You are the host. Start when everyone has joined.' : 'Waiting for the host to start.';

  if (phase === 'game_over') {
    title = 'Game over';
    sub = 'Final leaderboard';
  } else if (you.role === 'setter') {
    tone = 'from-red-600 to-orange-500';
    title = 'You are the Setter';
    sub = 'Only answer YES or NO. Reach 7 No’s and you win.';
  } else if (you.role === 'guesser') {
    tone = 'from-pix-blue to-sky-500';
    title = 'You are a Guesser';
    sub = 'Work together and find the person before the 7th No.';
  } else if (you.role === 'spectator') {
    tone = 'from-slate-600 to-slate-500';
    title = 'You are spectating';
    sub = 'You joined mid-round, so you will play from the next round.';
  }
  return (
    <div
      role="status"
      aria-label={title}
      className={`flex items-center gap-3 rounded-xl border-[3px] border-navy-900 bg-gradient-to-r ${tone} px-4 py-3 shadow-[0_4px_0_#0a1030]`}
    >
      <div>
        <p className="font-pixel text-lg font-extrabold uppercase leading-tight text-white [text-shadow:2px_2px_0_#0a1030]">{title}</p>
        <p className="text-sm text-white/90">{sub}</p>
      </div>
    </div>
  );
}

function PauseBanner() {
  const { view, clockOffset } = useGame();
  const left = useCountdown(view?.pause?.until ?? null, clockOffset);
  const pause = view?.pause;
  if (!pause) return null;
  return (
    <div role="alert" className="rounded-xl border-[3px] border-amber-300 bg-amber-950 px-4 py-3 text-amber-100">
      {pause.reason === 'setter_disconnected' ? (
        <>
          <p className="font-black">Game paused: the Setter disconnected</p>
          <p className="text-sm">
            If they don’t come back{left !== null ? ` within ${left}s` : ''}, this round is cancelled and the next Setter takes over.
          </p>
        </>
      ) : (
        <>
          <p className="font-black">Game paused: not enough players</p>
          <p className="text-sm">At least 2 players need to be online. The game resumes automatically.</p>
        </>
      )}
    </div>
  );
}

export function GameShell({ children }: { children: ReactNode }) {
  const { view, leave, pushToast } = useGame();
  const navigate = useNavigate();
  const [confirmLeave, setConfirmLeave] = useState(false);
  if (!view) return null;
  const showRound = !!view.round && view.phase !== 'lobby' && view.phase !== 'game_over';

  const onLeave = async () => {
    setConfirmLeave(false);
    navigate('/');
    await leave();
  };
  const onCopy = async () => {
    pushToast((await copyText(inviteLink(view.code))) ? 'Invite link copied!' : 'Could not copy the link.', 'info');
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-3 px-3 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
        <Logo />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCopy}
            className="btn btn-ghost !min-h-10 !px-2.5 !text-sm tracking-widest"
            aria-label={`Room code ${view.code.split('').join(' ')}. Tap to copy the invite link`}
          >
            {view.code}
          </button>
          <MuteButton />
          <button type="button" onClick={() => setConfirmLeave(true)} className="btn btn-ghost !min-h-10 !px-2.5 !text-sm" aria-label="Leave game">
            Leave
          </button>
        </div>
      </header>

      <ConfirmDialog
        open={confirmLeave}
        title="Leave this game?"
        body="You can rejoin with the room code while the game is still running."
        confirmLabel="Leave"
        onConfirm={onLeave}
        onCancel={() => setConfirmLeave(false)}
      />
      <main className="flex flex-1 flex-col gap-3">
        <RoleBanner />
        <PauseBanner />
        {showRound && view.round ? (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="lg:col-span-2">
              <NoCounter count={view.round.noCount} max={view.round.maxNo} />
            </div>
            <div className="min-w-0 space-y-3">{children}</div>
            <aside className="min-w-0 space-y-3" aria-label="Game info">
              <HistoryList history={view.round.history} />
              <Panel title={`Players (${view.players.length})`}>
                <ul className="space-y-2">
                  {view.players.map((p) => (
                    <PlayerRow key={p.id} p={p} view={view} />
                  ))}
                </ul>
              </Panel>
              <Timeline events={view.timeline} />
            </aside>
          </div>
        ) : (
          <div className="space-y-3">{children}</div>
        )}
      </main>
    </div>
  );
}

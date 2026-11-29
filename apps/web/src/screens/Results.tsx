import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog, Panel } from '../components/common';
import { InterestIcon } from '../components/pixel';
import { Scoreboard } from '../components/game';
import { useGame } from '../state/GameProvider';

export function RoundResult() {
  const { view, nextRound, endGame } = useGame();
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  if (!view?.round?.result) return null;
  const { result } = view.round;
  const name = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? 'Someone';
  const setterName = name(view.round.setterId);
  const guessersWon = result.winner === 'guessers';
  const role = view.you.role;
  const iWon = role === 'setter' ? !guessersWon : role === 'guesser' ? guessersWon : null;

  return (
    <>
      <Panel art={result.category} className={`animate-pop text-center ${guessersWon ? '!border-emerald-300' : '!border-red-400'}`}>
        <h2 className="text-3xl font-black">{guessersWon ? 'The Guessers win!' : `${setterName} (Setter) wins!`}</h2>
        <p className="mt-1 text-sm text-slate-300">
          {guessersWon
            ? `${name(result.winningAskerId)} named the person correctly.`
            : 'Seven No’s were reached. The mystery survived.'}
        </p>
        <div className="mx-auto mt-5 max-w-sm rounded-xl bg-navy-950/70 border-2 border-blue-500/60 p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-200">The secret person was</p>
          <p className="mt-1 break-words text-4xl font-black" aria-live="polite">
            {result.secretName}
          </p>
          <p className="mt-2 text-sm text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <InterestIcon interest={result.category} /> {result.category} · set by {setterName}
            </span>
          </p>
        </div>
      </Panel>

      <ConfirmDialog
        open={confirmEnd}
        title="End the game?"
        body="This shows the final leaderboard to everyone."
        confirmLabel="End game"
        onConfirm={async () => {
          setConfirmEnd(false);
          setBusy(true);
          await endGame();
          setBusy(false);
        }}
        onCancel={() => setConfirmEnd(false)}
      />
      <Scoreboard view={view} gained={result.points} />

      {view.you.isHost ? (
        <div className="sticky bottom-3 z-10 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            className="btn btn-pink !min-h-14 text-lg"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await nextRound();
              setBusy(false);
            }}
          >
            Next round
          </button>
          <button
            type="button"
            className="btn btn-ghost !min-h-14"
            disabled={busy}
            onClick={() => setConfirmEnd(true)}
          >
            End game
          </button>
        </div>
      ) : (
        <div className="card text-center font-semibold text-slate-200" role="status">
          Waiting for the host to start the next round or end the game…
        </div>
      )}
    </>
  );
}

export function FinalScoreboard() {
  const { view, resetGame, leave } = useGame();
  const navigate = useNavigate();
  if (!view) return null;
  const sorted = [...view.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const best = sorted[0]?.score ?? 0;
  const winners = sorted.filter((p) => p.score === best && best > 0);
  
  return (
    <>
      <Panel className="animate-pop text-center">
        <h2 className="mt-2 text-3xl font-black">{winners.length ? `${winners.map((w) => w.name).join(' & ')} ${winners.length > 1 ? 'tie' : 'wins'}!` : 'Thanks for playing!'}</h2>
        <p className="mt-1 text-sm text-slate-300">Final leaderboard after {view.roundNumber} round{view.roundNumber === 1 ? '' : 's'}</p>
      </Panel>

      <Panel title="Leaderboard">
        <ol className="space-y-2">
          {sorted.map((p, i) => (
            <li
              key={p.id}
              className={`flex items-center gap-3 rounded-lg px-4 py-3 ${i === 0 && best > 0 ? 'bg-amber-300/20 ring-1 ring-amber-300/50' : 'bg-navy-950/70'}`}
              style={{ animation: `rise 0.4s ease-out ${i * 70}ms both` }}
            >
              <span className="w-8 text-center text-2xl font-black">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-lg font-bold">
                {p.name}
                {p.id === view.you.id && <span className="text-slate-400"> (you)</span>}
              </span>
              <span className="text-2xl font-black tabular-nums">{p.score}</span>
            </li>
          ))}
        </ol>
      </Panel>

      <div className="grid gap-2 sm:grid-cols-2">
        {view.you.isHost ? (
          <button type="button" className="btn btn-pink !min-h-14 text-lg" onClick={() => void resetGame()}>
            Play again (back to lobby)
          </button>
        ) : (
          <div className="card text-center text-sm font-semibold text-slate-200" role="status">
            Waiting for the host to play again…
          </div>
        )}
        <button
          type="button"
          className="btn btn-ghost !min-h-14"
          onClick={async () => {
            navigate('/');
            await leave();
          }}
        >
          Leave room
        </button>
      </div>
    </>
  );
}

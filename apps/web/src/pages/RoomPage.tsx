import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Spinner } from '../components/common';
import { GameShell } from '../components/GameShell';
import { loadTabSession } from '../lib/session';
import { GuesserPlay, SetterPlay, SpectatorPlay } from '../screens/Play';
import { FinalScoreboard, RoundResult } from '../screens/Results';
import { SetterEntry, WaitingForSetter } from '../screens/SetterEntry';
import { Lobby } from '../screens/Lobby';
import { useGame } from '../state/GameProvider';

export default function RoomPage() {
  const code = (useParams().code ?? '').toUpperCase();
  const { view, status, savedSession, resumeSaved, pushToast } = useGame();
  const navigate = useNavigate();
  const [waited, setWaited] = useState(false);
  const tabSession = loadTabSession();
  const expecting = status === 'resuming' || (tabSession?.code === code && !view);

  useEffect(() => {
    if (!expecting) return;
    const t = window.setTimeout(() => setWaited(true), 6000);
    return () => window.clearTimeout(t);
  }, [expecting]);

  if (!view || view.code !== code) {
    if (expecting && !waited) return <Spinner label="Connecting to your game" />;
    if (savedSession?.code === code) {
      return (
        <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
          <div className="card flex flex-col gap-3 text-center">
            <p className="text-lg font-bold">Rejoin {code} as {savedSession.name}?</p>
            <button
              className="btn btn-primary"
              onClick={async () => {
                if (!(await resumeSaved())) {
                  pushToast('That game is no longer available.', 'warn');
                  navigate('/', { replace: true });
                }
              }}
            >
              Rejoin game
            </button>
            <Link to="/" className="btn btn-ghost">
              Back to home
            </Link>
          </div>
        </div>
      );
    }
    return <Navigate to={`/join/${code}`} replace />;
  }

  const role = view.you.role;
  let screen;
  switch (view.phase) {
    case 'lobby':
      screen = <Lobby />;
      break;
    case 'setter_entry':
      screen = role === 'setter' ? <SetterEntry /> : <WaitingForSetter />;
      break;
    case 'discussion':
    case 'ask':
    case 'review':
    case 'answer':
      screen = role === 'setter' ? <SetterPlay /> : role === 'guesser' ? <GuesserPlay /> : <SpectatorPlay />;
      break;
    case 'round_result':
      screen = <RoundResult />;
      break;
    case 'game_over':
      screen = <FinalScoreboard />;
      break;
  }
  return <GameShell>{screen}</GameShell>;
}

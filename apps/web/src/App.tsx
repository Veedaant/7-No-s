import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ConnectionBar, Spinner, Toasts } from './components/common';
import { PixelArt } from './components/pixel';
import Landing from './pages/Landing';
import { GameProvider } from './state/GameProvider';

const Profile = lazy(() => import('./pages/Profile'));
const RoomPage = lazy(() => import('./pages/RoomPage'));

const CLOUDS = [
  { top: '6%', w: 'w-48', dur: '90s', delay: '-30s', o: 'opacity-95' },
  { top: '28%', w: 'w-32', dur: '120s', delay: '-80s', o: 'opacity-80' },
  { top: '55%', w: 'w-56', dur: '150s', delay: '-10s', o: 'opacity-70' },
  { top: '80%', w: 'w-40', dur: '110s', delay: '-60s', o: 'opacity-60' },
];

/** Slow-drifting pixel clouds behind everything. */
function Sky() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {CLOUDS.map((c, i) => (
        <div key={i} className="absolute left-0 animate-drift" style={{ top: c.top, animationDuration: c.dur, animationDelay: c.delay }}>
          <PixelArt name="cloud" className={`${c.w} ${c.o}`} />
        </div>
      ))}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <GameProvider>
        <Sky />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-2 focus:font-bold focus:text-black"
        >
          Skip to content
        </a>
        <ConnectionBar />
        <Toasts />
        <div id="main" className="relative z-10">
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/create" element={<Profile mode="create" />} />
              <Route path="/join/:code" element={<Profile mode="join" />} />
              <Route path="/join" element={<Navigate to="/" replace />} />
              <Route path="/room/:code" element={<RoomPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </div>
      </GameProvider>
    </BrowserRouter>
  );
}

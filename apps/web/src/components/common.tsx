import { useEffect, useRef, useState, type ReactNode } from 'react';
import { INTERESTS, type Interest } from '@7nos/shared';
import { play, setMuted, useMuted } from '../lib/feedback';
import { ArtBackdrop, InterestIcon, InterestTile, PixelArt } from './pixel';
import { useGame } from '../state/GameProvider';

export function Logo({ size = 'md' }: { size?: 'md' | 'xl' }) {
  const big = size === 'xl';
  return (
    <div className="flex items-center gap-2" aria-label="7 No's" role="img">
      <span
        className={`grid place-items-center rounded-lg border-[3px] border-navy-900 bg-pix-blue font-display font-bold text-neon shadow-[0_3px_0_#0a1030] ${big ? 'size-16 text-5xl' : 'size-9 text-2xl'}`}
        aria-hidden="true"
      >
        7
      </span>
      <span
        aria-hidden="true"
        className={`-skew-x-6 font-display font-bold uppercase leading-none text-white [text-shadow:3px_3px_0_#1d4ed8,5px_5px_0_#0a1030] ${big ? 'text-5xl' : 'text-xl'}`}
      >
        No<span className="text-neon">'</span>s
      </span>
    </div>
  );
}

export function InterestChip({ interest, highlight = false }: { interest: Interest; highlight?: boolean }) {
  return (
    <span className={`chip ${highlight ? '!border-neon !bg-neon/15 !text-lime-100' : ''}`}>
      <InterestIcon interest={interest} />
      {interest}
    </span>
  );
}

export function MuteButton() {
  const muted = useMuted();
  return (
    <button
      type="button"
      className="btn btn-ghost !min-h-10 !px-2.5"
      aria-pressed={muted}
      aria-label={muted ? 'Unmute sound and vibration' : 'Mute sound and vibration'}
      onClick={() => setMuted(!muted)}
    >
      <span className="text-xs font-extrabold uppercase">{muted ? 'Sound off' : 'Sound on'}</span>
    </button>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="grid min-h-[40dvh] place-items-center">
      <div className="sky-text flex flex-col items-center gap-3 font-pixel">
        <div className="size-10 animate-spin rounded-sm border-4 border-blue-500 border-t-neon" />
        <span>{label}…</span>
      </div>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useGame();
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 mx-auto flex max-w-md flex-col gap-2 px-3"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => dismissToast(t.id)}
          className={`pointer-events-auto animate-rise rounded-lg border-[3px] px-4 py-3 text-left text-sm font-semibold shadow-[0_4px_0_#0a1030] ${
            t.kind === 'warn' ? 'border-amber-300 bg-amber-950 text-amber-100' : 'border-neon bg-navy-900 text-white'
          }`}
        >
          {t.message}
        </button>
      ))}
    </div>
  );
}

export function ConnectionBar() {
  const { connected } = useGame();
  if (connected) return null;
  return (
    <div role="alert" className="bg-amber-500 px-4 py-2 text-center text-sm font-bold text-amber-950">
      Reconnecting… your game will pick up where you left off.
    </div>
  );
}

/** Remaining seconds until `endsAt` (server clock), or null. Re-renders ~4x/second. */
export function useCountdown(endsAt: number | null | undefined, clockOffset: number): number | null {
  const [, force] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const id = window.setInterval(() => force((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [endsAt]);
  if (!endsAt) return null;
  return Math.max(0, Math.ceil((endsAt - (Date.now() + clockOffset)) / 1000));
}

export function Timer({ endsAt, total, label }: { endsAt: number | null; total: number; label: string }) {
  const { clockOffset } = useGame();
  const left = useCountdown(endsAt, clockOffset);
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (left !== null && left <= 5 && left > 0 && left !== last.current) play('tick');
    last.current = left;
  }, [left]);
  if (left === null) {
    return (
      <div className="flex items-center justify-between rounded-lg bg-navy-800 px-4 py-2 text-sm text-slate-200">
        <span>{label}</span>
        <span className="font-bold">paused</span>
      </div>
    );
  }
  const pct = Math.max(0, Math.min(100, (left / total) * 100));
  const urgent = left <= 10;
  return (
    <div className="rounded-lg border-2 border-blue-500/60 bg-navy-800 px-4 py-2" role="timer" aria-label={`${label}: ${left} seconds left`}>
      <div className="mb-1 flex items-center justify-between text-sm">
        <span className="text-slate-300">{label}</span>
        <span className={`font-display text-xl font-bold tabular-nums ${urgent ? 'text-red-400' : 'text-neon'}`}>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-sm bg-navy-950" aria-hidden="true">
        <div
          className={`h-full transition-[width] duration-300 ease-linear ${urgent ? 'bg-red-500' : 'bg-neon'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function InterestPicker({
  value,
  onChange,
  highlight = [],
}: {
  value: Interest[];
  onChange: (v: Interest[]) => void;
  highlight?: Interest[];
}) {
  const toggle = (i: Interest) => onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i]);
  return (
    <div role="group" aria-label="Interests" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {INTERESTS.map((i) => (
        <InterestTile
          key={i}
          interest={i}
          role="checkbox"
          selected={value.includes(i)}
          highlight={highlight.includes(i)}
          onClick={() => toggle(i)}
        />
      ))}
    </div>
  );
}

export function Panel({
  title,
  children,
  className = '',
  art,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  art?: Interest | null;
}) {
  return (
    <section className={`card relative overflow-hidden ${className}`}>
      {art && <ArtBackdrop interest={art} />}
      <div className="relative">
        {title && <h2 className="mb-3 font-pixel text-sm font-bold uppercase tracking-wider text-neon">{title}</h2>}
        {children}
      </div>
    </section>
  );
}

export { PixelArt };

/** In-app confirmation (window.confirm is blocked in many embedded browsers/PWAs). */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy-950/80 p-4" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="card w-full max-w-sm animate-rise"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold uppercase">{title}</h2>
        {body && <p className="mt-1 text-sm text-slate-300">{body}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-ghost" onClick={onCancel} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn btn-no" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

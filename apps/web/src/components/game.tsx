import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  LIMITS,
  type ChatMessage,
  type HistoryEntry,
  type PublicPlayer,
  type RoomView,
  type TimelineEvent,
  type TimelineKind,
} from '@7nos/shared';
import { useGame } from '../state/GameProvider';
import { Panel } from './common';

/** 7 slots that fill up (with a pop + shake) every time a No lands. */
export function NoCounter({ count, max }: { count: number; max: number }) {
  const [shake, setShake] = useState(false);
  const prev = useRef(count);
  const from = prev.current;
  useEffect(() => {
    if (count > prev.current) {
      setShake(true);
      const t = window.setTimeout(() => setShake(false), 550);
      prev.current = count;
      return () => window.clearTimeout(t);
    }
    prev.current = count;
  }, [count]);

  const left = max - count;
  return (
    <div
      className={`card flex items-center gap-3 !p-3 ${shake ? 'animate-shake' : ''}`}
      role="group"
      aria-label={`No counter: ${count} of ${max} used`}
    >
      <div className="flex flex-1 justify-between gap-1.5" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => {
          const filled = i < count;
          const isNew = filled && i >= from;
          return (
            <div
              key={i}
              className={`grid aspect-square min-w-0 max-w-14 flex-1 place-items-center rounded-sm border-2 text-lg font-black transition-colors duration-300 sm:text-xl ${
                filled ? 'border-navy-950 bg-pix-red text-white shadow-[0_3px_0_#070b24]' : 'border-blue-500/40 bg-navy-950 text-blue-300/30'
              }`}
            >
              {filled ? <span className={isNew ? 'animate-pop' : ''}>✕</span> : i + 1}
            </div>
          );
        })}
      </div>
      <div className="w-16 shrink-0 text-right leading-tight">
        <div className="text-2xl font-black tabular-nums">
          {count}
          <span className="text-slate-400">/{max}</span>
        </div>
        <div className="text-xs text-slate-300" aria-live="polite">
          {left === 1 ? '1 No left' : `${left} left`}
        </div>
      </div>
    </div>
  );
}

export function HistoryList({ history, empty = 'No questions yet. The first one decides the mood.' }: { history: HistoryEntry[]; empty?: string }) {
  const ordered = [...history].reverse();
  return (
    <Panel title={`Questions (${history.length})`}>
      {ordered.length === 0 ? (
        <p className="text-sm text-slate-300">{empty}</p>
      ) : (
        <ol className="max-h-72 space-y-2 overflow-y-auto pr-1" aria-live="polite" aria-label="Question history, newest first">
          {ordered.map((h) => (
            <li key={h.turn} className="flex items-start gap-3 rounded-lg bg-navy-950/70 p-3">
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-xl text-sm font-black ${
                  h.answer === 'yes' ? 'bg-emerald-400 text-emerald-950' : 'bg-pix-red text-white'
                }`}
                aria-label={h.answer === 'yes' ? 'Answer: yes' : 'Answer: no'}
              >
                {h.answer === 'yes' ? 'YES' : 'NO'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold leading-snug">{h.text}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-300">
                  <span>
                    #{h.turn} · {h.askerName}
                  </span>
                  {h.isGuess && <span className="rounded-sm bg-amber-300/20 px-2 py-0.5 font-bold text-amber-200">Guess</span>}
                  {h.overridden && <span className="text-amber-200">server-checked</span>}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

export function PlayerRow({ p, view, extra }: { p: PublicPlayer; view: RoomView; extra?: React.ReactNode }) {
  const isSetter = view.round?.setterId === p.id && view.phase !== 'lobby' && view.phase !== 'game_over';
  return (
    <li className="flex items-center gap-3 rounded-lg bg-navy-950/70 px-3 py-2">
      <span
        className={`size-2.5 shrink-0 rounded-sm ${p.connected ? 'bg-emerald-400' : 'bg-slate-500'}`}
        role="img"
        aria-label={p.connected ? 'online' : 'offline'}
      />
      <span className="min-w-0 flex-1 truncate font-semibold">
        {p.name}
        {p.id === view.you.id && <span className="text-slate-400"> (you)</span>}
      </span>
      {p.isHost && <span className="chip !min-h-6 !px-2 !py-0 text-xs">Host</span>}
      {isSetter && <span className="chip !min-h-6 !px-2 !py-0 text-xs">Setter</span>}
      {p.spectator && <span className="chip !min-h-6 !px-2 !py-0 text-xs">Next round</span>}
      {extra}
    </li>
  );
}

export function Scoreboard({ view, gained }: { view: RoomView; gained?: Record<string, number> }) {
  const sorted = [...view.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return (
    <Panel title="Scoreboard">
      <ol className="space-y-2">
        {sorted.map((p, i) => (
          <li key={p.id} className="flex items-center gap-3 rounded-lg bg-navy-950/70 px-3 py-2">
            <span className="w-6 text-center font-black text-slate-300">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate font-semibold">
              {p.name}
              {p.id === view.you.id && <span className="text-slate-400"> (you)</span>}
            </span>
            {gained?.[p.id] ? <span className="animate-pop rounded-sm bg-emerald-400/20 px-2 py-0.5 text-sm font-bold text-emerald-300">+{gained[p.id]}</span> : null}
            <span className="w-8 text-right text-xl font-black tabular-nums">{p.score}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function TeamChat({
  messages,
  canSend,
  title = 'Team chat (Guessers only)',
  emptyText = "Work out your next question together. The Setter can't see this.",
}: {
  messages: ChatMessage[];
  canSend: boolean;
  title?: string;
  emptyText?: string;
}) {
  const { sendChat, view } = useGame();
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    const r = await sendChat(t);
    if (!r.ok && r.error.code !== 'rate_limited') setText(t);
  };

  return (
    <Panel title={title}>
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label={`${title} messages`}
        className="mb-3 h-44 space-y-1.5 overflow-y-auto rounded-lg bg-navy-950/70 p-3 text-sm"
      >
        {messages.length === 0 && <p className="text-slate-400">{emptyText}</p>}
        {messages.map((m) => (
          <p key={m.id} className="break-words">
            <span className={`font-bold ${m.playerId === view?.you.id ? 'text-sky-300' : 'text-lime-300'}`}>{m.name}: </span>
            {m.text}
          </p>
        ))}
      </div>
      {canSend && (
        <form onSubmit={submit} className="flex gap-2">
          <input
            className="input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={LIMITS.chat}
            placeholder="Type a message…"
            aria-label="Chat message"
            autoComplete="off"
            enterKeyHint="send"
          />
          <button type="submit" className="btn btn-primary shrink-0" aria-label="Send message" disabled={!text.trim()}>
            Send
          </button>
        </form>
      )}
    </Panel>
  );
}

const TL_STYLE: Record<TimelineKind, { icon: string; cls: string; label: string }> = {
  join: { icon: '+', cls: 'bg-emerald-400 text-navy-900', label: 'Joined' },
  leave: { icon: '−', cls: 'bg-pix-red text-white', label: 'Left' },
  disconnect: { icon: '!', cls: 'bg-amber-400 text-navy-900', label: 'Disconnected' },
  reconnect: { icon: '↻', cls: 'bg-sky-400 text-navy-900', label: 'Reconnected' },
  host: { icon: '♛', cls: 'bg-neon text-navy-900', label: 'Host' },
  game: { icon: '★', cls: 'bg-pix-blue text-white', label: 'Game' },
};

/** Who joined, left or reconnected, plus game milestones. Newest first. */
export function Timeline({ events }: { events: TimelineEvent[] }) {
  const ordered = [...events].reverse();
  return (
    <Panel title="Activity timeline">
      {ordered.length === 0 ? (
        <p className="text-sm text-slate-300">Nothing yet.</p>
      ) : (
        <ol className="relative max-h-64 space-y-2 overflow-y-auto pr-1" role="log" aria-live="polite" aria-label="Room activity, newest first">
          {ordered.map((e) => {
            const st = TL_STYLE[e.kind];
            return (
              <li key={e.id} className="relative flex items-start gap-3">
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded border-2 border-navy-950 font-pixel text-sm font-bold shadow-[0_2px_0_#070b24] ${st.cls}`}
                  role="img"
                  aria-label={st.label}
                >
                  {st.icon}
                </span>
                <div className="min-w-0 flex-1 border-b-2 border-dashed border-blue-500/30 pb-2">
                  <p className="break-words text-sm font-semibold leading-snug">{e.message}</p>
                  <p className="text-xs text-slate-400">
                    {new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

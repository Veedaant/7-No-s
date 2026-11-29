import { useState } from 'react';
import { SETTINGS_RANGE } from '@7nos/shared';
import { InterestChip, InterestPicker, Panel } from '../components/common';
import { PlayerRow, TeamChat, Timeline } from '../components/game';
import { canNativeShare, copyText, inviteLink, shareInvite } from '../lib/share';
import { useGame } from '../state/GameProvider';

function Stepper({
  label,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-navy-950/70 px-3 py-2">
      <span className="text-sm font-semibold text-slate-200">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-ghost !min-h-11 !min-w-11 !px-0 text-xl"
          disabled={disabled || value <= min}
          aria-label={`Decrease ${label}`}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          −
        </button>
        <output className="w-14 text-center text-lg font-black tabular-nums" aria-label={`${label}: ${value} seconds`}>
          {value}s
        </output>
        <button
          type="button"
          className="btn btn-ghost !min-h-11 !min-w-11 !px-0 text-xl"
          disabled={disabled || value >= max}
          aria-label={`Increase ${label}`}
          onClick={() => onChange(Math.min(max, value + step))}
        >
          +
        </button>
      </div>
    </div>
  );
}

export function Lobby() {
  const { view, startGame, updateSettings, updateInterests, pushToast } = useGame();
  const [starting, setStarting] = useState(false);
  if (!view) return null;
  const me = view.players.find((p) => p.id === view.you.id);
  const online = view.players.filter((p) => p.connected).length;
  const canStart = view.you.isHost && online >= view.minPlayers;

  const onShare = async () => {
    const r = await shareInvite(view.code);
    if (r === 'copied') pushToast('Invite link copied!');
    if (r === 'failed') pushToast(`Couldn't copy. Share this link: ${inviteLink(view.code)}`, 'warn');
  };

  const onInterests = (next: typeof view.players[number]['interests']) => {
    if (next.length === 0) {
      pushToast('Keep at least one interest selected.', 'warn');
      return;
    }
    void updateInterests(next);
  };

  return (
    <>
      <Panel title="Invite friends">
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-slate-300">Room code</p>
          <p className="font-mono text-5xl font-black tracking-[0.3em] text-white" aria-label={`Room code ${view.code.split('').join(' ')}`}>
            {view.code}
          </p>
          <p className="break-all text-xs text-slate-400">{inviteLink(view.code)}</p>
          <div className="flex w-full flex-wrap justify-center gap-2">
            <button type="button" className="btn btn-primary flex-1" onClick={onShare} aria-label="Copy or share the invite link">
              {canNativeShare() ? 'Share link' : 'Copy link'}
            </button>
            {canNativeShare() && (
              <button
                type="button"
                className="btn btn-ghost"
                aria-label="Copy invite link"
                onClick={async () => {
                  pushToast((await copyText(inviteLink(view.code))) ? 'Invite link copied!' : 'Could not copy the link.');
                }}
              >
                Copy
              </button>
            )}
          </div>
        </div>
      </Panel>

      <Panel title={`Players (${view.players.length}/${view.maxPlayers})`}>
        <ul className="space-y-2">
          {view.players.map((p) => (
            <li key={p.id} className="space-y-2 rounded-lg bg-navy-950/70 p-2">
              <ul>
                <PlayerRow p={p} view={view} />
              </ul>
              <div className="flex flex-wrap gap-1.5 px-1 pb-1">
                {p.interests.map((i) => (
                  <InterestChip key={i} interest={i} highlight={view.topInterests.some((t) => t.interest === i)} />
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <TeamChat
        title="Lobby chat"
        messages={view.lobbyChat}
        canSend
        emptyText="Say hi while you wait for everyone to join."
      />

      <Timeline events={view.timeline} />

      <Panel title="Most shared interests">
        {view.topInterests.length > 0 ? (
          <>
            <div className="flex flex-wrap gap-2">
              {view.topInterests.map((t) => (
                <span key={t.interest} className="chip border-amber-300/60 bg-amber-300/15 text-amber-100">
                  {t.interest} · {t.count} players
                </span>
              ))}
            </div>
            <p className="mt-2 text-sm text-slate-300">Setters: pick someone from these categories so everybody knows them.</p>
          </>
        ) : (
          <p className="text-sm text-slate-300">Nothing in common yet. Add more interests below to find common ground.</p>
        )}
      </Panel>

      <Panel title="Game settings">
        <div className="space-y-2">
          <Stepper
            label="Discussion timer"
            value={view.settings.discussionSeconds}
            {...SETTINGS_RANGE.discussionSeconds}
            step={10}
            disabled={!view.you.isHost}
            onChange={(v) => void updateSettings({ discussionSeconds: v })}
          />
          <Stepper
            label="Asking timer"
            value={view.settings.askSeconds}
            {...SETTINGS_RANGE.askSeconds}
            step={5}
            disabled={!view.you.isHost}
            onChange={(v) => void updateSettings({ askSeconds: v })}
          />
          {!view.you.isHost && <p className="text-xs text-slate-400">Only the host can change settings.</p>}
        </div>
      </Panel>

      <details className="card group">
        <summary className="cursor-pointer select-none text-sm font-bold uppercase tracking-wider text-slate-300">
          Edit my interests ({me?.interests.length ?? 0})
        </summary>
        <div className="mt-3">
          <InterestPicker value={me?.interests ?? []} onChange={onInterests} highlight={view.topInterests.map((t) => t.interest)} />
        </div>
      </details>

      <div className="sticky bottom-3 z-10">
        {view.you.isHost ? (
          <button
            type="button"
            className="btn btn-pink w-full !min-h-14 text-lg"
            disabled={!canStart || starting}
            aria-label="Start the game"
            onClick={async () => {
              setStarting(true);
              await startGame();
              setStarting(false);
            }}
          >
            {canStart ? 'Start game' : `Waiting for players (${online}/${view.minPlayers} needed)`}
          </button>
        ) : (
          <div className="card text-center font-semibold text-slate-200" role="status">
            Waiting for the host to start the game…
          </div>
        )}
      </div>
    </>
  );
}

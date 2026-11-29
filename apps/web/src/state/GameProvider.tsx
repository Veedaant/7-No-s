import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  C2S,
  S2C,
  type Ack,
  type Answer,
  type Interest,
  type JoinedInfo,
  type QuestionDraft,
  type RoomSettings,
  type RoomView,
} from '@7nos/shared';
import { play, unlockAudio } from '../lib/feedback';
import { clearSession, loadSavedSession, loadTabSession, saveSession, type StoredSession } from '../lib/session';
import { socket } from '../lib/socket';

export interface Toast {
  id: number;
  kind: 'info' | 'warn';
  message: string;
}

type Status = 'resuming' | 'ready';

interface GameApi {
  connected: boolean;
  status: Status;
  view: RoomView | null;
  /** Live typed question from the asker (null when none). */
  liveDraft: QuestionDraft | null;
  toasts: Toast[];
  /** Add to Date.now() to get the server's clock. */
  clockOffset: number;
  savedSession: StoredSession | null;
  createRoom(name: string, interests: Interest[]): Promise<Ack<JoinedInfo>>;
  joinRoom(code: string, name: string, interests: Interest[]): Promise<Ack<JoinedInfo>>;
  resumeSaved(): Promise<boolean>;
  leave(): Promise<void>;
  dismissToast(id: number): void;
  pushToast(message: string, kind?: Toast['kind']): void;
  startGame(): Promise<Ack>;
  updateSettings(patch: Partial<RoomSettings>): Promise<Ack>;
  updateInterests(interests: Interest[]): Promise<Ack>;
  submitSecret(name: string, category: Interest): Promise<Ack>;
  sendChat(text: string): Promise<Ack>;
  setReady(ready: boolean): Promise<Ack>;
  claimAsk(): Promise<Ack>;
  sendDraft(draft: QuestionDraft): void;
  submitQuestion(draft: QuestionDraft): Promise<Ack>;
  vote(approve: boolean): Promise<Ack>;
  answer(answer: Answer): Promise<Ack>;
  nextRound(): Promise<Ack>;
  endGame(): Promise<Ack>;
  resetGame(): Promise<Ack>;
}

const Ctx = createContext<GameApi | null>(null);

export function useGame(): GameApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useGame must be used inside <GameProvider>');
  return v;
}

type RawEmit = (...args: unknown[]) => void;
const rawEmit: RawEmit = (...args) => (socket as unknown as { emit: RawEmit }).emit(...args);

export function GameProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(socket.connected);
  const [view, setView] = useState<RoomView | null>(null);
  const [liveDraft, setLiveDraft] = useState<QuestionDraft | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [clockOffset, setClockOffset] = useState(0);
  const [savedSession, setSavedSession] = useState<StoredSession | null>(() => loadSavedSession());
  const initialTab = useRef(loadTabSession());
  const [status, setStatus] = useState<Status>(initialTab.current ? 'resuming' : 'ready');

  const session = useRef<StoredSession | null>(initialTab.current);
  const prev = useRef<RoomView | null>(null);
  const toastId = useRef(0);

  const pushToast = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, kind, message }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const call = useCallback(
    <T extends object = object>(event: string, payload?: unknown, silent = false): Promise<Ack<T>> =>
      new Promise((resolve) => {
        let done = false;
        const finish = (r: Ack<T>) => {
          if (done) return;
          done = true;
          if (!r.ok && !silent) pushToast(r.error.message, 'warn');
          resolve(r);
        };
        const cb = (r: Ack<T>) => finish(r);
        if (payload === undefined) rawEmit(event, cb);
        else rawEmit(event, payload, cb);
        window.setTimeout(
          () => finish({ ok: false, error: { code: 'bad_request', message: 'No response from the server. Check your connection.' } }),
          10_000,
        );
      }),
    [pushToast],
  );

  const resume = useCallback(
    (s: StoredSession): Promise<boolean> =>
      call<JoinedInfo>(C2S.SESSION_RESUME, { code: s.code, token: s.token }, true).then((r) => {
        if (r.ok) {
          session.current = s;
          return true;
        }
        if (r.error.code === 'invalid_session') {
          clearSession(s.token);
          session.current = null;
          setSavedSession(loadSavedSession());
        }
        return false;
      }),
    [call],
  );

  // Connection lifecycle + server events
  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      if (session.current) {
        void resume(session.current).finally(() => setStatus('ready'));
      } else {
        setStatus('ready');
      }
    };
    const onDisconnect = () => setConnected(false);
    const onState = (v: RoomView) => {
      setClockOffset(v.serverNow - Date.now());
      setView(v);
    };
    const onDraft = (d: QuestionDraft) => setLiveDraft(d);
    const onNotice = (n: { kind: 'info' | 'warn'; message: string }) => pushToast(n.message, n.kind);
    const onReplaced = () => {
      session.current = null;
      setView(null);
      pushToast('This game was opened in another tab or window.', 'warn');
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on(S2C.STATE, onState);
    socket.on(S2C.DRAFT, onDraft);
    socket.on(S2C.NOTICE, onNotice);
    socket.on(S2C.REPLACED, onReplaced);
    if (!socket.connected) socket.connect();
    else onConnect();
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off(S2C.STATE, onState);
      socket.off(S2C.DRAFT, onDraft);
      socket.off(S2C.NOTICE, onNotice);
      socket.off(S2C.REPLACED, onReplaced);
      window.removeEventListener('pointerdown', unlock);
    };
  }, [pushToast, resume]);

  // Reset the live draft whenever the asker or phase changes; play sounds for state changes.
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (!view) return;
    if (!p || p.code !== view.code) return;
    if (p.phase !== view.phase || p.round?.askerId !== view.round?.askerId) setLiveDraft(null);
    const me = view.you.id;
    const r = view.round;
    const pr = p.round;
    if (r && pr && r.number === pr.number) {
      if (r.history.length > pr.history.length) {
        play(r.history[r.history.length - 1].answer === 'no' ? 'no' : 'yes');
      }
      if (view.phase === 'ask' && r.askerId === me && pr.askerId !== me) play('turn');
      if (view.phase === 'review' && p.phase !== 'review' && view.you.role === 'guesser' && r.askerId !== me) play('turn');
      if (view.phase === 'answer' && p.phase !== 'answer' && view.you.role === 'setter') play('turn');
    }
    if (view.phase === 'round_result' && p.phase !== 'round_result' && r?.result) {
      const setterWon = r.result.winner === 'setter';
      const iWon = view.you.role === 'setter' ? setterWon : view.you.role === 'guesser' ? !setterWon : null;
      window.setTimeout(() => play(iWon === false ? 'lose' : 'win'), 450);
    }
  }, [view]);

  const remember = useCallback((r: JoinedInfo, name: string) => {
    const s: StoredSession = { code: r.code, token: r.token, playerId: r.playerId, name };
    saveSession(s);
    session.current = s;
    setSavedSession(s);
  }, []);

  const api = useMemo<GameApi>(
    () => ({
      connected,
      status,
      view,
      liveDraft,
      toasts,
      clockOffset,
      savedSession,
      async createRoom(name, interests) {
        const r = await call<JoinedInfo>(C2S.ROOM_CREATE, { name, interests }, true);
        if (r.ok) remember(r, name);
        return r;
      },
      async joinRoom(code, name, interests) {
        const r = await call<JoinedInfo>(C2S.ROOM_JOIN, { code, name, interests }, true);
        if (r.ok) remember(r, name);
        return r;
      },
      async resumeSaved() {
        const s = loadSavedSession();
        if (!s) return false;
        const ok = await resume(s);
        if (ok) saveSession(s); // adopt it as this tab's session
        return ok;
      },
      async leave() {
        const token = session.current?.token;
        await call(C2S.ROOM_LEAVE, undefined, true);
        clearSession(token);
        session.current = null;
        setView(null);
        setLiveDraft(null);
        setSavedSession(loadSavedSession());
      },
      dismissToast,
      pushToast,
      startGame: () => call(C2S.GAME_START),
      updateSettings: (patch) => call(C2S.SETTINGS_UPDATE, patch),
      updateInterests: (interests) => call(C2S.PROFILE_UPDATE, { interests }),
      submitSecret: (name, category) => call(C2S.SETTER_SUBMIT, { name, category }),
      sendChat: (text) => call(C2S.CHAT_SEND, { text }),
      setReady: (ready) => call(C2S.TURN_READY, { ready }),
      claimAsk: () => call(C2S.ASK_CLAIM),
      vote: (approve) => call(C2S.REVIEW_VOTE, { approve }),
      sendDraft: (draft) => {
        socket.emit(C2S.QUESTION_DRAFT, draft);
      },
      submitQuestion: (draft) => call(C2S.QUESTION_SUBMIT, draft),
      answer: (answer) => call(C2S.SETTER_ANSWER, { answer }),
      nextRound: () => call(C2S.ROUND_NEXT),
      endGame: () => call(C2S.GAME_END),
      resetGame: () => call(C2S.GAME_RESET),
    }),
    [connected, status, view, liveDraft, toasts, clockOffset, savedSession, call, remember, resume, dismissToast, pushToast],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

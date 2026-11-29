import type { Server, Socket } from 'socket.io';
import {
  C2S,
  S2C,
  type Ack,
  type ClientToServerEvents,
  type JoinedInfo,
  type ServerToClientEvents,
} from '@7nos/shared';
import { TokenBucket, WindowLimiter } from './game/rateLimit';
import type { Room } from './game/room';
import { fail, ok, type Res } from './game/validation';
import type { RoomManager } from './rooms';

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const obj = (x: unknown): Record<string, unknown> =>
  typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {};

function reply(ack: unknown, res: Res<object>) {
  if (typeof ack === 'function') (ack as (r: unknown) => void)(res);
}

function clientIp(socket: GameSocket): string {
  const fwd = socket.handshake.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || socket.handshake.address || 'unknown';
}

export function attachSocketHandlers(io: GameServer, manager: RoomManager) {
  // Push personalised state to every connected player of a room.
  manager.onCreate = (room) => {
    let queued = false;
    const flush = () => {
      queued = false;
      for (const id of room.connectedPlayerIds()) {
        const sid = room.socketIdOf(id);
        const view = room.viewFor(id);
        if (sid && view) io.to(sid).emit(S2C.STATE, view);
      }
    };
    room.listener = {
      change() {
        if (queued) return;
        queued = true;
        queueMicrotask(flush);
      },
      notice(n) {
        for (const id of room.connectedPlayerIds()) {
          const sid = room.socketIdOf(id);
          if (sid) io.to(sid).emit(S2C.NOTICE, n);
        }
      },
      draft(ids, draft) {
        for (const id of ids) {
          const sid = room.socketIdOf(id);
          if (sid) io.to(sid).emit(S2C.DRAFT, draft);
        }
      },
    };
  };

  const joinLimiter = new WindowLimiter(30, 60_000);

  io.on('connection', (socket) => {
    let room: Room | null = null;
    let playerId: string | null = null;
    const bucket = new TokenBucket(40, 20); // generic per-socket event flood guard

    const inRoom = () => !!room && !!playerId && room.hasPlayer(playerId);

    const attach = (r: Room, pid: string, token: string, ack: unknown) => {
      const previous = r.socketIdOf(pid);
      room = r;
      playerId = pid;
      r.setConnected(pid, true, socket.id);
      if (previous && previous !== socket.id) {
        const old = io.sockets.sockets.get(previous);
        old?.emit(S2C.REPLACED);
        old?.disconnect(true);
      }
      reply(ack, ok({ code: r.code, playerId: pid, token } satisfies JoinedInfo) as Ack<JoinedInfo>);
    };

    const act = (ack: unknown, fn: (r: Room, pid: string) => Res<object>) => {
      if (!bucket.take()) return reply(ack, fail('rate_limited', 'Too many requests. Slow down.'));
      if (!room || !playerId || !inRoom()) return reply(ack, fail('not_in_room', 'You are not in a room.'));
      try {
        reply(ack, fn(room, playerId));
      } catch (err) {
        console.error('handler error', err);
        reply(ack, fail('bad_request', 'Something went wrong.'));
      }
    };

    const gate = (ack: unknown): boolean => {
      if (!bucket.take() || !joinLimiter.allow(clientIp(socket))) {
        reply(ack, fail('rate_limited', 'Too many attempts. Try again in a minute.'));
        return false;
      }
      if (inRoom()) {
        reply(ack, fail('already_in_room', 'Leave your current room first.'));
        return false;
      }
      return true;
    };

    socket.on(C2S.ROOM_CREATE, (raw, ack) => {
      if (!gate(ack)) return;
      const p = obj(raw);
      const r = manager.create();
      const joined = r.join(p.name, p.interests);
      if (!joined.ok) {
        manager.delete(r.code);
        return reply(ack, joined);
      }
      attach(r, joined.playerId, joined.token, ack);
    });

    socket.on(C2S.ROOM_JOIN, (raw, ack) => {
      if (!gate(ack)) return;
      const p = obj(raw);
      const r = manager.get(p.code);
      if (!r) return reply(ack, fail('not_found', "We couldn't find that room."));
      const joined = r.join(p.name, p.interests);
      if (!joined.ok) return reply(ack, joined);
      attach(r, joined.playerId, joined.token, ack);
    });

    socket.on(C2S.SESSION_RESUME, (raw, ack) => {
      if (!bucket.take() || !joinLimiter.allow(clientIp(socket))) {
        return reply(ack, fail('rate_limited', 'Too many attempts.'));
      }
      const p = obj(raw);
      const r = manager.get(p.code);
      const player = r?.findByToken(p.token);
      if (!r || !player) return reply(ack, fail('invalid_session', 'Your session has expired.'));
      attach(r, player.id, player.token, ack);
    });

    socket.on(C2S.ROOM_LEAVE, (ack) => {
      if (!room || !playerId) return reply(ack, ok());
      const r = room;
      const pid = playerId;
      room = null;
      playerId = null;
      r.leave(pid);
      if (r.isEmpty) manager.delete(r.code);
      reply(ack, ok());
    });

    socket.on(C2S.PROFILE_UPDATE, (p, ack) => act(ack, (r, pid) => r.updateProfile(pid, obj(p).interests)));
    socket.on(C2S.SETTINGS_UPDATE, (p, ack) => act(ack, (r, pid) => r.updateSettings(pid, p)));
    socket.on(C2S.GAME_START, (ack) => act(ack, (r, pid) => r.start(pid)));
    socket.on(C2S.SETTER_SUBMIT, (p, ack) => act(ack, (r, pid) => r.submitSecret(pid, obj(p).name, obj(p).category)));
    socket.on(C2S.CHAT_SEND, (p, ack) => act(ack, (r, pid) => r.sendChat(pid, obj(p).text)));
    socket.on(C2S.TURN_READY, (p, ack) => act(ack, (r, pid) => r.setReady(pid, obj(p).ready === true)));
    socket.on(C2S.ASK_CLAIM, (ack) => act(ack, (r, pid) => r.claimAsk(pid)));
    socket.on(C2S.REVIEW_VOTE, (p, ack) => act(ack, (r, pid) => r.vote(pid, obj(p).approve)));
    socket.on(C2S.QUESTION_DRAFT, (p) => act(undefined, (r, pid) => r.setDraft(pid, obj(p).text, obj(p).isGuess)));
    socket.on(C2S.QUESTION_SUBMIT, (p, ack) => act(ack, (r, pid) => r.submitQuestion(pid, obj(p).text, obj(p).isGuess)));
    socket.on(C2S.SETTER_ANSWER, (p, ack) => act(ack, (r, pid) => r.answer(pid, obj(p).answer)));
    socket.on(C2S.ROUND_NEXT, (ack) => act(ack, (r, pid) => r.nextRound(pid)));
    socket.on(C2S.GAME_END, (ack) => act(ack, (r, pid) => r.endGame(pid)));
    socket.on(C2S.GAME_RESET, (ack) => act(ack, (r, pid) => r.resetToLobby(pid)));

    socket.on('disconnect', () => {
      if (room && playerId && room.socketIdOf(playerId) === socket.id) {
        room.setConnected(playerId, false);
      }
    });
  });
}

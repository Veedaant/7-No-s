import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@7nos/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Same-origin by default (Vite proxies /socket.io in dev; Express serves both in prod). */
export const socket: GameSocket = io(import.meta.env.VITE_SERVER_URL || undefined, {
  autoConnect: false,
  reconnectionDelayMax: 3000,
});

/** Base URL for REST calls (empty = same origin). */
export const API_BASE: string = import.meta.env.VITE_SERVER_URL ?? '';

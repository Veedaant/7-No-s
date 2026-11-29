import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import path from 'node:path';
import compression from 'compression';
import express from 'express';
import { Server } from 'socket.io';
import { MAX_PLAYERS, type RoomLookup } from '@7nos/shared';
import type { RoomOptions } from './game/room';
import { WindowLimiter } from './game/rateLimit';
import { RoomManager } from './rooms';
import { attachSocketHandlers, type GameServer } from './socket';

export interface AppOptions {
  /** Directory holding the built web app (index.html). Served when it exists. */
  webDist?: string;
  /** Comma separated list of allowed origins for cross-origin socket clients. */
  corsOrigin?: string;
  roomOptions?: RoomOptions;
  /** Idle rooms (nobody connected) are deleted after this long. */
  roomIdleMs?: number;
}

export interface App {
  httpServer: HttpServer;
  io: GameServer;
  manager: RoomManager;
  close: () => Promise<void>;
}

export function createApp(options: AppOptions = {}): App {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(compression());
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const manager = new RoomManager(options.roomOptions);
  const lookupLimiter = new WindowLimiter(60, 60_000);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: manager.size });
  });

  app.get('/api/rooms/:code', (req, res) => {
    if (!lookupLimiter.allow(req.ip ?? 'unknown')) {
      res.status(429).json({ error: 'Too many requests' });
      return;
    }
    const room = manager.get(req.params.code);
    const body: RoomLookup = {
      exists: !!room,
      joinable: !!room && room.playerCount < MAX_PLAYERS,
      started: !!room && room.phase !== 'lobby',
      players: room?.playerCount ?? 0,
      maxPlayers: MAX_PLAYERS,
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json(body);
  });

  const webDist = options.webDist;
  if (webDist && existsSync(path.join(webDist, 'index.html'))) {
    app.use(
      express.static(webDist, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            // index.html, sw.js, manifest: always revalidate so updates roll out.
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    // Single-page-app fallback (client side routes such as /join/ABCDE).
    app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  const httpServer = createServer(app);
  const io: GameServer = new Server(httpServer, {
    cors: options.corsOrigin ? { origin: options.corsOrigin.split(',').map((s) => s.trim()) } : undefined,
    maxHttpBufferSize: 20_000,
    pingInterval: 10_000,
    pingTimeout: 10_000,
  });
  attachSocketHandlers(io, manager);

  const idleMs = options.roomIdleMs ?? 30 * 60_000;
  const sweeper = setInterval(() => manager.sweep(idleMs), 60_000);
  sweeper.unref();

  return {
    httpServer,
    io,
    manager,
    async close() {
      clearInterval(sweeper);
      manager.closeAll();
      await io.close();
      if (httpServer.listening) await new Promise<void>((r) => httpServer.close(() => r()));
    },
  };
}

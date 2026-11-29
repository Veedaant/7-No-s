import { fileURLToPath } from 'node:url';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 3001);
const webDist = process.env.WEB_DIST ?? fileURLToPath(new URL('../../web/dist', import.meta.url));

const app = createApp({
  webDist,
  corsOrigin: process.env.CORS_ORIGIN,
  roomIdleMs: process.env.ROOM_IDLE_MINUTES ? Number(process.env.ROOM_IDLE_MINUTES) * 60_000 : undefined,
});

app.httpServer.listen(port, '0.0.0.0', () => {
  console.log(`7 No's server listening on http://0.0.0.0:${port}`);
});

const shutdown = () => {
  console.log('Shutting down...');
  void app.close().then(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

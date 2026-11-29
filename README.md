# 7 No's

A real-time multiplayer party game for 2–20 players. One player (the **Setter**) secretly picks a famous person and may only answer **YES** or **NO**. Everyone else (the **Guessers**) works as a team to name that person before the Setter has said **No seven times**.

- **Frontend:** React + TypeScript + Vite, Tailwind CSS v4, React Router. Mobile-first, installable PWA. Pixel-arcade theme (sky blue, navy panels, neon lime, Silkscreen font, pixel-art sprite per interest, drifting pixel clouds).
- **Backend:** Node.js + TypeScript + Express + Socket.IO. The server is authoritative: all rules and state live there; clients only render state and send intents. Rooms are held in memory.
- **Shared:** `packages/shared` holds the types, event names and text utilities used by both sides.

```
apps/
  server/      Express + Socket.IO, game state machine (src/game/room.ts), tests (test/)
  web/         React PWA (src/), service worker + manifest + icons (public/)
packages/
  shared/      Types, C2S/S2C event names, constants, name normalisation, profanity filter
```

## Requirements

- Node.js 20 or newer (npm 10+)

## Setup

```powershell
npm install
```

## Run in development (one command)

```powershell
npm run dev
```

This starts the server (http://localhost:3001, auto-restarts on change) and the Vite dev server (http://localhost:5173) together. Open **http://localhost:5173**. Vite proxies `/socket.io` and `/api` to the server, so the browser only talks to one origin.

## Tests

```powershell
npm test            # shared + server unit tests + socket end-to-end test
npm run typecheck   # strict TypeScript for all three packages
```

| Suite | What it covers |
| --- | --- |
| `apps/server/test/room.test.ts` | State machine: scoring, Setter/asker rotation, the 7-No limit, server-side guess override, permissions per role/phase, ready-majority, timers, Setter disconnect (pause / resume / cancel after 60 s), fewer than 2 players, host transfer, late joiners, reconnect tokens, chat rules and rate limit, secret never present in Guesser views |
| `apps/server/test/matching.test.ts` | Fuzzy guess matching (case, spacing, diacritics, typos, surname-only, wrong people) |
| `apps/server/test/e2e.test.ts` | Real Socket.IO server + 3 clients play a full round (create/join by code, start, secret, private chat, ready, live draft, answer, lying Setter corrected, result, scoring, next round, end game), reconnect via session token, and a payload-level check that the secret name never reaches Guesser sockets before the round ends |
| `packages/shared/src/text.test.ts` | Normalisation and profanity filter |

## Build and run in production

```powershell
npm run build   # builds apps/web -> apps/web/dist and bundles apps/server -> apps/server/dist
npm start       # Express serves the built web app AND Socket.IO on http://localhost:3001
```

Single service, single port. Client-side routes such as `/join/ABCDE` fall back to `index.html`.

### Environment variables (server)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Port to listen on (Render/Railway/Fly set this for you) |
| `WEB_DIST` | `apps/web/dist` next to the server | Directory containing the built web app |
| `CORS_ORIGIN` | unset (same-origin only) | Comma-separated origins allowed to connect, only needed if the web app is hosted elsewhere |
| `ROOM_IDLE_MINUTES` | `30` | Rooms with nobody connected for this long are deleted |

Web (build-time, optional): `VITE_SERVER_URL` points the client at a separately hosted server. Leave unset for the default single-service deployment. See `.env.example`.

## Docker

```powershell
docker build -t seven-nos .
docker run --rm -p 8080:8080 seven-nos
```

Open http://localhost:8080. The image is multi-stage: it builds everything, then ships only the production dependencies (express, socket.io, compression), the bundled server and the built web app. It listens on `PORT` (8080 by default in the image) and has a health check on `/api/health`.

## Deploying

The whole app is one container, so any host that runs a Dockerfile works. **Rooms live in memory, so run exactly one instance** (do not scale horizontally and do not scale to zero while people are playing). A restart drops active games.

**Render**: push the repo to GitHub, then *New > Blueprint* and select it (uses `render.yaml`), or *New > Web Service > Docker*. Health check path: `/api/health`. Note: Render's free tier sleeps after inactivity; use a paid instance for game nights.

**Railway**: *New Project > Deploy from GitHub repo*. `railway.json` selects the Dockerfile and health check. Keep replicas at 1. Generate a public domain in *Settings > Networking*.

**Fly.io**:
```powershell
fly launch --no-deploy --copy-config   # accept fly.toml, pick an app name
fly deploy
```
`fly.toml` keeps one machine always running (`auto_stop_machines = "off"`, `min_machines_running = 1`).

HTTPS is required for the PWA install prompt, the service worker, `navigator.clipboard` and the Web Share API. All three platforms provide it automatically.

WebSockets work out of the box on all three. If you put the app behind another proxy, make sure it forwards WebSocket upgrades on `/socket.io/`.

## Game rules as implemented

1. 2–20 players per room; join with a 5-character code or the `/join/ABCDE` link. The creator is the host.
2. After entering a name, each player picks at least one interest from pixel-art tiles (the same art sits behind the category on game screens).
3. The lobby shows an **activity timeline** (joins, leaves, disconnects, reconnects, host changes, round milestones; also in the in-game sidebar), everyone's interests, the group's most-shared interests, and lets the host start with 2+ players. Host can tweak the discussion (10-180 s, default 60) and asking (15-120 s, default 45) timers.
4. The Setter rotates every round in join order (the host first). Everyone else is a Guesser.
5. The Setter types a name and category. A warning shows if the category is not among the Guessers' top shared interests. The name is only ever sent to the Setter until the round ends. Matching normalises case, spacing and diacritics.
6. Each turn: **discussion** in a Guesser-only chat (timer, or a majority of Guessers tapping "Ready to ask"). Then, in the **ask** phase, the **first Guesser to tap "I'll ask"** claims the question and is the only one who can write it (a normal yes/no question, or a direct guess via the "Ask a question / Make a guess" selector; teammates see the draft live). Submitting sends it to a **team vote**: the other Guessers approve or reject it, and the Setter does not see it yet. A strict majority of the other Guessers must approve; otherwise it goes back to the same asker to fix and send again (a rejected question costs nothing). Once approved the Setter sees it and answers with **YES** or **NO** only.
7. Any NO (including a wrong guess) adds to the counter; a YES to a normal question doesn't; a YES to a correct guess ends the round for the Guessers; 7 No's ends it for the Setter.
8. The 7-slot No counter and the full question history are on every game screen.
9. **Anti-cheat:** for guesses the server runs a fuzzy match (typos, surname-only, extra middle names) against the stored name. If it disagrees with the Setter's answer, the server's result wins, and the history marks that answer as "server-checked".
10. Scoring: Setter win = 1 point to the Setter. Guessers win = 1 point to every Guesser, plus 1 bonus point to the asker who made the winning guess. The host starts the next round or ends the game for a final leaderboard.
11. Edge cases: refresh/reconnect restores the player via a token in `localStorage`; Setter disconnect pauses for 60 s and then cancels the round and rotates; if the asker times out or disconnects the claim is released so any Guesser can take it; if nobody claims in time the timer simply restarts; the host leaving transfers host; late joiners spectate until the next round; fewer than 2 online players pauses the game.

### Notes and decisions

- The Setter's category is visible to Guessers as a hint (the name is never shown). There is no timer on the Setter's YES/NO answer (the spec doesn't define one); the host can end the game if a Setter stalls.
- Disconnected players stay in the room (so refresh/rejoin works); in the lobby they are removed after 30 s. A host who stays disconnected for 15 s hands over host.
- Profanity filtering is a small word list with leetspeak folding, meant as a basic guard, not a moderation system. Chat is limited to 200 characters and 5 messages burst, then one per 2 seconds.
- With only one Guesser (a 2-player game) nobody can verify the question, so it goes straight to the Setter. If the team vote runs out of time, the votes cast decide (a tie or no votes sends it back to the asker). A Guesser who disconnects after claiming the question releases the claim; refreshing at any other time is seamless.

## PWA

`apps/web/public` contains `manifest.webmanifest`, icons (192/512/maskable/apple-touch) and `sw.js`. The service worker precaches the app shell, serves static assets stale-while-revalidate and pages network-first with an offline fallback to the shell. It never caches `/api` or `/socket.io`. It is registered in production builds only. Regenerate the icons with `npm run icons`.

Lighthouse (mobile, production build served by `npm start`) scored Performance 97, Accessibility 100, Best Practices 100, SEO 100 in my run. Newer Lighthouse versions dropped the PWA category, so verify installability in Chrome DevTools > Application > Manifest, or run:

```powershell
npx lighthouse http://localhost:3001 --form-factor=mobile --view
```

## Manual test checklist: a full game in 3 browser tabs

Run `npm run dev` (or `npm run build && npm start`) and open http://localhost:5173 (or :3001) in **three tabs** of the same browser, or use one normal and two private windows. Each tab keeps its own player (the per-tab session lives in `sessionStorage`; `localStorage` holds the last session for "Rejoin game").

1. **Tab A (host):** *Create a room*, name `Alice`, pick Cricket + Music. Lobby shows a 5-letter code and an invite link; check *Copy link* works.
2. **Tab B:** *Join room* with the code (or open the `/join/CODE` link), name `Bob`, pick Cricket + Football. **Tab C:** same as `Cara`, pick Cricket.
3. Lobby shows 3 players with interest chips and "Cricket · 3 players" as the top shared interest. Try joining with a duplicate name (rejected) and with no interests (blocked).
4. Tab A: *Start game*. Alice is the Setter (banner "You are the Setter"); B and C see "You are a Guesser" and a waiting screen.
5. Tab A: enter `Virat Kohli`, choose **Football**; a warning appears because it is not a top shared interest. Switch to **Cricket** (warning disappears) and *Lock it in*.
6. Tabs B and C: team chat works between them; Tab A shows no chat. Open the Network tab in B and confirm no payload contains "Kohli".
7. Tap *Ready to ask* in B and C (majority ends the discussion early), or let the timer expire.
8. In B and C tap **I'll ask!** in both tabs as fast as you can: only the first one gets the composer, the other is told someone else is asking. The asker types a normal question and presses *Send question to your team*; the other Guesser sees the draft live, then gets **Approve / Reject**. Tab A (Setter) sees nothing until it is approved. Reject it once: it returns to the asker with the text kept and no No is spent. Approve it: Tab A sees only YES/NO buttons. Answer **NO**: the counter fills with a pop and shake, sound and vibration play, the history lists it.
9. Ask a question and answer **YES**: the counter does not move.
10. Make a **guess** (switch on) with the wrong person and answer YES in Tab A: the server corrects it to NO (history shows "server-checked").
11. Make a correct guess ("Is it Virat Kohli?") and answer **NO** as the Setter: the Guessers still win. Result screen reveals the name; scores: Alice 0, Cara/Bob +1 each, the asker +2 total.
12. Tab A: *Next round*. Bob is now the Setter.
13. **Reconnect:** refresh Tab C mid-round and it returns to the same screen with chat and history intact. Close Tab C and reopen the site: the landing page offers *Rejoin game*.
14. **Setter disconnect:** close Bob's tab while he is the Setter: others see "paused", and after 60 s the round is cancelled and the Setter rotates.
15. **Late joiner:** open a 4th tab and join the room mid-round: banner says "You are spectating"; they play from the next round.
16. Tab A: *End game* shows the final leaderboard; *Play again* returns everyone to the lobby with scores reset.
17. Mute button (top bar) silences sounds and vibration; Tab key reaches every button with a visible focus ring.

### Testing from a phone on the same Wi-Fi

1. Find your computer's LAN IP (`ipconfig` on Windows, look for the IPv4 address, e.g. `192.168.1.23`).
2. Start `npm run dev`. The Vite dev server listens on all interfaces and proxies the game traffic, so the phone only needs port **5173**.
3. On the phone (same Wi-Fi) open `http://192.168.1.23:5173`. If it doesn't load, allow Node.js through the Windows firewall for private networks (or allow inbound TCP 5173).
4. Create a room on the computer and join from the phone using the code. The *Copy link* button also works over plain http (it falls back to a legacy copy). The Web Share button and "Install app" need HTTPS, so test those on a deployed URL, or use a tunnel such as `cloudflared tunnel --url http://localhost:5173` or `ngrok http 5173`.
5. For production-mode testing, `npm run build && npm start` and browse to `http://<LAN-IP>:3001`.

## Troubleshooting

- **Port already in use:** set `PORT` for the server (and `VITE_PROXY_TARGET=http://localhost:<port>` for the Vite dev server).
- **Two browser tabs act as the same player:** a new tab opened from a *Rejoin* prompt adopts the saved session by design. Use *Create/Join* in each tab to get separate players.
- **Game vanished after a deploy/restart:** rooms are in memory; a restart ends active games and players land back on the home screen.

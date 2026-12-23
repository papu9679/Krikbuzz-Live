# Krikbuzz Live

A simulated Australia–India T20 at Wankhede Stadium. The `demo` match begins mid-chase on a new database, then bowls a delivery every 2.5 seconds. After each result the next game starts on the next tick. All scores and fixtures are fictional. The four opening fan messages are marked Demo.

## Run locally

Use Node 22.13+ (tested on Node 26), npm and a running MongoDB on 127.0.0.1 port 27017. The default database is `krikbuzz`. No Assessly database or secrets are needed.

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
npm start --prefix backend
```

Open [the match](http://localhost:3000). Express serves the compiled client and the API on one port. For hot reload, run `npm run dev --prefix backend` and `npm run dev --prefix frontend` in separate terminals instead. Visit [Vite](http://localhost:5173). Vite proxies both HTTP and WebSocket traffic.

- Sign up as a fan. To promote an existing account locally, run `npm run admin --prefix backend -- fan@example.com`. Authorization loads the role from MongoDB on every protected request.
- The bell enables browser wicket notifications while the match page is open. Background delivery with the app closed would require push subscriptions and a push sender.
- In Ask the Match, choose a sample question or use the microphone if supported. Voice is transcribed into the editable field. Press Send to submit.
- After one connected visit to a production build, the service worker caches the app shell. The client saves the current game's deliveries in local storage. Offline, open Scorecard to see the last saved innings. Use HTTPS or localhost. Reconnect to resume updates.

## Configuration

Copy [backend/.env.example](backend/.env.example) to `backend/.env` on a fresh checkout only. Start with the npm commands above so dotenv reads the correct directory. Never put provider credentials in Vite variables.

| Variable | Purpose |
| --- | --- |
| PORT | HTTP and WebSocket listener, defaults to 3000 |
| MONGODB_URI | Dedicated MongoDB connection string, including database |
| JWT_SECRET_KEY | Set a long random secret. Required in production and Redis mode, minimum 32 characters. If blank locally, login sessions expire on server restart. |
| FRONTEND_BASE_URL | Allowed client origin for split deployments |
| TRUST_PROXY_HOPS | Set only to the actual trusted reverse proxy hop count |
| GEMINI_API_KEY | Optional dedicated Gemini key. Leave blank for local mode. |
| GEMINI_MODEL | Defaults to `gemini-2.5-flash`. Set a model available to your project that accepts JSON responses. |
| REDIS_URL | Optional Redis connection for cross-instance broadcasts |
| UPSTREAM_URL | Replicas only. Internal HTTP origin of the primary, without a trailing slash. |

### Deployment

Use an always-on Node web service supporting WebSocket upgrades at `/ws`. Deploy from the repository root with a persistent MongoDB database. Set `NODE_ENV=production` for runtime, configure a stable JWT secret and run the four install/build/start commands above. Include frontend dev dependencies during build, e.g. `npm ci --prefix frontend --include=dev`. Set the health check to `/api/health`. Confirm the public WebSocket endpoint uses WSS. A sleeping service pauses the simulator.

The simplest deployment serves both halves from the same origin. To split them, set `VITE_API_URL` to the backend HTTPS origin at build time, set `FRONTEND_BASE_URL` on the API, and configure SPA fallback to index.html for frontend routes.

Run **one primary**. For a second instance use the same MongoDB, Redis and JWT settings on both. Set `UPSTREAM_URL` only on the second process. For example, use port 3001 with upstream `http://127.0.0.1:3000` locally. The replica reads MongoDB, forwards writes and questions to the primary and serves WebSockets from Redis pub/sub. Keep the upstream private. Rate limits based on IP see the forwarding host on the primary, so apply IP limits at a trusted edge for replicas. This topology scales reads and fan-out. There is no automated primary election.

## Contract

Public endpoints support spectators. Bearer authentication is required for picks, personal history, chat writes and simulation. Signup and login return `{token,user}`. The token lasts seven days. Requests and responses use JSON. The match id is `demo`.

| Method and path | Input or result |
| --- | --- |
| GET /api/health | `{"status":"ok"}` |
| POST /api/auth/signup | `{email,password,name}`, always creates a fan |
| POST /api/auth/login | `{email,password}` |
| GET /api/matches | `{matches:[{id,teams,venue,format,live,last}]}` |
| GET /api/matches/demo/balls?since=42 | `{balls:[...]}`, strictly after 42, ascending. Optional `game` filters a single loop. |
| WS /ws?matchId=demo&since=42 | Ordered replay then live events. Filter by `type`. |
| POST /api/matches/demo/predictions | `{innings:2,over:8,bucket:"6-10"}`. Optional `game` prevents a stale pick across loops. |
| GET /api/matches/demo/predictions | Last 50 picks for the signed-in fan |
| GET /api/matches/demo/leaderboard | Top 100 fans across loops, cumulative points |
| GET or POST /api/matches/demo/chat | Latest 50 messages or send `{text}`. Five attempts per rolling ten seconds per fan, including blocked messages. |
| POST /api/matches/demo/ask | `{question}` returns `{answer,seq}` |
| POST /api/matches/demo/simulate | Admin only. `{}` advances once or supply `outcome` as 0, 1, 2, 3, 4, 6, "W", "wide" or "no-ball". |

Success returns 200 or 201. Invalid input returns 400, missing login 401, forbidden access 403, unknown match 404, locked or duplicate pick 409, blocked chat 422 and rate limiting 429. Errors have an `error` message.

### Scoring and prediction rules

- Innings and overs are one-based. The display labels the first legal ball of over 8 as 7.1. Use `last.market` for the next available prediction including game, innings and over. Submit a bucket of `0-5`, `6-10` or `11+`.
- A single writer serializes simulation and prediction writes. The first delivery of an over locks it, including an illegal delivery. MongoDB enforces one pick per match, game, innings, over and user. Scoring awards 10 for an exact match, 3 for an adjacent range and 0 otherwise. A partial final over is settled. Unplayed future overs are void. Startup retries interrupted scoring.
- Total runs include extras. Wides and no-balls add one without advancing the over. Run rate uses six times total runs divided by legal balls. The simplified simulator models bowled dismissals, free hits, strike changes, a 20-over limit, all out, successful chases and ties. It omits byes, run-outs and runs off the bat on illegal deliveries.
- Each ball stores the scorecard after that delivery, including batter and bowler figures. The second innings keeps a snapshot of the first. The sequence counter is independent of game boundaries and resumes from the latest persisted ball.

## Walkthrough

**How does a fan reconnect?** The client starts from the current game's HTTP snapshot. It sends its last applied sequence number on reconnect. The hub attaches a buffer before querying the latest persisted sequence. It reads ordered pages through that watermark, drains buffered events while skipping duplicate numbers and switches to live delivery without yielding between those steps. The `ready` event marks catch-up. Chat, leaderboard and commentary patches have separate types. The client refreshes fan panels on reconnect. Heartbeats and a slow-consumer limit close stalled connections so clients can resume. The server persists a ball before broadcasting it.

**How do answers stay grounded?** Server code derives a catalog of complete answers from the latest stored scorecard. Gemini can select a fact key or refuse. The model's free-form output never becomes an answer. Unsupported keys are rejected. The answer includes the delivery number used. For example, try “Who is the top scorer?” and “Who will win tomorrow?” The latter should be refused.

Every delivery immediately includes a local line. When configured, Gemini asynchronously selects wording from phrases valid for that delivery. Only an exact approved line is stored and broadcast as a commentary patch. The same constraint limits an innings recap to three distinct stored facts. Chat uses local abuse filters followed by Gemini classification. Without a key or during provider failures the app uses deterministic commentary, supported question patterns, three local highlights and local moderation. These fallbacks have limited language coverage and can miss nuanced abuse. A dedicated model needs capacity for about 24 commentary requests per minute plus questions, moderation and summaries. With a key, chat text and match questions are sent to Gemini.

**What breaks first at 100,000 fans?** Socket memory, outbound bandwidth and reconnect bursts are the first things to measure. At 3 KB per event, one delivery to 100,000 fans is roughly 300 MB before overhead. At 2.5 seconds per ball that's about 120 MB/s on average, with a much higher burst to meet one second. Use more WebSocket replicas, compact deltas, periodic snapshots, a shared replay cache and jittered reconnects. Keep ordered writes per match, move scoring and leaderboards off the hot path, use distributed rate limiting and queue AI work with bounded concurrency. MongoDB currently retains every snapshot indefinitely. Archive old games with indexed replay before sustained production use.

## Tests

```sh
npm test --prefix backend
npm test --prefix frontend
npm run lint --prefix frontend
npm run load --prefix backend
npm run load --prefix backend -- https://your-deployment.example
```

Backend contract tests use a random `krikbuzz_test_*` database on local MongoDB and remove only that database on completion. Frontend tests build the production bundle and exercise the emitted service worker with a simulated offline cache. The load script needs a running server. It opens 50 clients, checks integer continuity and compares arrival times with the server's timestamps for five live deliveries. Synchronize clocks for remote measurements. Local timing does not establish public-link latency.

The project follows Assessly's separate backend and frontend layout. Start with [the simulator](backend/src/services/cricket.service.js), [WebSocket hub](backend/src/services/hub.service.js), [AI guardrails](backend/src/services/ai.service.js) or [React live client](frontend/src/services/useMatch.js). The [stadium backdrop](frontend/public/stadium.png) was created with [this prompt](ARTWORK.md).

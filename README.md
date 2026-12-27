# Krikbuzz Live

[Live match](https://krikbuzz-live-kappa-orcin.vercel.app/) · [API health](https://krikbuzz-live-kappa-orcin.vercel.app/api/health) · [Architecture and data model](ARCHITECTURE.md) · [API contract](#contract) · [Tests](#tests)

Follow a simulated Australia–India T20 at Wankhede Stadium, predict the next over and ask who leads the scoring. The React client receives ball-by-ball updates over WebSockets. A Node.js and Express server stores each delivery in MongoDB.

The match ID is always `demo`. A new database starts mid-chase. The simulator targets one delivery every 2.5 seconds and starts another game after each result. All scores and fixtures are fictional. The four opening chat messages are marked Demo.

## Test logins and quick review

| Access | How to test |
| --- | --- |
| Spectator | Open the [live match](https://krikbuzz-live-kappa-orcin.vercel.app/) in a private window. No account is required. Check the scorecard, read the chat and ask “Who is the top scorer?” Then try “Who will win tomorrow?” to see the refusal. |
| Fan | Choose **Sign up**. Enter a name, a unique test email and a new password (6 or more characters, up to 72 bytes). Signup signs you in immediately. Use **Log in** with the same email and password on a second device. Each reviewer gets a separate prediction history. |
| Admin (local only for testing) | Follow the local setup below. With `backend/.env` pointing to your local database, sign up locally as `fan@example.com`. Run `npm run admin --prefix backend -- fan@example.com` from the repository root. The API reloads the role on each authenticated request. No shared admin password is published. |

On the match page, choose a runs range and select **Lock prediction** before the next over starts. Check [My Predictions](https://krikbuzz-live-kappa-orcin.vercel.app/predictions) and the [leaderboard](https://krikbuzz-live-kappa-orcin.vercel.app/leaderboard) once that over ends. To test replay, disconnect for ten seconds with the match open, then reconnect and check the intervening deliveries.

## Feature status

| Area | What works and where the limits are |
| --- | --- |
| M1 · Auth | Signup, login and server-side fan/admin checks. The contract test verifies that a fan cannot simulate a delivery. |
| M2–M3 · Live match | Score snapshots, legal-ball counting, ordered HTTP and WebSocket replay, and a looping simulator. Hosting quotas can pause the unattended worker. See [free limits](#what-happens-at-the-free-limits). |
| M4 · Predictions | One pick per fan per over, first-delivery locking, automatic scoring and a live cumulative leaderboard. |
| M5 · Fan chat | Live messages, five attempts per rolling ten seconds, local screening and optional Gemini moderation. Blocked messages return HTTP 422. |
| M6 · Commentary and Q&A | Gemini selects approved phrases and fact keys. Local alternatives keep the match usable during provider failures. Production logs have shown HTTP 429 responses from Gemini. |
| M7 · Client | Responsive scorecard, connection and error states, keyboard controls and labelled dialogs. See the offline test below. |
| G1–G2 · Scaling and highlights | Vercel uses MongoDB change streams. Redis pub/sub is an optional self-hosted configuration. Each completed innings has three highlights. |
| Extras | Offline scorecard after a connected visit, voice input on supported browsers and opt-in wicket alerts while the app is open. Background Web Push with the app closed is not implemented. |

## AI usage log

| Stage | Tool and contribution | How to inspect the result |
| --- | --- | --- |
| Development | OpenAI Codex assisted with the React client, Express API, simulator, WebSocket replay, tests, deployment fixes and documentation. | [Backend tests](backend/test), [offline test](frontend/test/offline.test.mjs) and [deployment check](backend/scripts/check-deployment.js) |
| Visual design | An image generation tool produced the stadium background. | [Prompt and asset](ARTWORK.md) |
| Match runtime | Gemini can choose a commentary line, select a stored fact for Q&A, flag abusive chat and rank three innings highlights. Server code calculates the score and prediction points. | [Prompts, validation and fallbacks](backend/src/services/ai.service.js) and [guardrail tests](backend/test/cricket.test.js) |

With Gemini enabled, the backend can send delivery facts, questions and chat text to the provider. Leave `GEMINI_API_KEY` empty to run locally without model calls. After a provider rate limit, the affected client waits 60 seconds before trying again. Local moderation and question matching cover fewer phrasings.

## Run locally

Use Node 22.13+ (tested on Node 22 and 26), npm and a running MongoDB on 127.0.0.1 port 27017. From the repository root, copy [backend/.env.example](backend/.env.example) to `backend/.env` on a fresh checkout. The example database is `krikbuzz`. Keep existing settings if the file already exists.

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
npm start --prefix backend
```

Open [the match](http://localhost:3000). Express serves the compiled client and the API on one port. For hot reload, run `npm run dev --prefix backend` and `npm run dev --prefix frontend` in separate terminals instead. Visit [Vite](http://localhost:5173). Vite proxies both HTTP and WebSocket traffic.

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

## Deploy one Vercel Hobby project

Use the **repository root** as the Vercel Root Directory. The [deployment configuration](vercel.json) defines two [Vercel Services](https://vercel.com/docs/services) and one daemon. The [backend](backend/vercel.js) receives `/api/*` and `/ws` with their original paths. The Vite frontend receives other requests and serves the React routes. The private [simulator](backend/worker.js) runs in one 1 GiB daemon. MongoDB Atlas supplies persistence and event distribution. No service bindings are needed because the browser calls the public routes directly and the worker and backend communicate through MongoDB. Gemini is optional for local fallbacks and required for model-backed features.

1. Create a dedicated MongoDB Atlas database on a free replica-set cluster. Use a database user with read/write and change-stream access to this database. Configure Atlas network access for your deployment using [Atlas network access guidance](https://www.mongodb.com/docs/atlas/security/ip-access-list/). Choose a region near Mumbai, or change both `bom1` settings in `vercel.json` together. Include the database name in the URI. A desktop localhost URI cannot work here.
2. Import the repository in Vercel as a single project. Select **Services** as the Application Preset, keep Root Directory at `./` and leave the per-service build defaults in place. Use Fluid compute. If the dashboard asks you to configure services, check the selected GitHub branch for the root `vercel.json` with its `services` section. Reopen the import after pushing the file to the selected branch.
3. Set the environment variables below in the Vercel project. Use a separate database and JWT secret if enabling previews. Never point a preview, local simulator or a second project at the production database.
4. Deploy to **Production**. Check the Daemons panel for one running `simulator` instance and look for the simulator startup message in Logs. Give evaluators a production domain they can access without Vercel authentication.
5. From a checkout with the backend dependencies installed, run the two checks below against that domain. Verify a signed-in prediction locks at the first delivery, check a blocked chat returns 422, and verify Gemini usage in your own provider console.

| Vercel environment variable | Value |
| --- | --- |
| `MONGODB_URI` | Required. Atlas connection string such as `mongodb+srv://USER:PASSWORD@HOST/krikbuzz` |
| `JWT_SECRET_KEY` | Required. Generate a new random value of at least 32 characters, for example with `node -p "require('node:crypto').randomBytes(48).toString('hex')"` |
| `GEMINI_API_KEY` | Dedicated provider key for commentary, questions, moderation and summaries. Omit for local fallbacks. Check the provider's own quotas and billing settings first. |
| `GEMINI_MODEL` | Optional model name supported by your Gemini account |

Leave `PORT`, `VITE_API_URL`, `FRONTEND_BASE_URL`, `TRUST_PROXY_HOPS`, `UPSTREAM_URL` and `REDIS_URL` unset in Vercel. The client derives HTTPS and WSS endpoints from its origin. Keep credentials out of the repository and browser bundle.

```sh
npm run check:deployment --prefix backend -- https://your-project.vercel.app
npm run load --prefix backend -- https://your-project.vercel.app
```

### What happens at the free limits?

The [Hobby daemon limits](https://vercel.com/docs/daemons/limits) are shared across the team. At 1 GiB, 420 GB-hours covers about 17.5 days of continuous operation per month, less if the 5 active CPU-hour quota runs out first. Vercel stops daemons until the monthly reset when either quota is reached. Deploy near your evaluation window and check the remaining quota beforehand. You can stop or start the daemon in the dashboard to conserve hours. [Daemons](https://vercel.com/docs/daemons) are in public beta and do not start in previews.

Without a daemon, a match read advances an overdue delivery and each active WebSocket instance runs a standby clock at 2.7 seconds. A transaction checks the last delivery again before writing, so overlapping instances cannot each emit a ball for the same interval. During this fallback, an unwatched match pauses between requests and resumes on demand. There is no guarantee of continuous unattended playback for an entire month on Hobby. Function usage, Atlas storage and provider quotas are separate limits.

[WebSockets on Vercel](https://vercel.com/docs/functions/websockets) close at the [Function duration limit](https://vercel.com/docs/functions/limitations), currently 300 seconds on Hobby. Clients reconnect with their last applied sequence. Each active Function shares one database change stream across its sockets. Database transactions serialize simulation and prediction writes and commit scoring together with the delivery. The rolling chat window is atomic across Functions. Completed games are compressed into MongoDB archives with indexed sequence ranges and remain replayable. Monitor database usage as history grows.

### Alternative self-hosted deployment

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
- A MongoDB transaction on Vercel or a single writer locally serializes simulation and prediction writes. The first delivery of an over locks it, including an illegal delivery. MongoDB enforces one pick per match, game, innings, over and user. Scoring awards 10 for an exact match, 3 for an adjacent range and 0 otherwise. A partial final over is settled. Unplayed future overs are void. Standalone startup retries interrupted scoring.
- Total runs include extras. Wides and no-balls add one without advancing the over. Run rate uses six times total runs divided by legal balls. The simplified simulator models bowled dismissals, free hits, strike changes, a 20-over limit, all out, successful chases and ties. It omits byes, run-outs and runs off the bat on illegal deliveries.
- Each ball stores the scorecard after that delivery, including batter and bowler figures. The second innings keeps a snapshot of the first. The sequence counter is independent of game boundaries and resumes from the latest persisted ball.

## Walkthrough

See [ARCHITECTURE.md](ARCHITECTURE.md) for the deployment diagram, the database indexes and a worked replay example.

**How does a fan reconnect?** The client starts from the current game's HTTP snapshot. It sends its last applied sequence number on reconnect. The hub attaches a buffer before querying the latest persisted sequence. It reads ordered pages through that watermark, drains buffered events while skipping duplicate numbers and switches to live delivery without yielding between those steps. The `ready` event marks catch-up. Chat, leaderboard and commentary patches have separate types. The client refreshes fan panels on reconnect. Heartbeats and a slow-consumer limit close stalled connections so clients can resume. The server persists a ball before broadcasting it.

**How do answers stay grounded?** Server code derives a catalog of complete answers from the latest stored scorecard. Gemini can select a fact key or refuse. The model's free-form output never becomes an answer. Unsupported keys are rejected. The answer includes the delivery number used. For example, try “Who is the top scorer?” and “Who will win tomorrow?” The latter should be refused.

Every delivery immediately includes a local line. When configured, Gemini asynchronously selects wording from phrases valid for that delivery. Only an exact approved line is stored and broadcast as a commentary patch. The same constraint limits an innings recap to three distinct stored facts. Chat uses local abuse filters followed by Gemini classification. Without a key or during provider failures the app uses deterministic commentary, supported question patterns, three local highlights and local moderation. These fallbacks have limited language coverage and can miss nuanced abuse. A dedicated model needs capacity for about 24 commentary requests per minute plus questions, moderation and summaries. With a key, chat text and match questions are sent to Gemini.

**What breaks first at 100,000 fans?** Socket memory, outbound bandwidth and reconnect bursts are the first things to measure. At 3 KB per event, one delivery to 100,000 fans is roughly 300 MB before overhead. At 2.5 seconds per ball that's about 120 MB/s on average, with a much higher burst to meet one second. Use more WebSocket replicas, compact deltas, periodic snapshots, a shared replay cache and jittered reconnects. Keep ordered writes per match, move scoring and leaderboards off the hot path, and queue AI work with bounded concurrency. A single match clock document also becomes a write bottleneck during prediction bursts.

## Tests

To include the Vercel integration suite, set `MONGOD_BIN` to the path of a local `mongod` executable before running backend tests. With that variable unset the cloud suite is skipped. It starts a temporary isolated replica set, two hubs and a separate worker, tests archive replay, runs 50 clients and removes its temporary database. No Atlas or Gemini credentials are used.

```sh
npm test --prefix backend
npm test --prefix frontend
npm run lint --prefix frontend
npm run load --prefix backend
npm run load --prefix backend -- https://your-deployment.example
```

Backend contract tests use a random `krikbuzz_test_*` database on local MongoDB and remove only that database on completion. Frontend tests build the production bundle and exercise the emitted service worker with a simulated offline cache. The load script needs a running server. It opens 50 clients, checks integer continuity and compares arrival times with the server's timestamps for five live deliveries. Synchronize clocks for remote measurements. Local timing does not establish public-link latency.

For a focused code review, start with the [simulator](backend/src/services/cricket.service.js), [WebSocket hub](backend/src/services/hub.service.js), [AI guardrails](backend/src/services/ai.service.js) or [React live client](frontend/src/services/useMatch.js).

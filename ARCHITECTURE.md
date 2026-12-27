# Krikbuzz Live architecture

[Live demo](https://krikbuzz-live-kappa-orcin.vercel.app/) · [Setup and test logins](README.md#test-logins-and-quick-review) · [API contract](README.md#contract)

Krikbuzz Live simulates one public T20 match, `demo`. A match can loop through many games. The game number changes after a result, while the delivery sequence keeps increasing. That distinction lets a fan reconnect across an innings break or even a new game.

## Production topology

```mermaid
flowchart TD
    Fan["Browser · React"] -->|"Page and assets"| UI["Vite build on Vercel"]
    Fan -->|"HTTPS /api/*"| API["Express API"]
    Fan <-->|"WebSocket /ws"| Hub["WebSocket hub"]
    subgraph Backend["Vercel backend · Node.js"]
        API
        Hub
    end
    Worker["Private simulator daemon"] -->|"Delivery transaction"| DB[("MongoDB Atlas")]
    API <-->|"Queries and writes"| DB
    Hub -->|"Replay query"| DB
    DB -->|"Change stream"| Hub
    Worker -->|"Commentary and highlights"| AI["Gemini · optional"]
    API -->|"Questions and moderation"| AI
```

[vercel.json](vercel.json) routes `/api/*` and `/ws` to one [HTTP server](backend/vercel.js). Other paths go to the frontend. The [worker](backend/worker.js) has no public route. It communicates with the backend through MongoDB, so the two processes need no internal HTTP binding. Each active backend instance shares one database change stream across its connected fans.

The local [Node server](backend/server.js) combines the clock, API, hub and built frontend in one process. It queues writes in memory and publishes directly after persistence. The Vercel configuration uses transactions and change streams, which require a replica set.

## Following one delivery

1. The [clock](backend/src/services/clock.service.js) schedules the next attempt from the last persisted ball's timestamp. The worker targets 2.5 seconds between deliveries. A spectator read or a connected hub can advance an overdue game after 2.7 seconds if the worker is unavailable.
2. In [shared mode](backend/src/services/cloud.service.js), a transaction increments the same match clock document for both deliveries and predictions. Competing transactions conflict and MongoDB can retry them. The [engine](backend/src/services/match.service.js) reads the latest delivery again inside the transaction to avoid two clocks advancing the same interval.
3. The [cricket rules](backend/src/services/cricket.service.js) produce the next scorecard. Every delivery gets a sequence number. Wides and no-balls add runs without increasing the legal-ball count. Run rate is six times the runs divided by the number of legal balls, or zero before the first legal ball.
4. The engine saves the ball with a local commentary line. At an over boundary, the same transaction settles predictions. The [change stream](backend/src/services/stream.service.js) forwards the committed ball to the hub, which serializes the event once for its sockets.
5. After commit, a separate task can ask Gemini for commentary or innings highlights. An accepted update produces a `commentary` event with the same `seq`. The UI patches the existing ball. This step cannot add a delivery or change the score.

## Reconnecting without a gap

The [React client](frontend/src/services/useMatch.js) loads the current game over HTTP on first visit and tracks the last applied sequence in memory. Consider a fan who saw ball 41 and missed 42 and 43. Ball 44 arrives while the server reads the history.

```mermaid
sequenceDiagram
    participant Fan as Browser
    participant Hub as WebSocket hub
    participant DB as MongoDB
    Fan->>Hub: Connect /ws?matchId=demo&since=41
    Hub->>Hub: Attach a buffer to this socket
    Hub->>DB: Subscribe and read the latest sequence
    DB-->>Hub: Latest committed sequence is 43
    Hub->>DB: Read 42 through 43 in order
    DB-->>Hub: New insert 44 enters the buffer
    DB-->>Hub: History contains 42 and 43
    Hub-->>Fan: ball 42, ball 43
    Hub-->>Fan: Drain buffered ball 44
    Hub-->>Fan: ready with seq 44
    Hub-->>Fan: Next live ball 45
```

The [hub](backend/src/services/hub.service.js) subscribes before reading the latest sequence so a concurrent insert can appear in history, the buffer or both. Each socket skips duplicate sequence numbers and closes on a gap. It drains the buffer and switches to live delivery without an intervening asynchronous operation.

The client also rejects a gap and reconnects from its last contiguous sequence. It only sends wicket notifications for balls received after `ready`. Chat, rankings and personal predictions refresh separately. The ordered replay guarantee applies to deliveries. Chat and commentary updates have no independent replay cursor.

## Data model

| Model | Identity and important fields | Reason for storing it |
| --- | --- | --- |
| [User](backend/src/models/user.model.js) | Unique normalized email, name, bcrypt password hash, role | Signup defaults to fan. The server reloads the user by JWT subject on protected requests. |
| [Ball](backend/src/models/match.model.js) | Unique `(matchId, seq)`, game, innings, over, legality, runs, wicket, score, first innings snapshot, time, commentary and highlights | A single record reconstructs the scoreboard at that sequence. A second index covers match, game, innings and over. |
| Prediction | Unique `(matchId, game, innings, over, user)`, bucket, actual, points, voided | Duplicate requests cannot create two picks. A new game can reuse the same innings and over numbers. |
| Chat | Match, user, display name, text and timestamp. Indexed by match and descending document ID | The API reads the latest 50 messages and returns them in chronological order. |
| [MatchClock](backend/src/models/cloud.model.js) | One document keyed by `demo` with a revision counter | Serializes competing delivery and prediction transactions across processes. |
| ChatWindow | User ID, recent attempt timestamps and expiry | An atomic update enforces a rolling limit across instances. A TTL index removes stale records. |
| GameArchive | Game number, start and end sequences, gzip-compressed deliveries. Unique end sequence | Preserves older games for reconnects while reducing the size of the live collection. |

[History reads](backend/src/services/history.service.js) page through live records in batches of up to 100. In shared mode, the current and previous games stay available for late commentary. Older completed games can move into archives. The archive insert and removal of live records share a transaction. Replay checks for an archive again if the records move during a read.

## Predictions, permissions and moderation

- **Prediction timing.** The server derives the next eligible game, innings and over from the latest delivery. The first delivery locks that over, including a wide. A late or duplicate pick returns 409. Clients can include the game number to detect a stale pick after the match loops.
- **Scoring.** The buckets are `0-5`, `6-10` and `11+`. If the over yields eight runs, the middle bucket earns 10 points and either neighbour earns 3. Opposite end buckets score zero against each other. A partial final over is scored. Unplayed overs are void. The leaderboard sums settled picks per user across games.
- **Access.** Spectators can read the match and ask questions. Fans can post chat and predictions. The [admin check](backend/src/middlewares/verify.middleware.js) protects simulation even when a client supplies a role during signup.
- **Chat.** Each fan gets five attempts per rolling ten seconds. Moderation runs after the rate check, so blocked attempts also count. Local screening and an optional model classification can reject messages with 422. Excess attempts receive 429.

## How AI answers stay grounded

The [question handler](backend/src/controllers/match.controller.js) reads the latest stored ball and returns its sequence alongside the answer. For “Who is the top scorer?”, the [fact builder](backend/src/services/ai.service.js) compares recorded batting figures across the available innings and formats the answer. Gemini may select the `top` key. The server returns the corresponding prepared text. Unknown keys and unsupported questions such as tomorrow's result receive a refusal.

Commentary is limited to a list of phrases for the current delivery. An innings summary must select three distinct valid fact indexes. These constraints limit phrasing and question coverage. They also prevent free-form generated numbers from reaching the scorecard. A model can still select an irrelevant fact or miss subtle abuse. Timeouts and rate limits fall back to local logic.

## Trade-offs and scaling

| Decision | Benefit | Cost and next step |
| --- | --- | --- |
| Full scorecard on every delivery | Simple recovery and fast current-score reads | Larger writes and broadcasts. At higher volume, send compact changes with periodic snapshots. |
| One clock document per match | Predictable ordering when predictions race a delivery | A popular over can cause transaction retries. Measure conflicts and partition writes by match when adding fixtures. |
| MongoDB change streams on Vercel | All hubs can observe committed updates without another hosted service | Each active instance needs database connections. The [self-hosted alternative](README.md#alternative-self-hosted-deployment) uses Redis pub/sub and a single writer. |
| Private worker plus standby clock | Spectators can resume a paused game | If Hobby capacity runs out, an unattended match can pause. The standby clock only runs while observed. |
| Local offline scorecard | The last saved game remains readable without a connection | Scores can be stale. Live actions need connectivity and background push is outside the current implementation. |

**At 100,000 fans**, a 3 KB event would require about 300 MB of outbound traffic per ball before protocol overhead. At one ball every 2.5 seconds that averages 120 MB/s, and a one-second delivery target concentrates the traffic into bursts. A mass reconnect also repeats many identical history reads. The next test should disconnect a large group after a wicket, then measure time to `ready`, missed sequences, socket memory and database reads. Candidate improvements include shared recent-history caching, randomized reconnect delays and more fan-out instances.

## Verification

Run the [README test commands](README.md#tests). The [contract suite](backend/test/contract.test.js) exercises auth, roles, replay, predictions and chat. The [cloud suite](backend/test/cloud.test.js) starts an isolated replica set, two hubs and a worker to test contention, archive replay and delivery to 50 fans. The [deployment check](backend/scripts/check-deployment.js) verifies public routes, HTTP history, WebSocket catch-up and three subsequent live deliveries. The [load script](backend/scripts/load.js) uses client and server wall clocks, so clock skew affects measured latency.

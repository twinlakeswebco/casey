# Pocket Check

A standalone rhythm trainer for Casey Keown's music site. Code by Twin Lakes Web Co.

## Browser practice

Serve the repository root with a static server (e.g. `python3 -m http.server 8000`) and open `http://localhost:8000/music/pocket-check/`. No npm install, build step, audio files, external analytics or backend are required for practice. Use touch, left mouse button or the spacebar. The first action starts the audible count-in; keep tapping when it goes quiet. The click is synthesized and scheduled in the Web Audio clock.

The four presets have 16/8/4/4 audible beats and 10/20/30/60 seconds of silence, respectively. The tempo is selectable from 40 to 240 BPM. Custom practice allows 4–32 count-in beats (4, 8, 12, 16, 24, 32) and 5–120 seconds of silence. Rankings compare only the same preset and tempo.

## Timing and scoring

The browser maps high-resolution input events onto the audio output clock, using `getOutputTimestamp` when available; other browsers use a latency estimate. Physical device latency (especially Bluetooth) can still affect results, so prefer speakers or wired headphones. Negative timing error means early; positive means late. Fast/slow tempo is separate from being consistently ahead of or behind the beat.

Only the silent beat grid is scored (with half a beat of tolerance on either end). Each expected beat can match at most one nearest tap. Duplicate taps and missed beats are counted independently. A median-of-pairs regression estimates tempo and drift; residual RMS measures jitter. Placement quality is averaged across matched beats with a bounded penalty for individual errors. The 0–100 score is coverage × (70% placement quality + 30% steadiness); no scored taps yield zero. Accuracy tolerance varies by tempo. The graph plots every expected beat, and local rolling tempo estimates are separate.

Practice history retains the latest 100 runs locally, including incomplete timing results. CSV export and clearing are local. Results can be kept in memory when browser storage fails.

## Optional global leaderboard

The frontend is intentionally safe to use before deployment: `js/leaderboard.js` exports an empty API URL, disabling ranked submission while leaving practice fully functional.

Deploy the separate Worker in `worker/` only after approval. Do not replace the website's existing static-asset Worker. Provision a dedicated D1 database named `pocket-check`, use the migration `worker/migrations/0001_initial.sql`, and bind it as `DB`. Set a randomly generated 32+ character secret in the Worker environment as `TICKET_SECRET`. No secret belongs in this repository. Optionally set `ALLOWED_ORIGINS` to a comma-separated list of exact allowed HTTPS website origins (default: apex and www caseykeown.com). Local testing may add an explicit localhost origin.

A Cloudflare CLI config example is provided in `worker/cloudflare.config.ts.example`. Fill in the actual D1 ID, rename it to `cloudflare.config.ts`, and use Cloudflare's current project workflow for the Worker:
- [D1 setup](https://developers.cloudflare.com/d1/get-started/)
- [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Deploying Workers](https://developers.cloudflare.com/workers/)

After verifying the deployed API, set `API_URL` to its HTTPS URL in `js/leaderboard.js`. Do not enable ranked play until the binding, migration, signing secret, CORS and tests are confirmed. The existing site copies `music/` into its static assets; exclude `pocket-check/worker/` and `pocket-check/tests/` from the production static asset build if possible. Do not place credentials in static directories.

For ranked play, a signed expiring challenge identifies the player, tempo and difficulty; the server validates the duration, tap data and duplicate submissions, and recomputes scores with the shared timing/scoring modules. Rate limits use rotating keyed hashes of connecting IPs, not raw IPs. Only nickname, anonymous player identifier and scoring summary are persisted; raw tap arrays are not stored. The top 25 displays each player's best score per category; daily rankings use UTC. Posting is opt-in. Obvious machine-like patterns are rejected, but client-input competition cannot be made cheat-proof. Before public launch, consider abuse monitoring, automated cleanup/retention and nickname moderation.

## Testing

Run `npm test` in this directory with Node 24+ (no npm dependencies required; tests exercise SQLite using `node:sqlite`). The Worker tests use an in-memory SQL adapter, not an actual Cloudflare D1 binding. Check the real deployment separately before enabling public rankings.

© 2026 Casey Keown.

Optional browser smoke test: with Python Playwright and Chromium installed, serve the repository root on port 8765 and run `python tests/browser_smoke.py`. Specify `CHROMIUM_EXECUTABLE` if using a separate Chromium binary. This runs short real-time challenges with desktop keyboard/mouse and emulated mobile touch, checks history and CSV, and captures local screenshots for visual inspection. It is not a physical-device latency calibration.

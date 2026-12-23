# Stem Studio — Casey Keown

A React/Vite frontend and self-hosted FastAPI companion built on the MIT-licensed PlayPart processing pipeline (upstream revision 9ce34268f9b128cd47a62536e577dba630f3f6a0). Demucs htdemucs_6s separates drums, bass, guitar, vocals, piano and other. PlayPart's librosa analysis estimates key and tempo. The browser mixes the stems, transposes the melodic tracks up/down six semitones without transposing drums, slows playback to 50–100%, loops A/B regions, and exports the full stereo mix as 16-bit WAV.

## Local setup

### Docker (recommended on Linux/iMac)

Install Docker Engine and the Compose plugin (Linux), or install Docker Desktop (Mac). From the repository root:

```sh
cd music/playpart-src
docker compose up --build -d
```

Open **http://localhost:8766** on the host. Audio/model files are kept in a named Docker volume. The service is bound to loopback, not the public internet. The first separation downloads the approximately 52 MB model; CPU processing can take minutes per song. Use the Remove song control to delete stored tracks. To stop: `docker compose down` (data retained).

### Native Python (Mac or Linux; no Docker required)

Install Python 3.11/3.12 and ffmpeg (macOS: `brew install python@3.11 ffmpeg`; Linux: install Python, venv support and ffmpeg with your package manager). From the repository root:

```sh
cd music/playpart-src
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
# macOS native:
pip install torch==2.6.0
# On Linux CPU instead of the preceding command:
# pip install torch==2.6.0 --index-url https://download.pytorch.org/whl/cpu
pip install -r backend/requirements.txt
uvicorn backend.server:app --host 127.0.0.1 --port 8766
```

Visit http://localhost:8766. The local application serves the exact same React build as Pages. The native data directory is `data/`. The CPU works on Apple Silicon and Intel systems where the PyTorch wheel is available; native Python avoids Docker overhead on your Mac. The model uses CUDA if available, otherwise CPU.

### Cloudflare Pages interface

The public Pages project publishes `music/playpart/` (already-built static files). It includes an original synthetic six-stem demo, but cannot separate an uploaded song without a running companion server. For the simplest experience, use the local app above. To use the public Pages UI with your local server:

1. Generate a strong access token, e.g. `openssl rand -hex 32`.
2. Set `STUDIO_TOKEN` before starting the service. For Compose, create a local ignored `.env` with `STUDIO_TOKEN=YOUR_RANDOM_TOKEN`; restart using `docker compose up -d --force-recreate`.
3. On Pages, enter `http://localhost:8766` and the token. Allow browser local-network access if requested. Some browsers block HTTPS-to-local requests; open the local app directly instead.
4. For another device or remote server, configure a trusted HTTPS reverse proxy, a strong token, and `STUDIO_ALLOWED_ORIGINS=https://casey-stem-studio.pages.dev`. Do not expose the unsecured service publicly. A local LAN HTTP app can be served intentionally by binding the port to a specific LAN address; set a token first, use a firewall, and understand HTTP does not encrypt traffic.

The service limits inputs to 80 MB and 10 minutes, queues at most two jobs, and stores up to twelve tracks. Large songs can require substantial device memory; shorter songs are recommended on mobile. Key/tempo are estimates; some recordings cannot be detected. Export uses the full song, not the loop, respecting mutes, solos, individual volume, master volume, shift, and speed. Playback pauses on transport/transpose/tempo or loop edits to keep stems synchronized. Live preview uses two pitch-corrected buses; offline export uses Signalsmith's buffered processing.

## Development

```sh
npm ci
npm run dev
npm test
npm run build
```

The output goes to `../playpart/`. Commit the output along with source, and Pages will deploy immediately from main. Test browser flows after `npx playwright install chromium`, then `npm run test:browser`. The server's real processing pipeline is in `backend/playpart_tasks.py`; upstream attribution and license are preserved.

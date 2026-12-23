"""Minimal authenticated API and local static frontend for PlayPart processing."""
# <!-- Code by Twin Lakes Web Co. -->
from __future__ import annotations

import hmac
import json
import os
import re
import shutil
import subprocess
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

STEMS = ("drums", "bass", "guitar", "vocals", "piano", "other")
FORMATS = {".mp3", ".wav", ".flac", ".m4a", ".ogg", ".aac", ".aiff"}
MAX_BYTES = 80 * 1024 * 1024
MAX_SECONDS = 600
ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("STUDIO_DATA", ROOT / "data")).resolve()
STATIC = Path(os.environ.get("STUDIO_STATIC", ROOT.parent / "playpart"))
TOKEN = os.environ.get("STUDIO_TOKEN", "")
ORIGINS = [x.strip() for x in os.environ.get("STUDIO_ALLOWED_ORIGINS", "https://casey-stem-studio.pages.dev").split(",") if x.strip()]
LOCK = threading.RLock()
JOBS: dict[str, dict] = {}
MODEL_READY = False


def process_track(audio: Path, stems: Path) -> dict:
    """Reuse the actual upstream PlayPart processing implementation."""
    global MODEL_READY
    from . import playpart_tasks
    if not MODEL_READY:
        playpart_tasks.worker_init("htdemucs_6s")
        MODEL_READY = True
    return playpart_tasks.process_track(str(audio), str(stems))


def persist(track_id: str) -> None:
    path = DATA / track_id / "job.json"
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(JOBS[track_id]), encoding="utf-8")
    tmp.replace(path)


def update(track_id, **changes):
    with LOCK:
        if track_id not in JOBS:
            return
        JOBS[track_id].update(changes)
        persist(track_id)


def run_job(track_id: str, audio: Path):
    try:
        update(track_id, status="processing")
        result = process_track(audio, audio.parent / "stems")
        if set(result["stems"]) != set(STEMS):
            raise RuntimeError("The separation model did not return all six stems.")
        update(track_id, status="done", bpm=result["bpm"], key=result["key"],
               duration=result["duration"], stems=list(STEMS))
    except Exception as exc:
        print(f"Separation job {track_id} failed: {exc!r}", flush=True)
        update(track_id, status="error", error="Separation failed. Check the server logs, model download, and available memory.")
    finally:
        with LOCK:
            if JOBS.get(track_id, {}).get("remove_requested"):
                JOBS.pop(track_id, None)
                shutil.rmtree(DATA / track_id, ignore_errors=True)


@asynccontextmanager
async def lifespan(app):
    DATA.mkdir(parents=True, exist_ok=True)
    pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="demucs")
    app.state.pool = pool
    with LOCK:
        JOBS.clear()
        for path in DATA.glob("*/job.json"):
            try:
                record = json.loads(path.read_text(encoding="utf-8"))
                if not re.fullmatch(r"[0-9a-f]{32}", path.parent.name):
                    continue
                if record.get("remove_requested"):
                    shutil.rmtree(path.parent, ignore_errors=True)
                    continue
                JOBS[path.parent.name] = record
                if record["status"] in ("queued", "processing", "uploading"):
                    JOBS[path.parent.name].update(status="error", error="Server restarted before processing completed. Upload the file again.")
                    persist(path.parent.name)
            except (OSError, ValueError, KeyError):
                continue
    try:
        yield
    finally:
        pool.shutdown(wait=True, cancel_futures=False)


app = FastAPI(title="Casey Stem Studio", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET","POST","DELETE","OPTIONS"],
                   allow_headers=["Authorization","Content-Type"], expose_headers=["content-length"])


@app.middleware("http")
async def private_network_and_cache(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        if TOKEN and request.headers.get("origin") in ORIGINS:
            response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


def require_access(request: Request):
    # Loopback-only Compose by default. Cross-origin clients require a token.
    if TOKEN:
        value = request.headers.get("authorization", "")
        if not hmac.compare_digest(value.encode(), f"Bearer {TOKEN}".encode()):
            raise HTTPException(401, "Invalid or missing studio access token")
    else:
        origin = request.headers.get("origin")
        if origin and origin.rstrip("/") != str(request.base_url).rstrip("/"):
            raise HTTPException(403, "Cross-origin connections require STUDIO_TOKEN on the server")


def get_job(track_id: str):
    if not re.fullmatch(r"[0-9a-f]{32}", track_id):
        raise HTTPException(404, "Track not found")
    with LOCK:
        record = JOBS.get(track_id)
        if not record or record.get("remove_requested"):
            raise HTTPException(404, "Track not found")
        return dict(record)


def probe(audio: Path) -> float:
    result = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
                             "stream=codec_type:format=duration", "-of", "json", str(audio)],
                            capture_output=True, text=True, timeout=20, check=True)
    metadata = json.loads(result.stdout)
    if not metadata.get("streams"):
        raise ValueError("No audio stream found")
    duration = float(metadata["format"]["duration"])
    if not 0.1 <= duration <= MAX_SECONDS:
        raise ValueError("Audio must be between 0.1 seconds and 10 minutes")
    return duration


@app.get("/api/health", dependencies=[Depends(require_access)])
def health():
    return {"status":"ok", "engine":"PlayPart • htdemucs_6s", "model_loaded":MODEL_READY,
            "max_bytes":MAX_BYTES, "max_seconds":MAX_SECONDS}


@app.post("/api/tracks", status_code=202, dependencies=[Depends(require_access)])
async def upload(file: UploadFile = File(...)):
    name = Path(file.filename or "").name
    ext = Path(name).suffix.lower()
    if ext not in FORMATS:
        raise HTTPException(400, "Choose an MP3, WAV, FLAC, M4A, OGG, AAC or AIFF file")
    track_id = uuid.uuid4().hex
    folder = DATA / track_id
    audio = folder / ("original" + ext)
    with LOCK:
        if len(JOBS) >= 12:
            raise HTTPException(429, "Storage limit reached. Remove older songs from the server data folder after stopping it.")
        if sum(j["status"] in ("uploading","queued","processing") for j in JOBS.values()) >= 2:
            raise HTTPException(429, "Separation queue is full. Wait for a job to finish.")
        folder.mkdir(parents=True)
        JOBS[track_id] = {"id":track_id, "name":name, "status":"uploading"}
        persist(track_id)
    try:
        size = 0
        with audio.open("wb") as stream:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_BYTES:
                    raise HTTPException(413, "Audio file is larger than 80 MB")
                stream.write(chunk)
        if size == 0:
            raise HTTPException(400, "Empty audio file")
        try:
            duration = probe(audio)
        except (subprocess.SubprocessError, OSError, ValueError, KeyError) as exc:
            raise HTTPException(400, "Cannot decode audio or file exceeds 10 minutes") from exc
        update(track_id, status="queued", duration=duration)
        app.state.pool.submit(run_job, track_id, audio)
        return get_job(track_id)
    except Exception:
        with LOCK:
            JOBS.pop(track_id, None)
            shutil.rmtree(folder, ignore_errors=True)
        raise
    finally:
        await file.close()


@app.get("/api/tracks/{track_id}", dependencies=[Depends(require_access)])
def get_track(track_id: str):
    return get_job(track_id)


@app.get("/api/tracks/{track_id}/stems/{stem}", dependencies=[Depends(require_access)])
def stem_file(track_id: str, stem: str):
    job = get_job(track_id)
    if job["status"] != "done" or stem not in STEMS:
        raise HTTPException(404, "Stem not found")
    path = DATA / track_id / "stems" / (stem + ".wav")
    if not path.is_file():
        raise HTTPException(404, "Stem file not found")
    return FileResponse(path, media_type="audio/wav")


@app.delete("/api/tracks/{track_id}", dependencies=[Depends(require_access)])
def delete_track(track_id: str):
    with LOCK:
        job = get_job(track_id)
        if job["status"] in ("queued","processing"):
            JOBS[track_id]["remove_requested"] = True
            persist(track_id)
            return {"deleted":track_id, "cleanup":"after processing"}
        JOBS.pop(track_id, None)
        shutil.rmtree(DATA / track_id, ignore_errors=True)
    return {"deleted":track_id}


if STATIC.is_dir():
    app.mount("/", StaticFiles(directory=STATIC, html=True), name="studio")

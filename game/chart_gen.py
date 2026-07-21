"""Geração de tutorial e análise simples de áudio para charts."""
from __future__ import annotations

import math
import struct
import wave
from pathlib import Path


def build_tutorial_chart(bpm: float = 100.0) -> list[dict]:
    beat = 60.0 / bpm
    start = beat * 4
    notes: list[dict] = []
    for bar in range(16):
        base = start + bar * beat * 4
        if bar < 4:
            for b in range(4):
                notes.append({"time": base + b * beat, "lane": b % 4, "type": "tap"})
        elif bar < 8:
            for b in range(4):
                notes.append({"time": base + b * beat, "lane": (3 - b) % 4, "type": "tap"})
        elif bar < 12:
            notes.append({"time": base, "lane": 0, "type": "hold", "endTime": base + beat * 1.5})
            notes.append({"time": base + beat, "lane": 1, "type": "tap"})
            notes.append({"time": base + beat * 2, "lane": 3, "type": "hold", "endTime": base + beat * 3.2})
            notes.append({"time": base + beat * 3, "lane": 2, "type": "tap"})
        else:
            for b in range(8):
                notes.append({"time": base + b * (beat / 2), "lane": b % 4, "type": "tap"})
    return notes


def write_tutorial_wav(path: Path, bpm: float = 100.0, bars: int = 16) -> float:
    """Gera WAV tutorial sintético. Retorna duração em segundos."""
    sr = 44100
    beat = 60.0 / bpm
    duration = beat * 4 * bars + 0.5
    n = int(sr * duration)
    samples = [0.0] * n

    def add_kick(t: float, amp: float = 0.55):
        start = int(t * sr)
        length = int(0.14 * sr)
        for i in range(length):
            if start + i >= n:
                break
            env = math.exp(-i / (0.04 * sr))
            f = 120.0 * math.exp(-i / (0.03 * sr))
            samples[start + i] += amp * env * math.sin(2 * math.pi * f * (i / sr))

    def add_hat(t: float, amp: float = 0.1):
        start = int(t * sr)
        length = int(0.035 * sr)
        import random

        for i in range(length):
            if start + i >= n:
                break
            env = math.exp(-i / (0.012 * sr))
            samples[start + i] += amp * env * (random.random() * 2 - 1)

    for bar in range(bars):
        for b in range(4):
            t0 = (bar * 4 + b) * beat
            add_kick(t0)
            add_hat(t0 + beat * 0.5)

    # normalize
    peak = max(abs(s) for s in samples) or 1.0
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        frames = b"".join(
            struct.pack("<h", max(-32767, min(32767, int(s / peak * 30000))))
            for s in samples
        )
        w.writeframes(frames)
    return duration


def analyze_onsets_from_wav(path: Path) -> tuple[float, list[float]]:
    """Onset detection bem simples em WAV mono/stereo. Retorna (bpm_est, times)."""
    with wave.open(str(path), "r") as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        sw = w.getsampwidth()
        raw = w.readframes(w.getnframes())

    if sw != 2:
        return 120.0, []

    import array

    arr = array.array("h")
    arr.frombytes(raw)
    if ch == 2:
        mono = [(arr[i] + arr[i + 1]) * 0.5 for i in range(0, len(arr) - 1, 2)]
    else:
        mono = list(arr)

    hop = max(1, int(sr * 0.01))
    frame = max(1, int(sr * 0.04))
    energies = []
    for i in range(0, len(mono) - frame, hop):
        chunk = mono[i : i + frame]
        e = math.sqrt(sum(x * x for x in chunk) / frame)
        energies.append(e)

    if len(energies) < 20:
        return 120.0, []

    onsets = []
    for i in range(5, len(energies) - 5):
        if energies[i] < energies[i - 1] or energies[i] < energies[i + 1]:
            continue
        window = energies[max(0, i - 25) : i + 26]
        mean = sum(window) / len(window)
        if energies[i] > mean * 1.25 + 100:
            t = (i * hop) / sr
            if not onsets or t - onsets[-1] > 0.08:
                onsets.append(t)

    # crude bpm
    if len(onsets) > 8:
        gaps = [onsets[i + 1] - onsets[i] for i in range(len(onsets) - 1)]
        gaps = [g for g in gaps if 0.25 < g < 1.0]
        if gaps:
            gaps.sort()
            med = gaps[len(gaps) // 2]
            bpm = 60.0 / med
            while bpm < 90:
                bpm *= 2
            while bpm > 180:
                bpm /= 2
        else:
            bpm = 130.0
    else:
        bpm = 130.0
    return round(bpm, 1), onsets


def densify_chart(onsets: list[float], bpm: float, density: float = 0.9) -> list[dict]:
    if not onsets:
        return []
    beat = 60.0 / bpm
    keep = max(20, int(len(onsets) * min(1.0, density)))
    # keep strongest by spacing — onsets already peak-picked
    step = max(1, len(onsets) // keep)
    chosen = onsets[::step][:keep]
    notes = []
    last = 0
    for i, t in enumerate(chosen):
        lane = (last + 1 + (i % 3 == 0)) % 4
        ntype = "hold" if i % 11 == 0 else "tap"
        note = {"time": t, "lane": lane, "type": ntype}
        if ntype == "hold":
            note["endTime"] = t + beat * (1 + (i % 2))
        notes.append(note)
        last = lane
        # jumps
        if i % 7 == 0:
            notes.append({"time": t, "lane": (lane + 2) % 4, "type": "tap"})
    notes.sort(key=lambda n: (n["time"], n["lane"]))
    # dedupe
    out, seen = [], set()
    for n in notes:
        k = (round(n["time"], 3), n["lane"])
        if k in seen:
            continue
        seen.add(k)
        out.append(n)
    return out


def load_rtp_or_json(path: Path) -> dict | None:
    import json
    import base64
    import tempfile

    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None
    notes = data.get("notes") or []
    audio_path = None
    if data.get("audioBase64"):
        raw = base64.b64decode(data["audioBase64"])
        ext = ".mp3"
        mime = data.get("mime", "")
        if "wav" in mime:
            ext = ".wav"
        elif "ogg" in mime:
            ext = ".ogg"
        tmp = path.parent / f"_cache_{path.stem}{ext}"
        tmp.write_bytes(raw)
        audio_path = tmp
    return {
        "title": data.get("title", path.stem),
        "artist": data.get("artist", "community"),
        "bpm": data.get("bpm", 120),
        "notes": notes,
        "audio": audio_path,
        "duration": data.get("duration", 0),
    }

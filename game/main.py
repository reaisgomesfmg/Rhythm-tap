#!/usr/bin/env python3
"""
Rhythm Tap — jogo desktop nativo (pygame).
Não é site, não é Electron — roda local com Python/pygame.
"""
from __future__ import annotations

import math
import random
import sys
import time
from pathlib import Path

import pygame

from chart_gen import (
    analyze_onsets_from_wav,
    build_tutorial_chart,
    densify_chart,
    load_rtp_or_json,
    write_tutorial_wav,
)
import config as cfg

# ---------- init ----------
pygame.init()
pygame.mixer.pre_init(44100, -16, 2, 512)
pygame.mixer.init()

W, H = 1280, 720
FPS = 60
screen = pygame.display.set_mode((W, H), pygame.RESIZABLE)
pygame.display.set_caption("rhythm tap")
clock = pygame.time.Clock()

FONT_XL = pygame.font.SysFont("segoeui", 64, bold=True)
FONT_L = pygame.font.SysFont("segoeui", 36, bold=True)
FONT_M = pygame.font.SysFont("segoeui", 22, bold=True)
FONT_S = pygame.font.SysFont("segoeui", 16)
FONT_XS = pygame.font.SysFont("segoeui", 13)

settings = cfg.load()
MAX_MISSES = int(settings.get("max_misses", 10))

# windows ms
WIN = {"perfect": 50, "great": 95, "good": 145, "miss": 185}


def key_label(code: int) -> str:
    if code in cfg.KEY_LABELS_FALLBACK:
        return cfg.KEY_LABELS_FALLBACK[code]
    name = pygame.key.name(code)
    return name.upper() if name else "?"


def clamp(v, a, b):
    return max(a, min(b, v))


def draw_text(surf, text, font, color, pos, center=False, shadow=True):
    if shadow:
        sh = font.render(text, True, (0, 0, 0))
        r = sh.get_rect()
        if center:
            r.center = (pos[0] + 2, pos[1] + 2)
        else:
            r.topleft = (pos[0] + 2, pos[1] + 2)
        surf.blit(sh, r)
    img = font.render(text, True, color)
    r = img.get_rect()
    if center:
        r.center = pos
    else:
        r.topleft = pos
    surf.blit(img, r)
    return r


def soft_rect(surf, rect, color, radius=16, width=0):
    # pygame rejeita alpha em Surface normal — usa só RGB
    if len(color) >= 3:
        color = (int(color[0]), int(color[1]), int(color[2]))
    pygame.draw.rect(surf, color, rect, width=width, border_radius=radius)


def circle_glow(surf, pos, radius, color, alpha=60):
    s = pygame.Surface((radius * 2, radius * 2), pygame.SRCALPHA)
    pygame.draw.circle(s, (*color, alpha), (radius, radius), radius)
    surf.blit(s, (pos[0] - radius, pos[1] - radius))


# ---------- background orbs ----------
orbs = [
    {
        "x": random.random() * W,
        "y": random.random() * H,
        "r": random.uniform(20, 70),
        "vx": random.uniform(-0.3, 0.3),
        "vy": random.uniform(-0.4, -0.1),
        "col": random.choice([cfg.PINK, cfg.PURPLE, cfg.CYAN]),
    }
    for _ in range(24)
]


def draw_menu_bg(surf, dt):
    surf.fill(cfg.BG)
    # gradient bands
    for i in range(8):
        a = 12 + i * 4
        col = (20 + i * 3, 14 + i * 2, 32 + i * 4)
        pygame.draw.rect(surf, col, (0, i * H // 8, W, H // 8 + 2))
    for o in orbs:
        o["x"] += o["vx"] * dt * 60
        o["y"] += o["vy"] * dt * 60
        if o["y"] < -80:
            o["y"] = H + 40
            o["x"] = random.random() * W
        circle_glow(surf, (int(o["x"]), int(o["y"])), int(o["r"]), o["col"], 28)
        pygame.draw.circle(surf, (*o["col"],), (int(o["x"]), int(o["y"])), int(o["r"] * 0.35), 2)


# ---------- songs ----------
def ensure_tutorial():
    wav = cfg.ASSETS / "tutorial.wav"
    if not wav.exists():
        write_tutorial_wav(wav)
    return wav


def list_songs():
    songs = [
        {
            "id": "tutorial",
            "title": "Tutorial Beat",
            "artist": "rhythm tap",
            "kind": "tutorial",
            "bpm": 100,
            "audio": ensure_tutorial(),
            "notes": None,  # build live
        },
    ]
    ts = cfg.ASSETS / "thunderstruck.mp3"
    if ts.exists():
        songs.append(
            {
                "id": "thunderstruck",
                "title": "Thunderstruck",
                "artist": "AC/DC",
                "kind": "official",
                "bpm": 133,
                "audio": ts,
                "notes": None,
            }
        )
    # community charts in charts/ and mods/
    for folder in (cfg.CHARTS, cfg.MODS, cfg.ROOT.parent / "mods" / "charts"):
        if not folder.exists():
            continue
        for path in list(folder.glob("*.rtp")) + list(folder.glob("*.json")):
            pack = load_rtp_or_json(path)
            if not pack:
                continue
            songs.append(
                {
                    "id": f"mod_{path.stem}",
                    "title": pack["title"],
                    "artist": pack["artist"],
                    "kind": "mod",
                    "bpm": pack["bpm"],
                    "audio": pack["audio"],
                    "notes": pack["notes"],
                    "duration": pack.get("duration", 0),
                }
            )
    return songs


def build_notes_for(song: dict, density: float = 0.95) -> list[dict]:
    if song.get("notes"):
        return [dict(n) for n in song["notes"]]
    if song["id"] == "tutorial":
        return build_tutorial_chart(song.get("bpm", 100))
    # try analyze wav only — for mp3, use dense procedural grid on estimated length
    audio: Path = song["audio"]
    if audio and audio.suffix.lower() == ".wav":
        bpm, onsets = analyze_onsets_from_wav(audio)
        song["bpm"] = bpm
        return densify_chart(onsets, bpm, density)
    # mp3: timed grid chart (dense) — duration from mixer after load
    return None  # filled after audio load


def grid_chart_for_duration(duration: float, bpm: float = 133, density: float = 1.0) -> list[dict]:
    beat = 60.0 / bpm
    notes = []
    t = 2.0
    step = 0
    last = 0
    while t < duration - 1.0:
        # denser patterns
        if step % 16 < 8:
            lane = step % 4
            notes.append({"time": t, "lane": lane, "type": "tap"})
            if step % 5 == 0:
                notes.append({"time": t, "lane": (lane + 2) % 4, "type": "tap"})
        else:
            lane = (last + 1) % 4
            if step % 9 == 0:
                notes.append({"time": t, "lane": lane, "type": "hold", "endTime": t + beat * 1.5})
            else:
                notes.append({"time": t, "lane": lane, "type": "tap"})
            last = lane
        # 16ths sometimes
        if density > 0.85 and step % 3 == 0:
            notes.append({"time": t + beat * 0.5, "lane": (step + 1) % 4, "type": "tap"})
        t += beat * (0.5 if density > 1 else 1.0) if False else beat * (0.5 if step % 4 == 0 and density > 0.9 else 1)
        # simpler step
        t = 2.0 + step * beat * (0.5 if density >= 1 else 1.0)
        step += 1
        if step > 5000:
            break
    # rebuild cleanly
    notes = []
    step = 0
    t = 1.5
    interval = beat / 2 if density >= 0.9 else beat
    while t < duration - 0.8:
        lane = step % 4
        if step % 6 == 0:
            notes.append({"time": t, "lane": 0, "type": "tap"})
            notes.append({"time": t, "lane": 3, "type": "tap"})
        elif step % 11 == 0:
            notes.append({"time": t, "lane": lane, "type": "hold", "endTime": min(duration - 0.3, t + beat * 2)})
        else:
            notes.append({"time": t, "lane": (lane + step // 3) % 4, "type": "tap"})
        t += interval
        step += 1
    return notes


# ---------- SFX ----------
def tone_sound(freq=880, ms=80, vol=0.3):
    sr = 22050
    n = int(sr * ms / 1000)
    buf = bytearray()
    for i in range(n):
        env = 1.0 - i / n
        val = int(env * vol * 32767 * math.sin(2 * math.pi * freq * i / sr))
        buf += val.to_bytes(2, "little", signed=True) * 2
    try:
        return pygame.mixer.Sound(buffer=bytes(buf))
    except Exception:
        return None


HIT_SFX = tone_sound(920, 70, 0.25)
MISS_SFX = tone_sound(120, 120, 0.2)


# ---------- state machine ----------
STATE_MENU = "menu"
STATE_SONGS = "songs"
STATE_PLAY = "play"
STATE_PAUSE = "pause"
STATE_FAIL = "fail"
STATE_RESULT = "result"
STATE_SETTINGS = "settings"
STATE_ABOUT = "about"

state = STATE_MENU
menu_idx = 0
MENU_ITEMS = ["play", "options", "about", "quit"]

songs: list[dict] = []
song_idx = 0
selected_song = None

# play state
play_notes: list[dict] = []
music_channel = None
music_start_perf = 0.0
music_offset = 0.0
paused_at = 0.0
slow_factor = 1.0  # <1 slows
failing = False
fail_timer = 0.0
original_end = 0.0

stats = {
    "score": 0,
    "combo": 0,
    "max_combo": 0,
    "perfect": 0,
    "great": 0,
    "good": 0,
    "miss": 0,
    "health": 100,
}
lane_press = [False] * 4
lane_flash = [0.0] * 4
active_holds: dict[int, dict] = {}
particles: list[dict] = []
judgment_text = ""
judgment_color = cfg.CYAN
judgment_t = 0.0
note_style = settings.get("note_style", "circles")
scroll_speed = float(settings.get("scroll_speed", 1.35))
rebinding = -1


def get_keys():
    codes = settings.get("key_codes") or cfg.DEFAULTS["key_codes"]
    while len(codes) < 4:
        codes.append(cfg.DEFAULTS["key_codes"][len(codes)])
    return codes[:4]


def song_time() -> float:
    if state == STATE_PAUSE:
        return paused_at
    raw = (time.perf_counter() - music_start_perf) * slow_factor + music_offset
    return raw + float(settings.get("offset_ms", 0)) / 1000.0


def start_music(path: Path, offset: float = 0.0):
    global music_start_perf, music_offset, slow_factor
    pygame.mixer.music.load(str(path))
    pygame.mixer.music.set_volume(float(settings.get("music_vol", 0.75)))
    # start at offset — pygame supports start arg in seconds
    try:
        pygame.mixer.music.play(start=max(0.0, offset))
    except Exception:
        pygame.mixer.music.play()
    music_start_perf = time.perf_counter()
    music_offset = offset
    slow_factor = 1.0


def stop_music():
    pygame.mixer.music.stop()


def reset_stats():
    stats.update(
        score=0, combo=0, max_combo=0, perfect=0, great=0, good=0, miss=0, health=100
    )
    for i in range(4):
        lane_press[i] = False
        lane_flash[i] = 0.0
    active_holds.clear()
    particles.clear()


def prep_play(song: dict):
    global play_notes, selected_song, original_end, failing, fail_timer, state
    selected_song = song
    audio = song.get("audio")
    if not audio or not Path(audio).exists():
        return False
    notes = build_notes_for(song)
    # load music to know length
    start_music(Path(audio), 0)
    # estimate duration
    try:
        # pygame doesn't expose length easily for all formats; use notes or default
        if notes:
            original_end = max(n.get("endTime", n["time"]) for n in notes) + 2.0
        else:
            original_end = float(song.get("duration") or 180)
            notes = grid_chart_for_duration(original_end, song.get("bpm", 130), 1.0)
            original_end = max(n.get("endTime", n["time"]) for n in notes) + 2.0
    except Exception:
        notes = grid_chart_for_duration(120, 130, 1.0)
        original_end = 120

    if notes is None:
        notes = grid_chart_for_duration(original_end, song.get("bpm", 130), 1.0)

    play_notes = []
    for n in notes:
        play_notes.append(
            {
                "time": float(n["time"]),
                "lane": int(n["lane"]) % 4,
                "type": n.get("type", "tap"),
                "endTime": n.get("endTime"),
                "judged": False,
                "hit": False,
                "missed": False,
                "hold_active": False,
                "hold_done": False,
            }
        )
    play_notes.sort(key=lambda x: (x["time"], x["lane"]))
    reset_stats()
    failing = False
    fail_timer = 0.0
    # restart music cleanly at 0
    start_music(Path(audio), 0)
    state = STATE_PLAY
    return True


def accuracy() -> float:
    j = stats["perfect"] + stats["great"] + stats["good"] + stats["miss"]
    if not j:
        return 100.0
    return (stats["perfect"] * 100 + stats["great"] * 75 + stats["good"] * 40) / j


def trigger_fail():
    global failing, fail_timer, slow_factor, state
    if failing:
        return
    failing = True
    fail_timer = 0.0
    slow_factor = 0.35  # music feels slow (timer slowdown)
    # pitch can't easily change without numpy — visual + timer slow is enough
    # lower volume
    pygame.mixer.music.set_volume(float(settings.get("music_vol", 0.75)) * 0.45)


def register_miss(note: dict):
    if note.get("hold_done"):
        return
    note["judged"] = True
    note["missed"] = True
    note["hit"] = False
    note["hold_done"] = True
    if active_holds.get(note["lane"]) is note:
        active_holds.pop(note["lane"], None)
    stats["miss"] += 1
    stats["combo"] = 0
    stats["health"] = clamp(stats["health"] - 8, 0, 100)
    global judgment_text, judgment_color, judgment_t
    judgment_text = "MISS"
    judgment_color = cfg.RED
    judgment_t = 0.45
    if MISS_SFX:
        MISS_SFX.set_volume(float(settings.get("sfx_vol", 0.45)))
        MISS_SFX.play()
    if stats["miss"] >= MAX_MISSES or stats["health"] <= 0:
        trigger_fail()


def score_hit(quality: str, lane: int):
    pts = {"perfect": 350, "great": 200, "good": 100}[quality]
    heal = {"perfect": 1.5, "great": 0.5, "good": 0}[quality]
    stats[quality] += 1
    stats["combo"] += 1
    stats["max_combo"] = max(stats["max_combo"], stats["combo"])
    stats["score"] += int(pts * (1 + min(stats["combo"], 50) * 0.02))
    stats["health"] = clamp(stats["health"] + heal, 0, 100)
    global judgment_text, judgment_color, judgment_t
    judgment_text = quality.upper()
    judgment_color = {"perfect": cfg.CYAN, "great": cfg.GREEN, "good": cfg.YELLOW}[quality]
    judgment_t = 0.4
    if HIT_SFX:
        HIT_SFX.set_volume(float(settings.get("sfx_vol", 0.45)))
        HIT_SFX.play()
    if settings.get("particles", True):
        layout = get_layout()
        for _ in range(10 if quality == "perfect" else 6):
            ang = random.random() * math.pi * 2
            sp = random.uniform(80, 260)
            particles.append(
                {
                    "x": layout["lane_x"][lane],
                    "y": layout["hit_y"],
                    "vx": math.cos(ang) * sp,
                    "vy": math.sin(ang) * sp - 40,
                    "life": 1.0,
                    "col": cfg.LANE_COLORS[lane],
                }
            )


def try_hit(lane: int):
    if state != STATE_PLAY or failing:
        return
    lane_press[lane] = True
    if settings.get("lane_flash", True):
        lane_flash[lane] = 1.0
    t = song_time()
    best = None
    best_dt = 9999
    for n in play_notes:
        if n["lane"] != lane or n["judged"]:
            continue
        if n["type"] == "hold" and n["hold_active"]:
            continue
        dt = abs(n["time"] - t) * 1000
        if dt <= WIN["miss"] and dt < best_dt:
            best_dt = dt
            best = n
        if n["time"] - t > 0.35:
            break
    if not best:
        return
    if best_dt > WIN["good"]:
        if best_dt <= WIN["miss"]:
            register_miss(best)
        return
    quality = "perfect" if best_dt <= WIN["perfect"] else "great" if best_dt <= WIN["great"] else "good"
    if best["type"] == "hold":
        best["hold_active"] = True
        best["hit"] = True
        active_holds[lane] = best
        score_hit(quality, lane)
    else:
        best["judged"] = True
        best["hit"] = True
        score_hit(quality, lane)


def release_lane(lane: int):
    lane_press[lane] = False
    if state != STATE_PLAY:
        return
    hold = active_holds.get(lane)
    if not hold:
        return
    t = song_time()
    end = hold.get("endTime") or hold["time"]
    if t < end - 0.12:
        register_miss(hold)
        return
    hold["judged"] = True
    hold["hold_done"] = True
    hold["hit"] = True
    active_holds.pop(lane, None)
    stats["score"] += 150
    stats["combo"] += 1
    stats["max_combo"] = max(stats["max_combo"], stats["combo"])
    global judgment_text, judgment_color, judgment_t
    judgment_text = "HOLD"
    judgment_color = cfg.PINK
    judgment_t = 0.35


def get_layout():
    lane_w = min(96, W * 0.14)
    gap = min(14, W * 0.015)
    total = lane_w * 4 + gap * 3
    left = (W - total) / 2
    hit_y = H * 0.82
    top_y = H * 0.12
    lane_x = [left + i * (lane_w + gap) + lane_w / 2 for i in range(4)]
    return {
        "lane_w": lane_w,
        "gap": gap,
        "total": total,
        "left": left,
        "hit_y": hit_y,
        "top_y": top_y,
        "lane_x": lane_x,
    }


def note_y(ntime, t, layout):
    approach = 1.55 / scroll_speed
    progress = 1 - (ntime - t) / approach
    spawn = layout["top_y"] + 20
    return spawn + (layout["hit_y"] - spawn) * progress


def draw_note(surf, style, lane, x, y, size, col):
    if style == "circles":
        pygame.draw.circle(surf, col, (int(x), int(y)), int(size * 0.38))
        pygame.draw.circle(surf, (255, 255, 255), (int(x), int(y)), int(size * 0.38), 2)
        pygame.draw.circle(surf, (255, 255, 255), (int(x), int(y - size * 0.1)), int(size * 0.12))
    elif style == "diamonds":
        s = size * 0.36
        pts = [(x, y - s), (x + s, y), (x, y + s), (x - s, y)]
        pygame.draw.polygon(surf, col, pts)
        pygame.draw.polygon(surf, (255, 255, 255), pts, 2)
    elif style == "arrows":
        # triangle by lane
        s = size * 0.4
        if lane == 0:  # left
            pts = [(x + s * 0.5, y - s), (x - s * 0.6, y), (x + s * 0.5, y + s)]
        elif lane == 1:  # down
            pts = [(x - s, y - s * 0.5), (x + s, y - s * 0.5), (x, y + s * 0.6)]
        elif lane == 2:  # up
            pts = [(x - s, y + s * 0.5), (x + s, y + s * 0.5), (x, y - s * 0.6)]
        else:
            pts = [(x - s * 0.5, y - s), (x + s * 0.6, y), (x - s * 0.5, y + s)]
        pygame.draw.polygon(surf, col, pts)
        pygame.draw.polygon(surf, (255, 255, 255), pts, 2)
    else:  # bars
        r = pygame.Rect(0, 0, size * 0.8, size * 0.28)
        r.center = (x, y)
        soft_rect(surf, r, col, 8)
        pygame.draw.rect(surf, (255, 255, 255), r, 2, border_radius=8)


def draw_hold(surf, style, lane, x, y_head, y_tail, size, col):
    top = min(y_head, y_tail)
    bot = max(y_head, y_tail)
    w = size * 0.26
    body = pygame.Rect(x - w / 2, top, w, max(8, bot - top))
    s = pygame.Surface((int(w) + 4, int(body.height) + 4), pygame.SRCALPHA)
    pygame.draw.rect(s, (*col, 120), s.get_rect(), border_radius=6)
    surf.blit(s, (body.x - 2, body.y - 2))
    draw_note(surf, style, lane, x, y_head, size, col)
    pygame.draw.circle(surf, col, (int(x), int(y_tail)), int(size * 0.16))


def draw_play(dt):
    global judgment_t, fail_timer, state, slow_factor
    t = song_time()
    layout = get_layout()

    # auto miss
    for n in play_notes:
        if n["judged"] or n["hold_active"]:
            continue
        if t - n["time"] > WIN["miss"] / 1000:
            register_miss(n)

    # auto complete holds held to end
    for lane, hold in list(active_holds.items()):
        end = hold.get("endTime") or hold["time"]
        if t >= end and lane_press[lane]:
            hold["judged"] = True
            hold["hold_done"] = True
            hold["hit"] = True
            active_holds.pop(lane, None)
            stats["score"] += 150
            stats["combo"] += 1

    # fail slowdown sequence
    if failing:
        fail_timer += dt
        slow_factor = max(0.2, 0.35 - fail_timer * 0.05)
        if fail_timer > 2.2:
            stop_music()
            state = STATE_FAIL
            return

    # particles
    for p in particles[:]:
        p["x"] += p["vx"] * dt
        p["y"] += p["vy"] * dt
        p["vy"] += 400 * dt
        p["life"] -= 2.5 * dt
        if p["life"] <= 0:
            particles.remove(p)

    for i in range(4):
        lane_flash[i] = max(0.0, lane_flash[i] - dt * 4)

    # draw bg
    screen.fill((10, 8, 16))
    # vignette-ish side panels
    soft_rect(screen, pygame.Rect(0, 0, W, H), (14, 10, 22), 0)
    overlay = pygame.Surface((W, H), pygame.SRCALPHA)
    if failing:
        # red desaturate wash
        overlay.fill((80, 0, 20, min(160, int(fail_timer * 70))))
        screen.blit(overlay, (0, 0))
        draw_text(screen, "SLOWING DOWN…", FONT_L, cfg.RED, (W // 2, H // 2 - 40), center=True)
        draw_text(
            screen,
            f"{stats['miss']}/{MAX_MISSES} misses",
            FONT_M,
            cfg.MUTED,
            (W // 2, H // 2 + 10),
            center=True,
        )

    L = layout
    panel = pygame.Rect(L["left"] - 20, L["top_y"] - 16, L["total"] + 40, L["hit_y"] - L["top_y"] + 90)
    soft_rect(screen, panel, (20, 16, 34, ), 20)
    pygame.draw.rect(screen, (255, 255, 255, ), panel, 2, border_radius=20)

    keys = get_keys()
    for i in range(4):
        x = L["left"] + i * (L["lane_w"] + L["gap"])
        flash = lane_flash[i]
        col = (40 + int(flash * 50), 35 + int(flash * 40), 55)
        soft_rect(screen, pygame.Rect(x, L["top_y"], L["lane_w"], L["hit_y"] - L["top_y"] + 50), col, 12)
        # receptor
        rx, ry = L["lane_x"][i], L["hit_y"]
        pressed = lane_press[i] or i in active_holds
        c = cfg.LANE_COLORS[i]
        if note_style in ("circles", "diamonds"):
            pygame.draw.circle(screen, c if pressed else (80, 70, 100), (int(rx), int(ry)), int(L["lane_w"] * 0.38), 0 if pressed else 3)
            if not pressed:
                pygame.draw.circle(screen, c, (int(rx), int(ry)), int(L["lane_w"] * 0.38), 3)
        else:
            r = pygame.Rect(0, 0, L["lane_w"] * 0.8, 18)
            r.center = (rx, ry)
            soft_rect(screen, r, c if pressed else (60, 50, 80), 8)
            pygame.draw.rect(screen, c, r, 2, border_radius=8)
        draw_text(screen, key_label(keys[i]), FONT_S, cfg.MUTED, (rx, ry + 28), center=True, shadow=False)

    approach = 1.55 / scroll_speed
    for n in play_notes:
        if n["missed"] or (n["type"] == "tap" and n["judged"] and n["hit"]) or n["hold_done"]:
            continue
        if n["type"] == "hold":
            end = n.get("endTime") or n["time"]
            if end - t > approach + 0.3 and n["time"] - t > approach + 0.3:
                continue
            if t - end > 0.4 and not n["hold_active"]:
                continue
            y_head = note_y(n["time"], t, L)
            y_tail = note_y(end, t, L)
            if n["hold_active"]:
                y_head = L["hit_y"]
            draw_hold(screen, note_style, n["lane"], L["lane_x"][n["lane"]], y_head, y_tail, L["lane_w"], cfg.LANE_COLORS[n["lane"]])
        else:
            if n["time"] - t > approach + 0.1 or n["time"] - t < -0.25:
                continue
            y = note_y(n["time"], t, L)
            draw_note(screen, note_style, n["lane"], L["lane_x"][n["lane"]], y, L["lane_w"], cfg.LANE_COLORS[n["lane"]])

    for p in particles:
        a = clamp(p["life"], 0, 1)
        s = max(1, int(4 * a))
        pygame.draw.circle(screen, p["col"], (int(p["x"]), int(p["y"])), s)

    # HUD
    draw_text(screen, f"{stats['score']:,}", FONT_L, cfg.WHITE, (24, 18))
    draw_text(screen, f"combo {stats['combo']}", FONT_M, cfg.PINK, (24, 70))
    draw_text(screen, f"{accuracy():.1f}%", FONT_M, cfg.CYAN, (W - 24, 18), center=False)
    # right align acc roughly
    acc_img = FONT_M.render(f"{accuracy():.1f}%", True, cfg.CYAN)
    screen.blit(acc_img, (W - 24 - acc_img.get_width(), 18))
    miss_col = cfg.RED if stats["miss"] >= MAX_MISSES - 2 else cfg.MUTED
    draw_text(screen, f"miss {stats['miss']}/{MAX_MISSES}", FONT_S, miss_col, (W - 160, 56))

    # health
    hb = pygame.Rect(W - 150, 88, 120, 12)
    soft_rect(screen, hb, (40, 30, 50), 8)
    soft_rect(screen, pygame.Rect(hb.x, hb.y, int(120 * stats["health"] / 100), 12), cfg.GREEN, 8)

    if selected_song:
        draw_text(
            screen,
            f"{selected_song['artist']} — {selected_song['title']}",
            FONT_XS,
            cfg.MUTED,
            (W // 2, 48),
            center=True,
            shadow=False,
        )

    if judgment_t > 0:
        judgment_t -= dt
        draw_text(screen, judgment_text, FONT_L, judgment_color, (W // 2, H * 0.35), center=True)

    if stats["combo"] >= 5:
        draw_text(screen, str(stats["combo"]), FONT_XL, (255, 255, 255, ), (W // 2, H * 0.4), center=True)

    # progress
    prog = clamp(t / max(original_end, 1), 0, 1)
    pygame.draw.rect(screen, (40, 30, 50), (0, 0, W, 4))
    pygame.draw.rect(screen, cfg.PINK, (0, 0, int(W * prog), 4))

    # clear check
    if not failing and t >= original_end:
        if all(n["judged"] or n["hold_done"] or n["missed"] for n in play_notes):
            stop_music()
            state = STATE_RESULT


def draw_menu(dt):
    draw_menu_bg(screen, dt)
    # logo rings
    cx, cy = W // 2, H * 0.28
    pulse = 0.5 + 0.5 * math.sin(time.perf_counter() * 2)
    pygame.draw.circle(screen, cfg.PINK, (int(cx), int(cy)), int(90 + pulse * 20), 3)
    pygame.draw.circle(screen, cfg.PURPLE, (int(cx), int(cy)), int(120 + pulse * 30), 2)
    draw_text(screen, "rhythm", FONT_XL, cfg.WHITE, (cx - 10, cy - 10), center=True)
    draw_text(screen, "tap", FONT_XL, cfg.PINK, (cx + 110, cy - 10), center=True)
    draw_text(screen, "desktop edition  ·  not a browser app", FONT_S, cfg.MUTED, (cx, cy + 55), center=True, shadow=False)

    user = settings.get("username") or "guest"
    draw_text(screen, f"player: {user}", FONT_S, cfg.CYAN, (24, H - 36), shadow=False)

    for i, item in enumerate(MENU_ITEMS):
        y = H * 0.48 + i * 58
        selected = i == menu_idx
        rect = pygame.Rect(W // 2 - 180, y - 22, 360, 48)
        soft_rect(screen, rect, (50, 40, 70) if selected else (35, 28, 50), 24)
        if selected:
            pygame.draw.rect(screen, cfg.PINK, rect, 2, border_radius=24)
            circle_glow(screen, (rect.left + 28, rect.centery), 18, cfg.PINK, 90)
        draw_text(screen, item, FONT_M, cfg.WHITE if selected else cfg.MUTED, (rect.centerx, rect.centery), center=True)


def draw_songs(dt):
    draw_menu_bg(screen, dt)
    draw_text(screen, "song select", FONT_L, cfg.WHITE, (40, 30))
    draw_text(screen, "enter joga  ·  esc volta  ·  ↑↓ navega", FONT_S, cfg.MUTED, (40, 75), shadow=False)

    if not songs:
        draw_text(screen, "Nenhuma música encontrada.", FONT_M, cfg.RED, (W // 2, H // 2), center=True)
        return

    list_rect = pygame.Rect(40, 110, W * 0.55, H - 160)
    soft_rect(screen, list_rect, (30, 24, 44), 16)

    start = max(0, song_idx - 5)
    for i, song in enumerate(songs[start : start + 10]):
        idx = start + i
        y = 125 + i * 52
        r = pygame.Rect(55, y, list_rect.width - 30, 46)
        if idx == song_idx:
            soft_rect(screen, r, (70, 40, 80), 12)
            pygame.draw.rect(screen, cfg.PINK, r, 2, border_radius=12)
        kind_col = {"tutorial": cfg.GREEN, "official": cfg.YELLOW, "mod": cfg.PURPLE}.get(song["kind"], cfg.MUTED)
        draw_text(screen, song["kind"][:3].upper(), FONT_XS, kind_col, (r.x + 12, r.y + 14), shadow=False)
        draw_text(screen, song["title"], FONT_M, cfg.WHITE, (r.x + 70, r.y + 4), shadow=False)
        draw_text(screen, f"{song['artist']}  ·  {song.get('bpm', '?')} bpm", FONT_XS, cfg.MUTED, (r.x + 70, r.y + 26), shadow=False)

    # side panel
    side = pygame.Rect(W * 0.6, 110, W * 0.35, H - 160)
    soft_rect(screen, side, (30, 24, 44), 16)
    s = songs[song_idx]
    draw_text(screen, s["title"], FONT_L, cfg.PINK, (side.centerx, side.y + 50), center=True)
    draw_text(screen, s["artist"], FONT_M, cfg.MUTED, (side.centerx, side.y + 100), center=True)
    draw_text(screen, f"{s.get('bpm', '?')} BPM", FONT_S, cfg.CYAN, (side.centerx, side.y + 150), center=True)
    draw_text(screen, f"max misses: {MAX_MISSES}", FONT_S, cfg.YELLOW, (side.centerx, side.y + 185), center=True)
    draw_text(screen, "ENTER para jogar", FONT_M, cfg.WHITE, (side.centerx, side.bottom - 50), center=True)


def draw_fail(dt):
    screen.fill((18, 8, 12))
    for _ in range(12):
        circle_glow(screen, (random.randint(0, W), random.randint(0, H)), random.randint(20, 80), cfg.RED, 20)
    draw_text(screen, "FAILED", FONT_XL, cfg.RED, (W // 2, H * 0.32), center=True)
    draw_text(screen, f"{MAX_MISSES} misses — a música desacelerou…", FONT_M, cfg.MUTED, (W // 2, H * 0.45), center=True)
    if selected_song:
        draw_text(screen, f"{selected_song['title']}", FONT_M, cfg.WHITE, (W // 2, H * 0.55), center=True)
    draw_text(screen, f"score {stats['score']:,}   acc {accuracy():.1f}%", FONT_S, cfg.MUTED, (W // 2, H * 0.63), center=True)
    draw_text(screen, "ENTER tenta de novo  ·  ESC song select", FONT_S, cfg.PINK, (W // 2, H * 0.78), center=True)


def draw_result(dt):
    draw_menu_bg(screen, dt * 0.5)
    acc = accuracy()
    rank = "SS" if stats["miss"] == 0 and acc >= 99.5 else "S" if acc >= 97 else "A" if acc >= 90 else "B" if acc >= 80 else "C" if acc >= 70 else "D"
    draw_text(screen, rank, FONT_XL, cfg.PINK, (W // 2, H * 0.22), center=True)
    draw_text(screen, "clear!", FONT_L, cfg.WHITE, (W // 2, H * 0.36), center=True)
    if selected_song:
        draw_text(screen, selected_song["title"], FONT_M, cfg.MUTED, (W // 2, H * 0.44), center=True)
    lines = [
        f"score  {stats['score']:,}",
        f"accuracy  {acc:.2f}%",
        f"max combo  {stats['max_combo']}",
        f"perfect {stats['perfect']}   great {stats['great']}   good {stats['good']}   miss {stats['miss']}",
    ]
    for i, line in enumerate(lines):
        draw_text(screen, line, FONT_S, cfg.WHITE, (W // 2, H * 0.52 + i * 28), center=True)
    draw_text(screen, "ENTER de novo  ·  ESC menu", FONT_S, cfg.PINK, (W // 2, H * 0.85), center=True)


def draw_settings(dt):
    draw_menu_bg(screen, dt)
    draw_text(screen, "options", FONT_L, cfg.WHITE, (40, 30))
    draw_text(screen, "clique não — use teclas: 1-4 rebind  ·  ←→ volume  ·  esc salva", FONT_XS, cfg.MUTED, (40, 75), shadow=False)

    keys = get_keys()
    labels = ["lane 1", "lane 2", "lane 3", "lane 4"]
    for i in range(4):
        x = 80 + (i % 2) * 280
        y = 140 + (i // 2) * 100
        r = pygame.Rect(x, y, 240, 80)
        soft_rect(screen, r, (50, 30, 60) if rebinding == i else (35, 28, 50), 14)
        if rebinding == i:
            pygame.draw.rect(screen, cfg.YELLOW, r, 2, border_radius=14)
            draw_text(screen, "press key…", FONT_M, cfg.YELLOW, r.center, center=True)
        else:
            draw_text(screen, labels[i], FONT_XS, cfg.MUTED, (r.centerx, r.y + 18), center=True, shadow=False)
            draw_text(screen, key_label(keys[i]), FONT_L, cfg.LANE_COLORS[i], (r.centerx, r.y + 50), center=True)

    draw_text(screen, f"music vol  {int(settings.get('music_vol',0.75)*100)}%   (Q/E)", FONT_S, cfg.WHITE, (80, 380))
    draw_text(screen, f"sfx vol    {int(settings.get('sfx_vol',0.45)*100)}%   (A/D)", FONT_S, cfg.WHITE, (80, 415))
    draw_text(screen, f"scroll     {scroll_speed:.1f}x         (Z/C)", FONT_S, cfg.WHITE, (80, 450))
    draw_text(screen, f"style      {note_style}      (TAB)", FONT_S, cfg.WHITE, (80, 485))
    draw_text(screen, f"max misses {MAX_MISSES}", FONT_S, cfg.YELLOW, (80, 520))
    draw_text(screen, "Username no site: salve em options do site web da comunidade", FONT_XS, cfg.MUTED, (80, 560), shadow=False)


def draw_about(dt):
    draw_menu_bg(screen, dt)
    draw_text(screen, "about", FONT_L, cfg.PINK, (W // 2, 80), center=True)
    lines = [
        "Rhythm Tap — desktop nativo (Python + pygame)",
        "Não roda no navegador. Não é Electron.",
        "",
        "10 misses → a música desacelera e você falha.",
        "Mods (.rtp) na pasta mods/ ou charts/",
        "Site da comunidade: baixe maps, skins e o jogo.",
        "",
        "github.com/reaisgomesfmg/Rhythm-tap",
        "",
        "ESC volta",
    ]
    for i, line in enumerate(lines):
        draw_text(screen, line, FONT_S, cfg.WHITE if line else cfg.MUTED, (W // 2, 160 + i * 32), center=True, shadow=False)


def draw_pause(dt):
    # dim
    s = pygame.Surface((W, H), pygame.SRCALPHA)
    s.fill((0, 0, 0, 160))
    screen.blit(s, (0, 0))
    draw_text(screen, "paused", FONT_L, cfg.WHITE, (W // 2, H // 2 - 40), center=True)
    draw_text(screen, "ESC continua  ·  R reinicia  ·  Q sai", FONT_S, cfg.MUTED, (W // 2, H // 2 + 20), center=True)


# ---------- main loop ----------
def main():
    global state, menu_idx, songs, song_idx, W, H, screen, rebinding
    global note_style, scroll_speed, settings, MAX_MISSES, music_offset, music_start_perf, paused_at, slow_factor

    cfg.ASSETS.mkdir(parents=True, exist_ok=True)
    cfg.CHARTS.mkdir(parents=True, exist_ok=True)
    cfg.MODS.mkdir(parents=True, exist_ok=True)
    ensure_tutorial()
    songs = list_songs()

    running = True
    while running:
        dt = clock.tick(FPS) / 1000.0
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.VIDEORESIZE:
                W, H = max(960, event.w), max(540, event.h)
                screen = pygame.display.set_mode((W, H), pygame.RESIZABLE)
            elif event.type == pygame.KEYDOWN:
                if rebinding >= 0 and state == STATE_SETTINGS:
                    codes = get_keys()
                    codes[rebinding] = event.key
                    settings["key_codes"] = codes
                    cfg.save(settings)
                    rebinding = -1
                    continue

                if state == STATE_MENU:
                    if event.key in (pygame.K_UP, pygame.K_w):
                        menu_idx = (menu_idx - 1) % len(MENU_ITEMS)
                    elif event.key in (pygame.K_DOWN, pygame.K_s):
                        menu_idx = (menu_idx + 1) % len(MENU_ITEMS)
                    elif event.key in (pygame.K_RETURN, pygame.K_SPACE):
                        choice = MENU_ITEMS[menu_idx]
                        if choice == "play":
                            songs = list_songs()
                            song_idx = 0
                            state = STATE_SONGS
                        elif choice == "options":
                            state = STATE_SETTINGS
                        elif choice == "about":
                            state = STATE_ABOUT
                        elif choice == "quit":
                            running = False
                elif state == STATE_SONGS:
                    if event.key == pygame.K_ESCAPE:
                        state = STATE_MENU
                    elif event.key in (pygame.K_UP, pygame.K_w):
                        song_idx = (song_idx - 1) % max(1, len(songs))
                    elif event.key in (pygame.K_DOWN, pygame.K_s):
                        song_idx = (song_idx + 1) % max(1, len(songs))
                    elif event.key in (pygame.K_RETURN, pygame.K_SPACE):
                        if songs:
                            prep_play(songs[song_idx])
                elif state == STATE_PLAY:
                    if event.key == pygame.K_ESCAPE:
                        paused_at = song_time() - float(settings.get("offset_ms", 0)) / 1000.0
                        pygame.mixer.music.pause()
                        state = STATE_PAUSE
                    else:
                        keys = get_keys()
                        if event.key in keys:
                            try_hit(keys.index(event.key))
                elif state == STATE_PAUSE:
                    if event.key == pygame.K_ESCAPE:
                        # resume
                        music_offset = paused_at
                        music_start_perf = time.perf_counter()
                        pygame.mixer.music.unpause()
                        state = STATE_PLAY
                    elif event.key == pygame.K_r:
                        if selected_song:
                            prep_play(selected_song)
                    elif event.key == pygame.K_q:
                        stop_music()
                        state = STATE_SONGS
                elif state == STATE_FAIL:
                    if event.key in (pygame.K_RETURN, pygame.K_SPACE):
                        if selected_song:
                            prep_play(selected_song)
                    elif event.key == pygame.K_ESCAPE:
                        state = STATE_SONGS
                elif state == STATE_RESULT:
                    if event.key in (pygame.K_RETURN, pygame.K_SPACE):
                        if selected_song:
                            prep_play(selected_song)
                    elif event.key == pygame.K_ESCAPE:
                        state = STATE_MENU
                elif state == STATE_SETTINGS:
                    if event.key == pygame.K_ESCAPE:
                        cfg.save(settings)
                        state = STATE_MENU
                    elif event.key in (pygame.K_1, pygame.K_2, pygame.K_3, pygame.K_4):
                        rebinding = event.key - pygame.K_1
                    elif event.key == pygame.K_q:
                        settings["music_vol"] = clamp(settings.get("music_vol", 0.75) - 0.05, 0, 1)
                    elif event.key == pygame.K_e:
                        settings["music_vol"] = clamp(settings.get("music_vol", 0.75) + 0.05, 0, 1)
                    elif event.key == pygame.K_a:
                        settings["sfx_vol"] = clamp(settings.get("sfx_vol", 0.45) - 0.05, 0, 1)
                    elif event.key == pygame.K_d:
                        settings["sfx_vol"] = clamp(settings.get("sfx_vol", 0.45) + 0.05, 0, 1)
                    elif event.key == pygame.K_z:
                        scroll_speed = clamp(scroll_speed - 0.1, 0.6, 2.8)
                        settings["scroll_speed"] = scroll_speed
                    elif event.key == pygame.K_c:
                        scroll_speed = clamp(scroll_speed + 0.1, 0.6, 2.8)
                        settings["scroll_speed"] = scroll_speed
                    elif event.key == pygame.K_TAB:
                        styles = ["circles", "arrows", "bars", "diamonds"]
                        note_style = styles[(styles.index(note_style) + 1) % len(styles)] if note_style in styles else "circles"
                        settings["note_style"] = note_style
                elif state == STATE_ABOUT:
                    if event.key == pygame.K_ESCAPE:
                        state = STATE_MENU

            elif event.type == pygame.KEYUP:
                if state == STATE_PLAY:
                    keys = get_keys()
                    if event.key in keys:
                        release_lane(keys.index(event.key))

        # render
        if state == STATE_MENU:
            draw_menu(dt)
        elif state == STATE_SONGS:
            draw_songs(dt)
        elif state == STATE_PLAY:
            draw_play(dt)
        elif state == STATE_PAUSE:
            draw_play(0)
            draw_pause(dt)
        elif state == STATE_FAIL:
            draw_fail(dt)
        elif state == STATE_RESULT:
            draw_result(dt)
        elif state == STATE_SETTINGS:
            draw_settings(dt)
        elif state == STATE_ABOUT:
            draw_about(dt)

        pygame.display.flip()

    cfg.save(settings)
    pygame.quit()
    return 0


if __name__ == "__main__":
    # fix typo if any
    sys.exit(main())

"""Configurações persistentes do Rhythm Tap (desktop)."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
CHARTS = ROOT / "charts"
MODS = ROOT / "mods"
SKINS = ROOT / "skins"
CONFIG_PATH = ROOT / "user_settings.json"

DEFAULTS = {
    "keys": ["left", "down", "up", "right"],  # pygame key names simplified
    "key_codes": [1073741904, 1073741905, 1073741906, 1073741903],  # arrows
    "scroll_speed": 1.35,
    "music_vol": 0.75,
    "sfx_vol": 0.45,
    "offset_ms": 0,
    "note_style": "circles",  # circles | arrows | bars | diamonds
    "bg_dim": 0.55,
    "max_misses": 10,
    "username": "",
    "particles": True,
    "lane_flash": True,
}

# pygame key name map for display
KEY_LABELS_FALLBACK = {
    1073741904: "←",
    1073741905: "↓",
    1073741906: "↑",
    1073741903: "→",
}


def load() -> dict:
    data = dict(DEFAULTS)
    if CONFIG_PATH.exists():
        try:
            raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            data.update(raw)
        except Exception:
            pass
    return data


def save(data: dict) -> None:
    CONFIG_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")


LANE_COLORS = [
    (255, 102, 170),
    (102, 204, 255),
    (179, 255, 102),
    (255, 204, 34),
]

PINK = (255, 102, 170)
PURPLE = (107, 92, 231)
BG = (18, 14, 28)
PANEL = (42, 36, 54)
WHITE = (255, 245, 250)
MUTED = (180, 160, 200)
RED = (255, 85, 102)
GREEN = (179, 255, 102)
YELLOW = (255, 204, 34)
CYAN = (102, 204, 255)

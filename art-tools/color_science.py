"""Independent sRGB/D65, CIEDE2000 and review-only CVD utilities.

Formula reference: Sharma, Wu & Dalal (2005), doi:10.1002/col.20070.
CVD matrices: Machado, Oliveira & Fernandes (2009), doi:10.1109/TVCG.2009.113.
All numerical implementations here are original Python, not copied source code.
"""
from __future__ import annotations

import math
from itertools import combinations
from typing import Iterable

import numpy as np
from PIL import Image


def rgb(hex_color: str) -> tuple[int, int, int]:
    value = hex_color.removeprefix("#")
    if len(value) != 6:
        raise ValueError("Expected #RRGGBB")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def linear_srgb(value):
    value = np.asarray(value, dtype=np.float64)
    return np.where(value <= 0.04045, value / 12.92, ((value + 0.055) / 1.055) ** 2.4)


def encoded_srgb(value):
    value = np.clip(np.asarray(value, dtype=np.float64), 0, 1)
    return np.where(value <= 0.0031308, value * 12.92, 1.055 * value ** (1 / 2.4) - 0.055)


def lab(hex_color: str) -> tuple[float, float, float]:
    """Convert opaque #RRGGBB sRGB to CIELAB, D65 reference white."""
    r, g, b = linear_srgb(np.array(rgb(hex_color)) / 255)
    xyz = (
        (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047,
        0.2126729 * r + 0.7151522 * g + 0.0721750 * b,
        (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883,
    )
    d = 6 / 29
    fx, fy, fz = (t ** (1 / 3) if t > d ** 3 else t / (3 * d * d) + 4 / 29 for t in xyz)
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))


def delta_e2000(lab1: Iterable[float], lab2: Iterable[float]) -> float:
    """CIEDE2000 with standard kL=kC=kH=1, including zero-chroma cases."""
    l1, a1, b1 = map(float, lab1)
    l2, a2, b2 = map(float, lab2)
    if not all(math.isfinite(x) for x in (l1, a1, b1, l2, a2, b2)):
        raise ValueError("Lab values must be finite")
    cbar = (math.hypot(a1, b1) + math.hypot(a2, b2)) / 2
    g = (1 - math.sqrt(cbar ** 7 / (cbar ** 7 + 25 ** 7))) / 2
    p1, p2 = (1 + g) * a1, (1 + g) * a2
    c1, c2 = math.hypot(p1, b1), math.hypot(p2, b2)
    h1 = math.degrees(math.atan2(b1, p1)) % 360 if c1 else 0
    h2 = math.degrees(math.atan2(b2, p2)) % 360 if c2 else 0
    dh = h2 - h1
    if c1 * c2 == 0:
        dh = 0
        hb = h1 + h2
    else:
        if dh > 180:
            dh -= 360
        elif dh < -180:
            dh += 360
        if abs(h1 - h2) <= 180:
            hb = (h1 + h2) / 2
        else:
            hb = (h1 + h2 + (360 if h1 + h2 < 360 else -360)) / 2
    dl, dc = l2 - l1, c2 - c1
    d_big_h = 2 * math.sqrt(c1 * c2) * math.sin(math.radians(dh / 2))
    lb, cb = (l1 + l2) / 2, (c1 + c2) / 2
    cos = lambda angle: math.cos(math.radians(angle))
    t = 1 - 0.17 * cos(hb - 30) + 0.24 * cos(2 * hb) + 0.32 * cos(3 * hb + 6) - 0.20 * cos(4 * hb - 63)
    sl = 1 + 0.015 * (lb - 50) ** 2 / math.sqrt(20 + (lb - 50) ** 2)
    sc, sh = 1 + 0.045 * cb, 1 + 0.015 * cb * t
    theta = 30 * math.exp(-((hb - 275) / 25) ** 2)
    rt = -2 * math.sqrt(cb ** 7 / (cb ** 7 + 25 ** 7)) * math.sin(math.radians(2 * theta))
    return math.sqrt(max(0, (dl / sl) ** 2 + (dc / sc) ** 2 + (d_big_h / sh) ** 2 + rt * (dc / sc) * (d_big_h / sh)))


def palette_metrics(hexlist: Iterable[str]) -> dict:
    """Return full-precision measured pair values; formatting belongs to the UI."""
    colors = ["#" + color.removeprefix("#").upper() for color in hexlist]
    labs = [lab(color) for color in colors]
    pairs = [{"a": colors[i], "b": colors[j], "deltaE00": delta_e2000(labs[i], labs[j])}
             for i, j in combinations(range(len(colors)), 2)]
    minimum = min((pair["deltaE00"] for pair in pairs), default=None)
    return {"palette": colors, "minDeltaE00": minimum, "pairwiseDeltaE00": pairs,
            "passesMinimum20": minimum is not None and minimum >= 20,
            "meetsStretch30": minimum is not None and minimum >= 30}


# Full-severity (1.0) Machado simulation on linear sRGB; not a diagnosis or a
# claim that the six colors remain distinguishable for every observer.
CVD_MATRICES = {
    "protanopia": np.array([[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]),
    "deuteranopia": np.array([[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]]),
    "tritanopia": np.array([[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]),
}


def simulate_vision(image: Image.Image, mode: str) -> Image.Image:
    """Preserve dimensions/alpha; produce grayscale or full-severity CVD review."""
    pixels = np.asarray(image.convert("RGBA")).copy()
    linear = linear_srgb(pixels[:, :, :3] / 255)
    if mode == "grayscale":
        y = linear @ np.array([0.2126729, 0.7151522, 0.0721750])
        converted = np.repeat(y[:, :, None], 3, axis=2)
    elif mode in CVD_MATRICES:
        converted = linear @ CVD_MATRICES[mode].T
    else:
        raise ValueError(f"Unknown vision mode: {mode}")
    pixels[:, :, :3] = np.rint(encoded_srgb(converted) * 255).astype(np.uint8)
    return Image.fromarray(pixels)

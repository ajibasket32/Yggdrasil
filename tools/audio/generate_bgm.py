"""Deterministic chiptune BGM generator for Yggdrasil Chronicles.

Synthesizes the six looping tracks under frontend/src/assets/audio/ from
note data — no samples, no AI, fully reproducible.

Usage:
    python tools/audio/generate_bgm.py
"""

from __future__ import annotations

import struct
import wave
from pathlib import Path

import numpy as np

SAMPLE_RATE = 22050
OUT_DIR = Path(__file__).resolve().parents[2] / "frontend" / "src" / "assets" / "audio"

# Note name -> semitone offset from A4 (440 Hz)
_NOTE_OFFSETS = {
    "C": -9, "C#": -8, "D": -7, "D#": -6, "E": -5, "F": -4,
    "F#": -3, "G": -2, "G#": -1, "A": 0, "A#": 1, "B": 2,
}


def freq(note: str) -> float:
    """'A4' -> 440.0; 'C#3' -> ..."""
    name, octave = note[:-1], int(note[-1])
    semitones = _NOTE_OFFSETS[name] + (octave - 4) * 12
    return 440.0 * (2.0 ** (semitones / 12.0))


def square(f: float, t: np.ndarray, duty: float = 0.5) -> np.ndarray:
    return np.where((t * f) % 1.0 < duty, 1.0, -1.0)


def triangle(f: float, t: np.ndarray) -> np.ndarray:
    return 2.0 * np.abs(2.0 * ((t * f) % 1.0) - 1.0) - 1.0


def noise(t: np.ndarray, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return rng.uniform(-1.0, 1.0, len(t))


def envelope(n: int, attack: float, release: float) -> np.ndarray:
    env = np.ones(n)
    a = max(1, int(n * attack))
    r = max(1, int(n * release))
    env[:a] = np.linspace(0.0, 1.0, a)
    env[-r:] *= np.linspace(1.0, 0.0, r)
    return env


def render_track(
    events: list[tuple[float, float, str | None, str, float]],
    total_beats: float,
    bpm: float,
) -> np.ndarray:
    """events: (start_beat, dur_beats, note or None for rest/noise, wave, gain)."""
    spb = 60.0 / bpm
    total = int(round(total_beats * spb * SAMPLE_RATE))
    out = np.zeros(total)
    for start_beat, dur_beats, note, wave_kind, gain in events:
        n = int(round(dur_beats * spb * SAMPLE_RATE))
        i0 = int(round(start_beat * spb * SAMPLE_RATE))
        if n <= 0 or i0 >= total:
            continue
        n = min(n, total - i0)
        t = np.arange(n) / SAMPLE_RATE
        if wave_kind == "noise":
            sig = noise(t, seed=i0 + n) * envelope(n, 0.01, 0.6)
        else:
            f = freq(note)
            if wave_kind == "square":
                sig = square(f, t, duty=0.5)
            elif wave_kind == "square25":
                sig = square(f, t, duty=0.25)
            else:
                sig = triangle(f, t)
            sig = sig * envelope(n, 0.02, 0.15)
        out[i0 : i0 + n] += sig * gain
    return out


def seq(notes: list[tuple[str | None, float]], wave_kind: str, gain: float,
        start: float = 0.0) -> list[tuple[float, float, str | None, str, float]]:
    """Turn (note, dur_beats) list into events; None = rest."""
    events = []
    beat = start
    for note, dur in notes:
        if note is not None:
            events.append((beat, dur, note, wave_kind, gain))
        beat += dur
    return events


def drums(pattern: str, beats_per_step: float, total_beats: float,
          gain: float) -> list[tuple[float, float, str | None, str, float]]:
    """pattern: 'x.x.' repeated across total_beats; x = noise hit."""
    events = []
    steps = int(total_beats / beats_per_step)
    for i in range(steps):
        if pattern[i % len(pattern)] == "x":
            events.append((i * beats_per_step, beats_per_step * 0.5, None, "noise", gain))
    return events


def write_wav(name: str, data: np.ndarray) -> None:
    peak = np.max(np.abs(data))
    if peak > 0:
        data = data / peak * 0.72
    pcm = (data * 32767.0).astype("<i2")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    path = OUT_DIR / f"{name}.wav"
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(pcm.tobytes())
    print(f"{path.name}: {path.stat().st_size // 1024} KiB, "
          f"{len(pcm) / SAMPLE_RATE:.1f}s")


def make_title() -> np.ndarray:
    bpm, total = 76, 32.0
    lead = seq([
        ("A4", 1.5), ("C5", 0.5), ("E5", 2.0), ("D5", 1.5), ("C5", 0.5), ("B4", 2.0),
        ("C5", 1.5), ("E5", 0.5), ("G5", 2.0), ("F5", 1.5), ("E5", 0.5), ("D5", 2.0),
        ("E5", 1.5), ("C5", 0.5), ("A4", 2.0), ("B4", 1.5), ("G4", 0.5), ("B4", 2.0),
        ("A4", 3.0), ("E4", 1.0), ("A4", 4.0),
    ], "triangle", 0.5)
    arp_notes = []
    for chord in [("A3", "C4", "E4"), ("F3", "A3", "C4"),
                  ("C4", "E4", "G4"), ("G3", "B3", "D4")] * 2:
        for _ in range(2):
            for n in chord:
                arp_notes.append((n, 2.0 / 3.0))
    arp = seq(arp_notes, "square25", 0.16)
    bass = seq([("A2", 4.0), ("F2", 4.0), ("C3", 4.0), ("G2", 4.0)] * 2, "triangle", 0.4)
    return render_track(lead + arp + bass, total, bpm)


def make_city() -> np.ndarray:
    bpm, total = 112, 32.0
    lead = seq([
        ("E5", 1.0), ("G5", 1.0), ("C5", 1.0), ("E5", 1.0),
        ("D5", 1.0), ("G5", 1.0), ("B4", 1.5), ("D5", 0.5),
        ("C5", 1.0), ("E5", 1.0), ("A4", 1.0), ("C5", 1.0),
        ("A4", 1.0), ("B4", 1.0), ("G4", 2.0),
        ("E5", 1.0), ("G5", 1.0), ("C5", 1.0), ("E5", 1.0),
        ("F5", 1.0), ("A5", 1.0), ("G5", 1.5), ("E5", 0.5),
        ("D5", 1.0), ("E5", 0.5), ("F5", 0.5), ("E5", 1.0), ("D5", 1.0),
        ("C5", 4.0),
    ], "square", 0.34)
    bass = seq([
        ("C3", 1.0), ("G3", 1.0), ("C3", 1.0), ("G3", 1.0),
        ("G2", 1.0), ("D3", 1.0), ("G2", 1.0), ("D3", 1.0),
        ("A2", 1.0), ("E3", 1.0), ("A2", 1.0), ("E3", 1.0),
        ("F2", 1.0), ("C3", 1.0), ("G2", 1.0), ("B2", 1.0),
    ] * 2, "triangle", 0.42)
    hats = drums("x.x.x.xx", 0.5, total, 0.05)
    return render_track(lead + bass + hats, total, bpm)


def make_interior() -> np.ndarray:
    bpm, total = 84, 32.0
    lead = seq([
        ("G4", 2.0), ("B4", 1.0), ("D5", 1.0), ("C5", 2.0), ("A4", 2.0),
        ("B4", 2.0), ("G4", 1.0), ("E4", 1.0), ("A4", 4.0),
        ("G4", 2.0), ("B4", 1.0), ("D5", 1.0), ("E5", 2.0), ("D5", 2.0),
        ("C5", 1.5), ("B4", 0.5), ("A4", 2.0), ("G4", 4.0),
    ], "triangle", 0.45)
    bass = seq([("G2", 4.0), ("C3", 4.0), ("E3", 4.0), ("D3", 4.0),
                ("G2", 4.0), ("C3", 4.0), ("D3", 4.0), ("G2", 4.0)],
               "triangle", 0.34)
    return render_track(lead + bass, total, bpm)


def make_outskirts() -> np.ndarray:
    bpm, total = 104, 32.0
    lead = seq([
        ("D5", 1.5), ("E5", 0.5), ("F5", 1.0), ("E5", 1.0),
        ("D5", 1.0), ("A4", 1.0), ("C5", 2.0),
        ("D5", 1.5), ("E5", 0.5), ("F5", 1.0), ("A5", 1.0),
        ("G5", 1.0), ("E5", 1.0), ("D5", 2.0),
        ("C5", 1.5), ("D5", 0.5), ("E5", 1.0), ("C5", 1.0),
        ("A4", 1.0), ("G4", 1.0), ("A4", 2.0),
        ("F4", 1.0), ("G4", 1.0), ("A4", 1.0), ("C5", 1.0), ("D5", 4.0),
    ], "square25", 0.32)
    bass = seq([
        ("D3", 1.0), ("A2", 1.0), ("D3", 1.0), ("A2", 1.0),
        ("A2", 1.0), ("E3", 1.0), ("A2", 1.0), ("E3", 1.0),
        ("C3", 1.0), ("G2", 1.0), ("C3", 1.0), ("G2", 1.0),
        ("F2", 1.0), ("C3", 1.0), ("D3", 1.0), ("A2", 1.0),
    ] * 2, "triangle", 0.42)
    hats = drums("x...x...", 0.5, total, 0.045)
    return render_track(lead + bass + hats, total, bpm)


def make_forest() -> np.ndarray:
    bpm, total = 92, 32.0
    lead = seq([
        ("E4", 2.0), ("G4", 1.0), ("B4", 1.0), ("A4", 2.0), ("F#4", 2.0),
        ("G4", 2.0), ("E4", 1.0), ("B3", 1.0), ("E4", 4.0),
        ("B4", 2.0), ("D5", 1.0), ("E5", 1.0), ("D5", 2.0), ("B4", 2.0),
        ("C5", 2.0), ("A4", 1.0), ("F#4", 1.0), ("B4", 4.0),
    ], "triangle", 0.42)
    arp_notes = []
    for chord in [("E3", "G3", "B3"), ("A3", "C4", "E4"),
                  ("G3", "B3", "D4"), ("B3", "D#4", "F#4")] * 2:
        for _ in range(2):
            for n in chord:
                arp_notes.append((n, 2.0 / 3.0))
    arp = seq(arp_notes, "square25", 0.12)
    bass = seq([("E2", 4.0), ("A2", 4.0), ("G2", 4.0), ("B2", 4.0)] * 2,
               "triangle", 0.36)
    return render_track(lead + arp + bass, total, bpm)


def make_battle() -> np.ndarray:
    bpm, total = 152, 32.0
    riff = [
        ("A4", 0.5), ("A4", 0.5), ("C5", 0.5), ("A4", 0.5),
        ("D5", 0.5), ("C5", 0.5), ("E5", 1.0),
        ("A4", 0.5), ("A4", 0.5), ("C5", 0.5), ("E5", 0.5),
        ("G5", 0.5), ("E5", 0.5), ("D5", 1.0),
    ]
    lead = seq(riff + [
        ("F5", 0.5), ("E5", 0.5), ("D5", 0.5), ("C5", 0.5),
        ("B4", 0.5), ("C5", 0.5), ("D5", 1.0),
        ("E5", 0.5), ("D5", 0.5), ("C5", 0.5), ("B4", 0.5),
        ("A4", 1.5), ("E4", 0.5),
    ] + riff + [
        ("F5", 0.5), ("G5", 0.5), ("A5", 0.5), ("G5", 0.5),
        ("F5", 0.5), ("E5", 0.5), ("D5", 1.0),
        ("C5", 0.5), ("D5", 0.5), ("E5", 0.5), ("G5", 0.5), ("A5", 2.0),
    ], "square", 0.3)
    bass_bar_a = [("A2", 0.5), ("A2", 0.5), ("A3", 0.5), ("A2", 0.5)]
    bass_bar_f = [("F2", 0.5), ("F2", 0.5), ("F3", 0.5), ("F2", 0.5)]
    bass_bar_g = [("G2", 0.5), ("G2", 0.5), ("G3", 0.5), ("G2", 0.5)]
    bass_bar_e = [("E2", 0.5), ("E2", 0.5), ("E3", 0.5), ("E2", 0.5)]
    bass = seq(
        (bass_bar_a * 2 + bass_bar_f + bass_bar_g
         + bass_bar_a * 2 + bass_bar_f + bass_bar_e) * 2,
        "triangle", 0.46)
    kicks = drums("x..x..x.", 0.5, total, 0.1)
    hats = drums(".x.x.x.x", 0.5, total, 0.04)
    return render_track(lead + bass + kicks + hats, total, bpm)


def main() -> None:
    write_wav("title", make_title())
    write_wav("city", make_city())
    write_wav("interior", make_interior())
    write_wav("outskirts", make_outskirts())
    write_wav("forest", make_forest())
    write_wav("battle", make_battle())


if __name__ == "__main__":
    main()

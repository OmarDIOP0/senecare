"""Discreet sound effects made from scratch: « tap » (soft click of a finger on glass) and « ding » (two-tone bell,
request sent / five stars). 44.1 kHz mono WAV. Usage: python make_sfx.py out_dir"""
import sys
import wave
from pathlib import Path

import numpy as np

RATE = 44100
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)


def write(name, signal):
    signal = signal / np.max(np.abs(signal)) * 0.7
    with wave.open(str(out / name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((signal * 32767).astype("<i2").tobytes())


t = np.arange(int(0.09 * RATE)) / RATE
noise = np.random.default_rng(3).standard_normal(len(t))
tap = (0.6 * np.sin(2 * np.pi * 2400 * t) + 0.4 * noise) * np.exp(-t * 90) + 0.5 * np.sin(2 * np.pi * 180 * t) * np.exp(-t * 60)
write("tap.wav", tap)

t = np.arange(int(1.2 * RATE)) / RATE
ding = np.sin(2 * np.pi * 1318.5 * t) * np.exp(-t * 4) + 0.6 * np.sin(2 * np.pi * 1975.5 * np.maximum(0, t - 0.09)) * np.exp(-np.maximum(0, t - 0.09) * 4) * (t > 0.09)
ding *= 1 - np.exp(-t * 400)
write("ding.wav", ding)
print("sfx:", out)

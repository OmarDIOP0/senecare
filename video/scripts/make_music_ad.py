"""Ad music made from scratch (no licence to clear): light, positive amapiano feel at 110 bpm — warm keys
(Dm9 · G13 · Cmaj9 · Am9), the signature « log drum » (gliding low bass), shaker, soft kick and rim. The hook is
sparse (keys and shaker), the groove comes in with the promise, a short riser leads into the call to action, which
gets an extra keys layer. 44.1 kHz stereo WAV.
Usage: python make_music_ad.py out.wav seconds groove_start cta_start"""
import sys
import wave

import numpy as np

RATE = 44100
out = sys.argv[1]
seconds, groove_at, cta_at = (float(x) for x in sys.argv[2:5])
n = int(RATE * seconds)
t = np.arange(n) / RATE
beat = 60 / 110
bar = beat * 4
step = beat / 4  # sixteenth
rng = np.random.default_rng(7)
left = np.zeros(n)
right = np.zeros(n)


def hz(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def add(start, signal, gain_l, gain_r):
    i = int(start * RATE)
    if i < 0:
        signal, i = signal[-i:], 0
    if i >= n or len(signal) == 0:
        return
    j = min(n, i + len(signal))
    left[i:j] += signal[: j - i] * gain_l
    right[i:j] += signal[: j - i] * gain_r


chords = [
    [50, 53, 57, 60, 64],  # Dm9
    [43, 53, 59, 64, 65],  # G13
    [48, 52, 55, 59, 62],  # Cmaj9
    [45, 48, 55, 59, 60],  # Am9
]
roots = [38, 43, 36, 45]

# Keys: soft electric-piano chords on the off-beats (amapiano « stabs »), a long pad underneath.
for k in range(int(seconds / bar) + 1):
    chord = chords[k % 4]
    start = k * bar
    pad_len = bar + 0.5
    lt = np.arange(int(pad_len * RATE)) / RATE
    env = np.clip(np.minimum(lt / 0.8, (pad_len - lt) / 0.6), 0, 1)
    pad = sum(np.sin(2 * np.pi * hz(m) * lt) for m in chord) * env * 0.022
    add(start - 0.25, pad, 1, 1)
    for off in [0.5, 1.5, 2.5, 3.25, 3.75] if start >= groove_at else [0.5, 2.5]:
        lt = np.arange(int(0.6 * RATE)) / RATE
        env = (1 - np.exp(-lt * 200)) * np.exp(-lt * 6)
        trem = 1 + 0.15 * np.sin(2 * np.pi * 5 * lt)
        stab = sum(np.sin(2 * np.pi * hz(m + 12) * lt) + 0.3 * np.sin(2 * np.pi * hz(m + 24) * lt) for m in chord) * env * trem * 0.03
        extra = 1.35 if start >= cta_at else 1
        add(start + off * beat, stab * extra, 0.9, 1.1)

# Groove (from the promise on).
for i in range(int(seconds / step)):
    at = i * step
    pos = i % 16
    k = int(at / bar) % 4
    in_groove = at >= groove_at
    # Shaker: every sixteenth, accented off-beats (also in the hook, softer).
    lt = np.arange(int(0.07 * RATE)) / RATE
    noise = rng.standard_normal(len(lt))
    noise = noise - np.convolve(noise, np.ones(4) / 4, mode="same")  # keep the highs
    shake = noise * np.exp(-lt * 70) * (0.05 if pos % 4 == 2 else 0.025) * (1 if in_groove else 0.6)
    add(at, shake, 0.7 if pos % 2 else 1.1, 1.1 if pos % 2 else 0.7)
    if not in_groove:
        continue
    # Soft kick on every beat.
    if pos % 4 == 0:
        lt = np.arange(int(0.35 * RATE)) / RATE
        f = 52 + 70 * np.exp(-lt * 30)
        kick = np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-lt * 9) * 0.32
        add(at, kick, 1, 1)
    # Rim on 2 and 4.
    if pos in (4, 12):
        lt = np.arange(int(0.08 * RATE)) / RATE
        rim = (np.sin(2 * np.pi * 1700 * lt) + 0.6 * rng.standard_normal(len(lt))) * np.exp(-lt * 60) * 0.07
        add(at, rim, 1.05, 0.95)
    # Log drum: syncopated gliding bass notes on the chord root.
    if pos in (0, 3, 6, 10, 11, 14):
        note = roots[k] + (12 if pos in (11,) else 0) + (7 if pos == 14 else 0)
        lt = np.arange(int(0.42 * RATE)) / RATE
        f = hz(note) * (1 + 0.6 * np.exp(-lt * 28))
        body = np.sin(2 * np.pi * np.cumsum(f) / RATE)
        body = np.tanh(body * 1.8) * np.exp(-lt * 7) * (1 - np.exp(-lt * 300)) * 0.2
        add(at, body, 1, 1)

# Riser into the call to action: noise sweeping up, over one bar.
rise = bar
start = cta_at - rise
if start > 0:
    lt = np.arange(int(rise * RATE)) / RATE
    noise = rng.standard_normal(len(lt))
    noise = noise - np.convolve(noise, np.ones(8) / 8, mode="same")
    env = (lt / rise) ** 2
    add(start, noise * env * 0.08, 1, 1)

# Gentle low-pass, fade in / out, peak at −3 dBFS.
kernel = np.ones(4) / 4
left = np.convolve(left, kernel, mode="same")
right = np.convolve(right, kernel, mode="same")
fade = np.clip(np.minimum(t / 0.3, (seconds - t) / 1.5), 0, 1)
stereo = np.stack([left * fade, right * fade], axis=1)
stereo /= np.max(np.abs(stereo)) / 0.707
with wave.open(out, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(RATE)
    w.writeframes((stereo * 32767).astype("<i2").tobytes())
print("music:", out)

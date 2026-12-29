# موسيقى خلفية هادية (pad) 260 ثانية، خفيفة تحت الصوت: python3 -I music.py out.wav
import sys, numpy as np, wave
sr = 48000; T = 260
t = np.arange(int(sr * T)) / sr
chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]  # Am F C G
f = lambda m: 440 * 2 ** ((m - 69) / 12)
out = np.zeros_like(t); L = 8.0
for k in range(int(T / L) + 1):
    c = chords[k % 4]; s0 = int(k * L * sr); s1 = min(int((k + 1) * L * sr) + sr, len(t))
    if s0 >= len(t): break
    tt = t[s0:s1] - k * L
    env = np.clip(tt / 2.5, 0, 1) * np.clip((L + 1 - tt) / 2.5, 0, 1)
    for m in c + [c[0] - 12]:
        out[s0:s1] += env * (np.sin(2 * np.pi * f(m) * tt) + 0.25 * np.sin(4 * np.pi * f(m) * tt) + 0.1 * np.sin(6 * np.pi * f(m) * tt + 1))
# أجراس خفيفة
for k in range(int(T / 2)):
    n0 = int(k * 2 * sr); m = chords[(k // 4) % 4][k % 3] + 12
    tt = t[n0:n0 + sr * 2] - k * 2
    out[n0:n0 + len(tt)] += 0.35 * np.exp(-tt * 2.5) * np.sin(2 * np.pi * f(m) * tt)
out = out / np.abs(out).max() * 0.06   # تقريباً -24 dB
fade = np.ones_like(out); fade[-sr * 3:] = np.linspace(1, 0, sr * 3); out *= fade
pcm = (np.stack([out, out], 1) * 32767).astype(np.int16)
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes())

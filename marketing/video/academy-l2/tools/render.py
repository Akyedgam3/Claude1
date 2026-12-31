# يجمّع حلقة: لقطات حقيقية + كاميرا بتقرّب عالعنصر + تأشيرة + مؤشر + ترجمة + صوت + موسيقى
# python3 -I render.py <epdir> <ep> [--from s --to s --scale 0.5 --out file --fps 25]
import sys, json, math, pathlib, subprocess, argparse
import numpy as np, cv2

ap = argparse.ArgumentParser()
ap.add_argument('epdir'); ap.add_argument('ep')
ap.add_argument('--from', dest='t0', type=float, default=None); ap.add_argument('--to', dest='t1', type=float, default=None)
ap.add_argument('--scale', type=float, default=1.0); ap.add_argument('--fps', type=float, default=25)
ap.add_argument('--out', default=None); ap.add_argument('--sheet', default=None)
a = ap.parse_args()
D = pathlib.Path(a.epdir); ROOT = D.parent
FW, FH = 1920, 1080
SX, SY, SW, SH = 192, 34, 1536, 864          # مكان الشاشة بالإطار
LEAD, TAIL = 1.6, 3.0                         # كرت العنوان قبل الصوت، والنهاية بعده
lines = json.loads((ROOT / 'vo' / f'{a.ep}.lines.json').read_text(encoding='utf-8'))
plan = json.loads((D / 'plan.json').read_text(encoding='utf-8'))
boxes = json.loads((D / 'shots' / 'boxes.json').read_text(encoding='utf-8'))
VO = ROOT / 'vo' / f'{a.ep}.mp3'
dur_vo = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(VO)], capture_output=True, text=True).stdout)
TOTAL = LEAD + dur_vo + TAIL

def lt(x):
    """رقم سطر (ممكن كسر) ← وقت بالفيديو"""
    i = int(math.floor(x)); f = x - i
    if i >= len(lines): return LEAD + dur_vo
    l = lines[i]
    return LEAD + l['s'] + (l['e'] - l['s']) * f

# ── الخطّة: مقاطع بزمن ──
segs = []
for k, p in enumerate(plan):
    t = 0.0 if k == 0 else lt(p['at'])
    segs.append({**p, 't': t})
for k, s in enumerate(segs):
    s['end'] = segs[k + 1]['t'] if k + 1 < len(segs) else TOTAL

_img = {}
def img(path, alpha=False):
    if path not in _img:
        im = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
        if im is None: raise SystemExit(f'missing {path}')
        if not alpha and im.shape[2] == 4: im = im[:, :, :3]
        _img[path] = im
    return _img[path]

def cam_for(s):
    """مستطيل الكاميرا (cx, cy, w) بإحداثيات اللقطة 1600×900"""
    if s.get('cam'): return tuple(s['cam'])
    f = s.get('focus')
    if not f: return (800, 450, 1600)
    x, y, w, h = boxes[s['shot']][f]
    z = s.get('zoom', 2.4)
    cw = max(w * z, h * z * 16 / 9, s.get('minw', 1000)); cw = min(cw, 1600)
    ch = cw * 9 / 16
    cx = min(max(x + w / 2, cw / 2), 1600 - cw / 2); cy = min(max(y + h / 2, ch / 2), 900 - ch / 2)
    return (cx, cy, cw)

ease = lambda u: 0.5 - 0.5 * math.cos(math.pi * min(max(u, 0), 1))

def camera_at(k, t):
    s = segs[k]; c = cam_for(s)
    if k > 0 and segs[k - 1].get('shot') == s.get('shot') and not s.get('card') and not segs[k-1].get('card'):
        p = cam_for(segs[k - 1]); u = ease((t - s['t']) / 0.8)
        return tuple(p[i] + (c[i] - p[i]) * u for i in range(3))
    # حركة خفيفة داخل نفس المقطع (دفع بطيء)
    u = min((t - s['t']) / max(s['end'] - s['t'], 1), 1)
    return (c[0], c[1], c[2] * (1 - 0.03 * u))

def screen_frame(k, t):
    s = segs[k]
    shot = img(D / 'shots' / f"{s['shot']}.png")
    cx, cy, cw = camera_at(k, t); ch = cw * 9 / 16
    sc = SW / cw
    M = np.float32([[sc, 0, -(cx - cw / 2) * sc], [0, sc, -(cy - ch / 2) * sc]])
    out = cv2.warpAffine(shot, M, (SW, SH), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    f = s.get('focus')
    if f and not s.get('nohl'):
        x, y, w, h = boxes[s['shot']][f]
        u = ease((t - s['t'] - 0.35) / 0.35)
        if u > 0:
            pad = 8 / sc + 4
            x0, y0 = int((x - pad - (cx - cw / 2)) * sc), int((y - pad - (cy - ch / 2)) * sc)
            x1, y1 = int((x + w + pad - (cx - cw / 2)) * sc), int((y + h + pad - (cy - ch / 2)) * sc)
            dim = out.copy(); dim = (dim * 0.62).astype(np.uint8)
            mask = np.zeros(out.shape[:2], np.uint8); cv2.rectangle(mask, (x0, y0), (x1, y1), 255, -1)
            mixed = np.where(mask[:, :, None] == 255, out, dim)
            out = cv2.addWeighted(mixed, u, out, 1 - u, 0)
            col = (11, 158, 245)
            cv2.rectangle(out, (x0, y0), (x1, y1), col, 5, cv2.LINE_AA)
    return out, (cx, cy, cw, sc)

CURSOR = None
def cursor_img():
    global CURSOR
    if CURSOR is None:
        c = np.zeros((44, 32, 4), np.uint8)
        pts = np.array([[2, 2], [2, 34], [10, 26], [16, 40], [22, 37], [16, 24], [28, 24]], np.int32)
        cv2.fillPoly(c, [pts], (255, 255, 255, 255), cv2.LINE_AA); cv2.polylines(c, [pts], True, (20, 20, 20, 255), 2, cv2.LINE_AA)
        CURSOR = c
    return CURSOR

def paste(dst, src, x, y, alpha=1.0):
    h, w = src.shape[:2]
    x0, y0 = max(x, 0), max(y, 0); x1, y1 = min(x + w, dst.shape[1]), min(y + h, dst.shape[0])
    if x1 <= x0 or y1 <= y0: return
    s = src[y0 - y:y1 - y, x0 - x:x1 - x]
    if s.shape[2] == 4:
        al = s[:, :, 3:4].astype(np.float32) / 255 * alpha
        dst[y0:y1, x0:x1] = (s[:, :, :3] * al + dst[y0:y1, x0:x1] * (1 - al)).astype(np.uint8)
    else:
        dst[y0:y1, x0:x1] = (s * alpha + dst[y0:y1, x0:x1] * (1 - alpha)).astype(np.uint8)

BG = None
def background():
    global BG
    if BG is None:
        yy, xx = np.mgrid[0:FH, 0:FW].astype(np.float32)
        g = np.clip(1 - np.hypot((xx - 1500) / 1800, (yy + 100) / 1300), 0, 1)[:, :, None]
        dark = np.array([41, 47, 10], np.float32); light = np.array([92, 110, 29], np.float32)
        BG = (dark + (light - dark) * g).astype(np.uint8)
        # ظل وإطار الشاشة
        sh = np.zeros((FH, FW), np.float32); cv2.rectangle(sh, (SX, SY + 10), (SX + SW, SY + SH + 10), 1, -1)
        sh = cv2.GaussianBlur(sh, (0, 0), 18)[:, :, None]
        BG = (BG * (1 - 0.5 * sh)).astype(np.uint8)
        tag = img(D / 'ov' / 'tag.png', True); paste(BG, tag, 40, FH - tag.shape[0] - 26)
    return BG.copy()

def seg_index(t):
    for k, s in enumerate(segs):
        if s['t'] <= t < s['end']: return k
    return len(segs) - 1

def sub_at(t):
    v = t - LEAD
    for l in lines:
        if l['s'] <= v < l['e']: return l['i']
    return None

def layer(k, t):
    """إطار كامل لمقطع k"""
    s = segs[k]
    if s.get('card'):
        fr = img(D / 'ov' / f"card-{s['card']}.png").copy()
        return fr, None
    fr = background()
    scr, cam = screen_frame(k, t)
    fr[SY:SY + SH, SX:SX + SW] = scr
    # المؤشر: بيتحرّك من مكانه للعنصر وبيكبس
    f = s.get('focus')
    if f and s.get('click', True) and not s.get('nocursor'):
        x, y, w, h = boxes[s['shot']][f]
        cx, cy, cw, sc = cam; ch = cw * 9 / 16
        tx, ty = SX + (x + w * 0.5 - (cx - cw / 2)) * sc, SY + (y + h * 0.55 - (cy - ch / 2)) * sc
        u = ease((t - s['t'] - 0.15) / 0.7)
        sx_, sy_ = SX + SW * 0.55, SY + SH * 0.9
        px, py = sx_ + (tx - sx_) * u, sy_ + (ty - sy_) * u
        ct = t - s['t'] - 0.9
        if 0 < ct < 0.45:
            r = int(14 + 50 * ct); al = 1 - ct / 0.45
            ov = fr.copy(); cv2.circle(ov, (int(tx), int(ty)), r, (11, 158, 245), 4, cv2.LINE_AA)
            fr = cv2.addWeighted(ov, al, fr, 1 - al, 0)
        paste(fr, cursor_img(), int(px) - 2, int(py) - 2)
    return fr, cam

def frame(t):
    k = seg_index(t); s = segs[k]
    fr, _ = layer(k, t)
    # انتقال: مزج مع المقطع اللي قبل إذا تغيّرت اللقطة
    if k > 0:
        p = segs[k - 1]
        if p.get('shot') != s.get('shot') or p.get('card') != s.get('card'):
            u = (t - s['t']) / 0.4
            if u < 1:
                prev, _ = layer(k - 1, t)
                fr = cv2.addWeighted(fr, ease(u), prev, 1 - ease(u), 0)
    if not s.get('card'):
        i = sub_at(t)
        if i is not None:
            sub = img(D / 'ov' / f'sub{i:03d}.png', True)
            l = lines[i]; v = t - LEAD
            al = min(1, (v - l['s']) / 0.2, (l['e'] - v) / 0.2)
            paste(fr, sub, (FW - sub.shape[1]) // 2, FH - sub.shape[0] - 6 + 4, max(al, 0))
    return fr

t0 = a.t0 or 0.0; t1 = min(a.t1 or TOTAL, TOTAL)
fps = a.fps; ow, oh = int(FW * a.scale) // 2 * 2, int(FH * a.scale) // 2 * 2
if a.sheet:
    ts = np.arange(t0, t1, 1.0 / fps); tiles = []
    for t in ts:
        fr = cv2.resize(frame(t), (ow, oh), interpolation=cv2.INTER_AREA)
        cv2.putText(fr, f'{t:.1f}', (8, oh - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
        tiles.append(fr)
    cols = min(6, len(tiles)); rows = math.ceil(len(tiles) / cols)
    while len(tiles) < rows * cols: tiles.append(np.zeros_like(tiles[0]))
    sheet = np.vstack([np.hstack(tiles[r * cols:(r + 1) * cols]) for r in range(rows)])
    cv2.imwrite(a.sheet, sheet); print('sheet', a.sheet); sys.exit()

out = a.out or str(D / f'{a.ep}.mp4')
music = D.parent / 'music.wav'
cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{ow}x{oh}', '-r', str(int(fps)), '-i', '-',
       '-ss', str(max(0, t0 - LEAD)), '-i', str(VO)]
filt = f'[1:a]adelay={int(max(0, LEAD - t0) * 1000)}|{int(max(0, LEAD - t0) * 1000)},apad[vo]'
if music.exists():
    cmd += ['-ss', str(t0), '-i', str(music)]
    filt += ';[2:a]volume=1.0[m];[vo][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5[a]'
else:
    filt += ';[vo]loudnorm=I=-16:TP=-1.5[a]'
cmd += ['-filter_complex', filt, '-map', '0:v', '-map', '[a]', '-t', str(t1 - t0),
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-tune', 'stillimage',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-movflags', '+faststart', out]
pr = subprocess.Popen(cmd, stdin=subprocess.PIPE)
n = int((t1 - t0) * fps)
for j in range(n):
    fr = frame(t0 + j / fps)
    if a.scale != 1: fr = cv2.resize(fr, (ow, oh), interpolation=cv2.INTER_AREA)
    pr.stdin.write(fr.tobytes())
    if j % (fps * 20) == 0: print(f'  {a.ep} {j / fps:.0f}s / {n / fps:.0f}s', flush=True)
pr.stdin.close(); pr.wait()
print('done', out)

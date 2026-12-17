# بيركّب صور جهاز الكاشير بدون انعكاسات: شاشة رئيسية مرسومة + لقطة نقطة البيع، والقاعدة من الصورة.
# python3 marketing/pos-device/compose.py  (بعد rembg على src/p*.jpg و capture-pos.mts)
from PIL import Image, ImageDraw, ImageFilter
import numpy as np, cv2, os
D = os.path.dirname(os.path.abspath(__file__))
S, O = D + '/src/', D + '/out/'

def rr(size, r, fill):
    im = Image.new('RGBA', size, (0, 0, 0, 0)); ImageDraw.Draw(im).rounded_rectangle([0, 0, size[0]-1, size[1]-1], r, fill=fill); return im

def sheen(w, h):
    # لمعة زجاج نظيفة بدل الانعكاس الحقيقي
    a = np.zeros((h, w), np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    a += np.clip(1 - np.abs((xx / w) * 0.9 + (yy / h) * 0.55 - 0.42) / 0.16, 0, 1) * 30
    a += (1 - yy / h) * 14
    im = Image.new('RGBA', (w, h), (255, 255, 255, 0)); im.putalpha(Image.fromarray(a.clip(0, 255).astype(np.uint8))); return im

# ---------- الواجهة الأمامية ----------
p1 = Image.open(S + 'p1-cut.png')
MW, MH = 1900, 1150
mon = Image.new('RGBA', (MW + 40, MH + 60), (0, 0, 0, 0))
shadow = rr((MW, MH), 40, (0, 0, 0, 120)).filter(ImageFilter.GaussianBlur(18))
mon.alpha_composite(shadow, (20, 35))
mon.alpha_composite(rr((MW, MH), 40, (150, 152, 156, 255)), (20, 20))          # الإطار الفضي
mon.alpha_composite(rr((MW - 12, MH - 12), 35, (18, 19, 22, 255)), (26, 26))    # الحافة السودا
sw, sh = MW - 150, int((MW - 150) * 9 / 16)
shot = Image.open(D + '/shots/pos.png').convert('RGBA').resize((sw, sh), Image.LANCZOS)
sx, sy = 20 + 75, 20 + (MH - sh) // 2
mon.alpha_composite(shot, (sx, sy))
mon.alpha_composite(sheen(sw, sh), (sx, sy))
# القاعدة والطابعة من الصورة (تحت الشاشة)
base = p1.crop((560, 1340, 1270, 1870))
W = mon.width; H = mon.height + base.height - 30
front = Image.new('RGBA', (W, H), (0, 0, 0, 0))
cx = W // 2
front.alpha_composite(base, (cx - base.width // 2 + 10, mon.height - 40))
front.alpha_composite(mon, (0, 0))
front = front.crop(front.getbbox()); front.save(O + 'front.png'); print('front', front.size)

# ---------- الخلفية: شاشة الأرقام للزبون ----------
p3 = Image.open(S + 'p3.jpg').convert('RGBA')
cut3 = np.array(Image.open(S + 'p3-cut.png'))[:, :, 3].copy()
quad = np.float32([[336, 504], [1590, 524], [1564, 1184], [344, 1170]])
mask = np.zeros(cut3.shape, np.uint8)
mask[1176:, :] = cut3[1176:, :]                       # القاعدة بس من rembg
cv2.fillConvexPoly(mask, quad.astype(np.int32), 255)  # والشاشة كلها
# وجه الشاشة الجديد: زجاج غامق + أرقام LED
FW, FH = 1250, 670
face = Image.new('RGBA', (FW, FH), (14, 16, 18, 255))
d = ImageDraw.Draw(face)
SEG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'}
def seg(x, y, w, h, t, on, col):
    off = (40, 46, 44)
    P = {'a': [(x+t, y), (x+w-t, y), (x+w-2*t, y+t), (x+2*t, y+t)],
         'd': [(x+2*t, y+h-t), (x+w-2*t, y+h-t), (x+w-t, y+h), (x+t, y+h)],
         'g': [(x+t, y+h/2), (x+2*t, y+h/2-t/2), (x+w-2*t, y+h/2-t/2), (x+w-t, y+h/2), (x+w-2*t, y+h/2+t/2), (x+2*t, y+h/2+t/2)],
         'f': [(x, y+t), (x+t, y+2*t), (x+t, y+h/2-t), (x, y+h/2-t/2)],
         'b': [(x+w, y+t), (x+w, y+h/2-t/2), (x+w-t, y+h/2-t), (x+w-t, y+2*t)],
         'e': [(x, y+h/2+t/2), (x+t, y+h/2+t), (x+t, y+h-2*t), (x, y+h-t)],
         'c': [(x+w-t, y+h/2+t), (x+w, y+h/2+t/2), (x+w, y+h-t), (x+w-t, y+h-2*t)]}
    for k, pts in P.items(): d.polygon(pts, fill=col if k in on else off)
text = '  12700.00'   # 8 خانات، النقطة على خانة
digits = []
for ch in text:
    if ch == '.': digits[-1] = (digits[-1][0], True)
    else: digits.append((ch, False))
digits = digits[-8:]
green = (255, 138, 20)  # برتقالي متل الجهاز الحقيقي
dw, dh, gap, t = 118, 230, 22, 20
x0 = (FW - (8 * dw + 7 * gap)) // 2; y0 = 250
layer = Image.new('RGBA', (FW, FH), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
for i, (ch, dot) in enumerate(digits):
    x = x0 + i * (dw + gap)
    seg(x, y0, dw, dh, t, SEG.get(ch, ''), green)
    d.ellipse([x + dw + 2, y0 + dh - 22, x + dw + 22, y0 + dh - 2], fill=green if dot else (40, 46, 44))
glow = layer.filter(ImageFilter.GaussianBlur(14))
face.alpha_composite(glow); face.alpha_composite(layer)
d = ImageDraw.Draw(face)
for i, lab in enumerate(['PRICE', 'TOTAL', 'COLLECT', 'CHANGE']):
    lx = 170 + i * 250
    d.polygon([(lx, 130), (lx + 26, 160), (lx, 190)], fill=green if lab == 'TOTAL' else (40, 46, 44))
    from PIL import ImageFont
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 34)
    d.text((lx + 40, 140), lab, font=f, fill=(200, 210, 205) if lab == 'TOTAL' else (90, 96, 94))
face.alpha_composite(sheen(FW, FH))
# إطار فضي حول الوجه
full = Image.new('RGBA', (FW + 30, FH + 30), (0, 0, 0, 0))
full.alpha_composite(rr((FW + 30, FH + 30), 34, (165, 168, 172, 255)))
full.alpha_composite(face, (15, 15))
fm = Image.new('L', full.size, 0); ImageDraw.Draw(fm).rounded_rectangle([0, 0, full.width - 1, full.height - 1], 34, fill=255)
full.putalpha(fm)
src = np.float32([[0, 0], [full.width, 0], [full.width, full.height], [0, full.height]])
M = cv2.getPerspectiveTransform(src, quad)
warped = cv2.warpPerspective(np.array(full), M, (p3.width, p3.height), flags=cv2.INTER_LANCZOS4)
mask[mask < 40] = 0
img = np.array(p3); img[:, :, 3] = mask
back = Image.fromarray(img)
back.alpha_composite(Image.fromarray(warped))
back = back.crop(back.getbbox()); back.save(O + 'back.png'); print('back', back.size)

# ---------- الجنب ومنافذ التوصيل ----------
side = np.array(Image.open(S + 'p2-cut.png')); side[side[:, :, 3] < 40, 3] = 0
side = Image.fromarray(side); side = side.crop(side.getbbox()); side.save(O + 'side.png'); print('side', side.size)
p4 = Image.open(S + 'p4.jpg'); ports = p4.crop((210, 500, 1270, 760)); ports.save(O + 'ports.jpg', quality=92); print('ports', ports.size)

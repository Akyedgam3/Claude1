// إعلان وزن — أسلوب «سلس»: كاميرا وحدة ناعمة (2.5D)، خلفية فاتحة، وعناصر البرنامج الحقيقية بتطلع من الشاشة.
// window.render(t) حتمي: كل فريم بيتحدد من t بس.
(() => {
  'use strict';
  const W = 1080, H = 1920, F = 1400;
  const world = document.getElementById('world'), hud = document.getElementById('hud'), bg = document.getElementById('bg');
  const wipe = document.getElementById('wipe'), wipeFg = document.getElementById('wipeFg'), fadeEl = document.getElementById('fade');
  const BOX = window.BOX, SZ = window.IMGSZ;
  window.DURATION = 54.0;

  // ───────── أدوات ─────────
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const eo3 = (x) => 1 - Math.pow(1 - x, 3);
  const eo4 = (x) => 1 - Math.pow(1 - x, 4);
  const ei3 = (x) => x * x * x;
  const eio = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const eioS = (x) => (x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2);
  /** نابض ناعم: بيوصل 1 مع ارتداد خفيف (x بالثواني) */
  const spring = (x, damp = 7, freq = 10) => (x <= 0 ? 0 : 1 - Math.exp(-damp * x) * Math.cos(freq * x));
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function track(keys) {
    return (t) => {
      if (t <= keys[0][0]) return keys[0][1];
      for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, v0] = keys[i - 1], [t1, v1, e] = keys[i]; const p = (t - t0) / (t1 - t0); return v0 + (v1 - v0) * (e ? e(p) : p); }
      return keys[keys.length - 1][1];
    };
  }
  const pending = [];
  function img(name) { const im = new Image(); im.src = `shots/${name}.png`; pending.push(im.decode().catch(() => {})); return im; }

  // ───────── الكاميرا والعناصر ─────────
  const cam = { x: 0, y: 0, z: -F, tiltY: 0, tiltX: 0, roll: 0, focus: F, dofK: 13 };
  const nodes = [];
  class Node {
    constructor(el, w, h, o = {}) {
      this.el = el; this.x = o.x || 0; this.y = o.y || 0; this.z = o.z || 0; this.k = o.k ?? 1;
      this.rot = o.rot || 0; this.ry = 0; this.rx = 0; this.op = 1; this.blur = 0; this.dof = !!o.dof; this.vis = true; this.zi = o.zi || 0;
      el.classList.add('w'); this.size(w, h); if (!el.parentNode) world.appendChild(el); nodes.push(this);
    }
    size(w, h) { this.w = w; this.h = h; const s = this.el.style; s.width = w + 'px'; s.height = h + 'px'; s.marginLeft = -w / 2 + 'px'; s.marginTop = -h / 2 + 'px'; }
    apply() {
      const s = this.el.style;
      if (!this.vis || this.op <= 0.004) { s.display = 'none'; return; }
      const d = this.z - cam.z; if (d < 140) { s.display = 'none'; return; }
      const sc = F / d, sx = W / 2 + (this.x - cam.x) * sc, sy = H / 2 + (this.y - cam.y) * sc;
      const half = Math.hypot(this.w, this.h) * this.k * sc * 0.5 + 90;
      if (sx < -half || sx > W + half || sy < -half || sy > H + half) { s.display = 'none'; return; }
      let op = this.op; if (d < 560) op *= smooth(220, 560, d);
      let blur = this.blur; if (this.dof) blur += Math.min(18, (Math.abs(d - cam.focus) / d) * cam.dofK);
      s.display = 'block'; s.opacity = op.toFixed(3); s.zIndex = String(Math.round(50000 - d) + this.zi);
      const tilt = this.ry || this.rx ? ` perspective(2400px) rotateY(${this.ry.toFixed(3)}deg) rotateX(${this.rx.toFixed(3)}deg)` : '';
      s.transform = `translate(${sx.toFixed(2)}px,${sy.toFixed(2)}px)${tilt} rotate(${this.rot.toFixed(3)}deg) scale(${(sc * this.k).toFixed(5)})`;
      s.filter = blur > 0.35 ? `blur(${blur.toFixed(2)}px)` : 'none';
    }
  }

  /** قصاصة من لقطة حقيقية (box بإحداثيات CSS للصورة بعرض 390) */
  function cropEl(name, box, o = {}) {
    const [iw, ih] = SZ[name]; const ch = ih * (390 / iw);
    const el = document.createElement('div'); el.className = 'crop' + (o.cls ? ' ' + o.cls : '');
    el.style.borderRadius = (o.r ?? box.r ?? 0) + 'px';
    const im = img(name); im.style.width = '390px'; im.style.height = ch + 'px'; im.style.left = -box.x + 'px'; im.style.top = -(box.y + (o.offY || 0)) + 'px';
    el.appendChild(im); el._img = im; return el;
  }

  // ───────── النصوص ─────────
  function mkWords(parent, words) {
    const out = [];
    words.forEach(([txt, tm, f], i) => {
      const sp = document.createElement('span'); sp.className = 'wd' + (f && f.hl ? ' hl' : '');
      if (f && f.hl) sp.innerHTML = `<i></i><b>${txt}</b>`; else sp.textContent = txt;
      sp._t = tm; sp._f = f || {}; parent.appendChild(sp);
      if (i < words.length - 1) parent.appendChild(document.createTextNode(' '));
      out.push(sp);
    });
    return out;
  }
  function animWords(spans, t, lightOnDark) {
    for (const sp of spans) {
      const p = seg(t, sp._t - 0.1, sp._t + 0.38), e = eo4(p);
      sp.style.opacity = e.toFixed(3);
      sp.style.transform = `translateY(${((1 - e) * 0.55).toFixed(3)}em) scale(${lerp(0.94, 1, e).toFixed(4)})`;
      sp.style.filter = p > 0 && p < 1 ? `blur(${((1 - e) * 12).toFixed(1)}px)` : 'none';
      if (sp._f.hl) {
        const q = eo4(seg(t, sp._t + 0.1, sp._t + 0.6));
        sp.firstChild.style.transform = `scaleX(${q.toFixed(3)})`;
        sp.lastChild.style.color = q > 0.45 ? '#fff' : lightOnDark ? '#fff' : '';
      }
    }
  }
  function bigText(lines, size, o = {}) {
    const el = document.createElement('div'); el.className = 'big w'; el.style.fontSize = size + 'px';
    if (o.color) el.style.color = o.color; if (o.weight) el.style.fontWeight = o.weight;
    const spans = [];
    for (const ln of lines) { const l = document.createElement('span'); l.className = 'ln'; spans.push(...mkWords(l, ln)); el.appendChild(l); }
    world.appendChild(el);
    const w = Math.ceil(el.offsetWidth) + 10, h = Math.ceil(el.offsetHeight) + 10;
    const maxW = o.maxW ?? 880; const k = w > maxW ? maxW / w : 1;
    const n = new Node(el, w, h, { ...o, k }); n.spans = spans; return n;
  }
  function addStrike(node, a, b) {
    // خط شطب بإيد: SVG بنفس مقاس النص حتى السماكة والتقطيع يضلّوا مزبوطين
    const w = Math.round(node.w * 1.08), d = document.createElement('div'); d.className = 'strike';
    d.innerHTML = `<svg viewBox="0 0 ${w} 80" preserveAspectRatio="none"><path d="M${w - 6},48 C ${(w * 0.74).toFixed(0)},26 ${(w * 0.4).toFixed(0)},60 6,34" stroke="#ef4f4c" stroke-width="15" fill="none" stroke-linecap="round"/></svg>`;
    node.el.appendChild(d); const path = d.querySelector('path'); const len = path.getTotalLength();
    path.setAttribute('stroke-dasharray', `${len} ${len}`); path.setAttribute('stroke-dashoffset', String(len));
    node.strike = { path, a, b, len };
  }
  const caps = [];
  function caption(y, size, a, b, lines, o = {}) {
    const el = document.createElement('div'); el.className = 'cap'; el.style.top = y + 'px'; el.style.fontSize = size + 'px'; if (o.color) el.style.color = o.color;
    const spans = [];
    for (const ln of lines) { const l = document.createElement('span'); l.className = 'ln' + (ln.sm ? ' sm' : ''); if (ln.size) l.style.fontSize = ln.size + 'px'; spans.push(...mkWords(l, ln.w)); el.appendChild(l); }
    (o.parent || hud).appendChild(el);
    // بيوسع بالمنطقة الآمنة: إذا أعرض سطر أكتر من 900px منصغّر الخط كله
    let mw = 0; for (const l of el.children) { l.style.display = 'inline-block'; mw = Math.max(mw, l.offsetWidth); l.style.display = ''; }
    if (mw > 900) { const f = 900 / mw; el.style.fontSize = (size * f).toFixed(1) + 'px'; for (const l of el.children) if (l.style.fontSize) l.style.fontSize = (parseFloat(l.style.fontSize) * f).toFixed(1) + 'px'; }
    const c = { el, spans, a, b, dark: !!o.dark }; caps.push(c); return c;
  }
  function animCaption(c, t) {
    const vis = t > c.a - 0.2 && t < c.b + 0.3; c.el.style.display = vis ? 'block' : 'none'; if (!vis) return;
    animWords(c.spans, t, c.dark);
    const out = eo3(seg(t, c.b, c.b + 0.24));
    c.el.style.opacity = (1 - out).toFixed(3); c.el.style.transform = `translateY(${(-out * 50).toFixed(1)}px)`;
    c.el.style.filter = out > 0.01 ? `blur(${(out * 10).toFixed(1)}px)` : 'none';
  }

  // ───────── الخلفية ─────────
  const ORBS = [
    { c: 'rgba(95,224,191,.58)', s: 1150, x: 860, y: 380, ax: 110, ay: 80, sp: 0.19, ph: 0.3 },
    { c: 'rgba(255,216,134,.46)', s: 940, x: 130, y: 1180, ax: 90, ay: 110, sp: 0.15, ph: 2.1 },
    { c: 'rgba(20,149,124,.24)', s: 1250, x: 820, y: 1760, ax: 120, ay: 70, sp: 0.12, ph: 4.0 },
    { c: 'rgba(255,255,255,.9)', s: 700, x: 300, y: 300, ax: 60, ay: 60, sp: 0.22, ph: 1.2 },
  ].map((o) => { const el = document.createElement('div'); el.className = 'orb'; el.style.width = el.style.height = o.s + 'px'; el.style.background = `radial-gradient(closest-side, ${o.c}, rgba(255,255,255,0))`; bg.appendChild(el); return { ...o, el }; });
  function background(t) {
    for (const o of ORBS) {
      const x = o.x + Math.sin(t * o.sp + o.ph) * o.ax - cam.x * 0.035, y = o.y + Math.cos(t * o.sp * 0.8 + o.ph) * o.ay - cam.y * 0.035;
      o.el.style.transform = `translate(${(x - o.s / 2).toFixed(1)}px,${(y - o.s / 2).toFixed(1)}px)`;
    }
  }
  // حبيبات فيلم خفيفة (3 إطارات بتتبدّل)
  const grainC = document.getElementById('grain'), gx = grainC.getContext('2d'); const grains = [];
  for (let k = 0; k < 3; k++) { const r = rng(900 + k); const d = gx.createImageData(540, 960); for (let i = 0; i < d.data.length; i += 4) { const v = 90 + r() * 165; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } grains.push(d); }

  // ───────── بناء المشاهد ─────────

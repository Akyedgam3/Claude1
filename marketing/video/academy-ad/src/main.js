// إعلان دورات وزن (عمودي 1080×1920، 77 ث على صوت صاحب المشروع). render(t) حتمي.
(() => {
  'use strict';
  window.DURATION = 77.6;
  const SZ = window.IMGSZ;
  const $ = (id) => document.getElementById(id);
  const bg = $('bg'), sc = $('sc'), hud = $('hud'), fadeEl = $('fade');
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const eo3 = (x) => 1 - Math.pow(1 - x, 3), eo4 = (x) => 1 - Math.pow(1 - x, 4), ei3 = (x) => x * x * x;
  const eio = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const spring = (x, d = 6.5, f = 9) => (x <= 0 ? 0 : 1 - Math.exp(-d * x) * Math.cos(f * x));
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  const pending = [];
  const img = (n) => { const im = new Image(); im.src = `shots/${n}.png`; pending.push(im.decode().catch(() => {})); return im; };
  const el = (tag, cls, parent, css) => { const d = document.createElement(tag); if (cls) d.className = cls; if (css) d.style.cssText = css; (parent || sc).appendChild(d); return d; };
  const show = (e, on) => { e.style.display = on ? 'block' : 'none'; return on; };
  const pop = (e, t, a, o = {}) => { // ظهور بنابض
    const on = t > a - 0.02 && (o.b == null || t < o.b + 0.35); if (!show(e, on)) return 0;
    const k = spring(t - a, o.d ?? 6.5, o.f ?? 10), out = o.b == null ? 0 : eo3(seg(t, o.b, o.b + 0.3));
    e.style.opacity = (seg(t, a, a + 0.15) * (1 - out)).toFixed(3);
    e.style.transform = `translate(${o.x ?? 0}px,${((o.y ?? 0) - out * 40).toFixed(1)}px) scale(${(lerp(o.from ?? 0.6, 1, k) * (1 - out * 0.08)).toFixed(4)}) rotate(${((o.rot ?? 0) + Math.sin((t - a) * 8) * (o.wob ?? 4) * Math.exp(-(t - a) * 2.6)).toFixed(2)}deg)`;
    return k;
  };

  // ───────── كابشنات كلمة كلمة ─────────
  const caps = [];
  function cap(a, b, y, size, lines, o = {}) {
    const c = el('div', 'cap' + (o.dark ? ' dark' : ''), o.parent || hud, `top:${y}px;font-size:${size}px;${o.color ? 'color:' + o.color : ''}`);
    const spans = [];
    for (const ln of lines) {
      const l = el('span', 'ln' + (ln.sm ? ' sm' : ''), c); if (ln.size) l.style.fontSize = ln.size + 'px'; if (ln.color) l.style.color = ln.color;
      ln.w.forEach(([txt, tm, hl], i) => { const s = el('span', 'wd' + (hl ? ' hl' : ''), l); if (hl) s.innerHTML = `<i></i><b>${txt}</b>`; else s.textContent = txt; s._t = tm; s._hl = !!hl; spans.push(s); if (i < ln.w.length - 1) l.appendChild(document.createTextNode(' ')); });
    }
    let mw = 0; for (const l of c.children) { l.style.display = 'inline-block'; mw = Math.max(mw, l.offsetWidth); l.style.display = ''; }
    if (mw > 960) { const f = 960 / mw; c.style.fontSize = size * f + 'px'; for (const l of c.children) if (l.style.fontSize) l.style.fontSize = parseFloat(l.style.fontSize) * f + 'px'; }
    const r = { c, spans, a, b, dark: !!o.dark }; caps.push(r); return r;
  }
  function animCap(r, t) {
    if (!show(r.c, t > r.a - 0.2 && t < r.b + 0.3)) return;
    for (const s of r.spans) {
      const p = seg(t, s._t - 0.1, s._t + 0.36), e = eo4(p);
      s.style.opacity = e.toFixed(3); s.style.transform = `translateY(${((1 - e) * 0.5).toFixed(3)}em) scale(${lerp(0.94, 1, e).toFixed(4)})`;
      s.style.filter = p > 0 && p < 1 ? `blur(${((1 - e) * 10).toFixed(1)}px)` : 'none';
      if (s._hl) { const q = eo4(seg(t, s._t + 0.08, s._t + 0.55)); s.firstChild.style.transform = `scaleX(${q.toFixed(3)})`; s.lastChild.style.color = q > 0.45 ? (r.dark ? '#0f6e5c' : '#fff') : ''; }
    }
    const out = eo3(seg(t, r.b, r.b + 0.25));
    r.c.style.opacity = (1 - out).toFixed(3); r.c.style.transform = `translateY(${(-out * 46).toFixed(1)}px)`; r.c.style.filter = out > 0.01 ? `blur(${(out * 10).toFixed(1)}px)` : 'none';
  }

  // ───────── الخلفية ─────────
  const ORBS = [
    { c: 'rgba(95,224,191,.55)', s: 1150, x: 860, y: 380, ax: 110, ay: 80, sp: 0.19, ph: 0.3 },
    { c: 'rgba(255,216,134,.42)', s: 940, x: 130, y: 1180, ax: 90, ay: 110, sp: 0.15, ph: 2.1 },
    { c: 'rgba(20,149,124,.22)', s: 1250, x: 820, y: 1760, ax: 120, ay: 70, sp: 0.12, ph: 4.0 },
    { c: 'rgba(255,255,255,.9)', s: 700, x: 300, y: 300, ax: 60, ay: 60, sp: 0.22, ph: 1.2 },
  ].map((o) => { const e = el('div', 'orb', bg, `width:${o.s}px;height:${o.s}px;background:radial-gradient(closest-side,${o.c},rgba(255,255,255,0))`); return { ...o, e }; });
  const grainC = $('grain'), gx = grainC.getContext('2d'); const grains = [];
  for (let k = 0; k < 3; k++) { const r = rng(900 + k); const d = gx.createImageData(540, 960); for (let i = 0; i < d.data.length; i += 4) { const v = 90 + r() * 165; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } grains.push(d); }

  // ───────── الجوال ─────────
  const SHOTS = ['enrolled', 'train', 'exam', 'result', 'page', 'register', 'offers', 'pay', 'pending'];
  const ph = el('div', 'phone'); const scr = el('div', 'scr', ph);
  const L = {}; for (const n of SHOTS) { const im = img(n); scr.appendChild(im); L[n] = im; im.style.height = (SZ[n][1] * 390 / SZ[n][0]) + 'px'; }
  const ring = el('div', 'ring', scr), tap = el('div', 'tap', scr);
  // الحالة: [من, لحد, شاشة, scroll من, scroll لحد]
  const SCREENS = [
    [7.9, 10.55, 'enrolled', 1000, 1420], [10.55, 14.2, 'train', 0, 0],
    [24.8, 27.3, 'exam', 850, 1320], [27.3, 29.4, 'result', 690, 690],
    [40.6, 45.84, 'page', 0, 640], [45.84, 52.95, 'register', 880, 900], [52.95, 55.3, 'offers', 960, 980],
    [55.3, 59.65, 'pay', 1420, 1450], [59.65, 62.65, 'pay', 1980, 2000], [62.65, 66.1, 'pending', 840, 850], [66.1, 66.85, 'enrolled', 1000, 1000], [66.85, 68, 'train', 0, 0],
  ];
  const RINGS = [ // [من, لحد, x, y, w, h] بإحداثيات الصفحة
    [47.3, 48.3, 41, 983, 308, 59], [48.3, 49.5, 41, 1359, 308, 59], [50.5, 52.85, 41, 1112, 308, 238],
    [54.45, 55.25, 41, 1448, 308, 146], [57.75, 59.6, 62, 1608, 266, 264],
    [60.05, 61.6, 41, 2324, 308, 49], [61.6, 62.6, 41, 2232, 308, 49], [63.4, 66.05, 18, 1062, 356, 172], [66.1, 66.8, 157, 1131, 176, 48],
  ];
  const TAPS = [[54.6, 205, 1520], [66.4, 245, 1155]];
  const PH_WIN = [[7.95, 14.05], [24.85, 29.0], [40.7, 67.45]];
  function phone(t) {
    const w = PH_WIN.find(([a, b]) => t > a - 0.05 && t < b + 0.55);
    if (!show(ph, !!w)) return;
    const [a, b] = w, inn = eo4(seg(t, a, a + 0.7)), out = ei3(seg(t, b, b + 0.5));
    let x = 540, y = 1190, k = 1.42;
    if (a === 24.85) { x = 540; y = 1150 - smooth(28.2, 28.9, t) * 120; k = 1.42 * (1 - smooth(28.2, 28.9, t) * 0.2); }
    const ry = lerp(-16, 0, inn) + Math.sin(t * 0.7) * 2.2, rx = Math.sin(t * 0.5) * 1.2;
    ph.style.opacity = (seg(t, a, a + 0.25) * (1 - out)).toFixed(3);
    ph.style.transform = `translate(${x.toFixed(1)}px,${(y + (1 - inn) * 220 + out * 260).toFixed(1)}px) perspective(2400px) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) scale(${(k * lerp(0.86, 1, inn)).toFixed(4)})`;
    ph.style.filter = out > 0.02 ? `blur(${(out * 8).toFixed(1)}px)` : 'none';
    let cur = null, prev = null;
    for (let i = 0; i < SCREENS.length; i++) if (t >= SCREENS[i][0] && t < SCREENS[i][1]) { cur = SCREENS[i]; prev = SCREENS[i - 1]; }
    if (!cur) cur = SCREENS.filter((s) => s[0] <= t).pop() || SCREENS[0];
    const fade = prev && prev[1] === cur[0] ? seg(t, cur[0], cur[0] + 0.28) : 1;
    let scroll = 0;
    for (const n of SHOTS) L[n].style.opacity = '0';
    const put = (s, op) => { const sv = lerp(s[3], s[4], eio(seg(t, s[0] + 0.2, s[1] - 0.2))); L[s[2]].style.opacity = op.toFixed(3); L[s[2]].style.top = (-sv).toFixed(1) + 'px'; return sv; };
    if (prev && fade < 1 && prev[2] !== cur[2]) put(prev, 1);
    scroll = put(cur, prev && prev[2] === cur[2] ? 1 : fade);
    const r = RINGS.find((q) => t >= q[0] && t < q[1]);
    if (show(ring, !!r)) { const e = eo4(seg(t, r[0], r[0] + 0.35)), o2 = seg(t, r[1] - 0.15, r[1]); ring.style.left = r[2] - 6 + 'px'; ring.style.top = r[3] - scroll - 6 + 'px'; ring.style.width = r[4] + 12 + 'px'; ring.style.height = r[5] + 12 + 'px'; ring.style.opacity = (e * (1 - o2)).toFixed(3); ring.style.transform = `scale(${lerp(1.15, 1, e).toFixed(3)})`; }
    const tp = TAPS.find((q) => t > q[0] - 0.5 && t < q[0] + 0.35);
    if (show(tap, !!tp)) { const press = 1 - Math.min(1, Math.abs(t - tp[0]) / 0.1); tap.style.left = tp[1] + 'px'; tap.style.top = tp[2] - scroll + 'px'; tap.style.opacity = (seg(t, tp[0] - 0.5, tp[0] - 0.3) * (1 - seg(t, tp[0] + 0.15, tp[0] + 0.35))).toFixed(3); tap.style.transform = `scale(${(1 - press * 0.25).toFixed(3)})`; }
  }

  // ───────── المشاهد ─────────
  const S = {};
  const chip = (txt, cls, size, parent) => { const c = el('div', 'chip ' + cls, parent || sc, `font-size:${size}px;line-height:${size * 1.8}px;padding:0 ${size * 0.62}px`); c.textContent = txt; return c; };
  const center = (e) => { const w = e.offsetWidth, h = e.offsetHeight; e.style.marginLeft = -w / 2 + 'px'; e.style.marginTop = -h / 2 + 'px'; };

  function build() {
    // ١. الهوك
    S.hook0 = cap(-1, 0.72, 760, 128, [{ w: [['ترا', 0.0], ['على', 0.36], ['فكرة…', 0.48]] }]);
    S.hook1 = cap(0.78, 3.08, 330, 96, [{ sm: 1, size: 66, w: [['في', 0.8], ['شغلة', 1.46]] }, { w: [['مطلوبة', 1.9, 1], ['بكل', 2.34], ['محل', 2.68]] }]);
    S.hook2 = cap(3.12, 4.76, 330, 100, [{ sm: 1, size: 66, w: [['وفيك', 3.16], ['تتعلّمها', 3.8]] }, { w: [['من', 4.18], ['بيتك', 4.36, 1]] }]);
    const SHOPS = ['سوبرماركت', 'صيدلية', 'ألبسة', 'موبايلات', 'مطعم', 'حلويات', 'مستودع', 'مكتبة'];
    const POS = [[300, 760], [790, 820], [230, 1010], [850, 1060], [270, 1350], [800, 1330], [360, 1590], [740, 1600]];
    const r = rng(7);
    S.shops = SHOPS.map((s, i) => { const c = chip(s, i % 3 === 0 ? 'cg' : i % 3 === 1 ? 'cw' : 'cy', 52); const ang = (i / SHOPS.length) * Math.PI * 2 + 0.3; c._x = POS[i][0]; c._y = POS[i][1]; void ang; c._a = 1.95 + i * 0.09; c._r = (r() - 0.5) * 12; c.style.left = c._x + 'px'; c.style.top = c._y + 'px'; return c; });
    S.acct = chip('محاسب', 'cg', 84); S.acct.style.left = '540px'; S.acct.style.top = '1180px';
    S.home = el('div', 'card', sc, 'left:540px;top:1170px;width:560px;height:520px;border-radius:70px');
    S.home.innerHTML = `<svg viewBox="0 0 24 24" style="position:absolute;left:90px;top:70px;width:380px;height:380px" fill="none" stroke="#0f6e5c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><rect x="8" y="12.5" width="8" height="5.5" rx=".8" fill="#e9f8f3"/><path d="M7 18h10"/></svg>`;
    // ٢. اللوغو
    S.w1 = el('div', 'lay wipe', sc); S.w1f = el('div', 'lay', sc);
    S.lc1 = cap(4.8, 7.85, 470, 110, [{ w: [['تعلّم', 4.82], ['المحاسبة', 5.66, 1]] }], { parent: S.w1f, color: '#fff', dark: true });
    S.lc2 = cap(6.3, 7.85, 1290, 86, [{ w: [['على', 6.32], ['برنامج', 6.64], ['وزن', 7.1, 1]] }], { parent: S.w1f, color: '#fff', dark: true });
    S.icon = img('icon'); S.w1f.appendChild(S.icon); S.icon.style.cssText = 'position:absolute;left:540px;top:930px;width:330px;height:330px;margin:-165px 0 0 -165px;border-radius:76px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))';
    S.iring = el('div', '', S.w1f, 'position:absolute;left:540px;top:930px;width:360px;height:360px;margin:-180px 0 0 -180px;border-radius:50%;border:6px solid rgba(255,255,255,.7)');
    // ٣. دورات وزن + التدريب
    cap(7.95, 10.3, 200, 104, [{ w: [['دورات', 7.98], ['وزن', 8.46, 1]] }, { sm: 1, size: 64, w: [['حلقات', 8.78], ['قصيرة', 9.44], ['وعملية', 9.76]] }]);
    cap(10.36, 14.05, 200, 96, [{ w: [['نسخة', 10.4], ['تدريب', 11.08, 1]] }, { sm: 1, size: 64, w: [['تتمرّن', 12.18], ['عليها', 12.54]] }]);
    S.d15 = el('div', 'chip cy', sc, 'font-size:74px;line-height:150px;padding:0 54px;left:540px;top:488px'); S.d15.innerHTML = '15 يوم';
    S.epTag = chip('8 حلقات + 10 حلقات', 'cg', 50); S.epTag.style.left = '540px'; S.epTag.style.top = '488px';
    // ٤ و٥. المستويات
    const lvl = (title, name, chips) => {
      const c = el('div', 'card', sc, 'left:540px;top:1030px;width:900px;height:1060px;margin:-530px 0 0 -450px');
      c.innerHTML = `<div style="position:absolute;top:90px;width:100%;text-align:center;font-size:60px;font-weight:800;color:#14957c">${title}</div><div class="nm" style="position:absolute;top:190px;width:100%;text-align:center;font-size:118px;font-weight:900;color:#0b2a24;white-space:nowrap">${name}</div><div style="position:absolute;top:390px;left:90px;right:90px;height:3px;background:#e3eee9;border-radius:3px"></div>`;
      const cs = chips.map(([tx], i) => { const ch = chip(tx, i % 2 ? 'cw' : 'cg', 70, c); ch.style.left = (i % 2 ? 250 : 650) + 'px'; ch.style.top = 560 + Math.floor(i / 2) * 230 + 'px'; ch.style.border = i % 2 ? '3px solid #d6ece4' : ''; return ch; });
      return { c, nm: c.querySelector('.nm'), cs, times: chips.map((x) => x[1]) };
    };
    S.l1 = lvl('المستوى الأول', 'مستخدم وزن', [['بيع', 16.16], ['شرا', 16.94], ['ديون', 17.72], ['صندوق', 18.34]]);
    S.l2 = lvl('المستوى التاني', 'محاسب وزن', [['قيود', 21.56], ['مخزون', 22.28], ['رواتب', 23.06], ['ميزانية', 23.88]]);
    // ٦. الامتحان والشهادة
    cap(24.66, 27.15, 200, 104, [{ sm: 1, size: 66, w: [['وبالآخر', 24.7]] }, { w: [['امتحان', 25.66, 1]] }]);
    cap(27.2, 29.95, 200, 92, [{ sm: 1, size: 64, w: [['واللي', 26.64], ['بينجح', 27.24], ['بياخد', 27.66]] }, { w: [['شهادة', 28.34], ['رسمية', 28.68, 1]] }]);
    S.pass = chip('ناجح ✓', 'cg', 70); S.pass.style.left = '820px'; S.pass.style.top = '760px';
    S.certWrap = el('div', '', sc, 'position:absolute;left:540px;top:1080px;width:900px;height:637px;margin:-318px 0 0 -450px');
    S.frame = el('div', '', S.certWrap, 'position:absolute;inset:-46px;border-radius:10px;background:linear-gradient(135deg,#8a5a2b,#c99555 22%,#6e4420 48%,#b98446 74%,#7a4d24);box-shadow:inset 0 0 0 6px rgba(255,255,255,.12),inset 0 0 0 14px rgba(60,30,10,.35),0 70px 120px -40px rgba(30,20,5,.6)');
    el('div', '', S.frame, 'position:absolute;inset:30px;background:#f7f3ea;box-shadow:inset 0 4px 10px rgba(0,0,0,.35)');
    S.cert = img('cert'); S.certWrap.appendChild(S.cert); S.cert.style.cssText = 'position:absolute;left:0;top:0;width:900px;height:637px;box-shadow:0 40px 80px -30px rgba(6,40,30,.45)';
    S.glass = el('div', '', S.certWrap, 'position:absolute;inset:0;background:linear-gradient(115deg,rgba(255,255,255,0) 35%,rgba(255,255,255,.35) 47%,rgba(255,255,255,0) 58%);background-size:300% 100%');
    cap(30.0, 31.55, 260, 104, [{ w: [['مطبوعة', 30.02], ['ومبروزة', 30.72, 1]] }]);
    cap(31.6, 33.3, 230, 92, [{ sm: 1, size: 64, w: [['ومنبعتلك', 31.66], ['ياها', 32.22]] }, { w: [['بالشحن', 32.44, 1], ['لعندك', 32.84]] }]);
    S.box = el('div', '', sc, 'position:absolute;left:540px;top:1260px;width:620px;height:430px;margin:-215px 0 0 -310px');
    S.box.innerHTML = `<div style="position:absolute;inset:0;border-radius:16px;background:linear-gradient(160deg,#d9a86a,#b98146);box-shadow:0 60px 100px -40px rgba(60,35,10,.6)"></div>
      <div style="position:absolute;left:280px;top:0;width:60px;height:430px;background:rgba(240,225,190,.75)"></div>
      <div style="position:absolute;left:70px;top:250px;width:230px;height:120px;border-radius:12px;background:#fff;direction:rtl;padding:16px 20px;box-sizing:border-box;font-size:30px;font-weight:800;color:#0b2a24;line-height:1.35">دورات وزن<div style="font-weight:600;color:#14957c;font-size:26px">شهادة · هشّ</div></div>`;
    S.flapL = el('div', '', S.box, 'position:absolute;left:0;top:-4px;width:310px;height:120px;border-radius:12px 12px 4px 4px;background:linear-gradient(180deg,#e7b77a,#c68e50);transform-origin:0 100%');
    S.flapR = el('div', '', S.box, 'position:absolute;right:0;top:-4px;width:310px;height:120px;border-radius:12px 12px 4px 4px;background:linear-gradient(180deg,#e2b072,#c28a4c);transform-origin:100% 100%');
    S.route = el('div', '', sc, 'position:absolute;left:0;top:0;width:1080px;height:1920px');
    S.route.innerHTML = `<svg width="1080" height="1920" style="position:absolute;left:0;top:0"><path id="rp" d="M300 1500 C 420 1760, 700 1760, 830 1520" stroke="#0f6e5c" stroke-width="10" stroke-dasharray="4 26" stroke-linecap="round" fill="none"/></svg>
      <div style="position:absolute;left:770px;top:1330px;width:130px;height:130px;border-radius:40px;background:#fff;box-shadow:0 24px 44px -16px rgba(6,50,40,.45)"><svg viewBox="0 0 24 24" style="position:absolute;inset:22px" fill="none" stroke="#0f6e5c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/></svg></div>`;
    // ٧. الأسعار
    S.prices = [['المستوى الأول', '25', 33.32, 34.48], ['المستوى التاني', '40', 35.74, 36.56], ['المستويين سوا', '55', 37.26, 38.4]].map(([nm, pr, a, ap], i) => {
      const c = el('div', 'card', sc, `left:540px;top:${720 + i * 330}px;width:880px;height:270px;margin:-135px 0 0 -440px;border-radius:40px;${i === 2 ? 'background:linear-gradient(135deg,#ffe8ad,#e9bc62)' : ''}`);
      c.innerHTML = `<div style="position:absolute;right:60px;top:0;line-height:270px;font-size:58px;font-weight:900;color:${i === 2 ? '#4a3306' : '#0b2a24'}">${nm}</div><div class="pr" style="position:absolute;left:60px;top:0;line-height:270px;font-size:112px;font-weight:900;color:${i === 2 ? '#4a3306' : '#0f6e5c'};direction:ltr">$${pr}</div>`;
      c._a = a; c._ap = ap; c._pr = c.querySelector('.pr'); c._v = +pr; return c;
    });
    S.priceNote = cap(33.3, 39.4, 1700, 54, [{ sm: 1, w: [['15', 34.6], ['يوم', 34.6], ['تدريب', 34.7], ['+', 34.8], ['امتحان', 34.9], ['+', 35.0], ['شهادة', 35.1, 1]] }]);
    // ٨. خطوات التسجيل
    S.how = cap(39.38, 40.7, 820, 132, [{ w: [['كيف', 39.42], ['بتسجّل؟', 40.24, 1]] }]);
    const step = (n, a, b, l1, l2) => {
      const r = cap(a, b, 190, 84, [{ sm: 1, size: 54, w: [[`الخطوة ${n}`, a]] }, { w: l1 }, ...(l2 ? [{ sm: 1, size: 60, w: l2 }] : [])]);
      return r;
    };
    step(1, 40.72, 45.8, [['فوت', 40.76], ['على', 41.6], ['waznsy.com', 41.82, 1]], [['وافتح', 43.48], ['«دورات', 44.52], ['وزن»', 45.0]]);
    step(2, 45.84, 49.5, [['اعمل', 45.84], ['حساب', 47.12, 1]], [['باسمك', 47.42], ['الكامل', 47.84], ['ورقم', 48.42], ['موبايلك', 49.0]]);
    step(2, 49.54, 52.85, [['بياناتك', 50.56], ['الرسمية', 51.14, 1]], [['متل', 51.74], ['ما', 52.24], ['بالهوية', 52.4]]);
    step(3, 52.9, 55.2, [['اختار', 52.9], ['المستوى', 54.06, 1]]);
    step(4, 55.24, 59.62, [['حوّل', 55.24], ['بشام', 56.74], ['كاش', 57.1, 1]], [['على', 57.52], ['الباركود', 57.92], ['اللي', 58.4], ['بالصفحة', 58.56]]);
    step(5, 59.66, 62.6, [['ارفع', 59.7], ['الإيصال', 60.44, 1]], [['واكتب', 61.02], ['رقم', 61.74], ['العملية', 62.06]]);
    step(6, 62.64, 65.85, [['منراجعو', 62.62], ['ونفتحلك', 63.48]], [['خلال', 63.86], ['نص', 64.26], ['ساعة', 64.48], ['لـ', 64.92], ['3', 65.0], ['ساعات', 65.3]]);
    cap(65.9, 67.45, 200, 96, [{ sm: 1, size: 64, w: [['وبينفتحلك', 65.92], ['التدريب', 66.8]] }, { w: [['فوراً', 67.22, 1]] }]);
    S.url = chip('waznsy.com', 'cw', 56); S.url.style.direction = 'ltr'; S.url.style.left = '540px'; S.url.style.top = '625px';
    S.offs = [['الرقم الوطني', 50.6, 830, 800], ['اسم الأم', 51.1, 240, 900], ['تاريخ الميلاد', 51.6, 840, 1180]].map(([tx, a, x, y]) => { const c = chip(tx, 'cy', 46); c._a = a; c.style.left = x + 'px'; c.style.top = y + 'px'; return c; });
    S.clock = chip('½ ساعة ← 3 ساعات', 'cy', 52); S.clock.style.left = '540px'; S.clock.style.top = '488px';
    // ٩. الخاتمة
    S.w2 = el('div', 'lay wipe', sc); S.w2f = el('div', 'lay', sc);
    S.icon2 = img('icon'); S.w2f.appendChild(S.icon2); S.icon2.style.cssText = 'position:absolute;left:540px;top:470px;width:260px;height:260px;margin:-130px 0 0 -130px;border-radius:60px;filter:drop-shadow(0 30px 50px rgba(0,40,30,.45))';
    cap(67.5, 99, 680, 104, [{ w: [['دورات', 67.54], ['وزن', 67.8]] }], { parent: S.w2f, color: '#fff', dark: true });
    cap(67.5, 99, 860, 92, [{ w: [['سجّل', 67.54], ['هلّق', 68.58, 1]] }], { parent: S.w2f, color: '#fff', dark: true });
    S.site = chip('waznsy.com', 'cw', 80, S.w2f); S.site.style.direction = 'ltr'; S.site.style.left = '540px'; S.site.style.top = '1110px';
    cap(70.6, 99, 1300, 64, [{ w: [['أو', 70.74], ['راسلنا', 71.38], ['عالواتساب', 71.72]] }], { parent: S.w2f, color: '#fff', dark: true });
    S.num = el('div', 'chip cy', S.w2f, 'font-size:92px;line-height:170px;padding:0 60px;left:540px;top:1520px;direction:ltr');
    S.digits = '0968 037 609'.split('').map((ch) => { const s = el('span', '', S.num, 'display:inline-block'); s.textContent = ch === ' ' ? '\u00a0' : ch; return s; });
    const DT = [72.22, 72.96, 73.12, 73.38, 0, 73.86, 74.64, 74.86, 0, 75.24, 75.92, 76.22]; S.digits.forEach((s, i) => (s._t = DT[i] || DT[i - 1]));
    for (const e of [S.d15, S.epTag, S.acct, S.home, S.pass, S.url, S.clock, ...S.shops, ...S.offs, S.site, S.num]) center(e);
  }

  // ───────── الحركة ─────────
  function hook(t) {
    for (const c of S.shops) { const on = t < 3.3; if (!show(c, on && t > c._a - 0.02)) continue; const k = spring(t - c._a, 6, 9), out = smooth(2.95, 3.3, t); c.style.opacity = (seg(t, c._a, c._a + 0.15) * (1 - out)).toFixed(3); c.style.transform = `translate(${(Math.sin(t * 0.9 + c._x) * 10 + (540 - c._x) * out * 0.6).toFixed(1)}px,${(Math.cos(t * 0.8 + c._y) * 10 + (1180 - c._y) * out * 0.6).toFixed(1)}px) scale(${(lerp(0.4, 1, k) * (1 - out * 0.5)).toFixed(3)}) rotate(${c._r.toFixed(1)}deg)`; }
    pop(S.acct, t, 2.72, { b: 3.05, from: 0.3 });
    pop(S.home, t, 3.25, { b: 4.7, from: 0.5, wob: 2 });
    if (S.home.style.display === 'block') { const p = spring(t - 4.38, 7, 12); S.home.firstChild.style.transform = `scale(${(1 + Math.sin(Math.PI * seg(t, 4.38, 4.75)) * 0.08).toFixed(3)})`; void p; }
  }
  function logo(t) {
    const on = t > 4.76 && t < 8.15; show(S.w1, on); show(S.w1f, on); if (!on) return;
    const R = 1320 * eo3(seg(t, 4.78, 5.3)), out = smooth(7.75, 8.1, t);
    S.w1.style.clipPath = `circle(${R.toFixed(1)}px at 540px 1200px)`; S.w1.style.opacity = S.w1f.style.opacity = (1 - out).toFixed(3);
    const k = spring(t - 7.08, 6.5, 9.5); S.icon.style.opacity = seg(t, 7.06, 7.16).toFixed(3); S.icon.style.transform = `scale(${(k * (1 + out * 0.3)).toFixed(4)})`;
    const rp = seg(t, 7.1, 7.9); S.iring.style.opacity = (rp > 0 ? (1 - eo3(rp)) * 0.7 : 0).toFixed(3); S.iring.style.transform = `scale(${(1 + eo3(rp) * 1.6).toFixed(3)})`;
  }
  function courses(t) {
    pop(S.epTag, t, 9.5, { b: 10.3, from: 0.4 });
    pop(S.d15, t, 12.92, { b: 14.0, from: 0.3, rot: 6, wob: 8 });
  }
  function levels(t) {
    for (const [L, a, b] of [[S.l1, 14.1, 18.95], [S.l2, 19.08, 24.6]]) {
      if (!show(L.c, t > a - 0.1 && t < b + 0.5)) continue;
      const inn = eo4(seg(t, a, a + 0.6)), out = ei3(seg(t, b, b + 0.45));
      L.c.style.opacity = (seg(t, a, a + 0.2) * (1 - out)).toFixed(3);
      L.c.style.transform = `translateX(${((1 - inn) * 900 - out * 1000).toFixed(1)}px) perspective(2600px) rotateY(${((1 - inn) * -24 + out * 18 + Math.sin(t * 0.7) * 1.5).toFixed(2)}deg) scale(${lerp(0.9, 1, inn).toFixed(4)})`;
      const nt = a + (L === S.l1 ? 0.98 : 1.18); L.nm.style.opacity = eo4(seg(t, nt, nt + 0.3)).toFixed(3); L.nm.style.transform = `scale(${lerp(0.85, 1, spring(t - nt, 7, 10)).toFixed(3)})`;
      L.cs.forEach((c, i) => { const k = spring(t - L.times[i], 6, 10); c.style.opacity = seg(t, L.times[i], L.times[i] + 0.12).toFixed(3); c.style.transform = `translate(-50%,-50%) scale(${lerp(0.3, 1, k).toFixed(3)}) rotate(${(Math.sin((t - L.times[i]) * 8) * 5 * Math.exp(-(t - L.times[i]) * 2.5) + (i % 2 ? 3 : -3)).toFixed(2)}deg)`; });
    }
  }
  function cert(t) {
    pop(S.pass, t, 27.5, { b: 28.5, from: 0.3, rot: -5 });
    const on = t > 28.3 && t < 33.5; show(S.certWrap, on); show(S.box, t > 31.3 && t < 33.5); show(S.route, t > 32.3 && t < 33.5);
    if (!on) return;
    const fly = eo4(seg(t, 28.34, 29.1));
    let k = lerp(0.25, 0.95, fly), y = lerp(260, 0, fly), x = 0, ry = lerp(-40, 0, fly) + Math.sin(t * 0.8) * 3, rot = lerp(-12, -2, fly);
    const fr = eo4(seg(t, 30.72, 31.2)); S.frame.style.opacity = fr.toFixed(3); S.frame.style.transform = `scale(${lerp(1.25, 1, fr).toFixed(3)})`;
    S.glass.style.backgroundPosition = `${(100 - seg(t, 30.9, 31.8) * 100).toFixed(1)}% 0`;
    const drop = eio(seg(t, 31.66, 32.25)); k *= lerp(1, 0.55, drop); y += drop * 220; rot = lerp(rot, 0, drop); ry *= 1 - drop;
    const hide = seg(t, 32.12, 32.26);
    S.certWrap.style.opacity = (seg(t, 28.34, 28.5) * (1 - hide)).toFixed(3);
    S.certWrap.style.transform = `translate(${x}px,${y.toFixed(1)}px) perspective(2400px) rotateY(${ry.toFixed(2)}deg) rotate(${rot.toFixed(2)}deg) scale(${k.toFixed(4)})`;
    if (S.box.style.display === 'block') {
      const bi = eo4(seg(t, 31.35, 31.75)), close = eio(seg(t, 32.2, 32.5)), go = eio(seg(t, 32.55, 33.2));
      S.box.style.opacity = seg(t, 31.35, 31.5).toFixed(3);
      S.box.style.transform = `translate(${(go * -230).toFixed(1)}px,${((1 - bi) * 300 + go * 230).toFixed(1)}px) scale(${lerp(0.8, 1, bi) * lerp(1, 0.55, go)})`;
      S.flapL.style.transform = `rotate(${lerp(-130, 0, close).toFixed(1)}deg)`; S.flapR.style.transform = `rotate(${lerp(130, 0, close).toFixed(1)}deg)`;
    }
    if (S.route.style.display === 'block') { S.route.style.opacity = eo3(seg(t, 32.4, 32.7)).toFixed(3); const p = S.route.querySelector('#rp'); p.style.strokeDashoffset = String(-t * 60); }
  }
  function prices(t) {
    for (const c of S.prices) {
      if (!show(c, t > c._a - 0.05 && t < 39.8)) continue;
      const k = spring(t - c._a, 6.5, 9), out = ei3(seg(t, 39.3, 39.7));
      c.style.opacity = (seg(t, c._a, c._a + 0.2) * (1 - out)).toFixed(3);
      c.style.transform = `translateX(${((1 - eo4(seg(t, c._a, c._a + 0.6))) * 500).toFixed(1)}px) scale(${(lerp(0.85, 1, k) * (1 - out * 0.1)).toFixed(4)})`;
      const v = Math.round(c._v * eo3(seg(t, c._ap, c._ap + 0.55))); c._pr.textContent = '$' + v;
    }
  }
  function steps(t) {
    pop(S.url, t, 41.85, { b: 43.4, from: 0.4 });
    for (const c of S.offs) pop(c, t, c._a, { b: 52.85, from: 0.3, rot: c === S.offs[1] ? 4 : -4 });
    pop(S.clock, t, 64.3, { b: 65.85, from: 0.4 });
  }
  function outro(t) {
    const on = t > 67.45; show(S.w2, on); show(S.w2f, on); if (!on) return;
    const R = 1320 * eo3(seg(t, 67.48, 68.0)); S.w2.style.clipPath = `circle(${R.toFixed(1)}px at 540px 1150px)`;
    const k = spring(t - 67.6, 6.5, 9.5); S.icon2.style.opacity = seg(t, 67.6, 67.7).toFixed(3); S.icon2.style.transform = `scale(${k.toFixed(4)}) rotate(${(Math.sin(t * 0.9) * 1.5).toFixed(2)}deg)`;
    pop(S.site, t, 69.4, { from: 0.4, wob: 2 });
    pop(S.num, t, 72.1, { from: 0.6, wob: 1.5 });
    for (const s of S.digits) { const e = eo4(seg(t, s._t - 0.05, s._t + 0.25)); s.style.opacity = e.toFixed(3); s.style.transform = `translateY(${((1 - e) * 30).toFixed(1)}px)`; }
  }

  function state(t) {
    for (const o of ORBS) { const x = o.x + Math.sin(t * o.sp + o.ph) * o.ax, y = o.y + Math.cos(t * o.sp * 0.8 + o.ph) * o.ay; o.e.style.transform = `translate(${(x - o.s / 2).toFixed(1)}px,${(y - o.s / 2).toFixed(1)}px)`; }
    hook(t); logo(t); courses(t); levels(t); cert(t); prices(t); steps(t); phone(t); outro(t);
    for (const c of caps) animCap(c, t);
  }
  window.render = (t) => { state(t); gx.putImageData(grains[Math.floor(t * 30) % 3], 0, 0); fadeEl.style.opacity = smooth(window.DURATION - 0.4, window.DURATION, t).toFixed(3); };
  window.motion = () => 0;
  (async () => {
    await Promise.all([900, 800, 700, 600].map((w) => document.fonts.load(`${w} 100px Alexandria`, 'دورات وزن 15 waznsy')));
    await document.fonts.ready;
    build(); await Promise.all(pending);
    // الشرائح جوّا البطاقات: الوسط بالـ left/top
    for (const L of [S.l1, S.l2]) for (const c of L.cs) { c.style.marginLeft = '0'; }
    window.render(0); window.READY = true;
  })();
})();

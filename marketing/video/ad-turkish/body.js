  const TMAP = [[0, 0], [0.44, 0.76], [1.6, 1.72], [3.2, 3.06], [3.88, 3.96], [4.74, 4.28], [5.78, 5.58], [9.3, 8.3], [9.72, 8.66], [11.3, 10.2], [12.0, 10.76], [13.32, 12.4], [15.08, 13.48], [16.04, 13.95], [16.4, 14.3], [17.06, 14.8], [18.22, 15.68], [19.0, 17.3], [19.46, 18.14], [20.06, 18.6], [20.98, 19.68], [22.3, 21.02], [23.3, 21.8], [23.84, 22.28], [24.94, 23.64], [26.06, 24.46], [26.98, 24.88], [28.0, 26.1], [29.72, 28.22], [30.58, 28.96], [32.3, 29.9], [32.88, 30.28], [34.08, 31.34], [35.16, 32.22], [36.46, 33.82], [37.4, 34.7], [37.96, 35.5], [38.72, 36.1], [39.7, 36.64], [40.2, 37.32], [41.16, 37.86], [41.54, 38.24], [42.0, 38.9], [42.32, 40.0], [43.36, 40.82], [43.88, 41.06], [44.38, 41.82], [45.22, 42.74], [46.02, 43.66], [46.6, 44.38], [47.36, 45.44], [48.0, 46.4], [48.68, 47.26], [49.16, 47.9], [50.3, 48.52], [51.3, 49.9], [51.56, 50.66], [53.3, 51.0], [55.32, 51.7], [58.0, 54.0]];
  // وقت الصوت التركي ← وقت المخطط الأصلي (نفس الحركة، بس متمطّطة على الكلام)
  const M = (t) => { for (let i = 1; i < TMAP.length; i++) { const [a0, b0] = TMAP[i - 1], [a1, b1] = TMAP[i]; if (t <= a1 || i === TMAP.length - 1) return b0 + ((t - a0) / (a1 - a0)) * (b1 - b0); } return t; };
  const w = (txt, tt, f) => [txt, M(tt), f];
  const S = {};
  const X = { wipeR: 0, iconS: 0, paper: 0, wipeR2: 0 };
  // محطات الكاميرا (x)
  const HX = 3000, KX = -1250, LX = -2500, DX = -3750, PX = -5000, CX = -6250, VX = -7500, OX = -8750, MX = -10000;

  const st = document.createElement('style');
  st.textContent = `.tagp{direction:ltr;font-weight:800;color:#fff;border-radius:999px;text-align:center;white-space:nowrap}
  .tagg{background:linear-gradient(135deg,#17a587,#0f7a65);box-shadow:0 14px 26px -10px rgba(15,110,92,.6)}
  .tagr{background:linear-gradient(135deg,#f0524f,#d92d2a);box-shadow:0 14px 26px -10px rgba(217,45,42,.6)}
  .tagw{background:#fff;color:#0f6e5c;box-shadow:0 18px 34px -14px rgba(6,50,40,.45)}
  .lay{position:absolute;left:0;top:0;width:1080px;height:1920px}
  .wt{position:absolute;left:0;width:1080px;text-align:center;direction:ltr;color:#fff;font-weight:900;white-space:nowrap;letter-spacing:-0.01em}
  .wpill{display:inline-block;background:#fff;color:#0f6e5c;border-radius:999px;padding:.18em .7em;box-shadow:0 24px 44px -16px rgba(0,30,22,.5)}
  .lap{background:linear-gradient(145deg,#2c3633,#0c1210 45%,#1b2320);border-radius:30px;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.18),0 60px 110px -34px rgba(6,50,40,.5),0 24px 44px -18px rgba(6,50,40,.35)}
  .lap .scr{position:absolute;left:18px;top:18px;right:18px;bottom:18px;border-radius:14px;overflow:hidden;background:#fff}
  .lap .scr img{position:absolute;left:0;top:0;width:100%}
  .lapbase{background:linear-gradient(180deg,#e4e9e7,#b9c2bf);border-radius:6px 6px 40px 40px;box-shadow:0 40px 60px -26px rgba(6,50,40,.45)}`;
  document.head.appendChild(st);

  function hero(name, box, x, y, k, o = {}) { const el = cropEl(name, box, { cls: 'sh', offY: o.offY ?? 66 }); const n = new Node(el, box.w, box.h, { x, y, z: o.z || 0, k, rot: o.rot || 0 }); n.k0 = k; n.y0 = y; n.r0 = o.rot || 0; n.vis = false; return n; }
  function popIn(n, t, a, o = {}) {
    n.vis = t > a - 0.05; if (!n.vis) return;
    const e = spring(t - a, 6.5, 8.5); n.k = n.k0 * lerp(0.84, 1, e); n.op = seg(t, a, a + 0.18); n.y = n.y0 + (1 - eo4(seg(t, a, a + 0.6))) * (o.rise ?? 120);
    n.ry = (o.ry ?? -6) * (1 - eo3(seg(t, a, a + 0.9))) + Math.sin(t * 0.8 + (o.ph || 0)) * 1.2; n.rx = Math.sin(t * 0.6 + (o.ph || 0)) * 0.8; n.rot = n.r0;
  }
  function tag(text, cls, x, y, size = 50) {
    const el = document.createElement('div'); el.className = 'tagp ' + cls + ' w'; el.textContent = text; el.style.fontSize = size + 'px'; el.style.lineHeight = size * 1.75 + 'px'; el.style.padding = `0 ${size * 0.6}px`;
    world.appendChild(el); const w = el.offsetWidth + 2, h = el.offsetHeight; el.style.padding = '0';
    const n = new Node(el, w, h, { x, y, z: -30 }); n.zi = 6; n.vis = false; n.y0 = y; return n;
  }
  function tagIn(n, t, a, rot = -3) { n.vis = t > a; if (!n.vis) return; n.k = spring(t - a, 6.5, 11); n.rot = Math.sin((t - a) * 8) * 5 * Math.exp(-(t - a) * 2.4) + rot; n.y = n.y0 + Math.sin(t * 1.1 + n.x * 0.01) * 3; }
  function ringNode(x, y, color = 'rgba(23,165,135,.85)') { const d = document.createElement('div'); d.className = 'pulse'; d.style.borderColor = color; const n = new Node(d, 120, 120, { x, y, z: -32 }); n.vis = false; return n; }
  function textIn(n, t, a, b) { n.vis = t > a && t < b; if (n.vis) animWords(n.spans, t); }
  function mkPhone(names, light) {
    const pel = document.createElement('div'); pel.className = 'phone';
    pel.innerHTML = '<div class="edge"></div><div class="body"></div><div class="screen"></div>';
    if (light) { pel.querySelector('.body').style.background = 'linear-gradient(145deg,#f4f6f5 0%,#c9d0cd 40%,#e9eeec 75%,#b7c0bc 100%)'; pel.querySelector('.edge').style.background = '#9aa5a1'; }
    const screen = pel.querySelector('.screen'); const scr = {};
    for (const n of names) { const im = img(n); im.className = 'full'; screen.appendChild(im); scr[n] = im; }
    const gloss = document.createElement('div'); gloss.className = 'gloss'; screen.appendChild(gloss);
    return { pel, screen, scr, gloss, edge: pel.querySelector('.edge') };
  }

  function build() {
    // ── السؤال ──
    S.t1 = bigText([[w('Defter', 0.02), w('kayboldu mu?', 0.44, { hl: 1 })]], 170, { x: HX, y: -1900 - 120 });
    S.t2 = bigText([[w('Hesaplar', 1.6), w('tutmuyor', 2.1), w('mu?', 2.52)]], 112, { x: HX, y: -1900 + 120, weight: 800, color: '#14957c' });
    S.t3 = bigText([[w('Bugün', 3.2), w('ne', 3.48), w('kadar', 3.66)]], 104, { x: HX, y: -250, weight: 800 });
    S.t4 = bigText([[w('kazandığını', 3.88)]], 180, { x: HX, y: -20 });
    S.t5 = bigText([[w('bilmiyor', 4.42), w('musun?', 4.74, { hl: 1 })]], 150, { x: HX, y: 225 }); addStrike(S.t2, 2.62, 2.9);
    const r = rng(11);
    S.sums = ['1.800 + 1.200 = ?', '3,800 × 2', '− 650', '12,500 + 7,250', '= ??', '48 − 1', '9,000 ÷ 3', '+ 2,200'].map((s, i) => {
      const el = document.createElement('div'); el.className = 'big w'; el.style.fontSize = '64px'; el.style.fontWeight = '600'; el.style.color = 'rgba(11,42,36,.20)'; el.style.direction = 'ltr'; el.textContent = s;
      world.appendChild(el); const w = el.offsetWidth + 10, h = el.offsetHeight + 10;
      const n = new Node(el, w, h, { x: HX + (r() - 0.5) * 2100, y: -420 + (r() - 0.5) * 2400, z: 500 + r() * 1300, rot: (r() - 0.5) * 16, dof: true }); n.ph = r() * 6.28; n.k = 1.5 + r(); n.i = i; return n;
    });

    // ── اللوغو فوق الأخضر ──
    S.logoCap = caption(520, 104, 5.5, 7.0, [{ w: [w('Wazn', 5.78), w('geri döndü', 6.14, { hl: 1 })] }], { parent: wipeFg, color: '#fff', dark: true });
    S.logoCap2 = caption(1420, 92, 6.95, 8.0, [{ w: [w('Eskisinden', 7.64), w('daha', 8.12), w('güçlü', 8.48)] }], { parent: wipeFg, color: '#fff', dark: true });
    S.ring = document.createElement('div'); S.ring.style.cssText = 'position:absolute;left:540px;top:980px;width:360px;height:360px;margin:-180px 0 0 -180px;border-radius:50%;border:6px solid rgba(255,255,255,.7)'; wipeFg.appendChild(S.ring);
    S.icon = img('icon'); S.icon.style.cssText = 'position:absolute;left:540px;top:980px;width:360px;height:360px;margin:-180px 0 0 -180px;border-radius:80px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; wipeFg.appendChild(S.icon);

    // ── الجوال (البيع) ──
    const P0 = mkPhone(['pos0', 'pos1', 'pos2']);
    S.scr = P0.scr; S.gloss = P0.gloss; S.edge = P0.edge;
    S.tint = document.createElement('div'); S.tint.style.cssText = 'position:absolute;inset:0;background:#0f7a65'; P0.screen.insertBefore(S.tint, P0.gloss);
    S.ringT = document.createElement('div'); S.ringT.className = 'ring'; P0.screen.appendChild(S.ringT);
    S.dot = document.createElement('div'); S.dot.className = 'dot'; P0.screen.appendChild(S.dot);
    S.scan = document.createElement('div'); S.scan.style.cssText = 'position:absolute;left:30px;right:30px;height:4px;border-radius:4px;background:#f0524f;box-shadow:0 0 18px 4px rgba(240,82,79,.55);opacity:0'; P0.screen.appendChild(S.scan);
    S.phone = new Node(P0.pel, 408, 862, { x: 0, y: 300, z: 0, k: 1.72 });

    // شريط السلة ← بطاقة الفاتورة
    const bar = BOX.pos2.bar[0], heroB = BOX.invoice.hero[0];
    const mel = document.createElement('div'); mel.className = 'crop sh'; mel.style.background = '#0f6e5c';
    S.mBar = cropEl('pos2', bar, { r: 0 }); S.mBar.style.cssText += ';position:absolute;left:0;top:50%;width:366px;height:' + bar.h + 'px;margin-top:' + -bar.h / 2 + 'px';
    S.mHero = cropEl('invoice-tall', heroB, { r: 0, offY: 66 }); S.mHero.style.cssText += ';position:absolute;left:0;top:50%;width:366px;height:' + heroB.h + 'px;margin-top:' + -heroB.h / 2 + 'px';
    mel.appendChild(S.mHero); mel.appendChild(S.mBar);
    S.morph = new Node(mel, 366, bar.h, { z: -40 }); S.barBox = bar; S.heroBox = heroB;

    // الإيصال الحراري الحقيقي
    const pw = 290, phh = 360, padX = 70, padT = 70;
    const wrap = document.createElement('div'); wrap.className = 'paperwrap';
    const paper = document.createElement('div'); paper.className = 'paper'; paper.style.cssText = `left:${padX}px;top:${padT}px;width:${pw}px;height:${phh}px`;
    const teeth = 22; let poly = '';
    for (let i = 0; i <= teeth; i++) poly += `${((i / teeth) * 100).toFixed(2)}% ${i % 2 ? 0 : 1.6}%,`;
    paper.style.clipPath = `polygon(${poly}100% 100%,0% 100%)`;
    const rim = img('receipt'); rim.style.cssText = 'left:12px;top:17px;width:266px;height:330px'; paper.appendChild(rim);
    wrap.appendChild(paper); S.paper = paper;
    S.receipt = new Node(wrap, pw + padX * 2, phh + padT, { z: -20 }); S.paperH = phh;
    S.waTag = tag('Gönderildi ✓✓', 'tagg', 150, 810, 54);

    // ── المخزون: بطاقتين من نقطة البيع (قبل البيع وبعده) ──
    S.tiles = [0, 2].map((idx, i) => {
      const b = BOX.pos0.tile[idx];
      const el = cropEl('pos0', b, { cls: 'sh' });
      const ab = BOX.pos0.tile[i ? 1 : 0];
      const after = img('paid'); after.style.cssText = `position:absolute;max-width:none;width:390px;height:844px;left:${-ab.x}px;top:${-ab.y}px;opacity:0`; el.appendChild(after);
      const n = new Node(el, b.w, b.h, { x: KX + (i ? -226 : 226), y: 70, z: 0, k: 3.62 }); n.after = after; n.at = i ? 14.3 : 13.95; n.i = i;
      const chip = document.createElement('div'); chip.className = 'chip'; chip.textContent = '−1'; chip.style.fontSize = '54px'; chip.style.lineHeight = '92px';
      n.chip = new Node(chip, 132, 92, { x: n.x - 70, y: n.y + 95, z: -30 }); n.chip.zi = 5;
      return n;
    });

    // ── التنبيه: بطاقة «قربت تخلص» الحقيقية ──
    const al = window.ALERT;
    const lel = cropEl('alerts', al, { cls: 'sh', offY: 0 });
    S.lowRows = [[320, 22], [344, 22]].map(([y, h]) => { const d = document.createElement('div'); d.className = 'rowhl'; d.style.cssText = `left:8px;right:8px;top:${y - al.y - 4}px;height:${h + 8}px;opacity:0`; lel.appendChild(d); return d; });
    S.low = new Node(lel, al.w, al.h, { x: LX, y: 70, z: 0, k: 2.36 });
    const bd = document.createElement('div'); bd.className = 'badge'; bd.textContent = '!'; bd.style.fontSize = '92px'; bd.style.lineHeight = '132px';
    S.badge = new Node(bd, 132, 132, { x: LX, y: 0, z: -30 }); S.badge.zi = 5;
    S.pulses = [0, 1, 2].map(() => { const d = document.createElement('div'); d.className = 'pulse'; return new Node(d, 132, 132, { x: S.badge.x, y: S.badge.y, z: -28 }); });

    // ── الديون ──
    const B = BOX;
    S.dStat = hero('debts-tall', B.debts.stat[0], DX + 215, -190, 2.3);
    S.dStat2 = hero('debts-tall', B.debts.stat[1], DX - 215, -190, 2.3);
    S.dRow = hero('debts-tall', B.debts.row[0], DX, 330, 2.2, { rot: -1.5 });
    S.dTag = [tag('Müşteriler', 'tagg', DX + 250, -40, 50), tag('Tedarikçiler', 'tagr', DX - 250, -40, 50), tag('Ekstre ›', 'tagw', DX - 230, 600, 54)];

    // ── الربح ──
    S.pNet = hero('home2-tall', B.home2.dpnet[0], PX, -90, 2.6); S.pKv = hero('home2-tall', { ...B.home2.dpkv[0], r: 16 }, PX, 390, 2.3);
    S.pRing = ringNode(PX, -90);
    S.pTag = [tag('₺', 'tagg', PX + 250, -360, 64), tag('$', 'tagg', PX - 250, -360, 64)];

    // ── الكاشير ──
    S.cCard = hero('cash-tall', B.cash.card[0], CX, -260, 2.35);
    S.cRow = [hero('cash-tall', B.cash.row[1], CX + 60, 120, 1.9, { rot: 2 }), hero('cash-tall', B.cash.row[2], CX - 60, 360, 1.9, { rot: -2, z: -10 })];
    S.cIn = hero('cash-tall', B.cash.stat[1], CX, 660, 2.3);
    S.cT2 = [tag('Sattı ✓', 'tagg', CX + 300, -10, 52), tag('Tahsil ✓', 'tagg', CX - 300, 560, 52)];

    // ── كل الأجهزة ──
    const lap = document.createElement('div'); lap.className = 'lap'; lap.innerHTML = '<div class="scr"></div>';
    const dim = img('desk'); lap.firstChild.appendChild(dim);
    S.lap = new Node(lap, 1316, 836, { x: VX, y: -110, k: 0.6 }); S.lap.k0 = 0.6; S.lap.y0 = -110; S.lap.r0 = 0; S.lap.vis = false;
    const lb = document.createElement('div'); lb.className = 'lapbase';
    S.lapB = new Node(lb, 1460, 46, { x: VX, y: -330 + 418 * 0.66 + 14, k: 0.66, z: -2 }); S.lapB.vis = false;
    const P1 = mkPhone(['home']); S.ph1 = new Node(P1.pel, 408, 862, { x: VX + 215, y: 560, k: 0.8 }); S.ph1.vis = false; S.ph1g = P1.gloss;
    const P2 = mkPhone(['pos2'], true); S.ph2 = new Node(P2.pel, 408, 862, { x: VX - 215, y: 560, k: 0.8 }); S.ph2.vis = false; S.ph2g = P2.gloss;
    S.vTag = [tag('Bilgisayar', 'tagw', VX + 300, -330, 48), tag('Android', 'tagg', VX + 300, 260, 46), tag('iPhone', 'tagg', VX - 300, 260, 46)];
    S.home = tag('🏠  Evden', 'tagr', VX, 600, 60);

    // ── بدون إنترنت + مشفّرة ──
    S.o1 = bigText([[w('İnternetsiz', 37.96)]], 120, { x: OX, y: -470, weight: 800 });
    S.o2 = bigText([[w('çalışır', 38.72, { hl: 1 })]], 168, { x: OX, y: -260 });
    const wf = document.createElement('div');
    wf.innerHTML = `<svg viewBox="0 0 300 300" width="300" height="300" fill="none" stroke="#0b2a24" stroke-width="22" stroke-linecap="round"><path d="M40,120 A150,150 0 0 1 260,120"/><path d="M82,168 A92,92 0 0 1 218,168"/><circle cx="150" cy="222" r="14" fill="#0b2a24" stroke="none"/><path class="sl" d="M52,262 L248,40" stroke="#ef4f4c" stroke-width="24"/></svg>`;
    S.wifi = new Node(wf, 300, 300, { x: OX, y: 40, k: 0.9 }); S.wifi.sl = wf.querySelector('.sl'); S.wifi.len = S.wifi.sl.getTotalLength(); S.wifi.sl.setAttribute('stroke-dasharray', S.wifi.len + ' ' + S.wifi.len);
    const lk = document.createElement('div');
    lk.innerHTML = `<svg viewBox="0 0 240 280" width="240" height="280"><path d="M60,120 V82 a60,60 0 0 1 120,0 V120" fill="none" stroke="#0b2a24" stroke-width="24" stroke-linecap="round"/><rect x="24" y="114" width="192" height="150" rx="34" fill="url(#lg)"/><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17a587"/><stop offset="1" stop-color="#0f7a65"/></linearGradient></defs><circle cx="120" cy="178" r="20" fill="#fff"/><rect x="111" y="184" width="18" height="44" rx="8" fill="#fff"/></svg>`;
    S.lock = new Node(lk, 240, 280, { x: OX, y: 380, k: 1.0 }); S.lock.vis = false;
    S.o3 = bigText([[w('Verilerin', 39.7), w('şifreli', 40.2)]], 104, { x: OX, y: 650, weight: 800 });
    S.o4 = bigText([[w('Sadece', 41.16), w('senin', 41.54, { hl: 1 })]], 160, { x: OX, y: 860 });

    // ── +150 نوع محل ──
    S.m1 = bigText([[w('Tam', 99)]], 110, { x: MX, y: -560, weight: 800 });
    const cn = document.createElement('div'); cn.className = 'big w'; cn.style.cssText = 'font-size:330px;color:#0f6e5c;direction:ltr'; cn.innerHTML = '<span class="n">0</span><span>+</span>';
    world.appendChild(cn); S.cnum = cn.querySelector('.n'); S.cnt = new Node(cn, 760, 420, { x: MX, y: -300 }); S.cnt.vis = false;
    S.m2 = bigText([[w('işletme', 43.36), w('türü', 43.88, { hl: 1 })]], 130, { x: MX, y: -60 });
    const shops = [['🛒 Market', 41.82, -220, 200], ['🍽️ Restoran', 42.74, 240, 200], ['👕 Giyim', 43.66, -230, 360], ['💊 Eczane', 44.38, 230, 360], ['📱 Telefoncu', 45.44, 0, 520]];
    S.shops = shops.map(([tx, at, dx, y]) => { const n = tag(tx, 'tagw', MX + dx, y + 60, 62); n.at = at; return n; });
    const more = [['Tatlıcı', -330, 700], ['Kırtasiye', 0, 700], ['Atölye', 330, 700], ['Oyuncak', -200, 840], ['Parfüm', 200, 840], ['Ev eşyası', -330, 980], ['Yapı market', 330, 980], ['Manav', 0, 980]];
    S.more = more.map(([tx, dx, y], i) => { const n = tag(tx, i % 2 ? 'tagg' : 'tagr', MX + dx, y + 60, 40); n.at = 45.9 + i * 0.07; return n; });

    // عمق: بطاقات حقيقية مغبّشة ورا، ودوائر ضو قدّام
    const rr = rng(5);
    const props = [['home2-tall', B.home2.stat[0]], ['home2-tall', B.home2.stat[1]], ['home2-tall', B.home2.stat[4]], ['cash-tall', B.cash.card[0]], ['debts-tall', B.debts.stat[0]], ['watch-tall', B.watch.stat[2]], ['home2-tall', B.home2.dpnet[0]], ['watch-tall', B.watch.stat[0]]];
    S.props = [];
    const spots = [[3700, -2650], [2250, -2500], [2150, -1250], [3850, -1150], [2200, 650], [3800, 800], [900, -700], [700, 950]];
    for (let i = 0; i < 8 + 24; i++) {
      const [nm, b] = props[i % props.length];
      const [x, y] = i < spots.length ? spots[i] : [-700 - (i - spots.length) * 420, ((i % 2) ? 1 : -1) * (820 + rr() * 300)];
      const el = cropEl(nm, b, { cls: 'sh2', offY: 66 });
      const n = new Node(el, b.w, b.h, { x: x + (rr() - 0.5) * 200, y: y + (rr() - 0.5) * 200, z: 1500 + rr() * 1100, k: 4.2 + rr() * 1.6, rot: (rr() - 0.5) * 14, dof: true });
      n.base = { x: n.x, y: n.y }; n.ph = rr() * 6.28; n.opBase = 0.5; S.props.push(n);
    }
    S.bokeh = [];
    for (let i = 0; i < 24; i++) {
      const x = 1700 - i * 520 + (rr() - 0.5) * 300, y = (i % 2 ? 1 : -1) * (520 + rr() * 260);
      const el = document.createElement('div'); el.className = 'bokeh'; const c = i % 3 === 0 ? '255,214,130' : i % 3 === 1 ? '95,224,191' : '255,255,255';
      el.style.background = `radial-gradient(closest-side, rgba(${c},.55), rgba(${c},.22) 55%, rgba(${c},0))`;
      const s = 90 + rr() * 100; const n = new Node(el, s, s, { x, y, z: -620 - rr() * 260 }); n.base = { x, y }; n.ph = rr() * 6.28; S.bokeh.push(n);
    }

    // كابشنات (فوق)
    S.caps = [
      caption(256, 78, 8.6, 10.62, [{ sm: true, size: 64, w: [w('Barkodla', 9.72)] }, { w: [w('saniyeler içinde', 10.26, { hl: 1 }), w('fatura', 11.0)] }]),
      caption(256, 78, 10.7, 12.9, [{ sm: true, size: 64, w: [w('İster', 12.0), w('yazdır,', 12.34)] }, { w: [w('ister', 12.8), w("WhatsApp'tan", 13.32, { hl: 1 }), w('gönder', 13.98)] }]),
      caption(300, 100, 13.42, 14.6, [{ w: [w('Stok', 15.08), w('her zaman', 15.42), w('doğru', 16.04, { hl: 1 })] }]),
      caption(256, 92, 14.75, 17.5, [{ sm: true, size: 64, w: [w('Ürün', 17.06), w('bitmeden', 17.28)] }, { w: [w('Wazn', 17.66), w('seni', 18.1), w('uyarır', 18.22, { hl: 1 })] }]),
      caption(256, 88, 17.78, 19.5, [{ sm: true, size: 64, w: [w('Müşteri', 19.46), w('ve', 19.88), w('tedarikçi', 20.06)] }, { w: [w('borçları', 20.54, { hl: 1 })] }]),
      caption(256, 92, 19.62, 21.95, [{ sm: true, size: 64, w: [w('Herkesin', 20.98), w('ekstresi', 21.76)] }, { w: [w('tek tıkla', 22.3, { hl: 1 }), w('önünde', 22.84)] }]),
      caption(256, 96, 22.22, 25.9, [{ w: [w('Gerçek', 23.84), w('kârın', 24.22, { hl: 1 })] }, { sm: true, size: 64, w: [w('her gün', 24.7), w('·', 25.2), w('₺', 26.06), w('ve', 26.68), w('$', 26.98)] }]),
      caption(256, 84, 25.95, 29.95, [{ sm: true, size: 64, w: [w('Kasiyerin', 28.14), w('mi var?', 28.66)] }, { w: [w('Ne sattı,', 29.72), w('ne', 30.44), w('tahsil etti', 30.58, { hl: 1 })] }]),
      caption(256, 86, 30.05, 33.1, [{ sm: true, size: 64, w: [w('Bilgisayarda', 32.88)] }, { w: [w("Android'de", 34.08), w("iPhone'da", 35.16, { hl: 1 })] }]),
      caption(300, 96, 33.16, 34.6, [{ w: [w('Hatta', 36.18), w('evdeyken', 36.46, { hl: 1 }), w('bile', 37.0)] }]),
    ];

    // ── الخاتمة فوق الأخضر ──
    const stage = document.getElementById('stage');
    S.w2 = document.createElement('div'); S.w2.className = 'lay'; S.w2.style.cssText += ';background:radial-gradient(120% 90% at 30% 18%, #1fb393 0%, #12806a 42%, #0b5b4b 100%);display:none';
    S.f2 = document.createElement('div'); S.f2.className = 'lay'; S.f2.style.display = 'none';
    stage.insertBefore(S.w2, hud); stage.insertBefore(S.f2, hud);
    const wt = (y, size, html, extra = '') => { const d = document.createElement('div'); d.className = 'wt'; d.style.cssText += `;top:${y}px;font-size:${size}px;${extra}`; d.innerHTML = html; S.f2.appendChild(d); return d; };
    S.eIcon = img('icon'); S.eIcon.style.cssText = 'position:absolute;left:540px;top:640px;width:330px;height:330px;margin:-165px 0 0 -165px;border-radius:74px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; S.f2.appendChild(S.eIcon);
    S.eName = wt(860, 230, 'Wazn', 'line-height:1.1');
    S.eSlogan = caption(1150, 80, 47.86, 49.75, [{ w: [w('Hesabın', 49.16), w('tam', 50.04), w('ölçüsünde', 50.3, { hl: 1 })] }], { parent: S.f2, color: '#fff', dark: true });
    S.c1 = caption(430, 108, 49.88, 99, [{ w: [w('Ücretsiz', 52.1), w('dene', 52.72, { hl: 1 })] }], { parent: S.f2, color: '#fff', dark: true });
    S.c2 = wt(600, 300, '7 gün', 'line-height:1.15;color:#eafff7;text-shadow:0 40px 70px rgba(0,40,30,.35)');
    S.c3 = wt(1010, 84, '<span class="wpill" style="direction:ltr">waznsy.com</span>', 'font-weight:800');
    S.c4 = wt(1230, 58, "veya WhatsApp'tan yaz", 'font-weight:700;color:#c9f5e8');
    S.c5 = wt(1320, 70, '<span style="direction:ltr;display:inline-block">0968 037 609 &nbsp;·&nbsp; 0980 072 891</span>', 'font-weight:800');
  }

  // ───────── الكاميرا ─────────
  const MOVES = [
    { t0: 2.86, t1: 3.62, to: { x: HX, y: 0 }, bump: 200, tx: -5 },
    { t0: 8.0, t1: 8.0, to: { x: 0, y: 0 } },
    { t0: 12.95, t1: 13.75, to: { x: KX, y: 0 }, bump: 190, ty: 7 },
    { t0: 14.42, t1: 15.2, to: { x: LX, y: 0 }, bump: 190, ty: 7 },
    { t0: 17.3, t1: 18.1, to: { x: DX, y: 0 }, bump: 190, ty: 7 },
    { t0: 21.62, t1: 22.42, to: { x: PX, y: 0 }, bump: 190, ty: 7 },
    { t0: 25.42, t1: 26.22, to: { x: CX, y: 0 }, bump: 190, ty: 7 },
    { t0: 29.42, t1: 30.22, to: { x: VX, y: 0 }, bump: 190, ty: 7 },
    { t0: 34.22, t1: 35.02, to: { x: OX, y: -60 }, bump: 190, ty: 7 },
    { t0: 36.2, t1: 37.0, to: { x: OX, y: 420 }, bump: 120, tx: 5 },
    { t0: 38.62, t1: 39.42, to: { x: MX, y: 0 }, bump: 190, ty: 7 },
    { t0: 44.9, t1: 45.9, to: { x: MX, y: 260 }, bump: 140, tx: 4 },
  ];
  const zKeys = [[0, -1480], [2.86, -1390], [3.62, -1420], [4.8, -1360], [8.0, -1350], [8.01, -1440], [9.3, -1400, eo3], [12.95, -1356]];
  for (let i = 2; i < MOVES.length; i++) { const m = MOVES[i], nx = MOVES[i + 1]; zKeys.push([m.t1, -1405], [nx ? nx.t0 : 60, -1345]); }
  const zDrift = track(zKeys);
  function camera(t) {
    let pos = { x: HX, y: -1900 }, bump = 0, ty = 0, tx = 0;
    for (const m of MOVES) {
      if (t >= m.t1) { pos = m.to; continue; }
      if (t > m.t0) { const pl = (t - m.t0) / (m.t1 - m.t0), p = eioS(pl), s = Math.sin(Math.PI * pl); pos = { x: lerp(pos.x, m.to.x, p), y: lerp(pos.y, m.to.y, p) }; bump = (m.bump || 0) * s; ty = (m.ty || 0) * s; tx = (m.tx || 0) * s; }
      break;
    }
    cam.x = pos.x + Math.sin(t * 0.61) * 7; cam.y = pos.y + Math.cos(t * 0.47) * 6; cam.z = zDrift(t) - bump;
    cam.tiltY = ty; cam.tiltX = tx; cam.roll = Math.sin(t * 0.33) * 0.25;
    world.style.transform = `perspective(3200px) rotateY(${cam.tiltY.toFixed(3)}deg) rotateX(${cam.tiltX.toFixed(3)}deg) rotate(${cam.roll.toFixed(3)}deg)`;
  }

  // ───────── المشاهد ─────────
  function hook(t) {
    for (const n of [S.t1, S.t2, S.t3, S.t4, S.t5]) { n.vis = t < 5.6; if (n.vis) animWords(n.spans, t); }
    const o1 = 1 - smooth(2.9, 3.4, t); S.t1.op = o1; S.t2.op = o1; S.t1.blur = (1 - o1) * 10; S.t2.blur = (1 - o1) * 10;
    { const n = S.t2, p = eo3(seg(t, n.strike.a, n.strike.b)); n.strike.path.setAttribute('stroke-dashoffset', ((1 - p) * n.strike.len).toFixed(1)); n.strike.path.style.opacity = p > 0 ? 1 : 0; n.el.style.color = p > 0.5 ? 'rgba(20,149,124,.45)' : ''; }
    for (const n of S.sums) { n.vis = t < 5.6; n.op = smooth(2.9 + n.i * 0.07, 3.7 + n.i * 0.07, t) * (1 - smooth(4.8, 5.2, t)); n.el.style.translate = `0 ${(Math.sin(t * 0.5 + n.ph) * 14).toFixed(1)}px`; }
  }
  function logo(t) {
    const R = 1320 * eo3(seg(t, 4.7, 5.28));
    const on = t > 4.68 && t < 8.6; wipe.style.display = on ? 'block' : 'none'; wipeFg.style.display = on ? 'block' : 'none'; X.wipeR = on ? R : 0; X.iconS = 0; if (!on) return;
    const out = smooth(8.22, 8.58, t);
    wipe.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`; wipe.style.opacity = (1 - out).toFixed(3);
    animCaption(S.logoCap, t); animCaption(S.logoCap2, t);
    const k = spring(t - 5.5, 6.5, 9.5), z = ei3(seg(t, 7.98, 8.5));
    S.icon.style.opacity = (seg(t, 5.5, 5.6) * (1 - smooth(8.2, 8.48, t))).toFixed(3);
    S.icon.style.transform = `scale(${(k * (1 + z * 5.2) * (1 + Math.sin(Math.PI * seg(t, 7.0, 7.5)) * 0.08)).toFixed(4)})`; X.iconS = t > 5.5 && t < 8.48 ? k * (1 + z * 5.2) : 0;
    const rp = seg(t, 5.54, 6.38); S.ring.style.opacity = (rp > 0 ? (1 - eo3(rp)) * 0.7 : 0).toFixed(3); S.ring.style.transform = `scale(${(1 + eo3(rp) * 1.7).toFixed(3)})`;
  }
  const P = (bx, by) => ({ x: S.phone.x + (bx - 195) * S.phone.k, y: S.phone.y + (by - 422) * S.phone.k });
  function sale(t) {
    const ph = S.phone; ph.vis = t > 8.1 && t < 12.9;
    if (!ph.vis) return;
    const inn = eo4(seg(t, 8.2, 8.9)), drop = ei3(seg(t, 10.34, 10.98));
    ph.k = 1.72 * lerp(0.84, 1, inn); ph.op = seg(t, 8.22, 8.46); ph.y = 300 + drop * 2100; ph.blur = drop * 8;
    ph.ry = lerp(-13, 0, eo4(seg(t, 8.2, 9.1))) + Math.sin(t * 0.8) * 1.6; ph.rx = Math.sin(t * 0.6) * 0.8;
    S.edge.style.transform = `translate(${(ph.ry * 0.7).toFixed(2)}px, 2px)`;
    S.gloss.style.backgroundPosition = `${(50 + ph.ry * 9 + t * 3).toFixed(1)}% 0`;
    S.tint.style.opacity = (1 - smooth(8.35, 8.75, t)).toFixed(3);
    S.scr.pos1.style.opacity = seg(t, 9.18, 9.28).toFixed(3); S.scr.pos2.style.opacity = seg(t, 9.72, 9.82).toFixed(3);
    // خط الباركود
    const sp = seg(t, 9.5, 9.85); S.scan.style.opacity = (sp > 0 && sp < 1 ? Math.sin(Math.PI * sp) : 0).toFixed(3); S.scan.style.top = (110 + eio(sp) * 60) + 'px';
    const t0 = BOX.pos0.tile[0], t2 = BOX.pos0.tile[2];
    const A = { x: 210, y: 610 }, Bp = { x: t0.x + t0.w / 2, y: t0.y + t0.h / 2 + 8 }, Cp = { x: t2.x + t2.w / 2, y: t2.y + t2.h / 2 + 8 };
    let dp;
    if (t < 9.16) { const p = eio(seg(t, 8.78, 9.12)); dp = { x: lerp(A.x, Bp.x, p), y: lerp(A.y, Bp.y, p) }; } else { const p = eio(seg(t, 9.3, 9.66)); dp = { x: lerp(Bp.x, Cp.x, p), y: lerp(Bp.y, Cp.y, p) }; }
    const press = Math.max(1 - Math.abs(t - 9.18) / 0.09, 1 - Math.abs(t - 9.72) / 0.09, 0);
    S.dot.style.left = dp.x + 'px'; S.dot.style.top = dp.y + 'px'; S.dot.style.opacity = (seg(t, 8.7, 8.85) * (1 - seg(t, 9.9, 10.1))).toFixed(3); S.dot.style.transform = `scale(${(1 - press * 0.22).toFixed(3)})`;
    const tapT = t >= 9.72 ? 9.72 : 9.18, rp = seg(t, tapT, tapT + 0.45); const rpos = t >= 9.72 ? Cp : Bp;
    S.ringT.style.left = rpos.x + 'px'; S.ringT.style.top = rpos.y + 'px'; S.ringT.style.opacity = (t >= 9.18 ? (1 - rp) * 0.9 : 0).toFixed(3); S.ringT.style.transform = `scale(${(1 + eo3(rp) * 1.6).toFixed(3)})`;
  }
  function morph(t) {
    const m = S.morph, bar = S.barBox, hb = S.heroBox; m.vis = t >= 10.2 && t < 13.9;
    if (!m.vis) { S.receipt.vis = false; S.waTag.vis = false; return; }
    const p = eioS(seg(t, 10.2, 10.86)), from = P(bar.x + bar.w / 2, bar.y + bar.h / 2);
    m.x = lerp(from.x, 0, p); m.y = lerp(from.y, 520, p); m.k = lerp(1.72, 2.3, p) * (1 + Math.sin(Math.PI * seg(t, 10.2, 10.86)) * 0.03);
    const hh = lerp(bar.h, hb.h, p); m.size(366, hh); m.el.style.borderRadius = lerp(bar.r, hb.r, p).toFixed(1) + 'px';
    S.mBar.style.opacity = (1 - seg(t, 10.26, 10.5)).toFixed(3); S.mHero.style.opacity = seg(t, 10.28, 10.56).toFixed(3);
    m.ry = Math.sin(Math.PI * seg(t, 10.2, 10.96)) * -9 + Math.sin(t * 0.7) * 1.2; m.rx = Math.sin(Math.PI * seg(t, 10.2, 10.96)) * 5;
    // الإيصال
    const r = S.receipt, k = 1.55; r.vis = t > 10.8 && t < 13.9; r.k = k;
    const slot = 520 - (S.heroBox.h * 2.3) / 2 + 6;
    r.x = 0; r.y = slot - (r.h * k) / 2;
    const pl = seg(t, 10.86, 11.8); let pp = eo3(pl); pp = lerp(pp, Math.floor(pp * 16) / 16, 0.3 * (1 - pl));
    S.paper.style.transform = `translateY(${((1 - pp) * (S.paperH + 30)).toFixed(1)}px) rotate(${(Math.sin(t * 2.2) * 0.35 * pp).toFixed(3)}deg)`; X.paper = r.vis ? (1 - pp) * (S.paperH + 30) : 0;
    if (t > 10.8 && t < 11.9) m.k *= 1 - Math.sin(Math.PI * seg(t, 10.82, 11.06)) * 0.022;
    tagIn(S.waTag, t, 12.36, -4); if (t > 13.9) S.waTag.vis = false;
  }
  function stock(t) {
    for (const n of S.tiles) {
      const a = 13.45 + n.i * 0.13; n.vis = t > a - 0.05 && t < 16;
      const e = spring(t - a, 6.5, 8.5), f = seg(t, n.at, n.at + 0.13), bumpK = 1 + Math.sin(Math.PI * seg(t, n.at - 0.02, n.at + 0.34)) * 0.07;
      n.k = 3.62 * lerp(0.82, 1, e) * bumpK; n.op = seg(t, a, a + 0.18); n.y = 70 + (1 - eo4(seg(t, a, a + 0.6))) * 130;
      n.ry = (n.i ? 7 : -7) * (1 - eo3(seg(t, a, a + 0.9))) + Math.sin(t * 0.9 + n.i) * 1.3; n.rx = Math.sin(t * 0.7 + n.i * 2) * 0.9;
      n.after.style.opacity = f.toFixed(3);
      const c = n.chip, cp = seg(t, n.at, n.at + 1.0); c.vis = cp > 0 && cp < 1;
      c.k = spring((t - n.at) * 1.2, 7, 11); c.y = n.y + (n.h * 3.62) / 2 - 6 - eo3(cp) * 70; c.x = n.x - (n.w * 3.62) / 2 + 26; c.op = 1 - smooth(0.7, 1, cp);
    }
  }
  function lowStock(t) {
    const n = S.low, a = 14.95; n.vis = t > 14.5 && t < 18.5;
    const e = spring(t - a, 6.5, 8); n.k = 2.36 * lerp(0.86, 1, e); n.op = seg(t, a - 0.05, a + 0.2); n.y = 70 + (1 - eo4(seg(t, a, a + 0.7))) * 110;
    n.ry = -6 * (1 - eo3(seg(t, a, a + 1.0))) + Math.sin(t * 0.8) * 1.2; n.rx = Math.sin(t * 0.6) * 0.8;
    [16.3, 16.66].forEach((tt, i) => { S.lowRows[i].style.opacity = (eo3(seg(t, tt, tt + 0.25))).toFixed(3); });
    const b = S.badge, ba = 15.68; b.vis = t > ba && t < 18.5; b.k = spring(t - ba, 6, 12); b.y = n.y - (n.h * n.k) / 2 - 4; b.x = n.x - (n.w * n.k) / 2 + 34; b.rot = Math.sin((t - ba) * 9) * 9 * Math.exp(-(t - ba) * 2.2);
    S.pulses.forEach((pn, i) => { const pt = ((t - ba - i * 0.42) % 1.26 + 1.26) % 1.26, pq = pt / 1.26; pn.vis = t > ba + 0.1 + i * 0.42 && t < 18.5; pn.x = b.x; pn.y = b.y; pn.k = 1 + eo3(pq) * 1.5; pn.op = (1 - pq) * 0.75; });
  }
  function depth(t) {
    for (const n of S.props) { n.x = n.base.x + Math.sin(t * 0.21 + n.ph) * 40; n.y = n.base.y + Math.cos(t * 0.17 + n.ph) * 46; n.op = n.opBase; }
    for (const n of S.bokeh) { n.x = n.base.x + Math.sin(t * 0.3 + n.ph) * 30; n.y = n.base.y + Math.cos(t * 0.26 + n.ph) * 34; n.op = 0.9; }
  }
  const fadeUp = (el, t, a, d = 0.5, dy = 60) => { const e = eo4(seg(t, a, a + d)); el.style.opacity = e.toFixed(3); el.style.transform = `translateY(${((1 - e) * dy).toFixed(1)}px) scale(${lerp(0.94, 1, e).toFixed(4)})`; el.style.filter = e < 1 && e > 0 ? `blur(${((1 - e) * 10).toFixed(1)}px)` : 'none'; return e; };
  function part2(t) {
    const off = (arr) => arr.forEach((n) => (n.vis = false));
    // الديون
    if (t > 17 && t < 22.6) { popIn(S.dStat, t, 18.14, { ry: 6 }); popIn(S.dStat2, t, 18.6, { ry: -6, ph: 1 }); popIn(S.dRow, t, 19.68, { ph: 2 }); tagIn(S.dTag[0], t, 18.2); tagIn(S.dTag[1], t, 18.66, 3); tagIn(S.dTag[2], t, 21.0); S.dRow.k *= 1 + Math.sin(Math.PI * seg(t, 21.0, 21.4)) * 0.05; }
    else off([S.dStat, S.dStat2, S.dRow, ...S.dTag]);
    // الربح
    if (t > 21.3 && t < 26.4) {
      popIn(S.pNet, t, 22.5); S.pNet.k *= 1 + Math.sin(Math.PI * seg(t, 23.3, 23.72)) * 0.06; popIn(S.pKv, t, 23.6, { ph: 2 });
      const rp = seg(t, 23.3, 23.95); S.pRing.vis = rp > 0 && rp < 1; S.pRing.k = 1 + eo3(rp) * 3.2; S.pRing.op = (1 - rp) * 0.8;
      tagIn(S.pTag[0], t, 24.46, -4); tagIn(S.pTag[1], t, 24.88, 4);
    } else off([S.pNet, S.pKv, S.pRing, ...S.pTag]);
    // الكاشير
    if (t > 25.2 && t < 30.4) {
      popIn(S.cCard, t, 26.1);
      popIn(S.cRow[0], t, 28.0, { ph: 3 }); popIn(S.cRow[1], t, 28.22, { ph: 4 }); tagIn(S.cT2[0], t, 28.3, 3);
      popIn(S.cIn, t, 28.9, { ph: 1 }); tagIn(S.cT2[1], t, 29.1, -3);
    } else off([S.cCard, ...S.cRow, S.cIn, ...S.cT2]);
    // الأجهزة
    if (t > 29.2 && t < 35.2) {
      popIn(S.lap, t, 30.28, { ry: 0, rise: 90 }); S.lapB.vis = S.lap.vis; S.lapB.op = S.lap.op; S.lapB.k = S.lap.k; S.lapB.y = S.lap.y + 418 * S.lap.k + 12; S.lapB.ry = S.lap.ry; S.lapB.rx = S.lap.rx;
      for (const [ph, g, a] of [[S.ph1, S.ph1g, 31.34], [S.ph2, S.ph2g, 32.22]]) { ph.k0 = 0.8; ph.y0 = 560; ph.r0 = ph === S.ph1 ? 3 : -3; popIn(ph, t, a, { ry: ph === S.ph1 ? -10 : 10, rise: 160 }); g.style.backgroundPosition = `${(50 + ph.ry * 9 + t * 3).toFixed(1)}% 0`; }
      tagIn(S.vTag[0], t, 30.4, 3); tagIn(S.vTag[1], t, 31.5, -3); tagIn(S.vTag[2], t, 32.36, 3);
      tagIn(S.home, t, 33.82, -2); S.home.k *= 1.05;
    } else off([S.lap, S.lapB, S.ph1, S.ph2, ...S.vTag, S.home]);
    // بدون إنترنت + مشفّرة
    if (t > 34 && t < 39.8) {
      textIn(S.o1, t, 34, 39.8); textIn(S.o2, t, 34, 39.8); textIn(S.o3, t, 34, 39.8); textIn(S.o4, t, 34, 39.8);
      S.wifi.vis = t > 35.5; S.wifi.k = 0.9 * spring(t - 35.55, 6.5, 9); S.wifi.sl.setAttribute('stroke-dashoffset', ((1 - eo3(seg(t, 35.85, 36.2))) * S.wifi.len).toFixed(1));
      S.lock.vis = t > 37.2; S.lock.k = spring(t - 37.25, 6, 10); S.lock.rot = Math.sin((t - 37.25) * 8) * 6 * Math.exp(-(t - 37.25) * 2.4);
    } else off([S.o1, S.o2, S.o3, S.o4, S.wifi, S.lock]);
    // +150
    if (t > 38.4) {
      textIn(S.m1, t, 38.4, 46.8); textIn(S.m2, t, 38.4, 46.8);
      const cp = seg(t, 40.0, 40.9); S.cnt.vis = t > 39.98 && t < 46.8; S.cnt.k = lerp(0.8, 1, spring(t - 40.0, 6, 9)); S.cnt.op = seg(t, 40.0, 40.15); S.cnum.textContent = String(Math.round(150 * eo3(cp)));
      for (const n of S.shops) { tagIn(n, t, n.at, (n.x % 3) - 1); if (t > 46.8) n.vis = false; }
      for (const n of S.more) { tagIn(n, t, n.at, 0); if (t > 46.8) n.vis = false; }
    } else off([S.m1, S.m2, S.cnt, ...S.shops, ...S.more]);
    // الخاتمة
    const on = t > 46.3; S.w2.style.display = on ? 'block' : 'none'; S.f2.style.display = on ? 'block' : 'none'; X.wipeR2 = 0; if (!on) return;
    const R = 1320 * eo3(seg(t, 46.4, 47.0)); X.wipeR2 = R; S.w2.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`;
    const out = smooth(49.55, 49.9, t);
    const ik = spring(t - 46.9, 6.5, 9.5); S.eIcon.style.opacity = (seg(t, 46.9, 47.0) * (1 - out)).toFixed(3); S.eIcon.style.transform = `translateY(${(-out * 80).toFixed(1)}px) scale(${ik.toFixed(4)}) rotate(${(Math.sin(t * 0.9) * 1.5).toFixed(2)}deg)`;
    fadeUp(S.eName, t, 47.24, 0.5); S.eName.style.opacity = (parseFloat(S.eName.style.opacity) * (1 - out)).toFixed(3);
    animCaption(S.eSlogan, t);
    animCaption(S.c1, t);
    const pe = spring(t - 50.66, 5.5, 8.5); S.c2.style.opacity = seg(t, 50.66, 50.8).toFixed(3); S.c2.style.transform = `scale(${lerp(0.6, 1, pe).toFixed(4)})`;
    fadeUp(S.c3, t, 51.0); fadeUp(S.c4, t, 51.7); fadeUp(S.c5, t, 51.95);
  }

  function state(t) {
    camera(t); background(t); depth(t); hook(t); logo(t); sale(t); morph(t); stock(t); lowStock(t); part2(t);
    for (const c of S.caps) animCaption(c, t);
  }
  window.render = (t) => {
    state(t);
    for (const n of nodes) n.apply();
    gx.putImageData(grains[Math.floor(t * 30) % 3], 0, 0);
    fadeEl.style.opacity = (smooth(window.DURATION - 0.4, window.DURATION - 0.02, t)).toFixed(3);
  };
  function snap() {
    const out = new Map();
    for (const n of nodes) {
      if (!n.vis || n.op < 0.05) continue; const d = n.z - cam.z; if (d < 140) continue;
      const sc = F / d, sx = W / 2 + (n.x - cam.x) * sc, sy = H / 2 + (n.y - cam.y) * sc, size = Math.max(n.w, n.h) * n.k * sc;
      if (sx < -size || sx > W + size || sy < -size || sy > H + size) continue;
      out.set(n, [sx, sy, size, n.rot + n.ry * 0.6]);
    }
    return { m: out, x: { ...X } };
  }
  window.motion = (t, dt) => {
    state(t); const a = snap(); state(t + dt); const b = snap(); let mx = 0;
    for (const [n, p] of a.m) { const q = b.m.get(n); if (!q) continue; const d = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) + Math.abs(q[2] - p[2]) * 0.5 + Math.abs(q[3] - p[3]) * p[2] * 0.009; if (d > mx) mx = d; }
    mx = Math.max(mx, Math.abs(b.x.wipeR - a.x.wipeR) * 0.8, Math.abs(b.x.wipeR2 - a.x.wipeR2) * 0.8, Math.abs(b.x.iconS - a.x.iconS) * 180, Math.abs(b.x.paper - a.x.paper) * 1.8);
    return mx;
  };

  // تمطيط الوقت على الصوت التركي
  { const R0 = window.render, Mo = window.motion; const D = window.DURATION;
    window.render = (t) => { R0(M(t)); fadeEl.style.opacity = smooth(D - 0.4, D - 0.02, t).toFixed(3); };
    window.motion = (t, dt) => Mo(M(t), Math.max(1e-4, M(t + dt) - M(t))); }
  (async () => {
    await Promise.all([900, 800, 700, 600].map((w) => document.fonts.load(`${w} 100px Alexandria`, 'Wazn şğıİçöü ₺ 150 waznsy')));
    await document.fonts.ready;
    build();
    await Promise.all(pending);
    window.render(0);
    window.READY = true;
  })();
})();

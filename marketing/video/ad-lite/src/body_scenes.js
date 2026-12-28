
  // ───────── إعلان «وزن المبسّط» الأول (عمودي، على صوت vo_v2_slow) ─────────
  window.DURATION = 46.0;
  const AGENTS = [
    ['زاجل التجارية', 'إدلب', '+352 681 520 222'],
    ['Digital World', 'إدلب', '0988 715 555'],
    ['شام تك التقني', 'الدانا', '0954 518 116'],
    ['LaptopHome', 'حماة', '0937 205 475'],
    ['الباشا', 'دمشق', '0944 340 700'],
    ['اسكوبار تيك', 'طرطوس', '0969 299 799'],
    ['جيغا تك', 'عزاز', '0996 994 636'],
  ];
  // كل مقطع إلو محطة كاميرا (x)
  const HX = 0, DBX = -1600, SX = -3200, MX2 = -4800, CHX = -6400, STX = -8000;

  const st2 = document.createElement('style');
  st2.textContent = `.bub{direction:rtl;background:#fff;border-radius:60px;box-shadow:0 40px 80px -30px rgba(6,50,40,.45);font-weight:900;color:#0b2a24;text-align:center;white-space:nowrap}
  .bub:after{content:'';position:absolute;bottom:-36px;right:120px;border:22px solid transparent;border-top:36px solid #fff;border-right:28px solid #fff}
  .stamp{direction:rtl;font-weight:900;color:#d92d2a;border:12px solid #d92d2a;border-radius:34px;text-align:center;white-space:nowrap;background:rgba(255,255,255,.75)}
  .menuc{background:#0d3a30;border-radius:34px;overflow:hidden;box-shadow:0 60px 110px -34px rgba(6,50,40,.55)}
  .menuc img{position:absolute;left:0;top:0;width:320px}
  .count{direction:ltr;font-weight:900;color:#0f6e5c;white-space:nowrap;text-align:center}
  .wifi svg{width:100%;height:100%}`;
  document.head.appendChild(st2);

  function menuCard(name, x, y, k) {
    const [iw, ih] = SZ[name]; const h = ih * (320 / iw);
    const el = document.createElement('div'); el.className = 'menuc';
    const im = img(name); im.style.height = h + 'px'; el.appendChild(im);
    const n = new Node(el, 320, h, { x, y, k }); n.vis = false; n.k0 = k; n.y0 = y; n.r0 = 0; n.fullH = h; n.im = im; return n;
  }
  function htmlNode(html, cls, x, y, size, o = {}) {
    const el = document.createElement('div'); el.className = cls + ' w'; el.innerHTML = html; el.style.fontSize = size + 'px';
    if (o.pad) el.style.padding = o.pad; world.appendChild(el);
    const w = el.offsetWidth + 2, h = el.offsetHeight + 2; el.style.padding = o.pad || '';
    const n = new Node(el, w, h, { x, y, z: o.z ?? -30 }); n.zi = 6; n.vis = false; n.y0 = y; n.k0 = 1; n.r0 = o.rot || 0; return n;
  }

  function build() {
    const B = BOX;
    // ── 1. الهوك: الزبون بيسأل ──
    S.q1 = bigText([[['أبو', 0.0], ['خالد…', 0.46]]], 96, { x: HX, y: -560, weight: 800, color: '#14957c' });
    S.bub = htmlNode('ادّيش صار عليّ؟', 'bub', HX, -300, 92, { pad: '34px 56px' });
    const pr = rng(11);
    S.papers = [[-330, -80, -14], [360, 20, 11], [-380, 520, 9], [380, 600, -12], [20, 260, 4], [-60, 760, -7], [300, -260, 8], [-300, 330, -5]].map(([dx, dy, rot], i) => {
      const w = document.createElement('div'); w.className = 'paper sh2'; w.style.cssText = 'position:absolute;border-radius:6px;overflow:hidden';
      const im = img('receipt'); im.style.cssText = 'position:absolute;left:0;top:0;width:266px;height:330px'; w.appendChild(im);
      const n = new Node(w, 266, 330, { x: HX + dx, y: dy, z: 200 + pr() * 520, k: 1.3, rot, dof: true }); n.vis = false; n.at = 3.55 + i * 0.3; n.r0 = rot; return n;
    });
    S.wait = [['لحظة…', 'tagw', 7.06, 200, -620, -6], ['لحظة…', 'tagr', 8.24, -190, -430, 5]].map(([tx, cls, at, dx, dy, rot]) => { const n = tag(tx, cls, HX + dx, dy, 92); n.at = at; n.r = rot; return n; });
    S.khalas = htmlNode('خلص!', 'stamp', HX, 160, 150, { pad: '6px 56px', z: -60 });

    // ── 2. اللوغو فوق الأخضر ──
    S.logoCap = caption(470, 96, 10.3, 12.95, [{ w: [['هلّق', 10.3], ['في', 11.38]] }], { parent: wipeFg, color: '#fff', dark: true });
    S.logoCap2 = caption(1270, 150, 11.5, 12.95, [{ w: [['وزن', 11.6], ['المبسّط', 11.92, { hl: 1 }]] }], { parent: wipeFg, color: '#fff', dark: true });
    S.ring = document.createElement('div'); S.ring.style.cssText = 'position:absolute;left:540px;top:900px;width:340px;height:340px;margin:-170px 0 0 -170px;border-radius:50%;border:6px solid rgba(255,255,255,.7)'; wipeFg.appendChild(S.ring);
    S.icon = img('icon'); S.icon.style.cssText = 'position:absolute;left:540px;top:900px;width:320px;height:320px;margin:-160px 0 0 -160px;border-radius:72px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; wipeFg.appendChild(S.icon);

    // ── 3. الديون: مين عليه وادّيش ومن إيمتى ──
    S.dStat = hero('debts-tall', B.debts.stat[0], DBX, -330, 2.2);
    S.dRows = [0, 1, 2].map((i) => hero('debts-tall', B.debts.row[i], DBX, 90 + i * 300, 1.75, { rot: i === 1 ? 1 : -1 }));
    S.dTags = [tag('مين عليه', 'tagg', DBX + 250, -120, 52), tag('ادّيش', 'tagr', DBX - 250, 230, 56), tag('من إيمتى', 'tagw', DBX - 230, 540, 52)];
    S.tapD = ringNode(DBX, -330);

    // ── 4. البيع: الجوال ← الصندوق بيعدّ ──
    const P0 = mkPhone(['pos0', 'pos1', 'pos2', 'paid']);
    S.scr = P0.scr; S.gloss = P0.gloss; S.edge = P0.edge;
    S.ringT = document.createElement('div'); S.ringT.className = 'ring'; P0.screen.appendChild(S.ringT);
    S.dot = document.createElement('div'); S.dot.className = 'dot'; P0.screen.appendChild(S.dot);
    S.phone = new Node(P0.pel, 408, 862, { x: SX + 210, y: 250, z: 0, k: 1.32 }); S.phone.vis = false;
    S.cash = hero('cash-tall', B.cash.card[0], SX, -60, 2.3);
    S.cnt = htmlNode('<span>0</span>', 'count', SX, 300, 104, { z: -40 }); S.cnt.el.style.background = '#fff'; S.cnt.el.style.borderRadius = '999px'; S.cnt.el.style.padding = '0 50px'; S.cnt.el.classList.add('sh2'); S.cnt.size(760, 170); S.cnt.el.style.lineHeight = '170px'; S.cntSpan = S.cnt.el.firstChild;
    S.saleT = [tag('بتبيع', 'tagg', SX - 300, 120, 58), tag('بتقبض', 'tagw', SX - 300, 330, 58)];

    // ── 5. بلا مية زر ──
    S.mFull = menuCard('menu-full', MX2, 160, 1.5);
    S.mLite = menuCard('menu-lite', MX2, 270, 1.0);
    S.mStrike = htmlNode('29 زر', 'tagp tagr', MX2 + 260, -420, 64, { pad: '0 40px' }); S.mStrike.el.style.lineHeight = '112px';
    S.mOk = htmlNode('16 بس', 'tagp tagg', MX2 + 260, -380, 60, { pad: '0 40px' }); S.mOk.el.style.lineHeight = '100px';

    // ── 6. أرخص + بلا إنترنت ──
    S.cheap = htmlNode('أرخص', 'stamp', CHX, -100, 160, { pad: '0 60px', z: -40, rot: -8 });
    S.wifi = htmlNode('<svg viewBox="0 0 24 24" fill="none" stroke="#0f6e5c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2-1.43"/><path d="M2 8.82a15 15 0 0 1 4.18-2.65"/><path d="M22 8.82a15 15 0 0 0-11.29-3.76"/><path d="m2 2 20 20" stroke="#d92d2a"/></svg>', 'wifi', CHX, 380, 10, { z: -40 });
    S.wifi.size(300, 300); S.wifi.el.style.background = '#fff'; S.wifi.el.style.borderRadius = '80px'; S.wifi.el.style.padding = '50px'; S.wifi.el.style.boxSizing = 'border-box'; S.wifi.el.classList.add('sh');

    // ── 7. كشف الحساب عالواتساب ──
    S.sStat = hero('stmt-tall', B.stmt.stat[3], STX + 180, -280, 2.3);
    S.sStat2 = hero('stmt-tall', B.stmt.stat[1], STX - 180, -280, 2.3);
    S.sTable = hero('stmt-tall', { ...B.stmt.table[0], r: 18 }, STX, 250, 2.0);
    S.wa = hero('stmt-tall', B.stmt.wa[0], STX, 720, 4.0);
    S.waRing = ringNode(STX, 720, 'rgba(37,211,102,.9)');

    // كابشنات فوق
    S.caps = [
      caption(250, 96, 13.0, 14.75, [{ sm: true, size: 64, w: [['كبسة', 13.0]] }, { w: [['وحدة', 13.42, { hl: 1 }]] }]),
      caption(250, 90, 14.84, 17.35, [{ sm: true, size: 64, w: [['مين', 14.84], ['عليه', 15.02]] }, { w: [['وادّيش', 15.44], ['ومن', 16.44], ['إيمتى', 16.76, { hl: 1 }]] }]),
      caption(250, 96, 17.52, 19.4, [{ sm: true, size: 64, w: [['بتبيع…', 17.52]] }, { w: [['بتقبض', 18.84, { hl: 1 }]] }]),
      caption(250, 90, 19.5, 21.2, [{ sm: true, size: 64, w: [['والصندوق', 19.5]] }, { w: [['بيعدّ', 19.94], ['لحالو', 20.24, { hl: 1 }]] }]),
      caption(250, 96, 21.38, 23.85, [{ sm: true, size: 64, w: [['بلا', 21.38], ['تعقيد', 21.72]] }, { w: [['بلا', 22.66], ['مية', 22.9], ['زر', 23.18, { hl: 1 }]] }]),
      caption(250, 92, 23.94, 25.35, [{ sm: true, size: 64, w: [['بس', 23.94]] }, { w: [['اللي', 24.2], ['بتحتاجو', 24.46, { hl: 1 }]] }]),
      caption(250, 96, 25.46, 26.75, [{ w: [['وكودو', 25.46], ['أرخص', 26.24, { hl: 1 }]] }]),
      caption(250, 90, 26.84, 28.7, [{ sm: true, size: 64, w: [['وبيشتغل', 26.84]] }, { w: [['بلا', 27.56], ['إنترنت', 27.78, { hl: 1 }]] }]),
      caption(250, 88, 28.82, 32.0, [{ sm: true, size: 64, w: [['كشف', 30.48], ['حسابو', 30.76]] }, { w: [['عالواتساب', 31.28, { hl: 1 }]] }]),
    ];

    // ── الخاتمة فوق الأخضر ──
    const stage = document.getElementById('stage');
    S.w2 = document.createElement('div'); S.w2.className = 'lay'; S.w2.style.cssText += ';background:radial-gradient(120% 90% at 30% 18%, #1fb393 0%, #12806a 42%, #0b5b4b 100%);display:none';
    S.f2 = document.createElement('div'); S.f2.className = 'lay'; S.f2.style.display = 'none';
    stage.insertBefore(S.w2, hud); stage.insertBefore(S.f2, hud);
    const wt = (y, size, html, extra = '') => { const d = document.createElement('div'); d.className = 'wt'; d.style.cssText += `;top:${y}px;font-size:${size}px;${extra}`; d.innerHTML = html; S.f2.appendChild(d); return d; };
    S.eIcon = img('icon'); S.eIcon.style.cssText = 'position:absolute;left:540px;top:620px;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:66px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; S.f2.appendChild(S.eIcon);
    S.c1 = caption(860, 140, 32.18, 40.3, [{ w: [['وزن', 32.18], ['المبسّط', 32.62, { hl: 1 }]] }], { parent: S.f2, color: '#fff', dark: true });
    S.c2 = caption(1110, 84, 33.84, 40.3, [{ w: [['دكانتك', 33.84], ['صارت', 34.68], ['أذكى', 35.12, { hl: 1 }]] }], { parent: S.f2, color: '#fff', dark: true });
    S.c3 = caption(1380, 66, 35.9, 40.3, [{ w: [['حمّلو', 35.9], ['من', 37.04]] }], { parent: S.f2, color: '#fff', dark: true });
    S.site = wt(1490, 92, '<span class="wpill" style="direction:ltr">waznsy.com</span>', 'font-weight:800'); S.site._at = 37.56;
    // الوكلاء
    S.aTitle = caption(170, 70, 40.6, 99, [{ w: [['وكلاءنا', 40.65], ['قرابك', 40.95, { hl: 1 }]] }], { parent: S.f2, color: '#fff', dark: true });
    const ast = document.createElement('style');
    ast.textContent = `.agr{position:absolute;left:70px;width:940px;height:112px;border-radius:30px;background:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 34px;box-sizing:border-box;direction:rtl;box-shadow:0 22px 40px -22px rgba(0,30,22,.55)}
    .agr .nm{font-weight:900;font-size:44px;color:#0b2a24;line-height:1.1;white-space:nowrap}
    .agr .ct{font-weight:700;font-size:28px;color:#14957c;margin-top:4px;white-space:nowrap}
    .agr .ph{direction:ltr;font-weight:800;font-size:42px;color:#0f6e5c;white-space:nowrap;background:#e9f8f3;border-radius:999px;padding:6px 22px}
    .agr.team{background:linear-gradient(135deg,#ffe29a,#e7b75a);height:150px}
    .agr.team .ct{color:#6b4a0a}.agr.team .ph{background:rgba(255,255,255,.55);color:#4a3306;font-size:38px;padding:4px 18px}`;
    document.head.appendChild(ast);
    S.rows = AGENTS.map(([nm, ct, ph], i) => {
      const d = document.createElement('div'); d.className = 'agr'; d.style.top = 400 + i * 128 + 'px';
      d.innerHTML = `<div><div class="nm" dir="auto">${nm}</div><div class="ct">${ct}</div></div><div class="ph">${ph}</div>`;
      S.f2.appendChild(d); d._at = 40.9 + i * 0.16; return d;
    });
    const tm = document.createElement('div'); tm.className = 'agr team'; tm.style.top = 400 + 7 * 128 + 24 + 'px';
    tm.innerHTML = `<div><div class="nm">فريق وزن</div><div class="ct">واتساب</div></div><div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end"><div class="ph">0968 037 609</div><div class="ph">0980 072 891</div></div>`;
    S.f2.appendChild(tm); tm._at = 42.1; S.rows.push(tm);
    S.site2 = wt(1720, 76, '<span class="wpill" style="direction:ltr">waznsy.com</span>', 'font-weight:800'); S.site2._at = 42.5;

    // عمق: بطاقات حقيقية مغبّشة ورا، ودوائر ضو قدّام
    const rr = rng(5);
    const props = [['debts-tall', B.debts.stat[0]], ['cash-tall', B.cash.card[0]], ['debts-tall', B.debts.row[3]], ['stmt-tall', B.stmt.stat[1]], ['debts-tall', B.debts.stat[2]]];
    S.props = [];
    for (let i = 0; i < 20; i++) {
      const [nm, b] = props[i % props.length];
      const x = 800 - i * 520, y = (i % 2 ? 1 : -1) * (900 + rr() * 320);
      const el = cropEl(nm, b, { cls: 'sh2', offY: 66 });
      const n = new Node(el, b.w, b.h, { x: x + (rr() - 0.5) * 200, y, z: 1500 + rr() * 1100, k: 4.0 + rr() * 1.6, rot: (rr() - 0.5) * 14, dof: true });
      n.base = { x: n.x, y: n.y }; n.ph = rr() * 6.28; n.opBase = 0.42; S.props.push(n);
    }
    S.bokeh = [];
    for (let i = 0; i < 20; i++) {
      const x = 600 - i * 470 + (rr() - 0.5) * 300, y = (i % 2 ? 1 : -1) * (520 + rr() * 260);
      const el = document.createElement('div'); el.className = 'bokeh'; const c = i % 3 === 0 ? '255,214,130' : i % 3 === 1 ? '95,224,191' : '255,255,255';
      el.style.background = `radial-gradient(closest-side, rgba(${c},.55), rgba(${c},.22) 55%, rgba(${c},0))`;
      const s = 90 + rr() * 100; const n = new Node(el, s, s, { x, y, z: -620 - rr() * 260 }); n.base = { x, y }; n.ph = rr() * 6.28; S.bokeh.push(n);
    }
  }

  // ───────── الكاميرا ─────────
  const MOVES = [
    { t0: 10.3, t1: 10.3, to: { x: DBX, y: 0 } },
    { t0: 17.1, t1: 17.65, to: { x: SX, y: 0 }, bump: 180, ty: 7 },
    { t0: 21.0, t1: 21.55, to: { x: MX2, y: 0 }, bump: 180, ty: 7 },
    { t0: 25.15, t1: 25.65, to: { x: CHX, y: 0 }, bump: 170, ty: 7 },
    { t0: 28.5, t1: 29.05, to: { x: STX, y: 0 }, bump: 180, ty: 7 },
  ];
  const zKeys = [[0, -1480], [10.3, -1360], [10.31, -1420]];
  for (let i = 0; i < MOVES.length; i++) { const m = MOVES[i], nx = MOVES[i + 1]; zKeys.push([m.t1 + 0.001, -1420], [nx ? nx.t0 : 47, -1345]); }
  const zDrift = track(zKeys.sort((a, b) => a[0] - b[0]));
  function camera(t) {
    let pos = { x: HX, y: 0 }, bump = 0, ty = 0, tx = 0;
    for (const m of MOVES) {
      if (t >= m.t1) { pos = m.to; continue; }
      if (t > m.t0) { const pl = (t - m.t0) / (m.t1 - m.t0), p = eioS(pl), s = Math.sin(Math.PI * pl); pos = { x: lerp(pos.x, m.to.x, p), y: lerp(pos.y, m.to.y, p) }; bump = (m.bump || 0) * s; ty = (m.ty || 0) * s; tx = (m.tx || 0) * s; }
      break;
    }
    // بالهوك: الكاميرا بتنزل شوي مع الإيصالات
    const hookY = t < 10.3 ? lerp(-120, 140, eio(seg(t, 3.2, 9.0))) : 0;
    cam.x = pos.x + Math.sin(t * 0.61) * 7; cam.y = pos.y + hookY + Math.cos(t * 0.47) * 6; cam.z = zDrift(t) - bump;
    cam.tiltY = ty; cam.tiltX = tx; cam.roll = Math.sin(t * 0.33) * 0.25;
    world.style.transform = `perspective(3200px) rotateY(${cam.tiltY.toFixed(3)}deg) rotateX(${cam.tiltX.toFixed(3)}deg) rotate(${cam.roll.toFixed(3)}deg)`;
  }

  const off = (arr) => arr.forEach((n) => (n.vis = false));
  const fadeUp = (el, t, a, d = 0.5, dy = 60) => { const e = eo4(seg(t, a, a + d)); el.style.opacity = e.toFixed(3); el.style.transform = `translateY(${((1 - e) * dy).toFixed(1)}px) scale(${lerp(0.94, 1, e).toFixed(4)})`; el.style.filter = e < 1 && e > 0 ? `blur(${((1 - e) * 10).toFixed(1)}px)` : 'none'; return e; };
  const fmt = (v) => Math.round(v).toLocaleString('en-US');

  // ───────── المشاهد ─────────
  function hook(t) {
    const on = t < 10.4;
    textIn(S.q1, t, -1, 3.4); if (S.q1.vis) S.q1.op = 1 - smooth(3.0, 3.4, t);
    // الفقاعة
    const b = S.bub; b.vis = on && t > 1.3 && t < 3.6;
    if (b.vis) { const e = spring(t - 1.35, 6, 10); b.k = e; b.op = seg(t, 1.35, 1.5) * (1 - smooth(3.15, 3.55, t)); b.rot = Math.sin((t - 1.35) * 7) * 4 * Math.exp(-(t - 1.35) * 2.5) - 2; b.y = -300 - smooth(3.15, 3.55, t) * 80; }
    for (const n of S.papers) { n.vis = on && t > n.at; if (!n.vis) continue; const e = spring(t - n.at, 5, 7); n.op = 0.9 * seg(t, n.at, n.at + 0.25) * (1 - smooth(9.24, 9.6, t)); n.k = 1.3 * lerp(0.7, 1, e); n.rot = n.r0 + Math.sin(t * 1.4 + n.at) * 5 + (t > 5.26 && t < 6.6 ? Math.sin(t * 14) * 3 : 0); n.blur = smooth(9.24, 9.6, t) * 10; }
    for (const n of S.wait) { if (!on || t > 9.5) { n.vis = false; continue; } tagIn(n, t, n.at, n.r); if (n.vis) n.op = 1 - smooth(9.2, 9.45, t); }
    const k = S.khalas; k.vis = on && t > 9.2;
    if (k.vis) { const e = spring(t - 9.24, 7, 12); k.k = lerp(2.2, 1, Math.min(1, e)) * (e > 1 ? e : 1); k.op = seg(t, 9.22, 9.32); k.rot = -7; }
  }
  function logo(t) {
    const A = 9.95, R = 1320 * eo3(seg(t, A, A + 0.5));
    const on = t > A - 0.02 && t < 13.4; wipe.style.display = on ? 'block' : 'none'; wipeFg.style.display = on ? 'block' : 'none'; X.wipeR = on ? R : 0; X.iconS = 0; if (!on) return;
    const out = smooth(12.95, 13.3, t);
    wipe.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`; wipe.style.opacity = (1 - out).toFixed(3); wipeFg.style.opacity = (1 - out).toFixed(3);
    animCaption(S.logoCap, t); animCaption(S.logoCap2, t);
    const k = spring(t - 11.6, 6.5, 9.5);
    S.icon.style.opacity = seg(t, 11.6, 11.7).toFixed(3);
    S.icon.style.transform = `scale(${(k * (1 + out * 0.4)).toFixed(4)})`; X.iconS = t > 11.6 ? k : 0;
    const rp = seg(t, 11.64, 12.5); S.ring.style.opacity = (rp > 0 ? (1 - eo3(rp)) * 0.7 : 0).toFixed(3); S.ring.style.transform = `scale(${(1 + eo3(rp) * 1.7).toFixed(3)})`;
  }
  function debts(t) {
    if (!(t > 12.8 && t < 17.8)) { off([S.dStat, ...S.dRows, ...S.dTags, S.tapD]); return; }
    popIn(S.dStat, t, 13.0, { ry: 6 }); S.dStat.k *= 1 - Math.sin(Math.PI * seg(t, 13.42, 13.62)) * 0.06;
    const rp = seg(t, 13.45, 14.1); S.tapD.vis = rp > 0 && rp < 1; S.tapD.k = 1 + eo3(rp) * 3.2; S.tapD.op = (1 - rp) * 0.8; S.tapD.el.style.borderColor = 'rgba(23,165,135,.85)';
    S.dRows.forEach((n, i) => popIn(n, t, 13.96 + i * 0.18, { ph: i, ry: i % 2 ? 6 : -6 }));
    tagIn(S.dTags[0], t, 15.02, -4); tagIn(S.dTags[1], t, 15.44, 4); tagIn(S.dTags[2], t, 16.76, -3);
  }
  // البيع على الجوال
  function sale(t) {
    const ph = S.phone; ph.vis = t > 17.2 && t < 19.85;
    if (!(t > 17.2 && t < 21.6)) { off([S.cash, S.cnt, ...S.saleT]); return; }
    const inn = eo4(seg(t, 17.3, 17.9)), drop = ei3(seg(t, 19.3, 19.8)); ph.k = 1.32 * lerp(0.84, 1, inn); ph.op = seg(t, 17.3, 17.5) * (1 - drop); ph.y = 250 + drop * 1600; ph.blur = drop * 8;
    ph.ry = lerp(-13, 0, eo4(seg(t, 17.3, 18.2))) + Math.sin(t * 0.8) * 1.6; ph.rx = Math.sin(t * 0.6) * 0.8;
    S.edge.style.transform = `translate(${(ph.ry * 0.7).toFixed(2)}px, 2px)`;
    S.gloss.style.backgroundPosition = `${(50 + ph.ry * 9 + t * 3).toFixed(1)}% 0`;
    const T1 = 17.9, T2 = 18.35, T3 = 18.84;
    S.scr.pos1.style.opacity = seg(t, T1, T1 + 0.1).toFixed(3); S.scr.pos2.style.opacity = seg(t, T2, T2 + 0.1).toFixed(3); S.scr.paid.style.opacity = seg(t, T3 + 0.05, T3 + 0.2).toFixed(3);
    const t0 = BOX.pos0.tile[0], t2 = BOX.pos0.tile[2], bar = BOX.pos2.bar[0];
    const A = { x: 210, y: 650 }, Bp = { x: t0.x + t0.w / 2, y: t0.y + t0.h / 2 }, Cp = { x: t2.x + t2.w / 2, y: t2.y + t2.h / 2 }, Dp = { x: bar.x + bar.w / 2, y: bar.y + bar.h / 2 };
    let dp;
    if (t < T1) { const p = eio(seg(t, 17.6, T1 - 0.04)); dp = { x: lerp(A.x, Bp.x, p), y: lerp(A.y, Bp.y, p) }; }
    else if (t < T2) { const p = eio(seg(t, T1 + 0.08, T2 - 0.04)); dp = { x: lerp(Bp.x, Cp.x, p), y: lerp(Bp.y, Cp.y, p) }; }
    else { const p = eio(seg(t, T2 + 0.08, T3 - 0.04)); dp = { x: lerp(Cp.x, Dp.x, p), y: lerp(Cp.y, Dp.y, p) }; }
    const press = Math.max(1 - Math.abs(t - T1) / 0.09, 1 - Math.abs(t - T2) / 0.09, 1 - Math.abs(t - T3) / 0.09, 0);
    S.dot.style.left = dp.x + 'px'; S.dot.style.top = dp.y + 'px'; S.dot.style.opacity = (seg(t, 17.55, 17.7) * (1 - seg(t, T3 + 0.1, T3 + 0.3))).toFixed(3); S.dot.style.transform = `scale(${(1 - press * 0.22).toFixed(3)})`;
    const tapT = t >= T3 ? T3 : t >= T2 ? T2 : T1, rpos = t >= T3 ? Dp : t >= T2 ? Cp : Bp, rp = seg(t, tapT, tapT + 0.45);
    S.ringT.style.left = rpos.x + 'px'; S.ringT.style.top = rpos.y + 'px'; S.ringT.style.opacity = (t >= T1 ? (1 - rp) * 0.9 : 0).toFixed(3); S.ringT.style.transform = `scale(${(1 + eo3(rp) * 1.6).toFixed(3)})`;
    tagIn(S.saleT[0], t, 17.6, -4); tagIn(S.saleT[1], t, 18.9, 4); for (const n of S.saleT) if (n.vis) n.op = 1 - smooth(19.3, 19.6, t);
    popIn(S.cash, t, 19.5, { ry: 6 });
    S.cnt.vis = t > 19.7; if (S.cnt.vis) { S.cnt.op = seg(t, 19.7, 19.9); S.cnt.k = spring(t - 19.7, 6, 9); const v = 3300 * eo3(seg(t, 19.94, 20.9)); S.cntSpan.textContent = '+' + fmt(v) + ' ل.س'; S.cash.k *= 1 + Math.sin(Math.PI * seg(t, 20.85, 21.2)) * 0.05; }
  }
  function menus(t) {
    if (!(t > 21.0 && t < 25.8)) { off([S.mFull, S.mLite, S.mStrike, S.mOk]); return; }
    // القائمة الكاملة: طويلة وعم تنزل، بعدين بتتشطب وبتطفى
    const F = S.mFull; F.vis = t < 24.6; if (F.vis) {
      popIn(F, t, 21.25, { ry: -8 }); const vis = 760; F.size(320, vis); const sc = (F.fullH - vis) * eio(seg(t, 21.6, 23.4)); F.im.style.top = -sc + 'px';
      const fo = smooth(23.94, 24.5, t); F.op *= 1 - fo * 0.85; F.blur = fo * 6; F.k *= 1 - fo * 0.12;
    }
    const sk = S.mStrike; sk.vis = t > 22.85 && t < 24.6; if (sk.vis) { sk.k = spring(t - 22.9, 6.5, 11); sk.rot = -5; sk.op = 1 - smooth(23.94, 24.4, t); }
    const L = S.mLite; L.vis = t > 23.9; if (L.vis) { popIn(L, t, 23.94, { ry: 8 }); L.size(320, L.fullH); }
    tagIn(S.mOk, t, 24.3, 3); if (S.mOk.vis) { S.mOk.x = MX2 + 200; S.mOk.y = -270; }
  }
  function cheap(t) {
    if (!(t > 25.2 && t < 29.2)) { off([S.cheap, S.wifi]); return; }
    const c = S.cheap; c.vis = t > 26.2; if (c.vis) { const e = spring(t - 26.24, 7, 12); c.k = lerp(2.4, 1, Math.min(1, e)) * (e > 1 ? e : 1); c.op = seg(t, 26.22, 26.32); c.rot = -8; }
    const w = S.wifi; w.vis = t > 27.5; if (w.vis) { w.k = spring(t - 27.56, 6.5, 9); w.op = seg(t, 27.5, 27.7); w.rot = Math.sin(t * 1.2) * 3; }
  }
  function stmt(t) {
    if (!(t > 28.6 && t < 32.6)) { off([S.sStat, S.sStat2, S.sTable, S.wa, S.waRing]); return; }
    popIn(S.sStat, t, 29.0, { ry: 6 }); popIn(S.sStat2, t, 29.15, { ry: -6, ph: 1 }); popIn(S.sTable, t, 30.48, { ph: 2 });
    popIn(S.wa, t, 30.9, { ph: 3, rise: 160 }); S.wa.k *= 1 + Math.sin(Math.PI * seg(t, 31.28, 31.7)) * 0.1;
    const rp = seg(t, 31.3, 31.95); S.waRing.vis = rp > 0 && rp < 1; S.waRing.k = 1 + eo3(rp) * 3.6; S.waRing.op = (1 - rp) * 0.9;
  }
  function depth(t) {
    for (const n of S.props) { n.x = n.base.x + Math.sin(t * 0.21 + n.ph) * 40; n.y = n.base.y + Math.cos(t * 0.17 + n.ph) * 46; n.op = n.opBase; }
    for (const n of S.bokeh) { n.x = n.base.x + Math.sin(t * 0.3 + n.ph) * 30; n.y = n.base.y + Math.cos(t * 0.26 + n.ph) * 34; n.op = 0.9; }
  }
  function outro(t) {
    const on = t > 31.9; S.w2.style.display = on ? 'block' : 'none'; S.f2.style.display = on ? 'block' : 'none'; X.wipeR2 = 0; if (!on) return;
    const R = 1320 * eo3(seg(t, 31.95, 32.5)); X.wipeR2 = R; S.w2.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`;
    const o1 = smooth(40.3, 40.6, t);
    const ik = spring(t - 32.18, 6.5, 9.5); S.eIcon.style.display = t > 32.1 && o1 < 1 ? 'block' : 'none'; S.eIcon.style.opacity = (seg(t, 32.18, 32.3) * (1 - o1)).toFixed(3); S.eIcon.style.transform = `scale(${ik.toFixed(4)}) rotate(${(Math.sin(t * 0.9) * 1.5).toFixed(2)}deg)`;
    animCaption(S.c1, t); animCaption(S.c2, t); animCaption(S.c3, t);
    if (t > S.site._at - 0.05 && o1 < 1) { S.site.style.display = 'block'; fadeUp(S.site, t, S.site._at); S.site.style.opacity = (parseFloat(S.site.style.opacity) * (1 - o1)).toFixed(3); } else S.site.style.display = 'none';
    animCaption(S.aTitle, t);
    for (const d of S.rows) { d.style.display = t > d._at - 0.05 ? 'flex' : 'none'; const e = eo4(seg(t, d._at, d._at + 0.45)); d.style.opacity = e.toFixed(3); d.style.transform = `translateX(${((1 - e) * -90).toFixed(1)}px) scale(${lerp(0.96, 1, e).toFixed(4)})`; }
    if (t > S.site2._at - 0.05) { S.site2.style.display = 'block'; fadeUp(S.site2, t, S.site2._at); } else S.site2.style.display = 'none';
  }

  function state(t) {
    camera(t); background(t); depth(t); hook(t); logo(t); debts(t); sale(t); menus(t); cheap(t); stmt(t); outro(t);
    for (const c of S.caps) animCaption(c, t);
  }
  window.render = (t) => {
    state(t);
    for (const n of nodes) n.apply();
    gx.putImageData(grains[Math.floor(t * 30) % 3], 0, 0);
    fadeEl.style.opacity = (smooth(window.DURATION - 0.35, window.DURATION - 0.02, t)).toFixed(3);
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
    mx = Math.max(mx, Math.abs(b.x.wipeR - a.x.wipeR) * 0.8, Math.abs(b.x.wipeR2 - a.x.wipeR2) * 0.8, Math.abs(b.x.iconS - a.x.iconS) * 180);
    return mx;
  };

  (async () => {
    await Promise.all([900, 800, 700, 600].map((w) => document.fonts.load(`${w} 100px Alexandria`, 'عندك محل 150 waznsy')));
    await document.fonts.ready;
    build();
    await Promise.all(pending);
    window.render(0);
    window.READY = true;
  })();
})();

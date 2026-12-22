
  // ───────── إعلان سوريا المحلي (30 ث) ─────────
  const AGENTS = [
    ['زاجل التجارية', 'إدلب', '+352 681 520 222'],
    ['Digital World', 'إدلب · نقطة بيع', '0988 715 555'],
    ['شام تك التقني', 'الدانا', '0954 518 116'],
    ['LaptopHome', 'حماة', '0937 205 475'],
    ['الباشا', 'دمشق', '0944 340 700'],
    ['اسكوبار تيك', 'طرطوس', '0969 299 799'],
    ['جيغا تك', 'عزاز', '0996 994 636'],
  ];

  function build() {
    const B = BOX;
    // ── الهوك: الديون عالدفتر ──
    S.h1 = bigText([[['لسّاتك', 0.02], ['عم', 0.8], ['تكتب', 0.98]]], 120, { x: RX, y: -760, weight: 800 });
    const pr = rng(7);
    S.papers = [[-330, -520, -14], [360, -420, 11], [-400, 120, 9], [400, 200, -12], [40, -260, 4], [-80, 420, -7]].map(([dx, dy, rot], i) => {
      const w = document.createElement('div'); w.className = 'paper sh2'; w.style.cssText = 'position:absolute;border-radius:6px;overflow:hidden';
      const im = img('receipt'); im.style.cssText = 'position:absolute;left:0;top:0;width:266px;height:330px'; w.appendChild(im);
      const n = new Node(w, 266, 330, { x: RX + dx, y: -80 + dy, z: 260 + pr() * 500, k: 1.25, rot, dof: true }); n.vis = false; n.at = 0.3 + i * 0.28; n.r0 = rot; return n;
    });
    S.mess = [['الديون', 'tagr', 1.24, 190, -430, -5, 96], ['عالدفتر؟', 'tagw', 1.6, -170, -200, 4, 96]].map(([tx, cls, at, dx, dy, rot, sz]) => { const n = tag(tx, cls, RX + dx, -80 + dy, sz); n.at = at; n.r = rot; return n; });
    S.e1 = bigText([[['وآخر', 2.46], ['الشهر', 3.0]]], 110, { x: RX, y: 330, weight: 800, color: '#14957c' });
    S.e2 = bigText([[['ما', 3.34], ['بتعرف', 3.5]]], 110, { x: RX, y: 500, weight: 800 });
    S.e3 = bigText([[['قدّيش', 3.8], ['ربحت؟', 4.08, { hl: 1 }]]], 190, { x: RX, y: 760 });

    // ── اللوغو فوق الأخضر ──
    S.logoCap = caption(400, 120, 5.0, 9.0, [{ w: [['جرّب', 5.22], ['وزن', 5.54, { hl: 1 }]] }], { parent: wipeFg, color: '#fff', dark: true });
    S.logoCap2 = caption(1300, 84, 6.2, 9.0, [{ w: [['برنامج', 6.26], ['محاسبة', 6.84], ['سوري', 7.34, { hl: 1 }]] }], { parent: wipeFg, color: '#fff', dark: true });
    S.logoCap3 = caption(1480, 76, 7.9, 9.0, [{ w: [['بيشتغل', 7.92], ['بلا', 8.46], ['إنترنت', 8.68, { hl: 1 }]] }], { parent: wipeFg, color: '#fff', dark: true });
    S.ring = document.createElement('div'); S.ring.style.cssText = 'position:absolute;left:540px;top:880px;width:340px;height:340px;margin:-170px 0 0 -170px;border-radius:50%;border:6px solid rgba(255,255,255,.7)'; wipeFg.appendChild(S.ring);
    S.icon = img('icon'); S.icon.style.cssText = 'position:absolute;left:540px;top:880px;width:340px;height:340px;margin:-170px 0 0 -170px;border-radius:76px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; wipeFg.appendChild(S.icon);

    // ── البيع: الجوال ← الفاتورة ← الإيصال ──
    const P0 = mkPhone(['pos0', 'pos1', 'pos2']);
    S.scr = P0.scr; S.gloss = P0.gloss; S.edge = P0.edge;
    S.ringT = document.createElement('div'); S.ringT.className = 'ring'; P0.screen.appendChild(S.ringT);
    S.dot = document.createElement('div'); S.dot.className = 'dot'; P0.screen.appendChild(S.dot);
    S.scan = document.createElement('div'); S.scan.style.cssText = 'position:absolute;left:30px;right:30px;height:4px;border-radius:4px;background:#f0524f;box-shadow:0 0 18px 4px rgba(240,82,79,.55);opacity:0'; P0.screen.appendChild(S.scan);
    S.phone = new Node(P0.pel, 408, 862, { x: 0, y: 380, z: 0, k: 1.66 });
    const bar = B.pos2.bar[0], heroB = B.invoice.hero[0];
    const mel = document.createElement('div'); mel.className = 'crop sh'; mel.style.background = '#0f6e5c';
    S.mBar = cropEl('pos2', bar, { r: 0 }); S.mBar.style.cssText += ';position:absolute;left:0;top:50%;width:366px;height:' + bar.h + 'px;margin-top:' + -bar.h / 2 + 'px';
    S.mHero = cropEl('invoice-tall', heroB, { r: 0, offY: 66 }); S.mHero.style.cssText += ';position:absolute;left:0;top:50%;width:366px;height:' + heroB.h + 'px;margin-top:' + -heroB.h / 2 + 'px';
    mel.appendChild(S.mHero); mel.appendChild(S.mBar);
    S.morph = new Node(mel, 366, bar.h, { z: -40 }); S.barBox = bar; S.heroBox = heroB;
    const pw = 290, phh = 360, padX = 70, padT = 70;
    const wrap = document.createElement('div'); wrap.className = 'paperwrap';
    const paper = document.createElement('div'); paper.className = 'paper'; paper.style.cssText = `left:${padX}px;top:${padT}px;width:${pw}px;height:${phh}px`;
    const teeth = 22; let poly = '';
    for (let i = 0; i <= teeth; i++) poly += `${((i / teeth) * 100).toFixed(2)}% ${i % 2 ? 0 : 1.6}%,`;
    paper.style.clipPath = `polygon(${poly}100% 100%,0% 100%)`;
    const rim = img('receipt'); rim.style.cssText = 'left:12px;top:17px;width:266px;height:330px'; paper.appendChild(rim);
    wrap.appendChild(paper); S.paper = paper;
    S.receipt = new Node(wrap, pw + padX * 2, phh + padT, { z: -20 }); S.paperH = phh;

    // ── المخزون بينقص ──
    S.tiles = [0, 2].map((idx, i) => {
      const b = B.pos0.tile[idx];
      const el = cropEl('pos0', b, { cls: 'sh' });
      const ab = B.pos0.tile[i ? 1 : 0];
      const after = img('paid'); after.style.cssText = `position:absolute;max-width:none;width:390px;height:844px;left:${-ab.x}px;top:${-ab.y}px;opacity:0`; el.appendChild(after);
      const n = new Node(el, b.w, b.h, { x: KX + (i ? -226 : 226), y: 70, z: 0, k: 3.62 }); n.after = after; n.at = i ? 12.7 : 12.58; n.i = i;
      const chip = document.createElement('div'); chip.className = 'chip'; chip.textContent = '−1'; chip.style.fontSize = '54px'; chip.style.lineHeight = '92px';
      n.chip = new Node(chip, 132, 92, { x: n.x - 70, y: n.y + 95, z: -30 }); n.chip.zi = 5;
      return n;
    });
    // ── الربح ──
    S.pNet = hero('home2-tall', B.home2.dpnet[0], LX, -40, 2.6); S.pKv = hero('home2-tall', { ...B.home2.dpkv[0], r: 16 }, LX, 440, 2.3);
    S.pRing = ringNode(LX, -40);
    S.pTag = tag('كل يوم', 'tagg', LX + 230, -300, 60);
    // ── الديون + الواتساب ──
    S.dStat = hero('debts-tall', B.debts.stat[0], DX + 215, -200, 2.3);
    S.dStat2 = hero('debts-tall', B.debts.stat[1], DX - 215, -200, 2.3);
    S.dRow = hero('debts-tall', B.debts.row[0], DX, 290, 2.2, { rot: -1.5 });
    S.dTag = [tag('إلك', 'tagg', DX + 250, -400, 54), tag('عليك', 'tagr', DX - 250, -400, 54)];
    S.wa = hero('debts-tall', { x: 220, y: 104, w: 156, h: 44, r: 22 }, DX, 730, 3.4);
    S.waRing = ringNode(DX, 730, 'rgba(37,211,102,.9)');
    S.waTag = tag('بكبسة', 'tagw', DX + 250, 560, 56);
    // ── الأجهزة + العملات ──
    const lap = document.createElement('div'); lap.className = 'lap'; lap.innerHTML = '<div class="scr"></div>';
    const dim = img('desk'); lap.firstChild.appendChild(dim);
    S.lap = new Node(lap, 1316, 836, { x: VX, y: -110, k: 0.6 }); S.lap.k0 = 0.6; S.lap.y0 = -110; S.lap.r0 = 0; S.lap.vis = false;
    const lb = document.createElement('div'); lb.className = 'lapbase';
    S.lapB = new Node(lb, 1460, 46, { x: VX, y: 0, k: 0.66, z: -2 }); S.lapB.vis = false;
    const P1 = mkPhone(['home2']); S.ph1 = new Node(P1.pel, 408, 862, { x: VX + 215, y: 560, k: 0.8 }); S.ph1.vis = false; S.ph1g = P1.gloss;
    const P2 = mkPhone(['pos2'], true); S.ph2 = new Node(P2.pel, 408, 862, { x: VX - 215, y: 560, k: 0.8 }); S.ph2.vis = false; S.ph2g = P2.gloss;
    S.vTag = [tag('كمبيوتر', 'tagw', VX + 300, -330, 48), tag('أندرويد', 'tagg', VX + 300, 260, 46), tag('آيفون', 'tagg', VX - 300, 260, 46)];
    S.curT = [tag('ل.س', 'tagg', VX + 280, -520, 80), tag('$', 'tagw', VX - 280, -520, 80)];
    S.curT[0].at = 20.76; S.curT[1].at = 21.46;

    // عمق: بطاقات حقيقية مغبّشة ورا، ودوائر ضو قدّام
    const rr = rng(5);
    const props = [['home2-tall', B.home2.stat[0]], ['home2-tall', B.home2.stat[1]], ['cash-tall', B.cash.card[0]], ['debts-tall', B.debts.stat[0]], ['watch-tall', B.watch.stat[2]], ['home2-tall', B.home2.dpnet[0]], ['watch-tall', B.watch.stat[0]]];
    S.props = [];
    for (let i = 0; i < 24; i++) {
      const [nm, b] = props[i % props.length];
      const x = 3700 - i * 520, y = (i % 2 ? 1 : -1) * (900 + rr() * 320);
      const el = cropEl(nm, b, { cls: 'sh2', offY: 66 });
      const n = new Node(el, b.w, b.h, { x: x + (rr() - 0.5) * 200, y, z: 1500 + rr() * 1100, k: 4.2 + rr() * 1.6, rot: (rr() - 0.5) * 14, dof: true });
      n.base = { x: n.x, y: n.y }; n.ph = rr() * 6.28; n.opBase = 0.45; S.props.push(n);
    }
    S.bokeh = [];
    for (let i = 0; i < 24; i++) {
      const x = 3400 - i * 520 + (rr() - 0.5) * 300, y = (i % 2 ? 1 : -1) * (520 + rr() * 260);
      const el = document.createElement('div'); el.className = 'bokeh'; const c = i % 3 === 0 ? '255,214,130' : i % 3 === 1 ? '95,224,191' : '255,255,255';
      el.style.background = `radial-gradient(closest-side, rgba(${c},.55), rgba(${c},.22) 55%, rgba(${c},0))`;
      const s = 90 + rr() * 100; const n = new Node(el, s, s, { x, y, z: -620 - rr() * 260 }); n.base = { x, y }; n.ph = rr() * 6.28; S.bokeh.push(n);
    }

    // كابشنات فوق
    S.caps = [
      caption(256, 96, 9.46, 10.55, [{ sm: true, size: 64, w: [['بتبيع', 9.46]] }, { w: [['بالباركود', 10.0, { hl: 1 }]] }]),
      caption(256, 96, 10.68, 11.8, [{ sm: true, size: 64, w: [['بتطبع', 10.68]] }, { w: [['الفاتورة', 11.14, { hl: 1 }]] }]),
      caption(256, 90, 11.96, 13.55, [{ sm: true, size: 64, w: [['والمخزون', 11.96]] }, { w: [['بينقص', 12.58], ['لحالو', 13.06, { hl: 1 }]] }]),
      caption(256, 96, 13.84, 15.2, [{ sm: true, size: 64, w: [['بتعرف', 13.84]] }, { w: [['ربحك', 14.34, { hl: 1 }]] }]),
      caption(256, 92, 15.38, 16.5, [{ sm: true, size: 64, w: [['ومين', 15.38]] }, { w: [['إلك', 15.88], ['عندو', 16.04, { hl: 1 }]] }]),
      caption(256, 88, 16.62, 18.4, [{ sm: true, size: 64, w: [['وبتطالبو', 16.62]] }, { w: [['عالواتساب', 17.26, { hl: 1 }]] }]),
      caption(256, 86, 18.98, 20.6, [{ sm: true, size: 64, w: [['عالكمبيوتر', 18.98]] }, { w: [['وعالجوال', 19.86, { hl: 1 }]] }]),
      caption(240, 96, 20.7, 22.3, [{ w: [['بالليرة', 20.76, { hl: 1 }], ['وبالدولار', 21.46]] }]),
    ];

    // ── الخاتمة فوق الأخضر ──
    const stage = document.getElementById('stage');
    S.w2 = document.createElement('div'); S.w2.className = 'lay'; S.w2.style.cssText += ';background:radial-gradient(120% 90% at 30% 18%, #1fb393 0%, #12806a 42%, #0b5b4b 100%);display:none';
    S.f2 = document.createElement('div'); S.f2.className = 'lay'; S.f2.style.display = 'none';
    stage.insertBefore(S.w2, hud); stage.insertBefore(S.f2, hud);
    const wt = (y, size, html, extra = '') => { const d = document.createElement('div'); d.className = 'wt'; d.style.cssText += `;top:${y}px;font-size:${size}px;${extra}`; d.innerHTML = html; S.f2.appendChild(d); return d; };
    // المرحلة 1: جرّبو 7 أيام ببلاش
    S.eIcon = img('icon'); S.eIcon.style.cssText = 'position:absolute;left:540px;top:380px;width:260px;height:260px;margin:-130px 0 0 -130px;border-radius:58px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; S.f2.appendChild(S.eIcon);
    S.c1 = caption(560, 120, 22.7, 24.25, [{ w: [['جرّبو', 22.76]] }], { parent: S.f2, color: '#fff', dark: true });
    S.c2 = wt(780, 300, '<span style="direction:ltr;display:inline-block">7</span> أيام', 'line-height:1.15;color:#eafff7;text-shadow:0 40px 70px rgba(0,40,30,.35)');
    S.c3 = caption(1200, 130, 23.8, 24.25, [{ w: [['ببلاش', 23.86, { hl: 1 }]] }], { parent: S.f2, color: '#fff', dark: true });
    // المرحلة 2: الوكلاء ونقاط البيع
    S.aTitle = caption(190, 70, 24.45, 99, [{ w: [['وكلاءنا', 24.52], ['قرابك', 25.24, { hl: 1 }], ['بكل', 25.72], ['المحافظات', 26.16]] }], { parent: S.f2, color: '#fff', dark: true });
    const ast = document.createElement('style');
    ast.textContent = `.agr{position:absolute;left:70px;width:940px;height:112px;border-radius:30px;background:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 34px;box-sizing:border-box;direction:rtl;box-shadow:0 22px 40px -22px rgba(0,30,22,.55)}
    .agr .nm{font-weight:900;font-size:44px;color:#0b2a24;line-height:1.1;white-space:nowrap}
    .agr .ct{font-weight:700;font-size:28px;color:#14957c;margin-top:4px;white-space:nowrap}
    .agr .ph{direction:ltr;font-weight:800;font-size:42px;color:#0f6e5c;white-space:nowrap;background:#e9f8f3;border-radius:999px;padding:6px 22px}
    .agr.team{background:linear-gradient(135deg,#ffe29a,#e7b75a);height:150px}
    .agr.team .ct{color:#6b4a0a}.agr.team .ph{background:rgba(255,255,255,.55);color:#4a3306;font-size:38px;padding:4px 18px}`;
    document.head.appendChild(ast);
    S.rows = AGENTS.map(([nm, ct, ph], i) => {
      const d = document.createElement('div'); d.className = 'agr'; d.style.top = 420 + i * 128 + 'px';
      d.innerHTML = `<div><div class="nm" dir="auto">${nm}</div><div class="ct">${ct}</div></div><div class="ph">${ph}</div>`;
      S.f2.appendChild(d); d._at = 24.7 + i * 0.16; return d;
    });
    const tm = document.createElement('div'); tm.className = 'agr team'; tm.style.top = 420 + 7 * 128 + 24 + 'px';
    tm.innerHTML = `<div><div class="nm">فريق وزن</div><div class="ct">واتساب</div></div><div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end"><div class="ph">0968 037 609</div><div class="ph">0980 072 891</div></div>`;
    S.f2.appendChild(tm); tm._at = 26.0; S.rows.push(tm);
    S.site = wt(1730, 76, '<span class="wpill" style="direction:ltr">waznsy.com</span>', 'font-weight:800'); S.site._at = 26.4;
  }

  // ───────── الكاميرا ─────────
  const MOVES = [
    { t0: 2.25, t1: 2.8, to: { x: RX, y: 620 }, bump: 140, tx: 5 },
    { t0: 9.0, t1: 9.0, to: { x: 0, y: 0 } },
    { t0: 11.75, t1: 12.3, to: { x: KX, y: 0 }, bump: 190, ty: 7 },
    { t0: 13.45, t1: 14.0, to: { x: LX, y: 0 }, bump: 170, ty: 7 },
    { t0: 15.05, t1: 15.55, to: { x: DX, y: 0 }, bump: 170, ty: 7 },
    { t0: 18.4, t1: 18.95, to: { x: VX, y: 0 }, bump: 190, ty: 7 },
  ];
  const zKeys = [[0, -1480], [2.25, -1390], [2.8, -1420], [9.0, -1360]];
  for (let i = 1; i < MOVES.length; i++) { const m = MOVES[i], nx = MOVES[i + 1]; zKeys.push([m.t1 + 0.001, -1420], [nx ? nx.t0 : 31, -1345]); }
  const zDrift = track(zKeys);
  function camera(t) {
    let pos = { x: RX, y: -80 }, bump = 0, ty = 0, tx = 0;
    for (const m of MOVES) {
      if (t >= m.t1) { pos = m.to; continue; }
      if (t > m.t0) { const pl = (t - m.t0) / (m.t1 - m.t0), p = eioS(pl), s = Math.sin(Math.PI * pl); pos = { x: lerp(pos.x, m.to.x, p), y: lerp(pos.y, m.to.y, p) }; bump = (m.bump || 0) * s; ty = (m.ty || 0) * s; tx = (m.tx || 0) * s; }
      break;
    }
    cam.x = pos.x + Math.sin(t * 0.61) * 7; cam.y = pos.y + Math.cos(t * 0.47) * 6; cam.z = zDrift(t) - bump;
    cam.tiltY = ty; cam.tiltX = tx; cam.roll = Math.sin(t * 0.33) * 0.25;
    world.style.transform = `perspective(3200px) rotateY(${cam.tiltY.toFixed(3)}deg) rotateX(${cam.tiltX.toFixed(3)}deg) rotate(${cam.roll.toFixed(3)}deg)`;
  }

  const off = (arr) => arr.forEach((n) => (n.vis = false));
  const fadeUp = (el, t, a, d = 0.5, dy = 60) => { const e = eo4(seg(t, a, a + d)); el.style.opacity = e.toFixed(3); el.style.transform = `translateY(${((1 - e) * dy).toFixed(1)}px) scale(${lerp(0.94, 1, e).toFixed(4)})`; el.style.filter = e < 1 && e > 0 ? `blur(${((1 - e) * 10).toFixed(1)}px)` : 'none'; return e; };

  // ───────── المشاهد ─────────
  function hook(t) {
    const on = t < 5.3;
    textIn(S.h1, t, -1, 2.3); if (S.h1.vis) { const o = smooth(2.2, 2.5, t); S.h1.op = 1 - o; }
    for (const n of S.papers) { n.vis = on && t > n.at; if (!n.vis) continue; const e = spring(t - n.at, 5, 7); n.op = 0.85 * seg(t, n.at, n.at + 0.25); n.k = 1.25 * lerp(0.7, 1, e); n.rot = n.r0 + Math.sin(t * 0.7 + n.at) * 3; }
    for (const n of S.mess) { if (!on) { n.vis = false; continue; } tagIn(n, t, n.at, n.r); if (n.vis) { const o = smooth(2.3, 2.7, t); n.blur = o * 8; n.op = 1 - o; } }
    for (const n of [S.e1, S.e2, S.e3]) textIn(n, t, 2.2, 5.3);
    if (S.e3.vis) S.e3.k = (S.e3.k0 ??= S.e3.k) * (1 + Math.sin(Math.PI * seg(t, 4.08, 4.6)) * 0.06);
  }
  function logo(t) {
    const A = 4.82, R = 1320 * eo3(seg(t, A, A + 0.55));
    const on = t > A - 0.02 && t < 9.4; wipe.style.display = on ? 'block' : 'none'; wipeFg.style.display = on ? 'block' : 'none'; X.wipeR = on ? R : 0; X.iconS = 0; if (!on) return;
    const out = smooth(9.0, 9.38, t);
    wipe.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`; wipe.style.opacity = (1 - out).toFixed(3);
    animCaption(S.logoCap, t); animCaption(S.logoCap2, t); animCaption(S.logoCap3, t);
    const k = spring(t - 5.54, 6.5, 9.5), z = ei3(seg(t, 8.85, 9.35));
    S.icon.style.opacity = (seg(t, 5.54, 5.64) * (1 - smooth(9.1, 9.35, t))).toFixed(3);
    S.icon.style.transform = `scale(${(k * (1 + z * 5.2)).toFixed(4)})`; X.iconS = t > 5.54 && t < 9.35 ? k * (1 + z * 5.2) : 0;
    const rp = seg(t, 5.58, 6.4); S.ring.style.opacity = (rp > 0 ? (1 - eo3(rp)) * 0.7 : 0).toFixed(3); S.ring.style.transform = `scale(${(1 + eo3(rp) * 1.7).toFixed(3)})`;
  }
  // البيع: حركة الإعلان السابق (الزمن الداخلي) على أوقات هالصوت
  const SM = track([[9.1, 8.1], [9.4, 8.5], [9.75, 9.18], [10.05, 9.72], [10.55, 10.2], [11.14, 10.86], [11.9, 11.8], [12.4, 12.6]]);
  const P = (bx, by) => ({ x: S.phone.x + (bx - 195) * S.phone.k, y: S.phone.y + (by - 422) * S.phone.k });
  function sale(T) {
    const t = SM(T);
    const ph = S.phone; ph.vis = T > 9.1 && T < 11.3;
    if (!ph.vis) return;
    const inn = eo4(seg(t, 8.2, 8.9)), drop = ei3(seg(t, 10.34, 10.98));
    ph.k = 1.66 * lerp(0.84, 1, inn); ph.op = seg(t, 8.22, 8.46); ph.y = 380 + drop * 2100; ph.blur = drop * 8;
    ph.ry = lerp(-13, 0, eo4(seg(t, 8.2, 9.1))) + Math.sin(T * 0.8) * 1.6; ph.rx = Math.sin(T * 0.6) * 0.8;
    S.edge.style.transform = `translate(${(ph.ry * 0.7).toFixed(2)}px, 2px)`;
    S.gloss.style.backgroundPosition = `${(50 + ph.ry * 9 + T * 3).toFixed(1)}% 0`;
    S.scr.pos1.style.opacity = seg(t, 9.18, 9.28).toFixed(3); S.scr.pos2.style.opacity = seg(t, 9.72, 9.82).toFixed(3);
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
  function morph(T) {
    const t = SM(T);
    const m = S.morph, bar = S.barBox, hb = S.heroBox; m.vis = T > 10.3 && T < 12.45 && t >= 10.2;
    if (!m.vis) { S.receipt.vis = false; return; }
    const p = eioS(seg(t, 10.2, 10.86)), from = P(bar.x + bar.w / 2, bar.y + bar.h / 2);
    m.x = lerp(from.x, 0, p); m.y = lerp(from.y, 520, p); m.k = lerp(1.66, 2.3, p) * (1 + Math.sin(Math.PI * seg(t, 10.2, 10.86)) * 0.03);
    const hh = lerp(bar.h, hb.h, p); m.size(366, hh); m.el.style.borderRadius = lerp(bar.r, hb.r, p).toFixed(1) + 'px';
    S.mBar.style.opacity = (1 - seg(t, 10.26, 10.5)).toFixed(3); S.mHero.style.opacity = seg(t, 10.28, 10.56).toFixed(3);
    m.ry = Math.sin(Math.PI * seg(t, 10.2, 10.96)) * -9 + Math.sin(T * 0.7) * 1.2; m.rx = Math.sin(Math.PI * seg(t, 10.2, 10.96)) * 5;
    const r = S.receipt, k = 1.55; r.vis = t > 10.8; r.k = k;
    const slot = 520 - (S.heroBox.h * 2.3) / 2 + 6;
    r.x = 0; r.y = slot - (r.h * k) / 2;
    const pl = seg(t, 10.86, 11.8); let pp = eo3(pl); pp = lerp(pp, Math.floor(pp * 16) / 16, 0.3 * (1 - pl));
    S.paper.style.transform = `translateY(${((1 - pp) * (S.paperH + 30)).toFixed(1)}px) rotate(${(Math.sin(T * 2.2) * 0.35 * pp).toFixed(3)}deg)`; X.paper = r.vis ? (1 - pp) * (S.paperH + 30) : 0;
    if (t > 10.8 && t < 11.9) m.k *= 1 - Math.sin(Math.PI * seg(t, 10.82, 11.06)) * 0.022;
  }
  function stock(t) {
    for (const n of S.tiles) {
      const a = 12.0 + n.i * 0.1; n.vis = t > a - 0.05 && t < 14.0;
      const e = spring(t - a, 6.5, 8.5), f = seg(t, n.at, n.at + 0.13), bumpK = 1 + Math.sin(Math.PI * seg(t, n.at - 0.02, n.at + 0.34)) * 0.07;
      n.k = 3.62 * lerp(0.82, 1, e) * bumpK; n.op = seg(t, a, a + 0.18); n.y = 70 + (1 - eo4(seg(t, a, a + 0.5))) * 130;
      n.ry = (n.i ? 7 : -7) * (1 - eo3(seg(t, a, a + 0.8))) + Math.sin(t * 0.9 + n.i) * 1.3; n.rx = Math.sin(t * 0.7 + n.i * 2) * 0.9;
      n.after.style.opacity = f.toFixed(3);
      const c = n.chip, cp = seg(t, n.at, n.at + 0.9); c.vis = n.vis && cp > 0 && cp < 1;
      c.k = spring((t - n.at) * 1.2, 7, 11); c.y = n.y + (n.h * 3.62) / 2 - 6 - eo3(cp) * 70; c.x = n.x - (n.w * 3.62) / 2 + 26; c.op = 1 - smooth(0.7, 1, cp);
    }
  }
  function depth(t) {
    for (const n of S.props) { n.x = n.base.x + Math.sin(t * 0.21 + n.ph) * 40; n.y = n.base.y + Math.cos(t * 0.17 + n.ph) * 46; n.op = n.opBase; }
    for (const n of S.bokeh) { n.x = n.base.x + Math.sin(t * 0.3 + n.ph) * 30; n.y = n.base.y + Math.cos(t * 0.26 + n.ph) * 34; n.op = 0.9; }
  }
  function part2(t) {
    if (t > 13.4 && t < 15.6) {
      popIn(S.pNet, t, 13.9); S.pNet.k *= 1 + Math.sin(Math.PI * seg(t, 14.34, 14.8)) * 0.06; popIn(S.pKv, t, 14.5, { ph: 2 });
      const rp = seg(t, 14.34, 14.98); S.pRing.vis = rp > 0 && rp < 1; S.pRing.k = 1 + eo3(rp) * 3.2; S.pRing.op = (1 - rp) * 0.8;
      tagIn(S.pTag, t, 14.82, -4);
    } else off([S.pNet, S.pKv, S.pRing, S.pTag]);
    if (t > 15.0 && t < 18.95) {
      popIn(S.dStat, t, 15.45, { ry: 6 }); popIn(S.dStat2, t, 15.6, { ry: -6, ph: 1 }); popIn(S.dRow, t, 15.9, { ph: 2 });
      tagIn(S.dTag[0], t, 15.88); tagIn(S.dTag[1], t, 16.04, 3);
      popIn(S.wa, t, 16.62, { ph: 3, rise: 160 }); S.wa.k *= 1 + Math.sin(Math.PI * seg(t, 17.26, 17.7)) * 0.08 + Math.sin(Math.PI * seg(t, 17.96, 18.3)) * 0.1;
      const rp = seg(t, 17.96, 18.6); S.waRing.vis = rp > 0 && rp < 1; S.waRing.k = 1 + eo3(rp) * 3.6; S.waRing.op = (1 - rp) * 0.9;
      tagIn(S.waTag, t, 17.96, -4);
    } else off([S.dStat, S.dStat2, S.dRow, ...S.dTag, S.wa, S.waRing, S.waTag]);
    if (t > 18.3 && t < 22.8) {
      popIn(S.lap, t, 18.98, { ry: 0, rise: 90 }); S.lapB.vis = S.lap.vis; S.lapB.op = S.lap.op; S.lapB.k = S.lap.k; S.lapB.y = S.lap.y + 418 * S.lap.k + 12; S.lapB.ry = S.lap.ry; S.lapB.rx = S.lap.rx;
      for (const [ph, g, a] of [[S.ph1, S.ph1g, 19.86], [S.ph2, S.ph2g, 20.08]]) { ph.k0 = 0.8; ph.y0 = 560; ph.r0 = ph === S.ph1 ? 3 : -3; popIn(ph, t, a, { ry: ph === S.ph1 ? -10 : 10, rise: 160 }); g.style.backgroundPosition = `${(50 + ph.ry * 9 + t * 3).toFixed(1)}% 0`; }
      tagIn(S.vTag[0], t, 19.1, 3); tagIn(S.vTag[1], t, 20.0, -3); tagIn(S.vTag[2], t, 20.2, 3);
      for (const n of S.curT) tagIn(n, t, n.at, n === S.curT[0] ? -5 : 5);
    } else off([S.lap, S.lapB, S.ph1, S.ph2, ...S.vTag, ...S.curT]);
    // الخاتمة
    const on = t > 22.3; S.w2.style.display = on ? 'block' : 'none'; S.f2.style.display = on ? 'block' : 'none'; X.wipeR2 = 0; if (!on) return;
    const R = 1320 * eo3(seg(t, 22.35, 22.9)); X.wipeR2 = R; S.w2.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`;
    const o1 = smooth(24.2, 24.5, t);
    const ik = spring(t - 22.5, 6.5, 9.5); S.eIcon.style.display = t > 22.45 && o1 < 1 ? 'block' : 'none'; S.eIcon.style.opacity = (seg(t, 22.5, 22.62) * (1 - o1)).toFixed(3); S.eIcon.style.transform = `scale(${ik.toFixed(4)}) rotate(${(Math.sin(t * 0.9) * 1.5).toFixed(2)}deg)`;
    animCaption(S.c1, t); animCaption(S.c3, t);
    const pe = spring(t - 23.3, 5.5, 8.5);
    S.c2.style.opacity = (seg(t, 23.3, 23.44) * (1 - o1)).toFixed(3); S.c2.style.transform = `translateY(${(-o1 * 60).toFixed(1)}px) scale(${lerp(0.6, 1, pe).toFixed(4)})`;
    animCaption(S.aTitle, t);
    for (const d of S.rows) { d.style.display = t > d._at - 0.05 ? 'flex' : 'none'; const e = eo4(seg(t, d._at, d._at + 0.45)); d.style.opacity = e.toFixed(3); d.style.transform = `translateX(${((1 - e) * -90).toFixed(1)}px) scale(${lerp(0.96, 1, e).toFixed(4)})`; }
    if (t > S.site._at - 0.05) { S.site.style.display = 'block'; fadeUp(S.site, t, S.site._at); } else S.site.style.display = 'none';
  }

  function state(t) {
    camera(t); background(t); depth(t); hook(t); logo(t); sale(t); morph(t); stock(t); part2(t);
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
    mx = Math.max(mx, Math.abs(b.x.wipeR - a.x.wipeR) * 0.8, Math.abs(b.x.wipeR2 - a.x.wipeR2) * 0.8, Math.abs(b.x.iconS - a.x.iconS) * 180, Math.abs(b.x.paper - a.x.paper) * 1.8);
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

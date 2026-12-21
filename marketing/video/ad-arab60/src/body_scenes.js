
  // ───────── إعلان «كل البلدان العربية» (60 ث) ─────────
  const CITIES = [
    ['riyadh', 'الرياض', 4.28, 'ريال سعودي  ر.س'],
    ['cairo', 'القاهرة', 5.24, 'جنيه مصري  ج.م'],
    ['dubai', 'دبي', 6.1, 'درهم إماراتي  د.إ'],
    ['amman', 'عمّان', 6.8, 'دينار أردني  د.أ'],
    ['baghdad', 'بغداد', 7.66, 'دينار عراقي  د.ع'],
    ['damascus', 'دمشق', 8.52, 'ليرة سورية  ل.س'],
  ];
  const FAN = [['cairo', 'ج.م', 14], ['dubai', 'د.إ', 5], ['riyadh', 'ر.س', 15], ['amman', 'د.أ', 16], ['baghdad', 'د.ع', 0]];

  function floatWords(list, cx, cy, seed, o = {}) {
    const r = rng(seed);
    return list.map((s, i) => {
      const el = document.createElement('div'); el.className = 'big w'; el.style.fontSize = (o.size || 64) + 'px'; el.style.fontWeight = '700'; el.style.color = o.color || 'rgba(11,42,36,.18)'; el.style.direction = o.ltr ? 'ltr' : 'rtl'; el.textContent = s;
      world.appendChild(el); const w = el.offsetWidth + 10, h = el.offsetHeight + 10;
      const n = new Node(el, w, h, { x: cx + (r() - 0.5) * 2200, y: cy + (r() - 0.5) * 2500, z: 500 + r() * 1300, rot: (r() - 0.5) * 16, dof: true }); n.ph = r() * 6.28; n.k = 1.4 + r(); n.i = i; n.vis = false; return n;
    });
  }

  function build() {
    const B = BOX;
    // ── الافتتاح ──
    S.o1 = bigText([[['كل', 0.02], ['يوم', 0.6]]], 150, { x: OX, y: -1900 - 330, weight: 800, color: '#14957c' });
    S.o2 = bigText([[['ملايين', 1.08]]], 210, { x: OX, y: -1900 - 110 });
    S.o3 = bigText([[['المحلات', 1.66, { hl: 1 }]]], 210, { x: OX, y: -1900 + 130 });
    S.o4 = bigText([[['بتفتح', 2.24], ['أبوابها', 2.68]]], 104, { x: OX, y: -1900 + 350, weight: 800 });
    S.o5 = bigText([[['بالوطن', 3.18], ['العربي', 3.62, { hl: 1 }]]], 130, { x: OX, y: -1900 + 520 });
    S.shopsBg = floatWords(['بقالة', 'صيدلية', 'مطعم', 'موبايلات', 'ألبسة', 'حلويات', 'مكتبة', 'عطور', 'خضرة', 'أدوات منزلية'], OX, -1900, 21);

    // ── المدن: جوال واحد بنقطة البيع الحقيقية بعملة كل بلد ──
    const PC = mkPhone(CITIES.map((c) => 'pos-' + c[0]));
    S.cityScr = PC.scr; S.cityGloss = PC.gloss;
    S.cityPhone = new Node(PC.pel, 408, 862, { x: OX, y: 440, k: 1.36 });
    S.cityPhone.vis = false;
    S.curTags = CITIES.map(([, , at, cur]) => { const n = tag(cur, 'tagg', OX, -300, 58); n.at = at; return n; });
    S.cityCaps = CITIES.map(([, name, at], i) => caption(236, 150, at, i < CITIES.length - 1 ? CITIES[i + 1][2] - 0.08 : 9.3, [{ sm: true, size: 56, w: [['من', at]] }, { w: [[name, at + 0.04, { hl: 1 }]] }]));
    S.curBg = floatWords(['ر.س', 'ج.م', 'د.إ', 'د.أ', 'د.ع', 'ل.س', 'د.ك', 'ر.ق', 'د.ب', 'ر.ع', '$'], OX, 0, 33, { size: 90, color: 'rgba(15,110,92,.16)' });

    // ── السؤال ──
    S.q1 = bigText([[['وكل', 9.38], ['صاحب', 9.8], ['محل', 10.18]]], 100, { x: QX, y: -300, weight: 800 });
    S.q2 = bigText([[['عنده', 10.52], ['نفس', 10.82], ['السؤال', 11.16]]], 100, { x: QX, y: -140, weight: 800, color: '#14957c' });
    S.q3 = bigText([[['أنا', 11.92], ['ربحان؟', 12.14, { hl: 1 }]]], 200, { x: QX, y: 130 });
    S.q4 = bigText([[['ولا', 12.88], ['لا؟', 13.18]]], 200, { x: QX, y: 390 });
    S.sums = floatWords(['1,800 + 1,200 = ؟', '3,800 × 2', '− 650', '12,500 + 7,250', '= ؟؟', '48 − 1', '9,000 ÷ 3', '+ 2,200'], QX, 0, 11, { ltr: true, color: 'rgba(11,42,36,.20)' });

    // ── الفوضى: دفاتر وأوراق وديون ──
    const pr = rng(7);
    S.papers = [[-330, -700, -14], [360, -560, 11], [-420, 260, 9], [410, 380, -12], [40, -980, 4], [-60, 720, -7]].map(([dx, dy, rot], i) => {
      const w = document.createElement('div'); w.className = 'paper sh2'; w.style.cssText = 'position:absolute;border-radius:6px;overflow:hidden';
      const im = img('receipt'); im.style.cssText = 'position:absolute;left:0;top:0;width:266px;height:330px'; w.appendChild(im);
      const n = new Node(w, 266, 330, { x: RX + dx, y: -80 + dy, z: 260 + pr() * 500, k: 1.25, rot, dof: true }); n.vis = false; n.at = 14.0 + i * 0.35; n.r0 = rot; return n;
    });
    S.mess = [['دفاتر', 'tagw', 14.14, 230, -560, -6], ['أوراق', 'tagw', 14.98, -240, -360, 5], ['ديون ناسيها', 'tagr', 15.7, 170, -110, -4], ['بضاعة خلصت', 'tagr', 16.76, -170, 150, 4], ['وما انتبهت!', 'tagr', 17.42, 120, 400, -3]].map(([tx, cls, at, dx, dy, rot]) => { const n = tag(tx, cls, RX + dx, -80 + dy, 74); n.at = at; n.r = rot; return n; });
    S.e1 = bigText([[['وآخر', 18.16], ['الشهر', 18.62]]], 104, { x: RX, y: 380, weight: 800, color: '#14957c' });
    S.e2 = bigText([[['الحساب', 19.3]]], 160, { x: RX, y: 590 });
    S.e3 = bigText([[['ما', 19.82], ['بيطلع', 19.94]]], 104, { x: RX, y: 790, weight: 800 });
    S.e4 = bigText([[['مضبوط', 20.24]]], 200, { x: RX, y: 1010 }); addStrike(S.e4, 20.55, 20.9);

    // ── اللوغو فوق الأخضر ──
    S.logoCap = caption(430, 112, 21.3, 24.6, [{ w: [['الحل؟', 21.32], ['وزن', 21.92, { hl: 1 }]] }], { parent: wipeFg, color: '#fff', dark: true });
    S.logoCap2 = caption(1340, 84, 22.9, 24.6, [{ w: [['برنامج', 22.92], ['محاسبة', 23.34]] }, { w: [['وإدارة', 23.88], ['محلات', 24.42, { hl: 1 }]] }], { parent: wipeFg, color: '#fff', dark: true });
    S.ring = document.createElement('div'); S.ring.style.cssText = 'position:absolute;left:540px;top:900px;width:340px;height:340px;margin:-170px 0 0 -170px;border-radius:50%;border:6px solid rgba(255,255,255,.7)'; wipeFg.appendChild(S.ring);
    S.icon = img('icon'); S.icon.style.cssText = 'position:absolute;left:540px;top:900px;width:340px;height:340px;margin:-170px 0 0 -170px;border-radius:76px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; wipeFg.appendChild(S.icon);

    // ── المروحة: نفس البرنامج بعملة كل بلد وضريبته ──
    S.fan = FAN.map(([key, sym, vat], i) => {
      const P = mkPhone(['pos-' + key]); const d = i - 2;
      const n = new Node(P.pel, 408, 862, { x: FX + d * 180, y: 150 + Math.abs(d) * 46, z: Math.abs(d) * 22, k: 0.6, rot: d * 7 });
      n.k0 = 0.6; n.y0 = n.y; n.r0 = d * 7; n.vis = false; n.g = P.gloss; n.d = d;
      n.sym = tag(sym, 'tagg', n.x, -170 + Math.abs(d) * 46, 56); n.sym.at = 26.82 + i * 0.1;
      if (vat) { n.vat = tag(`ضريبة ${vat}%`, 'tagw', n.x, 470 + Math.abs(d) * 46, 32); n.vat.at = 27.6 + i * 0.1; }
      return n;
    });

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

    // ── المخزون ──
    S.tiles = [0, 2].map((idx, i) => {
      const b = B.pos0.tile[idx];
      const el = cropEl('pos0', b, { cls: 'sh' });
      const ab = B.pos0.tile[i ? 1 : 0];
      const after = img('paid'); after.style.cssText = `position:absolute;max-width:none;width:390px;height:844px;left:${-ab.x}px;top:${-ab.y}px;opacity:0`; el.appendChild(after);
      const n = new Node(el, b.w, b.h, { x: KX + (i ? -226 : 226), y: 70, z: 0, k: 3.62 }); n.after = after; n.at = i ? 33.0 : 32.8; n.i = i;
      const chip = document.createElement('div'); chip.className = 'chip'; chip.textContent = '−1'; chip.style.fontSize = '54px'; chip.style.lineHeight = '92px';
      n.chip = new Node(chip, 132, 92, { x: n.x - 70, y: n.y + 95, z: -30 }); n.chip.zi = 5;
      return n;
    });
    // ── النواقص ──
    const al = window.ALERT;
    const lel = cropEl('alerts', al, { cls: 'sh', offY: 0 });
    S.low = new Node(lel, al.w, al.h, { x: LX, y: 70, z: 0, k: 2.36 });
    const bd = document.createElement('div'); bd.className = 'badge'; bd.textContent = '!'; bd.style.fontSize = '92px'; bd.style.lineHeight = '132px';
    S.badge = new Node(bd, 132, 132, { x: LX, y: 0, z: -30 }); S.badge.zi = 5;
    S.pulses = [0, 1, 2].map(() => { const d = document.createElement('div'); d.className = 'pulse'; return new Node(d, 132, 132, { x: S.badge.x, y: S.badge.y, z: -28 }); });
    // ── الديون ──
    S.dStat = hero('debts-tall', B.debts.stat[0], DX + 215, -150, 2.3);
    S.dStat2 = hero('debts-tall', B.debts.stat[1], DX - 215, -150, 2.3);
    S.dRow = hero('debts-tall', B.debts.row[0], DX, 360, 2.2, { rot: -1.5 });
    S.dTag = [tag('الزبائن', 'tagg', DX + 250, 0, 50), tag('الموردين', 'tagr', DX - 250, 0, 50)];
    // ── المصاريف والصندوق ──
    S.cCard = hero('cash-tall', B.cash.card[0], CX, -120, 2.35);
    S.cRow = [hero('cash-tall', B.cash.row[1], CX + 60, 300, 1.9, { rot: 2 }), hero('cash-tall', B.cash.row[2], CX - 60, 540, 1.9, { rot: -2, z: -10 })];
    // ── الربح ──
    S.pNet = hero('home2-tall', B.home2.dpnet[0], PX, -40, 2.6); S.pKv = hero('home2-tall', { ...B.home2.dpkv[0], r: 16 }, PX, 440, 2.3);
    S.pRing = ringNode(PX, -40);
    S.pTag = [tag('اليوم', 'tagg', PX + 260, -300, 56), tag('بعملتك', 'tagw', PX - 250, -300, 52)];
    // ── الأجهزة + بدون إنترنت ──
    const lap = document.createElement('div'); lap.className = 'lap'; lap.innerHTML = '<div class="scr"></div>';
    const dim = img('desk'); lap.firstChild.appendChild(dim);
    S.lap = new Node(lap, 1316, 836, { x: VX, y: -110, k: 0.6 }); S.lap.k0 = 0.6; S.lap.y0 = -110; S.lap.r0 = 0; S.lap.vis = false;
    const lb = document.createElement('div'); lb.className = 'lapbase';
    S.lapB = new Node(lb, 1460, 46, { x: VX, y: 0, k: 0.66, z: -2 }); S.lapB.vis = false;
    const P1 = mkPhone(['home-riyadh']); S.ph1 = new Node(P1.pel, 408, 862, { x: VX + 215, y: 560, k: 0.8 }); S.ph1.vis = false; S.ph1g = P1.gloss;
    const P2 = mkPhone(['pos-cairo'], true); S.ph2 = new Node(P2.pel, 408, 862, { x: VX - 215, y: 560, k: 0.8 }); S.ph2.vis = false; S.ph2g = P2.gloss;
    S.vTag = [tag('كمبيوتر', 'tagw', VX + 300, -330, 48), tag('أندرويد', 'tagg', VX + 300, 260, 46), tag('آيفون', 'tagg', VX - 300, 260, 46)];
    const wf = document.createElement('div'); wf.style.cssText = 'background:#fff;border-radius:50%;box-shadow:0 40px 70px -24px rgba(6,50,40,.5)';
    wf.innerHTML = `<svg viewBox="0 0 300 300" width="300" height="300" style="position:absolute;left:40px;top:44px" fill="none" stroke="#0b2a24" stroke-width="22" stroke-linecap="round"><path d="M40,120 A150,150 0 0 1 260,120"/><path d="M82,168 A92,92 0 0 1 218,168"/><circle cx="150" cy="222" r="14" fill="#0b2a24" stroke="none"/><path class="sl" d="M52,262 L248,40" stroke="#ef4f4c" stroke-width="24"/></svg>`;
    S.wifi = new Node(wf, 380, 380, { x: VX, y: -140, z: -60, k: 0.7 }); S.wifi.zi = 8; S.wifi.vis = false; S.wifi.sl = wf.querySelector('.sl'); S.wifi.len = S.wifi.sl.getTotalLength(); S.wifi.sl.setAttribute('stroke-dasharray', S.wifi.len + ' ' + S.wifi.len);

    // ── أنواع المحلات + 150 ──
    S.shops = [['🛒 سوبرماركت', 44.48, 210, -720], ['💊 صيدلية', 45.58, -230, -720], ['📱 موبايلات', 46.34, 220, -540], ['🍽️ مطعم', 47.22, -230, -540], ['👕 ألبسة', 47.88, 0, -360]].map(([tx, at, dx, y]) => { const n = tag(tx, 'tagw', MX + dx, y, 64); n.at = at; return n; });
    S.m1 = bigText([[['وأكثر', 48.6], ['من', 49.02]]], 110, { x: MX, y: 60, weight: 800 });
    const cn = document.createElement('div'); cn.className = 'big w'; cn.style.cssText = 'font-size:330px;color:#0f6e5c;direction:ltr'; cn.innerHTML = '<span>+</span><span class="n">0</span>';
    world.appendChild(cn); S.cnum = cn.querySelector('.n'); S.cnt = new Node(cn, 760, 420, { x: MX, y: 320 }); S.cnt.vis = false;
    S.m2 = bigText([[['نوع', 49.78], ['نشاط', 50.08, { hl: 1 }]]], 130, { x: MX, y: 570 });
    S.more = [['حلويات', -330, 770], ['مكتبات', 0, 770], ['ورشات', 330, 770], ['عطورات', -200, 900], ['مواد بناء', 200, 900]].map(([tx, dx, y], i) => { const n = tag(tx, i % 2 ? 'tagg' : 'tagr', MX + dx, y, 40); n.at = 50.1 + i * 0.07; return n; });

    // عمق: بطاقات حقيقية مغبّشة ورا، ودوائر ضو قدّام
    const rr = rng(5);
    const props = [['home2-tall', B.home2.stat[0]], ['home2-tall', B.home2.stat[1]], ['cash-tall', B.cash.card[0]], ['debts-tall', B.debts.stat[0]], ['watch-tall', B.watch.stat[2]], ['home2-tall', B.home2.dpnet[0]], ['watch-tall', B.watch.stat[0]]];
    S.props = [];
    for (let i = 0; i < 30; i++) {
      const [nm, b] = props[i % props.length];
      const x = 6200 - i * 520, y = (i % 2 ? 1 : -1) * (900 + rr() * 320) + (i < 4 ? -1900 * (i % 2) : 0);
      const el = cropEl(nm, b, { cls: 'sh2', offY: 66 });
      const n = new Node(el, b.w, b.h, { x: x + (rr() - 0.5) * 200, y, z: 1500 + rr() * 1100, k: 4.2 + rr() * 1.6, rot: (rr() - 0.5) * 14, dof: true });
      n.base = { x: n.x, y: n.y }; n.ph = rr() * 6.28; n.opBase = 0.45; S.props.push(n);
    }
    S.bokeh = [];
    for (let i = 0; i < 28; i++) {
      const x = 5600 - i * 520 + (rr() - 0.5) * 300, y = (i % 2 ? 1 : -1) * (520 + rr() * 260);
      const el = document.createElement('div'); el.className = 'bokeh'; const c = i % 3 === 0 ? '255,214,130' : i % 3 === 1 ? '95,224,191' : '255,255,255';
      el.style.background = `radial-gradient(closest-side, rgba(${c},.55), rgba(${c},.22) 55%, rgba(${c},0))`;
      const s = 90 + rr() * 100; const n = new Node(el, s, s, { x, y, z: -620 - rr() * 260 }); n.base = { x, y }; n.ph = rr() * 6.28; S.bokeh.push(n);
    }

    // كابشنات فوق
    S.caps = [
      caption(256, 92, 25.12, 26.74, [{ sm: true, size: 64, w: [['مصمّم', 25.12], ['للمحل', 25.54]] }, { w: [['العربي', 26.0, { hl: 1 }]] }]),
      caption(256, 92, 26.82, 28.2, [{ w: [['بعملتك', 26.82, { hl: 1 }]] }, { sm: true, size: 64, w: [['وبضريبة', 27.48], ['بلدك', 28.02]] }]),
      caption(256, 92, 28.64, 29.95, [{ sm: true, size: 64, w: [['فاتورة', 28.64]] }, { w: [['بثواني', 29.24, { hl: 1 }]] }]),
      caption(300, 100, 30.0, 30.74, [{ w: [['باركود', 30.0, { hl: 1 }]] }]),
      caption(256, 92, 30.8, 32.2, [{ sm: true, size: 64, w: [['وطباعة', 30.8]] }, { w: [['على', 31.24], ['أي', 31.5], ['طابعة', 31.8, { hl: 1 }]] }]),
      caption(300, 100, 32.34, 33.3, [{ w: [['المخزون', 32.34, { hl: 1 }]] }]),
      caption(300, 100, 33.42, 34.25, [{ w: [['والنواقص', 33.42, { hl: 1 }]] }]),
      caption(256, 88, 34.34, 35.7, [{ sm: true, size: 64, w: [['ديون', 34.34]] }, { w: [['الزبائن', 34.52], ['والموردين', 35.0]] }]),
      caption(300, 100, 35.78, 36.8, [{ w: [['والمصاريف', 35.78, { hl: 1 }]] }]),
      caption(300, 100, 36.88, 38.4, [{ w: [['كل', 36.88], ['شي', 37.02], ['قدّامك', 37.28, { hl: 1 }]] }]),
      caption(256, 96, 38.48, 40.95, [{ w: [['وأرباحك', 38.48], ['الحقيقية', 39.06, { hl: 1 }]] }, { sm: true, size: 64, w: [['كل', 40.02], ['يوم', 40.48]] }]),
      caption(256, 86, 41.14, 43.1, [{ sm: true, size: 64, w: [['على', 41.14], ['الكمبيوتر', 41.46]] }, { w: [['وعلى', 42.34], ['الجوال', 42.5, { hl: 1 }]] }]),
      caption(256, 96, 43.2, 44.35, [{ sm: true, size: 64, w: [['وحتى', 43.2], ['بدون', 43.64]] }, { w: [['إنترنت', 43.88, { hl: 1 }]] }]),
    ];

    // ── الخاتمة فوق الأخضر ──
    const stage = document.getElementById('stage');
    S.w2 = document.createElement('div'); S.w2.className = 'lay'; S.w2.style.cssText += ';background:radial-gradient(120% 90% at 30% 18%, #1fb393 0%, #12806a 42%, #0b5b4b 100%);display:none';
    S.f2 = document.createElement('div'); S.f2.className = 'lay'; S.f2.style.display = 'none';
    stage.insertBefore(S.w2, hud); stage.insertBefore(S.f2, hud);
    const wt = (y, size, html, extra = '') => { const d = document.createElement('div'); d.className = 'wt'; d.style.cssText += `;top:${y}px;font-size:${size}px;${extra}`; d.innerHTML = html; S.f2.appendChild(d); return d; };
    S.c1 = caption(300, 112, 50.8, 55.95, [{ w: [['جرّبه', 50.8], ['مجاناً', 51.72]] }], { parent: S.f2, color: '#fff', dark: true });
    S.c2 = wt(470, 300, '<span style="direction:ltr;display:inline-block">7</span> أيام', 'line-height:1.15;color:#eafff7;text-shadow:0 40px 70px rgba(0,40,30,.35)');
    S.eIcon = img('icon'); S.eIcon.style.cssText = 'position:absolute;left:540px;top:420px;width:270px;height:270px;margin:-135px 0 0 -135px;border-radius:60px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; S.f2.appendChild(S.eIcon);
    S.eName = wt(600, 160, 'وزن', 'line-height:1.1');
    S.eSlogan = caption(850, 88, 57.6, 99, [{ w: [['حساباتك', 57.7], ['بوزنها', 58.5, { hl: 1 }], ['الصح', 59.12]] }], { parent: S.f2, color: '#fff', dark: true });
    S.c3 = wt(1010, 84, '<span class="wpill" style="direction:ltr">waznsy.com</span>', 'font-weight:800');
    S.c4 = caption(1190, 70, 54.6, 56.0, [{ w: [['حمّله', 54.6], ['وابدأ', 55.32], ['اليوم', 55.74, { hl: 1 }]] }], { parent: S.f2, color: '#fff', dark: true });
    S.c5 = wt(1380, 52, 'للتواصل واتساب', 'font-weight:700;color:#c9f5e8');
    S.c6 = wt(1460, 62, '<span style="direction:ltr;display:inline-block">+963 968 037 609</span>', 'font-weight:800');
    S.c7 = wt(1550, 62, '<span style="direction:ltr;display:inline-block">+963 980 072 891</span>', 'font-weight:800');
  }

  // ───────── الكاميرا ─────────
  const MOVES = [
    { t0: 3.85, t1: 4.45, to: { x: OX, y: 0 }, bump: 200, tx: -5 },
    { t0: 8.95, t1: 9.6, to: { x: QX, y: 0 }, bump: 190, ty: 7 },
    { t0: 13.5, t1: 14.2, to: { x: RX, y: -80 }, bump: 190, ty: 7 },
    { t0: 17.8, t1: 18.4, to: { x: RX, y: 660 }, bump: 140, tx: 5 },
    { t0: 25.0, t1: 25.0, to: { x: FX, y: 0 } },
    { t0: 28.1, t1: 28.7, to: { x: 0, y: 0 }, bump: 190, ty: 7 },
    { t0: 31.95, t1: 32.55, to: { x: KX, y: 0 }, bump: 190, ty: 7 },
    { t0: 33.0, t1: 33.55, to: { x: LX, y: 0 }, bump: 170, ty: 7 },
    { t0: 33.95, t1: 34.5, to: { x: DX, y: 0 }, bump: 170, ty: 7 },
    { t0: 35.4, t1: 35.95, to: { x: CX, y: 0 }, bump: 170, ty: 7 },
    { t0: 36.5, t1: 37.1, to: { x: PX, y: 0 }, bump: 170, ty: 7 },
    { t0: 40.7, t1: 41.3, to: { x: VX, y: 0 }, bump: 190, ty: 7 },
    { t0: 44.0, t1: 44.6, to: { x: MX, y: -480 }, bump: 190, ty: 7 },
    { t0: 48.1, t1: 48.75, to: { x: MX, y: 480 }, bump: 140, tx: 4 },
  ];
  const zKeys = [[0, -1480], [3.85, -1390], [4.45, -1420], [8.95, -1360]];
  for (let i = 1; i < MOVES.length; i++) { const m = MOVES[i], nx = MOVES[i + 1]; zKeys.push([m.t1 + 0.001, -1420], [nx ? nx.t0 : 62, -1345]); }
  const zDrift = track(zKeys);
  function camera(t) {
    let pos = { x: OX, y: -1900 }, bump = 0, ty = 0, tx = 0;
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
  function floaters(list, t, a, b, out) {
    for (const n of list) { n.vis = t > a && t < b; if (!n.vis) continue; n.op = smooth(a + n.i * 0.07, a + 0.8 + n.i * 0.07, t) * (1 - smooth(out, out + 0.4, t)); n.el.style.translate = `0 ${(Math.sin(t * 0.5 + n.ph) * 14).toFixed(1)}px`; }
  }

  // ───────── المشاهد ─────────
  function opening(t) {
    for (const n of [S.o1, S.o2, S.o3, S.o4, S.o5]) { n.vis = t < 4.6; if (n.vis) animWords(n.spans, t); }
    floaters(S.shopsBg, t, 0, 4.6, 3.9);
    // المدن
    const ph = S.cityPhone; ph.vis = t > 3.9 && t < 9.8;
    if (ph.vis) {
      const inn = eo4(seg(t, 3.95, 4.7)), out = ei3(seg(t, 9.0, 9.6));
      ph.k = 1.36 * lerp(0.82, 1, inn); ph.op = seg(t, 3.95, 4.2) * (1 - seg(t, 9.3, 9.6)); ph.y = 440 + (1 - inn) * 260 + out * 300; ph.blur = out * 8;
      ph.ry = lerp(-14, 0, eo4(seg(t, 3.95, 4.9))) + Math.sin(t * 0.8) * 1.6; ph.rx = Math.sin(t * 0.6) * 0.8;
      // نبضة صغيرة مع كل مدينة
      const ci = CITIES.reduce((a, c, i) => (t >= c[2] - 0.05 ? i : a), 0);
      ph.k *= 1 + Math.sin(Math.PI * seg(t, CITIES[ci][2] - 0.05, CITIES[ci][2] + 0.3)) * 0.025;
      ph.rot = Math.sin(Math.PI * seg(t, CITIES[ci][2] - 0.05, CITIES[ci][2] + 0.4)) * (ci % 2 ? 1.2 : -1.2);
      CITIES.forEach(([key, , at], i) => { S.cityScr['pos-' + key].style.opacity = (i === 0 ? 1 : seg(t, at - 0.06, at + 0.08)).toFixed(3); });
      S.cityGloss.style.backgroundPosition = `${(50 + ph.ry * 9 + t * 3).toFixed(1)}% 0`;
    }
    S.curTags.forEach((n, i) => { const nx = S.curTags[i + 1]; tagIn(n, t, n.at, i % 2 ? 3 : -3); if (n.vis) { n.op = 1 - seg(t, nx ? nx.at - 0.05 : 9.1, nx ? nx.at + 0.05 : 9.4); if (n.op <= 0) n.vis = false; n.y = -300 + (1 - eo3(seg(t, n.at, n.at + 0.3))) * 40; } });
    floaters(S.curBg, t, 4.0, 9.8, 9.2);
  }
  function question(t) {
    const on = t > 9.0 && t < 14.3;
    for (const n of [S.q1, S.q2, S.q3, S.q4]) textIn(n, t, 9.0, 14.3);
    floaters(S.sums, t, 11.6, 14.3, 13.7);
    if (on) { S.q3.k = (S.q3.k0 ??= S.q3.k) * (1 + Math.sin(Math.PI * seg(t, 12.14, 12.6)) * 0.05); }
  }
  function mess(t) {
    const on = t > 13.6 && t < 21.4;
    for (const n of S.papers) { n.vis = on && t > n.at; if (!n.vis) continue; const e = spring(t - n.at, 5, 7); n.op = 0.85 * seg(t, n.at, n.at + 0.25); n.k = 1.25 * lerp(0.7, 1, e); n.rot = n.r0 + Math.sin(t * 0.7 + n.at) * 3; n.y += 0; }
    for (const n of S.mess) { if (!on) { n.vis = false; continue; } tagIn(n, t, n.at, n.r); if (n.vis) { const o = smooth(17.9, 18.4, t); n.blur = o * 8; n.op = 1 - o; } }
    for (const n of [S.e1, S.e2, S.e3, S.e4]) textIn(n, t, 17.9, 21.4);
    { const n = S.e4, p = eo3(seg(t, n.strike.a, n.strike.b)); n.strike.path.setAttribute('stroke-dashoffset', ((1 - p) * n.strike.len).toFixed(1)); n.strike.path.style.opacity = p > 0 ? 1 : 0; n.el.style.color = p > 0.4 ? '#d92d2a' : ''; n.rot = Math.sin((t - 20.6) * 18) * 2.2 * Math.exp(-Math.max(0, t - 20.6) * 4) * (t > 20.6 ? 1 : 0); }
  }
  function logo(t) {
    const R = 1320 * eo3(seg(t, 20.95, 21.5));
    const on = t > 20.93 && t < 25.05; wipe.style.display = on ? 'block' : 'none'; wipeFg.style.display = on ? 'block' : 'none'; X.wipeR = on ? R : 0; X.iconS = 0; if (!on) return;
    const out = smooth(24.62, 25.0, t);
    wipe.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`; wipe.style.opacity = (1 - out).toFixed(3);
    animCaption(S.logoCap, t); animCaption(S.logoCap2, t);
    const k = spring(t - 21.92, 6.5, 9.5), z = ei3(seg(t, 24.45, 24.95));
    S.icon.style.opacity = (seg(t, 21.92, 22.02) * (1 - smooth(24.7, 24.95, t))).toFixed(3);
    S.icon.style.transform = `scale(${(k * (1 + z * 5.2)).toFixed(4)})`; X.iconS = t > 21.92 && t < 24.95 ? k * (1 + z * 5.2) : 0;
    const rp = seg(t, 21.96, 22.8); S.ring.style.opacity = (rp > 0 ? (1 - eo3(rp)) * 0.7 : 0).toFixed(3); S.ring.style.transform = `scale(${(1 + eo3(rp) * 1.7).toFixed(3)})`;
  }
  function fan(t) {
    const on = t > 24.9 && t < 28.9;
    for (const n of S.fan) {
      if (!on) { n.vis = false; n.sym.vis = false; if (n.vat) n.vat.vis = false; continue; }
      const a = 25.1 + Math.abs(n.d) * 0.14; popIn(n, t, a, { ry: n.d * -8, rise: 200, ph: n.d });
      n.g.style.backgroundPosition = `${(50 + n.ry * 9 + t * 3).toFixed(1)}% 0`;
      // تنفتح المروحة أكتر شوي مع «بعملتك»
      const spread = eo3(seg(t, 26.7, 27.2)); n.x = FX + n.d * lerp(180, 196, spread); n.rot = n.r0 * lerp(1, 1.15, spread);
      n.sym.x = n.x; tagIn(n.sym, t, n.sym.at, n.d * 2); if (n.vat) { n.vat.x = n.x; tagIn(n.vat, t, n.vat.at, n.d); }
    }
  }
  // البيع: نفس حركة الإعلان السابق بس بأوقات هالصوت
  const SM = track([[27.9, 7.8], [28.2, 8.1], [28.64, 8.75], [29.24, 9.18], [30.0, 9.72], [30.55, 10.34], [30.95, 10.86], [31.8, 11.8], [32.4, 12.6], [33.0, 13.9]]);
  const P = (bx, by) => ({ x: S.phone.x + (bx - 195) * S.phone.k, y: S.phone.y + (by - 422) * S.phone.k });
  function sale(T) {
    const t = SM(T);
    const ph = S.phone; ph.vis = T > 28.15 && T < 32.6;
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
    const m = S.morph, bar = S.barBox, hb = S.heroBox; m.vis = T > 30.2 && T < 33.0 && t >= 10.2;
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
      const a = 32.35 + n.i * 0.1; n.vis = t > a - 0.05 && t < 33.8;
      const e = spring(t - a, 6.5, 8.5), f = seg(t, n.at, n.at + 0.13), bumpK = 1 + Math.sin(Math.PI * seg(t, n.at - 0.02, n.at + 0.34)) * 0.07;
      n.k = 3.62 * lerp(0.82, 1, e) * bumpK; n.op = seg(t, a, a + 0.18); n.y = 70 + (1 - eo4(seg(t, a, a + 0.5))) * 130;
      n.ry = (n.i ? 7 : -7) * (1 - eo3(seg(t, a, a + 0.8))) + Math.sin(t * 0.9 + n.i) * 1.3; n.rx = Math.sin(t * 0.7 + n.i * 2) * 0.9;
      n.after.style.opacity = f.toFixed(3);
      const c = n.chip, cp = seg(t, n.at, n.at + 0.9); c.vis = n.vis && cp > 0 && cp < 1;
      c.k = spring((t - n.at) * 1.2, 7, 11); c.y = n.y + (n.h * 3.62) / 2 - 6 - eo3(cp) * 70; c.x = n.x - (n.w * 3.62) / 2 + 26; c.op = 1 - smooth(0.7, 1, cp);
    }
    // النواقص
    const n = S.low, a = 33.42; n.vis = t > 33.0 && t < 34.9;
    const e = spring(t - a, 6.5, 8); n.k = 2.36 * lerp(0.86, 1, e); n.op = seg(t, a - 0.05, a + 0.2); n.y = 70 + (1 - eo4(seg(t, a, a + 0.6))) * 110;
    n.ry = -6 * (1 - eo3(seg(t, a, a + 0.9))) + Math.sin(t * 0.8) * 1.2; n.rx = Math.sin(t * 0.6) * 0.8;
    const b = S.badge, ba = 33.7; b.vis = t > ba && t < 34.9; b.k = spring(t - ba, 6, 12); b.y = n.y - (n.h * n.k) / 2 - 4; b.x = n.x - (n.w * n.k) / 2 + 34; b.rot = Math.sin((t - ba) * 9) * 9 * Math.exp(-(t - ba) * 2.2);
    S.pulses.forEach((pn, i) => { const pt = ((t - ba - i * 0.42) % 1.26 + 1.26) % 1.26, pq = pt / 1.26; pn.vis = t > ba + 0.1 + i * 0.42 && t < 34.9; pn.x = b.x; pn.y = b.y; pn.k = 1 + eo3(pq) * 1.5; pn.op = (1 - pq) * 0.75; });
  }
  function depth(t) {
    for (const n of S.props) { n.x = n.base.x + Math.sin(t * 0.21 + n.ph) * 40; n.y = n.base.y + Math.cos(t * 0.17 + n.ph) * 46; n.op = n.opBase; }
    for (const n of S.bokeh) { n.x = n.base.x + Math.sin(t * 0.3 + n.ph) * 30; n.y = n.base.y + Math.cos(t * 0.26 + n.ph) * 34; n.op = 0.9; }
  }
  function part2(t) {
    if (t > 33.9 && t < 36.1) { popIn(S.dStat, t, 34.52, { ry: 6 }); popIn(S.dStat2, t, 35.0, { ry: -6, ph: 1 }); popIn(S.dRow, t, 35.2, { ph: 2 }); tagIn(S.dTag[0], t, 34.6); tagIn(S.dTag[1], t, 35.06, 3); }
    else off([S.dStat, S.dStat2, S.dRow, ...S.dTag]);
    if (t > 35.3 && t < 37.3) { popIn(S.cCard, t, 35.82); popIn(S.cRow[0], t, 36.1, { ph: 3 }); popIn(S.cRow[1], t, 36.25, { ph: 4 }); }
    else off([S.cCard, ...S.cRow]);
    if (t > 36.4 && t < 41.5) {
      popIn(S.pNet, t, 37.28); S.pNet.k *= 1 + Math.sin(Math.PI * seg(t, 39.06, 39.5)) * 0.06; popIn(S.pKv, t, 38.5, { ph: 2 });
      const rp = seg(t, 39.06, 39.7); S.pRing.vis = rp > 0 && rp < 1; S.pRing.k = 1 + eo3(rp) * 3.2; S.pRing.op = (1 - rp) * 0.8;
      tagIn(S.pTag[0], t, 40.02, -4); tagIn(S.pTag[1], t, 40.48, 4);
    } else off([S.pNet, S.pKv, S.pRing, ...S.pTag]);
    if (t > 40.6 && t < 44.8) {
      popIn(S.lap, t, 41.46, { ry: 0, rise: 90 }); S.lapB.vis = S.lap.vis; S.lapB.op = S.lap.op; S.lapB.k = S.lap.k; S.lapB.y = S.lap.y + 418 * S.lap.k + 12; S.lapB.ry = S.lap.ry; S.lapB.rx = S.lap.rx;
      for (const [ph, g, a] of [[S.ph1, S.ph1g, 42.5], [S.ph2, S.ph2g, 42.7]]) { ph.k0 = 0.8; ph.y0 = 560; ph.r0 = ph === S.ph1 ? 3 : -3; popIn(ph, t, a, { ry: ph === S.ph1 ? -10 : 10, rise: 160 }); g.style.backgroundPosition = `${(50 + ph.ry * 9 + t * 3).toFixed(1)}% 0`; }
      tagIn(S.vTag[0], t, 41.6, 3); tagIn(S.vTag[1], t, 42.6, -3); tagIn(S.vTag[2], t, 42.8, 3);
      const w = S.wifi; w.vis = t > 43.6; w.k = 0.7 * spring(t - 43.64, 6.5, 9); w.sl.setAttribute('stroke-dashoffset', ((1 - eo3(seg(t, 43.9, 44.25))) * w.len).toFixed(1));
    } else off([S.lap, S.lapB, S.ph1, S.ph2, ...S.vTag, S.wifi]);
    if (t > 43.9 && t < 51.2) {
      for (const n of S.shops) { tagIn(n, t, n.at, (n.x % 3) - 1); }
      textIn(S.m1, t, 48.2, 51.2); textIn(S.m2, t, 48.2, 51.2);
      const cp = seg(t, 49.16, 49.9); S.cnt.vis = t > 49.14; S.cnt.k = lerp(0.8, 1, spring(t - 49.16, 6, 9)); S.cnt.op = seg(t, 49.16, 49.3); S.cnum.textContent = String(Math.round(150 * eo3(cp)));
      for (const n of S.more) tagIn(n, t, n.at, 0);
    } else off([...S.shops, S.m1, S.m2, S.cnt, ...S.more]);
    // الخاتمة
    const on = t > 50.35; S.w2.style.display = on ? 'block' : 'none'; S.f2.style.display = on ? 'block' : 'none'; X.wipeR2 = 0; if (!on) return;
    const R = 1320 * eo3(seg(t, 50.4, 50.95)); X.wipeR2 = R; S.w2.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`;
    animCaption(S.c1, t);
    const pe = spring(t - 52.2, 5.5, 8.5), out1 = smooth(55.75, 56.1, t);
    S.c2.style.opacity = (seg(t, 52.2, 52.34) * (1 - out1)).toFixed(3); S.c2.style.transform = `translateY(${(-out1 * 60).toFixed(1)}px) scale(${lerp(0.6, 1, pe).toFixed(4)})`;
    fadeUp(S.c3, t, 53.1); S.c3.style.transform += ` scale(${(1 + Math.sin(Math.PI * seg(t, 53.7, 54.3)) * 0.06).toFixed(3)})`;
    animCaption(S.c4, t);
    fadeUp(S.c5, t, 55.0); fadeUp(S.c6, t, 55.2); fadeUp(S.c7, t, 55.4);
    const ik = spring(t - 56.16, 6.5, 9.5); S.eIcon.style.opacity = seg(t, 56.16, 56.3).toFixed(3); S.eIcon.style.transform = `scale(${ik.toFixed(4)}) rotate(${(Math.sin(t * 0.9) * 1.5).toFixed(2)}deg)`;
    S.eIcon.style.display = t > 56.1 ? 'block' : 'none';
    fadeUp(S.eName, t, 56.5, 0.5); if (t < 56.4) S.eName.style.opacity = '0';
    animCaption(S.eSlogan, t);
  }

  function state(t) {
    camera(t); background(t); depth(t); opening(t); question(t); mess(t); logo(t); fan(t); sale(t); morph(t); stock(t); part2(t);
    for (const c of [...S.cityCaps, ...S.caps]) animCaption(c, t);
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

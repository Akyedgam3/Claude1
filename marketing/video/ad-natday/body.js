  // ═══ إعلان العيد الوطني (خصم 30%) — نفس محرّك ad-comeback، على صوت wazn_original_creative_ad_mixed (54.7 ث) + لوحة الأرقام ═══
  window.DURATION = 61.5;
  const S = {};
  const X = { wipeR: 0, iconS: 0, paper: 0, wipeR2: 0 };
  const HX = 3000, KX = -1250, DX = -2500, QX = -3750, CX = -5000, PX = -6250, VX = -7500, OX = -8750, MX = -10000;
  const CY = 1900; // المحطة التالتة بالمقدمة (ورقة/دفتر/آلة حاسبة)

  const st = document.createElement('style');
  st.textContent = `.tagp{direction:rtl;font-weight:800;color:#fff;border-radius:999px;text-align:center;white-space:nowrap}
  .tagg{background:linear-gradient(135deg,#17a587,#0f7a65);box-shadow:0 14px 26px -10px rgba(15,110,92,.6)}
  .tagr{background:linear-gradient(135deg,#f0524f,#d92d2a);box-shadow:0 14px 26px -10px rgba(217,45,42,.6)}
  .tagw{background:#fff;color:#0f6e5c;box-shadow:0 18px 34px -14px rgba(6,50,40,.45)}
  .lay{position:absolute;left:0;top:0;width:1080px;height:1920px}
  .wt{position:absolute;left:0;width:1080px;text-align:center;direction:rtl;color:#fff;font-weight:900;white-space:nowrap;letter-spacing:-0.01em}
  .wpill{display:inline-block;background:#fff;color:#0f6e5c;border-radius:999px;padding:.18em .7em;box-shadow:0 24px 44px -16px rgba(0,30,22,.5)}
  .lap{background:linear-gradient(145deg,#2c3633,#0c1210 45%,#1b2320);border-radius:30px;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.18),0 60px 110px -34px rgba(6,50,40,.5),0 24px 44px -18px rgba(6,50,40,.35)}
  .lap .scr{position:absolute;left:18px;top:18px;right:18px;bottom:18px;border-radius:14px;overflow:hidden;background:#fff}
  .lap .scr img{position:absolute;left:0;top:0;width:100%}
  .lapbase{background:linear-gradient(180deg,#e4e9e7,#b9c2bf);border-radius:6px 6px 40px 40px;box-shadow:0 40px 60px -26px rgba(6,50,40,.45)}
  .note{background:#fffdf6;border-radius:10px;box-shadow:0 30px 60px -24px rgba(6,50,40,.45);background-image:repeating-linear-gradient(180deg,transparent 0 46px,rgba(40,90,160,.18) 46px 48px);direction:ltr;font-weight:600;color:rgba(30,40,60,.55);font-size:34px;padding:40px 30px;line-height:48px;white-space:pre}
  .book{background:#fffdf6;border-radius:8px 22px 22px 8px;box-shadow:inset 26px 0 0 #0f7a65,0 30px 60px -24px rgba(6,50,40,.45);background-image:repeating-linear-gradient(180deg,transparent 0 46px,rgba(40,90,160,.18) 46px 48px);direction:ltr;font-weight:600;color:rgba(30,40,60,.55);font-size:34px;padding:40px 30px 40px 60px;line-height:48px;white-space:pre}
  .calc{background:linear-gradient(160deg,#2c3633,#111816);border-radius:34px;box-shadow:0 40px 70px -26px rgba(6,40,30,.55);padding:26px}
  .calc .lcd{height:96px;border-radius:14px;background:#c9e4d4;color:#173c31;font-weight:800;font-size:52px;direction:ltr;text-align:right;padding:16px 18px;box-sizing:border-box}
  .calc .keys{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-top:22px}
  .calc .keys i{height:62px;border-radius:14px;background:#3a4642}
  .calc .keys i.o{background:#f0904f}
  .nrow{position:absolute;left:84px;width:912px;height:116px;border-radius:30px;background:#fff;box-shadow:0 22px 40px -18px rgba(0,30,22,.55);direction:rtl;display:flex;align-items:center;padding:0 34px;box-sizing:border-box;gap:18px}
  .nrow .nm{flex:1;min-width:0;color:#0b2a24;font-weight:800;font-size:40px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .nrow .nm small{display:block;font-size:25px;font-weight:600;color:#14957c}
  .nrow .ph{direction:ltr;font-weight:900;font-size:46px;color:#0f6e5c;white-space:nowrap}
  .nrow.us{background:linear-gradient(135deg,#fff8e3,#ffffff);box-shadow:0 0 0 5px #e7b75a,0 22px 40px -18px rgba(0,30,22,.55)}
  .nrow .ic{width:70px;height:70px;border-radius:18px;flex:none}`;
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
  function prop(el, w, h, x, y, k, rot) { const n = new Node(el, w, h, { x, y, z: -60, k, rot }); n.vis = false; n.y0 = y; n.r0 = rot; n.k0 = k; return n; }
  function propIn(n, t, a, b) { n.vis = t > a - 0.05 && t < b; if (!n.vis) return; const e = spring(t - a, 6, 8); n.k = n.k0 * lerp(0.7, 1, e); n.op = seg(t, a, a + 0.2) * (1 - smooth(b - 0.4, b, t)); n.y = n.y0 + (1 - eo4(seg(t, a, a + 0.7))) * 140 + Math.sin(t * 0.9 + n.x) * 8; n.rot = n.r0 + Math.sin((t - a) * 7) * 6 * Math.exp(-(t - a) * 2.6); }

  function build() {
    // ── المقدمة: 3 محطات فوق بعض ──
    S.a1 = bigText([[['تعرف', 0.02], ['شو', 0.66]]], 120, { x: HX, y: -1900 - 250, weight: 800, color: '#14957c' });
    S.a2 = bigText([[['أصعب', 0.86, { hl: 1 }], ['شغل', 1.26]]], 190, { x: HX, y: -1900 - 20 });
    S.a3 = bigText([[['بإدارة', 1.54], ['المحل؟', 2.06]]], 150, { x: HX, y: -1900 + 210 });
    S.b1 = bigText([[['مو', 3.04], ['البيع', 3.2]]], 190, { x: HX, y: -190 }); addStrike(S.b1, 3.5, 3.8);
    S.b2 = bigText([[['الحساب', 4.02, { hl: 1 }]]], 200, { x: HX, y: 70 });
    S.b3 = bigText([[['بعد', 4.54], ['البيع', 4.74]]], 130, { x: HX, y: 300, weight: 800, color: '#14957c' });
    S.c1 = bigText([[['ورقة', 5.4], ['هون،', 6.08]]], 150, { x: HX, y: CY - 380 });
    S.c2 = bigText([[['دفتر', 6.66], ['هنيك،', 7.02]]], 150, { x: HX, y: CY - 170 });
    S.c3 = bigText([[['وآلة', 7.92], ['حاسبة', 8.28, { hl: 1 }]]], 150, { x: HX, y: CY + 60 });
    S.c4 = bigText([[['عم', 8.66], ['تشتغل', 8.88], ['أكتر', 9.4], ['منك', 9.88]]], 110, { x: HX, y: CY + 280, weight: 800, color: '#14957c' });
    const r = rng(11);
    S.sums = ['1,800 + 1,200 = ؟', '3,800 × 2', '− 650', '12,500 + 7,250', '= ؟؟', '48 − 1', '9,000 ÷ 3', '+ 2,200', '؟', '7,500 − 900'].map((s, i) => {
      const el = document.createElement('div'); el.className = 'big w'; el.style.fontSize = '64px'; el.style.fontWeight = '600'; el.style.color = 'rgba(11,42,36,.20)'; el.style.direction = 'ltr'; el.textContent = s;
      world.appendChild(el); const w = el.offsetWidth + 10, h = el.offsetHeight + 10;
      const n = new Node(el, w, h, { x: HX + (r() - 0.5) * 2100, y: CY + (r() - 0.5) * 2300, z: 500 + r() * 1300, rot: (r() - 0.5) * 16, dof: true }); n.ph = r() * 6.28; n.k = 1.5 + r(); n.i = i; n.vis = false; return n;
    });
    const mkDiv = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
    S.notes = [
      [prop(mkDiv('note', '1,800\n+ 1,200\n= 3,0?0\nدين: ؟'), 300, 360, HX + 310, CY - 780, 1.0, 9), 5.4],
      [prop(mkDiv('note', '12,500\n-  650\n= ?'), 280, 300, HX - 320, CY - 740, 0.95, -11), 5.62],
      [prop(mkDiv('book', 'أبو محمد  2,500\nسكر  ×3\n48 - 1\n9,000 ÷ 3'), 340, 420, HX + 300, CY + 690, 1.0, -7), 6.66],
      [prop(mkDiv('calc', '<div class="lcd">12,500</div><div class="keys">' + Array.from({ length: 16 }, (_, i) => `<i class="${i % 4 === 3 ? 'o' : ''}"></i>`).join('') + '</div>'), 330, 470, HX - 300, CY + 680, 1.0, 9), 7.92],
    ];

    // ── اللوغو فوق الأخضر ──
    S.logoCap = caption(520, 104, 11.4, 14.2, [{ w: [['خلّي', 11.54], ['وزن', 11.94, { hl: 1 }]] }], { parent: wipeFg, color: '#fff', dark: true });
    S.logoCap2 = caption(1420, 92, 12.4, 14.2, [{ w: [['يمسك', 12.44], ['الحساب', 13.0], ['عنك', 13.42]] }], { parent: wipeFg, color: '#fff', dark: true });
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

    // ── المخزون ──
    S.tiles = [0, 2].map((idx, i) => {
      const b = BOX.pos0.tile[idx];
      const el = cropEl('pos0', b, { cls: 'sh' });
      const ab = BOX.pos0.tile[i ? 1 : 0];
      const after = img('paid'); after.style.cssText = `position:absolute;max-width:none;width:390px;height:844px;left:${-ab.x}px;top:${-ab.y}px;opacity:0`; el.appendChild(after);
      const n = new Node(el, b.w, b.h, { x: KX + (i ? -226 : 226), y: 70, z: 0, k: 3.62 }); n.after = after; n.at = i ? 17.74 : 17.0; n.i = i;
      const chip = document.createElement('div'); chip.className = 'chip'; chip.textContent = '−1'; chip.style.fontSize = '54px'; chip.style.lineHeight = '92px';
      n.chip = new Node(chip, 132, 92, { x: n.x - 70, y: n.y + 95, z: -30 }); n.chip.zi = 5;
      return n;
    });

    // ── الديون + واتساب ──
    const B = BOX;
    S.dStat = hero('debts-tall', B.debts.stat[0], DX + 215, -190, 2.3);
    S.dStat2 = hero('debts-tall', B.debts.stat[1], DX - 215, -190, 2.3);
    S.dRow = hero('debts-tall', B.debts.row[0], DX, 330, 2.2, { rot: -1.5 });
    S.dTag = [tag('الزباين', 'tagg', DX + 250, -40, 50), tag('الموردين', 'tagr', DX - 250, -40, 50), tag('كشف حساب ›', 'tagw', DX - 230, 600, 54)];
    S.waTag = tag('انبعت عالواتساب ✓✓', 'tagg', DX + 120, 800, 56);

    // ── «وين راحت المصاري؟» ──
    S.q1 = bigText([[['وبآخر', 23.98], ['النهار،', 24.32]]], 110, { x: QX, y: -420, weight: 800, color: '#14957c' });
    S.q2 = bigText([[['ما', 25.12], ['عاد', 25.2], ['تسأل', 25.38]]], 150, { x: QX, y: -200 });
    S.q3 = bigText([[['وين', 26.08], ['راحت', 26.24]]], 170, { x: QX, y: 50 });
    S.q4 = bigText([[['المصاري؟', 26.62, { hl: 1 }]]], 210, { x: QX, y: 300 });
    S.qm = ['؟', '؟', '؟', '؟', '؟'].map((s, i) => { const el = document.createElement('div'); el.className = 'big w'; el.style.fontSize = '160px'; el.style.color = 'rgba(15,110,92,.16)'; el.textContent = s; world.appendChild(el); const n = new Node(el, 140, 220, { x: QX + [-380, 400, -300, 360, 0][i], y: [-760, -620, 640, 720, 900][i], z: 200 + i * 120, rot: (i % 2 ? 12 : -12), dof: true }); n.vis = false; n.ph = i; return n; });

    // ── الكاشير: شو باع وشو قبض ──
    S.cCard = hero('cash-tall', B.cash.card[0], CX, -260, 2.35);
    S.cRow = [hero('cash-tall', B.cash.row[1], CX + 60, 120, 1.9, { rot: 2 }), hero('cash-tall', B.cash.row[2], CX - 60, 360, 1.9, { rot: -2, z: -10 })];
    S.cIn = hero('cash-tall', B.cash.stat[1], CX, 660, 2.3);
    S.cT2 = [tag('شو بعت ✓', 'tagg', CX + 290, -10, 50), tag('شو قبضت ✓', 'tagg', CX - 280, 560, 50)];

    // ── الربح ──
    S.pNet = hero('home2-tall', B.home2.dpnet[0], PX, -90, 2.6); S.pKv = hero('home2-tall', { ...B.home2.dpkv[0], r: 16 }, PX, 390, 2.3);
    S.pRing = ringNode(PX, -90);
    S.pTag = [tag('ل.س', 'tagg', PX + 250, -360, 64), tag('$', 'tagg', PX - 250, -360, 64)];

    // ── الكمبيوتر والجوال ──
    const lap = document.createElement('div'); lap.className = 'lap'; lap.innerHTML = '<div class="scr"></div>';
    const dim = img('desk'); lap.firstChild.appendChild(dim);
    S.lap = new Node(lap, 1316, 836, { x: VX, y: -110, k: 0.6 }); S.lap.k0 = 0.6; S.lap.y0 = -110; S.lap.r0 = 0; S.lap.vis = false;
    const lb = document.createElement('div'); lb.className = 'lapbase';
    S.lapB = new Node(lb, 1460, 46, { x: VX, y: 0, k: 0.66, z: -2 }); S.lapB.vis = false;
    const P1 = mkPhone(['home']); S.ph1 = new Node(P1.pel, 408, 862, { x: VX + 215, y: 560, k: 0.8 }); S.ph1.vis = false; S.ph1g = P1.gloss;
    const P2 = mkPhone(['pos2'], true); S.ph2 = new Node(P2.pel, 408, 862, { x: VX - 215, y: 560, k: 0.8 }); S.ph2.vis = false; S.ph2g = P2.gloss;
    S.vTag = [tag('كمبيوتر', 'tagw', VX + 300, -330, 48), tag('أندرويد', 'tagg', VX + 300, 260, 46), tag('آيفون', 'tagg', VX - 300, 260, 46)];

    // ── بدون إنترنت + محلّك معك ──
    S.o1 = bigText([[['حتى', 34.52], ['لو', 35.02]]], 110, { x: OX, y: -520, weight: 800, color: '#14957c' });
    S.o2 = bigText([[['ما', 35.16], ['في', 35.3], ['إنترنت', 35.4, { hl: 1 }]]], 150, { x: OX, y: -320 });
    const wf = document.createElement('div');
    wf.innerHTML = `<svg viewBox="0 0 300 300" width="300" height="300" fill="none" stroke="#0b2a24" stroke-width="22" stroke-linecap="round"><path d="M40,120 A150,150 0 0 1 260,120"/><path d="M82,168 A92,92 0 0 1 218,168"/><circle cx="150" cy="222" r="14" fill="#0b2a24" stroke="none"/><path class="sl" d="M52,262 L248,40" stroke="#ef4f4c" stroke-width="24"/></svg>`;
    S.wifi = new Node(wf, 300, 300, { x: OX, y: -40, k: 0.85 }); S.wifi.sl = wf.querySelector('.sl'); S.wifi.len = S.wifi.sl.getTotalLength(); S.wifi.sl.setAttribute('stroke-dasharray', S.wifi.len + ' ' + S.wifi.len); S.wifi.vis = false;
    S.o3 = bigText([[['يعني', 36.08], ['محلّك', 36.62]]], 120, { x: OX, y: 300, weight: 800 });
    S.o4 = bigText([[['معك', 37.16, { hl: 1 }]]], 200, { x: OX, y: 520 });
    S.o5 = bigText([[['وين', 38.06], ['ما', 38.28], ['كنت', 38.52]]], 130, { x: OX, y: 740, weight: 800, color: '#14957c' });

    // ── العرض: العيد الوطني خصم 30% ──
    S.f0 = bigText([[['وهلّق،', 39.22]]], 100, { x: MX, y: -840, weight: 800, color: '#14957c' });
    S.f1 = bigText([[['بمناسبة', 40.16], ['العيد', 40.64], ['الوطني', 40.84, { hl: 1 }]]], 112, { x: MX, y: -680 });
    S.f2t = bigText([[['عندك', 41.4], ['خصم', 41.94]]], 130, { x: MX, y: -490, weight: 800 });
    const cn = document.createElement('div'); cn.className = 'big w'; cn.style.cssText = 'font-size:380px;color:#0f6e5c;direction:ltr;line-height:1'; cn.innerHTML = '<span class="n">0</span><span>%</span>';
    world.appendChild(cn); S.cnum = cn.querySelector('.n'); S.cnt = new Node(cn, 820, 400, { x: MX, y: -150 }); S.cnt.vis = false;
    S.limited = tag('لفترة محدودة', 'tagr', MX - 280, 90, 46);
    S.f3 = bigText([[['على', 43.24], ['كل', 43.3], ['الاشتراكات', 43.38]]], 104, { x: MX, y: 230, weight: 800 });
    S.plans = [['شهري', 260, 370], ['3 أشهر', 0, 370], ['6 أشهر', -260, 370], ['سنوي', 130, 490], ['دائم', -130, 490]].map(([tx, dx, y], i) => { const n = tag(tx, i % 2 ? 'tagg' : 'tagw', MX + dx, y, 48); n.at = 43.5 + i * 0.12; return n; });
    S.f4 = bigText([[['لا', 44.28], ['تأجّلها', 44.76], ['لبكرة', 45.16, { hl: 1 }]]], 130, { x: MX, y: 720 });
    S.tryTag = tag('جرّب وزن', 'tagg', MX, 930, 92);
    S.f5 = bigText([[['وخلّي', 46.84], ['حساباتك', 47.34]]], 110, { x: MX, y: 1160, weight: 800 });
    S.f6 = bigText([[['تمشي', 48.08], ['على', 48.54], ['وزنها', 48.74, { hl: 1 }]]], 98, { x: MX, y: 1360 });

    // عمق: بطاقات حقيقية مغبّشة ورا، ودوائر ضو قدّام
    const rr = rng(5);
    const props = [['home2-tall', B.home2.stat[0]], ['home2-tall', B.home2.stat[1]], ['home2-tall', B.home2.stat[4]], ['cash-tall', B.cash.card[0]], ['debts-tall', B.debts.stat[0]], ['watch-tall', B.watch.stat[2]], ['home2-tall', B.home2.dpnet[0]], ['watch-tall', B.watch.stat[0]]];
    S.props = [];
    const spots = [[3700, -2650], [2250, -2500], [2150, -1250], [3850, -1150], [2200, 650], [3800, 800], [2150, 2500], [3850, 2650], [900, -700], [700, 950]];
    for (let i = 0; i < 10 + 26; i++) {
      const [nm, b] = props[i % props.length];
      const [x, y] = i < spots.length ? spots[i] : [-700 - (i - spots.length) * 420, ((i % 2) ? 1 : -1) * (820 + rr() * 300) + (i - spots.length > 21 ? 500 : 0)];
      const el = cropEl(nm, b, { cls: 'sh2', offY: 66 });
      const n = new Node(el, b.w, b.h, { x: x + (rr() - 0.5) * 200, y: y + (rr() - 0.5) * 200, z: 1500 + rr() * 1100, k: 4.2 + rr() * 1.6, rot: (rr() - 0.5) * 14, dof: true });
      n.base = { x: n.x, y: n.y }; n.ph = rr() * 6.28; n.opBase = 0.5; S.props.push(n);
    }
    S.bokeh = [];
    for (let i = 0; i < 26; i++) {
      const x = 1700 - i * 470 + (rr() - 0.5) * 300, y = (i % 2 ? 1 : -1) * (520 + rr() * 260);
      const el = document.createElement('div'); el.className = 'bokeh'; const c = i % 3 === 0 ? '255,214,130' : i % 3 === 1 ? '95,224,191' : '255,255,255';
      el.style.background = `radial-gradient(closest-side, rgba(${c},.55), rgba(${c},.22) 55%, rgba(${c},0))`;
      const s = 90 + rr() * 100; const n = new Node(el, s, s, { x, y, z: -620 - rr() * 260 }); n.base = { x, y }; n.ph = rr() * 6.28; S.bokeh.push(n);
    }

    // كابشنات (فوق)
    S.caps = [
      caption(256, 100, 14.18, 16.0, [{ sm: true, size: 64, w: [['فاتورة', 14.22]] }, { w: [['بكبسة', 15.24, { hl: 1 }]] }]),
      caption(256, 96, 16.1, 18.6, [{ sm: true, size: 64, w: [['مخزون', 16.14]] }, { w: [['قدّامك', 17.0], ['بالحبّة', 17.74, { hl: 1 }]] }]),
      caption(256, 92, 18.72, 21.0, [{ sm: true, size: 64, w: [['ديون،', 18.76]] }, { w: [['كشف', 19.84], ['حساب', 20.1], ['مرتّب', 20.48, { hl: 1 }]] }]),
      caption(256, 92, 21.1, 23.6, [{ sm: true, size: 64, w: [['وبتبعتو', 21.14]] }, { w: [['عالواتساب', 22.1, { hl: 1 }], ['فوراً', 22.74]] }]),
      caption(256, 92, 27.1, 30.25, [{ sm: true, size: 64, w: [['وزن', 27.14], ['بيقلّك', 28.08]] }, { w: [['شو', 28.62], ['بعت،', 28.94], ['شو', 29.62], ['قبضت', 29.8, { hl: 1 }]] }]),
      caption(256, 96, 30.55, 32.2, [{ sm: true, size: 64, w: [['وشقد', 30.6], ['ربحك', 31.14]] }, { w: [['الحقيقي', 31.6, { hl: 1 }]] }]),
      caption(256, 90, 32.4, 34.35, [{ sm: true, size: 64, w: [['وبيشتغل', 32.42], ['على', 33.18], ['الكمبيوتر', 33.32]] }, { w: [['والجوال', 33.84, { hl: 1 }]] }]),
    ];

    // ── الخاتمة فوق الأخضر + لوحة الأرقام ──
    const stage = document.getElementById('stage');
    S.w2 = document.createElement('div'); S.w2.className = 'lay'; S.w2.style.cssText += ';background:radial-gradient(120% 90% at 30% 18%, #1fb393 0%, #12806a 42%, #0b5b4b 100%);display:none';
    S.f2 = document.createElement('div'); S.f2.className = 'lay'; S.f2.style.display = 'none';
    stage.insertBefore(S.w2, hud); stage.insertBefore(S.f2, hud);
    const wt = (y, size, html, extra = '') => { const d = document.createElement('div'); d.className = 'wt'; d.style.cssText += `;top:${y}px;font-size:${size}px;${extra}`; d.innerHTML = html; S.f2.appendChild(d); return d; };
    S.eIcon = img('icon'); S.eIcon.style.cssText = 'position:absolute;left:540px;top:600px;width:330px;height:330px;margin:-165px 0 0 -165px;border-radius:74px;filter:drop-shadow(0 40px 60px rgba(0,40,30,.45))'; S.f2.appendChild(S.eIcon);
    S.eName = wt(780, 230, 'وزن', 'line-height:1.1');
    S.eSlogan = caption(1230, 92, 50.8, 52.1, [{ w: [['مو', 50.82], ['بس', 50.98], ['برنامج', 51.14], ['محاسبة', 51.54]] }], { parent: S.f2, color: '#fff', dark: true });
    S.eSlogan2 = caption(1230, 120, 52.15, 54.55, [{ w: [['شريكك', 52.22, { hl: 1 }], ['كل', 53.8], ['يوم', 54.16]] }], { parent: S.f2, color: '#fff', dark: true });
    // الأرقام
    S.n1 = wt(236, 58, 'بمناسبة العيد الوطني', 'font-weight:800;color:#c9f5e8');
    S.n2 = wt(320, 112, 'خصم <span style="direction:ltr;display:inline-block">30%</span>', 'line-height:1.15;color:#fff;text-shadow:0 30px 60px rgba(0,40,30,.35)');
    S.n3 = wt(478, 46, 'اطلبو منّا أو من أقرب وكيل إلك', 'font-weight:700;color:#eafff7');
    const ROWS = [
      { n: 'وزن للمحاسبة', c: 'إدلب', p: '0968 037 609', us: 1 },
      { n: 'زاجل التجارية', c: 'إدلب · واتساب', p: '+352 681 520 222' },
      { n: 'Digital World', c: 'إدلب — شرق دوار الكرة', p: '0988 715 555' },
      { n: 'مركز شام التقني', c: 'إدلب — الدانا', p: '0954 518 116' },
      { n: 'السعد', c: 'حلب', p: '0956 073 301' },
      { n: 'LaptopHome', c: 'حماة', p: '0937 205 475' },
      { n: 'جيغا تك', c: 'عزاز', p: '0996 994 636' },
    ];
    S.rows = ROWS.map((r, i) => {
      const d = document.createElement('div'); d.className = 'nrow' + (r.us ? ' us' : ''); d.style.top = 560 + i * 132 + 'px';
      d.innerHTML = `${r.us ? '<img class="ic" src="shots/icon.png">' : ''}<div class="nm">${r.n}<small>${r.c}</small></div><div class="ph">${r.p}</div>`;
      S.f2.appendChild(d); return d;
    });
    S.n4 = wt(1520, 64, '<span class="wpill" style="direction:ltr">waznsy.com</span>', 'font-weight:800');
  }

  // ───────── الكاميرا ─────────
  const MOVES = [
    { t0: 2.6, t1: 3.3, to: { x: HX, y: 0 }, bump: 200, tx: -5 },
    { t0: 5.0, t1: 5.7, to: { x: HX, y: CY }, bump: 200, tx: -5 },
    { t0: 13.9, t1: 13.9, to: { x: 0, y: 0 } },
    { t0: 15.9, t1: 16.5, to: { x: KX, y: 0 }, bump: 190, ty: 7 },
    { t0: 18.25, t1: 18.95, to: { x: DX, y: 0 }, bump: 190, ty: 7 },
    { t0: 23.4, t1: 24.1, to: { x: QX, y: 0 }, bump: 190, ty: 7 },
    { t0: 26.75, t1: 27.45, to: { x: CX, y: 0 }, bump: 190, ty: 7 },
    { t0: 30.05, t1: 30.75, to: { x: PX, y: 0 }, bump: 190, ty: 7 },
    { t0: 32.1, t1: 32.8, to: { x: VX, y: 0 }, bump: 190, ty: 7 },
    { t0: 34.15, t1: 34.85, to: { x: OX, y: -60 }, bump: 190, ty: 7 },
    { t0: 35.95, t1: 36.7, to: { x: OX, y: 420 }, bump: 120, tx: 5 },
    { t0: 38.75, t1: 39.45, to: { x: MX, y: -200 }, bump: 190, ty: 7 },
    { t0: 43.85, t1: 44.65, to: { x: MX, y: 760 }, bump: 140, tx: 4 },
  ];
  const zKeys = [[0, -1480], [2.6, -1390], [3.3, -1420], [5.0, -1380], [5.7, -1420], [10.6, -1340], [13.9, -1340], [13.91, -1440], [15.0, -1400, eo3], [15.9, -1356]];
  for (let i = 3; i < MOVES.length; i++) { const m = MOVES[i], nx = MOVES[i + 1]; zKeys.push([m.t1, -1405], [nx ? nx.t0 : 62, -1345]); }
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
    const fadeOut = (arr, a, b, until) => { const o = 1 - smooth(a, b, t); for (const n of arr) { n.vis = t < until; if (!n.vis) continue; animWords(n.spans, t); n.op = o; n.blur = (1 - o) * 10; } };
    fadeOut([S.a1, S.a2, S.a3], 2.5, 3.1, 3.4);
    fadeOut([S.b1, S.b2, S.b3], 4.95, 5.5, 5.8);
    fadeOut([S.c1, S.c2, S.c3, S.c4], 99, 100, 10.9);
    { const n = S.b1, p = eo3(seg(t, n.strike.a, n.strike.b)); n.strike.path.setAttribute('stroke-dashoffset', ((1 - p) * n.strike.len).toFixed(1)); n.strike.path.style.opacity = p > 0 ? 1 : 0; n.el.style.color = p > 0.5 ? 'rgba(11,42,36,.4)' : ''; }
    for (const n of S.sums) { n.vis = t > 5.0 && t < 10.9; n.op = smooth(5.2 + n.i * 0.07, 6.0 + n.i * 0.07, t); n.el.style.translate = `0 ${(Math.sin(t * 0.5 + n.ph) * 14).toFixed(1)}px`; }
    for (const [n, a] of S.notes) propIn(n, t, a, 10.9);
  }
  function logo(t) {
    const R = 1320 * eo3(seg(t, 10.3, 10.88));
    const on = t > 10.28 && t < 14.6; wipe.style.display = on ? 'block' : 'none'; wipeFg.style.display = on ? 'block' : 'none'; X.wipeR = on ? R : 0; X.iconS = 0; if (!on) return;
    const out = smooth(14.22, 14.58, t);
    wipe.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`; wipe.style.opacity = (1 - out).toFixed(3);
    animCaption(S.logoCap, t); animCaption(S.logoCap2, t);
    const k = spring(t - 11.1, 6.5, 9.5), z = ei3(seg(t, 13.98, 14.5));
    S.icon.style.opacity = (seg(t, 11.1, 11.2) * (1 - smooth(14.2, 14.48, t))).toFixed(3);
    S.icon.style.transform = `scale(${(k * (1 + z * 5.2) * (1 + Math.sin(Math.PI * seg(t, 11.94, 12.44)) * 0.08)).toFixed(4)})`; X.iconS = t > 11.1 && t < 14.48 ? k * (1 + z * 5.2) : 0;
    const rp = seg(t, 11.14, 11.98); S.ring.style.opacity = (rp > 0 ? (1 - eo3(rp)) * 0.7 : 0).toFixed(3); S.ring.style.transform = `scale(${(1 + eo3(rp) * 1.7).toFixed(3)})`;
  }
  function sale(t0) {
    const t = t0 - 6.0; // نفس حركة ad-comeback مأخّرة 6 ثواني
    const ph = S.phone; ph.vis = t > 8.1 && t0 < 16.7;
    if (!ph.vis) return;
    const inn = eo4(seg(t, 8.2, 8.9));
    ph.k = 1.72 * lerp(0.84, 1, inn); ph.op = seg(t, 8.22, 8.46); ph.y = 300;
    ph.ry = lerp(-13, 0, eo4(seg(t, 8.2, 9.1))) + Math.sin(t * 0.8) * 1.6; ph.rx = Math.sin(t * 0.6) * 0.8;
    S.edge.style.transform = `translate(${(ph.ry * 0.7).toFixed(2)}px, 2px)`;
    S.gloss.style.backgroundPosition = `${(50 + ph.ry * 9 + t * 3).toFixed(1)}% 0`;
    S.tint.style.opacity = (1 - smooth(8.35, 8.75, t)).toFixed(3);
    S.scr.pos1.style.opacity = seg(t, 9.18, 9.28).toFixed(3); S.scr.pos2.style.opacity = seg(t, 9.72, 9.82).toFixed(3);
    const sp = seg(t, 9.5, 9.85); S.scan.style.opacity = (sp > 0 && sp < 1 ? Math.sin(Math.PI * sp) : 0).toFixed(3); S.scan.style.top = (110 + eio(sp) * 60) + 'px';
    const t0b = BOX.pos0.tile[0], t2 = BOX.pos0.tile[2];
    const A = { x: 210, y: 610 }, Bp = { x: t0b.x + t0b.w / 2, y: t0b.y + t0b.h / 2 + 8 }, Cp = { x: t2.x + t2.w / 2, y: t2.y + t2.h / 2 + 8 };
    let dp;
    if (t < 9.16) { const p = eio(seg(t, 8.78, 9.12)); dp = { x: lerp(A.x, Bp.x, p), y: lerp(A.y, Bp.y, p) }; } else { const p = eio(seg(t, 9.3, 9.66)); dp = { x: lerp(Bp.x, Cp.x, p), y: lerp(Bp.y, Cp.y, p) }; }
    const press = Math.max(1 - Math.abs(t - 9.18) / 0.09, 1 - Math.abs(t - 9.72) / 0.09, 0);
    S.dot.style.left = dp.x + 'px'; S.dot.style.top = dp.y + 'px'; S.dot.style.opacity = (seg(t, 8.7, 8.85) * (1 - seg(t, 9.9, 10.1))).toFixed(3); S.dot.style.transform = `scale(${(1 - press * 0.22).toFixed(3)})`;
    const tapT = t >= 9.72 ? 9.72 : 9.18, rp = seg(t, tapT, tapT + 0.45); const rpos = t >= 9.72 ? Cp : Bp;
    S.ringT.style.left = rpos.x + 'px'; S.ringT.style.top = rpos.y + 'px'; S.ringT.style.opacity = (t >= 9.18 ? (1 - rp) * 0.9 : 0).toFixed(3); S.ringT.style.transform = `scale(${(1 + eo3(rp) * 1.6).toFixed(3)})`;
  }
  function stock(t) {
    for (const n of S.tiles) {
      const a = 16.3 + n.i * 0.13; n.vis = t > a - 0.05 && t < 19.0;
      const e = spring(t - a, 6.5, 8.5), f = seg(t, n.at, n.at + 0.13), bumpK = 1 + Math.sin(Math.PI * seg(t, n.at - 0.02, n.at + 0.34)) * 0.07;
      n.k = 3.62 * lerp(0.82, 1, e) * bumpK; n.op = seg(t, a, a + 0.18); n.y = 70 + (1 - eo4(seg(t, a, a + 0.6))) * 130;
      n.ry = (n.i ? 7 : -7) * (1 - eo3(seg(t, a, a + 0.9))) + Math.sin(t * 0.9 + n.i) * 1.3; n.rx = Math.sin(t * 0.7 + n.i * 2) * 0.9;
      n.after.style.opacity = f.toFixed(3);
      const c = n.chip, cp = seg(t, n.at, n.at + 1.0); c.vis = cp > 0 && cp < 1;
      c.k = spring((t - n.at) * 1.2, 7, 11); c.y = n.y + (n.h * 3.62) / 2 - 6 - eo3(cp) * 70; c.x = n.x - (n.w * 3.62) / 2 + 26; c.op = 1 - smooth(0.7, 1, cp);
    }
  }
  function depth(t) {
    for (const n of S.props) { n.x = n.base.x + Math.sin(t * 0.21 + n.ph) * 40; n.y = n.base.y + Math.cos(t * 0.17 + n.ph) * 46; n.op = n.opBase; }
    for (const n of S.bokeh) { n.x = n.base.x + Math.sin(t * 0.3 + n.ph) * 30; n.y = n.base.y + Math.cos(t * 0.26 + n.ph) * 34; n.op = 0.9; }
  }
  const fadeUp = (el, t, a, d = 0.5, dy = 60) => { const e = eo4(seg(t, a, a + d)); el.style.opacity = e.toFixed(3); el.style.transform = `translateY(${((1 - e) * dy).toFixed(1)}px) scale(${lerp(0.94, 1, e).toFixed(4)})`; el.style.filter = e < 1 && e > 0 ? `blur(${((1 - e) * 10).toFixed(1)}px)` : 'none'; return e; };
  function part2(t) {
    const off = (arr) => arr.forEach((n) => (n.vis = false));
    // الديون + واتساب
    if (t > 18.1 && t < 24.3) {
      popIn(S.dStat, t, 18.8, { ry: 6 }); popIn(S.dStat2, t, 19.05, { ry: -6, ph: 1 }); popIn(S.dRow, t, 19.84, { ph: 2 });
      tagIn(S.dTag[0], t, 18.9); tagIn(S.dTag[1], t, 19.15, 3); tagIn(S.dTag[2], t, 20.48);
      S.dRow.k *= 1 + Math.sin(Math.PI * seg(t, 20.48, 20.88)) * 0.05;
      tagIn(S.waTag, t, 22.1, -4); S.waTag.k *= 1 + Math.sin(Math.PI * seg(t, 22.74, 23.1)) * 0.06;
    } else off([S.dStat, S.dStat2, S.dRow, ...S.dTag, S.waTag]);
    // وين راحت المصاري
    if (t > 23.3 && t < 27.7) {
      textIn(S.q1, t, 23.3, 27.7); textIn(S.q2, t, 23.3, 27.7); textIn(S.q3, t, 23.3, 27.7); textIn(S.q4, t, 23.3, 27.7);
      S.q4.k = 1 + Math.sin(Math.PI * seg(t, 26.62, 27.1)) * 0.05;
      for (const n of S.qm) { n.vis = true; n.op = seg(t, 25.9 + n.ph * 0.12, 26.5 + n.ph * 0.12); n.rot = (n.ph % 2 ? 12 : -12) + Math.sin(t * 1.3 + n.ph) * 6; }
    } else off([S.q1, S.q2, S.q3, S.q4, ...S.qm]);
    // الكاشير
    if (t > 26.6 && t < 31.0) {
      popIn(S.cCard, t, 27.3);
      popIn(S.cRow[0], t, 28.62, { ph: 3 }); popIn(S.cRow[1], t, 28.84, { ph: 4 }); tagIn(S.cT2[0], t, 28.94, 3);
      popIn(S.cIn, t, 29.62, { ph: 1 }); tagIn(S.cT2[1], t, 29.8, -3);
    } else off([S.cCard, ...S.cRow, S.cIn, ...S.cT2]);
    // الربح
    if (t > 29.95 && t < 33.0) {
      popIn(S.pNet, t, 30.75); S.pNet.k *= 1 + Math.sin(Math.PI * seg(t, 31.6, 32.02)) * 0.06; popIn(S.pKv, t, 31.2, { ph: 2 });
      const rp = seg(t, 31.6, 32.25); S.pRing.vis = rp > 0 && rp < 1; S.pRing.k = 1 + eo3(rp) * 3.2; S.pRing.op = (1 - rp) * 0.8;
      tagIn(S.pTag[0], t, 31.75, -4); tagIn(S.pTag[1], t, 31.95, 4);
    } else off([S.pNet, S.pKv, S.pRing, ...S.pTag]);
    // الأجهزة
    if (t > 32.0 && t < 35.1) {
      popIn(S.lap, t, 32.9, { ry: 0, rise: 90 }); S.lapB.vis = S.lap.vis; S.lapB.op = S.lap.op; S.lapB.k = S.lap.k; S.lapB.y = S.lap.y + 418 * S.lap.k + 12; S.lapB.ry = S.lap.ry; S.lapB.rx = S.lap.rx;
      for (const [ph, g, a] of [[S.ph1, S.ph1g, 33.84], [S.ph2, S.ph2g, 34.0]]) { ph.k0 = 0.8; ph.y0 = 560; ph.r0 = ph === S.ph1 ? 3 : -3; popIn(ph, t, a, { ry: ph === S.ph1 ? -10 : 10, rise: 160 }); g.style.backgroundPosition = `${(50 + ph.ry * 9 + t * 3).toFixed(1)}% 0`; }
      tagIn(S.vTag[0], t, 33.32, 3); tagIn(S.vTag[1], t, 33.95, -3); tagIn(S.vTag[2], t, 34.1, 3);
    } else off([S.lap, S.lapB, S.ph1, S.ph2, ...S.vTag]);
    // بدون إنترنت + محلّك معك
    if (t > 34.0 && t < 39.6) {
      for (const n of [S.o1, S.o2, S.o3, S.o4, S.o5]) textIn(n, t, 34.0, 39.6);
      S.wifi.vis = t > 35.3; S.wifi.k = 0.85 * spring(t - 35.35, 6.5, 9); S.wifi.sl.setAttribute('stroke-dashoffset', ((1 - eo3(seg(t, 35.6, 35.95))) * S.wifi.len).toFixed(1));
      S.o4.k = 1 + Math.sin(Math.PI * seg(t, 37.16, 37.6)) * 0.05;
    } else off([S.o1, S.o2, S.o3, S.o4, S.o5, S.wifi]);
    // العرض
    if (t > 38.7 && t < 49.9) {
      for (const n of [S.f0, S.f1, S.f2t, S.f3, S.f4, S.f5, S.f6]) textIn(n, t, 38.7, 49.9);
      const cp = seg(t, 42.0, 42.95); S.cnt.vis = t > 41.98; S.cnt.k = lerp(0.7, 1, spring(t - 42.0, 6, 9)) * (1 + Math.sin(Math.PI * seg(t, 42.86, 43.3)) * 0.06); S.cnt.op = seg(t, 42.0, 42.15); S.cnum.textContent = String(Math.round(30 * eo3(cp)));
      tagIn(S.limited, t, 42.95, -8);
      for (const n of S.plans) tagIn(n, t, n.at, (n.x % 3) - 1);
      tagIn(S.tryTag, t, 45.74, -2); S.tryTag.k *= 1 + Math.sin(Math.PI * seg(t, 46.18, 46.6)) * 0.07;
      S.f6.k = 1 + Math.sin(Math.PI * seg(t, 48.74, 49.2)) * 0.05;
    } else off([S.f0, S.f1, S.f2t, S.cnt, S.limited, ...S.plans, S.tryTag, S.f3, S.f4, S.f5, S.f6]);
    // الخاتمة
    const on = t > 49.2; S.w2.style.display = on ? 'block' : 'none'; S.f2.style.display = on ? 'block' : 'none'; X.wipeR2 = 0; if (!on) return;
    const R = 1320 * eo3(seg(t, 49.25, 49.85)); X.wipeR2 = R; S.w2.style.clipPath = `circle(${R.toFixed(1)}px at 540px 960px)`;
    const out = smooth(54.45, 54.85, t);
    const ik = spring(t - 49.86, 6.5, 9.5); S.eIcon.style.opacity = (seg(t, 49.86, 49.96) * (1 - out)).toFixed(3); S.eIcon.style.transform = `translateY(${(-out * 80).toFixed(1)}px) scale(${ik.toFixed(4)}) rotate(${(Math.sin(t * 0.9) * 1.5).toFixed(2)}deg)`;
    fadeUp(S.eName, t, 50.1, 0.5); S.eName.style.opacity = (parseFloat(S.eName.style.opacity) * (1 - out)).toFixed(3);
    animCaption(S.eSlogan, t); animCaption(S.eSlogan2, t);
    const nb = t > 54.6;
    for (const el of [S.n1, S.n2, S.n3, S.n4, ...S.rows]) el.style.display = nb ? 'block' : 'none';
    if (!nb) return;
    fadeUp(S.n1, t, 54.7); fadeUp(S.n2, t, 54.85, 0.6, 80); fadeUp(S.n3, t, 55.1);
    S.rows.forEach((el, i) => { el.style.display = 'flex'; fadeUp(el, t, 55.35 + i * 0.16, 0.55, 50); });
    fadeUp(S.n4, t, 56.6);
    S.n2.style.transform += ` scale(${(1 + Math.sin(t * 2.4) * 0.012).toFixed(4)})`;
  }

  function state(t) {
    camera(t); background(t); depth(t); hook(t); logo(t); sale(t); stock(t); part2(t);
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

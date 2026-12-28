  const S = {};
  const X = { wipeR: 0, iconS: 0, paper: 0, wipeR2: 0 };
  // محطات الكاميرا (x)
  const OX = 5000, QX = 3750, RX = 2500, FX = 1250, KX = -1250, LX = -2500, DX = -3750, CX = -5000, PX = -6250, VX = -7500, MX = -8750;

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


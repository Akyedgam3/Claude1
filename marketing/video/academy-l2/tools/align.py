# script lines -> start/end seconds, from whisper words: python3 -I align.py <voice-l1.txt> <vo dir>
import sys, json, re, pathlib, difflib
txt = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig')
vo = pathlib.Path(sys.argv[2])
eps = re.split(r'^===== (ep\d\d) — .*=====$', txt, flags=re.M)[1:]
def norm(w):
    w = re.sub(r'[\u064B-\u0652\u0640«»،.,:؟?!\-—…()"]', '', w)
    w = re.sub('[إأآا]', 'ا', w).replace('ى', 'ي').replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي')
    return w
for i in range(0, len(eps), 2):
    ep, body = eps[i], eps[i + 1]
    jf = vo / f'{ep}.json'
    if not jf.exists(): continue
    lines = [l.strip() for l in body.strip().split('\n') if l.strip()]
    sw, sl = [], []
    for li, l in enumerate(lines):
        for w in l.split():
            n = norm(w)
            if n: sw.append(n); sl.append(li)
    ww = json.loads(jf.read_text(encoding='utf-8'))
    wn = [norm(x['w']) for x in ww]
    sm = difflib.SequenceMatcher(None, sw, wn, autojunk=False)
    mp = {}
    for a, b, n in sm.get_matching_blocks():
        for k in range(n): mp[a + k] = b + k
    # كل كلمة بالنص: وقتها (المطابقة أو تقدير بين أقرب مطابقتين)
    known = sorted(mp)
    def t_of(si):
        if si in mp: return ww[mp[si]]['s']
        prev = max([k for k in known if k < si], default=None); nxt = min([k for k in known if k > si], default=None)
        if prev is None: return ww[mp[nxt]]['s'] if nxt is not None else 0
        if nxt is None: return ww[mp[prev]]['e']
        a, b = ww[mp[prev]]['e'], ww[mp[nxt]]['s']
        return a + (b - a) * (si - prev) / (nxt - prev)
    first = {}
    for si, li in enumerate(sl): first.setdefault(li, si)
    starts = [round(t_of(first[li]), 2) for li in range(len(lines))]
    out = []
    for li, l in enumerate(lines):
        s = max(0, starts[li] - 0.15)
        e = starts[li + 1] - 0.15 if li + 1 < len(lines) else ww[-1]['e'] + 0.3
        out.append({'i': li, 'text': l, 's': round(s, 2), 'e': round(e, 2)})
    (vo / f'{ep}.lines.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    ratio = len(mp) / len(sw)
    print(ep, len(lines), 'lines', f'match {ratio:.0%}', 'mono' if all(out[k]['s'] <= out[k+1]['s'] for k in range(len(out)-1)) else 'NOT MONOTONIC')

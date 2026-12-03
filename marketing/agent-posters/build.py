# بوسترات الوكلاء (5 لكل وكيل، 1080×1350): python3 -I build.py <outdir> <shotsdir> ثم node render.mjs <outdir>
import json, re, shutil, sys, pathlib
D = pathlib.Path(__file__).resolve().parent
V = D.parent / 'video'
out, shots = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
src = (V / 'agent-digital' / 'build.py').read_text(encoding='utf-8')
icons = {m.group(1): m.group(2) for m in re.finditer(r'<symbol id="([a-z0-9-]+)"[^>]*>(.*?)</symbol>', pathlib.Path('/workspace/mizan-updates/assets/img/icons.svg').read_text(encoding='utf-8'), re.S)}
icons.update(eval(re.search(r'icons\.update\((\{.*?\})\)', src, re.S).group(1)))
svg = lambda n: f'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{icons[n]}</svg>'
s = (D / 'src.html').read_text(encoding='utf-8').replace('__ICONS__', json.dumps({k: svg(k) for k in icons}, ensure_ascii=False))
(out / 'index.html').write_text(s, encoding='utf-8')
(out / 'fonts').mkdir(exist_ok=True)
for f in pathlib.Path('/workspace/mizan-updates/assets/fonts').glob('cairo-*.woff2'): shutil.copy(f, out / 'fonts' / f.name)
shutil.copy(D.parents[1] / 'build/icon.png', out / 'logo.png')
shutil.copy(V / 'ad60-agents' / 'qr.svg', out / 'qr.svg')
shutil.copytree(shots, out / 'shots', dirs_exist_ok=True)
shutil.copy(D / 'agents.json', out / 'agents.json')
print('built', out)

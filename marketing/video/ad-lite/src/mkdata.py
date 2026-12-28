import json, glob, os, sys
from PIL import Image
d = sys.argv[1]
box = json.load(open(f'{d}/shots/boxes.json')); box.update(json.load(open(f'{d}/shots/boxes-full.json')))
sz = {os.path.basename(f)[:-4]: list(Image.open(f).size) for f in glob.glob(f'{d}/shots/*.png')}
open(f'{d}/data.js', 'w').write('window.BOX=' + json.dumps(box, ensure_ascii=False) + ';\nwindow.IMGSZ=' + json.dumps(sz) + ';\n')

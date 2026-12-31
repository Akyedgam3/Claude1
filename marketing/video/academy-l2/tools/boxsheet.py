# كل اللقطات مع مربعاتها بصورة وحدة: python3 -I boxsheet.py <shotsdir> <out>
import sys, json, pathlib, cv2, numpy as np
d = pathlib.Path(sys.argv[1]); bx = json.loads((d / 'boxes.json').read_text())
tiles = []
for name, els in bx.items():
    im = cv2.imread(str(d / f'{name}.png'))
    for k, (x, y, w, h) in els.items():
        cv2.rectangle(im, (x, y), (x + w, y + h), (0, 0, 255), 4); cv2.putText(im, k, (x + 4, y + 30), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 3)
    cv2.putText(im, name, (20, 880), cv2.FONT_HERSHEY_SIMPLEX, 2, (255, 0, 0), 4)
    tiles.append(cv2.resize(im, (480, 270)))
while len(tiles) % 4: tiles.append(np.zeros_like(tiles[0]))
cv2.imwrite(sys.argv[2], np.vstack([np.hstack(tiles[i:i + 4]) for i in range(0, len(tiles), 4)]))

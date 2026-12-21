import sys
from PIL import Image, ImageDraw
d=sys.argv[1]; ts=sys.argv[3:]; out=sys.argv[2]
ims=[Image.open(f'{d}/f_{t}.jpg') for t in ts]
w=360; h=640; cols=min(len(ims),4); rows=(len(ims)+cols-1)//cols
o=Image.new('RGB',(cols*(w+10),rows*(h+40)),'white'); dr=ImageDraw.Draw(o)
for i,(im,t) in enumerate(zip(ims,ts)):
    x=(i%cols)*(w+10); y=(i//cols)*(h+40); o.paste(im.resize((w,h)),(x,y)); dr.text((x+8,y+h+8),t+'s',fill='black')
o.save(out,quality=85)

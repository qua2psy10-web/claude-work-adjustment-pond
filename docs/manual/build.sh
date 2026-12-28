#!/bin/bash
# 説明書を作り直して public/manual.pdf に置く（python3 の pymupdf と pillow、Playwright が必要）
set -e
cd "$(dirname "$0")"
python3 - <<'P'
from PIL import Image
import pymupdf
i=Image.open('t3ng.png').convert('RGB'); w,h=i.size; i.crop((int(w*.5),18,w-30,h-46)).save('t3ngc.png')
d=pymupdf.open('ex.pdf')
for n in (0,8,11,12): d[n].get_pixmap(dpi=110).save(f'r{n}.png')
P
python3 man.py; node pdf.cjs; python3 -I - <<'P'
import pymupdf,json
d=pymupdf.open('man.pdf');T=[p.get_text().replace('\n','') for p in d];r={}
for t in json.load(open('t.json')):
    r[t]=next(i+1 for i,x in enumerate(T) if i>0 and (t.replace(' ','') in x.replace(' ','')[:60] or ('手順' in t and t in x)))
json.dump(r,open('pg.json','w'));print(len(d),r)
P
python3 man.py x; node pdf.cjs; 
cp man.pdf ../../public/manual.pdf

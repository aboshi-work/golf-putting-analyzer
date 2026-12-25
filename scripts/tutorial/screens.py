"""スマホ画面の連番（1170×2532）に、電波・Wi-Fi・電池・前カメラの穴を描き足す。使い方: python3 scripts/tutorial/screens.py 元のフォルダ 出力フォルダ"""
import sys,os; from PIL import Image,ImageDraw; from concurrent.futures import ProcessPoolExecutor
A,B=sys.argv[1:3]
def go(f):
    im=Image.open(f'{A}/{f}').convert('RGB'); K=4; o=Image.new('RGBA',(im.width*K,141*K)); d=ImageDraw.Draw(o); W=(255,255,255,255); y=66
    r=lambda x0,y0,x1,y1,rad,**q:d.rounded_rectangle((x0*K,y0*K,x1*K,y1*K),rad*K,**q)
    for i,h in enumerate((11,17,24,31)): r(868+i*14,y+15-h,877+i*14,y+15,2.5,fill=W)
    for rr,w in ((38,8),(24,8)): d.arc(((958-rr)*K,(y+14-rr)*K,(958+rr)*K,(y+14+rr)*K),226,314,fill=W,width=w*K)
    d.pieslice(((958-11)*K,(y+3)*K,(958+11)*K,(y+25)*K),226,314,fill=W)
    r(1014,y-16,1084,y+16,10,outline=(255,255,255,150),width=3*K); r(1020,y-10,1066,y+10,5,fill=W); r(1087,y-6,1092,y+6,2.5,fill=(255,255,255,150)); r(585-55,y-20,585+55,y+20,20,fill=(3,4,4,255))
    o=o.resize((im.width,141),Image.LANCZOS); im.paste(o,(0,0),o); im.save(f'{B}/{f}',compress_level=1)
if __name__=='__main__': os.makedirs(B,exist_ok=True); list(ProcessPoolExecutor(6).map(go,sorted(f for f in os.listdir(A) if f.endswith('.png'))))

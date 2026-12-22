"""描いた部品を1枚の景色に重ねて、動画と静止画にする。使い方: python3 comp.py 部品フォルダ 出力名 出力先 [確認用]"""
import sys,json,subprocess,numpy as np
from PIL import Image
D,NAME,OUT=sys.argv[1:4]; N=240; FADE=22; LINK=26
meta={int(k):v for k,v in json.load(open(f'{D}/meta_1.json')).items()}; plate=np.asarray(Image.open(f'{D}/plate.png').convert('RGB')).astype(np.float32); H,W=plate.shape[:2]
def tile(path,b):
    x0,x1=int(round(b[0]*W))+1,int(round(b[2]*W))-1; y0,y1=int(round((1-b[3])*H))+1,int(round((1-b[1])*H))-1
    a=np.asarray(Image.open(path).convert('RGB')).astype(np.float32)[y0:y1,x0:x1]; h,w=a.shape[:2]; k=8
    fx=np.minimum(np.arange(w)+1 if x0>2 else k,(np.arange(w)[::-1]+1) if x1<W-2 else k)/k; fy=np.minimum(np.arange(h)+1 if y0>2 else k,(np.arange(h)[::-1]+1) if y1<H-2 else k)/k
    return y0,x0,a,(np.clip(fx,0,1)[None]*np.clip(fy,0,1)[:,None])[...,None]
def put(im,t,al=1):
    y,x,a,m=t; h,w=a.shape[:2]; im[y:y+h,x:x+w]+=(a-im[y:y+h,x:x+w])*m*al
b1=tile(f'{D}/b0001.png',meta[1]['ball'])
def frame(f):
    im=plate.copy(); put(im,tile(f'{D}/f{f:04d}.png',meta[f]['flag']))
    if 'ball' in meta[f]: put(im,tile(f'{D}/b{f:04d}.png',meta[f]['ball']))
    elif f<60: put(im,b1)
    elif f>N-LINK: t=min(1,(f-(N-LINK))/FADE); put(im,b1,t*t*(3-2*t))
    return np.clip(im+.5,0,255).astype(np.uint8)
crf=sys.argv[4] if len(sys.argv)>4 else '25'
p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','24','-i','-','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709','-c:v','libx264','-preset','veryslow','-crf',crf,'-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','iec61966-2-1','-color_range','tv','-g','240','-movflags','+faststart','-an',f'{OUT}/{NAME}.mp4'],stdin=subprocess.PIPE)
for f in range(1,N+1):
    a=frame(f); p.stdin.write(a.tobytes())
    if f==1: Image.fromarray(a).save(f'{OUT}/{NAME}.png')
p.stdin.close(); assert p.wait()==0

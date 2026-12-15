import json, os
from collections import deque
from PIL import Image
N=5; SIZE=256
sheets=json.load(open('sheets.json')); os.makedirs('out',exist_ok=True)
def comps(mask,w,h):
    lab=[0]*(w*h); out=[]; n=0
    for p in range(w*h):
        if mask[p] and not lab[p]:
            n+=1; q=deque([p]); lab[p]=n; px=[]; edge=False
            while q:
                c=q.popleft(); px.append(c); x,y=c%w,c//w
                if x==0 or y==0 or x==w-1 or y==h-1: edge=True
                for nb in ((c-1) if x>0 else -1,(c+1) if x<w-1 else -1,(c-w) if y>0 else -1,(c+w) if y<h-1 else -1):
                    if nb>=0 and mask[nb] and not lab[nb]: lab[nb]=n; q.append(nb)
            out.append((len(px),edge,px))
    return out
for s, items in sheets.items():
    im=Image.open(s+'.png').convert('RGBA'); W,H=im.size; cw0,ch0=W/N,H/N
    for idx,(key,_) in enumerate(items):
        r,c=divmod(idx,N); pad=6
        box=(max(0,round(c*cw0)-pad),max(0,round(r*ch0)-pad),min(W,round((c+1)*cw0)+pad),min(H,round((r+1)*ch0)+pad))
        cell=im.crop(box); w,h=cell.size
        small=cell.getchannel('A').resize((w//2,h//2)); sw,sh=small.size
        mask=[v>40 for v in small.getdata()]
        cs=sorted(comps(mask,sw,sh),key=lambda t:-t[0])
        if not cs: print(s,key,'EMPTY'); continue
        big=cs[0][0]
        keep=[t for t in cs if t[0]>=big*0.03 and not (t[1] and t[0]<big*0.35)]
        km=Image.new('L',(sw,sh),0); kp=km.load()
        for _,_,px in keep:
            for p in px: kp[p%sw,p//sw]=255
        from PIL import ImageFilter
        km=km.filter(ImageFilter.MaxFilter(5)).resize((w,h))
        a=Image.composite(cell.getchannel('A'),Image.new('L',(w,h),0),km)
        cell.putalpha(a)
        bb=a.point(lambda v:255 if v>20 else 0).getbbox()
        crop=cell.crop(bb); cw,ch=crop.size; side=int(max(cw,ch)*1.08)
        sq=Image.new('RGBA',(side,side),(0,0,0,0)); sq.paste(crop,((side-cw)//2,(side-ch)//2))
        sq.resize((SIZE,SIZE),Image.LANCZOS).save(f'out/{key}.webp','WEBP',quality=82,method=4)
        dropped=len(cs)-len(keep)
print('done',len(os.listdir('out')), sum(os.path.getsize('out/'+f) for f in os.listdir('out'))//1024,'KB')

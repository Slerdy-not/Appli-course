# Fausses images d'appareil photo pour scan.mjs, dans /tmp/scan. Ensuite, vidéos :
# ffmpeg -loop 1 -i v1.png -t 1 -r 10 -pix_fmt yuvj420p -q:v 3 code.mjpeg
# ffmpeg -loop 1 -t 6 -framerate 10 -i v1.png -loop 1 -t 14 -framerate 10 -i v2.png -filter_complex concat=n=2 -pix_fmt yuvj420p -q:v 3 suite.mjpeg
import random,math
from PIL import Image,ImageDraw,ImageFont,ImageFilter
random.seed(4); D='/tmp/scan/'
def ean(c):
    L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];P=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL']
    inv=lambda s:''.join('10'[int(x)] for x in s)
    s='101'
    for d,p in zip(c[1:7],P[int(c[0])]): s+= L[int(d)] if p=='L' else inv(L[int(d)])[::-1]
    return s+'01010'+''.join(inv(L[int(d)]) for d in c[7:])+'101'
def noise(im,s=10):
    n=Image.effect_noise(im.size,s*2).convert('RGB'); return Image.blend(im,n,.12)
def code(c,mod=5,ang=4,blur=1.2):
    b=ean(c);im=Image.new('RGB',(1280,720),(150,120,90));w=len(b)*mod
    lab=Image.new('RGB',(w+90,300),'white');d=ImageDraw.Draw(lab)
    for i,x in enumerate(b):
        if x=='1': d.rectangle([45+i*mod,20,45+i*mod+mod-1,230],fill=(20,20,20))
    m=Image.new('L',lab.size,255);lab=lab.rotate(ang,expand=True,resample=3);m=m.rotate(ang,expand=True)
    im.paste(lab,((1280-lab.width)//2,(720-lab.height)//2),m); return noise(im.filter(ImageFilter.GaussianBlur(blur)))
def fnt(n,s): return ImageFont.truetype(n,s)
import subprocess
F={k:subprocess.check_output(['fc-match','-f','%{file}',k]).decode() for k in ['DejaVu Sans Mono','Liberation Sans','Liberation Mono:bold']}
def dots(t,p=7,r=3.1):
    f=fnt(F['DejaVu Sans Mono'],10);w=int(f.getlength(t))+2;m=Image.new('1',(w,14));ImageDraw.Draw(m).text((1,1),t,font=f,fill=1)
    o=Image.new('L',(w*p,14*p),0);d=ImageDraw.Draw(o)
    for y in range(14):
        for x in range(w):
            if m.getpixel((x,y)): d.ellipse([x*p+p/2-r,y*p+p/2-r,x*p+p/2+r,y*p+p/2+r],fill=255)
    return o
def date(lines,style,bg,fg,ang=3,blur=1.3):
    im=Image.new('RGB',(1280,720),bg)
    ms=[]
    for t in lines:
        if style=='dots': ms.append(dots(t))
        else:
            f=fnt(F[style],64);m=Image.new('L',(int(f.getlength(t))+10,84),0);ImageDraw.Draw(m).text((4,4),t,font=f,fill=255);ms.append(m)
    W=max(m.width for m in ms);H=sum(m.height+6 for m in ms);M=Image.new('L',(W,H),0);y=0
    for m in ms: M.paste(m,(0,y));y+=m.height+6
    M=M.rotate(ang,expand=True,resample=3)
    if M.width>1000: M=M.resize((1000,M.height*1000//M.width))
    im.paste(Image.new('RGB',M.size,fg),((1280-M.width)//2,(720-M.height)//2),M)
    g=Image.linear_gradient('L').rotate(90).resize(im.size);im=Image.composite(im,Image.blend(im,Image.new('RGB',im.size,'black'),.35),g)
    return noise(im.filter(ImageFilter.GaussianBlur(blur)))
code('3274080005003').save(D+'code.png')
S=[('d1',['12/01/27'],'dots',(235,235,225),(30,30,40),3),('d2',['12.01.2027'],'Liberation Sans',(240,240,240),(20,20,20),-3),('d3',['A CONSOMMER','JUSQU\'AU 12/01/27'],'Liberation Mono:bold',(200,215,235),(20,30,60),2),
('d4',['12 JAN 2027'],'Liberation Sans',(40,60,110),(240,240,240),2),('d5',['EXP 12/01/27','L6231 10:42'],'dots',(225,215,190),(40,40,40),-2),('d6',['12/01/2027'],'dots',(180,190,195),(25,25,30),5),('d7',['12-01-27'],'Liberation Mono:bold',(230,190,60),(30,30,30),-5)]
for n,l,s,b,f,a in S: date(l,s,b,f,a).save(D+n+'.png')

# PORTRAIT : vidéo verticale comme un iPhone, le code pendant 3 s puis la date
def portrait(im,w):
    k=w/1280; o=Image.new('RGB',(1080,1920),im.getpixel((5,5))); x=im.resize((w,int(720*k)),3); o.paste(x.crop(((w-1080)//2,0,(w-1080)//2+1080,x.height)),(0,(1920-x.height)//2)); return o
portrait(code('3274080005003'),1400).save(D+'v1.png'); portrait(date(['EXP 12/01/27'],'dots',(225,215,190),(40,40,40),-2),1080).save(D+'v2.png')
C='3274080005003'
def scene(width,W,H,ang=4,blur=1.2,dx=0,dy=0,shade=0,contrast=1):
    b=ean(C);im=Image.new('RGB',(W*2,H*2),(150,120,90));mod=8
    lab=Image.new('RGB',(len(b)*mod+120,520),'white');d=ImageDraw.Draw(lab)
    k=int(20+(1-contrast)*150)
    for i,x in enumerate(b):
        if x=='1': d.rectangle([60+i*mod,20,60+i*mod+mod-1,430],fill=(k,k,k))
    s=width*2/(len(b)*mod); lab=lab.resize((int(lab.width*s),int(lab.height*s)),3); m=Image.new('L',lab.size,255); lab=lab.rotate(ang,expand=True,resample=3); m=m.rotate(ang,expand=True)
    im.paste(lab,(W-lab.width//2+dx*2,H-lab.height//2+dy*2),m); im=im.resize((W,H),3).filter(ImageFilter.GaussianBlur(blur))
    if shade: im=im.point(lambda v:int(v*(1-shade)))
    return noise(im)
T={'normal':(700,1080,1920),'petit':(330,1080,1920),'tres_petit':(230,1080,1920),'flou':(700,1080,1920,4,5),'flou_fort':(700,1080,1920,4,7),'vertical':(500,1080,1920,90,2),'biais':(600,1080,1920,30,2),'biais45':(600,1080,1920,45,2),'decale':(500,1080,1920,3,2,150,420),'basse_def':(270,480,640,4,1),'basse_def_flou':(300,480,640,4,1.8),'sombre':(600,1080,1920,4,2,0,0,.75),'pale':(600,1080,1920,4,2,0,0,0,.4)}
for n,a in T.items(): scene(*a).save(D+'h_'+n+'.png')

# Ticket de caisse et emballage, pour photos.mjs
def ticket(lignes,nom,ang=1.5):
    f=fnt(F['Liberation Mono:bold'],34);im=Image.new('RGB',(960,60+46*len(lignes)),(246,245,240));d=ImageDraw.Draw(im)
    for i,l in enumerate(lignes): d.text((40,30+46*i),l,font=f,fill=(50,50,60))
    o=Image.new('RGB',(1300,im.height+300),(120,95,75));m=Image.new('L',im.size,255).rotate(ang,expand=True);im=im.rotate(ang,expand=True,resample=3);o.paste(im,(160,130),m)
    g=Image.linear_gradient('L').rotate(90).resize(o.size);o=Image.composite(o,Image.blend(o,Image.new('RGB',o.size,'black'),.25),g);noise(o.filter(ImageFilter.GaussianBlur(.8))).save(D+nom)
col=lambda n,p:n.ljust(30)+p.rjust(10)
T=['            CARREFOUR MARKET','          12 RUE DE LA PAIX','',col('LAIT DEMI ECREME 1L','1,15 A'),col('YAOURT NATURE 500G','1,78 A'),col('  2 x 0,89',''),col('PATES COQUILLETTES 500G','0,95 A'),col('LESSIVE LIQUIDE 1,5L','7,50 B'),col('BANANES','1,68 A'),col('  0,845 kg x 1,99 EUR/kg','')]
ticket(T+['',col('TOTAL A PAYER','13,06'),col('CB','13,06'),'','Le 24/12/2026 18:02'],'ticket.png'); ticket(T[:8],'ticket-a.png'); ticket([T[6],T[7],T[8],T[9],'',col('TOTAL A PAYER','13,06')],'ticket-b.png',-1)
im=Image.new('RGB',(1200,1600),(235,240,245));d=ImageDraw.Draw(im);d.rectangle([150,150,1050,1450],fill=(30,80,150))
for t,s,y in [('Laitière',150,260),('Yaourt nature',105,520),('au lait entier',70,680),('500 g',80,1250)]: d.text((600,y),t,font=fnt(F['Liberation Sans'],s),fill='white',anchor='mm')
noise(im.filter(ImageFilter.GaussianBlur(1))).save(D+'emballage.png')

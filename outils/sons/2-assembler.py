"""assemble les sons d'écoute des instruments à partir de vraies notes (VSCO 2 CE et VCSL, CC0)"""
import glob,os,re,subprocess,sys
import numpy as np, imageio_ffmpeg
FF=imageio_ffmpeg.get_ffmpeg_exe(); SR=44100
DEST='C:/Users/afons/Desktop/DesLyresEnBrie/audio/instruments'; os.makedirs(DEST,exist_ok=True)
rng=np.random.default_rng(3)
NOM={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def midi(f):
    m=re.search(r'_([A-G])(s?)(\d)_',f); return NOM[m[1]]+(m[2]=='s')+12*(int(m[3])+2)
def charge(pre): return {f[5:-4]:f for f in glob.glob(f'sons/{pre}__*.npy')}
def env(x):
    e=np.abs(x).max(1); k=441; n=len(e)//k; return e[:n*k].reshape(n,k).max(1)
def debut(x,s=.25,av=.03):
    e=env(x); return max(0,int(np.argmax(e>s*e[:300].max())*441-av*SR))
def decale(x,dem):
    if abs(dem)<.01: return x
    r=2**(dem/12); p=np.arange(0,len(x)-1,r); return np.stack([np.interp(p,np.arange(len(x)),x[:,c]) for c in (0,1)],1)
def pose(o,x,t,g=1.):
    i=int(t*SR); n=min(len(x),len(o)-i)
    if n>0: o[i:i+n]+=x[:n]*g
def reverb(o,q=.13,d=1.3):
    n=int(d*SR); k=2**int(np.ceil(np.log2(len(o)+n))); t=np.arange(n)/SR
    y=np.zeros((len(o)+n,2))
    for c in (0,1):
        h=rng.normal(size=n)*np.exp(-t*5.2); h[:int(.012*SR)]=0; h=np.convolve(h,np.ones(6)/6,'same'); h/=np.sqrt((h**2).sum())
        y[:,c]=np.fft.irfft(np.fft.rfft(o[:,c],k)*np.fft.rfft(h,k),k)[:len(y)]*q
    y[:len(o)]+=o; return y
def ecrit(nom,o,q=.13):
    o=reverb(o,q); e=env(o); fin=(np.where(e>e.max()*.004)[0][-1]+1)*441; o=o[:fin]; f=int(.25*SR); o[-f:]*=np.linspace(1,0,f)[:,None]**2; o/=np.abs(o).max()*1.12
    subprocess.run([FF,'-v','error','-y','-f','f32le','-ar','44100','-ac','2','-i','-','-af','loudnorm=I=%d:TP=-2:LRA=11,alimiter=limit=0.8:level=false' % (-20 if nom in ('xylophone','batterie','timbales','petites-percussions') else -16),'-ar','44100','-ac','2','-b:a','112k','-metadata','title='+nom,f'{DEST}/{nom}.mp3'],input=o.astype('f4').tobytes(),check=True)
    print(nom,f'{len(o)/SR:.1f}s',os.path.getsize(f'{DEST}/{nom}.mp3')//1024,'Ko')
AIR=[(4,1),(4,1),(5,1),(7,1),(7,1),(5,1),(4,1),(2,1),(0,1),(0,1),(2,1),(4,1),(4,1.5),(2,.5),(2,2.4)]
B=.54
def melodie(nom,ton,frappe=False,lie=.05,basse=False):
    ech={midi(f):np.load(p) for f,p in charge(nom).items()}
    o=np.zeros((int((16*B+4)*SR),2)); t=.05; prec=None
    for i,(d,b) in enumerate(AIR):
        n=ton+d; m=min(ech,key=lambda k:(abs(k-n),k<n)); x=ech[m]; x=decale(x[debut(x):],n-m); dur=b*B
        suiv=AIR[i+1][0] if i+1<len(AIR) else None
        if frappe: L=min(len(x),int((dur+(1.6 if suiv is None else .25))*SR)); r=int(.25*SR)
        else: L=int((dur+(lie if suiv is not None and suiv!=d else -.035))*SR); r=int(.075*SR)
        x=x[:L].copy(); a=int(.012*SR) if not frappe else 40
        x[:a]*=np.linspace(0,1,a)[:,None]; r=min(r,len(x)//2); x[-r:]*=(np.cos(np.linspace(0,np.pi,r))/2+.5)[:,None]
        ref=np.sqrt((x[:int(min(dur,.5)*SR)]**2).mean()); acc=1+.12*(i%4==0)+.05*(d/7)
        pose(o,x,t,.1*acc/ref); t+=dur
    if basse:
        for k,(acc,b) in enumerate([((46,58,62),0),((41,53,57),2),((46,58,62),4),((41,53,57),6),((46,58,62),8),((41,53,57),10),((46,58,62),12),((41,53,60),13.5),((46,53,62),14)][:0]+[((46,53,62),0),((51,55,58),2),((46,53,62),4),((41,57,60),6),((46,53,58),8),((46,53,58),10),((46,53,62),12),((41,57,60),13.5)]):
            for n in acc:
                m=min(ech,key=lambda q:abs(q-n)); x=decale(ech[m][debut(ech[m]):],n-m)[:int(((2 if k!=7 else 4))*B*SR)].copy(); r=int(.2*SR); x[-r:]*=np.linspace(1,0,r)[:,None]
                pose(o,x,.05+b*B,.045/np.sqrt((x[:int(.5*SR)]**2).mean()))
    ecrit(nom,o)
def coups(pre): 
    d={}
    for f,p in charge(pre).items():
        x=np.load(p); d[f.split('__')[1]]=x[debut(x,.12,.004):]
    return d
def rythme(nom,d,ev,duree,q=.1,pics=True):
    """ev : (temps, nom du son, force) ; chaque son est ramené à la même crête avant dosage"""
    o=np.zeros((int(duree*SR),2))
    for t,n,g,*c in ev:
        x=d[n]; 
        if c: x=x[:int(c[0]*SR)].copy(); r=min(len(x)//2,int(.08*SR)); x[-r:]*=np.linspace(1,0,r)[:,None]
        pose(o,x,t+.05+rng.uniform(0,.004),g*rng.uniform(.94,1.)/np.abs(d[n]).max())
    ecrit(nom,o,q)
def batterie():
    d=coups('batterie'); T=60/104; e=[]
    K,Kb='BDrumNew_hit_v5_rr1_Sum','BDrumNew_hit_v5_rr2_Sum'; C,Cb='Snare2_HitSN_v9_rr1_Mid','Snare2_HitSN_v9_rr2_Mid'
    H=['HiHat_HitC_v4_rr1_Mid','HiHat_HitC_v3_rr1_Mid','HiHat_HitC_v4_rr2_Mid','HiHat_HitC_v3_rr2_Mid']
    for m in range(4):
        b=m*4*T; n=8 if m<3 else 4
        for i in range(n):
            e.append((b+i*T/2,H[i%4],.30 if i%2==0 else .19,.4))
        for q in ((0,1.5,2,) if m%2==0 else (0,2,2.5)):
            if m<3 or q<2: e.append((b+q*T,K if q!=1.5 else Kb,.95,.7))
        for q in ((1,3) if m<3 else (1,)): e.append((b+q*T,C if q==1 else Cb,.75))
    e.append((0,'susCymb1_hit_stick_f1',.32))
    b=3*4*T+2*T
    for i,s in enumerate([C,Cb,'TomH_HitS_v4_rr1_Mid','TomH_HitS_v4_rr2_Mid','TomH_HitS_v4_rr1_Mid','TomL_HitS_v4_rr1_Mid','TomL_HitS_v4_rr2_Mid','TomL_HitS_v4_rr1_Mid']): e.append((b+i*T/4,s,.6+.03*i,.8))
    e+=[(16*T,K,1,1.2),(16*T,'susCymb1_hit_f1',.55,3.5)]
    rythme('batterie',d,e,16*T+4.5)
def timbales():
    d=coups('timbales'); 
    F=decale(d['Timpani1_Hit_v4_rr1_Sum'],-.67);F2=decale(d['Timpani1_Hit_v4_rr2_Sum'],-.63);Bb=decale(d['Timpani2_Hit_v4_rr1_Sum'],-.23);Bb2=decale(d['Timpani2_Hit_v4_rr2_Sum'],-.35);D=decale(d['Timpani3_Hit_v4_rr1_Sum'],.7)
    p=np.load(charge('timbales')['timbales__Timpani1_Roll_v5_rr1_Sum']); L=int(2.3*SR); R=decale(p[debut(p):],-1.04)[:L].copy(); R*=np.linspace(.25,1,L)[:,None]**1.4; R[-1500:]*=np.linspace(1,0,1500)[:,None]
    T=60/100; dd={'F':F,'F2':F2,'B':Bb,'B2':Bb2,'D':D,'R':R}
    e=[(0,'B',.9,1.2),(1,'F',.6,.8),(1.5,'F2',.65,.8),(2,'B2',.85,1.2),(3,'F',.6,.8),(3.5,'F2',.65,.8),(4,'B',.8,.8),(4.5,'B2',.7,.8),(5,'D',.8,.8),(5.5,'B',.7,.8),(6,'F',.9,1.4)]
    e=[(t*T,*r) for t,*r in e]+[(7.5*T,'R',.85),(7.5*T+2.3,'B',1.),(7.5*T+2.3+T,'F',.7,.6),(7.5*T+2.3+2*T,'B2',1.)]
    rythme('timbales',dd,e,7.5*T+2.3+2*T+4.5,.15)
def petites():
    d=coups('petites'); T=60/106; e=[]; s=T/4
    def p(m,pas,n,g,*c): e.append(((m*16+pas)*s,n,g,*c))
    for m in range(5):
        fin=m==4
        if fin: break
        for i in range(0,16,2): p(m,i,f'Mid_ShakerDouble_{"Down" if i%4==0 else "Up"}_rr{1+(i//4)%2}',.16 if i%4==0 else .11)
        for i,n,g in ((0,'Tumba_HitN_v4_rr2_Sum',.55),(3,'Quinto_HitN_v3_rr1_Sum',.4),(4,'Quinto_HitFM1_v2_rr1_Sum',.35),(6,'Conga_HitN_v3_rr1_Sum',.6),(7,'Conga_HitN_v3_rr2_Sum',.6),(10,'Quinto_HitN_v3_rr2_Sum',.5),(12,'Quinto_HitFM1_v2_rr2_Sum',.35),(14,'Conga_HitN_v3_rr1_Sum',.6),(15,'Conga_HitN_v3_rr2_Sum',.55)): p(m,i,n,g)
        if m>=1:
            for i in ((0,6,12) if m%2 else (4,8)): p(m,i,'Claves1_Hit_v3_rr1_Mid',.32)
        if m>=2:
            for i in (0,4,8,12): p(m,i,'Cowbell1_Normal_v3_rr1_Mid' if i%8==0 else 'Cowbell1_Muted_v3_rr1_Mid',.2)
        if m>=1:
            for i in (4,12): p(m,i,'Tamb1_Hit_v2_rr1_Mid',.26)
    p(1,14,'Triangle1_Hit_v2_rr1_Mid',.14); p(3,12,'wood_click_f_rr1',.4); p(3,13,'wood_click_f_rr2',.4); p(3,14,'wood_click_ff',.45)
    p(4,0,'Tumba_HitN_v4_rr2_Sum',.8); p(4,0,'Tamb1_Hit_v2_rr1_Mid',.4); p(4,0,'Cowbell1_Normal_v3_rr1_Mid',.25); p(4,0,'Triangle1_Hit_v2_rr2_Mid',.22)
    rythme('petites-percussions',d,e,64*s+4)
T={'trompette':lambda:melodie('trompette',70),'trombone':lambda:melodie('trombone',58),'cor':lambda:melodie('cor',53),'tuba':lambda:melodie('tuba',46),'flute':lambda:melodie('flute',82),'clarinette':lambda:melodie('clarinette',70),'hautbois':lambda:melodie('hautbois',70),'sax-tenor':lambda:melodie('sax-tenor',58),'basson':lambda:melodie('basson',46),'piccolo':lambda:melodie('piccolo',94),'sax-soprano':lambda:melodie('sax-soprano',70),'contrebasse':lambda:melodie('contrebasse',46),'piano':lambda:melodie('piano',70,True,basse=True),'xylophone':lambda:melodie('xylophone',82,True),'batterie':batterie,'timbales':timbales,'petites-percussions':petites}
for k in sys.argv[1:] or T: T[k]()

import json,os,re,sys,subprocess,urllib.request,urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np, imageio_ffmpeg
FF=imageio_ffmpeg.get_ffmpeg_exe(); t=json.load(open('arbre.json')); os.makedirs('sons',exist_ok=True)
V,W='VSCO-2-CE','VCSL'
I='Idiophones/Struck Idiophones/'; M='Membranophones/Struck Membranophones/'
R=[('trompette',V,r'Brass/Trumpet/susvib/.*_(A#3|D4|F4|C5|G3)_v2_'),('trombone',V,r'Brass/Tenor Trombone/vib/.*_(A#1|C2|D#2|F2|G#2|A#2|C3|D3|D#3)_v1_1'),
('cor',V,r'Brass/F Horn/sus/.*_(D2|F2|A2|C3)_v3_'),('tuba',V,r'Brass/Tuba/sus/.*_(A#1|D2|F2|D#1|F1)_v3_'),
('flute',V,r'Woodwinds/Flute/susvib/.*_(A4|C5|E5|C4|E4|A5)_v1_1'),('clarinette',V,r'Woodwinds/Clarinet/susLong/.*_(F3|A#3|D4|F4)_v2_'),
('hautbois',V,r'Woodwinds/Oboe/Vib/.*_(A#3|D4|F4)_v3_'),('sax-tenor',W,r'.*Tenor Saxophone/Vibrato/.*_(A#2|C3|D3|E3|F#3|D2|E2|F#2|C2|A#1)_'),
('basson',V,r'Woodwinds/Bassoon/vib/.*_v2_1'),('piccolo',V,r'Woodwinds/Piccolo/Sus/.*'),('sax-soprano',W,r'.*Saxello/Vibrato/.*'),
('contrebasse',V,r'Strings/Solo Contrabass/SusVib/.*_(A1|C#2|E2|F#1|G#1|E1)_v3_'),('piano',W,r'.*Grand Piano, Kawai/Sustains/.*_(A#2|C3|D#3|F#3|D3|F3|A#3|C4|D#4|F#4|F4|D4|A1|C2|D#2|F#2|F2|D#1|F#1|A0|A#1)_v3_'),
('xylophone',W,I+r'Xylophone/Hard Mallets/.*_(C5|G5|C6|G4)_ff_'),
('timbales',W,M+r'Timpani 1/(Hit/.*_v4_|Roll/.*_v[45]_)'),
('batterie',W,M+r'(Bass Drum 1/.*_v5_rr[12]|Snare Drum, Modern 1/.*HitSN_v(5|7|9)_rr[12]|Snare Drum, Modern 1/.*rollSN_v5|Tom [12]/Stick/.*HitS_v4_)'),
('batterie',W,I+r'(Hi-Hat Cymbal/.*(HitC_v[34]|HitO_|Close)|Suspended Cymbal 1/.*hit_stick_f1|Suspended Cymbal 1/.*hit_f1)'),
('petites',W,M+r'Conga/.*'),('petites',W,I+r'(Triangles/Triangle1_(Hit_v2|HitM_v1|Roll)|Tambourine 1/.*(Hit_v2|Shake|Roll_v2)|Claves/Claves1.*v3|Woodblock/wood_click_(f|ff)|Cowbells/Cowbell1_(Normal|Muted)_v3|Shaker, Small/Mid_ShakerDouble)')]
L=[]
for i,r,x in R:
    p=[q for q in t[r] if q.endswith('.wav') and re.match(x,q)]
    L+=[(i,r,q) for q in p]
if sys.argv[1:]: L=[e for e in L if e[0] in sys.argv[1:]]
print(len(L),'fichiers',sum(t[r][q] for _,r,q in L)/1e6,'Mo')
def freq(x):
    x=x[int(.35*44100):int(.95*44100)]
    if len(x)<9000: return 0
    x=x-x.mean(); n=65536; f=np.fft.rfft(x*np.hanning(len(x)),n); a=np.fft.irfft(abs(f)**2)[:2000]; a/=a[0]
    d=np.where(np.diff(a)>0)[0]
    if not len(d): return 0
    c=[k for k in range(max(d[0],10),1999) if a[k]>a[k-1] and a[k]>=a[k+1]]
    if not c: return 0
    m=max(a[k] for k in c); k=next(k for k in c if a[k]>.9*m)
    y0,y1,y2=a[k-1:k+2]; return 44100/(k+.5*(y0-y2)/(y0-2*y1+y2))
def un(e):
    i,r,q=e; f=f'sons/{i}__'+q.rsplit('/',1)[1].replace('#','s')
    if not os.path.exists(f):
        b=urllib.request.urlopen(f'https://raw.githubusercontent.com/sgossner/{r}/master/'+urllib.parse.quote(q),timeout=60).read()
        assert b[:4]==b'RIFF',q
        open(f,'wb').write(b)
    x=np.frombuffer(subprocess.run([FF,'-v','error','-i',f,'-ac','2','-ar','44100','-f','f32le','-'],capture_output=True).stdout,'f4').reshape(-1,2)
    np.save(f[:-4]+'.npy',x); m=x.mean(1); h=freq(m)
    n=69+12*np.log2(h/440) if h else 0
    return f"{f[5:-4]} {len(x)/44100:.1f}s crete {abs(x).max():.2f} midi {n:.2f}"
with ThreadPoolExecutor(12) as ex: print('\n'.join(ex.map(un,L)))

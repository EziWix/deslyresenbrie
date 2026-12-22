import json,urllib.request
def g(u): return json.load(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'python'}),timeout=30))
t={}
for r in ('VSCO-2-CE','VCSL'):
    t[r]={f['path']:f['size'] for f in g(f'https://api.github.com/repos/sgossner/{r}/git/trees/master?recursive=1')['tree'] if f['type']=='blob'}
json.dump(t,open('arbre.json','w'))
D={'VSCO-2-CE':['Brass/Trumpet/susvib','Brass/Trumpet/sus','Brass/Tenor Trombone/sus','Brass/Tenor Trombone/vib','Brass/F Horn/sus','Brass/Tuba/sus','Woodwinds/Flute/susvib','Woodwinds/Clarinet/susLong','Woodwinds/Oboe/Vib','Woodwinds/Oboe/Sus','Strings/Solo Contrabass/SusVib','Strings/Solo Contrabass/Pizz'],
'VCSL':['Aerophones/Reed Aerophones/Tenor Saxophone/Vibrato','Aerophones/Reed Aerophones/Tenor Saxophone/Non-Vibrato','Idiophones/Struck Idiophones/Xylophone/Hard Mallets','Idiophones/Struck Idiophones/Hi-Hat Cymbal','Idiophones/Struck Idiophones/Suspended Cymbal 1','Idiophones/Struck Idiophones/Tambourine 1','Idiophones/Struck Idiophones/Triangles','Idiophones/Struck Idiophones/Claves','Idiophones/Struck Idiophones/Woodblock','Idiophones/Struck Idiophones/Cowbells','Idiophones/Struck Idiophones/Shaker, Small','Idiophones/Struck Idiophones/Guiro','Membranophones/Struck Membranophones/Bass Drum 1','Membranophones/Struck Membranophones/Snare Drum, Modern 1','Membranophones/Struck Membranophones/Tom 1/Stick','Membranophones/Struck Membranophones/Tom 2/Stick','Membranophones/Struck Membranophones/Timpani 1/Hit','Membranophones/Struck Membranophones/Timpani 1/Roll','Membranophones/Struck Membranophones/Timpani 2/Hit','Chordophones/Zithers/Grand Piano, Kawai/Sustains']}
for r,l in D.items():
    for d in l: print('##',d.split('/',1)[1],':',' '.join(sorted(p.rsplit('/',1)[1][:-4] for p in t[r] if p.rsplit('/',1)[0]==d and p.endswith('.wav'))[:75]))

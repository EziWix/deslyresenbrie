"""Prépare les morceaux du jeu de rythme (rythme.html) à partir des enregistrements de audio/.

    python creer-morceaux.py [--sans-son]        (--sans-son : garde les extraits déjà faits, recalcule les notes)

Pour chaque morceau : retire les blancs et les applaudissements du début et de la fin (audio/rythme/<id>.mp3, en mono
pour ne pas saturer la mémoire des téléphones), suit la pulsation réelle de l'orchestre, même quand le tempo change
(flux spectral + programmation dynamique, numpy seulement), et place les notes sur les attaques les plus nettes.
Traiter un seul morceau : python creer-morceaux.py --seul <id> (les autres restent tels quels).
Résultat : js/rythme-notes.js. Ajouter un morceau = une ligne dans MORCEAUX.
"""
import json, os, re, subprocess, sys
import numpy as np, imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
SITE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SR, H, N = 22050, 128, 1024
FPS = SR / H
RETARD = 0.011      # l'analyse voit les attaques 11 ms trop tôt (mesuré sur des sons de synthèse)
# id, titre, difficulté affichée (1 à 3), fichier, début (s), fin (s)
MORCEAUX = [
    ('le-roi-lion', 'Le Roi Lion', 1, 'le-roi-lion', 2.7, 523.2),
    ('france-gall', 'France Gall', 1, 'france-gall', 4.0, 563.2),
    ('the-witch-and-the-saint', 'The Witch and the Saint', 1, 'the-witch-and-the-saint', 1.9, 632),
    ('forrest-gump', 'Forrest Gump', 2, 'forrest-gump', 0.5, 369.5),
    ('james-bond', 'James Bond', 2, 'james-bond', 0.7, 202),
    ('avatar', 'Avatar', 2, 'avatar', 0.9, 406.6),
    ('dans-les-yeux-demilie', "Dans les yeux d'Émilie", 2, 'dans-les-yeux-demilie', 2.7, 380),
    ('a-klezmer-karnival', 'A Klezmer Karnival', 3, 'a-klezmer-karnival', 0.9, 332),
]


def charge(f):
    return np.frombuffer(subprocess.run([FF, '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, 'f4')


def spectre(x):
    x = np.concatenate([np.zeros(N // 2, 'f4'), x, np.zeros(N, 'f4')])   # image i centrée sur i*H
    w = np.hanning(N).astype('f4')
    n = (len(x) - N) // H
    i = np.arange(n)[:, None] * H + np.arange(N)
    return np.concatenate([np.abs(np.fft.rfft(x[i[a:a + 2000]] * w, axis=1)) for a in range(0, n, 2000)])


def bandes(S, k=40):
    f = np.fft.rfftfreq(N, 1 / SR)
    mel = lambda h: 2595 * np.log10(1 + h / 700)
    e = np.linspace(mel(40), mel(10000), k + 2)
    m = mel(f)
    W = np.array([np.clip(np.minimum((m - e[i]) / (e[i + 1] - e[i]), (e[i + 2] - m) / (e[i + 2] - e[i + 1])), 0, None) for i in range(k)])
    return np.log1p(20 * S @ W.T)


def attaques(x):
    """force des attaques image par image, et leur hauteur moyenne (0 = grave, 1 = aigu)"""
    B = bandes(spectre(x))
    d = np.zeros_like(B)
    d[3:-3] = np.maximum(0, B[6:] - B[:-6])           # différence centrée : pas de retard
    o = d.sum(1)
    k = np.ones(int(4 * FPS) | 1)
    k /= len(k)
    m = np.convolve(o, k, 'same')
    v = np.sqrt(np.convolve((o - m) ** 2, k, 'same')) + 1e-3 * o.max()
    haut = (d @ np.arange(B.shape[1])) / (d.sum(1) + 1e-6) / B.shape[1]
    return np.maximum(0, (o - m) / v), haut


def tempo_local(o):
    """tempo seconde par seconde (images par temps) : périodicité des attaques sur 8 s, chemin le plus régulier (Viterbi)"""
    bpms = 60 * 2 ** np.arange(0, 1.65, 1 / 36)
    P = 60 * FPS / bpms
    L, pas = int(8 * FPS), int(FPS)
    x = np.concatenate([np.zeros(L // 2), np.convolve(o, np.hanning(9) / 4, 'same'), np.zeros(L)])
    w = np.hanning(L)
    E = []
    for a in range(0, len(o), pas):
        s = x[a:a + L]
        s = (s - s.mean()) * w
        ac = np.fft.irfft(np.abs(np.fft.rfft(s, 2 * L)) ** 2)[:L]
        ac = ac / (ac[0] + 1e-9)
        g = lambda k: np.interp(P * k, np.arange(L), ac)
        E.append(g(1) + 0.5 * g(2) + 0.25 * g(4) + 0.35 * g(0.5))
    E = np.array(E) - 0.35 * (np.log2(bpms / 112) / 0.6) ** 2 * 0.5
    d = np.abs(np.arange(len(bpms))[:, None] - np.arange(len(bpms)))
    pen = np.minimum(0.06 * d, 0.9)                   # le tempo respire librement, un vrai changement coûte
    c, prec = E[0], []
    for e in E[1:]:
        m = c[None, :] - pen
        j = m.argmax(1)
        prec.append(j)
        c = e + m[np.arange(len(bpms)), j]
    k = [int(c.argmax())]
    for j in prec[::-1]:
        k.append(int(j[k[-1]]))
    return np.interp(np.arange(len(o)), np.arange(len(E)) * pas, P[k[::-1]])


def temps(o):
    """suivi des temps (Ellis) : pulsation qui tombe sur les attaques et suit le tempo de chaque passage"""
    per = tempo_local(o)
    c, prec = o.copy(), np.full(len(o), -1)
    for i in range(int(per[0] * 1.6) + 1, len(o)):
        P = per[i]
        d = np.arange(int(P * 1.6), int(P * 0.6), -1)
        d = d[d <= i]
        s = c[i - d] - 70 * np.log(d / P) ** 2
        j = int(np.argmax(s))
        c[i], prec[i] = o[i] + s[j], i - d[j]
    i = len(o) - int(per[-1]) + int(np.argmax(c[-int(per[-1]):]))
    t = []
    while i >= 0:
        t.append(i)
        i = prec[i]
    return np.array(t[::-1], float)


def notes(o, haut, T, niveau):
    """niveau 0 facile, 1 normal, 2 difficile ; renvoie [(ms, piste)]"""
    r = int(0.045 * FPS)
    fin = len(o) / FPS - 0.4
    place = []                                         # (temps, force, sous-temps, hauteur)
    for b, (a, z) in enumerate(zip(T, T[1:])):
        for q in range(4):
            g = a + (z - a) * q / 4
            i = int(round(g))
            if i < r or i + r + 1 >= len(o):
                continue
            f = o[i - r:i + r + 1]
            k = int(np.argmax(f))
            reel = g + np.clip(i - r + k - g, -r, r) * (0.6 if f[k] > 0.8 else 0)
            place.append((reel / FPS + RETARD, float(f[k]), b, q, float(haut[i - r + k])))
    pair = [np.mean([p[1] for p in place if p[3] == 0 and p[2] % 2 == j]) for j in (0, 1)]
    fort = int(pair[1] > pair[0])                      # le temps le plus appuyé sur deux
    F = np.array([p[1] for p in place])
    s2, s4 = np.quantile([p[1] for p in place if p[3] == 2], [0.84, 0.12])
    s16 = np.quantile([p[1] for p in place if p[3] in (1, 3)], 0.72)
    f90 = np.quantile(F, 0.90)
    garde = []
    for t, f, b, q, h in place:
        if t < 0.15 or t > fin:
            continue
        if niveau == 0:
            ok = q == 0 and (b % 2 == fort or f > f90) and f > 0.3
        elif niveau == 1:
            ok = (q == 0 and f > 0.35) or (q == 2 and f > s2)
        else:
            ok = (q == 0 and f > 0.2) or (q == 2 and f > s4) or (q in (1, 3) and f > max(s16, 1.0))
        if ok:
            garde.append([t, f, h, q])
    ecart = (0.42, 0.19, 0.115)[niveau]
    net = []
    for n in garde:
        if net and n[0] - net[-1][0] < ecart:
            if n[1] > net[-1][1] and n[3] % 2 == 0:
                net[-1] = n
            continue
        net.append(n)
    # piste selon la hauteur, comparée aux notes voisines : grave à gauche, aigu à droite
    hs = np.array([n[2] for n in net])
    sortie, suite = [], 0
    for i, (t, f, h, q) in enumerate(net):
        v = hs[max(0, i - 8):i + 9]
        p = min(3, int(4 * (np.mean(v < h) + 0.5 * np.mean(v == h))))
        if sortie and p == sortie[-1][1]:
            suite += 1
            if suite >= (3 if niveau < 2 else 2):       # pas de longues séries sur la même touche
                p = p + 1 if p < 3 and (h >= np.median(v) or p == 0) else p - 1
                suite = 0
        else:
            suite = 0
        sortie.append([round(t * 1000), p])
    # grands coups d'orchestre : deux touches à la fois
    if niveau:
        lim = np.quantile([n[1] for n in net], 0.93 if niveau == 1 else 0.88)
        plus, avant = [], -9
        for (ms, p), n in zip(sortie, net):
            if n[1] >= lim and n[3] == 0 and ms - avant > 1500:
                plus.append([ms, (p + 2) % 4])
                avant = ms
        sortie = sorted(sortie + plus)
    return sortie


def fait(m):
    id_, titre, dif, src, debut, fin = m
    duree = fin - debut
    f = f'{SITE}/audio/rythme/{id_}.mp3'
    if '--sans-son' not in sys.argv or not os.path.exists(f):
        subprocess.run([FF, '-v', 'error', '-y', '-ss', str(debut), '-t', str(duree), '-i', f'{SITE}/audio/{src}.mp3', '-af',
                        f'loudnorm=I=-15:TP=-1.5:LRA=11,afade=t=in:d=0.05,afade=t=out:st={duree - 1}:d=1', '-ar', '32000', '-ac', '1', '-b:a', '80k', '-map_metadata', '-1', f], check=True)
    x = charge(f)
    o, haut = attaques(x)
    T = temps(o)
    n = [notes(o, haut, T, k) for k in range(3)]
    # contrôle : part des notes tombant sur une attaque nette, comparée à des instants pris au hasard
    top = lambda ts: np.mean([o[max(0, int((t - RETARD - .035) * FPS)):int((t - RETARD + .035) * FPS) + 1].max() > 0.7 for t in ts])
    rng = np.random.default_rng(1)
    hasard = top(rng.uniform(3, len(x) / SR - 3, 3000))
    ib = 60 * FPS / np.diff(T)
    print(f"{id_:22} {len(x) / SR:.1f}s {os.path.getsize(f) // 1024} Ko | tempo {np.median(ib):.0f} ({np.quantile(ib, .05):.0f}-{np.quantile(ib, .95):.0f})"
          f" | notes {[len(k) for k in n]} | sur une attaque {[round(100 * top([q[0] / 1000 for q in k])) for k in n]} % (hasard {100 * hasard:.0f} %)"
          f" | pistes {np.bincount([q[1] for q in n[1]], minlength=4).tolist()}")
    att = [q[0] / 1000 for q in n[1]]
    print('   normal, par tranche de 30 s (notes/% sur attaque) :', ' '.join(f'{len(c)}/{100 * top(c):.0f}' if (c := [t for t in att if a <= t < a + 30]) else '0' for a in range(0, int(len(x) / SR), 30)), '| tempo', [round(float(np.median(ib[(T[1:] / FPS >= a) & (T[1:] / FPS < a + 30)]))) for a in range(0, int(len(x) / SR) - 5, 30)])
    return dict(id=id_, titre=titre, difficulte=dif, duree=round(len(x) / SR, 2), temps=[round((t / FPS + RETARD) * 1000) for t in T], notes=[[v for q in k for v in q] for k in n])


if __name__ == '__main__':
    sortie = f'{SITE}/js/rythme-notes.js'
    seuls = [a for a in sys.argv[1:] if not a.startswith('--')]
    deja = {}
    if seuls:
        with open(sortie, encoding='utf-8') as g:
            deja = {r['id']: r for r in json.loads('[' + g.read().split('= [\n', 1)[1].rsplit('\n];', 1)[0] + ']')}
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(4) as e:
        neufs = {r['id']: r for r in e.map(fait, [m for m in MORCEAUX if not seuls or m[0] in seuls])}
    R = [neufs.get(m[0]) or deja[m[0]] for m in MORCEAUX]
    with open(sortie, 'w', encoding='utf-8', newline='\n') as g:
        g.write('/* Notes du jeu de rythme : fichier généré par outils/rythme/creer-morceaux.py, ne pas modifier à la main.\n   notes = [facile, normal, difficile], chacune en paires (instant en ms, touche 0 à 3) ; temps = pulsation du morceau */\n')
        g.write('const RYTHME_MORCEAUX = [\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in R) + '\n];\n')
    print(os.path.getsize(sortie) // 1024, 'Ko')
    print('Pour outils/classement-apps-script.gs (contrôle des scores) :')
    print('const NOTES_CONCERT = ' + json.dumps({r['id']: [len(k) // 2 for k in r['notes']] for r in R}, separators=(', ', ': ')) + ';')

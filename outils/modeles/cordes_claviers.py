"""Contrebasse, piano et mélodica modélisés par code avec Blender (bpy), exportés en .glb pour le site.

    python cordes_claviers.py contrebasse|piano|melodica [sortie.glb]

Repère : mètres, sol à y = 0, le public (ou le joueur pour les claviers) vers +Z.
"""
import math
import os
import sys

import numpy as np

from atelier import *  # noqa: F401,F403
from percussions import X, Y, Z, boite, coins, papillon, pied_caoutchouc


# =====================================================================
#  Éléments communs
# =====================================================================
def decale(c, d):
    """contour fermé [(u, v)] décalé de d vers l'intérieur (angles compris)"""
    c = np.asarray(c, dtype=float)
    a, b = c - np.roll(c, 1, 0), np.roll(c, -1, 0) - c
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b /= np.linalg.norm(b, axis=1, keepdims=True)
    aire = np.sum(c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1])
    s = 1 if aire > 0 else -1
    na, nb = np.stack([-a[:, 1], a[:, 0]], 1) * s, np.stack([-b[:, 1], b[:, 0]], 1) * s
    m = na + nb
    m /= np.linalg.norm(m, axis=1, keepdims=True)
    return c + m * (d / np.maximum(0.35, np.sum(m * na, axis=1)))[:, None]


def dalle(mat, c, f, ep, b=0.003):
    """plaque de contour quelconque ; f(u, v, h) donne le point dans l'espace"""
    def boucle(d, h):
        return np.array([f(u, v, h) for u, v in decale(c, d)])
    anneaux(mat, [boucle(b, 0), boucle(0, b), boucle(0, ep - b), boucle(b, ep)])


def cadre(mat, c, larg, f, ep, b=0.003):
    """anneau suivant le contour c, large de larg vers l'intérieur"""
    P = [(0, b), (0, ep - b), (b, ep), (larg - b, ep), (larg, ep - b), (larg, b), (larg - b, 0), (b, 0)]
    D = [decale(c, d) for d, _ in P]
    anneaux(mat, [np.array([f(D[k][i][0], D[k][i][1], P[k][1]) for k in range(len(P))]) for i in range(len(c))], True)


def touches(x0, larg, n, motif, zb, zf, y, ep, hn, ln, blanc='touche', noir_='laque_noire'):
    """clavier : n touches blanches à partir de x0 ; motif = lettres des blanches ; hn, ln : hauteur et longueur des noires"""
    for i in range(n):
        x = x0 + (i + 0.5) * larg
        boite(blanc, V(x, y - ep / 2, (zb + zf) / 2), larg * 0.955, zf - zb, ep, 0.0014, Y, Z, 0.0008)
        if motif[i % 7] in 'ACDFG' and i < n - 1:
            x += larg / 2 + {'C': -0.09, 'D': 0.09, 'F': -0.11, 'G': 0, 'A': 0.11}[motif[i % 7]] * larg
            w = larg * 0.27
            L = []
            for dw, h, z1 in ((0, -0.001, 0), (0, hn * 0.72, -0.002), (0.10, hn * 0.95, -0.006), (0.24, hn, -0.009)):
                a = w * (1 - dw)
                zz = zb + ln + z1
                L.append(np.array([V(x - a, y + h, zb), V(x + a, y + h, zb), V(x + a, y + h, zz), V(x - a, y + h, zz)]))
            anneaux(noir_, L)


# =====================================================================
#  CONTREBASSE
# =====================================================================
def contrebasse():
    y0 = 0.135            # bas de la caisse
    C0 = V(0, 0.62)       # centre des bombés
    bas = lisse([V(0, 0), V(0.12, 0.005), V(0.225, 0.045), V(0.307, 0.130), V(0.338, 0.245), V(0.324, 0.355), V(0.291, 0.432), V(0.279, 0.466), V(0.296, 0.492)], 10)
    ce = lisse([V(0.296, 0.492), V(0.252, 0.512), V(0.208, 0.556), V(0.187, 0.62), V(0.190, 0.688), V(0.211, 0.740), V(0.243, 0.768)], 10)
    haut_ = lisse([V(0.243, 0.768), V(0.232, 0.795), V(0.246, 0.845), V(0.250, 0.905), V(0.226, 0.985), V(0.165, 1.052), V(0.098, 1.098), V(0.050, 1.135), V(0.030, 1.150)], 10)
    droite = bas[:-1] + ce[:-1] + haut_
    K = np.array(droite + [V(-p[0], p[1]) for p in droite[::-1][:-1]])
    ang = np.arctan2(K[:, 1] - C0[1], K[:, 0] - C0[0])
    ordre = np.argsort(ang)
    ang_, ray_ = ang[ordre], np.linalg.norm(K - C0, axis=1)[ordre]
    # vers le centre, les lignes de niveau s'arrondissent : pas de pli partant des coins
    ga = np.linspace(-math.pi, math.pi, 721)[:-1]
    gr = np.interp(ga, ang_, ray_, period=TAU)
    noyau = np.exp(-(np.arange(-150, 151) / 52) ** 2)
    doux = np.convolve(np.concatenate([gr[-150:], gr, gr[:150]]), noyau / noyau.sum(), 'valid')

    def rayon(a, t):
        w = np.clip((1 - t) / 0.42, 0, 1)
        w = w * w * (3 - 2 * w)
        return 1.02 * t * ((1 - w) * np.interp(a, ang_, ray_, period=TAU) + w * np.interp(a, ga, doux, period=TAU))
    ep, ecl = 0.007, 0.097   # épaisseur des tables, demi-hauteur des éclisses

    def bombe(t, H):
        q = np.clip((1 - t) / 0.72, 0, 1)
        return H * (q * q * (3 - 2 * q)) - 0.0022 * math.exp(-((1 - t - 0.07) / 0.05) ** 2)

    def table(x, y, d=0.0, H=0.034):
        """point sur la table d'harmonie ; y compté depuis le bas de la caisse"""
        p = V(x, y) - C0
        a, d0, bas_, ht = math.atan2(p[1], p[0]), np.linalg.norm(p), 0.0, 1.0
        for _ in range(22):
            t = (bas_ + ht) / 2
            bas_, ht = (t, ht) if rayon(a, t) < d0 else (bas_, t)
        return V(x, y0 + y, ecl + ep + bombe(t, H) + d)

    # éclisses, puis les deux tables qui débordent un peu
    anneaux('vernis', [np.array([V(q[0], y0 + q[1], z) for q in K]) for z in np.linspace(-ecl, ecl, 5)])
    T = [1.0, 0.985, 0.96, 0.93, 0.90, 0.86, 0.81, 0.75, 0.69, 0.62, 0.55, 0.43, 0.30, 0.16, 0.05]
    for s, H, m in ((1, 0.034, 'table'), (-1, 0.022, 'vernis')):
        B = []
        for t, h in ((0.985, -0.0005), (1.0, 0.0012), (1.004, ep * 0.5), (1.0, ep * 0.9)):
            B.append((t, h))
        B += [(t, ep + bombe(t, H)) for t in T[1:]]
        anneaux(m, [np.array([V(*(C0 + V(math.cos(a), math.sin(a)) * rayon(a, t)), 0) + V(0, y0, s * (ecl + h)) for a in ang]) for t, h in B])
        # filets
        for t in (0.958, 0.950):
            P = [V(*(C0 + V(math.cos(a), math.sin(a)) * rayon(a, t)), 0) + V(0, y0, s * (ecl + ep + bombe(t, H))) for a in ang]
            tube('noir', P, 0.0011, 4, haut=Z, ferme=True)

    # ouïes en f
    def ruban(pts, larg):
        P = [table(p[0], p[1]) for p in pts]
        L = []
        for i, p in enumerate(P):
            tg = unit(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])
            c = unit(np.cross(tg, Z))
            w = larg[i] / 2
            L.append(np.array([p - c * w - Z * 0.002, p - c * w + Z * 0.0007, p + Z * 0.0009, p + c * w + Z * 0.0007, p + c * w - Z * 0.002]))
        anneaux('trou', L)
    for s in (-1, 1):
        f = lisse([V(s * x, y) for x, y in ((0.080, 0.690), (0.082, 0.712), (0.098, 0.722), (0.112, 0.706), (0.117, 0.672), (0.121, 0.620), (0.127, 0.570), (0.133, 0.525), (0.144, 0.500), (0.162, 0.500), (0.166, 0.522))], 10)
        u = np.linspace(0, 1, len(f))
        ruban(f, 0.0045 + 0.0085 * np.sin(np.pi * u) ** 1.5)
        for x, y, r in ((0.084, 0.688, 0.0095), (0.161, 0.525, 0.0125)):
            p = table(s * x, y)
            tour('trou', [(r, -0.003), (r, 0.0008), (r * 0.6, 0.0012)], p, Z, 24)
        for q in (-1, 1):
            p = table(s * 0.121 + q * 0.0075, 0.617)
            tour('trou', [(0.003, -0.003), (0.003, 0.0009), (0.001, 0.0010)], p, Z, 8)

    # cordes : sillet, chevalet, cordier
    yC, yS = 0.600, 1.640          # chevalet, sillet (depuis le bas de la caisse)
    zC, zS = 0.272, 0.087
    XC = (-0.054, -0.018, 0.018, 0.054)
    XS = (-0.0155, -0.0052, 0.0052, 0.0155)

    def corde(i, y):
        t = (y - yC) / (yS - yC)
        x = XC[i] + (XS[i] - XC[i]) * t
        return V(x, y0 + y, zC + (zS - zC) * t - (XC[i] ** 2 * 4.2) * (1 - t) - (XS[i] ** 2 * 6) * t)

    def arrondi(mat, stations, n=14):
        """pièce longue à dessus arrondi : stations (y, z du dessus, demi-largeur, flèche, épaisseur)"""
        L = []
        for y, z, w, fl, e in stations:
            c = [V(w * q, y0 + y, z - fl * q * q) for q in np.linspace(1, -1, n)]
            c += [V(-w * 0.97, y0 + y, z - fl - e), V(w * 0.97, y0 + y, z - fl - e)]
            L.append(np.array(c))
        anneaux(mat, L)

    def ztouche(y):
        return zC + (zS - zC) * (y - yC) / (yS - yC) - 0.004 - 0.007 * (yS - y) / 0.85
    arrondi('laque_noire', [(0.788, ztouche(0.79) - 0.002, 0.0425, 0.009, 0.010), (0.792, ztouche(0.792), 0.0430, 0.009, 0.012), (1.15, ztouche(1.15), 0.035, 0.006, 0.013), (1.638, ztouche(1.638), 0.0225, 0.003, 0.009)])
    arrondi('nacre', [(1.638, zS - 0.0005, 0.0225, 0.003, 0.016), (1.647, zS - 0.0015, 0.0225, 0.003, 0.016)])

    # manche et talon
    L = []
    for y, w, zb in ((1.640, 0.0222, 0.036), (1.60, 0.0225, 0.038), (1.45, 0.0245, 0.052), (1.32, 0.0265, 0.066), (1.25, 0.0280, 0.066), (1.215, 0.0290, 0.050), (1.185, 0.0300, 0.016), (1.160, 0.0305, -0.030), (1.145, 0.0305, -0.070), (1.120, 0.0305, -0.085)):
        zf = ztouche(y) - 0.008
        zm = zf - 0.010
        L.append(np.array([V(w, y0 + y, zf), V(-w, y0 + y, zf)] + [V(-w * math.cos(a) ** 0.8 if math.cos(a) > 0 else w * (-math.cos(a)) ** 0.8, y0 + y, zm - (zm - zb) * math.sin(a) ** 0.8) for a in np.linspace(0.001, math.pi - 0.001, 15)]))
    anneaux('vernis', L)

    # cheviller : deux joues, un fond, puis la volute
    joue = [(1.632, 0.077), (1.632, 0.030), (1.70, 0.022), (1.78, 0.008), (1.86, -0.010), (1.925, -0.022), (1.945, -0.005), (1.925, 0.022), (1.885, 0.043), (1.82, 0.056), (1.74, 0.066)]
    for s in (-1, 1):
        dalle('vernis', joue, lambda a, b, h, s=s: V(s * (0.0145 + h), y0 + a, b), 0.0105, 0.002)
    fond = [(y, z) for y, z in ((1.632, 0.050), (1.632, 0.034), (1.70, 0.025), (1.78, 0.011), (1.86, -0.007), (1.925, -0.019), (1.925, 0.018), (1.87, 0.020), (1.78, 0.030), (1.70, 0.042))]
    dalle('noir', fond, lambda a, b, h: V(-0.0148 + h, y0 + a, b), 0.0296, 0.0005)
    cy, cz = 1.940, 0.040
    L = []
    N = 84
    for i in range(N + 1):
        t = i / N
        a = -0.25 + t * TAU * 1.72
        r = 0.060 * (1 - t) ** 0.85 + 0.0125
        e = 0.0125 * (1 - t) + 0.0055             # demi-épaisseur
        w = 0.0250 - 0.0060 * math.sin(math.pi * min(1, t * 2.2)) + 0.012 * max(0, t - 0.35) / 0.65
        d = -Z * math.cos(a) + Y * math.sin(a)
        c = V(0, y0 + cy, cz) + d * r
        L.append(np.array([c + d * e * p + X * w * q for p, q in ((1, 0.80), (0.86, 1), (-0.9, 1), (-1, 0.9), (-1, -0.9), (-0.9, -1), (0.86, -1), (1, -0.80), (0.80, -0.3), (0.80, 0.3))]))
    anneaux('vernis', L)
    tour('vernis', [(0.006, -0.040), (0.0125, -0.036), (0.0135, 0), (0.0125, 0.036), (0.006, 0.040)], V(0, y0 + cy, cz), X, 24)

    # mécaniques
    YR = (1.690, 1.738, 1.786, 1.834)
    ZR = (0.052, 0.048, 0.040, 0.030)
    for i, (y, z) in enumerate(zip(YR, ZR)):
        s = -1 if i % 2 == 0 else 1
        o = V(0, y0 + y, z)
        cylindre('acier', o - X * 0.027, o + X * 0.027, 0.0055, 14)
        P = o + X * s * 0.0252
        boite('cles', P + X * s * 0.001 - Z * 0.004, 0.040, 0.044, 0.002, 0.008, X * s, Y)
        tour('cles', [(0.0135, 0), (0.0145, 0.001), (0.0145, 0.004), (0.0125, 0.005), (0.005, 0.0052), (0.005, 0.007), (0.002, 0.008)], P + X * s * 0.002, X * s, 28)
        q = P + V(s * 0.006, 0.0165, -0.004)
        cylindre('acier', q, q + X * s * 0.046, 0.0030, 12)
        for k in range(4):
            tore('acier', q + X * s * (0.004 + 0.003 * k), X, 0.0032, 0.0009, 12, 6)
        boite('cles', q + X * s * 0.016, 0.010, 0.010, 0.004, 0.003, X, Y)
        plaque('cles', [(0.0165 * math.cos(a) * (1 + 0.10 * math.cos(2 * a)), 0.0125 * math.sin(a) * (1 - 0.18 * math.cos(2 * a))) for a in np.arange(28) * TAU / 28], q + X * s * 0.056 - Z * 0.002, Z, Y, 0.004, 0.0012)

    # chevalet
    pied = table(0, yC)[2]
    M = [(0.064, 0.0), (0.030, 0.0), (0.022, 0.020), (0.0, 0.034), (-0.022, 0.020), (-0.030, 0.0), (-0.064, 0.0), (-0.066, 0.008), (-0.054, 0.018), (-0.044, 0.036), (-0.054, 0.052), (-0.066, 0.060), (-0.064, 0.072), (-0.054, 0.080), (-0.060, 0.104)]
    Ht = zC - pied + 0.0025
    dessus = [(x, Ht - 4.2 * x * x - 0.002) for x in np.linspace(-0.066, 0.066, 13)]
    ct = M + dessus + [(0.060, 0.104), (0.054, 0.080), (0.064, 0.072), (0.066, 0.060), (0.054, 0.052), (0.044, 0.036), (0.054, 0.018), (0.066, 0.008)]
    anneaux('erable', [np.array([V(u * (1 - k), y0 + yC + h, pied - 0.004 + v * (1 - k * 0.2)) for u, v in ct]) for h, k in ((-0.011, 0.02), (-0.009, 0), (0.005, 0), (0.007, 0.02))])
    for s in (-1, 1):   # ajours du chevalet
        for u, v, r in ((s * 0.030, 0.072, 0.0085), (s * 0.021, 0.056, 0.006)):
            for h, d in ((0.0068, 1), (-0.0108, -1)):
                tour('trou', [(r, 0), (r * 0.95, 0.0006), (r * 0.3, 0.0007)], V(u, y0 + yC + h, pied + v), Y * d, 20)
    tour('trou', [(0.010, 0), (0.0095, 0.0006), (0.003, 0.0007)], V(0, y0 + yC - 0.0108, pied + 0.080), -Y, 20)

    # cordier et son attache
    arrondi('laque_noire', [(0.118, 0.140, 0.019, 0.004, 0.008), (0.124, 0.143, 0.022, 0.005, 0.012), (0.30, 0.180, 0.034, 0.008, 0.014), (0.440, 0.212, 0.044, 0.011, 0.014), (0.450, 0.211, 0.042, 0.011, 0.010)])
    for s in (-1, 1):
        tube('acier', coins([V(s * 0.010, y0 + 0.125, 0.134), V(s * 0.012, y0 + 0.002, 0.116), V(s * 0.012, y0 - 0.010, 0.085), V(s * 0.008, y0 - 0.012, 0.012)], 0.010), 0.0022, 8)
    boite('laque_noire', V(0, y0 + 0.000, 0.106), 0.060, 0.020, 0.020, 0.003, Z, Y)

    # les quatre cordes
    for i, r in enumerate((0.0021, 0.0018, 0.0015, 0.0012)):
        h = V(XC[i] * 0.62, y0 + 0.415, 0.212 - 0.011 * (XC[i] * 0.62 / 0.044) ** 2 + 0.0015)
        z_ = V(XS[i], y0 + YR[(3, 1, 0, 2)[i]] - 0.004, ZR[(3, 1, 0, 2)[i]] + 0.0062)
        tube('acier', [h, corde(i, yC), corde(i, yS), z_], r, 8)
        tour('cles', [(0.0035, 0), (0.0042, 0.001), (0.0030, 0.003)], h - Z * 0.001, Z, 14)

    # pique
    tour('laque_noire', [(0.012, -0.055), (0.017, -0.050), (0.020, -0.030), (0.024, -0.010), (0.024, 0.004)], V(0, y0, 0), Y, 32)
    cylindre('acier', V(0, 0.018, 0), V(0, y0 - 0.045, 0), 0.0055, 16)
    tour('cles', [(0.009, 0), (0.010, 0.002), (0.010, 0.012), (0.008, 0.014)], V(0, y0 - 0.068, 0), Y, 20)
    papillon(V(0.010, y0 - 0.061, 0), X, 0.7, 'cles')
    tour('noir', [(0.007, 0), (0.012, 0.002), (0.012, 0.010), (0.007, 0.026)], V(0, 0, 0), Y, 24)

    # logo, en bas à droite de la table
    logo(lambda x, y: table(0.205 + x, 0.235 + y, 0.0006), 0.150, n=22)


# =====================================================================
#  PIANO À QUEUE
# =====================================================================
def piano():
    W = 0.745
    courbe = lisse([V(-W, -1.52), V(-0.725, -1.66), V(-0.640, -1.765), V(-0.490, -1.800), V(-0.330, -1.755), V(-0.205, -1.620), V(-0.095, -1.420), V(0.050, -1.215), V(0.260, -1.040), V(0.490, -0.900), V(0.665, -0.740), V(0.735, -0.580), V(W, -0.470)], 10)
    plan = [V(-W, 0.0), V(-W, -0.4), V(-W, -0.9)] + courbe + [V(W, -0.25), V(W, 0.0)]
    hR, hB = 0.965, 0.655

    def a_plat(y):
        return lambda x, z, h: V(x, y + h, z)

    def fond(x):
        """z de la ceinture à l'abscisse x"""
        c = decale(plan, 0.04)
        zs = [p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]) for p, q in zip(c, c[1:]) if (p[0] - x) * (q[0] - x) <= 0 and abs(q[0] - p[0]) > 1e-6]
        return min(zs)

    # ceinture, table d'harmonie, cadre en fonte dorée
    cadre('laque_noire', plan, 0.034, a_plat(hB), hR - hB, 0.004)
    dalle('erable', decale(plan, 0.030), a_plat(0.790), 0.010, 0.001)
    dalle('laque_noire', decale(plan, 0.030), a_plat(0.660), 0.012, 0.001)
    ci = decale(plan, 0.036)
    cadre('fonte', ci, 0.062, a_plat(0.862), 0.016, 0.004)
    dalle('fonte', [(-0.705, -0.036), (-0.705, -0.245), (0.705, -0.245), (0.705, -0.036)], a_plat(0.864), 0.016, 0.003)
    for xa, xb in ((-0.275, -0.40), (0.07, -0.05), (0.33, 0.28), (0.53, 0.52)):
        A, B = V(xa, 0.878, -0.22), V(xb, 0.878, fond(xb) + 0.05)
        tube('fonte', [A, A + (B - A) * 0.04, A + (B - A) * 0.96, B], 1, 10, haut=Y, plat=(0.022, 0.030))
    tube('fonte', [V(-0.69, 0.882, -0.235), V(0.69, 0.882, -0.235)], 1, 10, haut=Y, plat=(0.020, 0.022))

    # cordes : les graves croisent par-dessus
    P1, P2 = [], []
    for i in range(62):
        t = i / 61
        x = -0.245 + t * 0.925
        xe = x - 0.27 * (1 - t) ** 1.2
        z = min(-0.36, fond(xe) + 0.115 + 0.02 * t)
        if min(abs(x - q) for q in (-0.275, 0.07, 0.33, 0.53)) < 0.010:
            continue
        for e in (-0.0028, 0.0028):
            tube('acier', [V(x + e, 0.889, -0.075 - 0.02 * (i % 3)), V(x + e, 0.892, -0.235), V(xe + e, 0.886, z)], 0.0008, 4)
            tour('acier', [(0.0028, 0), (0.0030, 0.012), (0.0022, 0.014)], V(x + e, 0.879, -0.075 - 0.02 * (i % 3)), Y, 8)
        P1.append(V(x + (xe - x) * 0.86, 0.872, -0.235 + (z + 0.235) * 0.86))
        if t < 0.80:
            boite('noir', V(x + (xe - x) * 0.07, 0.905, -0.315), 0.0105, 0.055, 0.018, 0.002, Y, Z)
            boite('feutre_blanc', V(x + (xe - x) * 0.07, 0.8945, -0.315), 0.0095, 0.050, 0.004, 0.001, Y, Z)
    for i in range(24):
        t = i / 23
        x = -0.685 + t * 0.385
        xe = -0.590 + t * 0.44
        z = fond(xe) + 0.130 + 0.03 * t
        tube('cuivre', [V(x, 0.896, -0.080 - 0.02 * (i % 3)), V(x, 0.901, -0.235), V(xe, 0.905, z)], 0.0019 - 0.0006 * t, 5)
        tour('acier', [(0.0030, 0), (0.0032, 0.016), (0.0022, 0.018)], V(x, 0.879, -0.080 - 0.02 * (i % 3)), Y, 8)
        P2.append(V(x + (xe - x) * 0.88, 0.885, -0.235 + (z + 0.235) * 0.88))
        boite('noir', V(x + (xe - x) * 0.06, 0.918, -0.315), 0.0125, 0.055, 0.018, 0.002, Y, Z)
    tube('erable', P1, 1, 8, haut=Y, plat=(0.026, 0.026))
    tube('erable', P2, 1, 8, haut=Y, plat=(0.026, 0.028))

    # clavier : lit, joues, listel, touches, cylindre
    dalle('laque_noire', [(-W, -0.03), (W, -0.03), (W, 0.290), (-W, 0.290)], a_plat(0.605), 0.056, 0.004)
    profil = [(-0.02, 0.607), (0.290, 0.607), (0.290, 0.752), (0.283, 0.774), (0.262, 0.790), (0.225, 0.797), (0.130, 0.806), (0.095, 0.822), (0.074, 0.856), (0.066, 0.900), (0.062, hR - 0.004), (-0.02, hR - 0.004)]
    for s in (-1, 1):
        dalle('laque_noire', profil, lambda z, y, h, s=s: V(s * (0.630 + h), y, z), W - 0.630, 0.004)
        boite('laque_noire', V(s * 0.6215, 0.698, 0.175), 0.017, 0.210, 0.075, 0.002, Y, Z)
    boite('laque_noire', V(0, 0.688, 0.268), 1.262, 0.052, 0.018, 0.003, Z, Y)
    touches(-0.6115, 0.02352, 52, 'ABCDEFG', 0.105, 0.253, 0.728, 0.020, 0.0115, 0.095)
    boite('feutre', V(0, 0.732, 0.102), 1.224, 0.007, 0.007, 0.001, Y, Z)
    f0, f1 = V(0, 0.734, 0.100), V(0, 0.905, 0.062)
    nf = unit(np.cross(X, f1 - f0) * 1.0)
    nf = nf if nf[2] > 0 else -nf
    boite('laque_noire', (f0 + f1) / 2 - nf * 0.009, 1.262, np.linalg.norm(f1 - f0), 0.018, 0.003, nf, Y)
    boite('laque_noire', V(0, 0.930, 0.020), 1.262, 0.066, 0.084, 0.008, Z, Y, 0.003)
    um = unit(f1 - f0)
    logo(lambda x, y: (f0 + f1) / 2 + um * (y + 0.004) + X * x + nf * 0.0007, 0.150, n=2)
    for s in (-1, 1):
        boite('cles', V(s * 0.30, 0.9640, 0.020), 0.060, 0.012, 0.002, 0.002, Y, Z)

    # pupitre et partition ouverte
    o, inc = V(0, 0.968, -0.080), math.radians(20)
    vp, np_ = V(0, math.cos(inc), -math.sin(inc)), V(0, math.sin(inc), math.cos(inc))
    ct = [(-0.36, 0.0), (0.36, 0.0), (0.372, 0.10), (0.36, 0.165)] + [(x, 0.205 + 0.020 * math.cos(math.pi * x / 0.68)) for x in np.linspace(0.33, -0.33, 15)] + [(-0.36, 0.165), (-0.372, 0.10)]
    dalle('laque_noire', ct, lambda u, v, h: o + X * u + vp * v + np_ * h, 0.014, 0.003)
    boite('laque_noire', o + np_ * 0.026 + vp * 0.006, 0.70, 0.012, 0.030, 0.003, np_, vp)
    boite('laque_noire', V(0, 0.960, -0.085), 0.80, 0.110, 0.012, 0.006, Y, Z)
    rng = np.random.default_rng(3)
    for s in (-1, 1):
        def page(u, v, h, s=s):
            return o + X * s * u + vp * (0.014 + v) + np_ * (0.0155 + h + 0.010 * math.sin(math.pi * min(1, u / 0.21)) * (1 - u / 0.30))
        g = np.linspace(0.001, 0.210, 9)
        anneaux('touche', [np.array([page(u, 0, 0), page(u, 0.285, 0), page(u, 0.285, 0.0012), page(u, 0, 0.0012)]) for u in g])
        for k in range(7):
            v0 = 0.030 + 0.035 * k
            for li in range(5):
                tube('grave_gris', [page(u, v0 + li * 0.0032, 0.0014) for u in np.linspace(0.018, 0.194, 6)], 0.00035, 3)
            for u in np.arange(0.032, 0.190, 0.0125):
                if rng.random() < 0.82:
                    v = v0 + 0.0016 * rng.integers(0, 9)
                    c = page(u, v, 0.0016)
                    tour('noir', [(0.0021, 0), (0.0021, 0.0004), (0.0008, 0.0005)], c, np_, 8)
                    tube('noir', [c + X * 0.0018, c + X * 0.0018 + vp * 0.0105], 0.00035, 3)

    # couvercle ouvert, rabat replié dessus, béquille
    al = math.radians(37)
    ch, sh = math.cos(al), math.sin(al)
    zc = -0.300

    def couv(x, z, h):
        return V(-W, hR + 0.004, 0) + (x + W) * V(ch, sh, 0) + V(0, 0, z) + h * V(-sh, ch, 0)
    grand = [V(-W - 0.004, zc)] + [p for p in decale(plan, -0.012) if p[1] < zc - 0.02] + [V(W + 0.012, zc)]
    dalle('laque_noire', grand, couv, 0.018, 0.004)
    dalle('laque_noire', [(-W + 0.004, zc - 0.006), (-W + 0.004, zc - 0.300), (W + 0.004, zc - 0.300), (W + 0.004, zc - 0.006)], lambda x, z, h: couv(x, z, h + 0.021), 0.017, 0.004)
    for x in (-0.55, 0.0, 0.55):
        cylindre('cles', couv(x - 0.035, zc + 0.002, 0.019), couv(x + 0.035, zc + 0.002, 0.019), 0.0045, 12)
    for z in (-0.45, -0.95, -1.45):
        cylindre('cles', V(-W - 0.003, hR + 0.003, z - 0.04), V(-W - 0.003, hR + 0.003, z + 0.04), 0.0055, 12)
    bx = 0.690
    A = V(bx, hR - 0.030, -0.560)
    d = (bx + W) * ch
    B = couv(d - W, -0.600, -0.004)
    tube('laque_noire', [A, A + (B - A) * 0.5, B], 1, 12, haut=Z, plat=(0.020, 0.016))
    tour('cles', [(0.013, -0.004), (0.015, 0), (0.015, 0.012), (0.012, 0.014)], A, unit(B - A), 20)
    boite('cles', couv(d - W, -0.600, -0.001), 0.060, 0.034, 0.003, 0.008, V(-sh, ch, 0), Z)

    # pieds et roulettes
    for x, z in ((-0.640, -0.080), (0.640, -0.080), (-0.440, -1.480)):
        L = []
        for y, w in ((0.660, 0.066), (0.612, 0.066), (0.606, 0.060), (0.596, 0.060), (0.590, 0.066), (0.560, 0.064), (0.545, 0.052), (0.150, 0.034), (0.142, 0.040), (0.120, 0.040), (0.112, 0.033), (0.095, 0.031)):
            L.append(np.array([V(x + a * w / 0.066, y, z + b * w / 0.066) for a, b in rectangle(0.132, 0.132, 0.012, 3)]))
        anneaux('laque_noire', L)
        tour('cles', [(0.034, 0.108), (0.036, 0.100), (0.033, 0.082), (0.016, 0.078), (0.014, 0.060)][::-1], V(x, 0, z), Y, 28)
        for s in (-1, 1):
            boite('cles', V(x + s * 0.014, 0.044, z + 0.008), 0.030, 0.050, 0.004, 0.010, X, Y)
        tour('cles', [(0.020, -0.010), (0.029, -0.009), (0.030, -0.006), (0.030, 0.006), (0.029, 0.009), (0.020, 0.010)], V(x, 0.030, z + 0.012), X, 32)

    # lyre des pédales
    zl = 0.020
    for s in (-1, 1):
        q = [V(s * x, y, zl) for x, y in ((0.052, 0.612), (0.085, 0.560), (0.098, 0.480), (0.080, 0.390), (0.060, 0.310), (0.066, 0.220), (0.084, 0.140))]
        tube('laque_noire', lisse(q, 10), 1, 14, haut=Z, plat=(0.030, 0.034))
        cylindre('cles', V(s * 0.060, 0.130, zl - 0.020), V(s * 0.11, 0.625, -0.250), 0.005, 12)
    boite('laque_noire', V(0, 0.612, zl), 0.170, 0.080, 0.030, 0.008, Y, Z)
    boite('laque_noire', V(0, 0.112, zl), 0.262, 0.105, 0.064, 0.012, Y, Z, 0.005)
    for x in (-0.030, 0.0, 0.030):
        cylindre('cles', V(x, 0.140, zl), V(x, 0.600, zl), 0.0035, 10)
    for x in (-0.072, 0, 0.072):
        L = []
        for z, w, y, e in ((0.045, 0.009, 0.110, 0.008), (0.090, 0.009, 0.108, 0.008), (0.130, 0.013, 0.100, 0.008), (0.160, 0.019, 0.090, 0.009), (0.178, 0.018, 0.084, 0.008), (0.188, 0.011, 0.081, 0.005)):
            L.append(np.array([V(x + w * math.copysign(abs(math.cos(a)) ** 0.7, math.cos(a)), y + e / 2 * math.copysign(abs(math.sin(a)) ** 0.7, math.sin(a)), z + zl - 0.02) for a in np.arange(16) * TAU / 16]))
        anneaux('cles', L)

    # banquette capitonnée
    bz, bl, bp = 0.640, 0.400, 0.175    # centre, demi-longueur, demi-profondeur
    nx, nz = 56, 28
    S, F = [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, v = i / nx * 2 - 1, j / nz * 2 - 1
            bord = (1 - abs(u) ** 14) ** 0.5 * (1 - abs(v) ** 7) ** 0.5
            p, q = (u + 1) * 4, (v + 1) * 2          # boutons en quinconce
            cap = abs(math.sin(math.pi * (p + q) / 2) * math.sin(math.pi * (p - q) / 2)) ** 0.45
            S.append(V(u * bl, 0.460 + 0.040 * bord * (0.62 + 0.38 * cap), bz + v * bp))
    k = nx + 1
    F += [(j * k + i, (j + 1) * k + i, (j + 1) * k + i + 1, j * k + i + 1) for j in range(nz) for i in range(nx)]
    tr = [i for i in range(nx)] + [j * k + nx for j in range(nz)] + [nz * k + i for i in range(nx, 0, -1)] + [j * k for j in range(nz, 0, -1)]
    b0 = len(S)
    S += [V(S[i][0], 0.445, S[i][2]) for i in tr]
    m = len(tr)
    F += [(tr[i], tr[(i + 1) % m], b0 + (i + 1) % m, b0 + i) for i in range(m)] + [tuple(b0 + i for i in range(m))]
    ajoute('cuir_noir', S, F)
    for a in range(1, 8):
        for b in range(1, 4):
            if (a + b) % 2 == 0:
                boule('cuir_noir', V((a / 4 - 1) * bl, 0.4855, bz + (b / 2 - 1) * bp), 0.0065, 12)
    boite('laque_noire', V(0, 0.415, bz), bl * 2 + 0.004, bp * 2 + 0.004, 0.062, 0.010, Y, Z, 0.004)
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (bl - 0.036), bz + sz * (bp - 0.036)
            anneaux('laque_noire', [np.array([V(x + a * w, y, z + b * w) for a, b in rectangle(0.056, 0.056, 0.006, 2)]) for y, w in ((0.400, 1), (0.340, 1), (0.330, 0.86), (0.030, 0.58), (0.0, 0.58))])
            anneaux('cles', [np.array([V(x + a * w, y, z + b * w) for a, b in rectangle(0.056, 0.056, 0.006, 2)]) for y, w in ((0.044, 0.62), (0.042, 0.66), (0.003, 0.63), (0.0, 0.58))])
        tour('cles', [(0.008, 0), (0.008, 0.010), (0.026, 0.012), (0.028, 0.015), (0.028, 0.025), (0.026, 0.028)], V(sx * (bl + 0.001), 0.415, bz), X * sx, 28)


# =====================================================================
#  MÉLODICA (32 touches)
# =====================================================================
def melodica():
    L2 = 0.2330           # demi-longueur du corps
    lt = 0.0222           # largeur d'une touche
    xk = lt * 19 / 2

    def profile(mat, c, xs, n=4, r=0.004):
        """profil (z, y) aux angles arrondis, étiré selon x ; xs = [(x, retrait)]"""
        c = [V(*p) for p in c]
        P = []
        for a, b, d in zip([c[-1]] + c, c, c[1:] + [c[0]]):
            k = min(r, np.linalg.norm(a - b) * 0.45, np.linalg.norm(d - b) * 0.45)
            A, D = b + unit(a - b) * k, b + unit(d - b) * k
            P += [A * (1 - t) ** 2 + b * 2 * t * (1 - t) + D * t * t for t in np.linspace(0, 1, n)]
        anneaux(mat, [np.array([V(x, q[1], q[0]) for q in (decale(P, d) if d else P)]) for x, d in xs])

    def bouts(a, b, e=0.004):
        return [(a, e * 0.9), (a + e * 0.3, e * 0.3), (a + e, 0), (b - e, 0), (b - e * 0.3, e * 0.3), (b, e * 0.9)]
    # coque : dessous, dos incliné, joues, lèvre avant
    profile('noir', [(-0.050, 0.0), (0.054, 0.0), (0.056, 0.012), (-0.052, 0.012)], bouts(-L2 + 0.002, L2 - 0.002, 0.002), r=0.003)
    profile('laque', [(-0.054, 0.010), (0.059, 0.010), (0.060, 0.0215), (-0.054, 0.0215)], bouts(-L2, L2), r=0.0035)
    dos = [(-0.054, 0.012), (-0.010, 0.012), (-0.010, 0.0385), (-0.016, 0.0425), (-0.044, 0.0475), (-0.054, 0.0420)]
    profile('laque', dos, bouts(-L2, L2), r=0.004)
    joue = [(-0.054, 0.012), (0.060, 0.012), (0.060, 0.0290), (0.052, 0.0360), (-0.010, 0.0405), (-0.016, 0.0425), (-0.044, 0.0475), (-0.054, 0.0420)]
    for s in (-1, 1):
        a, b = sorted((s * (xk + 0.0012), s * L2))
        profile('laque', joue, bouts(a, b, 0.003), r=0.004)
    boite('noir', V(0, 0.0222, 0.024), xk * 2 + 0.002, 0.068, 0.002, 0.001, Y, Z)
    # filet argenté tout autour
    for z in (-0.0545, 0.0602):
        tube('acier', [V(-L2 + 0.006, 0.0165, z), V(L2 - 0.006, 0.0165, z)], 1, 8, haut=Z, plat=(0.0022, 0.0012))

    touches(-xk, lt, 19, 'FGABCDE', -0.0095, 0.0555, 0.0325, 0.0090, 0.0075, 0.040)
    boite('feutre', V(0, 0.0335, -0.0098), xk * 2, 0.0014, 0.004, 0.0004, Y, Z)

    # dessus incliné : logo au centre, ouïes de part et d'autre
    A, B = V(0, 0.0425, -0.016), V(0, 0.0475, -0.044)
    v = unit(B - A)
    n = unit(np.cross(X, v))
    n = n if n[1] > 0 else -n
    c = (A + B) / 2
    logo(lambda x, y: c + X * x + v * y + n * 0.0003, 0.0330, n=2)
    for s in (-1, 1):
        for k in range(15):
            p = c + X * s * (0.045 + 0.0085 * k)
            plaque('trou', rectangle(0.0032, 0.0170, 0.0015, 3), p - n * 0.001, n, v, 0.0013, 0.0002)
        # vis du capot
        tour('acier', [(0.0028, 0), (0.0028, 0.0006), (0.0020, 0.0010)], c + X * s * (L2 - 0.012) - n * 0.0004, n, 16)
    # bouton d'évacuation de l'eau, à droite
    tour('acier', [(0.0085, 0), (0.0090, 0.001), (0.0080, 0.003), (0.0060, 0.0035), (0.0060, 0.008), (0.0045, 0.0095)], V(L2 - 0.0005, 0.027, -0.028), X, 28)
    # quatre patins
    for s in (-1, 1):
        for z in (-0.036, 0.040):
            tour('noir', [(0.006, -0.0020), (0.007, -0.0010), (0.007, 0.002)], V(s * (L2 - 0.030), 0, z), Y, 18)

    # embout, tuyau annelé, bec
    o = V(-L2, 0.028, -0.026)
    tour('noir', [(0.0105, 0), (0.0110, 0.001), (0.0100, 0.004), (0.0082, 0.005), (0.0076, 0.018)], o, -X, 28)
    tour('plastique', [(0.0080, 0.010), (0.0092, 0.011), (0.0092, 0.020), (0.0080, 0.024)], o, -X, 28)
    P = lisse([o - X * 0.022, o + V(-0.055, 0.000, 0.004), o + V(-0.092, -0.008, 0.034), o + V(-0.098, -0.016, 0.078), o + V(-0.066, -0.0195, 0.114), o + V(-0.015, -0.0195, 0.126), o + V(0.040, -0.0195, 0.127)], 60)
    # points régulièrement espacés
    s_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    N = int(s_[-1] / 0.00115)
    t = np.linspace(0, s_[-1], N + 1)
    Q = np.stack([np.interp(t, s_, np.array(P)[:, k]) for k in range(3)], 1)
    tube('plastique', Q, [0.0066 + 0.0011 * math.sin(TAU * i / 4) for i in range(N + 1)], 14)
    e = Q[-1]
    tour('plastique', [(0.0078, -0.004), (0.0092, -0.002), (0.0092, 0.010), (0.0075, 0.013)], e, X, 28)
    L = []
    for x, w, h in ((0.008, 0.0072, 0.0072), (0.016, 0.0074, 0.0070), (0.030, 0.0085, 0.0056), (0.044, 0.0100, 0.0042), (0.052, 0.0104, 0.0036), (0.054, 0.0112, 0.0044), (0.057, 0.0112, 0.0044), (0.0585, 0.0100, 0.0034)):
        L.append(np.array([e + V(x, h * math.sin(a), w * math.cos(a)) for a in np.arange(24) * TAU / 24]))
    anneaux('noir', L)
    boite('trou', e + X * 0.0584, 0.0130, 0.0032, 0.0008, 0.0014, X, Y, 0.0002)


INSTRUMENTS = {'contrebasse': contrebasse, 'piano': piano, 'melodica': melodica}

if __name__ == '__main__':
    nom = sys.argv[1]
    INSTRUMENTS[nom]()
    exporte(os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(MODELES, nom + '.glb'))

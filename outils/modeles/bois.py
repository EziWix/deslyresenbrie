"""Bois modélisés par code avec Blender (bpy), exportés en .glb pour le site.

    python bois.py flute|piccolo|clarinette|hautbois|clarinette-basse|basson [sortie.glb]

Chaque pièce se place sur un « Corps » par (h, az, d) : h = distance depuis le haut le long du tube (m),
az = angle autour du tube en degrés (0 = devant, positif = côté gauche du musicien), d = hauteur au-dessus de la surface.
"""
import math
import os
import sys

import numpy as np

import atelier
from atelier import *  # noqa: F401,F403

atelier.FINESSE = 1.8


class Corps:
    def __init__(self, o, axe, devant, cote, rayon, metal='acier'):
        self.o, self.A, self.F, self.S = np.asarray(o, dtype=float), unit(axe), unit(devant), unit(cote)
        self.R, self.m = rayon, metal

    def n(self, az):
        a = math.radians(az)
        return self.F * math.cos(a) + self.S * math.sin(a)

    def p(self, h, az, d=0.0):
        return self.o + self.A * h + self.n(az) * (self.R(h) + d)

    # ---- pièces tournées autour du corps
    def tourne(self, mat, profil, n=56):
        tour(mat, [(r, h) for h, r in profil], self.o, self.A, n, self.F)

    def bague(self, h0, h1, sail=0.0012, mat=None):
        a, b = self.R(h0), self.R(h1)
        e = min(0.0006, (h1 - h0) / 4)
        self.tourne(mat or self.m, [(h0, a - 0.001), (h0, a + sail - e / 2), (h0 + e, a + sail), (h1 - e, b + sail), (h1, b + sail - e / 2), (h1, b - 0.001)])

    # ---- mécanisme
    def poteau(self, h, az, d, r=0.0021):
        q, n = self.p(h, az), self.n(az)
        tour(self.m, [(r * 1.45, -0.0012), (r * 1.45, 0.0006), (r * 0.72, 0.0014), (r * 0.62, d - r * 0.8), (r * 0.8, d - r * 0.6)], q, n, 14)
        boule(self.m, q + n * d, r, 14)

    def axe(self, h0, h1, az, d, manchons=(), poteaux=(), r=0.0012):
        """tringle parallèle au corps, sur ses poteaux, avec des tubes de clé (manchons)"""
        cylindre(self.m, self.p(h0 - 0.0012, az, d), self.p(h1 + 0.0012, az, d), r, 10)
        for h in (h0, h1, *poteaux):
            self.poteau(h, az, d)
        for a, b in manchons:
            cylindre(self.m, self.p(a, az, d), self.p(b, az, d), r * 1.65, 12, 0.0003)

    def axe_travers(self, h, az, d, L=0.010, r=0.0011):
        """petit axe perpendiculaire au corps, entre deux poteaux : pivot d'un levier"""
        t = np.cross(self.A, self.n(az))
        q = self.p(h, az, d)
        cylindre(self.m, q - t * L / 2, q + t * L / 2, r, 10)
        for k in (-1, 1):
            e = q + t * k * L / 2
            c = self.o + self.A * h
            m = unit(e - c)
            b = c + m * (self.R(h) - 0.001)
            cylindre(self.m, b, e, 0.0012, 10)
            boule(self.m, e, 0.0018, 12)

    def ruban(self, pts, larg, ep=0.0016, n=6, mat=None):
        """lame suivant le corps : pts = [(h, az, d)], larg = largeurs aux mêmes points ; bouts arrondis"""
        r0 = self.R(pts[0][0])
        c = [V(h, math.radians(az) * r0, d) for h, az, d in pts]
        q = lisse(c, n) if len(c) > 2 else [c[0] + (c[1] - c[0]) * i / 8 for i in range(9)]
        k = (len(q) - 1) / (len(pts) - 1)
        la = np.interp(np.arange(len(q)), np.arange(len(pts)) * k, np.broadcast_to(larg, (len(pts),)))
        P = [self.p(a[0], math.degrees(a[1] / r0), a[2]) for a in q]
        N = [self.n(math.degrees(a[1] / r0)) for a in q]
        # bouts arrondis : on ajoute des points tout près des extrémités
        P2, N2, L2 = [], [], []

        def bout(i, j):
            t = unit(P[i] - P[j])
            w = la[i] / 2
            l = [(P[i] + t * w * f, N[i], la[i] * g) for f, g in ((0.10, 0.97), (0.45, 0.83), (0.72, 0.60), (0.86, 0.32))]
            return l
        deb = bout(0, 1)[::-1]
        fin = bout(-1, -2)
        for a, b, l in deb + [(P[i], N[i], la[i]) for i in range(len(P))] + fin:
            P2.append(a), N2.append(b), L2.append(l)
        B = []
        for i, (a, nn, l) in enumerate(zip(P2, N2, L2)):
            T = unit(P2[min(i + 1, len(P2) - 1)] - P2[max(i - 1, 0)])
            u, w = base(T, nn)
            s = []
            for x in np.arange(10) * TAU / 10:
                cx, sx = math.cos(x), math.sin(x)
                s.append(a + u * math.copysign(abs(cx) ** 0.6, cx) * ep / 2 + w * math.copysign(abs(sx) ** 0.6, sx) * l / 2)
            B.append(np.array(s))
        anneaux(mat or self.m, B)

    def plateau(self, h, az, r, e=0.0034, creux=False, perce=False, chem=None):
        """tampon fermé : cheminée, tampon et coupelle ; creux = dessus à cuvette (flûte), perce = petit trou au centre"""
        q, n = self.p(h, az), self.n(az)
        s = r * r / (2 * self.R(h)) + 0.0008
        tour(chem or self.m, [(r * 0.86, -s), (r * 0.86, e - 0.0020)], q, n, 26)
        tour('cuir', [(r * 0.90, e - 0.0021), (r * 0.93, e - 0.0010)], q, n, 26)
        k = r / 0.008
        if creux:
            pr = [(r * 0.94, e - 0.0012), (r, e - 0.0010), (r, e + 0.0008), (r * 0.955, e + 0.0013), (r * 0.90, e + 0.0011), (r * 0.80, e + 0.0004), (r * 0.40, e + 0.0001), (r * 0.02, e)]
        else:
            pr = [(r * 0.94, e - 0.0012), (r, e - 0.0010), (r, e), (r * 0.93, e + 0.0008 * k), (r * 0.70, e + 0.0014 * k), (r * 0.40, e + 0.0017 * k), (r * 0.02, e + 0.0018 * k)]
        tour(self.m, pr, q, n, 30)
        if perce:
            tour(self.m, [(r * 0.34, e), (r * 0.34, e + 0.0022 * k), (r * 0.22, e + 0.0022 * k), (r * 0.20, e + 0.0014 * k)], q, n, 18)
            tour('trou', [(r * 0.21, e), (r * 0.21, e + 0.0019 * k)], q, n, 14)

    def bras(self, h0, az0, d0, h, az, r, e=0.0034, larg=0.0036, creux=False):
        """bras plat entre une tringle et le centre d'un plateau"""
        z = e + (0.0012 if creux else 0.0018 * r / 0.008)
        a = lambda t: az0 + (az - az0) * t
        self.ruban([(h0, az0, d0 + 0.0004), (h0 + (h - h0) * 0.35, a(0.35), max(d0, z) + 0.0006), (h0 + (h - h0) * 0.75, a(0.75), z + 0.0006), (h, az, z)], [larg * 1.1, larg, larg, larg * 0.85], 0.0015, 5)

    def anneau(self, h, az, r, h0=None, az0=None, d0=0.0):
        """trou à anneau (clarinette) : cheminée, trou sombre, anneau de métal et son bras"""
        q, n = self.p(h, az), self.n(az)
        s = r * r / (2 * self.R(h)) + 0.001
        tour('grenadille', [(r * 0.86, -s), (r * 0.86, 0.0016), (r * 0.80, 0.0020), (r * 0.62, 0.0019), (r * 0.56, 0.0010)], q, n, 26)
        tour('trou', [(r * 0.58, -s), (r * 0.58, 0.0012)], q, n, 20)
        if h0 is not None:
            tour(self.m, [(r * 0.93, 0.0010), (r * 1.17, 0.0010), (r * 1.20, 0.0018), (r * 1.10, 0.0027), (r * 0.98, 0.0027), (r * 0.93, 0.0019), (r * 0.93, 0.0010)], q, n, 34)
            t = math.degrees(r * 1.05 / self.R(h)) * (1 if az0 > az else -1)
            self.ruban([(h0, az0, d0), (h, (az0 + az + t) / 2, (d0 + 0.0024) / 2 + 0.0006), (h, az + t, 0.0019)], [0.0042, 0.0034, 0.0040], 0.0015, 5)

    def logo(self, h, az, larg, d=0.0):
        logo_tour(lambda s, a, e: self.p(s, math.degrees(a), e + d), h, math.radians(az), larg, -self.A if abs(self.A[1]) > 0.5 else (0, 1, 0))


def profil_lisse(pts):
    """fonction rayon(h) passant par les points donnés, en douceur"""
    h = np.array([p[0] for p in pts], dtype=float)
    r = np.array([p[1] for p in pts], dtype=float)
    # pentes monotones (Fritsch-Carlson)
    d = np.diff(r) / np.diff(h)
    m = np.concatenate([[d[0]], np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / np.where(d[:-1] + d[1:] == 0, 1, d[:-1] + d[1:]), 0), [d[-1]]])

    def f(x):
        x = min(max(x, h[0]), h[-1])
        i = min(int(np.searchsorted(h, x, 'right')) - 1, len(h) - 2)
        L = h[i + 1] - h[i]
        t = (x - h[i]) / L
        return float((1 + 2 * t) * (1 - t) ** 2 * r[i] + t * (1 - t) ** 2 * L * m[i] + t * t * (3 - 2 * t) * r[i + 1] + t * t * (t - 1) * L * m[i + 1])
    return f


def bec_clarinette(o, T, dos, k=1.0, metal='acier'):
    """bec, anche et ligature ; o = bas du bec, T = vers la pointe, dos = côté de l'anche"""
    T, D = unit(T), unit(np.asarray(dos) - np.dot(dos, unit(T)) * unit(T))
    W = np.cross(T, D)
    o = np.asarray(o, dtype=float)
    L = 0.074
    hs = [0, 0.0006, 0.004, 0.008, 0.012, 0.016, 0.022, 0.028, 0.034, 0.040, 0.046, 0.052, 0.058, 0.064, 0.069, 0.072, 0.0735, L]
    demi = lambda h: float(np.interp(h, [0, 0.0006, 0.030, 0.072, 0.0735, L], [0.0132, 0.0138, 0.0126, 0.0070, 0.0062, 0.0045]))
    haut = lambda h: float(np.interp(h, [0, 0.0006, 0.028, 0.034, 0.042, L], [0.0132, 0.0138, 0.0126, 0.0117, 0.0085, -0.0068]))
    bas = lambda h: float(np.interp(h, [0, 0.0006, 0.008, 0.013, L], [0.0132, 0.0138, 0.0132, 0.0098, 0.0082]))
    plat = lambda h: float(np.interp(h, [0.008, 0.014], [1.0, 0.30]))

    def section(h, plus=0.0, bas_plus=0.0, n=36, e=None):
        a, b, w = haut(h) + plus, bas(h) + plus + bas_plus, demi(h) + plus
        c, H = (a - b) / 2, (a + b) / 2
        s = []
        for x in np.arange(n) * TAU / n:
            cx, sx = math.cos(x), math.sin(x)
            q = plat(h) if e is None else e
            if sx < 0:
                s.append((w * math.copysign(abs(cx) ** (0.5 + 0.5 * q), cx), c - H * abs(sx) ** q))
            else:
                s.append((w * cx, c + H * sx))
        return s

    def place(s, h):
        return np.array([o + (T * h + W * x - D * y) * k for x, y in s])
    anneaux('ebonite', [place(section(h), h) for h in hs])
    # anche
    B = []
    for h, ep, w in ((0.0145, 0.0024, 0.0060), (0.0150, 0.0030, 0.0063), (0.030, 0.0030, 0.0063), (0.042, 0.0027, 0.0064), (0.055, 0.0016, 0.0065), (0.068, 0.0006, 0.0066), (0.0725, 0.0004, 0.0062), (0.0738, 0.0003, 0.0045)):
        b = bas(h)
        B.append(place([(w, -b + 0.0002), (w, -b - ep * 0.45), (w * 0.72, -b - ep * 0.85), (w * 0.3, -b - ep), (-w * 0.3, -b - ep), (-w * 0.72, -b - ep * 0.85), (-w, -b - ep * 0.45), (-w, -b + 0.0002)], h))
    anneaux('roseau', B)
    # ligature
    bande = [(0.0170, 0.0002), (0.0170, 0.0010), (0.0176, 0.0014), (0.0184, 0.0010), (0.0350, 0.0010), (0.0358, 0.0014), (0.0364, 0.0010), (0.0364, 0.0002)]
    anneaux(metal, [place(section(h, p, 0.0024, 44, 0.55), h) for h, p in bande])
    for h in (0.0215, 0.0315):
        q = o + (T * h + D * (bas(h) + 0.0052)) * k
        cylindre(metal, q - W * 0.0080 * k, q + W * 0.0075 * k, 0.0013 * k, 10)
        for x in (-0.0035, 0.0035):
            cylindre(metal, q + W * (x - 0.0014) * k, q + W * (x + 0.0014) * k, 0.0023 * k, 14)
            cylindre(metal, q + W * x * k, q + (W * x - D * 0.0028) * k, 0.0014 * k, 10)
        tour(metal, [(0.0016 * k, 0), (0.0030 * k, 0.0008 * k), (0.0036 * k, 0.0030 * k), (0.0030 * k, 0.0052 * k), (0.0010 * k, 0.0058 * k)], q + W * 0.0070 * k, W, 18)


# =====================================================================
#  CLARINETTE EN SI BÉMOL
# =====================================================================
def clarinette():
    U, B, G = 0.064, 0.290, 0.548           # hauts du corps supérieur, du corps inférieur, du pavillon
    R = profil_lisse([(0, 0.0150), (0.020, 0.0162), (0.044, 0.0162), (0.0638, 0.0150), (0.0642, 0.0143), (0.080, 0.0137), (0.288, 0.0139), (0.292, 0.0143),
                      (0.500, 0.0147), (0.546, 0.0160), (0.556, 0.0168), (0.585, 0.0185), (0.615, 0.0235), (0.640, 0.0318), (0.655, 0.0395)])
    c = Corps(V(0, 0, 0), V(0, -1, 0), V(0, 0, 1), V(1, 0, 0), R)
    hs = np.concatenate([np.linspace(0, 0.064, 14), np.linspace(0.0645, 0.29, 10), np.linspace(0.292, 0.655, 44)])
    c.tourne('grenadille', [(0, 0.0095)] + [(h, R(h)) for h in hs] + [(0.6562, 0.0398), (0.6572, 0.0388), (0.6566, 0.0368), (0.640, 0.0285), (0.615, 0.0200), (0.590, 0.0150), (0.570, 0.0125)], 72)
    for a, b in ((0.0004, 0.0070), (0.0570, 0.0636), (U + 0.0004, U + 0.0070), (B - 0.0052, B - 0.0004), (B + 0.0002, B + 0.0080), (G - 0.0055, G - 0.0004), (G + 0.0002, G + 0.0085)):
        c.bague(a, b)
        for h in (a + 0.0012, b - 0.0012):
            c.tourne('acier', [(h - 0.0005, R(h) + 0.0010), (h, R(h) + 0.0017), (h + 0.0005, R(h) + 0.0010)])
    c.tourne('acier', [(0.6515, 0.0368), (0.6519, 0.0386), (0.6555, 0.0405), (0.6570, 0.0405), (0.6574, 0.0395), (0.6566, 0.0375)], 72)
    # liège et bec
    c.tourne('liege', [(-0.0035, 0.0112), (-0.0033, 0.0117), (0.0005, 0.0117)])
    bec_clarinette(V(0, 0.0022, 0), V(0, 1, 0), V(0, 0, -1))
    c.logo(0.0325, 0, 0.026)
    c.logo(0.606, 0, 0.038)

    # ---------- corps du haut
    d = 0.0056
    A = lambda t: U + t
    # anneaux de la main gauche et leur tringle
    az = 47
    c.axe(A(0.090), A(0.158), az, d, [(A(0.093), A(0.121)), (A(0.1225), A(0.155))])
    c.anneau(A(0.106), 0, 0.0066, A(0.106), az, d)
    c.anneau(A(0.142), 0, 0.0066, A(0.142), az, d)
    c.plateau(A(0.1245), 4, 0.0046, chem='grenadille')
    c.bras(A(0.1245), az, d, A(0.1245), 4, 0.0046, larg=0.0030)
    c.anneau(A(0.176), 0, 0.0068)
    # clés de gorge : la et sol dièse
    for a1, h1, a2, h2, r in ((6, 0.034, 9, 0.093, 0.0056), (48, 0.050, 33, 0.088, 0.0052)):
        c.plateau(A(h1), a1, r, chem='grenadille')
        c.ruban([(A(h1), a1, 0.0050), (A(h1 + 0.012), a1, 0.0062), (A((h1 + h2) / 2 + 0.004), (a1 + a2) / 2, 0.0062), (A(h2 - 0.012), a2, 0.0072), (A(h2 - 0.002), a2, 0.0052)], [0.0040, 0.0034, 0.0040, 0.0060, 0.0076], 0.0018)
        c.axe_travers(A(h1 + 0.020), a1 + (a2 - a1) * 0.3, 0.0050, 0.0110)
    # quatre clés de trille, main droite
    for i, (h1, a1, h2, a2) in enumerate(((0.022, -58, 0.164, -70), (0.036, -84, 0.166, -94), (0.066, -62, 0.186, -72), (0.092, -88, 0.188, -96))):
        c.plateau(A(h1), a1, 0.0050, chem='grenadille')
        c.ruban([(A(h1), a1, 0.0050), (A(h1 + 0.010), a1, 0.0058), (A(h1 + 0.030), (2 * a1 + a2) / 3 + (0), 0.0052), (A(h2 - 0.035), a2, 0.0052), (A(h2 - 0.014), a2, 0.0068), (A(h2), a2, 0.0062)], [0.0040, 0.0034, 0.0034, 0.0036, 0.0060, 0.0072], 0.0018)
        c.axe_travers(A(h2 - 0.048 - 0.012 * (i % 2)), a2, 0.0046, 0.0096)
    # petite clé entre 2e et 3e doigts
    c.plateau(A(0.160), -40, 0.0050, chem='grenadille')
    c.ruban([(A(0.160), -40, 0.0050), (A(0.1600), -22, 0.0060), (A(0.1590), -2, 0.0052), (A(0.1590), 10, 0.0042)], [0.0036, 0.0034, 0.0050, 0.0046], 0.0016)
    # do dièse / sol dièse : plateau et longue queue vers l'auriculaire gauche
    c.plateau(A(0.200), 28, 0.0062, chem='grenadille')
    c.axe(A(0.183), A(0.216), 58, d, [(A(0.186), A(0.213))])
    c.bras(A(0.200), 58, d, A(0.200), 28, 0.0062, larg=0.0034)
    c.ruban([(A(0.210), 58, d), (A(0.216), 66, 0.0080), (A(0.228), 74, 0.0092), (A(0.242), 78, 0.0086)], [0.0036, 0.0040, 0.0062, 0.0082], 0.0018)
    # clé de douzième et trou du pouce, derrière
    c.plateau(A(0.036), 172, 0.0046, chem='grenadille')
    c.ruban([(A(0.036), 172, 0.0050), (A(0.050), 174, 0.0060), (A(0.075), 180, 0.0056), (A(0.092), 182, 0.0072), (A(0.103), 184, 0.0056)], [0.0036, 0.0034, 0.0038, 0.0064, 0.0084], 0.0018)
    c.axe_travers(A(0.070), 179, 0.0046, 0.0100)
    c.axe(A(0.108), A(0.136), 142, d, [(A(0.110), A(0.134))])
    c.anneau(A(0.121), 180, 0.0070, A(0.121), 142, d)
    # correspondance entre les deux corps
    c.ruban([(A(0.150), az, d), (A(0.180), az - 6, 0.0076), (A(0.212), az - 16, 0.0060), (A(0.236), az - 19, 0.0044)], [0.0034, 0.0032, 0.0036, 0.0046], 0.0016)

    # ---------- corps du bas
    D = lambda t: B + t
    az = -47
    c.axe(D(0.012), D(0.116), az, d, [(D(0.015), D(0.113))])
    for h in (0.040, 0.072, 0.104):
        c.anneau(D(h), 0, 0.0074, D(h), az, d)
    c.plateau(D(0.0185), 4, 0.0056, chem='grenadille')
    c.bras(D(0.0185), az, d, D(0.0185), 4, 0.0056, larg=0.0032)
    # petite clé de si naturel entre 2e et 3e doigts
    c.plateau(D(0.088), 46, 0.0056, chem='grenadille')
    c.ruban([(D(0.088), 46, 0.0050), (D(0.088), 28, 0.0060), (D(0.0885), 8, 0.0054), (D(0.0885), -10, 0.0042)], [0.0036, 0.0034, 0.0050, 0.0048], 0.0016)
    # grands plateaux
    grands = ((0.146, 10, 0.0078), (0.172, -34, 0.0074), (0.196, 34, 0.0082), (0.224, 4, 0.0090))
    for h, a, r in grands:
        c.plateau(D(h), a, r, 0.0038, chem='grenadille')
    # deux longues tringles, une de chaque côté
    c.axe(D(0.112), D(0.236), 62, d + 0.0008, [(D(0.115), D(0.160)), (D(0.162), D(0.205)), (D(0.207), D(0.233))], (D(0.1610),))
    c.axe(D(0.124), D(0.236), -68, d + 0.0008, [(D(0.127), D(0.158)), (D(0.160), D(0.186)), (D(0.188), D(0.233))], (D(0.1590),))
    for (h, a, r), z in zip(grands, (62, -68, 62, -68)):
        c.bras(D(h), z, d + 0.0008, D(h), a, r, 0.0038, 0.0044)
    # quatre spatules de l'auriculaire droit
    for h, a, l in ((0.118, -52, 0.0094), (0.133, -50, 0.0094), (0.121, -92, 0.0088), (0.136, -92, 0.0088)):
        c.ruban([(D(h + 0.012), -70, d + 0.001), (D(h + 0.006), (a - 70) / 2, 0.0084), (D(h + 0.001), a, 0.0088), (D(h - 0.006), a, 0.0080)], [0.0036, 0.0046, l, l * 0.92], 0.0020)
    # trois leviers de l'auriculaire gauche
    for i, (a, h0, h1) in enumerate(((62, 0.030, 0.120), (84, 0.022, 0.128), (106, 0.034, 0.128))):
        c.ruban([(D(h0 - 0.016), a - 4, 0.0076), (D(h0 - 0.006), a, 0.0082), (D(h0 + 0.012), a, 0.0062), (D((h0 + h1) / 2), a, 0.0054), (D(h1), 62 + 5 * i, 0.0062)], [0.0078, 0.0074, 0.0038, 0.0034, 0.0036], 0.0019)
        c.axe_travers(D(0.062 + 0.010 * i), a, 0.0048, 0.0100)
    # support de pouce
    q, n = c.p(D(0.052), 180), c.n(180)
    plaque('acier', rectangle(0.012, 0.030, 0.004), q - n * 0.0006, n, V(0, 1, 0), 0.0020)
    c.ruban([(D(0.050), 180, 0.0014), (D(0.0505), 180, 0.0090), (D(0.0530), 180, 0.0160)], [0.0120, 0.0125, 0.0120], 0.0022)


# =====================================================================
#  HAUTBOIS
# =====================================================================
def hautbois():
    B, G = 0.232, 0.478
    R = profil_lisse([(0, 0.0112), (0.004, 0.0118), (0.012, 0.0112), (0.020, 0.0092), (0.030, 0.0088), (0.228, 0.0108), (0.236, 0.0116), (0.460, 0.0136), (0.477, 0.0150),
                      (0.492, 0.0146), (0.520, 0.0150), (0.556, 0.0182), (0.580, 0.0196), (0.590, 0.0192)])
    c = Corps(V(0, 0, 0), V(0, -1, 0), V(0, 0, 1), V(1, 0, 0), R)
    hs = np.concatenate([np.linspace(0, 0.032, 16), np.linspace(0.04, 0.226, 6), np.linspace(0.229, 0.24, 5), np.linspace(0.26, 0.45, 5), np.linspace(0.46, 0.59, 30)])
    c.tourne('grenadille', [(0, 0.0040), (0.0002, 0.0100)] + [(h, R(h)) for h in hs] + [(0.5925, 0.0182), (0.5925, 0.0165), (0.580, 0.0155), (0.550, 0.0120)], 60)
    for a, b in ((B - 0.0045, B - 0.0004), (B + 0.0002, B + 0.0070), (G - 0.0050, G - 0.0004), (G + 0.0002, G + 0.0070)):
        c.bague(a, b, 0.0010)
        for h in (a + 0.0010, b - 0.0010):
            c.tourne('acier', [(h - 0.0005, R(h) + 0.0008), (h, R(h) + 0.0015), (h + 0.0005, R(h) + 0.0008)])
    c.tourne('acier', [(0.0008, 0.0050), (-0.0008, 0.0052), (-0.0008, 0.0084), (0.0010, 0.0088)])
    # anche double : liège, ligature de fil, roseau aplati
    o, T = V(0, 0, 0), V(0, 1, 0)
    tour('liege', [(0.0040, -0.003), (0.0040, 0.0170), (0.0036, 0.0176)], o, T, 24)
    tour('acier', [(0.0027, 0.017), (0.0026, 0.0215)], o, T, 20)
    tour('feutre', [(0.0026, 0.0210), (0.0033, 0.0216), (0.0033, 0.0345), (0.0030, 0.0352)], o, T, 24)
    for i in range(12):
        tore('feutre', o + T * (0.0222 + i * 0.0010), T, 0.0032, 0.0005, 22, 6)
    BO = []
    for h, w, e in ((0.0340, 0.0029, 0.0027), (0.0400, 0.0031, 0.0021), (0.0470, 0.0033, 0.0014), (0.0540, 0.0035, 0.0008), (0.0590, 0.0035, 0.0004), (0.0596, 0.0033, 0.0002)):
        BO.append(np.array([V(w * math.cos(x), h, e * math.sin(x)) for x in np.arange(28) * TAU / 28]))
    anneaux('roseau', BO)
    c.logo(0.048, 0, 0.0130)
    c.logo(0.550, 0, 0.028)

    d = 0.0062
    H = 0.0036
    # longues tringles de part et d'autre, sur les deux corps
    az = 58
    c.axe(0.078, 0.224, az, d, [(0.081, 0.103), (0.105, 0.128), (0.130, 0.151), (0.155, 0.181), (0.183, 0.221)], (0.1530,))
    c.axe(0.070, 0.224, -64, d, [(0.073, 0.118), (0.120, 0.166), (0.170, 0.221)], (0.1680,))
    c.axe(0.090, 0.215, 88, d - 0.0006, [(0.093, 0.150), (0.153, 0.212)], r=0.0010)
    c.axe(0.246, 0.360, -58, d, [(0.249, 0.283), (0.285, 0.318), (0.320, 0.357)], (0.3190,))
    c.axe(0.246, 0.360, 60, d, [(0.249, 0.300), (0.303, 0.357)], (0.3015,))
    c.axe(0.366, 0.470, -62, d + 0.0004, [(0.369, 0.402), (0.404, 0.436), (0.438, 0.467)], (0.4030,))
    c.axe(0.366, 0.470, 62, d + 0.0004, [(0.369, 0.418), (0.421, 0.467)], (0.4195,))
    # doigts de la main gauche : demi-trou, puis deux plateaux percés
    for h, r, p in ((0.112, 0.0068, True), (0.146, 0.0068, True), (0.178, 0.0070, True)):
        c.plateau(h, 0, r, H, perce=p, chem='grenadille')
        c.bras(h, az, d, h, 0 if not p else 24, r * 0.7, H, 0.0036)
    c.ruban([(0.1035, 0, 0.0062), (0.0975, -2, 0.0064), (0.0925, -8, 0.0056)], [0.0062, 0.0070, 0.0058], 0.0018)
    # petits plateaux intercalés
    for h, a, r, z in ((0.082, 8, 0.0044, az), (0.0940, -30, 0.0040, -64), (0.128, 10, 0.0046, az), (0.1295, -34, 0.0042, -64), (0.162, 8, 0.0048, az), (0.1635, -36, 0.0044, -64), (0.196, -14, 0.0054, -64), (0.2115, 16, 0.0054, az)):
        c.plateau(h, a, r, H, chem='grenadille')
        c.bras(h, z, d, h, a, r, H, 0.0028)
    # clés d'octave (côté pouce) et leur levier
    c.plateau(0.060, 128, 0.0040, H, chem='grenadille')
    c.plateau(0.066, -44, 0.0040, H, chem='grenadille')
    c.ruban([(0.060, 128, 0.0052), (0.080, 140, 0.0062), (0.110, 156, 0.0060), (0.128, 172, 0.0074), (0.138, 178, 0.0064)], [0.0032, 0.0032, 0.0034, 0.0070, 0.0090], 0.0018)
    c.axe_travers(0.092, 147, 0.0048, 0.0088)
    c.ruban([(0.066, -44, 0.0052), (0.080, -66, 0.0078), (0.104, -90, 0.0082), (0.124, -98, 0.0076)], [0.0032, 0.0034, 0.0056, 0.0072], 0.0018)
    # clés de trille, main droite
    for a, h0, h1 in ((-92, 0.140, 0.204), (-112, 0.128, 0.212)):
        c.ruban([(h0, a + 14, 0.0060), (h0 + 0.020, a, 0.0056), (h1 - 0.016, a, 0.0062), (h1, a, 0.0070)], [0.0032, 0.0032, 0.0056, 0.0068], 0.0018)
        c.axe_travers((h0 + h1) / 2, a, 0.0048, 0.0084)
        c.plateau(h0, a + 14, 0.0040, H, chem='grenadille')
    # doigts de la main droite
    for h, r in ((0.262, 0.0074), (0.296, 0.0076), (0.330, 0.0076)):
        c.plateau(h, 0, r, H, perce=True, chem='grenadille')
        c.bras(h, -58, d, h, -24, r * 0.7, H, 0.0038)
    for h, a, r, z in ((0.2790, 10, 0.0052, 60), (0.3130, 12, 0.0054, 60), (0.2795, -34, 0.0040, -58), (0.3475, 14, 0.0058, 60)):
        c.plateau(h, a, r, H, chem='grenadille')
        c.bras(h, z, d, h, a, r, H, 0.0030)
    # auriculaire gauche : bouquet de spatules
    for i, (h, a) in enumerate(((0.226, 70), (0.238, 74), (0.226, 104), (0.240, 108))):
        c.ruban([(h + 0.022, 62, d + 0.0006), (h + 0.012, (a + 62) / 2, 0.0088), (h + 0.002, a, 0.0098), (h - 0.006, a, 0.0092)], [0.0032, 0.0040, 0.0080, 0.0076], 0.0018)
    # grands plateaux du bas et de la cloche
    for h, a, r, z in ((0.374, 6, 0.0076, 62), (0.398, -20, 0.0080, -62), (0.424, 14, 0.0084, 62), (0.452, -8, 0.0090, -62)):
        c.plateau(h, a, r, H + 0.0004, chem='grenadille')
        c.bras(h, z, d + 0.0004, h, a, r, H + 0.0004, 0.0040)
    c.plateau(0.507, 6, 0.0088, H + 0.0004, chem='grenadille')
    c.axe(0.487, 0.524, 54, d, [(0.490, 0.521)])
    c.bras(0.507, 54, d, 0.507, 6, 0.0088, H + 0.0004, 0.0042)
    c.ruban([(0.492, 54, d), (0.478, 58, 0.0082), (0.462, 60, 0.0080)], [0.0032, 0.0036, 0.0044], 0.0017)
    # auriculaire droit : do, do dièse, mi bémol
    for h, a, l in ((0.352, -44, 0.0078), (0.364, -42, 0.0086), (0.357, -82, 0.0090)):
        c.ruban([(h + 0.016, -62, d + 0.001), (h + 0.008, (a - 62) / 2, 0.0088), (h + 0.001, a, 0.0092), (h - 0.005, a, 0.0084)], [0.0034, 0.0044, l, l * 0.9], 0.0019)
    # support de pouce
    q, n = c.p(0.292, 180), c.n(180)
    plaque('acier', rectangle(0.010, 0.026, 0.0035), q - n * 0.0006, n, V(0, 1, 0), 0.0020)
    c.ruban([(0.290, 180, 0.0014), (0.2905, 180, 0.0080), (0.2930, 180, 0.0140)], [0.0100, 0.0105, 0.0100], 0.0020)


# =====================================================================
#  FLÛTE TRAVERSIÈRE
# =====================================================================
def flute():
    R0 = 0.0098
    R = lambda h: R0 if h > 0.21 else R0 - 0.0011 * (0.21 - h) / 0.21
    c = Corps(V(-0.335, 0, 0), V(1, 0, 0), V(0, 0.80, 0.60), V(0, -0.60, 0.80), R, 'argent')
    c.tourne('argent', [(0.004, 0.006), (0.0042, R(0)), (0.2, R(0.2)), (0.21, R0), (0.668, R0), (0.6684, R0 - 0.0008), (0.660, R0 - 0.0009), (0.640, R0 - 0.0010)], 48)
    # couronne
    c.tourne('argent', [(0, 0.0004), (0.0002, 0.0060), (0.0012, 0.0086), (0.0030, 0.0098), (0.0050, 0.0100), (0.0110, 0.0100), (0.0118, 0.0096), (0.0118, 0.008)], 40)
    for h in (0.0042, 0.0062, 0.0104):
        c.tourne('argent', [(h - 0.0006, R(h) + 0.0006), (h, R(h) + 0.0017), (h + 0.0006, R(h) + 0.0006)], 40)
    # manchons d'emboîtement
    for a, b, s in ((0.196, 0.240, 0.0011), (0.528, 0.5385, 0.0009)):
        c.bague(a, b, s)
        for h in (a + 0.0012, b - 0.0012, *((a + 0.0052,) if b - a > 0.02 else ())):
            c.tourne('argent', [(h - 0.0008, R(h) + s - 0.0002), (h, R(h) + s + 0.0010), (h + 0.0008, R(h) + s - 0.0002)], 48)
    c.tourne('argent', [(0.6650, R0 - 0.0002), (0.6655, R0 + 0.0010), (0.6680, R0 + 0.0010), (0.6686, R0 - 0.0006)], 48)
    c.logo(0.2225, 24, 0.0165, 0.00115)

    # plaque d'embouchure : ovale bombée, relevée au-dessus du tube, percée d'un trou ovale
    he, B = 0.058, []
    n = 48
    for k, z in ((1.0, 0.0006), (1.02, 0.0016), (0.98, 0.0026), (0.85, 0.0036), (0.68, 0.0046), (0.50, 0.0052), (0.36, 0.0053), (0.315, 0.0051), (0.30, 0.0044), (0.29, 0.0004)):
        b = []
        for x in np.arange(n) * TAU / n:
            u, v = 0.0190 * math.cos(x) * k, 0.0135 * math.sin(x) * k
            b.append(c.p(he + u, math.degrees(v / 0.0135) , z))
        B.append(np.array(b))
    anneaux('argent', B)
    b = [c.p(he + 0.0190 * 0.296 * math.cos(x), math.degrees(0.296 * math.sin(x)), 0.0) for x in np.arange(24) * TAU / 24]
    anneaux('trou', [np.array(b), np.array([q + c.n(0) * 0.0022 for q in b])])

    # mécanique du corps
    d, az = 0.0060, 66
    H = 0.0036
    prin = [(0.314, 0.0078), (0.3415, 0.0082), (0.366, 0.0082), (0.3905, 0.0082), (0.4175, 0.0084), (0.4435, 0.0084), (0.4695, 0.0084), (0.4955, 0.0084)]
    c.axe(0.246, 0.522, az, d, [(0.249, 0.271), (0.2725, 0.300), (0.304, 0.3275), (0.329, 0.353), (0.3545, 0.378), (0.3795, 0.4030), (0.4065, 0.430), (0.4315, 0.4560), (0.4575, 0.482), (0.4835, 0.519)], (0.302, 0.4047), r=0.0013)
    for i, (h, r) in enumerate(prin):
        c.plateau(h, 0, r, H, creux=True)
        c.bras(h, az, d, h, 27, r, H, 0.0046, True)
        q, m = c.p(h, 0), c.n(0)
        tour('argent', [(r * 0.30, H), (r * 0.30, H + 0.0004), (r * 0.20, H + 0.0008), (0.0002, H + 0.0009)], q, m, 20)
    # do dièse, deux trilles
    for h, a, r in ((0.262, 4, 0.0058), (0.2805, -14, 0.0050), (0.2965, -14, 0.0050)):
        c.plateau(h, a, r, H)
        c.bras(h, az, d, h, a, r, H, 0.0032)
    # spatule de sol dièse (auriculaire gauche) et son plateau de l'autre côté
    c.plateau(0.4045, -62, 0.0076, H)
    c.axe(0.388, 0.421, -104, d, [(0.391, 0.418)])
    c.bras(0.4045, -104, d, 0.4045, -62, 0.0076, H, 0.0040)
    c.ruban([(0.408, 66, 0.0072), (0.4075, 86, 0.0090), (0.4000, 104, 0.0094), (0.3880, 108, 0.0086)], [0.0036, 0.0042, 0.0070, 0.0074], 0.0018)
    # clé du premier doigt et spatules de trille, main droite
    c.ruban([(0.3275, 66, 0.0074), (0.3280, 40, 0.0080), (0.3280, 14, 0.0064)], [0.0034, 0.0040, 0.0064], 0.0017)
    for h in (0.4305, 0.4565):
        c.ruban([(h, 62, 0.0076), (h, 36, 0.0078), (h, 8, 0.0058), (h, -6, 0.0050)], [0.0030, 0.0034, 0.0056, 0.0060], 0.0016)
    c.ruban([(0.4030, 66, 0.0076), (0.4038, 46, 0.0084), (0.4040, 30, 0.0070)], [0.0030, 0.0036, 0.0056], 0.0016)
    # clés du pouce, dessous
    for h in (0.334, 0.3560):
        c.plateau(h, 168, 0.0078, H, creux=True)
    c.axe(0.322, 0.370, 122, d, [(0.325, 0.345), (0.347, 0.367)])
    for h in (0.334, 0.3560):
        c.bras(h, 122, d, h, 168, 0.0078, H, 0.0042, True)

    # patte
    az = 70
    for h, a, r in ((0.552, 24, 0.0088), (0.583, 0, 0.0088), (0.6090, 0, 0.0090), (0.6355, 0, 0.0090)):
        c.plateau(h, a, r, H, creux=True)
    c.axe(0.541, 0.656, 74, d + 0.0004, [(0.5715, 0.594), (0.5955, 0.6215), (0.623, 0.653)], (0.569,), r=0.0013)
    c.axe(0.541, 0.5665, -30, d, [(0.544, 0.5635)])
    c.bras(0.552, -30, d, 0.552, 8, 0.0088, H, 0.0044, True)
    for h in (0.583, 0.6090, 0.6355):
        c.bras(h, 74, d + 0.0004, h, 27, 0.0088, H, 0.0046, True)
    c.ruban([(0.557, -30, d + 0.0006), (0.550, -52, 0.0086), (0.536, -62, 0.0088), (0.524, -60, 0.0076)], [0.0036, 0.0060, 0.0096, 0.0090], 0.0018)
    # rouleaux et spatules de do et do dièse
    for h, l in ((0.5655, 0.0070), (0.5745, 0.0070)):
        c.ruban([(h, -18, 0.0052), (h, -40, 0.0064), (h, -62, 0.0062)], [0.0050, l, l], 0.0018)
    cylindre('argent', c.p(0.5700, -30, 0.0062), c.p(0.5700, -66, 0.0062), 0.0013, 12)


# =====================================================================
#  CLARINETTE BASSE
# =====================================================================
def clarinette_basse():
    M, F_ = 0.318, 0.640                     # emboîtement du milieu, bas du bois
    R = lambda h: 0.0166 + 0.0012 * max(0.0, min(1.0, h / F_))
    X, Y = V(1, 0, 0), V(0, 1, 0)
    c = Corps(V(0, 0, 0), -Y, X, V(0, 0, -1), R)
    c.tourne('grenadille', [(0, 0.012), (0, R(0)), (0.2, R(0.2)), (0.4, R(0.4)), (F_, R(F_)), (F_, 0.012)], 64)
    for a, b in ((0.0004, 0.0110), (M - 0.0120, M - 0.0005), (M + 0.0005, M + 0.0120), (F_ - 0.0110, F_ - 0.0004)):
        c.bague(a, b, 0.0016)
        for h in (a + 0.0016, b - 0.0016):
            c.tourne('acier', [(h - 0.0008, R(h) + 0.0014), (h, R(h) + 0.0026), (h + 0.0008, R(h) + 0.0014)])

    # ---------- bocal
    q = lisse([V(0, -0.004, 0), V(0, 0.028, 0), V(-0.003, 0.066, 0), V(-0.026, 0.103, 0), V(-0.064, 0.116, 0), V(-0.101, 0.101, 0), V(-0.123, 0.072, 0)], 12)
    tube('acier', q, np.linspace(0.0128, 0.0098, len(q)), 30)
    for y, r in ((0.002, 0.0150), (0.010, 0.0145), (0.034, 0.0142)):
        tour('acier', [(0.0120, -0.003), (r - 0.0006, -0.003), (r + 0.0006, -0.0015), (r + 0.0006, 0.0015), (r - 0.0006, 0.003), (0.0115, 0.003)], V(-0.0002, y, 0), Y, 40)
    # vis de réglage du bocal
    cylindre('acier', V(-0.012, 0.022, 0), V(-0.024, 0.022, 0), 0.0022, 14)
    tour('acier', [(0.0020, 0), (0.0052, 0.0006), (0.0056, 0.0024), (0.0052, 0.0044), (0.0018, 0.0052)], V(-0.022, 0.022, 0), -X, 22)
    fin, T = q[-1], unit(q[-1] - q[-2])
    tour('acier', [(0.0095, -0.006), (0.0112, -0.005), (0.0112, 0.001), (0.0095, 0.002)], fin, T, 32)
    cylindre('liege', fin, fin + T * 0.016, 0.0108, 26)
    # l'anche regarde vers le bas, côté corps
    bec_clarinette(fin + T * 0.010, T, unit(np.cross(T, V(0, 0, -1))) if np.cross(T, V(0, 0, -1))[1] < 0 else unit(np.cross(T, V(0, 0, 1))), 1.22)
    # clé de bocal
    k = 27
    P, t = q[k], unit(q[k + 1] - q[k - 1])
    n = unit(np.cross(t, V(0, 0, 1)))
    n = n if n[1] > 0 else -n
    tour('acier', [(0.0050, 0.0085), (0.0050, 0.0140), (0.0068, 0.0146), (0.0068, 0.0165), (0.0040, 0.0180), (0.0002, 0.0182)], P, n, 26)
    tube('acier', lisse([P + n * 0.0184, P + n * 0.0215 - t * 0.014, q[k - 9] + unit(V(0.6, 0.8, 0)) * 0.0225, V(0.0205, 0.052, 0), V(0.0225, 0.012, 0), V(0.0235, -0.014, 0)], 6), 1, 10, haut=V(0.5, 0.8, 0), plat=(0.0044, 0.0020))

    # ---------- culasse et pavillon de métal
    rb = 0.052
    bow = trace_arc(V(0, -F_ + 0.004, 0), rb, 0.036)
    rs = np.interp(np.arange(len(bow)), [0, len(bow) - 1], [0.0158, 0.0240])
    tube('acier', bow, rs, 40, haut=V(0, 0, 1))
    c.tourne('acier', [(F_ - 0.001, 0.0150), (F_ - 0.001, 0.0196), (F_ + 0.0016, 0.0204), (F_ + 0.0120, 0.0196), (F_ + 0.0140, 0.0166), (F_ + 0.0145, 0.0150)], 48)
    o, axe = bow[-1], unit(bow[-1] - bow[-2])
    tour('acier', [(0.0235, -0.007), (0.0262, -0.006), (0.0262, 0.005), (0.0240, 0.006)], o, axe, 48)
    L, r0, r1, e = 0.158, float(rs[-1]), 0.076, 0.95
    x0 = L / ((r1 / r0) ** (1 / e) - 1)
    ray = lambda x: r1 * ((L - x + x0) / x0) ** -e
    xs = L * (1 - (1 - np.linspace(0, 1, 36)) ** 2.0)
    tour('acier', [(ray(x), x) for x in xs] + [(ray(x) - 0.0010, x) for x in xs[::-1]], o, axe, 80, V(0, 0, 1))
    tore('acier', o + axe * (L - 0.0004), axe, r1 + 0.0004, 0.0021, 84, 8)
    u, w = base(axe, V(0, 0, 1))
    w = w if w[0] > 0 else -w

    def surf(x, a, d=0.0):
        return o + axe * x + (u * math.cos(a) + w * math.sin(a)) * (ray(x) + d)
    logo_tour(surf, 0.092, math.radians(20), 0.056)
    # entretoise corps / pavillon
    y = -F_ + 0.052
    b = o + axe * 0.060
    a0, a1 = V(R(0.59), y, 0), b - w * ray(0.060)
    cylindre('acier', a0 - X * 0.001, a1 + X * 0.002, 0.0028, 14)
    for z, d in ((a0, X), (a1, -X)):
        tour('acier', [(0.0085, -0.004), (0.0085, 0.0014), (0.0050, 0.0028), (0.0030, 0.0060)], z, d, 26)
    # pique
    P = bow[len(bow) // 2]
    tour('acier', [(0.0080, 0.014), (0.0080, 0.030), (0.0066, 0.032), (0.0066, 0.040), (0.0045, 0.041)], P, -Y, 26)
    cylindre('acier', P - Y * 0.036, P - Y * 0.105, 0.0036, 16)
    tour('ebonite', [(0.0040, 0), (0.0072, 0.003), (0.0080, 0.012), (0.0060, 0.019), (0.0005, 0.021)], P - Y * 0.098, -Y, 24)

    # ---------- mécanisme
    d, H = 0.0088, 0.0050
    G = 'grenadille'

    def cle(h, a, r, z, larg=0.0050, **o_):
        c.plateau(h, a, r, H, chem=G, **o_)
        c.bras(h, z, d, h, a, r, H, larg)
    # tringles : côté droit (visible) et côté gauche
    c.axe(0.050, 0.300, -52, d, [(0.054, 0.108), (0.111, 0.160), (0.166, 0.214), (0.217, 0.296)], (0.1630,), r=0.0016)
    c.axe(0.080, 0.300, 56, d, [(0.084, 0.150), (0.154, 0.222), (0.226, 0.296)], (0.1520, 0.2240), r=0.0016)
    c.axe(0.336, 0.470, -52, d, [(0.340, 0.382), (0.385, 0.426), (0.429, 0.466)], (0.3835,), r=0.0016)
    c.axe(0.336, 0.470, 56, d, [(0.340, 0.402), (0.406, 0.466)], (0.404,), r=0.0016)
    c.axe(0.478, 0.622, -48, d + 0.0006, [(0.482, 0.528), (0.531, 0.576), (0.579, 0.618)], (0.5295,), r=0.0016)
    c.axe(0.478, 0.622, 54, d + 0.0006, [(0.482, 0.548), (0.552, 0.618)], (0.550,), r=0.0016)
    c.axe(0.344, 0.622, -78, d - 0.0008, [(0.348, 0.470), (0.474, 0.618)], (0.472,), r=0.0013)
    # doigts de la main gauche et de la main droite
    for h, r in ((0.128, 0.0112), (0.182, 0.0116), (0.236, 0.0120)):
        cle(h, 0, r, -52, perce=h < 0.13)
    for h in (0.362, 0.404, 0.446):
        cle(h, 0, 0.0124, -52)
    # plateaux intercalés
    for h, a, r, z in ((0.066, 6, 0.0076, -52), (0.096, 22, 0.0080, 56), (0.155, 26, 0.0074, 56), (0.209, 24, 0.0084, 56), (0.264, 20, 0.0092, 56), (0.286, -14, 0.0084, -52), (0.383, 30, 0.0082, 56), (0.425, 30, 0.0084, 56)):
        cle(h, a, r, z, 0.0042)
    # grands plateaux graves
    for h, a, r, z in ((0.492, 24, 0.0130, 54), (0.527, 24, 0.0136, 54), (0.564, 0, 0.0148, -48), (0.602, 10, 0.0150, 54)):
        cle(h, a, r, z, 0.0060)
    # clés de gorge
    c.ruban([(0.066, 6, 0.0074), (0.082, 4, 0.0092), (0.100, 0, 0.0094), (0.1135, 0, 0.0076)], [0.0046, 0.0042, 0.0060, 0.0084], 0.0022)
    # trilles, main droite
    for i, (h1, a1, h2, a2) in enumerate(((0.036, -88, 0.246, -88), (0.056, -112, 0.250, -110), (0.090, -84, 0.274, -90), (0.122, -108, 0.278, -112))):
        c.plateau(h1, a1, 0.0072, 0.0042, chem=G)
        c.ruban([(h1, a1, 0.0066), (h1 + 0.014, a1, 0.0076), (h1 + 0.040, a1, 0.0066), (h2 - 0.044, a2, 0.0066), (h2 - 0.018, a2, 0.0092), (h2, a2, 0.0082)], [0.0050, 0.0044, 0.0042, 0.0046, 0.0080, 0.0092], 0.0021)
        c.axe_travers(h2 - 0.060 - 0.012 * (i % 2), a2, 0.0058, 0.0120, 0.0013)
        c.axe_travers(h1 + 0.030, a1, 0.0058, 0.0110, 0.0013)
    # auriculaire droit : deux rangées de spatules
    for h in (0.488, 0.503, 0.518):
        c.ruban([(h, -48, d + 0.0016), (h, -38, 0.0122), (h, -27, 0.0122), (h, -14, 0.0112)], [0.0052, 0.0088, 0.0114, 0.0108], 0.0024)
        c.ruban([(h + 0.004, -78, d + 0.0010), (h + 0.004, -92, 0.0118), (h + 0.004, -108, 0.0118), (h + 0.004, -126, 0.0106)], [0.0050, 0.0088, 0.0114, 0.0108], 0.0024)
    # auriculaire gauche
    for h, a in ((0.322, 74), (0.338, 78), (0.324, 104), (0.340, 106)):
        c.ruban([(h + 0.026, 58, d + 0.001), (h + 0.014, (a + 58) / 2, 0.0116), (h + 0.002, a, 0.0126), (h - 0.008, a, 0.0116)], [0.0042, 0.0050, 0.0098, 0.0092], 0.0023)
    # pouce gauche et support de pouce droit
    c.plateau(0.150, 180, 0.0100, 0.0042, chem=G)
    c.axe(0.132, 0.168, 140, d - 0.001, [(0.135, 0.165)], r=0.0014)
    c.bras(0.150, 140, d - 0.001, 0.150, 180, 0.0100, 0.0042, 0.0050)
    q_, n = c.p(0.395, 180), c.n(180)
    plaque('acier', rectangle(0.014, 0.034, 0.004), q_ - n * 0.0008, n, Y, 0.0024)
    c.ruban([(0.393, 180, 0.0016), (0.3935, 180, 0.0110), (0.3960, 180, 0.0190)], [0.0140, 0.0145, 0.0140], 0.0026)


def trace_arc(o, r, monte, n=26):
    """culasse : descend un peu, demi-tour vers l'avant, puis remonte en s'ouvrant"""
    p = [o, o - V(0, 0.022, 0)]
    c = p[-1] + V(r, 0, 0)
    fin = math.radians(162)
    p += [c + V(-r * math.cos(a), -r * math.sin(a), 0) for a in np.linspace(0, fin, n)[1:]]
    t = V(math.sin(fin), -math.cos(fin), 0)
    return p + [p[-1] + t * monte * k / 3 for k in (1, 2, 3)]


# =====================================================================
#  PICCOLO
# =====================================================================
def piccolo():
    """tête et corps en bois noir, mécanique argentée"""
    J = 0.128                                 # jonction tête / corps
    R = profil_lisse([(0, 0.0080), (0.030, 0.0086), (0.100, 0.0086), (0.1275, 0.0092), (0.1285, 0.0092), (0.150, 0.0082), (0.300, 0.0070), (0.318, 0.0074)])
    c = Corps(V(-0.159, 0, 0), V(1, 0, 0), V(0, 0.80, 0.60), V(0, -0.60, 0.80), R, 'argent')
    hs = np.concatenate([np.linspace(0.0045, 0.127, 16), np.linspace(0.129, 0.3165, 24)])
    c.tourne('grenadille', [(0.004, 0.005)] + [(h, R(h)) for h in hs] + [(0.3170, 0.0060), (0.3000, 0.0052)], 48)
    c.tourne('argent', [(0, 0.0004), (0.0002, 0.0052), (0.0012, 0.0074), (0.0030, 0.0085), (0.0052, 0.0088), (0.0064, 0.0084)], 40)
    for a, b, sail in ((0.1130, 0.1276, 0.0010), (0.1282, 0.1390, 0.0010), (0.3095, 0.3180, 0.0009)):
        c.bague(a, b, sail)
        for h in (a + 0.0011, b - 0.0011):
            c.tourne('argent', [(h - 0.0007, R(h) + sail - 0.0002), (h, R(h) + sail + 0.0008), (h + 0.0007, R(h) + sail - 0.0002)], 44)
    c.logo(0.0855, 14, 0.0150)
    # trou d'embouchure ovale, taillé dans le bois
    he = 0.0420
    for k, z, m in ((1.30, 0.0002, 'laque_noire'), (1.0, 0.0005, 'trou')):
        b = [c.p(he + 0.0056 * k * math.cos(x), math.degrees(0.0046 * k * math.sin(x) / R(he)), 0.0) for x in np.arange(28) * TAU / 28]
        anneaux(m, [np.array(b) - c.n(0) * 0.0006, np.array(b) + c.n(0) * z])

    d, az, H = 0.0052, 68, 0.0028
    prin = [(0.1790, 0.0050), (0.1935, 0.0052), (0.2070, 0.0052), (0.2205, 0.0052), (0.2355, 0.0054), (0.2495, 0.0054), (0.2635, 0.0054), (0.2775, 0.0052)]
    c.axe(0.146, 0.290, az, d, [(0.148, 0.1605), (0.1615, 0.1725), (0.1755, 0.1865), (0.1875, 0.200), (0.201, 0.2130), (0.2165, 0.2275), (0.2285, 0.242), (0.243, 0.256), (0.257, 0.270), (0.271, 0.288)], (0.1740, 0.2147), r=0.0010)
    for h, r in prin:
        c.plateau(h, 0, r, H, creux=True)
        c.bras(h, az, d, h, 30, r, H, 0.0034, True)
    # do dièse et trilles
    for h, a, r in ((0.1520, 4, 0.0040), (0.1625, -20, 0.0036), (0.1705, -20, 0.0036)):
        c.plateau(h, a, r, H)
        c.bras(h, az, d, h, a, r, H, 0.0024)
    # sol dièse : plateau de l'autre côté, spatule vers l'auriculaire
    c.plateau(0.2285, -66, 0.0050, H)
    c.axe(0.219, 0.238, -108, d, [(0.221, 0.236)], r=0.0010)
    c.bras(0.2285, -108, d, 0.2285, -66, 0.0050, H, 0.0030)
    c.ruban([(0.2300, 68, 0.0060), (0.2290, 92, 0.0076), (0.2230, 110, 0.0078), (0.2150, 114, 0.0070)], [0.0028, 0.0034, 0.0054, 0.0056], 0.0015)
    for h in (0.2425, 0.2565):
        c.ruban([(h, 64, 0.0062), (h, 36, 0.0064), (h, 6, 0.0048), (h, -8, 0.0042)], [0.0024, 0.0028, 0.0040, 0.0042], 0.0013)
    # mi bémol, au bout, avec sa spatule
    c.plateau(0.2985, 26, 0.0050, H, creux=True)
    c.axe(0.288, 0.3075, -34, d, [(0.290, 0.3055)], r=0.0010)
    c.bras(0.2985, -34, d, 0.2985, 10, 0.0050, H, 0.0032, True)
    c.ruban([(0.2920, -34, d), (0.2870, -40, 0.0070), (0.2790, -46, 0.0074)], [0.0028, 0.0052, 0.0062], 0.0015)
    # pouce, dessous
    for h in (0.190, 0.2035):
        c.plateau(h, 168, 0.0050, H, creux=True)
    c.axe(0.182, 0.212, 118, d, [(0.184, 0.196), (0.1975, 0.210)], r=0.0010)
    for h in (0.190, 0.2035):
        c.bras(h, 118, d, h, 168, 0.0050, H, 0.0030, True)


# =====================================================================
#  BASSON
# =====================================================================
def basson():
    e = 0.0195                                # demi-écart entre les deux branches
    Yc, Yp, Yg = 0.440, 0.950, 1.340          # hauts de la culasse, de la petite branche, du bonnet
    rc = 0.0240
    X_, Y_, Z_ = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)

    # ---- grande branche et bonnet (à droite)
    Rg = profil_lisse([(0, 0.0205), (0.016, 0.0212), (0.024, 0.0196), (0.070, 0.0186), (0.150, 0.0212), (0.215, 0.0216), (0.246, 0.0200), (0.262, 0.0196), (0.300, 0.0172), (0.850, 0.0196), (0.884, 0.0214), (0.902, 0.0214)])
    G = Corps(V(e, Yg, 0), V(0, -1, 0), Z_, X_, Rg)
    G.tourne('vernis', [(0.030, 0.0140), (0.002, 0.0150), (0.0005, 0.0165)] + [(h, Rg(h)) for h in np.concatenate([np.linspace(0.0010, 0.30, 46), np.linspace(0.32, 0.902, 22)])], 64)
    G.tourne('trou', [(0.0050, 0.0148), (0.0062, 0.0020)], 40)
    G.tourne('touche', [(0.0060, 0.0152), (0.0, 0.0156), (-0.0022, 0.0172), (-0.0022, 0.0200), (0.0002, 0.0218), (0.0170, 0.0222), (0.0190, 0.0212), (0.0190, 0.0190)], 64)
    for a, b in ((0.2440, 0.2520), (0.2530, 0.2640), (0.8860, 0.8990)):
        G.bague(a, b, 0.0014)
    G.logo(0.150, 6, 0.0460)

    # ---- petite branche (à gauche), avec son aile percée de trois trous
    Rp = profil_lisse([(0, 0.0148), (0.020, 0.0150), (0.030, 0.0128), (0.180, 0.0142), (0.480, 0.0172), (0.512, 0.0180)])
    P = Corps(V(-e, Yp, 0), V(0, -1, 0), Z_, X_, Rp)
    ds = lambda x: min(1.0, max(0.0, x)) ** 2 * (3 - 2 * min(1.0, max(0.0, x)))
    aile = lambda h: 0.0125 * ds((h - 0.185) / 0.050) * ds((0.462 - h) / 0.045)
    a0 = math.radians(-16)
    B = []
    for h in np.concatenate([np.linspace(0, 0.034, 9), np.linspace(0.05, 0.18, 6), np.linspace(0.190, 0.240, 9), np.linspace(0.26, 0.41, 7), np.linspace(0.417, 0.465, 9), [0.49, 0.512]]):
        b = []
        for a in np.arange(56) * TAU / 56:
            q = (a - a0 + math.pi) % TAU - math.pi
            b.append(P.p(h, math.degrees(a), aile(h) * math.exp(-(q / 0.62) ** 2)))
        B.append(np.array(b))
    anneaux('vernis', B)
    for a, b in ((0.0010, 0.0130), (0.4990, 0.5100)):
        P.bague(a, b, 0.0012)
    for h, r in ((0.262, 0.0036), (0.322, 0.0040), (0.392, 0.0034)):
        q, n = P.p(h, math.degrees(a0), aile(h)), P.n(math.degrees(a0))
        tour('acier', [(r + 0.0016, -0.002), (r + 0.0016, 0.0008), (r + 0.0008, 0.0013), (r, 0.0010)], q, n, 26)
        tour('trou', [(r + 0.0001, -0.002), (r + 0.0001, 0.0011)], q, n, 22)

    # ---- culasse : deux perces côte à côte, coiffe de métal en bas
    def ovale(y, r, n=44):
        c = []
        for a in np.arange(n) * TAU / n:
            ca = math.cos(a)
            c.append(V((e if ca >= 0 else -e) + r * ca, y, r * math.sin(a)))
        return np.array(c)
    anneaux('vernis', [ovale(y, r) for y, r in ((0.040, 0.0236), (0.060, 0.0238), (0.30, 0.0242), (0.420, rc), (0.4385, rc), (0.4400, 0.0230))])
    anneaux('acier', [ovale(y, r) for y, r in ((0.4180, rc - 0.001), (0.4185, rc + 0.0012), (0.4310, rc + 0.0012), (0.4315, rc - 0.001))])
    anneaux('acier', [ovale(y, r) for y, r in ((0.0, 0.0120), (0.0012, 0.0180), (0.0050, 0.0226), (0.0120, 0.0248), (0.0440, 0.0250), (0.0455, 0.0258), (0.0490, 0.0258), (0.0505, 0.0236))])
    for y in (0.060, 0.300):
        anneaux('acier', [ovale(y + q, 0.0243 + w) for q, w in ((-0.0025, -0.0012), (-0.0020, 0.0006), (0.0020, 0.0006), (0.0025, -0.0012))])
    Cd = Corps(V(e, Yc, 0), V(0, -1, 0), Z_, X_, lambda h: rc)
    Cg = Corps(V(-e, Yc, 0), V(0, -1, 0), Z_, X_, lambda h: rc)
    Cm = Corps(V(0, Yc, 0), V(0, -1, 0), Z_, X_, lambda h: rc)
    # attache entre les deux branches
    cylindre('acier', V(-e, 0.905, 0.004), V(e, 0.905, 0.004), 0.0045, 16)

    # ---- mécanique
    d, H = 0.0092, 0.0046

    def pont(a, b, n, larg=0.0050):
        a, b = np.asarray(a), np.asarray(b)
        tube('acier', lisse([a, a + (b - a) * 0.4 + n * 0.0030, b + n * 0.0014, b + (b - a) * 0.12 + n * 0.0008], 6), 1, 10, haut=n, plat=(larg, 0.0022))

    # grande branche : quatre grands plateaux, deux longues tringles
    G.axe(0.290, 0.870, 58, d, [(0.294, 0.430), (0.434, 0.560), (0.564, 0.715), (0.719, 0.866)], (0.432, 0.562, 0.717), r=0.0019)
    G.axe(0.400, 0.860, 84, d - 0.001, [(0.404, 0.600), (0.604, 0.856)], (0.602,), r=0.0017)
    for h, r in ((0.345, 0.0118), (0.495, 0.0122), (0.650, 0.0126), (0.790, 0.0118)):
        G.plateau(h, 8, r, H, chem='grenadille')
        G.bras(h, 58, d, h, 8, r, H, 0.0058)
    # si bémol grave, sur le bonnet
    G.plateau(0.2050, 62, 0.0110, H, chem='grenadille')
    G.ruban([(0.2050, 62, 0.0075), (0.232, 62, 0.0092), (0.270, 60, 0.0098), (0.300, 58, d)], [0.0052, 0.0044, 0.0044, 0.0050], 0.0024)
    # spatules du pouce gauche, derrière
    G.axe(0.660, 0.850, 150, d, [(0.664, 0.750), (0.754, 0.846)], (0.752,), r=0.0017)
    for h, a in ((0.700, 178), (0.728, 184), (0.770, 176), (0.806, 184)):
        G.ruban([(h, 150, d), (h + 0.006, (150 + a) / 2, 0.0120), (h + 0.010, a, 0.0125), (h + 0.022, a, 0.0110)], [0.0042, 0.0050, 0.0120, 0.0110], 0.0024)

    # petite branche : petites clés, tringle, clés du pouce
    P.axe(0.045, 0.176, -58, d - 0.002, [(0.049, 0.108), (0.112, 0.172)], (0.110,), r=0.0016)
    for h, a, r in ((0.066, -10, 0.0060), (0.112, 6, 0.0064), (0.156, -12, 0.0066)):
        P.plateau(h, a, r, H - 0.0006, chem='grenadille')
        P.bras(h, -58, d - 0.002, h, a, r, H - 0.0006, 0.0040)
    P.axe(0.190, 0.470, -82, d, [(0.194, 0.330), (0.334, 0.466)], (0.332,), r=0.0017)
    P.plateau(0.432, -50, 0.0078, H + 0.004, chem='grenadille')
    P.bras(0.432, -82, d, 0.432, -50, 0.0078, H + 0.004, 0.0044)
    P.ruban([(0.300, -82, d), (0.296, -66, 0.0150), (0.290, -48, 0.0170), (0.282, -42, 0.0165)], [0.0040, 0.0046, 0.0090, 0.0096], 0.0022)
    P.axe(0.150, 0.430, 196, d - 0.001, [(0.154, 0.290), (0.294, 0.426)], (0.292,), r=0.0016)
    for h, a in ((0.300, 172), (0.332, 168), (0.366, 172)):
        P.ruban([(h, 196, d), (h + 0.004, 184, 0.0115), (h + 0.008, a, 0.0112), (h + 0.020, a, 0.0100)], [0.0040, 0.0050, 0.0110, 0.0100], 0.0023)

    # culasse, devant : deux trous de doigts, sol, fa grave et la bémol, spatules de l'auriculaire
    for h, r in ((0.066, 0.0052), (0.118, 0.0056)):
        q = Cg.p(h, 0)
        tour('acier', [(r + 0.0034, -0.002), (r + 0.0034, 0.0016), (r + 0.0022, 0.0026), (r, 0.0020)], q, Z_, 30)
        tour('trou', [(r + 0.0001, -0.002), (r + 0.0001, 0.0021)], q, Z_, 24)
    Cm.axe(0.045, 0.372, 0, d, [(0.049, 0.150), (0.154, 0.238), (0.242, 0.368)], (0.152, 0.240), r=0.0020)
    for C, h, r in ((Cg, 0.182, 0.0118), (Cd, 0.205, 0.0128), (Cd, 0.300, 0.0168), (Cg, 0.322, 0.0112)):
        C.plateau(h, 0, r, H, chem='grenadille')
        som = C.p(h, 0, H + 0.0018 * r / 0.008)
        bord = som + V(math.copysign(r * 0.55, -C.o[0]), 0, 0)
        pont(Cm.p(h, 0, d), bord, Z_, 0.0062)
    for h in (0.118,):
        pont(Cm.p(h, 0, d), Cg.p(h, 0, 0.0030) + X_ * 0.0085, Z_, 0.0050)
    for h, a, l in ((0.244, -36, 0.0120), (0.262, -36, 0.0120), (0.250, -66, 0.0110), (0.268, -66, 0.0110)):
        Cg.ruban([(h + 0.030, -20, d - 0.001), (h + 0.016, (a - 20) / 2, 0.0110), (h + 0.004, a, 0.0120), (h - 0.006, a, 0.0108)], [0.0040, 0.0050, l, l * 0.92], 0.0024)
    # garde de la grande clé de fa
    q = Cd.p(0.300, 0, 0.0165)
    tore('acier', q, Z_, 0.0100, 0.0013, 32, 8)
    for a in (40, 160, 280):
        v = V(math.cos(math.radians(a)), math.sin(math.radians(a)), 0)
        tube('acier', lisse([q + v * 0.0100, q + v * 0.0180 - Z_ * 0.0020, Cd.p(0.300, 0) + v * 0.0215 - Z_ * (0.0040 + 0.012 * max(0, v[0]))], 6), 0.0013, 8)
    # flanc droit et dos : mi grave, si bémol, tringles
    Cd.axe(0.060, 0.360, 74, d, [(0.064, 0.200), (0.204, 0.356)], (0.202,), r=0.0018)
    Cd.plateau(0.110, 104, 0.0100, H, chem='grenadille')
    Cd.bras(0.110, 74, d, 0.110, 104, 0.0100, H, 0.0050)
    Cm.axe(0.060, 0.330, 180, d, [(0.064, 0.180), (0.184, 0.326)], (0.182,), r=0.0019)
    for C, h, r in ((Cd, 0.130, 0.0140), (Cg, 0.150, 0.0100), (Cg, 0.225, 0.0110), (Cd, 0.265, 0.0125)):
        C.plateau(h, 180, r, H, chem='grenadille')
        som = C.p(h, 180, H + 0.0018 * r / 0.008)
        pont(Cm.p(h, 180, d), som + V(math.copysign(r * 0.55, -C.o[0]), 0, 0), -Z_, 0.0056)
    # repose-main
    tour('acier', [(0.0060, -0.002), (0.0060, 0.0050), (0.0040, 0.0060)], Cg.p(0.155, -88), Cg.n(-88), 20)
    tube('palissandre', lisse([Cg.p(0.155, -88, 0.004), Cg.p(0.150, -84, 0.020), Cg.p(0.138, -62, 0.032), Cg.p(0.128, -42, 0.036)], 7), 1, 14, haut=Y_, plat=(0.0160, 0.0085))

    # ---- bocal et anche double
    o = V(-e, Yp, 0)
    tour('liege', [(0.0064, -0.004), (0.0064, 0.0080), (0.0056, 0.0090)], o, Y_, 28)
    C_ = lisse([o + V(*p) for p in ((0, 0.004, 0), (0, 0.040, 0), (-0.006, 0.078, 0.004), (-0.028, 0.108, 0.014), (-0.064, 0.118, 0.028), (-0.104, 0.104, 0.042), (-0.138, 0.076, 0.054), (-0.172, 0.060, 0.066), (-0.210, 0.058, 0.080))], 14)
    m = len(C_)
    tube('acier', C_, np.linspace(0.0046, 0.0024, m), 20)
    i = int(m * 0.20)
    T = unit(C_[i + 1] - C_[i - 1])
    tour('acier', [(0.0044, -0.004), (0.0056, -0.003), (0.0056, 0.003), (0.0044, 0.004)], C_[i], T, 24)
    A, T = C_[-1], unit(C_[-1] - C_[-3])
    u, w = base(T, Y_)
    tour('feutre', [(0.0028, -0.010), (0.0040, -0.0085), (0.0043, 0.002), (0.0036, 0.0120)], A, T, 24)
    for k in range(9):
        tore('feutre', A + T * (-0.007 + 0.0020 * k), T, 0.0040, 0.0007, 22, 6)
    BO = []
    for h, l, ep in ((0.010, 0.0036, 0.0034), (0.020, 0.0046, 0.0031), (0.032, 0.0062, 0.0024), (0.044, 0.0074, 0.0014), (0.052, 0.0077, 0.0007), (0.0535, 0.0074, 0.0003)):
        BO.append(np.array([A + T * h + w * l * math.cos(x) + u * ep * math.sin(x) for x in np.arange(30) * TAU / 30]))
    anneaux('roseau', BO)
    for h in (0.0150, 0.0225):
        l, ep = np.interp(h, [0.010, 0.020, 0.032], [0.0036, 0.0046, 0.0062]) + 0.0003, np.interp(h, [0.010, 0.020, 0.032], [0.0034, 0.0031, 0.0024]) + 0.0003
        tube('cles', [A + T * h + w * l * math.cos(x) + u * ep * math.sin(x) for x in np.arange(30) * TAU / 30], 0.0006, 6, ferme=True)


INSTRUMENTS = {'flute': flute, 'clarinette': clarinette, 'hautbois': hautbois, 'clarinette-basse': clarinette_basse, 'piccolo': piccolo, 'basson': basson}

if __name__ == '__main__':
    nom = sys.argv[1]
    INSTRUMENTS[nom]()
    exporte(os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(MODELES, nom + '.glb'))

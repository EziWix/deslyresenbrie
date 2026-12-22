"""Saxophones soprano, alto, ténor et baryton modélisés par code avec Blender (bpy), exportés en .glb pour le site.

    python saxophones.py soprano|alto|tenor|baryton [sortie.glb]        (sans sortie : ../../models/…)

Les trois partagent le corps et la mécanique ; changent le bocal, la longueur du pavillon, la taille des
touches et, pour le baryton, la boucle du haut et la clé de la grave. Le site met tous les instruments à la même taille.

Repère : mètres, Y vers le haut, pavillon vers +X, bec vers -X, main droite du musicien vers +Z.
Un « azimut » est l'angle autour du corps : 0° = côté pavillon, 90° = main droite, 180° = côté musicien.
"""
import math
import os
import sys

import numpy as np

from atelier import *  # noqa: F401,F403

TYPE = sys.argv[1] if len(sys.argv) > 1 else 'tenor'
SOP = TYPE == 'soprano'                 # tout droit : pas de culasse, pavillon vers le bas
FICHIER = {'soprano': 'sax-soprano.glb', 'alto': 'saxophone.glb', 'tenor': 'sax-tenor.glb', 'baryton': 'sax-baryton.glb'}[TYPE]
SORTIE = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(MODELES, FICHIER)
TROU = 0.72 if SOP else 1.0            # taille des plateaux
DOIGT = {'soprano': 1.0, 'alto': 1.16, 'tenor': 1.0, 'baryton': 0.84}[TYPE]  # taille des touches : les doigts, eux, ne changent pas
TAU = math.tau

# =====================================================================
#  Le corps : tube conique droit, culasse, pavillon
# =====================================================================
Y_HAUT, Y_CUL, R_COURBE = 0.66, 0.105, 0.066
A_FIN = math.radians(356)          # la branche du pavillon s'écarte légèrement
L_CORPS = Y_HAUT - Y_CUL
L_CUL = R_COURBE * (A_FIN - math.pi)
L_PAV = {'soprano': 0.0, 'alto': 0.300, 'tenor': 0.315, 'baryton': 0.385}[TYPE]
L_TOT = L_CORPS + L_CUL + L_PAV
if SOP:
    L_CUL, L_TOT = 0.0, 0.715
C_CUL = V(R_COURBE, Y_CUL, 0)
O_BOCAL = V(0.048, Y_HAUT + 0.176, 0.040) if TYPE == 'baryton' else V(0, Y_HAUT, 0)  # où s'emboîte le bocal


def axe_corps(s):
    """point, tangente et rayon à la distance s du haut du tube"""
    if SOP:
        t = max(0.0, s - 0.590) / 0.125
        return V(0, Y_HAUT - s, 0), V(0, -1, 0), 0.0090 + 0.0265 * s + 0.0040 * t + 0.0175 * t ** 3.2
    if s <= L_CORPS:
        return V(0, Y_HAUT - s, 0), V(0, -1, 0), 0.0138 + 0.0222 * s / L_CORPS
    s -= L_CORPS
    if s <= L_CUL:
        a = math.pi + s / R_COURBE
        return C_CUL + R_COURBE * V(math.cos(a), math.sin(a), 0), V(-math.sin(a), math.cos(a), 0), 0.036 + 0.0065 * s / L_CUL
    s -= L_CUL
    T = V(-math.sin(A_FIN), math.cos(A_FIN), 0)
    t = s / L_PAV
    return C_CUL + R_COURBE * V(math.cos(A_FIN), math.sin(A_FIN), 0) + T * s, T, 0.0425 + 0.0065 * t + 0.0105 * t ** 3 + 0.0210 * t ** 8


def dehors(T, az):
    """direction radiale d'azimut az (degrés) autour de l'axe T, dans le repère du musicien"""
    x = unit(np.cross(V(0, 0, 1), T)) if T[1] < 0 else unit(np.cross(T, V(0, 0, 1)))
    a = math.radians(az)
    return x * math.cos(a) + V(0, 0, 1) * math.sin(a)


def surface(s, az, d=0.0):
    """point à la distance d de la surface du corps, et direction radiale"""
    P, T, R = axe_corps(s)
    n = dehors(T, az)
    return P + n * (R + d), n


def sy(y):
    return Y_HAUT - y


def spav(t):
    return L_CORPS + L_CUL + t * L_PAV


def corps_droit():
    """corps du soprano : un cône droit et un petit pavillon"""
    ss = np.concatenate([np.linspace(0, 0.58, 8), L_TOT - 0.125 * np.linspace(0.96, 0, 30) ** 1.4])
    prof = [(axe_corps(s)[2], s) for s in ss] + [(axe_corps(s)[2] - 0.0009, s) for s in ss[::-1][:28]]
    tour('laiton', prof, V(0, Y_HAUT, 0), V(0, -1, 0), 72, V(1, 0, 0))
    P, T, R = axe_corps(L_TOT)
    tore('laiton', P - T * 0.0008, T, R + 0.0007, 0.0018, 90, 12)
    for s, larg in ((0.004, 0.012), (0.592, 0.012)):
        Ra, Rb = axe_corps(s - larg / 2)[2], axe_corps(s + larg / 2)[2]
        tour('cles', [(Ra - 0.0005, 0), (Ra + 0.0012, 0.0006), (Rb + 0.0012, larg - 0.0006), (Rb - 0.0005, larg)], axe_corps(s - larg / 2)[0], T, 64)
        for q in (s - larg / 2 + 0.001, s + larg / 2 - 0.001):
            tore('cles', axe_corps(q)[0], T, axe_corps(q)[2] + 0.0012, 0.0010, 64, 8)
    # liège et bec, dans l'axe
    H = V(0, 1, 0)
    o = V(0, Y_HAUT, 0)
    tour('cles', [(0.0090, 0), (0.0104, 0.001), (0.0104, 0.007), (0.0078, 0.009)], o, H, 36)
    tour('liege', [(0.0072, 0.006), (0.0078, 0.008), (0.0078, 0.032), (0.0070, 0.033)], o, H, 32)
    b = o + H * 0.024
    a_l_echelle(lambda: bec(b, H), b, 0.76)


def cles_du_bas():
    """si et si bémol graves devant, do dièse à gauche, table du petit doigt gauche (soprano)"""
    az = -46
    t = tringle(sy(0.350), sy(0.026), az, 0.0088, [(sy(0.345), sy(0.200)), (sy(0.194), sy(0.031))], [sy(0.350), sy(0.197), sy(0.026)], 0.0017)
    for y, a, r, p in ((0.104, 4, 0.0225, (20, 140, 260)), (0.056, 4, 0.0245, (0, 122, 238))):
        som, n = plateau(sy(y), a, r)
        garde(sy(y), a, r, som, n, p)
        bras(t(sy(y)), som, n, r, 0.0056)
    som, n = plateau(sy(0.158), -96, 0.0200)
    t2 = tringle(sy(0.352), sy(0.140), -142, 0.0088, poteaux=[sy(0.352), sy(0.245), sy(0.140)])
    bras(t2(sy(0.158)), som, n, 0.0200, 0.0052)
    c, n = surface(sy(0.372), -88, 0.0150)
    v, u = base(n, V(0, 1, 0))
    for x, y, l, h in ((0, 0.0130, 0.026, 0.0105), (-0.0068, 0.0, 0.0122, 0.0135), (0.0068, 0.0, 0.0122, 0.0135), (0, -0.0130, 0.026, 0.0105)):
        plaque('cles', rectangle(l, h, 0.0025), c + u * x + v * y, n, v, 0.0026, creux=0.0003)
    for q, y in ((t, 0.348), (t2, 0.350)):
        tube('cles', lisse([q(sy(y)), (q(sy(y)) + c) / 2 + n * 0.004, c - v * 0.012 + n * 0.0004], 6), 1, 10, haut=n, plat=(0.0050, 0.0022))


def corps():
    ep = 0.0009
    n = 72
    ss = np.concatenate([np.linspace(0, L_CORPS, 6, endpoint=False), np.linspace(L_CORPS, L_CORPS + L_CUL, 30, endpoint=False),
                         L_CORPS + L_CUL + L_PAV * (1 - (1 - np.linspace(0, 1, 30)) ** 1.6)])
    boucles = []

    def cercle(s, d):
        P, T, R = axe_corps(s)
        a = np.arange(n) * TAU / n
        return P + (np.outer(np.cos(a), np.cross(T, V(0, 0, 1))) + np.outer(np.sin(a), V(0, 0, 1))) * (R + d)
    for s in ss:
        boucles.append(cercle(s, 0))
    for s in ss[::-1][:48]:
        boucles.append(cercle(s, -ep))
    anneaux('laiton', boucles)
    # bord roulé du pavillon
    P, T, R = axe_corps(L_TOT)
    tore('laiton', P - T * 0.0008, T, R + 0.0009, 0.0021, 96, 12)

    # viroles : haut du tube, jonctions de la culasse
    def virole(s, larg, sail, joncs=True):
        P0, T0, R0 = axe_corps(s - larg / 2)
        R1 = axe_corps(s + larg / 2)[2]
        tour('cles', [(R0 - 0.0005, 0), (R0 + sail, 0.0006), (R1 + sail, larg - 0.0006), (R1 - 0.0005, larg)], P0, axe_corps(s)[1], 72)
        if joncs:
            for q in (s - larg / 2 + 0.001, s + larg / 2 - 0.001):
                Pq, Tq, Rq = axe_corps(q)
                tore('cles', Pq, Tq, Rq + sail, 0.0011, 72, 8)
    virole(L_CORPS - 0.004, 0.015, 0.0012)
    virole(L_CORPS + L_CUL + 0.006, 0.013, 0.0012)
    # collier de serrage de la culasse
    p, d = surface(L_CORPS - 0.004, 180, 0.001)
    cylindre('cles', p + d * 0.003 + V(0, 0, -0.007), p + d * 0.003 + V(0, 0, 0.007), 0.0026)
    boule('cles', p + d * 0.003 + V(0, 0, 0.0085), 0.0034)
    # semelle de protection sous la culasse
    for az in (-9, 9):
        ligne = []
        for t in np.linspace(0.2, 0.8, 26):
            P, T, R = axe_corps(L_CORPS + L_CUL * t)
            a = math.radians(az)
            ligne.append(P + (np.cross(T, V(0, 0, 1)) * math.cos(a) + V(0, 0, 1) * math.sin(a)) * (R + 0.0004))
        tube('cles', ligne, 0.0013, 8)

    # réceptacle du bocal, avec sa vis
    tour('cles', [(0.0138, -0.016), (0.0158, -0.0145), (0.0158, -0.004), (0.0172, -0.002), (0.0172, 0.003), (0.0160, 0.005), (0.0160, 0.022), (0.0172, 0.0235),
                  (0.0172, 0.0265), (0.0150, 0.028), (0.0125, 0.028)], O_BOCAL, V(0, 1, 0), 48)
    for z in (-0.0032, 0.0032):
        plaque('cles', rectangle(0.011, 0.014, 0.003), O_BOCAL + V(-0.0205, 0.013, z - 0.0011), V(0, 0, 1), V(0, 1, 0), 0.0022)
    cylindre('cles', O_BOCAL + V(-0.0225, 0.013, -0.009), O_BOCAL + V(-0.0225, 0.013, 0.010), 0.0019)
    plaque('cles', goutte(0.010, 0.016), O_BOCAL + V(-0.0225, 0.013, 0.010), V(0, 0, 1), V(-0.3, 1, 0), 0.0018)


def boucle_baryton():
    """le tube repart vers le haut, fait un tour au-dessus du corps et remonte vers le bocal"""
    y = Y_HAUT
    X, haut, bas = 0.092, y + 0.090, y + 0.060
    R, r = X / 2, 0.022
    pts = [V(0, y - 0.010, 0), V(0, y + 0.02, 0), V(0, y + 0.055, 0)]
    pts += [V(R - R * math.cos(a), haut + R * math.sin(a), 0) for a in np.linspace(0, math.pi, 15)]
    pts += [V(X, bas + 0.012, 0)]
    pts += [V(X - r + r * math.cos(a), bas - r * math.sin(a), 0.040 * (1 - math.cos(a)) / 2) for a in np.linspace(0.12, math.pi, 12)]
    pts += [V(X - 2 * r, y + q, 0.040) for q in (0.085, 0.12, 0.165)]
    c = lisse(pts, 4)
    m = len(c)
    tube('laiton', c, np.linspace(0.0140, 0.0126, m), 36)
    tour('cles', [(0.0138, -0.014), (0.0158, -0.0125), (0.0158, 0.010), (0.0172, 0.0115), (0.0172, 0.0145), (0.0140, 0.016)], V(0, y, 0), V(0, 1, 0), 44)

    def bague(q):
        i = min(range(1, m - 1), key=lambda k: np.linalg.norm(c[k] - q))
        T = unit(c[i + 1] - c[i - 1])
        tour('cles', [(0.0130, -0.0055), (0.0152, -0.0048), (0.0152, 0.0048), (0.0130, 0.0055)], c[i], T, 40)
        for d in (-0.0050, 0.0050):
            tore('cles', c[i] + T * d, T, 0.0152, 0.0010, 40, 8)
        return c[i]
    for q in (V(0, haut - 0.004, 0), V(X, haut - 0.004, 0), V(X, bas + 0.008, 0), V(X - 2 * r, bas + 0.012, 0.040)):
        bague(q)
    # entretoises entre les branches
    for p, q in ((V(0, y + 0.068, 0), V(X, y + 0.080, 0)), (V(X, y + 0.092, 0), V(X - 2 * r, y + 0.092, 0.040))):
        d = unit(q - p)
        cylindre('cles', p + d * 0.013, q - d * 0.013, 0.0021)
        for o, e in ((p, d), (q, -d)):
            tour('cles', [(0.0068, 0.0112), (0.0068, 0.0142), (0.0030, 0.0170)], o, e, 20)
    # clé d'eau au creux de la boucle
    o = V(X - r, bas - r, 0.020)
    tour('cles', [(0.0040, 0.010), (0.0040, 0.0165)], o, V(0, -1, 0), 16)
    tour('liege', [(0.0042, 0.0165), (0.0042, 0.0182)], o, V(0, -1, 0), 16)
    tour('cles', [(0.0050, 0.0182), (0.0050, 0.0198), (0.0020, 0.0206)], o, V(0, -1, 0), 18)
    tube('cles', lisse([o + V(0, -0.0198, 0), o + V(0.013, -0.0185, 0), o + V(0.027, -0.006, 0), o + V(0.034, 0.012, 0)], 5), 1, 10, haut=V(0, 0, 1), plat=(0.0020, 0.0044))
    boulier(o + V(0.0165, -0.0155, 0), unit(V(0.6, -1, 0)), 0.0060)


# =====================================================================
#  Bocal, clé d'octave, bec
# =====================================================================
def bocal():
    formes = {
        'tenor': [(0, 0), (0, 0.026), (-0.008, 0.055), (-0.030, 0.078), (-0.062, 0.088), (-0.096, 0.086), (-0.130, 0.078), (-0.166, 0.071)],
        'alto': [(0, 0), (0, 0.022), (-0.006, 0.046), (-0.024, 0.066), (-0.052, 0.072), (-0.082, 0.066), (-0.110, 0.055), (-0.138, 0.043)],
        'baryton': [(0, 0), (0, 0.016), (-0.007, 0.033), (-0.024, 0.046), (-0.050, 0.051), (-0.080, 0.049), (-0.112, 0.043), (-0.146, 0.037)],
    }
    o = O_BOCAL + V(0, 0.026, 0)
    pts = lisse([o + V(x, y, 0) for x, y in formes[TYPE]], 12)
    m = len(pts)
    ray = np.linspace(0.0126, 0.0068, m)
    tube('laiton', pts, ray, 40, haut=V(0, 0, 1))
    tour('cles', [(0.0126, 0), (0.0146, 0.0008), (0.0146, 0.006), (0.0126, 0.0075)], o + V(0, 0.001, 0), V(0, 1, 0), 40)
    # nervure sous le bocal
    nerv = []
    for i in range(int(m * 0.16), int(m * 0.62)):
        T = unit(pts[i + 1] - pts[i - 1])
        nerv.append(pts[i] + np.cross(T, V(0, 0, 1)) * -(ray[i] + 0.0002))
    tube('cles', nerv, 0.002, 10, haut=V(0, 0, 1), plat=(0.0022, 0.0048))

    def dessus(t, d, z=0.0):
        i = int(t * (m - 2)) + 1
        T = unit(pts[min(i + 1, m - 1)] - pts[i - 1])
        return pts[i] + np.cross(T, V(0, 0, 1)) * (ray[i] + d) + V(0, 0, z), np.cross(T, V(0, 0, 1))
    # évent et clé d'octave
    p, n = dessus(0.60, -0.001)
    tour('cles', [(0.0042, 0), (0.0034, 0.002), (0.0030, 0.005), (0.0022, 0.0052)], p, n, 20)
    p, n = dessus(0.60, 0.0046)
    tour('cuir', [(0.0040, 0), (0.0040, 0.0016)], p, n, 20)
    tour('cles', [(0.0044, 0.001), (0.0048, 0.0014), (0.0048, 0.0032), (0.0038, 0.0044), (0.0005, 0.0048)], p, n, 24)
    tige = [dessus(t, 0.0088)[0] for t in np.linspace(0.60, 0.40, 8)]
    tube('cles', tige, 1, 10, haut=dessus(0.5, 0)[1], plat=(0.0042, 0.0022))
    # l'arceau : deux branches qui descendent de chaque côté du bocal jusqu'à l'anneau
    ya = 0.012
    for z in (-1, 1):
        br = [tige[-1], dessus(0.34, 0.0070, z * 0.008)[0], dessus(0.27, 0.0030, z * 0.0155)[0], dessus(0.17, -0.004, z * 0.0185)[0], o + V(0.004, ya + 0.006, z * 0.0190), o + V(0.002, ya, z * 0.0190)]
        tube('cles', lisse(br, 7), 0.0016, 10)
        tour('cles', [(0.0030, 0), (0.0030, 0.0035), (0.001, 0.0042)], dessus(0.27, -0.0035, z * 0.0125)[0], V(0, 0, z), 14)
    tore('cles', o + V(0, ya, 0), V(0, 1, 0), 0.0190, 0.0017, 56, 10)
    # liège
    fin = pts[-1]
    T = unit(pts[-1] - pts[-3])
    tour('liege', [(0.0068, -0.040), (0.0080, -0.0385), (0.0083, 0.0), (0.0068, 0.0)], fin, T, 32)
    bec(fin - T * 0.020, T)


def bec(o, T):
    """bec ébonite : douille ronde, bec biseauté sur le dessus, table plate dessous avec l'anche et la ligature"""
    H, W = base(T, V(0, 1, 0))
    L = 0.094
    n = 44

    def section(x):
        """(demi-largeur, dessus, dessous) à la distance x"""
        t = x / L
        if t < 0.52:
            r = 0.0112 + 0.0020 * min(1, t / 0.42)
            return r, r, r
        q = (t - 0.52) / 0.48
        r = 0.0132
        larg = (r - 0.0048 * q ** 1.6) * (math.sqrt(max(0.12, 1 - ((q - 0.88) / 0.125) ** 2)) if q > 0.88 else 1)  # pointe arrondie
        return larg, r - (r + 0.0079) * (q ** 0.95), r - 0.0022 * min(1, q * 4) - 0.0006 * q ** 3
    boucles = []
    for x in np.concatenate([[0], np.linspace(0.0008, L * 0.52, 14), np.linspace(L * 0.54, L, 26)]):
        w, h, b = section(x)
        if x == 0:
            w, h, b = w * 0.93, h * 0.93, b * 0.93
        c = []
        for j in range(n):
            a = TAU * j / n
            cs, sn = math.cos(a), math.sin(a)
            # les flancs descendent peu à peu vers la table (plate, dessous)
            bas = -b * 0.86
            mi = bas * min(1, max(0, (x / L - 0.52) / 0.48 * 1.5))
            v = mi + cs * (h - mi) if cs > 0 else mi + cs * (b + mi)
            if x > L * 0.5:
                v = max(v, bas)
            c.append(o + T * x + H * v + W * sn * w)
        boucles.append(np.array(c))
    anneaux('ebonite', boucles)
    tour('cles', [(0.0112, 0.001), (0.0122, 0.0015), (0.0124, 0.0085), (0.0115, 0.009)], o, T, 44)
    # anche : talon épais, pointe fine
    b0 = -section(L * 0.7)[2] * 0.86
    bcl = []
    for t in np.linspace(0, 1, 24):
        x = L * (0.30 + 0.695 * t)
        e = 0.0030 if t < 0.48 else 0.0030 - 0.0027 * (t - 0.48) / 0.52
        w = 0.0062 + 0.0013 * t
        if t > 0.93:
            w *= math.sqrt(max(0.05, 1 - ((t - 0.93) / 0.085) ** 2))
        c = [(math.cos(a), math.sin(a)) for a in np.arange(20) * TAU / 20]
        haut = b0 - (0.0016 if x < L * 0.52 else 0)
        bcl.append(np.array([o + T * x + W * w * math.copysign(abs(q) ** 0.6, q) + H * (haut - e / 2 + e / 2 * math.copysign(abs(p) ** 0.6, p)) for p, q in c]))
    anneaux('roseau', bcl)
    # ligature : bande, deux filets et deux vis dessous
    x0, lg = L * 0.36, 0.021
    bande = []
    for k, (x, d) in enumerate([(0, 0.0001), (0, 0.0013), (lg, 0.0013), (lg, 0.0001)]):
        c = []
        for j in range(56):
            a = TAU * j / 56
            r = 0.0131 + d
            v = math.cos(a) * r
            if v < 0:
                v *= 1.20
            c.append(o + T * (x0 + x) + H * v + W * math.sin(a) * r)
        bande.append(np.array(c))
    anneaux('cles', bande)
    for x in (0.0015, lg / 2, lg - 0.0015):
        c = []
        for j in range(48):
            a = TAU * j / 48
            v = math.cos(a) * 0.0145
            c.append(o + T * (x0 + x) + H * (v * 1.2 if v < 0 else v) + W * math.sin(a) * 0.0145)
        tube('cles', c, 0.0006, 8, haut=T, ferme=True)
    for x in (lg * 0.25, lg * 0.75):
        p = o + T * (x0 + x) - H * 0.0186
        cylindre('cles', p - W * 0.006, p + W * 0.010, 0.0015)
        for q in (-0.0045, 0.0045):
            boule('cles', p + W * q + H * 0.0008, 0.0026, 12)
        tour('cles', [(0.0020, 0), (0.0036, 0.0008), (0.0036, 0.0042), (0.0020, 0.005)], p + W * 0.010, W, 10)


# =====================================================================
#  Mécanique
# =====================================================================
def cheminee(s, az, r, h=0.0030):
    """cheminée soudée sur le corps, bord roulé ; renvoie le centre du bord et la direction"""
    P, T, R = axe_corps(s)
    n = dehors(T, az)
    q = min(r, R * 0.97)
    fond = math.sqrt(max(0, R * R - q * q)) - 0.002
    tour('laiton', [(r - 0.0010, fond), (r, fond), (r, R + h), (r - 0.0010, R + h)], P, n, 40)
    tore('laiton', P + n * (R + h), n, r - 0.0004, 0.0007, 40, 8)
    return P + n * (R + h), n


def plateau(s, az, r, jeu=0.0026, h=0.0030, bombe=True):
    """cheminée + tampon de cuir + plateau ; renvoie le dessus du plateau et la direction"""
    r *= TROU
    p, n = cheminee(s, az, r, h)
    o = p + n * jeu
    tour('cuir', [(r * 0.5, 0.0006), (r * 0.80, 0.0), (r + 0.0006, 0.0003), (r + 0.0010, 0.0018)], o, n, 40)
    R = r + 0.0018
    tour('cles', [(R - 0.0008, 0.0012), (R, 0.0015), (R, 0.0040), (R - 0.0006, 0.0048), (R * 0.90, 0.0052), (R * 0.82, 0.0049 if bombe else 0.0052),
                  (R * 0.60, 0.0056), (R * 0.30, 0.0062), (0.0003, 0.0064)], o, n, 44)
    return o + n * 0.0062, n


def bras(axe_pt, sommet, n, dans_plateau, larg=0.0050):
    """bras soudé : du tube de charnière jusqu'au centre du plateau, en passant au-dessus du bord"""
    dans_plateau *= TROU
    vers = sommet - axe_pt
    bord = sommet - unit(vers - np.dot(vers, n) * n) * dans_plateau + n * 0.0014
    fin = sommet + n * 0.0008
    pts = lisse([axe_pt, axe_pt + (bord - axe_pt) * 0.45 + n * 0.0026, bord, fin], 8)
    tube('cles', pts, 1, 10, haut=n, plat=(larg, 0.0028))


def boulier(p, n, d):
    """petite colonne à boule : pied, fût, boule qui porte la tringle (p = centre de la tringle, d = hauteur au-dessus du corps)"""
    pied = p - n * d
    tour('cles', [(0.0040, -0.0012), (0.0040, 0.0007), (0.0022, 0.0014), (0.0015, 0.0026), (0.0015, d)], pied, n, 16)
    boule('cles', p, 0.0031)


def tringle(s0, s1, az, d, manchons=(), poteaux=None, r=0.0017):
    """tringle parallèle au corps entre s0 et s1 ; manchons = [(sa, sb)] ; renvoie la fonction s -> point"""
    a, na = surface(s0, az, d)
    b, nb = surface(s1, az, d)

    def pt(s):
        return a + (b - a) * (s - s0) / (s1 - s0)
    cylindre('acier', a, b, r * 0.72, 10)
    for q0, q1 in (manchons or [(s0 + 0.004, s1 - 0.004)]):
        cylindre('cles', pt(q0), pt(q1), r * 1.45, 14, 0.0005)
    for s in (poteaux or (s0, s1)):
        n = surface(s, az)[1]
        P, T, R = axe_corps(s)
        boulier(pt(s), n, np.dot(pt(s) - P, n) - R)
    return pt


def nacre(o, n, r):
    r *= DOIGT
    tour('cles', [(r * 0.55, 0), (r * 0.62, 0.0008), (r + 0.0011, 0.0016), (r + 0.0013, 0.0030), (r + 0.0002, 0.0034), (r - 0.0001, 0.0020)], o, n, 32)
    tour('nacre', [(r, 0.0020), (r, 0.0034), (r * 0.93, 0.0038), (r * 0.6, 0.0031), (0.0002, 0.0027)], o, n, 32)


def garde(s, az, r, sommet, n, pieds=(90, 210, 330), axe=None):
    """garde-clé en fil : anneau au-dessus du plateau, butée de feutre au centre, trois pieds sur le corps"""
    r *= TROU
    P, T, R = axe_corps(s)
    w = np.cross(n, T)
    centre = sommet + n * 0.0105
    ra = r * 0.42
    tore('cles', centre, n, ra, 0.0013, 36, 8)
    tour('cles', [(0.0050, -0.001), (0.0056, 0), (0.0056, 0.0028), (0.0045, 0.0034)], centre - n * 0.0012, n, 24)
    tour('feutre', [(0.0042, -0.0062), (0.0044, -0.0058), (0.0044, 0.0)], centre, n, 20)
    for a in pieds:
        d = T * math.cos(math.radians(a)) + w * math.sin(math.radians(a))
        tube('cles', [centre + d * 0.005, centre + d * ra], 0.0012, 8)
        ext = P + n * np.dot(sommet - P, n) + d * (r + 0.0075)
        # pied posé sur la surface du corps sous ce point
        s2 = s + np.dot(d, T) * (r + 0.0105)
        P2, T2, R2 = axe_corps(min(max(s2, 0), L_TOT))
        lat = np.dot(d, w) * (r + 0.0105)
        haut2 = math.sqrt(max(R2 * R2 - lat * lat, (R2 * 0.35) ** 2))
        lat = math.copysign(min(abs(lat), R2 * 0.937), lat)
        n2 = unit(n - np.dot(n, T2) * T2)
        sol = P2 + n2 * haut2 + np.cross(n2, T2) * lat
        tube('cles', lisse([centre + d * ra, centre + d * (r * 0.8) + n * 0.0002, ext + n * 0.004, sol], 7), 0.0013, 10)
        tour('cles', [(0.0044, -0.001), (0.0044, 0.0008), (0.0026, 0.0014), (0.0012, 0.0016)], sol, unit(sol - P2), 16)


def pile():
    """les deux piles de plateaux nacrés, face au musicien qui regarde l'instrument"""
    az, azt = 48, 101
    dt = 0.0098
    haute = [(0.600, 0.0078), (0.570, 0.0098), (0.535, 0.0112), (0.494, 0.0128)]
    basse = [(0.416, 0.0160), (0.370, 0.0172), (0.321, 0.0183), (0.268, 0.0196)]
    for groupe, (y0, y1) in ((haute, (0.617, 0.474)), (basse, (0.440, 0.243))):
        lim = [y0] + [(a[0] + b[0]) / 2 for a, b in zip(groupe, groupe[1:])] + [y1]
        manch = [(sy(a) + 0.0032, sy(b) - 0.0032) for a, b in zip(lim, lim[1:])]
        t = tringle(sy(y0), sy(y1), azt, dt, manch, [sy(v) for v in lim])
        for y, r in groupe:
            som, n = plateau(sy(y), az, r)
            bras(t(sy(y)), som, n, r)
            if groupe is basse and y < 0.40:
                nacre(som + n * 0.0010, n, 0.0078)
    # main gauche : si, la, sol sur supports décalés vers le pavillon, plus fa aigu et bis
    for y, r in ((0.5865, 0.0068), (0.5525, 0.0070), (0.5145, 0.0070)):
        p, n = surface(sy(y), 26, 0.0135)
        q, nq = surface(sy(y), 48, 0.0125)
        tube('cles', [q, p], 1, 10, haut=n, plat=(0.0048, 0.0024))
        nacre(p, n, r)
    p, n = surface(sy(0.6225), 30, 0.0105)
    plaque('cles', goutte(0.0098, 0.015), p, n, V(0, 1, 0), 0.0022, creux=0.0004)
    tube('cles', [p + n * 0.001, surface(sy(0.603), 44, 0.0130)[0]], 1, 10, haut=n, plat=(0.0040, 0.0022))
    p, n = surface(sy(0.5695), 20, 0.0125)
    nacre(p, n, 0.0042)
    # liaison entre les deux piles
    a, n = surface(sy(0.474), 92, 0.0125)
    b, _ = surface(sy(0.440), 92, 0.0125)
    tube('cles', [a, b], 1, 10, haut=n, plat=(0.0046, 0.0020))
    # sol dièse, entre les deux
    som, n = plateau(sy(0.456), 12, 0.0110)
    t = tringle(sy(0.474), sy(0.438), -38, 0.0088)
    bras(t(sy(0.456)), som, n, 0.0110)


def cles_laterales():
    """trois longues clés de la main droite : mi aigu, do, si bémol"""
    for y_trou, az_trou, r, az_t, y_touche, d in ((0.622, 134, 0.0072, 158, 0.470, 0.0085), (0.585, 136, 0.0085, 149, 0.438, 0.0085), (0.545, 134, 0.0095, 140, 0.406, 0.0085)):
        som, n = plateau(sy(y_trou), az_trou - 8, r)
        t = tringle(sy(y_trou + 0.012), sy(y_touche - 0.016), az_t, d, poteaux=[sy(y_trou + 0.012), sy((y_trou + y_touche) / 2), sy(y_touche - 0.016)])
        bras(t(sy(y_trou)), som, n, r, 0.0042)
        p, n = surface(sy(y_touche), 126, 0.0165)
        plaque('cles', rectangle(0.0105 * DOIGT, 0.0265, 0.0042), p, n, V(0, 1, 0), 0.0024, creux=0.0005)
        tube('cles', lisse([t(sy(y_touche)), surface(sy(y_touche), 136, 0.0150)[0], p + n * 0.0008], 6), 1, 10, haut=n, plat=(0.0060, 0.0022))


def paume():
    """clés de paume (ré, mi bémol, fa), main gauche"""
    for y_trou, az_trou, r, y_t, az_t in ((0.560, -62, 0.0085, 0.588, -118), (0.598, -40, 0.0078, 0.620, -92), (0.630, -66, 0.0070, 0.600, -72)):
        som, n = plateau(sy(y_trou), az_trou, r)
        azr = (az_trou + az_t) / 2 - 12
        t = tringle(sy(y_trou + 0.010), sy(y_trou - 0.010), azr, 0.0085)
        bras(t(sy(y_trou)), som, n, r, 0.0042)
        p, n = surface(sy(y_t), az_t, 0.0150)
        plaque('cles', goutte(0.0125 * DOIGT, 0.027 * DOIGT), p, n, V(0, 1, 0), 0.0036, 0.0012)
        tube('cles', lisse([t(sy(y_trou)), (t(sy(y_trou)) + p) / 2 + n * 0.004, p + n * 0.001], 6), 1, 10, haut=n, plat=(0.0055, 0.0026))


def bas_droite():
    """mi bémol et do graves, avec leurs gardes et la double touche à rouleaux du petit doigt"""
    s_eb, r_eb = sy(0.192), 0.0185
    som, n = plateau(s_eb, 96, r_eb)
    garde(s_eb, 96, r_eb, som, n, (20, 140, 262))
    t = tringle(sy(0.246), sy(0.172), 154, 0.0095)
    bras(t(s_eb), som, n, r_eb, 0.0065)
    # do grave, sur la culasse
    s_c, r_c = sy(0.140) if SOP else L_CORPS + L_CUL * 0.20, 0.0225
    som, n = plateau(s_c, 92, r_c)
    garde(s_c, 92, r_c, som, n, (60, 180, 300))
    a, na = surface(sy(0.240), 166, 0.0165)
    b, nb = surface(sy(0.108), 162, 0.0120)
    if SOP:
        a, b = surface(sy(0.240), 166, 0.0130)[0], surface(sy(0.128), 162, 0.0105)[0]
    cylindre('cles', a, b, 0.0024)
    for y in (0.232, 0.134 if SOP else 0.120):
        q = a + (b - a) * (0.240 - y) / (0.112 if SOP else 0.132)
        P, T, R = axe_corps(sy(y))
        nq = unit(q - P)
        boulier(q, nq, np.linalg.norm(q - P) - R)
    bras(b + (a - b) * 0.04, som, n, r_c, 0.0070)
    # touches
    for y, dy, src in ((0.2475, 0.0145, t(sy(0.240))), (0.2300, 0.0145, a)):
        p, n = surface(sy(y), 118, 0.0195)
        plaque('cles', rectangle(0.025, dy, 0.0032), p, n, V(0, 1, 0), 0.0030, creux=0.0004)
        tube('cles', lisse([src, surface(sy(y), 142, 0.0190)[0], p + n * 0.0010], 6), 1, 10, haut=n, plat=(0.0065, 0.0026))
    p, n = surface(sy(0.2388), 118, 0.0212)
    w = np.cross(n, V(0, 1, 0))
    cylindre('ebonite', p - w * 0.0095, p + w * 0.0095, 0.0016)


def cles_pavillon():
    """si et si bémol graves (côté main droite), do dièse (côté main gauche), et la table du petit doigt gauche"""
    def sp(t):
        return L_CORPS + L_CUL + t * 0.315
    azr = 158
    axes = []
    bari = TYPE == 'baryton'
    for t0, r, az in ((0.175, 0.0245, 92), (0.455, 0.0262, 92)) + (((0.750, 0.0275, 92),) if bari else ()):
        s = sp(t0)
        som, n = plateau(s, az, r)
        garde(s, az, r, som, n, (0, 122, 238))
        axes.append((s, som, n, r))
    t = tringle(sp(0.06), sp(0.88 if bari else 0.60), azr, 0.0105, [(sp(0.075), sp(0.31)), (sp(0.325), sp(0.585))] + ([(sp(0.615), sp(0.865))] if bari else []),
                [sp(0.06), sp(0.317), sp(0.60)] + ([sp(0.88)] if bari else []), 0.0020)
    for s, som, n, r in axes:
        bras(t(s), som, n, r, 0.0070)
    s = sp(0.10)
    som, n = plateau(s, -92, 0.0235)
    garde(s, -92, 0.0235, som, n, (60, 180, 300))
    t2 = tringle(sp(-0.02), sp(0.42), -156, 0.0100)
    bras(t2(s), som, n, 0.0235, 0.0070)
    # table du petit doigt gauche : sol#, do#, si, si b
    c, n = surface(sy(0.384), -84, 0.0190)
    v, u = base(n, V(0, 1, 0))
    for (x, y, l, h) in ((0, 0.0165, 0.036, 0.013), (-0.0095, 0.0, 0.0165, 0.0175), (0.0095, 0.0, 0.0165, 0.0175), (0, -0.0165, 0.036, 0.013)):
        plaque('cles', rectangle(l, h, 0.003), c + u * x + v * y, n, v, 0.0030, creux=0.0004)
    for x, y in ((0, 0.0094), (0, -0.0094)):
        cylindre('ebonite', c + u * (x - 0.014) + v * y + n * 0.0018, c + u * (x + 0.014) + v * y + n * 0.0018, 0.0015)
    t3 = tringle(sy(0.412), sy(0.352), -128, 0.0095)
    for y in (0.400, 0.384, 0.367):
        tube('cles', lisse([t3(sy(y)), surface(sy(y), -108, 0.0165)[0], surface(sy(y), -92, 0.0195)[0]], 6), 1, 10, haut=n, plat=(0.0060, 0.0024))
    # renvois vers le pavillon
    for y, cible in ((0.358, t2(sp(0.40))), (0.352, t2(sp(0.30)))):
        a = surface(sy(y), -60, 0.0105)[0]
        tube('cles', lisse([t3(sy(y + 0.004)), a, (a + cible) / 2 + V(0, 0, -0.004), cible], 7), 0.0020, 10)


def attaches():
    """entretoise corps-pavillon, crochet de pouce, appui, anneau de cordon, porte-lyre"""
    if not SOP:
        y = 0.300
        # entretoise : anneau entre les deux tubes
        a = surface(sy(y), 0, 0)[0]
        s = L_CORPS + L_CUL + (y - axe_corps(L_CORPS + L_CUL)[0][1]) / axe_corps(L_TOT)[1][1]
        b = surface(s, 180, 0)[0]
        if b[0] < a[0]:
            b = surface(s, 0, 0)[0]
        m = (a + b) / 2
        R = 0.0140
        tore('cles', m, V(0, 0, 1), R, 0.0026, 44, 12)
        for p, q in ((a, m - V(R, 0, 0)), (b, m + V(R, 0, 0))):
            d = unit(q - p)
            tour('cles', [(0.0085, -0.0030), (0.0085, 0.0006), (0.0050, 0.0022), (0.0030, 0.0050), (0.0028, np.linalg.norm(q - p))], p, d, 24)
    # anneau de cordon
    p, n = surface(sy(0.432), 180, 0)
    plaque('cles', rectangle(0.012, 0.026, 0.005), p - n * 0.0014, n, V(0, 1, 0), 0.0030)
    tore('cles', p + n * 0.0085, V(0, 1, 0), 0.0078, 0.0017, 32, 10)
    # crochet du pouce droit
    p, n = surface(sy(0.335), 184, 0)
    plaque('cles', rectangle(0.014, 0.024, 0.005), p - n * 0.0014, n, V(0, 1, 0), 0.0032)
    tube('cles', lisse([p + n * 0.001, p + n * 0.012 + V(0, 0.001, 0), p + n * 0.021 + V(0, -0.004, 0), p + n * 0.025 + V(0, -0.014, 0)], 7), 1, 10, haut=V(0, 1, 0), plat=(0.0125, 0.0030))
    # appui du pouce gauche et levier d'octave
    p, n = surface(sy(0.548), 184, 0.004)
    tour('cles', [(0.0050, -0.006), (0.0050, 0.0), (0.0088, 0.0012), (0.0088, 0.0022)], p, n, 28)
    tour('ebonite', [(0.0080, 0.0018), (0.0080, 0.0038), (0.0066, 0.0050), (0.0002, 0.0054)], p, n, 28)
    p, n = surface(sy(0.565), 184, 0.0085)
    plaque('cles', rectangle(0.021, 0.013, 0.0055), p, n, V(0, 1, 0), 0.0026)
    t = tringle(sy(0.640), sy(0.560), -152, 0.0085)
    tube('cles', lisse([p + n * 0.0012, surface(sy(0.565), -165, 0.0110)[0], t(sy(0.566))], 6), 1, 10, haut=n, plat=(0.0055, 0.0024))
    if SOP:   # clé d'octave directement sur le corps
        som, n = plateau(sy(0.632), 176, 0.0058)
        bras(t(sy(0.632)), som, n, 0.0058, 0.0036)
        return
    q = t(sy(0.636))
    suite = [V(-0.030, Y_HAUT + 0.060, 0.000), V(-0.016, Y_HAUT + 0.150, 0.022)] if TYPE == 'baryton' else []
    tube('cles', lisse([q, q + V(-0.003, 0.018, -0.002)] + suite + [O_BOCAL + V(-0.0125, 0.030, -0.0165), O_BOCAL + V(-0.0125, 0.041, -0.0165)], 7), 0.0015, 10)


def gravure():
    """le logo de l'asso sur le pavillon"""
    s0 = spav(0.79 if TYPE == 'baryton' else 0.70)
    a0 = 30 if TYPE == 'baryton' else 40
    if SOP:
        logo_tour(lambda s, a, d: surface(s, math.degrees(a), d)[0], sy(-0.002), math.radians(82), 0.043)
        return
    R = axe_corps(s0)[2]

    def g(x, y):
        s = s0 + y
        return surface(s, a0 - math.degrees(x / R), 0.0004)[0]
    logo(g, 0.062)


if __name__ == '__main__':
    if SOP:
        corps_droit()
    else:
        corps()
        if TYPE == 'baryton':
            boucle_baryton()
        bocal()
    pile()
    cles_laterales()
    paume()
    bas_droite()
    cles_du_bas() if SOP else cles_pavillon()
    attaches()
    gravure()
    exporte(SORTIE)

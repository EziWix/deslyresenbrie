"""Saxophones alto, ténor et baryton modélisés par code avec Blender (bpy), exportés en .glb pour le site.

    python saxophones.py alto|tenor|baryton [sortie.glb]        (sans sortie : ../../models/…)

Les trois partagent le corps et la mécanique ; changent le bocal, la longueur du pavillon, la taille des
touches et, pour le baryton, la boucle du haut et la clé de la grave. Le site met tous les instruments à la même taille.

Repère : mètres, Y vers le haut, pavillon vers +X, bec vers -X, main droite du musicien vers +Z.
Un « azimut » est l'angle autour du corps : 0° = côté pavillon, 90° = main droite, 180° = côté musicien.
"""
import json
import math
import os
import struct
import sys

import bpy  # avant bmesh, qui en depend
import bmesh
import numpy as np

ICI = os.path.dirname(os.path.abspath(__file__))
MODELES = os.path.join(ICI, '..', '..', 'models')
TYPE = sys.argv[1] if len(sys.argv) > 1 else 'tenor'
FICHIER = {'alto': 'saxophone.glb', 'tenor': 'sax-tenor.glb', 'baryton': 'sax-baryton.glb'}[TYPE]
SORTIE = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(MODELES, FICHIER)
DOIGT = {'alto': 1.16, 'tenor': 1.0, 'baryton': 0.84}[TYPE]  # taille des touches : les doigts, eux, ne changent pas
TAU = math.tau

# =====================================================================
#  Outils de maillage : tout est rangé par matière dans PIECES
# =====================================================================
PIECES = {}


def V(*a):
    return np.array(a, dtype=float)


def unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.linalg.norm(v)


def ajoute(mat, sommets, faces):
    vs, fs = PIECES.setdefault(mat, ([], []))
    n = len(vs)
    vs.extend(map(tuple, sommets))
    fs.extend([tuple(i + n for i in f) for f in faces])


def base(axe, haut=None):
    """repère (u, w) perpendiculaire à axe ; u au plus près de « haut »"""
    axe = unit(axe)
    if haut is None or abs(np.dot(unit(haut), axe)) > 0.98:
        haut = V(1, 0, 0) if abs(axe[0]) < 0.9 else V(0, 0, 1)
    u = unit(np.asarray(haut) - np.dot(haut, axe) * axe)
    return u, np.cross(axe, u)


def anneaux(mat, boucles, ferme=False):
    """relie des boucles de même nombre de points ; bouchons aux deux bouts, ou tore si ferme"""
    n = len(boucles[0])
    m = len(boucles)
    faces = []
    for i in range(m if ferme else m - 1):
        a, b = i * n, ((i + 1) % m) * n
        faces += [(a + j, a + (j + 1) % n, b + (j + 1) % n, b + j) for j in range(n)]
    if not ferme:
        faces += [tuple(range(n))[::-1], tuple((m - 1) * n + j for j in range(n))]
    ajoute(mat, np.concatenate(boucles), faces)


def lisse(pts, n=8):
    """courbe douce passant par les points (Catmull-Rom centripète)"""
    n = n if n > 8 else min(n, 4)
    p = [np.asarray(q, dtype=float) for q in pts]
    if len(p) < 3:
        return p
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        P = p[i - 1:i + 3]
        t = [0.0]
        for a, b in zip(P, P[1:]):
            t.append(t[-1] + max(1e-6, np.linalg.norm(b - a)) ** 0.5)
        for k in range(n):
            x = t[1] + (t[2] - t[1]) * k / n
            A = [((t[j + 1] - x) * P[j] + (x - t[j]) * P[j + 1]) / (t[j + 1] - t[j]) for j in range(3)]
            B = [((t[j + 2] - x) * A[j] + (x - t[j]) * A[j + 1]) / (t[j + 2] - t[j]) for j in range(2)]
            out.append(((t[2] - x) * B[0] + (x - t[1]) * B[1]) / (t[2] - t[1]))
    return out + [p[-2]]


def tube(mat, pts, r, n=12, haut=None, plat=None, ferme=False):
    """balayage d'un cercle (r nombre ou liste) ou d'une section aplatie plat=(largeur, épaisseur), épaisseur selon « haut »"""
    pts = [np.asarray(p, dtype=float) for p in pts]
    m = len(pts)
    r = np.broadcast_to(r, (m,))
    u = None
    boucles = []
    for i, p in enumerate(pts):
        a = pts[(i - 1) % m] if ferme or i else pts[0]
        b = pts[(i + 1) % m] if ferme or i < m - 1 else pts[-1]
        T = unit(b - a)
        u, w = base(T, haut if (haut is not None or u is None) else u)
        c = []
        for j in range(n):
            x = TAU * j / n
            if plat:
                cx, sx = math.cos(x), math.sin(x)
                e = 0.55  # section arrondie-rectangulaire
                c.append(p + u * math.copysign(abs(cx) ** e, cx) * plat[1] / 2 + w * math.copysign(abs(sx) ** e, sx) * plat[0] / 2)
            else:
                c.append(p + (u * math.cos(x) + w * math.sin(x)) * r[i])
        boucles.append(np.array(c))
    anneaux(mat, boucles, ferme)


def tour(mat, profil, o, axe, n=32, haut=None):
    """pièce tournée : profil [(rayon, hauteur)] le long de axe depuis o"""
    axe = unit(axe)
    u, w = base(axe, haut)
    n = min(n, int(8 + 950 * max(q[0] for q in profil)))  # petites pièces : moins de facettes
    an = np.arange(n) * TAU / n
    c = np.outer(np.cos(an), u) + np.outer(np.sin(an), w)
    anneaux(mat, [np.asarray(o) + axe * h + c * max(r, 1e-5) for r, h in profil])


def cylindre(mat, a, b, r, n=10, biseau=0.0004):
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    L = np.linalg.norm(b - a)
    e = min(biseau, r * 0.4, L * 0.3)
    tour(mat, [(r - e, 0), (r, e), (r, L - e), (r - e, L)], a, b - a, n)


def boule(mat, o, r, n=14):
    tour(mat, [(r * math.sin(math.pi * i / 6), -r * math.cos(math.pi * i / 6)) for i in range(7)], o, V(0, 1, 0), n)


def tore(mat, o, axe, R, r, n=40, k=10):
    k, n = min(k, 8 if R > 0.03 else 6), min(n, int(12 + 1000 * R))
    u, w = base(axe)
    tube(mat, [np.asarray(o) + (u * math.cos(TAU * i / n) + w * math.sin(TAU * i / n)) * R for i in range(n)], r, k, haut=axe, ferme=True)


def plaque(mat, contour, o, normale, haut, ep, biseau=0.0007, creux=0.0):
    """plaque découpée selon contour [(u, v)], bords adoucis ; creux > 0 : dessus légèrement creusé"""
    normale = unit(normale)
    v, u = base(normale, haut)
    c = np.array(contour, dtype=float)
    centre = c.mean(axis=0)
    ray = np.linalg.norm(c - centre, axis=1).mean()

    def boucle(retrait, h):
        q = centre + (c - centre) * (1 - retrait / ray)
        return np.asarray(o) + np.outer(q[:, 0], u) + np.outer(q[:, 1], v) + normale * h
    b = [boucle(biseau, 0), boucle(0, biseau), boucle(0, ep - biseau), boucle(biseau * 0.3, ep - biseau * 0.3), boucle(biseau, ep)]
    if creux:
        b += [boucle(ray * 0.45, ep - creux * 0.7), boucle(ray * 0.8, ep - creux)]
    anneaux(mat, b)


def rectangle(l, h, r, n=3):
    """contour de rectangle arrondi"""
    pts = []
    for cx, cy, a0 in ((l / 2 - r, h / 2 - r, 0), (-l / 2 + r, h / 2 - r, 90), (-l / 2 + r, -h / 2 + r, 180), (l / 2 - r, -h / 2 + r, 270)):
        pts += [(cx + r * math.cos(math.radians(a0 + 90 * i / n)), cy + r * math.sin(math.radians(a0 + 90 * i / n))) for i in range(n + 1)]
    return pts


def goutte(l, h, n=28):
    """contour en goutte d'eau (clés de paume)"""
    return [(l / 2 * math.sin(a) * (1 - 0.35 * math.cos(a)), h / 2 * math.cos(a)) for a in np.arange(n) * TAU / n]


# =====================================================================
#  Le corps : tube conique droit, culasse, pavillon
# =====================================================================
Y_HAUT, Y_CUL, R_COURBE = 0.66, 0.105, 0.066
A_FIN = math.radians(356)          # la branche du pavillon s'écarte légèrement
L_CORPS = Y_HAUT - Y_CUL
L_CUL = R_COURBE * (A_FIN - math.pi)
L_PAV = {'alto': 0.300, 'tenor': 0.315, 'baryton': 0.385}[TYPE]
L_TOT = L_CORPS + L_CUL + L_PAV
C_CUL = V(R_COURBE, Y_CUL, 0)
O_BOCAL = V(0.048, Y_HAUT + 0.176, 0.040) if TYPE == 'baryton' else V(0, Y_HAUT, 0)  # où s'emboîte le bocal


def axe_corps(s):
    """point, tangente et rayon à la distance s du haut du tube"""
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
    p, n = cheminee(s, az, r, h)
    o = p + n * jeu
    tour('cuir', [(r * 0.5, 0.0006), (r * 0.80, 0.0), (r + 0.0006, 0.0003), (r + 0.0010, 0.0018)], o, n, 40)
    R = r + 0.0018
    tour('cles', [(R - 0.0008, 0.0012), (R, 0.0015), (R, 0.0040), (R - 0.0006, 0.0048), (R * 0.90, 0.0052), (R * 0.82, 0.0049 if bombe else 0.0052),
                  (R * 0.60, 0.0056), (R * 0.30, 0.0062), (0.0003, 0.0064)], o, n, 44)
    return o + n * 0.0062, n


def bras(axe_pt, sommet, n, dans_plateau, larg=0.0050):
    """bras soudé : du tube de charnière jusqu'au centre du plateau, en passant au-dessus du bord"""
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
    s_c, r_c = L_CORPS + L_CUL * 0.20, 0.0225
    som, n = plateau(s_c, 92, r_c)
    garde(s_c, 92, r_c, som, n, (60, 180, 300))
    a, na = surface(sy(0.240), 166, 0.0165)
    b, nb = surface(sy(0.108), 162, 0.0120)
    cylindre('cles', a, b, 0.0024)
    for y in (0.232, 0.120):
        q = a + (b - a) * (0.240 - y) / 0.132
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
    q = t(sy(0.636))
    suite = [V(-0.030, Y_HAUT + 0.060, 0.000), V(-0.016, Y_HAUT + 0.150, 0.022)] if TYPE == 'baryton' else []
    tube('cles', lisse([q, q + V(-0.003, 0.018, -0.002)] + suite + [O_BOCAL + V(-0.0125, 0.030, -0.0165), O_BOCAL + V(-0.0125, 0.041, -0.0165)], 7), 0.0015, 10)


def gravure():
    """lyre et rinceaux gravés sur le pavillon"""
    def g(x, y):
        """x, y en mm sur la surface du pavillon, autour du centre du motif"""
        x, y = x * 1.45, y * 1.45
        s = spav(0.79 if TYPE == 'baryton' else 0.70) + y / 1000
        R = axe_corps(s)[2]
        return surface(s, (30 if TYPE == 'baryton' else 40) - math.degrees(x / 1000 / R), 0.00002)[0]

    def trait(pts, l=0.42, n=6):
        pts = [V(a, b) for a, b in pts]
        q = lisse(pts, n) if len(pts) > 2 else [pts[0] + (pts[1] - pts[0]) * k / 6 for k in range(7)]
        m = len(q)
        tube('gravure', [g(*p) for p in q], [1.3 * l / 1000 * (0.35 + 0.65 * math.sin(math.pi * min(1, max(0, (i + 0.6) / m)))) for i in range(m)], 4)
    # lyre
    for k in (-1, 1):
        trait([(k * 1.5, -11), (k * 6.5, -8), (k * 7.6, -2), (k * 4.6, 4), (k * 5.2, 9), (k * 8.6, 11.2), (k * 9.4, 8.6), (k * 7.6, 7.9)], 0.62)
    trait([(-5.6, 6.6), (5.6, 6.6)], 0.62)
    trait([(-3.4, -10.6), (0, -11.8), (3.4, -10.6)], 0.62)
    trait([(-2.6, -13.6), (2.6, -13.6)], 0.62)
    for x in (-2.4, -0.8, 0.8, 2.4):
        trait([(x, 6.4), (x * 0.8, -10.8)], 0.24)
    # rameaux de laurier
    for k in (-1, 1):
        tige = [(k * 3, -17), (k * 11, -14.5), (k * 16.5, -7), (k * 17.6, 2), (k * 14.8, 10.5)]
        trait(tige, 0.45)
        q = lisse([V(*p) for p in tige], 5)
        for i in range(3, len(q) - 1, 2):
            T = unit(q[i + 1] - q[i - 1])
            N = V(-T[1], T[0])
            for c in (-1, 1):
                d = unit(T * 0.85 + N * c)
                f = V(-d[1], d[0])
                p = q[i]
                trait([p, p + d * 2.4 + f * 1.0, p + d * 5.0], 0.34, 4)
                trait([p, p + d * 2.4 - f * 1.0, p + d * 5.0], 0.34, 4)
    # volutes au-dessus
    for k in (-1, 1):
        trait([(k * 1.2, 14.5), (k * 6, 16.5), (k * 10.5, 14.6), (k * 11, 12), (k * 8.8, 11.9), (k * 8.9, 13.4)], 0.4)
    trait([(0, 12), (0, 17.5)], 0.45)


# =====================================================================
#  Assemblage et export
# =====================================================================
def matieres():
    """reprend les matières des autres modèles du site, pour un rendu cohérent"""
    prises = {}
    for f in ('trompette.glb', 'clarinette.glb', 'caisse-claire.glb'):
        bpy.ops.import_scene.gltf(filepath=os.path.join(MODELES, f))
        for m in bpy.data.materials:
            prises.setdefault(m.name.split('.')[0], m)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)

    def valeurs(nom):
        b = next(n for n in prises[nom].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        return tuple(b.inputs['Base Color'].default_value)[:3], b.inputs['Metallic'].default_value, b.inputs['Roughness'].default_value
    laiton, me, ru = valeurs('Laiton poli')
    acier, ma, ra = valeurs('Maillechort argente')
    nacre_, mn, rn = valeurs('Nacre')
    ebene, meb, reb = valeurs('Ebene')
    print('laiton', laiton, me, ru)
    d = {
        'laiton': (laiton, me, ru),
        'cles': (tuple(min(1, c * k) for c, k in zip(laiton, (1.10, 1.17, 1.38))), me, max(0.10, ru * 0.85)),
        'acier': (acier, ma, ra),
        'nacre': (nacre_, mn, min(rn, 0.22)),
        'ebonite': ((0.012, 0.012, 0.013), 0.0, 0.24),
        'cuir': ((0.23, 0.095, 0.035), 0.0, 0.75),
        'feutre': ((0.35, 0.02, 0.025), 0.0, 0.95),
        'liege': ((0.50, 0.31, 0.16), 0.0, 0.85),
        'roseau': ((0.74, 0.58, 0.30), 0.0, 0.55),
        'gravure': (tuple(c * 0.22 for c in laiton), 0.6, 0.55),
    }
    out = {}
    for nom, (c, m, r) in d.items():
        mat = bpy.data.materials.new('Sax ' + nom)
        mat.use_nodes = True
        b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        b.inputs['Base Color'].default_value = (*c, 1)
        b.inputs['Metallic'].default_value = m
        b.inputs['Roughness'].default_value = r
        mat.use_backface_culling = True
        out[nom] = mat
    return out


def compacte(f):
    """divise le poids par deux : positions sur 16 bits, normales sur 8 (KHR_mesh_quantization, lu tel quel par three.js)"""
    d = open(f, 'rb').read()
    lj = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + lj])
    b = d[28 + lj:]
    TYPES = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}

    def lis(i):
        a = j['accessors'][i]
        o = j['bufferViews'][a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)
        k = {'SCALAR': 1, 'VEC3': 3}[a['type']]
        return np.frombuffer(b, TYPES[a['componentType']], a['count'] * k, o).reshape(-1, k)
    blob, vues, acc = bytearray(), [], []

    def ecris(t, ct, typ, cible, pas=None, **plus):
        o = t.tobytes()
        v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(o), 'target': cible}
        if pas:
            v['byteStride'] = pas
        vues.append(v)
        blob.extend(o + bytes(-len(o) % 4))
        acc.append({'bufferView': len(vues) - 1, 'componentType': ct, 'count': len(t), 'type': typ, **plus})
        return len(acc) - 1
    for no in j['nodes']:
        if 'mesh' not in no:
            continue
        prims = []
        tous = np.concatenate([lis(p['attributes']['POSITION']) for p in j['meshes'][no['mesh']]['primitives']])
        mn, mx = tous.min(0), tous.max(0)
        c, e = (mn + mx) / 2, float((mx - mn).max() / 2)
        no['translation'], no['scale'] = [float(x) for x in c], [e] * 3
        for p in j['meshes'][no['mesh']]['primitives']:
            pos, nor, idx = lis(p['attributes']['POSITION']), lis(p['attributes']['NORMAL']), lis(p['indices']).ravel().reshape(-1, 3)
            # paquets de moins de 65 535 sommets : indices sur 16 bits
            debut = 0
            while debut < len(idx):
                fin = len(idx)
                while len(np.unique(idx[debut:fin])) > 65000:
                    fin = debut + (fin - debut) * 3 // 4
                u, inv = np.unique(idx[debut:fin], return_inverse=True)
                q = np.zeros((len(u), 4), '<i2')
                q[:, :3] = np.round((pos[u] - c) / e * 32767)
                n8 = np.zeros((len(u), 4), 'i1')
                n8[:, :3] = np.round(nor[u] * 127)
                prims.append({'attributes': {
                    'POSITION': ecris(q, 5122, 'VEC3', 34962, 8, normalized=True, min=q[:, :3].min(0).tolist(), max=q[:, :3].max(0).tolist()),
                    'NORMAL': ecris(n8, 5120, 'VEC3', 34962, 4, normalized=True)},
                    'indices': ecris(inv.reshape(-1, 1).astype('<u2'), 5123, 'SCALAR', 34963), 'material': p['material']})
                debut = fin
        j['meshes'][no['mesh']]['primitives'] = prims
    j['accessors'], j['bufferViews'], j['buffers'] = acc, vues, [{'byteLength': len(blob)}]
    for k in ('extensionsUsed', 'extensionsRequired'):
        j[k] = sorted(set(j.get(k, [])) | {'KHR_mesh_quantization'})
    tj = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    tj += b' ' * (-len(tj) % 4)
    with open(f, 'wb') as s:
        s.write(struct.pack('<4sII', b'glTF', 2, 28 + len(tj) + len(blob)) + struct.pack('<I4s', len(tj), b'JSON') + tj
                + struct.pack('<I4s', len(blob), b'BIN\0') + blob)


def exporte(sortie):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = matieres()
    total = 0
    for nom, (vs, fs) in PIECES.items():
        me = bpy.data.meshes.new(nom)
        me.from_pydata([(x, -z, y) for x, y, z in vs], [], fs)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        for f in bm.faces:
            f.smooth = True
        bm.to_mesh(me)
        bm.free()
        me.set_sharp_from_angle(angle=math.radians(42))
        me.materials.append(mats[nom])
        o = bpy.data.objects.new(nom, me)
        bpy.context.scene.collection.objects.link(o)
        me.calc_loop_triangles()
        total += len(me.loop_triangles)
    bpy.ops.export_scene.gltf(filepath=sortie, export_format='GLB', export_yup=True, export_texcoords=False, export_animations=False, export_materials='EXPORT')
    compacte(sortie)
    print(f'{os.path.basename(sortie)} : {os.path.getsize(sortie) / 1024:.0f} Ko, {total} triangles')


if __name__ == '__main__':
    corps()
    if TYPE == 'baryton':
        boucle_baryton()
    bocal()
    pile()
    cles_laterales()
    paume()
    bas_droite()
    cles_pavillon()
    attaches()
    gravure()
    exporte(SORTIE)

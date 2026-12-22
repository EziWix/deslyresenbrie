"""Cuivres modélisés par code avec Blender (bpy), exportés en .glb pour le site.

    python cuivres.py trompette|bugle|trombone|cor|euphonium|tuba [sortie.glb]

Repère : mètres, pavillon vers +X, musicien vers -X, Y vers le haut, main droite du musicien vers +Z.
"""
import math
import os
import sys

import numpy as np

from atelier import *  # noqa: F401,F403


# =====================================================================
#  Éléments communs
# =====================================================================
def trace(pts, r, n=8):
    """ligne brisée aux angles arrondis ; r = rayon des virages (nombre, ou un par angle)"""
    p = [np.asarray(q, dtype=float) for q in pts]
    rs = [r] * (len(p) - 2) if np.isscalar(r) else list(r)
    out = [p[0]]
    for a, b, c, ray in zip(p, p[1:], p[2:], rs):
        u, v = unit(a - b), unit(c - b)
        ang = math.acos(np.clip(np.dot(u, v), -1, 1))
        if ang > math.pi - 0.02:
            out.append(b)
            continue
        d = min(ray / math.tan(ang / 2), np.linalg.norm(a - b) * 0.999, np.linalg.norm(c - b) * 0.999)
        ray = d * math.tan(ang / 2)
        o = b + unit(u + v) * (ray / math.sin(ang / 2))
        e1, e2 = b + u * d - o, b + v * d - o
        tour_ = math.pi - ang
        for k in range(n + 1):
            t = k / n
            out.append(o + (e1 * math.sin((1 - t) * tour_) + e2 * math.sin(t * tour_)) / math.sin(tour_))
    out.append(p[-1])
    # points confondus (demi-tours faits de deux quarts qui se touchent)
    q = [out[0]]
    for x in out[1:]:
        if np.linalg.norm(x - q[-1]) > 1e-5:
            q.append(x)
    return q


def tuyau(pts, r, mat='laiton', n=22):
    tube(mat, pts, r, n)


def virole(p, d, r, larg=0.010, mat='cles', sail=0.0011):
    """manchon de jonction centré en p, avec un petit jonc à chaque bout"""
    d = unit(d)
    tour(mat, [(r - 0.0004, -larg / 2), (r + sail, -larg / 2 + 0.0004), (r + sail, larg / 2 - 0.0004), (r - 0.0004, larg / 2)], np.asarray(p), d, 28)
    for q in (-1, 1):
        tore(mat, np.asarray(p) + d * q * (larg / 2 - 0.0009), d, r + sail, 0.0008, 28, 6)


def entretoise(a, ra, b, rb, r=0.0021, mat='cles', perle=True):
    """barre entre deux tubes de rayons ra, rb (a et b sur leurs axes), avec embases"""
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    d = unit(b - a)
    L = np.linalg.norm(b - a)
    pa, pb = a + d * (ra - 0.0012), b - d * (rb - 0.0012)
    cylindre(mat, pa, pb, r, 12)
    for o, e in ((pa, d), (pb, -d)):
        tour(mat, [(r * 2.5, -0.0030), (r * 2.5, 0.0018), (r * 1.6, 0.0030), (r * 1.05, 0.0050)], o, e, 20)
    if perle and L - ra - rb > 0.018:
        m = (pa + pb) / 2
        tour(mat, [(r, -0.0032), (r * 1.55, -0.0016), (r * 1.75, 0), (r * 1.55, 0.0016), (r, 0.0032)], m, d, 16)


def pavillon(o, axe, L, r0, r1, a=0.72, ep=0.0008, bord=0.0017, haut=None, n=72):
    """pavillon à profil de Bessel, du tube r0 (en o) au bord r1 ; renvoie rayon(x) et un repère de surface"""
    axe = unit(axe)
    x0 = L / ((r1 / r0) ** (1 / a) - 1)

    def ray(x):
        return r1 * ((L - x + x0) / x0) ** -a
    xs = L * (1 - (1 - np.linspace(0, 1, 44)) ** 2.4)
    prof = [(ray(x), x) for x in xs] + [(ray(x) - ep, x) for x in xs[::-1][:36]]
    tour('laiton', prof, o, axe, n, haut)
    tore('laiton', np.asarray(o) + axe * (L - bord * 0.4), axe, r1 + bord * 0.3, bord, 88, 10)
    u, w = base(axe, haut)

    def surf(x, ang, d=0.0):
        k = u * math.cos(ang) + w * math.sin(ang)
        return np.asarray(o) + axe * x + k * (ray(x) + d)
    return ray, surf


def embouchure(o, d, k=1.0):
    """embouchure argentée : queue en o (enfoncée de 2 cm), cuvette vers d"""
    p = [(0.0040, 0), (0.0046, 0.022), (0.0052, 0.040), (0.0060, 0.050), (0.0070, 0.0545), (0.0062, 0.0570), (0.0078, 0.0610), (0.0112, 0.0670),
         (0.0126, 0.0735), (0.0130, 0.0800), (0.0137, 0.0835), (0.0137, 0.0862), (0.0128, 0.0876), (0.0105, 0.0876), (0.0088, 0.0858), (0.0078, 0.080), (0.0055, 0.074), (0.0018, 0.070), (0.0015, 0.062)]
    d = unit(d)
    tour('acier', [(r * k, h * k) for r, h in p], np.asarray(o) - d * 0.018 * k, d, 44)


def piston(x, z, y0, y1, r=0.0112, course=0.024, k=1.0):
    """bloc de piston vertical : chemise, chapeaux moletés, tige, feutre, bouton nacré"""
    o = V(x, 0, z)
    h = V(0, 1, 0)
    tour('laiton', [(r, y0), (r, y1)], o, h, 40)
    # bourrelets de la chemise
    for y in (y0 + 0.010 * k, y1 - 0.010 * k):
        tour('cles', [(r - 0.0003, y - 0.0022), (r + 0.0009, y - 0.0014), (r + 0.0009, y + 0.0014), (r - 0.0003, y + 0.0022)], o, h, 40)

    def molette(ya, yb):
        tour('cles', [(r + 0.0012, ya), (r + 0.0019, ya + 0.0005), (r + 0.0019, yb - 0.0005), (r + 0.0012, yb)], o, h, 40)
        for i in range(36):
            a = TAU * i / 36
            d = V(math.cos(a), 0, math.sin(a)) * (r + 0.0019)
            cylindre('cles', o + d + h * (ya + 0.0008), o + d + h * (yb - 0.0008), 0.00045, 5, 0.0001)
    # chapeau du bas, bombé avec son trou
    molette(y0 - 0.0010, y0 + 0.0045)
    tour('cles', [(r + 0.0010, y0 - 0.0008), (r * 0.85, y0 - 0.0030), (r * 0.45, y0 - 0.0052), (r * 0.34, y0 - 0.0076), (r * 0.20, y0 - 0.0078), (r * 0.18, y0 - 0.0040)], o, h, 32)
    # chapeau du haut
    molette(y1 - 0.0045, y1 + 0.0010)
    tour('cles', [(r + 0.0010, y1 + 0.0008), (r * 0.88, y1 + 0.0026), (r * 0.42, y1 + 0.0036), (r * 0.40, y1 + 0.0054), (r * 0.28, y1 + 0.0056)], o, h, 32)
    # tige, feutre, bouton
    s = y1 + 0.0050 + course
    cylindre('acier', o + h * (y1 + 0.002), o + h * s, 0.0024 * k, 14)
    tour('feutre', [(r * 0.62, s - 0.0042), (r * 0.66, s - 0.0036), (r * 0.66, s - 0.0004), (r * 0.62, s)], o, h, 24)
    b = 0.0084 * k
    tour('cles', [(b * 0.5, s), (b * 0.92, s + 0.0008), (b, s + 0.0018), (b, s + 0.0044), (b * 0.93, s + 0.0050)], o, h, 32)
    tour('nacre', [(b * 0.86, s + 0.0040), (b * 0.86, s + 0.0052), (b * 0.70, s + 0.0056), (b * 0.35, s + 0.0051), (0.0002, s + 0.0049)], o, h, 32)


def coulisse(depart, dir_, ecart, L, r, cote, joint=0.5, mat='laiton'):
    """coulisse d'accord en U : deux branches depuis « depart » (et depart + ecart), longueur L, le bout amovible en maillechort et laiton"""
    d, e = unit(dir_), np.asarray(ecart, dtype=float)
    a = np.asarray(depart, dtype=float)
    b = a + e
    R = np.linalg.norm(e) / 2
    j = L * joint
    for p in (a, b):
        cylindre('laiton', p, p + d * j, r, 20, 0.0002)
        virole(p + d * (j - 0.003), d, r, 0.006)
        cylindre('acier', p + d * j, p + d * (L - R - 0.004), r - 0.0008, 18, 0.0002)
        virole(p + d * (L - R - 0.003), d, r - 0.0004, 0.006)
    c = (a + b) / 2 + d * (L - R)
    u = unit(e)
    tuyau([c + (-u * math.cos(t) + d * math.sin(t)) * R for t in np.linspace(0, math.pi, 15)], r - 0.0002, mat)
    return c + d * R


def cle_eau(p, n, long_):
    """clé d'eau sur un tube : p sur la paroi, n vers l'extérieur, long_ = direction du levier"""
    n, t = unit(n), unit(long_)
    p = np.asarray(p, dtype=float)
    tour('cles', [(0.0030, -0.0015), (0.0030, 0.0028)], p, n, 16)
    tour('liege', [(0.0030, 0.0028), (0.0030, 0.0042)], p, n, 16)
    tour('cles', [(0.0036, 0.0040), (0.0036, 0.0054), (0.0012, 0.0062)], p, n, 18)
    w = np.cross(n, t)
    tube('cles', lisse([p + n * 0.0052, p + t * 0.009 + n * 0.0050, p + t * 0.018 + n * 0.0030, p + t * 0.027 + n * 0.0048], 5), 1, 10, haut=n, plat=(0.0036, 0.0015))
    q = p + t * 0.012 + n * 0.0030
    cylindre('acier', q - w * 0.0040, q + w * 0.0040, 0.0010, 10)
    for k in (-1, 1):
        cylindre('cles', q + w * 0.0030 * k - n * 0.0040, q + w * 0.0030 * k + n * 0.0012, 0.0013, 10)


def anneau_doigt(p, axe, R, r=0.0016, pied=None):
    tore('cles', p, axe, R, r, 32, 8)


# =====================================================================
#  TROMPETTE
# =====================================================================
def trompette():
    r = 0.0062
    zl, zb = 0.0205, -0.0205           # plan de la branche d'embouchure, plan du pavillon
    yh, yb = 0.031, -0.033             # hauteurs des tubes
    pas = 0.0285
    for x in (-pas, 0, pas):
        piston(x, 0, -0.050, 0.052)
    # liaisons entre pistons
    for x in (-pas / 2, pas / 2):
        for y in (0.020, -0.006, -0.028):
            cylindre('laiton', V(x - 0.006, y, 0), V(x + 0.006, y, 0), 0.0058, 18)

    # branche d'embouchure, coulisse d'accord générale, retour dans le 3e piston
    embouchure(V(-0.196, yh, zl), V(-1, 0, 0))
    tour('cles', [(0.0050, 0), (0.0066, 0.0006), (0.0066, 0.0060), (0.0058, 0.0072), (0.0058, 0.034), (0.0066, 0.0350), (0.0066, 0.0385), (0.0052, 0.0395)], V(-0.196, yh, zl), V(1, 0, 0), 28)
    cylindre('laiton', V(-0.164, yh, zl), V(0.108, yh, zl), r * 0.94, 22)
    cylindre('acier', V(0.106, yh, zl), V(0.134, yh, zl), r - 0.0006, 20)
    cylindre('acier', V(0.106, yb, zl), V(0.134, yb, zl), r - 0.0006, 20)
    for y in (yh, yb):
        virole(V(0.104, y, zl), V(1, 0, 0), r, 0.009)
        virole(V(0.136, y, zl), V(1, 0, 0), r, 0.008)
    tuyau(trace([V(0.134, yh, zl), V(0.190, yh, zl), V(0.190, yb, zl), V(0.134, yb, zl)], 0.0318, 14), r)
    tuyau(trace([V(0.106, yb, zl), V(pas, yb, zl), V(pas, yb, 0)], 0.0130), r)
    entretoise(V(0.146, yh, zl), r, V(0.146, yb, zl), r, 0.0019)
    entretoise(V(0.094, yh, zl), r, V(0.094, yb, zl), r, 0.0019)
    a = math.radians(-52)
    c = V(0.190 - 0.0318, yb + 0.0318, zl)
    cle_eau(c + V(math.cos(a), math.sin(a), 0) * (0.0318 + r), V(math.cos(a), math.sin(a), 0), V(math.sin(a), -math.cos(a), 0))

    # du 1er piston au pavillon : coude, grand virage arrière, pavillon
    tuyau(trace([V(-pas, yb, 0), V(-pas, yb, zb), V(-0.110, yb, zb)], 0.0130), r)
    virole(V(-0.110, yb, zb), V(1, 0, 0), r, 0.009)
    tuyau(trace([V(-0.110, yb, zb), V(-0.166, yb, zb), V(-0.166, yh, zb), V(-0.100, yh, zb)], 0.0318, 14), r)
    virole(V(-0.100, yh, zb), V(1, 0, 0), r, 0.009)
    ray, surf = pavillon(V(-0.100, yh, zb), V(1, 0, 0), 0.350, r, 0.0615, 0.70, haut=V(0, 1, 0))
    logo_tour(surf, 0.292, math.radians(82), 0.043)
    # entretoises entre la branche d'embouchure et le pavillon
    for x in (-0.082, 0.070):
        entretoise(V(x, yh, zl), r, V(x, yh, zb), ray(x + 0.100), 0.0020)
    # attaches du bloc de pistons
    for x in (-pas, pas):
        cylindre('cles', V(x, yh + 0.001, 0.0095), V(x, yh + 0.001, zl - 0.004), 0.0022, 12)
        cylindre('cles', V(x, yh + 0.001, -0.0095), V(x, yh + 0.001, zb + 0.005), 0.0022, 12)

    # coulisses : 1re vers le musicien, 2e sur le côté, 3e vers le pavillon
    b1 = coulisse(V(-pas - 0.009, 0.012, 0), V(-1, 0, 0), V(0, -0.025, 0), 0.066, 0.0060, 1, 0.42)
    coulisse(V(0, 0.014, 0.009), V(0, 0, 1), V(0, -0.024, 0), 0.034, 0.0060, 1, 0.40)
    b3 = coulisse(V(pas + 0.009, 0.010, 0), V(1, 0, 0), V(0, -0.026, 0), 0.098, 0.0060, 1, 0.52)
    # selle de pouce de la 1re, anneau de la 3e, bouton de la 2e
    p = V(-pas - 0.052, 0.012, 0)
    tube('cles', lisse([p + V(0, 0.017, -0.009), p + V(0, 0.0085, -0.0065), p + V(0, 0.0060, 0), p + V(0, 0.0085, 0.0065), p + V(0, 0.017, 0.009)], 5), 1, 10, haut=V(1, 0, 0), plat=(0.0016, 0.0085))
    p = V(pas + 0.070, 0.010, 0)
    tore('cles', p + V(0, -0.013, 0) + V(0, 0, 0.0148), V(1, 0, 0), 0.0098, 0.0017, 34, 8)
    cylindre('cles', b3 + V(-0.002, 0, 0), b3 + V(0.006, 0, 0), 0.0018, 10)
    boule('cles', b3 + V(0.0075, 0, 0), 0.0030)
    p = V(0, 0.002, 0.043)
    cylindre('cles', p, p + V(0, 0, 0.004), 0.0018, 10)
    boule('cles', p + V(0, 0, 0.0055), 0.0032)
    # crochet du petit doigt
    q = V(0.052, yh + r, zl)
    tour('cles', [(0.0050, -0.0016), (0.0050, 0.0008), (0.0024, 0.0020)], q, V(0, 1, 0), 18)
    tube('cles', lisse([q, q + V(0.002, 0.010, 0.001), q + V(-0.006, 0.019, 0.002), q + V(-0.018, 0.020, 0.002), q + V(-0.026, 0.012, 0.002), q + V(-0.025, 0.006, 0.002)], 6), 1, 12, haut=V(0, 0, 1), plat=(0.0024, 0.0052))
    # porte-lyre
    tour('cles', [(0.0034, 0), (0.0034, 0.010), (0.0020, 0.0105)], V(0.088, yb - r + 0.001, zl), V(0, -1, 0), 14)


# =====================================================================
#  BUGLE
# =====================================================================
def bugle():
    """comme une trompette en plus rond : tube qui s'élargit tout du long, grand virage arrière, large pavillon"""
    X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
    pas, yh, yb, zb = 0.0290, 0.044, -0.082, -0.027
    for x in (-pas, 0, pas):
        piston(x, 0, -0.050, 0.052, 0.0115)
    for x in (-pas / 2, pas / 2):
        for y in (0.022, -0.004, -0.028):
            cylindre('laiton', V(x - 0.006, y, 0), V(x + 0.006, y, 0), 0.0060, 18)

    # branche d'embouchure droite, coulisse d'accord serrée par une vis, entrée dans le 1er piston
    ye = 0.030
    embouchure(V(-0.172, ye, 0.004), -X)
    tour('cles', [(0.0050, 0), (0.0068, 0.0006), (0.0068, 0.0060), (0.0060, 0.0072), (0.0060, 0.0150)], V(-0.172, ye, 0.004), X, 28)
    cylindre('acier', V(-0.160, ye, 0.004), V(-0.112, ye, 0.004), 0.0056, 22)
    tour('cles', [(0.0058, 0), (0.0076, 0.0006), (0.0076, 0.0100), (0.0064, 0.0112)], V(-0.120, ye, 0.004), X, 30)
    boite_ = V(-0.1145, ye + 0.0100, 0.004)
    plaque('cles', rectangle(0.0100, 0.0070, 0.0015), boite_ - Z * 0.0022, Z, Y, 0.0044, 0.0005)
    cylindre('cles', boite_ + V(0, 0.001, -0.007), boite_ + V(0, 0.001, 0.009), 0.0015, 12)
    tour('cles', [(0.0020, 0), (0.0046, 0.0006), (0.0046, 0.0032), (0.0020, 0.0038)], boite_ + V(0, 0.001, 0.008), Z, 20)
    tuyau([V(-0.112, ye, 0.004), V(-0.075, ye, 0.003), V(-pas - 0.008, ye, 0)], [0.0062, 0.0064, 0.0066])
    virole(V(-pas - 0.0130, ye, 0.0005), X, 0.0066, 0.006)

    # du 3e piston au pavillon : virage avant, branche du bas, grand virage arrière
    R = (yh - yb) / 2
    avant = trace([V(pas + 0.006, -0.038, 0), V(0.062, -0.038, -0.004), V(0.112, -0.040, zb), V(0.112, yb, zb), V(0.060, yb, zb)], [0.020, 0.0208, 0.0208], 12)
    tuyau(avant, np.linspace(0.0064, 0.0076, len(avant)))
    virole(V(pas + 0.0150, -0.038, 0), X, 0.0064, 0.007)
    virole(V(0.060, yb, zb), X, 0.0076, 0.009)
    arr = trace([V(0.060, yb, zb), V(-0.142, yb, zb), V(-0.142, yh, zb), V(-0.070, yh, zb)], R - 0.0005, 18)
    tuyau(arr, np.linspace(0.0076, 0.0112, len(arr)), n=28)
    virole(V(-0.070, yh, zb), X, 0.0112, 0.011)
    ray, surf = pavillon(V(-0.070, yh, zb), X, 0.330, 0.0112, 0.0770, 0.86, haut=Y)
    logo_tour(surf, 0.235, math.radians(80), 0.054)

    # entretoises et attaches
    for x in (-0.062, 0.078):
        entretoise(V(x, yh, zb), ray(x + 0.070) if x > -0.07 else 0.0112, V(x, yb, zb), 0.0078, 0.0021)
    for x in (-pas, pas):
        cylindre('cles', V(x, 0.034, -0.0095), V(x, 0.038, zb + 0.008), 0.0023, 12)
        cylindre('cles', V(x, -0.046, -0.0090), V(x, yb + 0.006, zb + 0.003), 0.0021, 12)

    # coulisses : 1re vers le musicien, 2e sur le côté, 3e vers le pavillon
    b1 = coulisse(V(-pas - 0.009, 0.008, 0), -X, V(0, -0.026, 0), 0.058, 0.0062, 1, 0.42)
    coulisse(V(0, 0.012, 0.009), Z, V(0, -0.025, 0), 0.032, 0.0062, 1, 0.40)
    b3 = coulisse(V(pas + 0.009, 0.014, 0), X, V(0, -0.028, 0), 0.090, 0.0062, 1, 0.52)
    cylindre('cles', b1 + V(0.002, 0, 0), b1 - X * 0.005, 0.0018, 10)
    boule('cles', b1 - X * 0.0068, 0.0030)
    p = V(0, -0.0005, 0.041)
    cylindre('cles', p, p + Z * 0.004, 0.0018, 10)
    boule('cles', p + Z * 0.0055, 0.0032)
    # anneau de la 3e coulisse
    tore('cles', V(pas + 0.062, 0.000, 0.0158), X, 0.0100, 0.0018, 34, 8)
    cylindre('cles', b3 - X * 0.002, b3 + X * 0.005, 0.0018, 10)
    boule('cles', b3 + X * 0.0068, 0.0030)
    # clés d'eau : virage avant et 3e coulisse
    cle_eau(V(0.112 + 0.0072, -0.061, zb), X, V(0, 1, 0))
    # crochet du petit doigt, sur le pavillon
    q = V(0.052, yh + ray(0.122) - 0.0004, zb + 0.004)
    tour('cles', [(0.0050, -0.0016), (0.0050, 0.0008), (0.0024, 0.0020)], q, Y, 18)
    tube('cles', lisse([q, q + V(0.002, 0.010, 0.002), q + V(-0.006, 0.018, 0.006), q + V(-0.018, 0.019, 0.008), q + V(-0.026, 0.011, 0.008), q + V(-0.025, 0.005, 0.008)], 6), 1, 12, haut=Z, plat=(0.0024, 0.0052))


# =====================================================================
#  TROMBONE À COULISSE
# =====================================================================
def trombone():
    X = V(1, 0, 0)
    A, B = V(0, -0.062, 0.062), V(0, 0, 0)         # axes des deux branches de la coulisse
    ri, re = 0.0068, 0.0076
    xs, xf = 0.150, 0.735                          # la coulisse extérieure, sortie de quelques centimètres
    d = unit(A - B)
    R = np.linalg.norm(A - B) / 2
    # branches intérieures (maillechort) et extérieures
    for o, x0 in ((A, -0.030), (B, -0.012)):
        cylindre('acier', o + X * x0, o + X * (xs + 0.02), ri, 24, 0.0002)
        cylindre('laiton', o + X * xs, o + X * (xf - 0.035), re, 26, 0.0002)
        tour('cles', [(re, 0), (re + 0.0016, 0.0006), (re + 0.0016, 0.013), (re + 0.0004, 0.0145)], o + X * xs, X, 28)
        tour('cles', [(re, 0), (re + 0.0010, 0.0008), (re + 0.0010, 0.040), (re, 0.0415)], o + X * (xf - 0.040), X, 28)
        tour('cles', [(ri, 0), (0.0094, 0.0008), (0.0094, 0.026), (0.0080, 0.0275), (0.0080, 0.040), (ri, 0.041)], o + X * 0.010, X, 28)
    c = (A + B) / 2 + X * xf
    tuyau([c + (d * math.cos(t) + X * math.sin(t)) * R for t in np.linspace(0, math.pi, 21)], re, n=24)
    # butée de caoutchouc et clé d'eau au bout
    p = c + X * (R + re)
    tour('cles', [(0.0050, -0.0015), (0.0050, 0.005), (0.0040, 0.006)], p, X, 18)
    tour('ebonite', [(0.0046, 0.005), (0.0056, 0.008), (0.0056, 0.012), (0.0040, 0.0150), (0.0005, 0.0158)], p, X, 20)
    t = math.radians(60)
    n = d * math.cos(t) + X * math.sin(t)
    cle_eau(c + n * (R + re), n, d * math.sin(t) - X * math.cos(t))
    # barre fixe et barre mobile de la coulisse
    entretoise(A + X * 0.024, 0.0090, B + X * 0.024, 0.0090, 0.0036)
    entretoise(A + X * (xs + 0.007), 0.0088, B + X * (xs + 0.007), 0.0088, 0.0036)

    # réceptacle et embouchure
    o = A - X * 0.030
    tour('cles', [(ri, -0.004), (0.0088, -0.003), (0.0088, 0.010), (0.0100, 0.012), (0.0100, 0.017), (ri, 0.018)], o, X, 28)
    tour('laiton', [(0.0074, -0.030), (0.0082, -0.029), (0.0078, -0.002), (0.0070, -0.001)], o, X, 28)
    embouchure(o - X * 0.028, -X, 1.32)

    # écrou de serrage coulisse / pavillon
    tour('cles', [(0.0092, 0), (0.0112, 0.0010), (0.0112, 0.0150), (0.0092, 0.0160)], B - X * 0.020, X, 32)
    for i in range(24):
        a = TAU * i / 24
        q = V(0, math.cos(a), math.sin(a)) * 0.0112
        cylindre('cles', B + q - X * 0.0180, B + q - X * 0.0062, 0.0006, 5, 0.0001)

    # corps du pavillon : tube, coulisse d'accord derrière la tête, pavillon
    y1, xb = 0.118, -0.300
    r1, r2 = 0.0078, 0.0092
    cylindre('laiton', B - X * 0.018, B - X * 0.215, r1, 26, 0.0002)
    cylindre('acier', B - X * 0.213, B - X * 0.246, r1 - 0.0007, 24, 0.0002)
    virole(B - X * 0.212, X, r1, 0.012)
    virole(B - X * 0.248, X, r1, 0.010)
    H = V(0, y1, 0)
    cylindre('acier', H - X * 0.213, H - X * 0.246, r2 - 0.0007, 24, 0.0002)
    virole(H - X * 0.212, X, r2, 0.012)
    virole(H - X * 0.248, X, r2, 0.010)
    arc = trace([V(-0.246, 0, 0), V(-0.310, 0, 0), V(-0.310, y1, 0), V(-0.246, y1, 0)], y1 / 2 - 0.0002, 16)
    tuyau(arc, np.linspace(r1, r2, len(arc)), n=26)
    ray, surf = pavillon(V(-0.214, y1, 0), X, 0.510, r2, 0.104, 0.66, bord=0.0022, haut=V(0, 1, 0), n=88)
    logo_tour(surf, 0.425, math.radians(80), 0.066)
    # entretoises du corps
    entretoise(V(-0.055, 0, 0), r1, V(-0.055, y1, 0), ray(0.159), 0.0034)
    entretoise(V(-0.190, 0, 0), r1, V(-0.190, y1, 0), ray(0.024), 0.0034)
    entretoise(V(-0.268, 0, 0), r1, V(-0.268, y1, 0), r2, 0.0026)
    # contrepoids sur l'arrière
    o = V(-0.310 - 0.0085, y1 / 2, 0)
    tour('cles', [(0.0060, -0.021), (0.0125, -0.019), (0.0125, 0.019), (0.0060, 0.021)], o - X * 0.005, V(0, 1, 0), 32)
    for y in (-0.012, 0, 0.012):
        tore('cles', o - X * 0.005 + V(0, y, 0), V(0, 1, 0), 0.0125, 0.0007, 32, 6)


# =====================================================================
#  EUPHONIUM ET TUBA : pavillon vers le haut, pistons devant (+Z)
# =====================================================================
def grand_cuivre(tuba):
    X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
    if tuba:
        r_pav, r_cul, h_pav, y_bas, y_haut = 0.190, 0.046, 0.760, 0.165, 0.600
    else:
        r_pav, r_cul, h_pav, y_bas, y_haut = 0.142, 0.036, 0.640, 0.150, 0.560
    xp, x1, x2, x3 = 0.100, -0.140, -0.050, 0.018   # axes : pavillon, grande branche, branche intérieure, dernière remontée
    y3 = 0.500 if tuba else 0.470
    # tronc conique : du bas du pavillon jusqu'à la sortie des pistons
    pts = trace([V(xp, y_bas, 0), V(xp, y_bas - 0.12, 0), V(x1, y_bas - 0.12, 0), V(x1, y_haut + 0.045, 0), V(x2, y_haut + 0.045, 0),
                 V(x2, 0.215, 0), V(x3, 0.215, 0), V(x3, y3 - 0.022, 0)], [0.1198, 0.1198, 0.0449, 0.0449, 0.0339, 0.0339], 14)
    # points réguliers, pour un cône régulier
    lg = np.concatenate([[0], np.cumsum([np.linalg.norm(b - a) for a, b in zip(pts, pts[1:])])])
    t = lg / lg[-1]
    r_fin = 0.0105 if tuba else 0.0092
    rs = r_fin + (r_cul - r_fin) * (1 - t) ** 1.15
    tube('laiton', pts, rs, 40)

    # le même tronc, échantillonné finement, pour y poser viroles et entretoises
    fin_t = np.linspace(0, 1, 900)
    fin_p = np.stack([np.interp(fin_t, t, [q[k] for q in pts]) for k in range(3)], 1)
    fin_r = np.interp(fin_t, t, rs)

    def sur_tronc(cible):
        i = int(np.clip(np.argmin(np.linalg.norm(fin_p - cible, axis=1)), 1, 898))
        return fin_p[i], unit(fin_p[i + 1] - fin_p[i - 1]), float(fin_r[i])

    def r_en(cible):
        return sur_tronc(np.asarray(cible))[2]
    for q in (V(xp, y_bas - 0.002, 0), V(x1, y_bas + 0.02, 0), V(x1, y_haut - 0.004, 0), V(x2, y_haut - 0.004, 0), V(x2, 0.262, 0), V(x3, 0.262, 0)):
        P, T, r = sur_tronc(q)
        # position exacte sur la branche
        P = V(P[0], q[1], 0) if abs(T[1]) > 0.9 else P
        tour('cles', [(r - 0.001, -0.009), (r + 0.0022, -0.0085), (r + 0.0022, 0.0085), (r - 0.001, 0.009)], P, T, 48)
        for k in (-1, 1):
            tore('cles', P + T * k * 0.0078, T, r + 0.0022, 0.0013, 52, 8)
    ray, surf = pavillon(V(xp, y_bas, 0), Y, h_pav, r_cul, r_pav, 0.70 if tuba else 0.72, ep=0.0012, bord=0.0034, haut=Z, n=96)
    logo_tour(surf, h_pav - (0.185 if tuba else 0.165), math.radians(-14), 0.112 if tuba else 0.090)
    # semelles de protection : culasse du bas et coude du haut
    for a0, a1, c, R in ((200, 340, V((xp + x1) / 2, y_bas, 0), 0.1198), (20, 160, V((x1 + x2) / 2, y_haut, 0), 0.0449)):
        for dz in (-0.35, 0, 0.35):
            ligne = []
            for a in np.linspace(math.radians(a0), math.radians(a1), 26):
                n = V(math.cos(a), math.sin(a), 0)
                r = r_en(c + n * R)
                ligne.append(c + n * (R + r * math.cos(dz) + 0.0004) + Z * r * math.sin(dz))
            tube('cles', ligne, 0.0022 if dz else 0.0030, 8)
    # entretoises du corps
    for y in (0.30, 0.52 if tuba else 0.48):
        entretoise(V(x1, y, 0), r_en((x1, y, 0)), V(x2, y, 0), r_en((x2, y, 0)), 0.0036, perle=False)
    for y in (0.32, 0.45):
        entretoise(V(x3, y, 0), r_en((x3, y, 0)), V(xp, y, 0), ray(y - y_bas), 0.0032, perle=False)
    entretoise(V(x2, 0.40, 0), r_en((x2, 0.40, 0)), V(x3, 0.40, 0), r_en((x3, 0.40, 0)), 0.0032, perle=False)

    # bloc de pistons
    zv, pas, Rv, k = 0.088, 0.047, 0.0172, 1.45
    r = 0.0092 if tuba else 0.0084
    nv = 4 if tuba else 3
    xv = [0.052 - pas * i for i in range(nv)]
    y0, y1 = 0.295, 0.440
    for x in xv:
        piston(x, zv, y0, y1, Rv, 0.032, k)
    for a, b in zip(xv, xv[1:]):
        for y in (0.330, 0.372, 0.414):
            cylindre('laiton', V(a - 0.010, y, zv), V(b + 0.010, y, zv), r * 0.95, 20)
    # attaches du bloc au corps
    for x, y in ((xv[0], 0.405), (xv[-1], 0.405), (xv[-1], 0.325)):
        cible = min(((x2, r_en((x2, y, 0))), (x3, r_en((x3, y, 0))), (x1, r_en((x1, y, 0)))), key=lambda q: abs(q[0] - x))
        entretoise(V(x, y, zv), Rv, V(cible[0], y, 0), cible[1], 0.0034, perle=False)

    # coulisses des pistons, vers le bas, devant
    for x, L in zip(xv, (0.120, 0.052, 0.170, 0.225)):
        for q in (-1, 1):
            tuyau(trace([V(x + q * 0.0118, 0.350, zv + 0.008), V(x + q * 0.0118, 0.350, zv + 0.034), V(x + q * 0.0118, 0.318, zv + 0.034)], 0.0125, 8), r * 0.93)
        bout = coulisse(V(x - 0.0118, 0.322, zv + 0.034), -Y, V(0.0236, 0, 0), L, r * 0.93, 1, 0.45)
        cylindre('cles', bout, bout - Y * 0.007, 0.0024, 12)
        tour('cles', [(0.0040, 0.006), (0.0052, 0.0070), (0.0052, 0.0092), (0.0036, 0.0104)], bout, -Y, 20)

    # branche d'embouchure : contourne le pavillon par devant puis descend dans le 1er piston
    yb = 0.655 if tuba else 0.590
    R0 = ray(yb - 0.03 - y_bas)
    depart = V(-0.075, yb + 0.012, 0.150)
    pt = [depart, V(-0.035, yb + 0.004, 0.142), V(0.040, yb - 0.012, 0.118), V(xp, yb - 0.030, R0 + 0.020), V(xp + 0.052, yb - 0.062, R0 + 0.012), V(xp + 0.060, yb - 0.110, 0.080),
          V(xp + 0.050, 0.462, zv), V(xp + 0.030, 0.424, zv), V(xp - 0.004, 0.414, zv), V(xv[0] + 0.010, 0.414, zv)]
    c = lisse(pt, 10)
    m = len(c)
    tuyau(c, np.linspace(0.0066, r, m), n=24)
    d = unit(c[0] - c[2])
    tour('cles', [(0.0066, -0.034), (0.0086, -0.032), (0.0094, -0.004), (0.0104, -0.003), (0.0104, 0.004), (0.0070, 0.005)], c[0], d, 32)
    embouchure(c[0] + d * 0.004, d, 1.55 if tuba else 1.35)
    i = min(range(1, m), key=lambda q: abs(c[q][0] - xp) + (0 if c[q][1] > yb - 0.05 else 9))
    entretoise(c[i], r * 0.85, V(xp, c[i][1], 0), ray(c[i][1] - y_bas), 0.0032, perle=False)
    j = int(m * 0.62)
    P, T = c[j], unit(c[j + 1] - c[j - 1])
    virole(P, T, float(np.interp(j, [0, m], [0.0066, r])), 0.010)

    # du dernier piston à la coulisse d'accord générale, puis au tronc
    xg, xd = (-0.150, -0.098) if tuba else (-0.112, -0.064)
    yt = y_haut - 0.055
    zt = zv
    tuyau(trace([V(xv[-1] - 0.010, 0.414, zt), V(xg, 0.414, zt), V(xg, yt - 0.055, zt)], 0.020, 10), r)
    virole(V(xg, yt - 0.055, zt), Y, r, 0.010)
    virole(V(xd, yt - 0.055, zt), Y, r, 0.010)
    for x in (xg, xd):
        cylindre('acier', V(x, yt - 0.052, zt), V(x, yt - 0.022, zt), r - 0.0009, 22, 0.0002)
        virole(V(x, yt - 0.020, zt), Y, r, 0.009)
    e = (xd - xg) / 2
    tuyau([V((xg + xd) / 2 - e * math.cos(a), yt - 0.018 + e * math.sin(a), zt) for a in np.linspace(0, math.pi, 21)], r)
    entretoise(V(xg, yt - 0.014, zt), r, V(xd, yt - 0.014, zt), r, 0.0022, perle=False)
    cle_eau(V((xg + xd) / 2 + (e + r) * math.cos(0.9), yt - 0.018 + (e + r) * math.sin(0.9), zt), V(math.cos(0.9), math.sin(0.9), 0), V(math.sin(0.9), -math.cos(0.9), 0))
    zc = 0.048 if tuba else 0.042
    tuyau(trace([V(xd, yt - 0.055, zt), V(xd, y3 - 0.006, zt), V(xd, y3 - 0.006, zc), V(x3, y3 - 0.006, zc), V(x3, y3 - 0.006, 0), V(x3, y3 - 0.03, 0)], [0.016, 0.016, 0.018, 0.018, 0.016], 8), r)

    if not tuba:  # 4e piston sur le côté, actionné de la main gauche
        xq, zq = xp + 0.078, 0.052
        piston(xq, zq, 0.165, 0.285, 0.0162, 0.028, 1.35)
        entretoise(V(xq, 0.262, zq), 0.0162, V(xp, 0.262, 0), ray(0.262 - y_bas), 0.0034, perle=False)
        entretoise(V(xq, 0.185, zq), 0.0162, V(xp, 0.185, 0), ray(0.185 - y_bas), 0.0034, perle=False)
        tuyau(trace([V(xv[0] + 0.012, 0.372, zv), V(xq + 0.034, 0.372, zv), V(xq + 0.034, 0.250, zq), V(xq + 0.010, 0.250, zq)], [0.020, 0.018], 9), r)
        tuyau(trace([V(xv[0] + 0.012, 0.330, zv), V(xq - 0.026, 0.330, zv + 0.004), V(xq - 0.026, 0.215, zv + 0.004), V(xq - 0.026, 0.215, zq), V(xq - 0.004, 0.215, zq)], [0.018, 0.014, 0.014], 9), r)
        for q in (-1, 1):
            tuyau(trace([V(xq + q * 0.0118, 0.196, zq + 0.008), V(xq + q * 0.0118, 0.196, zq + 0.032), V(xq + q * 0.0118, 0.166, zq + 0.032)], 0.0125, 8), r * 0.93)
        b = coulisse(V(xq - 0.0118, 0.170, zq + 0.032), V(0, -1, 0.0), V(0.0236, 0, 0), 0.095, r * 0.93, 1, 0.5)
        cylindre('cles', b, b - Y * 0.007, 0.0024, 12)
        boule('cles', b - Y * 0.0085, 0.0042)
    # anneau de pouce
    tore('cles', V(xv[0] + 0.030, 0.395, zv + 0.020), Y, 0.0135, 0.0023, 34, 8)
    cylindre('cles', V(xv[0] + 0.010, 0.395, zv + 0.010), V(xv[0] + 0.020, 0.395, zv + 0.016), 0.0026, 10)


# =====================================================================
#  COR D'HARMONIE (double)
# =====================================================================
def cor():
    X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)

    def cercle(R, a0, a1, z0=0.0, z1=None, n=40):
        z1 = z0 if z1 is None else z1
        return [V(R * math.cos(a), R * math.sin(a), z0 + (z1 - z0) * k / (n - 1)) for k, a in enumerate(np.radians(np.linspace(a0, a1, n)))]
    # grande branche conique : un tour complet qui s'élargit jusqu'au pavillon
    R = 0.140
    c = cercle(R, -20, 260, 0.004, 0.0, 84)
    m = len(c)
    rs = 0.0074 + 0.0165 * np.linspace(0, 1, m) ** 2.0
    tube('laiton', c, rs, 36)
    fin, T = c[-1], unit(c[-1] - c[-2])
    ray, surf = pavillon(fin, T, 0.236, rs[-1], 0.152, 0.84, ep=0.0009, bord=0.0024, haut=Z, n=96)
    P = fin + T * 0.012
    tour('cles', [(ray(0.004) - 0.0005, -0.008), (ray(0.004) + 0.0020, -0.0075), (ray(0.02) + 0.0022, 0.0075), (ray(0.02) - 0.0005, 0.008)], P, T, 48)
    # bague du pavillon dévissable
    xb = 0.158
    tour('cles', [(ray(xb) - 0.0006, xb - 0.0050), (ray(xb) + 0.0022, xb - 0.0046), (ray(xb + 0.004) + 0.0026, xb + 0.0046), (ray(xb + 0.005) - 0.0006, xb + 0.0050)], fin, T, 80)
    logo_tour(surf, 0.108, math.radians(10), 0.052)

    # branche d'embouchure : rejoint le cercle par l'extérieur puis plonge vers les cylindres
    Rl = 0.1605
    arc = cercle(Rl, 132, 22, 0.012, 0.016, 34)
    d = unit(arc[0] - arc[1])
    d = unit(V(d[0], d[1], 0))
    ligne = [arc[0] + d * q for q in (0.150, 0.110, 0.070, 0.035)] + arc
    ligne += trace([arc[-1], V(0.1642, 0.022, 0.018), V(0.060, 0.022, 0.018)], 0.024, 12)[1:]
    tuyau(ligne, np.linspace(0.0046, 0.0064, len(ligne)), n=22)
    o = ligne[0]
    tour('cles', [(0.0046, -0.030), (0.0060, -0.028), (0.0066, -0.004), (0.0074, -0.003), (0.0074, 0.003), (0.0048, 0.004)], o, d, 28)
    embouchure(o + d * 0.003, d, 0.98)
    for a in (118, 78, 40):
        n = V(math.cos(math.radians(a)), math.sin(math.radians(a)), 0)
        entretoise(n * Rl + Z * 0.013, 0.0052, n * R, 0.0100, 0.0019, perle=False)

    # quatre cylindres rotatifs en ligne
    r = 0.0060
    xc = [0.050, 0.006, -0.038, -0.082]
    yc, zc, Rc = 0.016, 0.008, 0.0175
    for i, x in enumerate(xc):
        o = V(x, yc, zc)
        tour('laiton', [(Rc, -0.021), (Rc, 0.021)], o, Z, 40)
        for q in (-1, 1):
            tour('cles', [(Rc - 0.0005, 0.0195), (Rc + 0.0016, 0.0200), (Rc + 0.0016, 0.0238), (Rc - 0.0010, 0.0250), (Rc * 0.80, 0.0252), (Rc * 0.76, 0.0244), (Rc * 0.30, 0.0246), (Rc * 0.28, 0.0268), (0.0004, 0.0270)], o, Z * q, 40)
        # butée et bras du rotor
        cylindre('acier', o + Z * 0.026, o + Z * 0.0315, 0.0030, 14)
        dirb = unit(V(-0.35, 1, 0))
        tube('cles', [o + Z * 0.0305, o + Z * 0.0305 + dirb * 0.0125], 1, 10, haut=Z, plat=(0.0052, 0.0020))
        tour('acier', [(0.0024, 0), (0.0024, 0.0030), (0.0014, 0.0036)], o + Z * 0.0305 + dirb * 0.0120, Z, 14)
        for q in (-0.0062, 0.0062):
            tour('ebonite', [(0.0022, 0), (0.0022, 0.0042)], o + Z * 0.0250 + V(q, -0.0100, 0), Z, 12)
        # tringles et palettes
        if i > 0:
            a = o + Z * 0.0320 + dirb * 0.0120
            b = V(-0.058 - 0.019 * (i - 1), 0.108 - 0.012 * (i - 1), 0.040)
            cylindre('acier', a, b, 0.0011, 10)
            boule('acier', b, 0.0024, 12)
            bout = b + V(-0.052, 0.036, 0.006)
            tube('cles', lisse([b, b + V(-0.018, 0.013, 0.005), b + V(-0.036, 0.026, 0.008), bout], 6), 1, 12, haut=Z, plat=(0.0050, 0.0022))
            plaque('cles', rectangle(0.0125, 0.0300, 0.0055, 5), bout + V(-0.006, 0.004, -0.0010), V(-0.25, -0.1, 1), V(-0.82, 0.57, 0), 0.0026, creux=0.0005)
    for a, b in zip(xc, xc[1:]):
        for z in (-0.006, 0.018):
            cylindre('laiton', V(a - 0.012, yc, z), V(b + 0.012, yc, z), r, 20)
    # axe commun des palettes
    p, q = V(-0.066, 0.118, 0.040), V(-0.112, 0.092, 0.040)
    cylindre('acier', p + (p - q) * 0.12, q - (p - q) * 0.12, 0.0024, 12)
    for u in (0, 1):
        o = p + (q - p) * u
        n = unit(V(o[0], o[1], 0))
        cylindre('cles', o, n * R + Z * 0.012, 0.0024, 12)
        boule('cles', o, 0.0038)
    # crochet du petit doigt
    n = V(math.cos(math.radians(166)), math.sin(math.radians(166)), 0)
    p = n * (R + 0.010) + Z * 0.004
    tube('cles', lisse([p, p + n * 0.012 + Z * 0.006, p + n * 0.020 + Z * 0.016 + Y * 0.004, p + n * 0.012 + Z * 0.026 + Y * 0.010], 6), 1, 12, haut=Y, plat=(0.0070, 0.0026))

    # coulisses des cylindres : côté fa (dessus) et côté si bémol (dessous)
    for x, haut_, bas in ((0.006, 0.040, 0.034), (-0.038, 0.030, 0.062), (-0.082, 0.0, 0.050)):
        if haut_:
            b = coulisse(V(x - 0.0095, yc + 0.0125, 0.018), Y, V(0.019, 0, 0), haut_ + 0.024, r * 0.96, 1, 0.45)
            boule('cles', b + Y * 0.002, 0.0028)
        b = coulisse(V(x - 0.0095, yc - 0.0125, 0.018), -Y, V(0.019, 0, 0), bas, r * 0.96, 1, 0.45)
        boule('cles', b - Y * 0.002, 0.0028)
        coulisse(V(x - 0.0095, yc - 0.0125, -0.007), -Y, V(0.019, 0, 0), max(0.03, bas - 0.018), r * 0.96, 1, 0.5)
    # grandes boucles intérieures, qui suivent le cercle
    c1 = trace([V(0.050, yc - 0.012, 0.018), V(0.050, -0.112, 0.0175)] + cercle(0.1165, -84, -188, 0.016, 0.014, 26), [0.030] + [0.02] * 25, 9)
    c1 = c1[:-1] + lisse([c1[-1], V(-0.108, 0.030, 0.016), V(-0.094, 0.016, 0.016)], 9)
    tuyau(c1, r)
    c2 = lisse([V(0.066, 0.018, -0.010), V(0.084, 0.020, -0.010), V(0.099, 0.030, -0.010), V(0.106, 0.044, -0.008)] + cercle(0.1190, 32, 150, -0.006, -0.006, 14) + [V(-0.112, 0.030, -0.006), V(-0.094, 0.018, -0.006)], 9)
    tuyau(c2, r)
    # liaison des cylindres au départ de la grande branche, avec la coulisse d'accord
    dep = c[0]
    c3 = lisse([V(0.050, yc + 0.012, 0.0), V(0.051, 0.050, 0.0), V(0.058, 0.070, 0.0), V(0.074, 0.076, 0.0), V(0.088, 0.064, 0.001), V(0.092, 0.040, 0.002), V(0.093, 0.000, 0.003), V(0.093, -0.050, 0.004),
                V(0.0935, -0.074, 0.004), V(0.1000, -0.0865, 0.004), V(0.1100, -0.0845, 0.004)] + cercle(R, -33, -20, 0.004, 0.004, 5), 12)
    tuyau(c3, np.linspace(r, rs[0], len(c3)))
    for q in (V(0.092, 0.036, 0.0025), V(0.093, -0.030, 0.0035)):
        i = min(range(1, len(c3) - 1), key=lambda k: np.linalg.norm(c3[k] - q))
        virole(c3[i], c3[i + 1] - c3[i - 1], 0.0064, 0.009)
    for a, R2, z in ((-110, 0.1165, 0.0155), (-150, 0.1165, 0.0148), (60, 0.1190, -0.006), (120, 0.1190, -0.006)):
        n = V(math.cos(math.radians(a)), math.sin(math.radians(a)), 0)
        i = min(range(m), key=lambda k: np.linalg.norm(c[k] - n * R))
        entretoise(n * R2 + Z * z, r, n * R, rs[i], 0.0019, perle=False)


INSTRUMENTS = {'trompette': trompette, 'bugle': bugle, 'trombone': trombone, 'cor': cor,
               'euphonium': lambda: grand_cuivre(False), 'tuba': lambda: grand_cuivre(True)}

if __name__ == '__main__':
    nom = sys.argv[1]
    INSTRUMENTS[nom]()
    exporte(os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(MODELES, nom + '.glb'))

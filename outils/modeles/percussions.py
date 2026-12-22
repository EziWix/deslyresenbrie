"""Percussions modélisées par code avec Blender (bpy), exportées en .glb pour le site.

    python percussions.py batterie|timbales|xylophone|petites-percussions [sortie.glb]

Repère : mètres, sol à y = 0, le public (ou le joueur pour les claviers) vers +Z.
"""
import math
import os
import sys

import numpy as np

import atelier
from atelier import *  # noqa: F401,F403

X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)


# =====================================================================
#  Éléments communs
# =====================================================================
def couronne(mat, profil, o, axe, n=72, haut=None):
    """anneau tourné, ouvert au centre (tour() bouche les deux bouts)"""
    axe = unit(axe)
    u, w = base(axe, haut)
    an = np.arange(n) * TAU / n
    c = np.outer(np.cos(an), u) + np.outer(np.sin(an), w)
    anneaux(mat, [np.asarray(o) + axe * h + c * r for r, h in profil], True)


def boite(mat, c, l, h, p, r=0.004, normale=Z, haut=Y, biseau=0.0015):
    """bloc aux arêtes adoucies, centré en c : l x h de face, p de profondeur le long de normale"""
    n = unit(normale)
    plaque(mat, rectangle(l, h, min(r, l * 0.45, h * 0.45)), np.asarray(c) - n * p / 2, n, haut, p, min(biseau, p * 0.4))


def papillon(o, axe, k=1.0, mat='acier'):
    """écrou papillon"""
    axe = unit(axe)
    u, w = base(axe)
    tour(mat, [(0.006 * k, 0), (0.007 * k, 0.002 * k), (0.006 * k, 0.010 * k), (0.003 * k, 0.012 * k)], o, axe, 18)
    for q in (-1, 1):
        tube(mat, lisse([o + axe * 0.004 * k, o + axe * 0.010 * k + u * q * 0.010 * k, o + axe * 0.014 * k + u * q * 0.018 * k], 4), 1, 8, haut=w, plat=(0.009 * k, 0.004 * k))


def pied_caoutchouc(o, d, r=0.012):
    tour('noir', [(r * 0.7, -0.028), (r, -0.024), (r * 1.15, -0.004), (r * 0.9, 0.004), (0.001, 0.005)], o, d, 18)


def trepied(o, haut_, ecart, rot=0.0, bas=0.07, r=0.0085):
    """trépied à doubles branches ; o = point au sol"""
    o = np.asarray(o, dtype=float)
    for h in (haut_, bas + 0.03):
        tour('acier', [(0.013, -0.016), (0.019, -0.013), (0.019, 0.013), (0.013, 0.016)], o + Y * h, Y, 24)
    for i in range(3):
        a = math.radians(rot + 120 * i)
        d = V(math.cos(a), 0, math.sin(a))
        t = np.cross(Y, d)
        A, B = o + Y * haut_ + d * 0.018, o + d * ecart + Y * 0.014
        for q in (-1, 1):
            tube('acier', [A + t * q * 0.007, B + t * q * 0.007], 1, 8, haut=t, plat=(r * 1.7, 0.0030))
        M = A + (B - A) * 0.52
        C = o + Y * (bas + 0.03) + d * 0.018
        for q in (-1, 1):
            tube('acier', [C + t * q * 0.0035, M + t * q * 0.0035], 1, 8, haut=t, plat=(r * 1.5, 0.0026))
        cylindre('acier', M - t * 0.012, M + t * 0.012, 0.0032, 10)
        pied_caoutchouc(B + unit(B - A) * 0.010, unit(B - A))


def mat_vertical(o, h, ecart=0.26, rot=0.0, etages=((0.0125, 0.50), (0.0095, 1.0)), hub=0.36):
    """pied télescopique : etages = (rayon, fraction de la hauteur)"""
    o = np.asarray(o, dtype=float)
    trepied(o, hub, ecart, rot)
    b = 0.055
    for i, (r, f) in enumerate(etages):
        t = h * f
        cylindre('acier', o + Y * b, o + Y * t, r, 20)
        if i < len(etages) - 1:
            tour('acier', [(r, -0.022), (r + 0.006, -0.018), (r + 0.006, 0.004), (r + 0.002, 0.010)], o + Y * t, Y, 24)
            tour('noir', [(r + 0.001, 0.004), (r + 0.004, 0.006), (r + 0.003, 0.014), (r * 0.8, 0.016)], o + Y * t, Y, 24)
            papillon(o + Y * (t - 0.008) + X * (r + 0.005), X)
        b = t - 0.01
    return o + Y * h


def cymbale(o, axe, R, cloche=0.24, creux=0.10, ecrou=True, n=80):
    """cymbale en bronze, avec les fins sillons du tournage"""
    axe = unit(axe)
    rc = R * cloche

    def z(r):
        if r < rc:
            return R * creux * 0.62 + R * 0.075 * math.sqrt(max(0, 1 - (r / rc) ** 2.4))
        t = (r - rc) / (R - rc)
        return R * creux * 0.62 * (1 - t ** 1.25)
    rs = np.concatenate([np.linspace(0.006, rc, 9), np.linspace(rc, R, 34)[1:]])
    s = [(r, z(r) + (0.00042 if i % 2 else 0) * (r > rc) * (i < len(rs) - 1)) for i, r in enumerate(rs)]
    tour('bronze', s + [(R + 0.0004, -0.0006), (R - 0.0006, -0.0014)] + [(r, h - 0.0016) for r, h in s[::-3]], o, axe, n)
    if ecrou:
        h = z(0)
        tour('feutre_blanc', [(0.017, h - 0.001), (0.019, h + 0.002), (0.019, h + 0.009), (0.016, h + 0.011)], o, axe, 24)
        tour('noir', [(0.019, h - 0.018), (0.020, h - 0.004), (0.012, h - 0.002)], o, axe, 24)
        cylindre('acier', np.asarray(o) + axe * (h - 0.04), np.asarray(o) + axe * (h + 0.036), 0.0038, 12)
        papillon(np.asarray(o) + axe * (h + 0.011), axe, 1.2)


def tambour(o, axe, R, H, n, mat='laque', haut=None, faces=(1, 0), bois=False, coquille=0.052, phase=0.5):
    """fût cylindrique centré en o : peaux, cercles, coquilles et tirants ; faces = extrémités (1 dessus, 0 dessous)"""
    axe = unit(axe)
    u, w = base(axe, haut)
    o = np.asarray(o, dtype=float)
    b = o - axe * H / 2
    tour(mat, [(R - 0.004, 0), (R, 0.003), (R, H - 0.003), (R - 0.004, H)], b, axe, 72)
    for f in faces:
        s = 1 if f else -1
        e = o + axe * s * H / 2
        d = axe * s
        tour('peau', [(R + 0.0030, -0.010), (R + 0.0032, 0.002), (R - 0.004, 0.0060), (R * 0.6, 0.0066), (0.0005, 0.0066)], e, d, 72)
        if bois:
            tour('laque', [(R + 0.002, -0.020), (R + 0.013, -0.019), (R + 0.0135, 0.018), (R + 0.011, 0.020), (R + 0.003, 0.020), (R + 0.002, 0.004)], e, d, 80)
            for h in (-0.014, 0.013):
                couronne('acier', [(R + 0.0128, h - 0.002), (R + 0.0142, h - 0.0012), (R + 0.0142, h + 0.0012), (R + 0.0128, h + 0.002)], e, d, 80)
        else:
            tour('acier', [(R + 0.0035, -0.014), (R + 0.0100, -0.0145), (R + 0.0105, -0.0125), (R + 0.0060, -0.0105), (R + 0.0052, 0.010), (R + 0.0090, 0.0125), (R + 0.0085, 0.0145), (R + 0.0030, 0.0140), (R + 0.0028, 0.004)], e, d, 80)
        for i in range(n):
            a = TAU * (i + phase) / n
            k = u * math.cos(a) + w * math.sin(a)
            t = np.cross(axe, k)
            l = min(coquille, H * 0.42)
            c = e - d * (H * 0.5 if H < 0.16 else 0.030 + l) + k * (R - 0.0015)
            # coquille arrondie
            if not (H < 0.16 and s < 0 and len(faces) == 2):
                plaque('acier', rectangle(0.018, l, 0.007, 4), c, k, axe, 0.014, 0.0045)
            q = c + k * 0.0125 if not bois else c + k * 0.0150
            fin = e + d * 0.018 + k * (R + 0.0115 if not bois else R + 0.0135)
            deb = c + k * 0.0130
            dd = deb + d * (l / 2 - 0.004) + k * ((R + (0.0115 if not bois else 0.0135)) - (R - 0.0015 + 0.0130))
            cylindre('acier', dd - d * 0.006, dd + d * 0.012, 0.0052, 12)
            cylindre('acier', dd, fin, 0.0030, 10)
            if bois:
                # griffe et vis papillon
                tube('acier', [fin - d * 0.026 + k * 0.004, fin + d * 0.004 + k * 0.004, fin + d * 0.007 - k * 0.004, fin + d * 0.007 - k * 0.018], 1, 8, haut=k, plat=(0.022, 0.0040))
                tube('acier', [fin + d * 0.012 - t * 0.022, fin + d * 0.012 + t * 0.022], 0.0042, 10)
                cylindre('acier', fin + d * 0.002, fin + d * 0.012, 0.0045, 10)
            else:
                tour('acier', [(0.0070, -0.0065), (0.0070, -0.0040), (0.0040, -0.0030), (0.0040, 0.0045), (0.0032, 0.0052)], fin, d, 14)
    return u, w


def baguette(a, b, r=0.0072, mat='erable', olive=True):
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    L = np.linalg.norm(b - a)
    p = [(r * 0.7, 0), (r, 0.003), (r, L * 0.72), (r * 0.52, L * 0.955)]
    if olive:
        p += [(r * 0.50, L * 0.962), (r * 0.78, L * 0.975), (r * 0.74, L * 0.992), (r * 0.3, L)]
    tour(mat, p, a, b - a, 14)


def mailloche(a, b, rt, mat, r=0.0045, k=1.0, manche='erable'):
    """manche de a vers b, tête ronde (rt) aplatie d'un facteur k"""
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    d = unit(b - a)
    tour(manche, [(r * 0.8, 0), (r * 1.25, 0.004), (r * 1.2, 0.09), (r, 0.12), (r * 0.85, np.linalg.norm(b - a))], a, d, 14)
    tour(mat, [(rt * math.sin(math.pi * i / 14) ** 0.85, -rt * k * math.cos(math.pi * i / 14)) for i in range(15)], b, d, 30)


def texte_arc(txt, taille, R, centre, ang0, o, u, v, n, mat, ep=0.0008):
    """texte sur un arc de cercle, extrudé (police intégrée de Blender) ; ang0 = milieu de l'arc, en degrés"""
    import bpy
    L = []
    for c in txt:
        if c == ' ':
            L.append((None, taille * 0.34))
            continue
        cu = bpy.data.curves.new('t', 'FONT')
        cu.body, cu.size, cu.extrude, cu.resolution_u = c, taille, ep / 2, 3
        cu.offset = taille * 0.018
        ob = bpy.data.objects.new('t', cu)
        bpy.context.scene.collection.objects.link(ob)
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        vs = np.array([tuple(q.co) for q in bm.verts])
        fs = [tuple(q.index for q in f.verts) for f in bm.faces]
        bm.free()
        x0, x1 = vs[:, 0].min(), vs[:, 0].max()
        vs[:, 0] -= (x0 + x1) / 2
        L.append(((vs, fs), x1 - x0 + taille * 0.13))
        bpy.data.objects.remove(ob)
    tot = sum(l for _, l in L)
    s = -tot / 2
    for g, l in L:
        a = math.radians(ang0) - (s + l / 2) / R
        s += l
        if g is None:
            continue
        er = u * math.cos(a) + v * math.sin(a)
        et = u * math.sin(a) - v * math.cos(a)
        vs, fs = g
        ajoute(mat, [o + er * (R + y) + et * x + n * (z + ep / 2) for x, y, z in vs], fs)


def roulette(o, r=0.032):
    """roulette pivotante, o = point d'attache au-dessus du sol"""
    o = np.asarray(o, dtype=float)
    c = V(o[0] + 0.012, r, o[2])
    cylindre('acier', V(o[0], r * 1.9, o[2]), o, 0.008, 14)
    for q in (-1, 1):
        tour('noir', [(r * 0.5, 0), (r * 0.95, 0.001), (r, 0.004), (r, 0.010), (r * 0.95, 0.013), (r * 0.5, 0.014)], c + Z * q * 0.002, Z * q, 28)
        tour('acier', [(r * 0.45, 0.012), (r * 0.45, 0.0155), (r * 0.2, 0.017), (0.0005, 0.017)], c + Z * q * 0.002, Z * q, 20)
    tube('acier', lisse([V(o[0], r * 2.05, o[2]), c + Y * r * 1.15 + X * r * 0.5, c + X * r * 1.05 + Y * r * 0.3], 4), 1, 8, haut=X, plat=(0.034, 0.004))


# =====================================================================
#  BATTERIE
# =====================================================================
def batterie():
    # grosse caisse
    G, Rg, Hg = V(0, 0.315, 0.02), 0.280, 0.40
    tambour(G, Z, Rg, Hg, 8, haut=Y, faces=(1, 0), bois=True, coquille=0.07)
    f = G + Z * (Hg / 2 + 0.0069)
    lyre(lambda x, y: f + X * x * 0.0062 + Y * (y * 0.0062 - 0.004), 6.6, 'laque')
    texte_arc('DES LYRES', 0.056, 0.176, None, 90, f, X, Y, Z, 'noir')
    # « EN BRIE » en bas, lisible à l'endroit
    texte_bas('EN BRIE', 0.056, 0.218, f, 'noir')
    couronne('laque', [(0.252, 0), (0.252, 0.0005), (0.246, 0.0005), (0.246, 0)], f, Z, 80)
    for q in (-1, 1):  # ergots
        a = G + V(q * 0.262, -0.085, 0.12)
        b = V(q * 0.40, 0.012, 0.26)
        cylindre('acier', a, b, 0.0075, 16)
        tour('acier', [(0.020, -0.004), (0.020, 0.008), (0.012, 0.018), (0.009, 0.026)], a - unit(b - a) * 0.004, b - a, 24)
        pied_caoutchouc(b, b - a, 0.012)
    # pédale et batte
    zp = -0.215
    boite('acier', V(0, 0.012, zp - 0.17), 0.095, 0.30, 0.008, 0.012, Y, Z)
    boite('acier', V(0, 0.062, zp - 0.17), 0.080, 0.27, 0.007, 0.030, unit(V(0, 1, -0.30)), Z)
    for q in (-1, 1):
        cylindre('acier', V(q * 0.052, 0.010, zp - 0.035), V(q * 0.052, 0.225, zp - 0.035), 0.0075, 14)
    cylindre('acier', V(-0.062, 0.222, zp - 0.035), V(0.062, 0.222, zp - 0.035), 0.0070, 14)
    cylindre('acier', V(0, 0.222, zp - 0.035), V(0, 0.345, zp - 0.075), 0.0035, 10)
    tour('feutre_blanc', [(0.012, -0.022), (0.024, -0.018), (0.026, 0), (0.024, 0.018), (0.012, 0.022)], V(0, 0.355, zp - 0.078), Z, 26)
    tube('acier', [V(0, 0.222, zp - 0.024), V(0, 0.100, zp - 0.040)], 1, 8, haut=Z, plat=(0.014, 0.004))

    # toms sur leur support
    S = V(0, G[1] + Rg, 0.02)
    boite('acier', S + Y * 0.008, 0.075, 0.060, 0.018, 0.010, Y, Z, 0.003)
    cylindre('acier', S, S + Y * 0.165, 0.013, 22)
    boite('acier', S + Y * 0.160, 0.052, 0.040, 0.038, 0.012, Z, Y, 0.004)
    for x, y, R, H, n in ((-0.172, 0.815, 0.152, 0.205, 6), (0.158, 0.810, 0.128, 0.180, 6)):
        q = -1 if x < 0 else 1
        c = V(x * 1.02, y, -0.005)
        ax = unit(V(-q * 0.16, 1, -0.24))
        tambour(c, ax, R, H, n, haut=Z, coquille=0.045)
        p = c + unit(V(-q, -0.1, 0.1)) * (R + 0.004) - ax * 0.02
        cylindre('acier', S + Y * 0.158, p, 0.0070, 16)
        plaque('acier', rectangle(0.050, 0.060, 0.010), p - unit(p - c) * 0.008, unit(p - c), ax, 0.014, 0.003)

    # tom basse sur trois pieds
    c = V(-0.505, 0.375, -0.200)
    tambour(c, Y, 0.196, 0.38, 8, haut=Z, coquille=0.06)
    for i in range(3):
        a = math.radians(90 + 120 * i + 22)
        k = V(math.cos(a), 0, math.sin(a))
        h = c + k * 0.212
        plaque('acier', rectangle(0.040, 0.055, 0.008), c + k * 0.194 + Y * 0.01, k, Y, 0.026, 0.004)
        q = h + k * 0.002
        cylindre('acier', V(q[0], 0.62, q[2]) - Y * 0.10, V(q[0], 0.14, q[2]), 0.0055, 12)
        tube('acier', lisse([V(q[0], 0.15, q[2]), V(q[0], 0.10, q[2]), V(q[0], 0.05, q[2]) + k * 0.018, V(q[0], 0.014, q[2]) + k * 0.018], 6), 0.0055, 12)
        pied_caoutchouc(V(q[0], 0.012, q[2]) + k * 0.018, -Y, 0.011)
        papillon(c + k * 0.220 + Y * 0.01, k, 0.9)

    # caisse claire et son pied
    c = V(0.400, 0.640, -0.330)
    tambour(c, unit(V(-0.05, 1, -0.05)), 0.178, 0.140, 10, haut=Z, coquille=0.050)
    boite('acier', c + V(0.10, -0.005, 0.152), 0.030, 0.060, 0.016, 0.006, unit(V(0.55, 0, 0.84)), Y, 0.003)
    P = V(0.400, 0, -0.330)
    trepied(P, 0.28, 0.24, 20)
    cylindre('acier', P + Y * 0.05, P + Y * 0.44, 0.0125, 20)
    tour('acier', [(0.013, -0.02), (0.022, -0.016), (0.022, 0.016), (0.013, 0.02)], P + Y * 0.44, Y, 24)
    for i in range(3):
        a = math.radians(50 + 120 * i)
        k = V(math.cos(a), 0, math.sin(a))
        tube('acier', lisse([P + Y * 0.445 + k * 0.012, P + Y * 0.480 + k * 0.10, P + Y * 0.545 + k * 0.186], 5), 1, 8, haut=np.cross(Y, k), plat=(0.014, 0.010))
        tube('noir', lisse([P + Y * 0.535 + k * 0.170, P + Y * 0.548 + k * 0.193, P + Y * 0.575 + k * 0.198, P + Y * 0.582 + k * 0.190], 4), 0.0095, 12)
    h = 0.640 + 0.070 + 0.022
    baguette(V(0.545, h + 0.002, -0.215), V(0.250, h + 0.006, -0.405))
    baguette(V(0.575, h + 0.002, -0.285), V(0.262, h + 0.008, -0.340))

    # charleston
    P = V(0.720, 0, -0.180)
    mat_vertical(P, 0.86, 0.25, 75, ((0.0125, 0.62), (0.0080, 1.0)), 0.30)
    cymbale(P + Y * 0.862, -Y, 0.178, ecrou=False)
    cymbale(P + Y * 0.880, Y, 0.178, ecrou=False)
    cylindre('acier', P + Y * 0.85, P + Y * 1.06, 0.0036, 12)
    tour('acier', [(0.006, 0), (0.012, 0.002), (0.012, 0.016), (0.008, 0.020), (0.008, 0.044), (0.005, 0.047)], P + Y * 0.915, Y, 24)
    tour('feutre_blanc', [(0.016, 0), (0.018, 0.002), (0.018, 0.010), (0.014, 0.012)], P + Y * 0.905, Y, 22)
    papillon(P + Y * 0.945 + X * 0.007, X, 0.9)
    d = unit(V(-0.35, 0, -1))
    boite('acier', P + d * 0.14 + Y * 0.050, 0.075, 0.25, 0.007, 0.028, unit(V(0, 1, 0) + d * 0.28), d)
    boite('acier', P + d * 0.12 + Y * 0.010, 0.050, 0.22, 0.006, 0.008, Y, d)

    # cymbales sur pied
    for (x, z), hh, R, ax, rot in (((0.560, 0.150), 1.27, 0.216, V(-0.16, 1, 0.12), 40), ((-0.640, 0.060), 1.12, 0.254, V(0.20, 1, 0.10), 100)):
        t = mat_vertical(V(x, 0, z), hh, 0.27, rot, ((0.0135, 0.42), (0.0110, 0.74), (0.0085, 1.0)), 0.38)
        ax = unit(ax)
        tour('acier', [(0.006, -0.016), (0.014, -0.012), (0.014, 0.012), (0.006, 0.016)], t, X, 22)
        papillon(t + X * 0.014, X)
        cylindre('acier', t, t + ax * 0.050, 0.0065, 14)
        cymbale(t + ax * 0.040, ax, R, 0.22)

    # siège
    P = V(-0.02, 0, -0.80)
    trepied(P, 0.26, 0.24, 90)
    cylindre('acier', P + Y * 0.06, P + Y * 0.44, 0.015, 20)
    tour('noir', [(0.05, 0), (0.150, 0.004), (0.166, 0.020), (0.168, 0.052), (0.158, 0.072), (0.120, 0.080), (0.001, 0.078)], P + Y * 0.44, Y, 60)
    tore('laque', P + Y * 0.4605, Y, 0.1675, 0.0035, 64, 8)


def texte_bas(txt, taille, R, o, mat):
    """texte sous le motif, courbé vers le haut (lisible à l'endroit)"""
    # même arc, vu depuis le bas : chaque lettre pointe vers le centre
    avant = {k: (len(v[0]), len(v[1])) for k, v in PIECES.items()}
    texte_arc(txt, taille, R, None, 90, V(0, 0, 0), X, Y, Z, mat)
    vs, fs = PIECES[mat]
    i0 = avant.get(mat, (0, 0))[0]
    for i in range(i0, len(vs)):
        x, y, z = vs[i]
        r, a = math.hypot(x, y), math.atan2(x, y)
        r2 = 2 * R - r + taille * 0.0
        a2 = a
        vs[i] = tuple(np.asarray(o) + X * r2 * math.sin(a2) - Y * r2 * math.cos(a2) + Z * z)


# =====================================================================
#  TIMBALES
# =====================================================================
def timbale(c, R, D, y, rot, note):
    """une timbale à pédale : c = centre au sol, y = hauteur de la peau"""
    o = V(c[0], y, c[1])
    ts = np.linspace(0, math.pi / 2, 30)
    prof = [(R * math.cos(t) ** 0.72 if t < math.pi / 2 - 1e-6 else 0.0005, -0.016 - D * math.sin(t) ** 1.12) for t in ts]
    tour('cuivre', [(R - 0.004, -0.006), (R, -0.008)] + prof, o, Y, 88)
    tour('acier', [(R - 0.002, -0.034), (R + 0.011, -0.033), (R + 0.012, -0.020), (R + 0.002, -0.017)], o, Y, 88)
    tour('peau', [(R + 0.016, -0.012), (R + 0.017, -0.002), (R + 0.006, 0.0035), (R - 0.006, 0.004), (R * 0.5, 0.004), (0.0005, 0.004)], o, Y, 88)
    tour('acier', [(R + 0.014, -0.016), (R + 0.026, -0.016), (R + 0.027, -0.013), (R + 0.027, 0.005), (R + 0.025, 0.008), (R + 0.016, 0.008), (R + 0.015, 0.002)], o, Y, 88)
    # vis d'accord
    for i in range(8):
        a = TAU * (i + 0.5) / 8 + rot
        k = V(math.cos(a), 0, math.sin(a))
        t = np.cross(Y, k)
        p = o + k * (R + 0.034)
        boite('acier', o + k * (R + 0.028) - Y * 0.004, 0.030, 0.012, 0.026, 0.004, k, Y, 0.002)
        cylindre('acier', p + Y * 0.022, p - Y * 0.098, 0.0042, 12)
        tour('acier', [(0.0042, 0), (0.0085, 0.001), (0.0085, 0.007), (0.0050, 0.009), (0.0050, 0.018), (0.0040, 0.019)], p + Y * 0.002, Y, 18)
        plaque('acier', rectangle(0.026, 0.044, 0.008), o + k * (R * 0.985) - Y * 0.082, k, Y, 0.040, 0.005)
        tour('acier', [(0.0042, -0.012), (0.0085, -0.010), (0.0085, 0.006), (0.0042, 0.010)], p - Y * 0.092, Y, 18)
    # berceau : quatre bras jusqu'au socle
    bas = 0.135
    rb = R * 0.56
    for i in range(4):
        a = TAU * (i + 0.5) / 4 + rot
        k = V(math.cos(a), 0, math.sin(a))
        s = np.cross(Y, k)
        tube('acier', lisse([o + k * (R + 0.018) - Y * 0.028, o + k * (R + 0.020) - Y * 0.12, V(c[0], y - 0.30, c[1]) + k * (R * 0.94), V(c[0], bas + 0.12, c[1]) + k * (rb + 0.05), V(c[0], bas, c[1]) + k * rb], 8), 1, 10, haut=s, plat=(0.026, 0.017))
        roulette(V(c[0], bas - 0.008, c[1]) + k * (rb + 0.004), 0.034)
    C = V(c[0], bas, c[1])
    couronne('acier', [(rb - 0.018, -0.012), (rb + 0.014, -0.014), (rb + 0.020, -0.006), (rb + 0.018, 0.012), (rb - 0.014, 0.014), (rb - 0.022, 0.004)], C, Y, 72)
    for i in range(4):
        a = TAU * i / 4 + rot + TAU / 8
        k = V(math.cos(a), 0, math.sin(a))
        tube('acier', [C + k * 0.03, C + k * rb], 1, 8, haut=Y, plat=(0.024, 0.012))
    tour('acier', [(0.050, -0.020), (0.056, -0.012), (0.050, 0.020), (0.020, 0.034), (0.012, 0.036)], C, Y, 36)
    cylindre('acier', C + Y * 0.02, V(c[0], y - 0.02 - D, c[1]), 0.0085, 16)
    for i in range(4):  # tirage : petites tringles sous la cuve
        a = TAU * i / 4 + rot
        k = V(math.cos(a), 0, math.sin(a))
        cylindre('acier', C + k * 0.045 + Y * 0.012, V(c[0], y - 0.002 - D * 0.937, c[1]) + k * R * 0.44, 0.0032, 10)
    # pédale, vers le joueur
    n = unit(V(0, 1, 0.34))
    zf = c[1] + rb
    boite('acier', V(c[0], bas - 0.030, zf + 0.055), 0.060, 0.17, 0.020, 0.010, Y, Z, 0.004)
    boite('acier', V(c[0], bas - 0.006, zf + 0.120), 0.105, 0.255, 0.014, 0.024, n, Z, 0.004)
    boite('noir', V(c[0], bas + 0.003, zf + 0.120) + n * 0.002, 0.092, 0.235, 0.008, 0.020, n, Z, 0.002)
    for i in range(6):
        q = V(c[0], bas + 0.003, zf + 0.120) + unit(np.cross(X, n)) * (i - 2.5) * 0.034 + n * 0.0065
        cylindre('noir', q - X * 0.040, q + X * 0.040, 0.0028, 8)
    # indicateur de note
    a = math.radians(note)
    k = V(math.cos(a), 0, math.sin(a))
    s = np.cross(Y, k)
    p = o + k * (R + 0.050) + Y * 0.004
    cylindre('acier', o + k * (R + 0.020) - Y * 0.010, p, 0.0045, 12)
    tube('acier', lisse([p - s * 0.115 + k * -0.018 + Y * 0.012, p + Y * 0.020, p + s * 0.115 - k * 0.018 + Y * 0.012], 8), 1, 8, haut=Y, plat=(0.020, 0.006))
    for i in range(7):
        t = (i - 3) / 3
        boite('laque' if i == 3 else 'noir', p + s * t * 0.095 - k * 0.018 * t * t + Y * (0.0245 - 0.008 * t * t), 0.012, 0.012, 0.004, 0.002, Y, k, 0.001)
    # lyre gravée sur la cuve, côté public
    ry = lambda h: float(np.interp(-h, [-q[1] for q in prof], [q[0] for q in prof]))

    def g(x, yy):
        h = -0.150 + yy * 0.0040
        a = math.pi / 2 - x * 0.0040 / R
        r = ry(h) + 0.0002
        return o + V(math.cos(a) * r, h, math.sin(a) * r)
    lyre(g, 4.6)


def timbales():
    timbale((-0.375, 0.0), 0.352, 0.40, 0.830, 0.0, 128)
    timbale((0.385, 0.03), 0.318, 0.37, 0.845, 0.0, 52)
    # mailloches posées sur la grande
    for a, b in ((V(-0.60, 0.8420, 0.130), V(-0.300, 0.8560, -0.050)), (V(-0.52, 0.8420, 0.210), V(-0.220, 0.8560, 0.045))):
        mailloche(a, b, 0.021, 'feutre_blanc', 0.0055, 0.85)


# =====================================================================
#  XYLOPHONE (3 octaves et demie, fa à do)
# =====================================================================
def xylophone():
    pas, larg, ep = 0.0425, 0.0385, 0.021
    N = 26
    W = N * pas
    x0 = -W / 2
    haut_ = 0.870
    noms = 'FGABCDE'
    lon = lambda x: 0.400 - 0.255 * ((x - x0) / W) ** 0.85
    tub = lambda x: 0.055 + 0.330 * (1 - (x - x0) / W) ** 1.45

    def lame(x, z, y, L):
        # lame légèrement creusée dessous
        n = 12
        B = []
        for i in range(n + 1):
            t = i / n
            zz = z + (t - 0.5) * L
            c = 0.0045 * math.exp(-((t - 0.5) / 0.17) ** 2)
            e = 0.0022 if 0 < i < n else 0.0036
            w, h0, h1 = larg / 2 - (0 if 0 < i < n else 0.0014), y + c + (0 if 0 < i < n else 0.0014), y + ep - (0 if 0 < i < n else 0.0014)
            B.append(np.array([V(x - w + e, h0, zz), V(x + w - e, h0, zz), V(x + w, h0 + e, zz), V(x + w, h1 - e, zz), V(x + w - e, h1, zz), V(x - w + e, h1, zz), V(x - w, h1 - e, zz), V(x - w, h0 + e, zz)]))
        # bords arrondis aux deux bouts
        anneaux('palissandre', B)
        for q in (-1, 1):
            zz = z + q * L * 0.276
            tour('trou', [(0.0030, 0), (0.0030, 0.0004), (0.0002, 0.0005)], V(x, y + ep, zz), Y, 12)

    rangs = {0: [], 1: []}
    for i in range(N):
        x = x0 + (i + 0.5) * pas
        rangs[0].append(x)
        if noms[i % 7] in 'FGACD' and i < N - 1:
            rangs[1].append(x0 + (i + 1) * pas)
    zc = {0: lambda x: 0.012 + lon(x) / 2, 1: lambda x: 0.004 - lon(x) * 0.94 / 2}
    yl = {0: haut_, 1: haut_ + 0.026}
    for r in (0, 1):
        for x in rangs[r]:
            L = lon(x) * (1 if r == 0 else 0.94)
            lame(x, zc[r](x), yl[r], L)
            # tube résonateur
            R = 0.0172
            yt = yl[r] - 0.022
            l = tub(x)
            tour('laiton', [(R - 0.0015, -l), (R, -l + 0.002), (R, 0), (R - 0.0014, 0), (R - 0.0014, -0.03)], V(x, yt, zc[r](x)), Y, 28)
            tour('trou', [(R - 0.0016, -0.012), (R - 0.0016, -0.011), (0.0003, -0.0108)], V(x, yt, zc[r](x)), Y, 20)
            tour('cles', [(R, -l + 0.001), (R + 0.0012, -l + 0.0016), (R + 0.0012, -l + 0.010), (R, -l + 0.0106)], V(x, yt, zc[r](x)), Y, 28)
        # traverse qui tient les tubes
        a, b = x0 - 0.028, x0 + W + 0.028
        for s in (-1, 1):
            tube('cles', [V(a, yl[r] - 0.050, zc[r](x0) + s * 0.0185), V(b, yl[r] - 0.050, zc[r](x0 + W) + s * 0.0185)], 1, 8, haut=Y, plat=(0.0030, 0.020))
        # rails, cordelette et taquets
        for s in (-1, 1):
            k = 1 if r == 0 else 0.94
            P = lambda x: V(x, yl[r], zc[r](x) + s * lon(min(max(x, x0), x0 + W)) * k * 0.276)
            A, C = P(x0 + 0.001), P(x0 + W - 0.001)
            d = (C - A) / W
            xs = np.linspace(x0, x0 + W, 14)
            rail = [P(x) - Y * 0.013 for x in xs]
            rail = [rail[0] - (rail[1] - rail[0]) * 0.4] + rail + [rail[-1] + (rail[-1] - rail[-2]) * 0.4]
            tube('noir', rail, 1, 8, haut=Y, plat=(0.020, 0.020))
            cylindre('feutre', P(x0 - 0.0) - X * 0.022 + Y * 0.010, P(x0) + Y * 0.010, 0.0022, 8)
            for x in ([rangs[r][0] - pas / 2] + [(p + q) / 2 for p, q in zip(rangs[r], rangs[r][1:])] + [rangs[r][-1] + pas / 2]):
                p = P(x)
                cylindre('acier', p - Y * 0.006, p + Y * 0.0145, 0.0016, 8)
                tour('feutre', [(0.0021, 0), (0.0021, 0.003)], p + Y * 0.0125, Y, 10)
    # joues, pieds, entretoises
    for q, x in ((-1, x0 - 0.036), (1, x0 + W + 0.036)):
        L = lon(x0 if q < 0 else x0 + W)
        zf, zb = 0.012 + L + 0.022, 0.004 - L * 0.94 - 0.022
        zm, lz = (zf + zb) / 2, zf - zb
        boite('palissandre', V(x, haut_ - 0.030, zm), lz, 0.100, 0.024, 0.022, X * q, Y, 0.004)
        if q < 0:
            lyre(lambda a, b: V(x - 0.0122, haut_ - 0.030 + b * 0.0021, zm + a * 0.0021), 2.4, 'cles')
        else:
            lyre(lambda a, b: V(x + 0.0122, haut_ - 0.030 + b * 0.0021, zm - a * 0.0021), 2.4, 'cles')
        e = max(lz * 0.40, 0.165)
        for s in (-1, 1):
            z = zm + s * min(e, lz * 0.42)
            zs = zm + s * e
            boite('palissandre', V(x, haut_ - 0.10, z), 0.050, 0.10, 0.026, 0.008, X, Y, 0.004)
            tube('acier', [V(x, haut_ - 0.08, z), V(x, 0.24, zs), V(x, 0.115, zs)], 0.0150, 20)
            tour('noir', [(0.0150, -0.012), (0.0190, -0.010), (0.0190, 0.010), (0.0150, 0.012)], V(x, 0.42, z + (zs - z) * 0.72), Y, 24)
            roulette(V(x, 0.12, zs), 0.040)
        boite('palissandre', V(x, 0.180, zm), 2 * e, 0.050, 0.024, 0.010, X, Y, 0.004)
    a, b = x0 - 0.036, x0 + W + 0.036
    zm = lambda x: (0.016 + 0.06 * lon(x) / 2)
    cylindre('acier', V(a, 0.180, zm(x0)), V(b, 0.180, zm(x0 + W)), 0.0120, 20)
    # croisillon
    for u, v in (((a, 0.56), (0.0, 0.185)), ((b, 0.56), (0.0, 0.185))):
        cylindre('acier', V(u[0], u[1], zm(x0 if u[0] < 0 else x0 + W)), V(v[0], v[1], zm(0)), 0.0070, 14)
    for x in (a, b):
        L = lon(x0 if x < 0 else x0 + W)
        z = zm(x0 if x < 0 else x0 + W)
        boite('palissandre', V(x, 0.56, z), max(L * 1.55, 0.27), 0.040, 0.022, 0.010, X, Y, 0.004)
    # baguettes
    y = haut_ + ep + 0.004
    mailloche(V(-0.26, y + 0.004, 0.345), V(-0.06, y + 0.013, 0.060), 0.0135, 'feutre', 0.0042)
    mailloche(V(-0.15, y + 0.004, 0.335), V(0.05, y + 0.013, 0.055), 0.0135, 'feutre', 0.0042)


# =====================================================================
#  PETITES PERCUSSIONS
# =====================================================================
def conga(c, H, R, n=6):
    o = V(c[0], 0, c[1])
    prof = lambda t: float(np.interp(t, [0, 0.04, 0.30, 0.62, 0.80, 0.97, 1.0], [R * 0.80, R * 0.81, R * 1.02, R * 1.20, R * 1.16, R, R]))
    ts = np.linspace(0, 1, 40)
    k = np.array([prof(t) for t in ts])
    for _ in range(6):
        k[1:-1] = (k[:-2] + 2 * k[1:-1] + k[2:]) / 4
    f = lambda t: float(np.interp(t, ts, k))
    # douelles : fines rainures verticales
    N, m = 26 * 4, len(ts)
    B = []
    for t in ts:
        an = np.arange(N) * TAU / N
        r = f(t) * np.where(np.arange(N) % 4 == 0, 0.990, 1.0)
        B.append(np.stack([o[0] + np.cos(an) * r, np.full(N, 0.012 + t * (H - 0.012)), o[2] + np.sin(an) * r], 1))
    anneaux('laque', B)
    tour('noir', [(f(0) - 0.012, 0), (f(0) + 0.004, 0.001), (f(0) + 0.006, 0.014), (f(0.02), 0.022)], o, Y, 60)
    for t in (0.20, 0.52):
        h = 0.012 + t * (H - 0.012)
        tour('acier', [(f(t - 0.012) - 0.002, h - 0.011), (f(t - 0.012) + 0.0022, h - 0.010), (f(t + 0.012) + 0.0022, h + 0.010), (f(t + 0.012) - 0.002, h + 0.011)], o, Y, 72)
    tour('peau', [(R + 0.004, H - 0.020), (R + 0.007, H - 0.010), (R + 0.006, H + 0.006), (R - 0.002, H + 0.012), (R * 0.6, H + 0.013), (0.0005, H + 0.013)], o, Y, 72)
    tour('acier', [(R + 0.006, H - 0.034), (R + 0.014, H - 0.034), (R + 0.016, H - 0.024), (R + 0.012, H - 0.018), (R + 0.0065, H - 0.018)], o, Y, 72)
    for i in range(n):
        a = TAU * (i + 0.25) / n
        d = V(math.cos(a), 0, math.sin(a))
        s = np.cross(Y, d)
        t = 0.80
        yb = 0.012 + t * (H - 0.012)
        b = o + d * f(t) + Y * yb
        plaque('acier', rectangle(0.036, 0.050, 0.008), b - d * 0.004, d, Y, 0.012, 0.003)
        boite('acier', b + d * 0.018, 0.024, 0.016, 0.028, 0.005, d, Y, 0.002)
        p = o + d * (R + 0.026)
        q = b + d * 0.020
        tube('acier', lisse([o + d * (R + 0.012) + Y * (H - 0.022), p + Y * (H - 0.022), p + d * 0.004 + Y * (H - 0.045), q + Y * 0.03, q - Y * 0.030], 5), 0.0042, 10)
        tour('acier', [(0.0045, -0.007), (0.0090, -0.006), (0.0090, 0.004), (0.0045, 0.005)], q - Y * 0.014, Y, 6 + 8)
    # lyre dorée sur le fût
    tc = 0.38
    yc = 0.012 + tc * (H - 0.012)

    def g(x, y):
        yy = yc + y * 0.0030
        r = f((yy - 0.012) / (H - 0.012)) + 0.0004
        a = math.pi / 2 - 0.12 - x * 0.0030 / r
        return o + V(math.cos(a) * r, yy, math.sin(a) * r)
    lyre(g, 3.6, 'cles')


def petites_percussions():
    conga((-0.665, 0.10), 0.700, 0.148)
    conga((-0.985, -0.06), 0.735, 0.138)

    # table de percussions : plateau garni de feutre noir, bord rouge
    T, yt = V(0, 0, 0), 0.780
    lt, pt = 0.860, 0.460
    boite('laque', V(0, yt - 0.016, 0), lt, pt, 0.034, 0.045, Y, Z, 0.005)
    boite('noir', V(0, yt + 0.002, 0), lt - 0.030, pt - 0.030, 0.006, 0.036, Y, Z, 0.002)
    for z in (-0.15, 0.15):  # piètement en X
        for q in (-1, 1):
            a, b = V(q * 0.30, yt - 0.035, z + q * 0.012), V(-q * 0.33, 0.030, z + q * 0.012)
            tube('acier', [a, b], 0.0115, 18)
            pied_caoutchouc(b + unit(b - a) * 0.012, unit(b - a), 0.0145)
        tour('acier', [(0.006, -0.020), (0.014, -0.018), (0.014, 0.018), (0.006, 0.020)], V(-0.012, 0.0295 + (yt - 0.065) * 0.50, z), Z, 20)
    for x, y in ((0.28, yt - 0.060), (-0.28, yt - 0.060), (0.29, 0.075), (-0.29, 0.075)):
        cylindre('acier', V(x, y, -0.165), V(x, y, 0.165), 0.0085, 14)
    y0 = yt + 0.005

    # tambourin
    c = V(-0.270, y0, 0.055)
    R = 0.120
    tour('erable', [(R - 0.009, 0.001), (R, 0.002), (R, 0.046), (R - 0.001, 0.048), (R - 0.009, 0.048)], c, Y, 72)
    tour('peau', [(R + 0.0010, 0.034), (R + 0.0014, 0.047), (R - 0.004, 0.0505), (R * 0.5, 0.0508), (0.0005, 0.0508)], c, Y, 72)
    tour('laque', [(R, 0.030), (R + 0.0022, 0.0305), (R + 0.0022, 0.0365), (R, 0.037)], c, Y, 72)
    for i in range(8):
        a = TAU * (i + 0.5) / 8
        d = V(math.cos(a), 0, math.sin(a))
        plaque('trou', rectangle(0.050, 0.015, 0.006), c + d * (R - 0.0012) + Y * 0.0165, d, Y, 0.0018, 0.0004)
        for s in (-1, 1):
            p = c + d * (R - 0.001) + Y * 0.0165 + np.cross(Y, d) * 0.0
            tour('bronze', [(0.0185, -0.0002), (0.0190, 0.0004), (0.010, 0.0013), (0.007, 0.0034), (0.001, 0.0040)], p + Y * s * 0.0012, Y * s, 28)
        cylindre('acier', c + d * (R + 0.001) + Y * 0.003, c + d * (R + 0.001) + Y * 0.029, 0.0014, 8)

    # maracas
    for (x, z), a in (((-0.050, 0.085), 205), ((0.035, 0.130), 200)):
        d = V(math.cos(math.radians(a)), 0, -math.sin(math.radians(a)))
        d = unit(V(-d[0], 0.10, -d[2]))
        o = V(x, y0 + 0.012, z)
        tour('erable', [(0.006, 0), (0.0105, 0.004), (0.0100, 0.012), (0.0075, 0.030), (0.0085, 0.080), (0.0095, 0.125), (0.0115, 0.140)], o, d, 22)
        b = o + d * 0.180
        tour('laque', [(0.0375 * math.sin(math.pi * i / 22) ** 0.80, -0.050 * math.cos(math.pi * i / 22)) for i in range(23)], b, d, 44)
        for h in (-0.012, 0.012):
            r = 0.0375 * math.sin(math.acos(-h / 0.050)) ** 0.80
            tore('cles', b + d * h, d, r + 0.0002, 0.0012, 48, 6)

    # cloche à vache sur son bras
    c = V(0.265, y0 + 0.004, 0.085)
    d = unit(V(1, 0, 0.32))
    s = np.cross(d, Y)
    B = []
    for h, l, e in ((0, 0.020, 0.010), (0.003, 0.0245, 0.0135), (0.150, 0.047, 0.027), (0.156, 0.049, 0.0285), (0.156, 0.046, 0.0255), (0.02, 0.022, 0.012)):
        p = []
        for x in np.arange(40) * TAU / 40:
            cx, sx = math.cos(x), math.sin(x)
            p.append(c - d * 0.07 + d * h + Y * (0.0290 + math.copysign(abs(sx) ** 0.55, sx) * e) + s * math.copysign(abs(cx) ** 0.55, cx) * l)
        B.append(np.array(p))
    anneaux('noir', B)
    boite('acier', c - d * 0.040 + Y * 0.052, 0.030, 0.034, 0.012, 0.006, Y, d, 0.002)
    papillon(c - d * 0.040 + Y * 0.058, Y, 1.0)

    # wood-block et sa baguette
    c = V(0.055, y0 + 0.0275, -0.075)
    boite('palissandre', c, 0.190, 0.055, 0.062, 0.012, Z, Y, 0.004)
    boite('trou', c + Z * 0.0305 + Y * 0.010, 0.165, 0.0075, 0.0020, 0.003, Z, Y, 0.0004)
    boite('trou', c + Z * 0.0305 - Y * 0.012, 0.165, 0.0055, 0.0020, 0.002, Z, Y, 0.0004)
    mailloche(V(0.235, y0 + 0.006, -0.120), V(-0.035, y0 + 0.068, -0.075), 0.0130, 'noir', 0.0044)
    # claves
    for x, z, a in ((-0.110, -0.040, 12), (-0.105, -0.085, -6)):
        d = V(math.cos(math.radians(a)), 0, math.sin(math.radians(a)))
        o = V(x, y0 + 0.0128, z) - d * 0.10
        tour('palissandre', [(0.0095, 0), (0.0125, 0.003), (0.0125, 0.197), (0.0095, 0.200)], o, d, 28)

    # triangle suspendu à une petite potence
    p = V(0.330, y0, -0.130)
    tour('noir', [(0.050, 0), (0.052, 0.003), (0.050, 0.010), (0.012, 0.016), (0.009, 0.022)], p, Y, 40)
    tube('acier', lisse([p + Y * 0.01, p + Y * 0.20, p + Y * 0.335, p + V(-0.030, 0.385, 0.004), p + V(-0.090, 0.395, 0.010), p + V(-0.125, 0.385, 0.014)], 9), 0.0050, 14)
    boule('acier', p + V(-0.127, 0.384, 0.014), 0.0075)
    q = p + V(-0.120, 0.330, 0.014)
    tube('feutre', lisse([p + V(-0.118, 0.386, 0.014), q + V(0.004, 0.018, 0), q + V(0.006, -0.004, 0.006), q + V(0, -0.010, 0), q + V(-0.006, -0.002, -0.006), q + V(-0.003, 0.02, 0), p + V(-0.120, 0.386, 0.014)], 6), 0.0010, 6)
    L = 0.185
    A, Bq, Cq = q, q + V(-L / 2, -L * 0.866, 0), q + V(L / 2, -L * 0.866, 0)
    pts = coins([Bq, A, Cq, Bq + (Cq - Bq) * 0.13], 0.018)
    ang = math.radians(14)
    pts = [q + V((v - q)[0] * math.cos(ang), (v - q)[1], (v - q)[0] * math.sin(ang)) for v in pts]
    tube('acier', pts, 0.0052, 16)
    cylindre('acier', V(0.205, y0 + 0.0035, -0.010), V(0.385, y0 + 0.0035, -0.025), 0.0030, 12)

    # paire de cymbales frappées, sur leur support au sol
    zc = 0.360
    R = 0.190
    for i, (x, z, k) in enumerate(((0.205, zc, 1), (0.335, zc - 0.095, 1))):
        c = V(x, 0.300, z)
        ax = unit(V(0.10, 0.18, 1))
        cymbale(c, ax, R, 0.27, 0.12, ecrou=False)
        h = R * 0.150
        tour('cuir', [(0.030, h - 0.002), (0.031, h + 0.002), (0.012, h + 0.006), (0.001, h + 0.007)], c, ax, 32)
        u, w = base(ax, Y)
        b = c + ax * (h + 0.004)
        tube('cuir', lisse([b, b + ax * 0.020 + u * 0.020, b + ax * 0.034 - u * 0.012, b + ax * 0.026 - u * 0.050, b + ax * 0.010 - u * 0.046, b], 7), 1, 8, haut=ax, plat=(0.020, 0.0034))
        # berceau
        for q in (-1, 1):
            e = c + w * q * 0.100 - u * 0.165
            tube('noir', lisse([e + ax * 0.024 + u * 0.022, e + ax * 0.018 - u * 0.006, e - u * 0.012, e - ax * 0.016 - u * 0.006, e - ax * 0.022 + u * 0.030], 5), 0.0060, 10)
            cylindre('acier', e - u * 0.014, V(e[0], 0.040, e[2]), 0.0058, 12)
            tube('acier', [V(e[0], 0.034, e[2] - 0.075), V(e[0], 0.034, e[2] + 0.095)], 0.0075, 14)
            for s in (-0.080, 0.100):
                pied_caoutchouc(V(e[0], 0.034, e[2] + s), Z * (1 if s > 0 else -1), 0.0100)
        cylindre('acier', V(x - 0.095, 0.034, z - 0.02), V(x + 0.095, 0.034, z - 0.02), 0.0070, 14)


def coins(pts, r, n=8):
    """ligne brisée aux angles arrondis"""
    p = [np.asarray(q, dtype=float) for q in pts]
    out = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = unit(a - b), unit(c - b)
        A = b + u * r
        C = b + v * r
        out += [(A * (1 - t) ** 2 + b * 2 * t * (1 - t) + C * t * t) for t in np.linspace(0, 1, n)]
    return out + [p[-1]]


INSTRUMENTS = {'batterie': batterie, 'timbales': timbales, 'xylophone': xylophone, 'petites-percussions': petites_percussions}

if __name__ == '__main__':
    nom = sys.argv[1]
    INSTRUMENTS[nom]()
    exporte(os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(MODELES, nom + '.glb'))

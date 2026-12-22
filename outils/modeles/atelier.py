"""Outils communs des instruments modélisés par code avec Blender (bpy) : formes, matières, export .glb compact.

Chaque programme (saxophones.py, cuivres.py…) empile ses pièces avec tube(), tour(), plaque()… puis appelle exporte().
Repère : mètres, Y vers le haut.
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
TAU = math.tau

# =====================================================================
#  Outils de maillage : tout est rangé par matière dans PIECES
# =====================================================================
PIECES = {}
FINESSE = 1.0  # facettes des petites pièces tournées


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
    n = min(n, int(8 + 950 * FINESSE * max(q[0] for q in profil)))  # petites pièces : moins de facettes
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


def a_l_echelle(fn, centre, k):
    """exécute fn() puis agrandit ou réduit ce qu'elle a construit autour de centre"""
    avant = {m: len(v[0]) for m, v in PIECES.items()}
    fn()
    c = np.asarray(centre, dtype=float)
    for m, (vs, _) in PIECES.items():
        i = avant.get(m, 0)
        vs[i:] = [tuple(c + (np.array(p) - c) * k) for p in vs[i:]]


# ---- le vrai logo de l'asso, posé en couleurs comme un autocollant
LOGOS = []          # (genre, points, normales, uv, triangles)
CADRES = {'marque': (40, 22, 700, 525), 'complet': (0, 0, 727, 780)}  # zones utiles de images/logo.png


def logo(g, larg, genre='marque', n=18):
    """g(x, y) : point de la surface à x mètres à droite et y mètres au-dessus du centre du logo ; larg = largeur en mètres"""
    x0, y0, x1, y1 = CADRES[genre]
    haut = larg * (y1 - y0) / (x1 - x0)
    P = np.array([[g((i / n - 0.5) * larg, (0.5 - j / n) * haut) for i in range(n + 1)] for j in range(n + 1)])
    N = np.cross(np.gradient(P, axis=1), -np.gradient(P, axis=0))
    N /= np.linalg.norm(N, axis=2, keepdims=True)
    uv = np.array([[(i / n, j / n) for i in range(n + 1)] for j in range(n + 1)])
    T = []
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            T += [(a, a + n + 1, a + 1), (a + 1, a + n + 1, a + n + 2)]
    LOGOS.append((genre, P.reshape(-1, 3), N.reshape(-1, 3), uv.reshape(-1, 2), np.array(T)))


def logo_tour(surf, s0, a0, larg, haut=(0, 1, 0), genre='marque'):
    """logo sur une surface de révolution surf(s, angle, d), centré en (s0, a0), le haut du dessin vers « haut »"""
    p0 = surf(s0, a0, 0.0)
    n = unit(surf(s0, a0, 1e-3) - p0)
    S = unit(surf(s0 + 1e-4, a0, 0.0) - p0)
    d = surf(s0, a0 + 1e-3, 0.0) - p0
    C, R = unit(d), np.linalg.norm(d) / 1e-3
    h = np.asarray(haut, dtype=float)
    h = unit(h - np.dot(h, n) * n)
    dr = np.cross(h, n)
    logo(lambda x, y: surf(s0 + np.dot(dr * x + h * y, S), a0 + np.dot(dr * x + h * y, C) / R, 0.00012 + 0.0014 * R), larg, genre)


def image_logo(genre):
    from io import BytesIO
    from PIL import Image
    im = Image.open(os.path.join(ICI, '..', '..', 'images', 'logo.png')).convert('RGBA').crop(CADRES[genre])
    if genre == 'marque':  # efface le haut des lettres, qui dépasse sous la lyre
        for boite_ in ((0, 488, 212, im.height), (415, 488, im.width, im.height), (0, 501, im.width, im.height)):
            im.paste((0, 0, 0, 0), boite_)
    b = BytesIO()
    im.save(b, 'WEBP', quality=86, method=6)
    return b.getvalue()


# =====================================================================
#  Assemblage et export
# =====================================================================
def matieres():
    """les matières communes à tous les instruments du site"""
    laiton, me, ru = (0.72, 0.43, 0.10), 1.0, 0.20
    acier, ma, ra = (0.72, 0.77, 0.82), 1.0, 0.20
    nacre_, mn, rn = (0.88, 0.87, 0.77), 0.15, 0.22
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
        'grenadille': ((0.020, 0.013, 0.010), 0.0, 0.30),
        'argent': ((0.52, 0.55, 0.60), 1.0, 0.24),
        'trou': ((0.002, 0.002, 0.002), 0.0, 1.0),
        'grave_gris': ((0.13, 0.14, 0.16), 0.6, 0.55),
        'laque': ((0.36, 0.008, 0.014), 0.0, 0.14),
        'peau': ((0.80, 0.78, 0.72), 0.0, 0.50),
        'bronze': ((0.78, 0.52, 0.18), 1.0, 0.27),
        'cuivre': ((0.56, 0.165, 0.065), 1.0, 0.22),
        'noir': ((0.014, 0.014, 0.015), 0.0, 0.55),
        'palissandre': ((0.070, 0.0135, 0.006), 0.0, 0.34),
        'erable': ((0.60, 0.38, 0.18), 0.0, 0.42),
        'vernis': ((0.090, 0.017, 0.005), 0.0, 0.20),
        'table': ((0.150, 0.034, 0.008), 0.0, 0.24),
        'laque_noire': ((0.007, 0.007, 0.008), 0.0, 0.10),
        'touche': ((0.82, 0.80, 0.74), 0.0, 0.20),
        'fonte': ((0.62, 0.39, 0.13), 0.85, 0.36),
        'cuir_noir': ((0.013, 0.012, 0.012), 0.0, 0.42),
        'plastique': ((0.74, 0.74, 0.72), 0.0, 0.30),
        'feutre_blanc': ((0.78, 0.75, 0.68), 0.0, 0.95),
        'gravure': (tuple(c * 0.22 for c in laiton), 0.6, 0.55),
    }
    out = {}
    for nom, (c, m, r) in d.items():
        mat = bpy.data.materials.new('DLB ' + nom)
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
    # logos : petites surfaces texturées, ajoutées à la main
    for genre in sorted({q[0] for q in LOGOS}):
        o = image_logo(genre)
        vues.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(o)})
        blob.extend(o + bytes(-len(o) % 4))
        im = j.setdefault('images', [])
        im.append({'bufferView': len(vues) - 1, 'mimeType': 'image/webp', 'name': 'logo ' + genre})
        j['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]
        j.setdefault('textures', []).append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(im) - 1}}})
        j['materials'].append({'name': 'DLB logo ' + genre, 'alphaMode': 'BLEND', 'pbrMetallicRoughness': {
            'baseColorTexture': {'index': len(j['textures']) - 1}, 'metallicFactor': 0, 'roughnessFactor': 0.8,
            'baseColorFactor': [0.62, 0.62, 0.62, 1] if genre == 'marque' else [0.9, 0.9, 0.9, 1]}})
        prims = []
        for g_, P, N, uv, T in LOGOS:
            if g_ != genre:
                continue
            P = P.astype('<f4')
            prims.append({'attributes': {'POSITION': ecris(P, 5126, 'VEC3', 34962, min=P.min(0).tolist(), max=P.max(0).tolist()),
                                         'NORMAL': ecris(N.astype('<f4'), 5126, 'VEC3', 34962), 'TEXCOORD_0': ecris(uv.astype('<f4'), 5126, 'VEC2', 34962)},
                          'indices': ecris(T.reshape(-1, 1).astype('<u2'), 5123, 'SCALAR', 34963), 'material': len(j['materials']) - 1})
        j['meshes'].append({'name': 'logo ' + genre, 'primitives': prims})
        j['nodes'].append({'name': 'logo ' + genre, 'mesh': len(j['meshes']) - 1})
        j['scenes'][0]['nodes'].append(len(j['nodes']) - 1)
    j['accessors'], j['bufferViews'], j['buffers'] = acc, vues, [{'byteLength': len(blob)}]
    for k in ('extensionsUsed', 'extensionsRequired'):
        j[k] = sorted(set(j.get(k, [])) | {'KHR_mesh_quantization'} | ({'EXT_texture_webp'} if LOGOS else set()))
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

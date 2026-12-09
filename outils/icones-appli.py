"""Génère les icônes de l'application (PWA) à partir du grand logo.

    python outils/icones-appli.py

Écrit images/appli/icon-192.png, icon-512.png, icon-maskable-512.png
et remplace images/apple-touch-icon.png (180 px, iPhone).
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

SITE = Path(__file__).resolve().parent.parent
OUT = SITE / "images" / "appli"
FOND = (22, 9, 11)       # --ink
ROUGE = (227, 19, 31)    # --red


def lyre():
    """La lyre seule (le haut du grand logo, sans le texte), recadrée au plus juste."""
    logo = Image.open(SITE / "images" / "logo.png").convert("RGBA")
    haut = logo.crop((0, 0, logo.width, 522))
    return haut.crop(haut.getchannel("A").point(lambda a: 255 if a > 10 else 0).getbbox())


def fond(taille, arrondi):
    """Fond sombre avec un halo rouge, comme le haut de l'accueil."""
    img = Image.new("RGBA", (taille, taille), FOND + (255,))
    halo = Image.new("RGBA", (taille, taille), (0, 0, 0, 0))
    d = ImageDraw.Draw(halo)
    r = taille * .62
    d.ellipse((taille / 2 - r, taille * .42 - r, taille / 2 + r, taille * .42 + r), fill=ROUGE + (120,))
    img.alpha_composite(halo.filter(ImageFilter.GaussianBlur(taille * .16)))
    if arrondi:
        masque = Image.new("L", (taille, taille), 0)
        ImageDraw.Draw(masque).rounded_rectangle((0, 0, taille - 1, taille - 1), radius=int(taille * .22), fill=255)
        img.putalpha(masque)
    return img


def icone(taille, part, arrondi=False):
    """part = part de la largeur occupée par la lyre (zone de sécurité pour les icônes « maskable »)."""
    img = fond(taille, arrondi)
    l = lyre()
    w = int(taille * part)
    h = int(l.height * w / l.width)
    if h > taille * part:
        h = int(taille * part)
        w = int(l.width * h / l.height)
    l = l.resize((w, h), Image.LANCZOS)
    ombre = Image.new("RGBA", img.size, (0, 0, 0, 0))
    x, y = (taille - w) // 2, (taille - h) // 2 + int(taille * .01)
    ombre.paste((0, 0, 0, 150), (x, y + int(taille * .025)), l)
    img.alpha_composite(ombre.filter(ImageFilter.GaussianBlur(taille * .02)))
    img.alpha_composite(l, (x, y))
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    icone(192, .78).save(OUT / "icon-192.png", optimize=True)
    icone(512, .78).save(OUT / "icon-512.png", optimize=True)
    icone(512, .58).save(OUT / "icon-maskable-512.png", optimize=True)   # Android découpe en rond/goutte
    icone(180, .76).convert("RGB").save(SITE / "images" / "apple-touch-icon.png", optimize=True)
    print("icônes écrites dans", OUT)


if __name__ == "__main__":
    main()

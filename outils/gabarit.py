"""Applique l'en-tête et le pied de page communs à toutes les pages du site.

Chaque page garde ce qui lui est propre : son <title>, sa description,
le contenu de <main> et ses scripts particuliers (3D, espace membres…).
Tout le reste (head, menu, pied de page) vient de ce fichier.

Pour modifier le menu ou le pied de page : changer ce fichier, puis
    python outils/gabarit.py
"""
import re
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
VERSION = 111  # à incrémenter quand style.css, data.js ou main.js changent (cache des navigateurs)

NAV = [
    ("index.html", "fa-house", "Accueil"),
    ("association.html", "fa-people-group", "L'association"),
    ("publicites.html", "fa-bullhorn", "Publicités"),
    ("instruments.html", "fa-drum", "Instruments"),
    ("agenda.html", "fa-calendar-days", "Agenda"),
    ("galerie.html", "fa-images", "Galerie"),
    ("livre-dor.html", "fa-feather-pointed", "Livre d'or"),
    ("jeu.html", "fa-gamepad", "Jeux"),
]
# Mode application : repéré avant l'affichage (pas de clignotement). « ?apercu-appli » le force dans un navigateur, « ?apercu-appli=non » l'enlève.
APP_DETECT = """    <script>(function(){try{var d=document.documentElement,s=sessionStorage,q=location.search;if(/[?&]apercu-appli=non/.test(q))s.removeItem('apercu-appli');else if(/[?&]apercu-appli/.test(q))s.setItem('apercu-appli','1');if(matchMedia('(display-mode: standalone)').matches||navigator.standalone===true||s.getItem('apercu-appli')==='1'){d.classList.add('en-appli');var v=document.querySelector('meta[name=viewport]');if(v)v.content+=', viewport-fit=cover';}}catch(e){}})();</script>
"""

ONGLETS = [
    ("index.html", "fa-house", "Accueil"),
    ("agenda.html", "fa-calendar-days", "Agenda"),
    ("jeu.html", "fa-gamepad", "Jeux"),
    ("membres.html", "fa-user-group", "Membres"),
]
PLUS = [
    ("association.html", "fa-people-group", "L'association", "Le projet, le bureau, nous rejoindre"),
    ("adhesion.html", "fa-file-signature", "Adhérer", "Remplir sa fiche en ligne"),
    ("publicites.html", "fa-bullhorn", "Publicités", "Les concerts de nos amis musiciens"),
    ("instruments.html", "fa-drum", "Instruments", "Nos 23 instruments en 3D"),
    ("galerie.html", "fa-images", "Galerie", "Photos des concerts et répétitions"),
    ("livre-dor.html", "fa-feather-pointed", "Livre d'or", "Vos messages"),
    ("contact.html", "fa-envelope", "Contact", "Nous écrire, nous trouver"),
]


def tabbar(page):
    """Barre d'onglets et panneau « Plus » : visibles uniquement dans l'application installée."""
    page = PARENT.get(page, page)
    onglets = "\n".join(
        f'        <a class="app-tab{" active" if href == page else ""}" href="{href}"><i class="fas {icon}"></i><span>{label}</span></a>'
        for href, icon, label in ONGLETS)
    plus_actif = " active" if page in [p[0] for p in PLUS] else ""
    lignes = "\n".join(
        f'            <a class="app-row{" active" if href == page else ""}" href="{href}"><i class="fas {icon}"></i><span><strong>{label}</strong><small>{sous}</small></span><i class="fas fa-chevron-right app-row-chev"></i></a>'
        for href, icon, label, sous in PLUS)
    return f"""    <div class="app-sheet" id="appSheet" aria-hidden="true">
        <div class="app-sheet-fond" data-app-fermer></div>
        <div class="app-sheet-panel" role="dialog" aria-label="Plus de pages">
            <span class="app-sheet-poignee"></span>
{lignes}
            <button type="button" class="app-row app-row-notifs" data-notifs="public"></button>
        </div>
    </div>
    <nav class="app-tabs" aria-label="Navigation de l'application">
{onglets}
        <button type="button" class="app-tab{plus_actif}" data-app-plus aria-expanded="false"><i class="fas fa-ellipsis"></i><span>Plus</span></button>
    </nav>

"""


MAPS = "https://www.google.com/maps/search/?api=1&amp;query=Rue+des+Carri%C3%A8res+77169+Boissy-le-Ch%C3%A2tel"


def head(title, desc, robots):
    return f"""<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{title}</title>
{'    <meta name="robots" content="noindex">' + chr(10) if robots else ''}    <meta name="description" content="{desc}">
    <meta name="theme-color" content="#16090b">
    <meta property="og:title" content="{title}">
    <meta property="og:description" content="{desc}">
    <meta property="og:image" content="images/logo.png">
    <link rel="icon" href="favicon.ico" sizes="any">
    <link rel="icon" type="image/png" sizes="192x192" href="images/favicon-192.png">
    <link rel="apple-touch-icon" href="images/apple-touch-icon.png?v=2">
    <link rel="manifest" href="manifest.webmanifest">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="apple-mobile-web-app-title" content="Des Lyres">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Paytone+One&family=Poppins:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
    <link rel="stylesheet" href="css/style.css?v={VERSION}">
{APP_DETECT}</head>
<body>
"""


PARENT = {"rythme.html": "jeu.html"}  # sous-page -> onglet à allumer dans les menus


def header(page):
    page = PARENT.get(page, page)
    links = "\n".join(
        f'                <a href="{"./" if href == "index.html" else href}" class="nav-link{" active" if href == page else ""}"><i class="fas {icon}"></i> {label}</a>'
        for href, icon, label in NAV)
    act = lambda p: " active" if p == page else ""
    return f"""    <div class="scroll-progress" id="scrollProgress"></div>
    <header class="site-header" id="header">
        <div class="header-inner">
            <a href="./" class="logo" aria-label="Des Lyres en Brie - accueil">
                <img class="logo-mark" src="images/logo-mark.png" alt="" width="57" height="42">
                <span class="logo-text">Des Lyres <em>en Brie</em></span>
            </a>
            <nav class="main-nav" id="mainNav">
{links}
                <span class="nav-actions">
                    <a href="membres.html" class="nav-btn nav-btn-ghost{act('membres.html')}"><i class="fas fa-lock"></i> Membres</a>
                    <a href="adhesion.html" class="nav-btn nav-btn-clair{act('adhesion.html')}"><i class="fas fa-file-signature"></i> Adhérer</a>
                    <a href="contact.html" class="nav-btn nav-btn-primary{act('contact.html')}"><i class="fas fa-envelope"></i> Contact</a>
                </span>
            </nav>
            <button class="hamburger" id="hamburger" aria-label="Ouvrir le menu" aria-expanded="false">
                <span></span><span></span><span></span>
            </button>
        </div>
    </header>

"""


def footer(extra_scripts, page=""):
    extra = "".join(f"    {s}\n" for s in extra_scripts)
    return f"""
    <footer class="site-footer wave-top">
        <div class="container">
            <div class="footer-grid">
                <div class="footer-about">
                    <a href="./" aria-label="Des Lyres en Brie - accueil"><img class="footer-logo" src="images/logo.webp" alt="Des Lyres en Brie" width="150" height="186" loading="lazy"></a>
                    <p>Association musicale loi 1901 née en Brie : nous faisons vivre la musique ici et partout où l'on nous invite.</p>
                    <div class="socials">
                        <a href="#" aria-label="Facebook"><i class="fab fa-facebook-f"></i></a>
                        <a href="#" aria-label="Instagram"><i class="fab fa-instagram"></i></a>
                    </div>
                </div>
                <div>
                    <h4>Navigation</h4>
                    <ul>
                        <li><a href="association.html">L'association</a></li>
                        <li><a href="adhesion.html">Adhérer</a></li>
                        <li><a href="reglement.html">Règlement intérieur</a></li>
                        <li><a href="publicites.html">Publicités</a></li>
                        <li><a href="instruments.html">Instruments</a></li>
                        <li><a href="agenda.html">Agenda</a></li>
                        <li><a href="galerie.html">Galerie</a></li>
                        <li><a href="livre-dor.html">Livre d'or</a></li>
                        <li><a href="jeu.html">La Grande Parade</a></li>
                        <li><a href="rythme.html">Le Grand Concert</a></li>
                        <li><a href="membres.html">Espace membres</a></li>
                        <li><a href="appli.html">Installer l'appli</a></li>
                    </ul>
                </div>
                <div>
                    <h4>Contact</h4>
                    <ul>
                        <li><a href="mailto:contact@deslyresenbrie.fr"><i class="far fa-envelope"></i> contact@deslyresenbrie.fr</a></li>
                        <li><a href="{MAPS}" target="_blank" rel="noopener"><i class="fas fa-location-dot"></i> Rue des Carrières<br>77169 Boissy-le-Châtel</a></li>
                        <li><a href="contact.html"><i class="fas fa-paper-plane"></i> Nous écrire</a></li>
                        <li class="notifs-li" hidden><button type="button" class="app-install-link notifs-lien" data-notifs="public"></button></li>
                        <li class="app-install-li" hidden><button type="button" class="app-install-link" data-app-install><i class="fas fa-mobile-screen-button"></i> Installer l'appli</button></li>
                    </ul>
                </div>
            </div>
            <div class="footer-bottom">
                <span>&copy; <span class="year"></span> Des Lyres en Brie</span>
                <span>Fait avec <i class="fas fa-heart"></i> et beaucoup de musique</span>
            </div>
        </div>
    </footer>

    <button class="to-top" id="toTop" type="button" aria-label="Revenir en haut de la page"><i class="fas fa-arrow-up"></i></button>

{tabbar(page)}    <script src="js/data.js?v={VERSION}"></script>
    <script src="js/noel.js?v={VERSION}"></script>
    <script src="js/saisons.js?v={VERSION}"></script>
    <script src="js/notifs.js?v={VERSION}"></script>
{extra}    <script src="js/main.js?v={VERSION}"></script>
</body>
</html>
"""


PAGES = "adhesion|agenda|appli|association|contact|galerie|instruments|jeu|livre-dor|membres|publicites|reglement|rythme"


def clean_links(html):
    """Adresses sans « .html » (GitHub Pages sert /agenda comme agenda.html)."""
    html = re.sub(r'href="index\.html', 'href="./', html)
    return re.sub(rf'href="({PAGES})\.html', r'href="\1', html)


def rebuild(path):
    src = path.read_text(encoding="utf-8")
    title = re.search(r"<title>(.*?)</title>", src, re.S).group(1).strip()
    desc = re.search(r'<meta name="description" content="([^"]*)"', src).group(1)
    robots = 'name="robots"' in src
    main = re.search(r"<main>(.*)</main>", src, re.S).group(1)
    tail = src[src.index("</main>"):]
    scripts = [s for s in re.findall(r"<script\b.*?</script>", tail, re.S)
               if "js/data.js" not in s and "js/main.js" not in s and "js/noel.js" not in s and "js/saisons.js" not in s and "js/notifs.js" not in s]
    page = head(title, desc, robots) + header(path.name) + "    <main>" + main + "</main>\n" + footer(scripts, path.name)
    page = clean_links(page)
    path.write_text(page, encoding="utf-8", newline="\n")
    return len(scripts)


SW = r"""/* Service worker de l'application Des Lyres en Brie : généré par outils/gabarit.py, ne pas modifier à la main.
   - pages : réseau d'abord (toujours à jour), copie de secours hors connexion
   - css / js / images / polices : servis depuis le cache, rafraîchis en arrière-plan
   - jamais en cache : sons (mp3), et tout ce qui n'est pas le site ou ses polices (GitHub, Google, billetteries…) */
const CACHE = 'dlb-v__VERSION__';
const PAGES = ['./', 'agenda', 'association', 'instruments', 'galerie', 'jeu', 'rythme', 'livre-dor', 'publicites', 'contact', 'adhesion', 'reglement', 'membres', 'appli'];
const FICHIERS = ['css/style.css?v=__VERSION__', 'js/data.js?v=__VERSION__', 'js/main.js?v=__VERSION__', 'js/noel.js?v=__VERSION__', 'js/saisons.js?v=__VERSION__', 'js/notifs.js?v=__VERSION__',
    'images/logo.webp', 'images/logo-mark.png', 'images/appli/icon-192.png', 'images/appli/badge-96.png', 'manifest.webmanifest'];
const EXTERNES = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => Promise.all(PAGES.concat(FICHIERS).map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dlb-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const HORS_LIGNE = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hors connexion - Des Lyres en Brie</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#16090b;color:#fff4f1;font-family:system-ui,sans-serif;text-align:center;padding:24px}
img{width:120px}h1{font-size:1.4rem;margin:18px 0 8px}p{color:#dcc3c6}a{color:#ff5a63}</style></head><body><div><img src="images/logo-mark.png" alt="">
<h1>Pas de connexion</h1><p>Cette page n'a pas encore été enregistrée sur ce téléphone.<br>Reconnectez-vous puis réessayez.</p><p><a href="./">Revenir à l'accueil</a></p></div></body></html>`;

self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    const local = url.origin === self.location.origin;
    if (!local && !EXTERNES.includes(url.hostname)) return;
    if (local && /\.(mp3|ogg|wav)$/i.test(url.pathname)) return;
    if (local && /sw\.js$/.test(url.pathname)) return;
    if (local && url.searchParams.has('t')) return;  // fichiers relus « sans cache » (agenda, galerie) : jamais gardés

    // pages : réseau d'abord
    if (req.mode === 'navigate') {
        e.respondWith(fetch(req).then(r => {
            if (r.ok) { const copie = r.clone(); caches.open(CACHE).then(c => c.put(url.origin + url.pathname, copie)); }  // une copie par page, sans ?paramètres
            return r;
        }).catch(async () => (await caches.match(req, { ignoreSearch: true }))
            || (await caches.match(url.pathname.replace(/\.html$/, '').replace(/^.*\//, '') || './'))
            || new Response(HORS_LIGNE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
        return;
    }

    // le reste : cache d'abord, mise à jour en arrière-plan
    e.respondWith(caches.open(CACHE).then(async c => {
        const enCache = await c.match(req);
        const reseau = fetch(req).then(r => {
            if (r.ok || r.type === 'opaque') c.put(req, r.clone());
            return r;
        }).catch(() => enCache);
        return enCache || reseau;
    }));
});

// notifications (envoyées par le service d'envoi : { titre, texte, url, tag })
self.addEventListener('push', e => {
    let d = {};
    try { d = e.data ? e.data.json() : {}; } catch (err) { d = { texte: e.data ? e.data.text() : '' }; }
    e.waitUntil(self.registration.showNotification(d.titre || 'Des Lyres en Brie', {
        body: d.texte || '',
        icon: 'images/appli/icon-192.png',
        badge: 'images/appli/badge-96.png',
        lang: 'fr',
        tag: d.tag || undefined,
        renotify: !!d.tag,
        data: { url: d.url || './' },
    }));
});

self.addEventListener('notificationclick', e => {
    e.notification.close();
    const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(fenetres => {
        const f = fenetres.find(w => w.url.startsWith(self.registration.scope) && 'focus' in w);
        if (f) return f.focus().then(w => (w && w.navigate ? w.navigate(url).catch(() => w) : w));
        return self.clients.openWindow(url);
    }));
});
"""


def ecrire_service_worker():
    (SITE / "sw.js").write_text(SW.replace("__VERSION__", str(VERSION)), encoding="utf-8", newline="\n")
    print("sw.js                ok (cache dlb-v%d)" % VERSION)


if __name__ == "__main__":
    ecrire_service_worker()
    for page in sorted(SITE.glob("*.html")):
        n = rebuild(page)
        print(f"{page.name:20} ok ({n} script(s) propre(s))")

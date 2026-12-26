/* Service worker de l'application Des Lyres en Brie : généré par outils/gabarit.py, ne pas modifier à la main.
   - pages : réseau d'abord (toujours à jour), copie de secours hors connexion
   - css / js / images / polices : servis depuis le cache, rafraîchis en arrière-plan
   - jamais en cache : sons (mp3), et tout ce qui n'est pas le site ou ses polices (GitHub, Google, billetteries…) */
const CACHE = 'dlb-v110';
const PAGES = ['./', 'agenda', 'association', 'instruments', 'galerie', 'jeu', 'rythme', 'livre-dor', 'publicites', 'contact', 'adhesion', 'reglement', 'membres', 'appli'];
const FICHIERS = ['css/style.css?v=110', 'js/data.js?v=110', 'js/main.js?v=110', 'js/noel.js?v=110', 'js/saisons.js?v=110', 'js/notifs.js?v=110',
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

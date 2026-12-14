/* =========================================================
   Notifications de l'appli (Web Push)

   Deux canaux :
   - public  : rappel la veille des concerts de l'agenda + annonces « tout le monde »
   - membres : rappel la veille des répétitions et dates du planning membres
               + messages envoyés par le chef depuis le mode éditeur
   Tout élément [data-notifs="public|membres"] devient un interrupteur.
   La liste des téléphones abonnés est gardée par le script Google
   (même URL que le classement du jeu) ; l'envoi part du dépôt privé
   des partitions (GitHub Actions).
   Sur iPhone, les notifications ne marchent que dans l'appli installée
   (iOS 16.4 ou plus).
   ========================================================= */
window.DLBNotifs = (() => {
    const CLE = typeof NOTIFS_CLE !== 'undefined' ? NOTIFS_CLE : '';
    const URL_SERVEUR = typeof CLASSEMENT_URL !== 'undefined' ? CLASSEMENT_URL : '';
    const MEMO = 'dlb_notifs';
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const appli = () => document.documentElement.classList.contains('en-appli') || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const techno = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
    const actif = !!(CLE && URL_SERVEUR);

    const memo = {
        get() { try { return JSON.parse(localStorage.getItem(MEMO) || '[]'); } catch { return []; } },
        set(v) { try { v.length ? localStorage.setItem(MEMO, JSON.stringify(v)) : localStorage.removeItem(MEMO); } catch { /* rien */ } },
    };
    const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
    const appareil = () => {
        const ua = navigator.userAgent;
        const os = /android/i.test(ua) ? 'Android' : ios ? 'iPhone' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'Mac' : 'Autre';
        return `${os}${appli() ? ' (appli)' : ''}`;
    };

    /* état : 'ok' | 'ios-installer' | 'non-supporte' | 'refuse' */
    function etat() {
        if (!actif) return 'non-supporte';
        if (ios && !appli()) return 'ios-installer';
        if (!techno) return 'non-supporte';
        if (Notification.permission === 'denied') return 'refuse';
        return 'ok';
    }
    const canaux = () => (etat() === 'ok' && Notification.permission === 'granted') ? memo.get() : [];

    async function envoyer(corps) {
        const r = await fetch(URL_SERVEUR, { method: 'POST', body: JSON.stringify(corps) });
        const d = await r.json();
        if (!d || !d.ok) throw new Error((d && d.erreur) || 'Le serveur a refusé.');
        return d;
    }
    async function abonnement(creer) {
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub && creer) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(CLE) });
        return sub;
    }

    async function activer(canal) {
        const p = await Notification.requestPermission();
        if (p !== 'granted') throw new Error(p === 'denied' ? 'refuse' : 'annule');
        const sub = await abonnement(true);
        const liste = [...new Set([...memo.get(), canal])];
        await envoyer({ action: 'abonner', abonnement: sub.toJSON(), canaux: liste, appareil: appareil() });
        memo.set(liste);
        try { localStorage.setItem('dlb_notifs_synchro', String(Date.now())); } catch { /* rien */ }
    }
    async function desactiver(canal) {
        const liste = memo.get().filter(c => c !== canal);
        const sub = await abonnement(false);
        if (sub) {
            if (liste.length) await envoyer({ action: 'abonner', abonnement: sub.toJSON(), canaux: liste, appareil: appareil() });
            else { await envoyer({ action: 'desabonner', endpoint: sub.endpoint }).catch(() => { }); await sub.unsubscribe().catch(() => { }); }
        }
        memo.set(liste);
    }

    /* ---------- interrupteurs ---------- */
    const TEXTES = {
        public: ['Notifications', 'Rappel la veille des concerts et nouvelles de l\'asso'],
        membres: ['Notifications membres', 'Rappel la veille des répétitions et messages du chef'],
    };
    function rendre(racine = document) {
        const e = etat(), on = canaux();
        racine.querySelectorAll('[data-notifs]:not([data-notifs-chip])').forEach(el => {
            const canal = el.dataset.notifs;
            const li = el.closest('.notifs-li');
            if (li) li.hidden = e !== 'ok';          // lien du pied de page : seulement là où ça marche
            const [titre, sous] = TEXTES[canal] || TEXTES.public;
            let aide = sous;
            if (e === 'ios-installer') aide = 'Sur iPhone : installez d\'abord l\'appli (Partager → Sur l\'écran d\'accueil)';
            else if (e === 'non-supporte') aide = 'Pas disponible sur ce navigateur';
            else if (e === 'refuse') aide = 'Bloquées : autorisez-les dans les réglages du téléphone';
            if (el.dataset.notifsAttente) aide = el.dataset.notifsAttente;
            const coche = on.includes(canal);
            el.classList.toggle('notifs-on', coche);
            el.classList.toggle('notifs-off', e !== 'ok');
            el.setAttribute('aria-pressed', coche ? 'true' : 'false');
            if (el.matches('.notifs-lien')) {
                el.innerHTML = `<i class="fas ${coche ? 'fa-bell' : 'fa-bell-slash'}"></i> ${coche ? 'Notifications activées' : 'Recevoir les notifications'}`;
            } else {
                el.innerHTML = `<i class="fas fa-bell notifs-ico"></i><span><strong>${titre}</strong><small>${aide}</small></span><span class="notifs-switch" aria-hidden="true"><span></span></span>`;
            }
        });
    }
    async function basculer(el) {
        const canal = el.dataset.notifs, e = etat();
        if (e === 'ios-installer') { location.href = 'appli'; return; }
        if (e !== 'ok' || el.dataset.notifsAttente) return;
        el.dataset.notifsAttente = canaux().includes(canal) ? 'Désactivation…' : 'Activation…';
        rendre();
        try {
            if (canaux().includes(canal)) await desactiver(canal); else await activer(canal);
            delete el.dataset.notifsAttente;
        } catch (err) {
            el.dataset.notifsAttente = err.message === 'refuse' ? 'Bloquées : autorisez-les dans les réglages du téléphone'
                : err.message === 'annule' ? 'Pas activées' : 'Échec, réessayez plus tard';
            setTimeout(() => { delete el.dataset.notifsAttente; rendre(); }, 3500);
        }
        rendre();
        document.querySelector('.notif-chip')?.remove();
    }
    document.addEventListener('click', e => {
        const el = e.target.closest('[data-notifs]');
        if (el) { e.preventDefault(); basculer(el); }
    });

    /* ---------- petite invitation dans l'appli installée (une seule fois) ---------- */
    function invitation() {
        if (!appli() || etat() !== 'ok' || Notification.permission !== 'default' || canaux().length) return;
        try { if (localStorage.getItem('dlb_notifs_invite')) return; } catch { return; }
        setTimeout(() => {
            if (document.querySelector('.notif-chip')) return;
            document.body.insertAdjacentHTML('beforeend', `
                <div class="app-chip notif-chip" role="dialog" aria-label="Activer les notifications">
                    <button type="button" class="app-x" aria-label="Plus tard"><i class="fas fa-xmark"></i></button>
                    <span class="notif-chip-ico"><i class="fas fa-bell"></i></span>
                    <span class="app-chip-txt"><strong>Être prévenu des concerts ?</strong><small>Un rappel la veille, rien de plus</small></span>
                    <button type="button" class="app-chip-go" data-notifs="public" data-notifs-chip>Activer</button>
                </div>`);
            const c = document.querySelector('.notif-chip');
            const fermer = () => { try { localStorage.setItem('dlb_notifs_invite', '1'); } catch { /* rien */ } c.classList.remove('vue'); setTimeout(() => c.remove(), 400); };
            c.querySelector('.app-x').addEventListener('click', fermer);
            c.querySelector('[data-notifs-chip]').addEventListener('click', () => { try { localStorage.setItem('dlb_notifs_invite', '1'); } catch { /* rien */ } }, true);
            requestAnimationFrame(() => c.classList.add('vue'));
        }, 4000);
    }

    /* ---------- resynchronisation (l'adresse d'envoi peut changer) ---------- */
    async function synchro() {
        const liste = memo.get();
        if (!liste.length || etat() !== 'ok') return;
        if (Notification.permission !== 'granted') { memo.set([]); return; }
        let der = 0;
        try { der = Number(localStorage.getItem('dlb_notifs_synchro')) || 0; } catch { /* rien */ }
        if (Date.now() - der < 7 * 864e5) return;
        try {
            const sub = await abonnement(true);
            await envoyer({ action: 'abonner', abonnement: sub.toJSON(), canaux: liste, appareil: appareil() });
            localStorage.setItem('dlb_notifs_synchro', String(Date.now()));
        } catch { /* on réessaiera */ }
    }

    const demarrer = () => {
        rendre();
        invitation();
        if (techno) synchro();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();

    return { rendre, etat, canaux };
})();

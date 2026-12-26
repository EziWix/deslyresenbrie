/* =========================================================
   Page Agenda : la carte des concerts.
   Les communes viennent de l'agenda (EVENTS), les photos de galerie/photos.json
   (dossier dont le nom finit par la date du concert), le fond de js/carte-fond.js.
   ========================================================= */
(() => {
    const boite = document.getElementById('carteConcerts');
    const FOND = window.CARTE_FOND;
    if (!boite || !FOND) return;
    const CALME = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const BASE = 'Boissy-le-Châtel';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const pl = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
    const jour = d => new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const cle = v => String(v || '').replace(/\s*\(.*?\)\s*/g, '').trim();

    boite.innerHTML = `
        <div class="carte-vue">
            <svg class="carte-fond" aria-hidden="true" preserveAspectRatio="none">
                ${Object.entries(FOND.departements).map(([d, p]) => `<path class="carte-dep${d === '77' ? ' ici' : ''}" d="${p}"/>`).join('')}
                <g class="carte-communes"></g><path class="carte-route"/><g class="carte-tiges"></g>
            </svg>
            <div class="carte-points"></div>
            <img class="carte-lyre" src="images/logo-mark.png" alt="" hidden>
            <button type="button" class="carte-tout" hidden><i class="fas fa-expand"></i> Toute la carte</button>
            <div class="carte-zoom"><button type="button" data-zoom="0.6" aria-label="Zoomer"><i class="fas fa-plus"></i></button><button type="button" data-zoom="1.67" aria-label="Dézoomer"><i class="fas fa-minus"></i></button></div>
            <div class="carte-aide" aria-hidden="true">Deux doigts pour déplacer la carte</div>
        </div>
        <div class="carte-infos"><div class="carte-fiche" aria-live="polite"></div>
            <button type="button" class="btn btn-primary carte-tour"></button>
            <div class="carte-villes"></div></div>`;
    const $ = s => boite.querySelector(s);
    const vue = $('.carte-vue'), svg = $('.carte-fond'), points = $('.carte-points'), lyre = $('.carte-lyre');

    let villes = [], choix = null, photos = [], tour = null, bouge = false;
    const LARGE_MAX = 2200;   // dézoom maximal
    let cam = { x: 500, y: 300, w: 1000 };

    /* ---------- données ---------- */
    const agenda = () => window.AGENDA || (typeof EVENTS !== 'undefined' ? EVENTS : []);
    async function situer(nom, ville) {
        const l = FOND.lieux[nom];
        if (l) return l;
        const dep = (String(ville).match(/\((\d{2,3}|2[AB])\)/) || [])[1];
        try {   // commune ajoutée depuis à l'agenda : position demandée au service public des communes
            const r = await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(nom)}&fields=nom,centre,codeDepartement&boost=population&limit=20`);
            const c = (await r.json()).filter(c => slug(c.nom) === slug(nom)).sort((a, b) => poids(b, dep) - poids(a, dep))[0];
            if (!c) return null;
            const [lon, lat] = c.centre.coordinates;
            return FOND.lieux[nom] = { x: (lon - 2.15) * Math.cos(48.9 * Math.PI / 180) * 950, y: (49.25 - lat) * 950, c: '' };
        } catch { return null; }
    }
    const poids = (c, dep) => (c.codeDepartement === dep ? 9 : 0) + (c.codeDepartement === '77' ? 2 : 0) + (FOND.departements[c.codeDepartement] ? 1 : 0);

    async function preparer() {
        const ajd = new Date(); ajd.setHours(0, 0, 0, 0);
        const m = new Map();
        for (const e of [...agenda()].sort((a, b) => a.date.localeCompare(b.date))) {
            const n = cle(e.ville);
            if (!n) continue;
            if (!m.has(n)) m.set(n, { nom: n, ville: e.ville, dates: [] });
            m.get(n).dates.push({ ...e, passe: new Date(e.date + 'T00:00:00') < ajd });
        }
        const l = [...m.values()];
        const pos = await Promise.all(l.map(v => situer(v.nom, v.ville)));
        villes = l.map((v, i) => pos[i] && { ...v, ...pos[i], joue: v.dates.some(d => d.passe) }).filter(Boolean);
        if (choix) choix = villes.find(v => v.nom === choix.nom) || null;
        construire();
    }
    fetch('galerie/photos.json').then(r => r.json()).then(d => { photos = d.photos || []; fiche(); }).catch(() => {});
    const photosDu = date => { const [a, m, j] = date.split('-'); return photos.filter(p => (p.album || '').trim().endsWith(`${j}/${m}/${a}`)); };

    /* ---------- dessin ---------- */
    let reperes = [];
    function construire() {
        $('.carte-communes').innerHTML = villes.filter(v => v.c).map(v => `<path class="carte-commune${v.joue ? ' joue' : ''}" data-v="${esc(v.nom)}" d="${v.c}"/>`).join('');
        $('.carte-tiges').innerHTML = villes.map(() => '<line/>').join('');
        points.innerHTML = Object.keys(FOND.reperes).map(n => `<span class="carte-repere">${esc(n)}</span>`).join('')
            + `<span class="carte-base" title="${BASE}, la commune de l'association"><i class="fas fa-house"></i></span>`
            + villes.map((v, i) => `<button type="button" class="carte-pin${v.joue ? ' joue' : ''}" data-v="${esc(v.nom)}" style="--i:${i}" aria-label="${esc(v.nom)}, ${pl(v.dates.length, 'date')}"><span class="carte-goutte"><i class="fas fa-music"></i>${v.dates.length > 1 ? `<b>${v.dates.length}</b>` : ''}</span><span class="carte-nom">${esc(v.nom)}</span></button>`).join('');
        const els = [...points.children];
        reperes = Object.values(FOND.reperes).map((p, i) => ({ x: p[0], y: p[1], el: els[i] }));
        const b = FOND.lieux[BASE];
        reperes.base = { x: b.x, y: b.y, el: points.querySelector('.carte-base') };
        const pins = points.querySelectorAll('.carte-pin'), tiges = svg.querySelectorAll('.carte-tiges line');
        villes.forEach((v, i) => { v.el = pins[i]; v.tige = tiges[i]; v.txt = v.el.querySelector('.carte-nom'); });
        $('.carte-villes').innerHTML = villes.map(v => `<button type="button" class="carte-puce${v.joue ? ' joue' : ''}" data-v="${esc(v.nom)}">${esc(v.nom)}</button>`).join('');
        if (!tour && !bouge) cam = cadrage(choix);
        placer(); fiche();
    }
    function cadrage(v) {
        const ratio = vue.clientHeight / (vue.clientWidth || 1);
        if (v) return { x: v.x, y: v.y - 6, w: Math.max(300, 230 / ratio) };
        if (!villes.length) return { x: 500, y: 300, w: 900 };
        const xs = villes.map(p => p.x), ys = villes.map(p => p.y);
        const l = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
        return { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2, w: Math.max(l * (vue.clientWidth < 500 ? 1.42 : 1.24) + 40, (h * 1.5) / ratio, 260) };
    }
    const ecran = p => { const k = vue.clientWidth / cam.w; return [(p.x - cam.x) * k + vue.clientWidth / 2, (p.y - cam.y) * k + vue.clientHeight / 2]; };
    function placer() {
        const W = vue.clientWidth, H = vue.clientHeight, k = W / cam.w;
        if (!W) return;
        svg.setAttribute('viewBox', `${cam.x - cam.w / 2} ${cam.y - H / k / 2} ${cam.w} ${H / k}`);
        // pastilles trop proches : on les écarte un peu, une tige montre l'endroit exact
        const pos = villes.map(v => ecran(v)), dep = pos.map(p => [...p]), min = W < 500 ? 27 : 34;
        for (let t = 0; t < 40; t++) for (let i = 0; i < dep.length; i++) for (let j = i + 1; j < dep.length; j++) {
            const dx = dep[j][0] - dep[i][0] || .01, dy = dep[j][1] - dep[i][1] || .01, d = Math.hypot(dx, dy);
            if (d < min) { const e = (min - d) / 2 / d; dep[i][0] -= dx * e; dep[i][1] -= dy * e; dep[j][0] += dx * e; dep[j][1] += dy * e; }
        }
        const pris = [];
        const libre = r => r[0] > 2 && r[2] < W - 2 && !pris.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
        villes.forEach((v, i) => {
            const [x, y] = dep[i];
            v.el.style.transform = `translate(${x}px,${y}px)`;
            pris.push([x - 15, y - 40, x + 15, y]);
            const [a, b] = pos[i];
            v.tige.setAttribute('x1', cam.x + (a - W / 2) / k); v.tige.setAttribute('y1', cam.y + (b - H / 2) / k);
            v.tige.setAttribute('x2', cam.x + (x - W / 2) / k); v.tige.setAttribute('y2', cam.y + (y - H / 2) / k);
        });
        const base = reperes.base;
        const [bx, by] = ecran(base);
        base.el.style.transform = `translate(${bx}px,${by}px)`;
        base.el.hidden = pris.some(q => bx + 9 > q[0] && bx - 9 < q[2] && by + 9 > q[1] && by - 9 < q[3]);
        // noms : celui qui est choisi d'abord, puis tous ceux qui ne se chevauchent pas
        villes.map((v, i) => [v, dep[i]]).sort((a, b) => (b[0] === choix) - (a[0] === choix)).forEach(([v, [x, y]]) => {
            const l = v.nom.length * 3.5 + 7, r = [x - l, y + 2, x + l, y + 20], ok = v === choix || libre(r);
            v.txt.classList.toggle('cache', !ok);
            if (ok) pris.push(r);
        });
        reperes.forEach(p => {
            const [x, y] = ecran(p), l = p.el.textContent.length * 3.6 + 10, r = [x - l, y - 9, x + l, y + 9], ok = y > 10 && y < H - 10 && libre(r);
            p.el.style.transform = `translate(${x}px,${y}px)`;
            p.el.classList.toggle('cache', !ok);
            if (ok) pris.push(r);
        });
        if (tour?.lyre) { const [x, y] = ecran(tour.lyre); lyre.style.transform = `translate(${x}px,${y - (tour.lyre.saut || 0)}px)`; }
    }

    /* ---------- déplacements ---------- */
    let anim = 0;
    const doux = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    function glisser(vers, duree, pendant) {
        cancelAnimationFrame(anim);
        const de = { ...cam }, t0 = performance.now();
        if (CALME) duree = 0;
        return new Promise(fin => {
            const pas = now => {
                const t = duree ? Math.min(1, Math.max(0, (now - t0) / duree)) : 1, e = doux(t);
                const recul = pendant ? 1 + Math.sin(Math.PI * t) * Math.min(1.1, Math.hypot(vers.x - de.x, vers.y - de.y) / 300) : 1;
                cam = { x: de.x + (vers.x - de.x) * e, y: de.y + (vers.y - de.y) * e, w: de.w * (vers.w / de.w) ** e * recul };
                pendant?.(e, t);
                placer();
                if (t < 1) anim = requestAnimationFrame(pas); else fin();
            };
            if (duree) anim = requestAnimationFrame(pas); else pas(t0);
        });
    }
    function marquer() {
        boite.querySelectorAll('[data-v]').forEach(e => e.classList.toggle('actif', e.dataset.v === choix?.nom));
        $('.carte-tout').hidden = !(choix || bouge) || !!tour;
    }
    function choisir(v, { bouger = true } = {}) {
        if (bouger) bouge = false;
        choix = v; marquer(); fiche();
        if (bouger) glisser(cadrage(v), 900);
    }

    /* ---------- fiche ---------- */
    function dateHTML(e) {
        const ph = photosDu(e.date);
        const lien = ph.length ? `galerie#${slug(ph[0].cat)}/${slug(ph[0].album)}` : '';
        const pas = Math.max(1, Math.floor(ph.length / 4));
        const vignettes = ph.filter((p, i) => i % pas === 0).slice(0, 4);
        return `<li class="carte-date"><span class="carte-etat${e.passe ? ' joue' : ''}">${e.passe ? 'Déjà joué' : 'À venir'}</span>
            <strong>${esc(e.titre)}</strong><small>${jour(e.date)}${e.heure && !e.passe ? ' · ' + esc(e.heure) : ''}${e.lieu ? ' · ' + esc(e.lieu) : ''} · ${esc(e.type)}</small>
            ${vignettes.length ? `<a class="carte-photos" href="${lien}">${vignettes.map(p => `<img src="${esc(p.src)}" alt="" loading="lazy">`).join('')}</a>
            <a class="carte-lien" href="${lien}">Voir les ${ph.length} photos <i class="fas fa-arrow-right"></i></a>${ph[0].credit ? `<small class="carte-credit">Photos : ${esc(ph[0].credit)}</small>` : ''}` : ''}
            ${!e.passe && e.billetterie ? `<a class="carte-lien" href="${esc(e.billetterie)}" target="_blank" rel="noopener"><i class="fas fa-ticket"></i> Réserver</a>` : ''}</li>`;
    }
    function fiche() {
        const f = $('.carte-fiche');
        if (choix) f.innerHTML = `<h3><i class="fas fa-location-dot"></i> ${esc(choix.nom)}</h3><ul>${(tour?.date ? [tour.date] : choix.dates).map(dateHTML).join('')}</ul>`;
        else {
            const d = villes.flatMap(v => v.dates), joues = d.filter(e => e.passe).length;
            f.innerHTML = `<h3>${pl(villes.length, 'commune')}</h3><p>${pl(joues, 'date')} déjà ${joues > 1 ? 'jouées' : 'jouée'}, ${d.length - joues} à venir. Touchez une commune pour voir ses dates et ses photos.</p>
            <p class="carte-legende"><span class="joue"><i></i> Déjà joué</span><span><i></i> À venir</span></p>`;
        }
        $('.carte-tour').innerHTML = tour ? '<i class="fas fa-stop"></i> Arrêter la tournée' : '<i class="fas fa-play"></i> Suivre la tournée';
    }

    /* ---------- la tournée : la lyre voyage d'une date à l'autre ---------- */
    const attendre = ms => new Promise(r => setTimeout(r, ms));
    async function lancerTour() {
        const etapes = villes.flatMap(v => v.dates.map(d => ({ v, d }))).sort((a, b) => a.d.date.localeCompare(b.d.date));
        if (!etapes.length) return;
        const moi = tour = { lyre: { x: etapes[0].v.x, y: etapes[0].v.y } };
        const trace = [];
        const route = pt => $('.carte-route').setAttribute('d', 'M' + [...trace, pt].map(p => `${p.x} ${p.y}`).join('L'));
        lyre.hidden = false;
        for (const { v, d } of etapes) {
            const de = { ...moi.lyre };
            await glisser(cadrage(v), choix === v ? 250 : 1700, (e, t) => {
                moi.lyre = { x: de.x + (v.x - de.x) * e, y: de.y + (v.y - de.y) * e, saut: Math.sin(Math.PI * t) * 26 };
                route(moi.lyre);
            });
            if (tour !== moi) return;
            trace.push({ x: v.x, y: v.y });
            moi.date = d;
            choisir(v, { bouger: false }); placer();
            await attendre(2600);
            if (tour !== moi) return;
        }
        finTour();
        choisir(null);
    }
    function finTour() {
        tour = null; lyre.hidden = true;
        $('.carte-route').removeAttribute('d');
        marquer(); fiche();
    }

    boite.addEventListener('click', e => {
        if (e.target.closest('.carte-tour')) {
            if (tour) { cancelAnimationFrame(anim); finTour(); choisir(null); }
            else { if (vue.getBoundingClientRect().top < 100) vue.scrollIntoView({ block: 'center', behavior: CALME ? 'auto' : 'smooth' }); lancerTour(); fiche(); marquer(); }
            return;
        }
        const el = e.target.closest('[data-v]'), tout = e.target.closest('.carte-tout');
        if (!el && !tout) return;
        if (tour) { cancelAnimationFrame(anim); finTour(); }
        const v = el && villes.find(v => v.nom === el.dataset.v);
        choisir(v && v !== choix ? v : null);
        if (el?.classList.contains('carte-puce') && vue.getBoundingClientRect().top < 60) vue.scrollIntoView({ block: 'center', behavior: CALME ? 'auto' : 'smooth' });
    });

    /* ---------- zoomer, dézoomer, déplacer à la main ---------- */
    const borne = (v, a, b) => Math.min(b, Math.max(a, v));
    const LIMITES = svg.querySelector('.carte-dep').parentNode.getBBox();
    const borner = c => {
        const w = borne(c.w, 110, LARGE_MAX);
        return { w, x: borne(c.x, LIMITES.x, LIMITES.x + LIMITES.width), y: borne(c.y, LIMITES.y, LIMITES.y + LIMITES.height) };
    };
    function main() {   // l'utilisateur prend la main : tout mouvement automatique s'arrête
        cancelAnimationFrame(anim);
        if (tour) finTour();
        bouge = true; marquer();
    }
    // zoom qui garde sous le doigt (ou la souris) l'endroit visé
    function zoomer(f, px = vue.clientWidth / 2, py = vue.clientHeight / 2, dx = 0, dy = 0) {
        const W = vue.clientWidth, k = W / cam.w, w = borne(cam.w * f, 110, LARGE_MAX), k2 = W / w;
        const ox = px - W / 2, oy = py - vue.clientHeight / 2;
        return borner({ w, x: cam.x + ox / k - (ox + dx) / k2, y: cam.y + oy / k - (oy + dy) / k2 });
    }
    $('.carte-zoom').addEventListener('click', e => {
        const b = e.target.closest('[data-zoom]');
        if (!b) return;
        main(); glisser(zoomer(+b.dataset.zoom), 300);
    });
    vue.addEventListener('wheel', e => {   // Ctrl + molette ou pincement du pavé tactile ; la molette seule fait défiler la page
        if (!e.ctrlKey) return;
        e.preventDefault(); main();
        const c = vue.getBoundingClientRect();
        cam = zoomer(Math.exp(borne(e.deltaY, -60, 60) * .008), e.clientX - c.left, e.clientY - c.top); placer();
    }, { passive: false });
    // souris : on attrape la carte
    let prise = null, glisse = false;
    vue.addEventListener('pointerdown', e => {
        glisse = false;
        if (e.pointerType !== 'mouse' || e.button || e.target.closest('.carte-zoom, .carte-tout')) return;
        prise = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', e => {
        if (!prise || e.pointerType !== 'mouse') return;
        const dx = e.clientX - prise.x, dy = e.clientY - prise.y;
        if (!glisse && Math.hypot(dx, dy) < 5) return;
        if (!glisse) { glisse = true; main(); vue.classList.add('prise'); }
        prise = { x: e.clientX, y: e.clientY };
        cam = zoomer(1, undefined, undefined, dx, dy); placer();
    });
    const lacher = () => { prise = null; vue.classList.remove('prise'); };
    window.addEventListener('pointerup', lacher); window.addEventListener('pointercancel', lacher);
    vue.addEventListener('click', e => { if (glisse) { glisse = false; e.stopPropagation(); } }, true);
    vue.addEventListener('dragstart', e => e.preventDefault());
    // téléphone : deux doigts zooment et déplacent, un seul doigt fait défiler la page
    let doigts = null, depart = null, aide = 0;
    const lire = t => { const c = vue.getBoundingClientRect(); return { x: (t[0].clientX + t[1].clientX) / 2 - c.left, y: (t[0].clientY + t[1].clientY) / 2 - c.top, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 }; };
    vue.addEventListener('touchstart', e => {
        depart = e.touches.length === 1 ? e.touches[0] : null;
        if (e.touches.length === 2) { e.preventDefault(); main(); doigts = lire(e.touches); vue.classList.remove('aide'); }
    }, { passive: false });
    vue.addEventListener('touchmove', e => {
        if (e.touches.length === 2 && doigts) {
            e.preventDefault();
            const n = lire(e.touches);
            cam = zoomer(doigts.d / n.d, doigts.x, doigts.y, n.x - doigts.x, n.y - doigts.y); placer();
            doigts = n;
        } else if (depart && Math.abs(e.touches[0].clientX - depart.clientX) > 24) {
            depart = null; vue.classList.add('aide'); clearTimeout(aide); aide = setTimeout(() => vue.classList.remove('aide'), 1600);
        }
    }, { passive: false });
    vue.addEventListener('touchend', e => { if (e.touches.length < 2) doigts = null; });
    vue.addEventListener('gesturestart', e => e.preventDefault());

    let large = 0;
    new ResizeObserver(() => { if (vue.clientWidth === large) return; large = vue.clientWidth; if (!tour) { bouge = false; cam = cadrage(choix); marquer(); } placer(); }).observe(vue);
    new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); boite.classList.add('vue'); } }, { threshold: .25 }).observe(vue);

    window.DLBCarte = preparer;   // rappelé par main.js quand l'agenda change
    preparer();
})();

/* =========================================================
   Des Lyres en Brie — scripts communs
   ========================================================= */

// Adresse propre : « …/index.html » → « …/ » et « …/agenda.html » → « …/agenda » (anciens liens, favoris)
// (pas en local : le serveur de test ne sait pas servir les adresses sans .html)
if (/\.html$/.test(location.pathname) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    history.replaceState(null, '', location.pathname.replace(/index\.html$/, '').replace(/\.html$/, '') + location.search + location.hash);
}

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE_POINTER = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

document.addEventListener('DOMContentLoaded', () => {
    initHeader();
    renderEvents();
    renderGallery();
    renderPubs();
    initPlayer();
    initContactForm();
    initArticles();
    initGuestbook();
    initMarquee();
    initNotes();
    initHeroParallax();
    initTilt();
    initCounters();
    initReveal();  // en dernier : observe aussi les blocs générés ci-dessus
    rafraichirAgenda();
    document.querySelectorAll('.year').forEach(el => { el.textContent = new Date().getFullYear(); });
});

/* ---------- En-tête : fond au défilement, menu mobile, progression, retour en haut ---------- */
function initHeader() {
    const header = document.getElementById('header');
    const burger = document.getElementById('hamburger');
    const nav = document.getElementById('mainNav');
    const progress = document.getElementById('scrollProgress');
    const toTop = document.getElementById('toTop');

    let ticking = false;
    const update = () => {
        ticking = false;
        const y = window.scrollY;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        header.classList.toggle('scrolled', y > 40);
        if (progress) progress.style.transform = `scaleX(${max > 0 ? Math.min(y / max, 1) : 0})`;
        if (toTop) toTop.classList.toggle('show', y > 600);
    };
    update();
    window.addEventListener('scroll', () => {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update);

    if (toTop) toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: REDUCED_MOTION ? 'auto' : 'smooth' }));

    const setOpen = open => {
        nav.classList.toggle('open', open);
        burger.classList.toggle('open', open);
        burger.setAttribute('aria-expanded', open);
    };
    burger.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
    nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('click', e => { if (!header.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
}

/* ---------- Apparition des blocs (en cascade dans une même grille) ---------- */
function initReveal() {
    const items = [...document.querySelectorAll('.reveal:not(.visible)')];
    const settle = el => {
        // une fois apparu, on retire les classes pour rendre la main aux effets de survol
        const delay = parseFloat(el.style.getPropertyValue('--d')) || 0;
        setTimeout(() => { el.classList.remove('reveal', 'visible'); el.style.removeProperty('--d'); }, 900 + delay * 1000);
    };
    if (!('IntersectionObserver' in window) || REDUCED_MOTION) {
        items.forEach(el => el.classList.remove('reveal'));
        return;
    }
    // décalage selon la position parmi les frères qui apparaissent aussi
    items.forEach(el => {
        const siblings = [...el.parentElement.children].filter(c => c.classList.contains('reveal'));
        const i = siblings.indexOf(el);
        if (i > 0) el.style.setProperty('--d', Math.min(i * 0.09, 0.6) + 's');
    });
    const io = new IntersectionObserver(entries => {
        entries.forEach(e => {
            if (!e.isIntersecting) return;
            e.target.classList.add('visible');
            io.unobserve(e.target);
            settle(e.target);
        });
    }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
    items.forEach(el => io.observe(el));
}

/* ---------- Agenda toujours à jour : relit js/data.js sans cache (modifié depuis le site en mode éditeur) ---------- */
function listeDepuisTexte(texte, nom) {
    const m = String(texte).match(new RegExp(`const ${nom} = (\\[[\\s\\S]*?\\n\\]);`));
    if (!m) return null;
    try { const l = JSON.parse(m[1]); return Array.isArray(l) ? l : null; } catch { return null; }
}
function agendaDepuisTexte(texte) {
    const m = String(texte).match(/const EVENTS = (\[[\s\S]*?\n\]);/);
    if (!m) return null;
    try { const l = JSON.parse(m[1]); return Array.isArray(l) ? l : null; } catch { return null; }
}
function reafficherAgenda() {
    renderEvents();
    window.DLBCarte?.();
    document.querySelectorAll('[data-stat][data-count]').forEach(el => { el.textContent = (el.dataset.prefix || '') + el.dataset.count + (el.dataset.suffix || ''); });
    initReveal();
}
async function rafraichirAgenda() {
    if (!document.getElementById('nextEvents') && !document.getElementById('upcomingEvents') && !document.querySelector('.hero-badge') && !document.getElementById('playlist') && !document.getElementById('pubs')) return;
    try {
        const r = await fetch(`js/data.js?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const texte = await r.text();
        const morceaux = listeDepuisTexte(texte, 'TRACKS');
        if (morceaux && window.DLBLecteur && !window.LECTEUR_EDITEUR && typeof TRACKS !== 'undefined' && JSON.stringify(morceaux) !== JSON.stringify(TRACKS)) {
            window.TRACKS_LIVE = morceaux;
            window.DLBLecteur.changer(morceaux);
        }
        const pubs = listeDepuisTexte(texte, 'PUBS');
        if (pubs && document.getElementById('pubs') && !window.PUBS_EDITEUR && typeof PUBS !== 'undefined' && JSON.stringify(pubs) !== JSON.stringify(PUBS)) {
            window.PUBS_LIVE = pubs;
            renderPubs();
            initReveal();
        }
        const liste = agendaDepuisTexte(texte);
        if (!liste || window.AGENDA_EDITEUR) return;
        if (JSON.stringify(liste) === JSON.stringify(agendaSource())) return;
        window.AGENDA = liste;
        reafficherAgenda();
    } catch { /* hors connexion : la liste déjà chargée suffit */ }
}

/* ---------- Compteurs animés : <span data-count="14" data-suffix=" %"> ---------- */
function animateCount(el) {
    const target = Number(el.dataset.count);
    const prefix = el.dataset.prefix || '', suffix = el.dataset.suffix || '';
    if (REDUCED_MOTION || !isFinite(target)) { el.textContent = prefix + el.dataset.count + suffix; return; }
    const t0 = performance.now(), dur = 1400;
    const tick = now => {
        const p = Math.min((now - t0) / dur, 1);
        el.textContent = prefix + Math.round(target * (1 - Math.pow(1 - p, 3))) + suffix;
        if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

function initCounters() {
    const els = document.querySelectorAll('[data-count]');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) { els.forEach(animateCount); return; }
    const io = new IntersectionObserver(entries => {
        entries.forEach(e => {
            if (!e.isIntersecting) return;
            io.unobserve(e.target);
            animateCount(e.target);
        });
    }, { threshold: 0.4 });
    els.forEach(el => io.observe(el));
}

/* ---------- Bandeau défilant : le contenu est doublé pour boucler sans raccord ---------- */
function initMarquee() {
    document.querySelectorAll('.marquee-track').forEach(track => {
        [...track.children].forEach(c => {
            const clone = c.cloneNode(true);
            clone.setAttribute('aria-hidden', 'true');
            clone.tabIndex = -1;
            track.appendChild(clone);
        });
    });
}

/* ---------- Notes de musique qui montent dans le héros ---------- */
function initNotes() {
    const box = document.querySelector('.notes');
    if (!box || REDUCED_MOTION) return;
    const glyphs = ['♪', '♫', '♩', '♬'];
    const n = window.innerWidth < 700 ? 10 : 20;
    for (let i = 0; i < n; i++) {
        const s = document.createElement('span');
        s.textContent = glyphs[i % glyphs.length];
        s.style.left = (Math.random() * 96 + 2) + '%';
        s.style.fontSize = (18 + Math.random() * 34) + 'px';
        s.style.animationDuration = (11 + Math.random() * 14) + 's';
        s.style.animationDelay = (-Math.random() * 25) + 's';
        box.appendChild(s);
    }
}

/* ---------- Héros : la lueur et le logo suivent légèrement la souris ---------- */
function initHeroParallax() {
    const hero = document.querySelector('.hero');
    if (!hero || !FINE_POINTER || REDUCED_MOTION) return;
    const title = hero.querySelector('.hero-title');
    hero.addEventListener('pointermove', e => {
        const r = hero.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
        hero.style.setProperty('--mx', x.toFixed(3));
        hero.style.setProperty('--my', y.toFixed(3));
        if (title) title.style.transform = `translate(${(x * -10).toFixed(1)}px, ${(y * -6).toFixed(1)}px)`;
    });
}

/* ---------- Cartes qui s'inclinent sous la souris ---------- */
function initTilt() {
    if (!FINE_POINTER || REDUCED_MOTION) return;
    document.querySelectorAll('.tilt').forEach(el => {
        el.addEventListener('pointermove', e => {
            if (el.classList.contains('reveal')) return;
            const r = el.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
            el.style.transform = `perspective(700px) translateY(-6px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 9).toFixed(2)}deg)`;
        });
        el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
}

/* ---------- Agenda ---------- */
const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

function parseDate(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
}

const ticketHTML = ev => ev.billetterie ? `<a class="event-ticket" href="${ev.billetterie}" target="_blank" rel="noopener"><i class="fas fa-ticket"></i> Billetterie</a>` : '';

function eventHTML(ev, past, isNext) {
    const d = parseDate(ev.date);
    const lieu = [ev.lieu, ev.ville].filter(Boolean).join(', ');
    const titre = ev.lien
        ? `<a href="${ev.lien}" target="_blank" rel="noopener">${ev.titre} <i class="fas fa-arrow-up-right-from-square" style="font-size:.7em"></i></a>`
        : ev.titre;
    return `
        <article class="event reveal${past ? ' past' : ''}${isNext ? ' next' : ''}">
            <div class="event-date">
                <span class="event-day">${d.getDate()}</span>
                <span class="event-month">${MOIS[d.getMonth()]} ${d.getFullYear()}</span>
            </div>
            <div>
                <h3 class="event-title">${titre}</h3>
                <div class="event-meta">
                    ${ev.heure ? `<span><i class="far fa-clock"></i>${ev.heure}</span>` : ''}
                    ${lieu ? `<span><i class="fas fa-location-dot"></i>${lieu}</span>` : ''}
                </div>
            </div>
            <div class="event-tags">
                ${isNext ? '<span class="event-tag" style="background:var(--red);color:#fff"><i class="fas fa-bolt"></i> Prochain</span>' : ''}
                ${ev.type ? `<span class="event-tag">${ev.type}</span>` : ''}
                ${ev.aConfirmer && !past ? '<span class="event-tag event-tbc"><i class="fas fa-circle-question"></i> À confirmer</span>' : ''}
                ${past ? '' : ticketHTML(ev)}
            </div>
        </article>`;
}

/* Page agenda : dates regroupées par formation (pastille date + titre + lieu) */
const FORMATIONS = [
    { type: 'Harmonie', label: 'Harmonie', icon: 'fa-music' },
    { type: 'Marching band', label: 'Marching Band', icon: 'fa-drum' },
    { type: 'Fanfare', label: 'Fanfare', icon: 'fa-bullhorn' },
    { type: 'Animation', label: 'Animations', icon: 'fa-star' },
];

function agendaItemHTML(ev, past) {
    const d = parseDate(ev.date);
    const lieu = [ev.lieu, ev.ville].filter(Boolean).join(', ');
    const titre = ev.lien
        ? `<a href="${ev.lien}" target="_blank" rel="noopener">${ev.titre} <i class="fas fa-arrow-up-right-from-square" style="font-size:.7em"></i></a>`
        : ev.titre;
    return `
        <article class="agenda-item reveal${past ? ' past' : ''}" data-k="${String(ev.date + '|' + ev.titre).replace(/"/g, '&quot;')}">
            <div class="agenda-badge">
                <span class="agenda-day">${d.getDate()}</span>
                <span class="agenda-month">${MOIS[d.getMonth()]}</span>
                <span class="agenda-year">${d.getFullYear()}</span>
            </div>
            <div class="agenda-info">
                <h4>${titre}${ev.aConfirmer && !past ? ' <span class="event-tag event-tbc"><i class="fas fa-circle-question"></i> À confirmer</span>' : ''}</h4>
                ${lieu ? `<p><i class="fas fa-location-dot"></i>${lieu}</p>` : ''}
                ${ev.heure ? `<p><i class="fas fa-clock"></i>${ev.heure}</p>` : ''}
                ${past ? '' : ticketHTML(ev)}
            </div>
        </article>`;
}

function agendaGroupsHTML(list, past) {
    const known = FORMATIONS.map(f => f.type);
    const groups = FORMATIONS.concat(
        [...new Set(list.map(e => e.type || 'Autres').filter(t => !known.includes(t)))].map(t => ({ type: t, label: t, icon: 'fa-calendar-day' })));
    return groups.map(g => {
        const items = list.filter(e => (e.type || 'Autres') === g.type);
        if (!items.length) return '';
        return `
            <div class="agenda-group">
                <h3 class="agenda-group-title"><i class="fas ${g.icon}"></i> ${g.label}</h3>
                <div class="agenda-list">${items.map(ev => agendaItemHTML(ev, past)).join('')}</div>
            </div>`;
    }).join('');
}

function emptyHTML(text) {
    return `<div class="events-empty"><i class="far fa-calendar"></i>${text}</div>`;
}

// « dans 11 jours », « demain », « aujourd'hui »
function daysLabel(n) {
    return n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : `dans ${n} jours`;
}

// Agenda : liste de js/data.js ; window.AGENDA la remplace quand une version plus récente est chargée (voir rafraichirAgenda)
function agendaSource() { return window.AGENDA || (typeof EVENTS !== 'undefined' ? EVENTS : null); }

function renderEvents() {
    const EVENTS = agendaSource();
    if (!EVENTS) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const sorted = [...EVENTS].sort((a, b) => parseDate(a.date) - parseDate(b.date));
    const upcoming = sorted.filter(ev => parseDate(ev.date) >= today);
    const past = sorted.filter(ev => parseDate(ev.date) < today).reverse();
    const next = upcoming[0];
    const daysTo = ev => Math.round((parseDate(ev.date) - today) / 86400000);
    const shortDate = ev => { const d = parseDate(ev.date); return `${d.getDate()} ${MOIS[d.getMonth()]}`; };

    // Accueil : les 3 prochaines dates
    // Accueil : petits rappels « billetterie » discrets en haut, pour chaque date à venir qui en a une (3 au plus)
    const heroBadge = document.querySelector('.hero-badge');
    const avecBillet = upcoming.filter(ev => ev.billetterie).slice(0, 3);
    document.getElementById('heroTickets')?.remove();
    if (heroBadge && avecBillet.length) {
        heroBadge.insertAdjacentHTML('afterend', `
            <div id="heroTickets" class="hero-tickets">${avecBillet.map(ev => `
                <a class="hero-ticket" href="${ev.billetterie}" target="_blank" rel="noopener">
                    <i class="fas fa-ticket"></i>
                    <span class="hero-ticket-txt"><strong>${shortDate(ev)}</strong> · <span class="hero-ticket-long">${ev.titre}</span><span class="hero-ticket-short">${ev.titre.split(' – ').pop()}</span></span>
                    <span class="hero-ticket-go">Réserver <i class="fas fa-arrow-right"></i></span>
                </a>`).join('')}
            </div>`);
    }

    const home = document.getElementById('nextEvents');
    if (home) {
        home.innerHTML = upcoming.length
            ? upcoming.slice(0, 3).map((ev, i) => eventHTML(ev, false, i === 0)).join('')
            : emptyHTML('Les prochaines dates arrivent très bientôt.');
    }

    // Accueil : pastille « prochain rendez-vous » du héros
    const pill = document.getElementById('nextPill');
    if (pill) {
        pill.innerHTML = next
            ? `<small>Prochain rendez-vous · ${daysLabel(daysTo(next))}</small><strong>${shortDate(next)} — ${next.titre}</strong>`
            : `<small>Agenda</small><strong>Les prochaines dates arrivent bientôt</strong>`;
    }

    // Accueil : chiffres calculés depuis l'agenda
    const setStat = (name, value, opts = {}) => {
        const el = document.querySelector(`[data-stat="${name}"]`);
        if (!el) return;
        if (typeof value === 'number') { el.dataset.count = value; Object.assign(el.dataset, opts); el.textContent = (opts.prefix || '') + '0'; }
        else el.textContent = value;
    };
    setStat('upcoming', upcoming.length);
    if (next) {
        const n = daysTo(next);
        if (n === 0) setStat('days', 'Jour J'); else setStat('days', n, { prefix: 'J-' });
    } else setStat('days', '—');

    // Accueil : prochaine date de chaque formation
    document.querySelectorAll('[data-next-type]').forEach(el => {
        const ev = upcoming.find(e => e.type === el.dataset.nextType);
        el.textContent = ev ? `${shortDate(ev)} · ${ev.ville || ev.lieu || ''}` : 'Bientôt annoncée';
    });
    document.querySelectorAll('[data-count-type]').forEach(el => {
        el.textContent = upcoming.filter(e => e.type === el.dataset.countType).length;
    });

    // Page agenda : à venir + déjà joué
    const up = document.getElementById('upcomingEvents');
    if (up) {
        up.innerHTML = upcoming.length
            ? agendaGroupsHTML(upcoming, false)
            : emptyHTML('Aucune date annoncée pour le moment. Suivez-nous sur Facebook pour être prévenus.');
    }
    const pastBox = document.getElementById('pastEvents');
    if (pastBox) {
        const block = document.getElementById('pastBlock');
        if (past.length) pastBox.innerHTML = agendaGroupsHTML(past, true);
        else if (block) block.hidden = true;
    }
}

/* ---------- Publicités (orchestres amis, partenaires) ---------- */
function renderPubs() {
    const box = document.getElementById('pubs');
    if (!box || typeof PUBS === 'undefined') return;
    const source = window.PUBS_LIVE || PUBS;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const list = source.filter(p => p && p.titre && (!(p.fin || p.date) || parseDate(p.fin || p.date) >= today));
    if (!list.length) {
        box.innerHTML = `<div class="events-empty"><i class="fas fa-bullhorn"></i>Bientôt ici : les concerts et les projets de nos amis musiciens.</div>`;
        return;
    }
    box.innerHTML = list.map(p => {
        const d = p.date ? parseDate(p.date) : null;
        const quand = p.quand ? esc(p.quand)
            : d ? `${d.getDate()} ${MOIS_LONGS[d.getMonth()]} ${d.getFullYear()}${p.heure ? ' · ' + esc(p.heure) : ''}` : (p.heure ? esc(p.heure) : '');
        // boutons : « liens » (plusieurs) ou « lien » + « bouton » (un seul)
        const liens = (p.liens || (p.lien ? [{ texte: p.bouton || 'En savoir plus', url: p.lien }] : [])).filter(l => l && l.url);
        const bouton = (l, i) => `<a class="btn ${l.style === 'secondaire' || (!l.style && i > 0 && !/r[ée]serv/i.test(l.texte || '')) ? 'btn-outline' : 'btn-primary'}" href="${esc(l.url)}" target="_blank" rel="noopener">${l.icone ? `<i class="${esc(l.icone)}"></i> ` : ''}${esc(l.texte || 'En savoir plus')}</a>`;
        return `
        <article class="pub reveal" data-k="${esc(p.titre)}">
            ${p.image ? `<a class="pub-visuel" href="${esc(p.image)}" target="_blank" rel="noopener" title="Voir l'affiche en grand"><img src="${esc(p.image)}" alt="Affiche : ${esc(p.titre)}" loading="lazy"></a>` : ''}
            <div class="pub-corps">
                ${p.qui ? `<span class="pub-qui"><i class="fas fa-music"></i> ${esc(p.qui)}</span>` : ''}
                <h2 class="pub-titre">${esc(p.titre)}</h2>
                ${quand || p.lieu ? `<div class="pub-infos">
                    ${quand ? `<span><i class="far fa-calendar"></i> ${quand}</span>` : ''}
                    ${p.lieu ? `<span><i class="fas fa-location-dot"></i> ${esc(p.lieu)}</span>` : ''}
                </div>` : ''}
                ${p.texte ? `<p>${esc(p.texte)}</p>` : ''}
                ${p.details && p.details.length ? `<ul class="pub-details">${p.details.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
                ${liens.length ? `<div class="pub-boutons">${liens.map(bouton).join('')}</div>` : ''}
            </div>
        </article>`;
    }).join('');
}

/* ---------- Galerie + visionneuse ---------- */
function renderGallery() {
    const box = document.getElementById('gallery');
    if (!box || typeof PHOTOS === 'undefined') return;

    if (!PHOTOS.length) {
        box.innerHTML = Array.from({ length: 3 }, () => `
            <div class="gallery-placeholder">
                <div><i class="fas fa-camera"></i>Les premières photos arrivent bientôt</div>
            </div>`).join('');
        return;
    }

    box.innerHTML = PHOTOS.map((p, i) => `
        <figure class="gallery-item" data-index="${i}">
            <img src="${p.src}" alt="${p.legende || 'Photo Des Lyres en Brie'}" loading="lazy">
        </figure>`).join('');

    const lb = document.getElementById('lightbox');
    const img = lb.querySelector('img');
    let current = 0;

    const show = i => {
        current = (i + PHOTOS.length) % PHOTOS.length;
        img.src = PHOTOS[current].src;
        img.alt = PHOTOS[current].legende || '';
    };
    const close = () => lb.classList.remove('open');

    box.querySelectorAll('.gallery-item').forEach(el => el.addEventListener('click', () => {
        show(Number(el.dataset.index));
        lb.classList.add('open');
    }));
    lb.querySelector('.lb-close').addEventListener('click', close);
    lb.querySelector('.lb-prev').addEventListener('click', () => show(current - 1));
    lb.querySelector('.lb-next').addEventListener('click', () => show(current + 1));
    lb.addEventListener('click', e => { if (e.target === lb) close(); });
    document.addEventListener('keydown', e => {
        if (!lb.classList.contains('open')) return;
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowLeft') show(current - 1);
        if (e.key === 'ArrowRight') show(current + 1);
    });
}

/* ---------- Lecteur audio (accueil) ---------- */
function initPlayer() {
    const audio = document.getElementById('audio');
    if (!audio || typeof TRACKS === 'undefined') return;
    let pistes = (window.TRACKS_LIVE || TRACKS).slice();
    const player = document.getElementById('player');

    const playBtn = document.getElementById('playBtn');
    const list = document.getElementById('playlist');
    const title = document.getElementById('trackTitle');
    const fill = document.getElementById('progressFill');
    const progress = document.getElementById('progress');
    const tCur = document.getElementById('timeCurrent');
    const tTot = document.getElementById('timeTotal');
    const vol = document.getElementById('volume');
    let current = 0;

    const fmt = s => isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00';

    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let items = [];
    const dessiner = () => {
        list.innerHTML = pistes.map((t, i) => `
        <li><button type="button" data-i="${i}">
            <span class="track-num">${i + 1}</span>
            <span class="track-name">${esc(t.titre)}</span>
            <i class="fas fa-volume-high track-eq"></i>
        </button></li>`).join('');
        items = [...list.querySelectorAll('button')];
        items.forEach(b => b.addEventListener('click', () => load(Number(b.dataset.i), true)));
        player.classList.toggle('player-vide', !pistes.length);
    };

    const load = (i, play) => {
        if (!pistes.length) { audio.removeAttribute('src'); title.textContent = 'Aucun morceau pour le moment'; return; }
        current = (i + pistes.length) % pistes.length;
        audio.src = pistes[current].src;
        title.textContent = pistes[current].titre;
        fill.style.width = '0%';
        tCur.textContent = '0:00';
        items.forEach((b, k) => b.classList.toggle('active', k === current));
        if (play) audio.play();
    };

    playBtn.addEventListener('click', () => (audio.paused ? audio.play() : audio.pause()));
    document.getElementById('prevTrack').addEventListener('click', () => load(current - 1, true));
    document.getElementById('nextTrack').addEventListener('click', () => load(current + 1, true));

    const setPlaying = on => {
        playBtn.innerHTML = `<i class="fas fa-${on ? 'pause' : 'play'}"></i>`;
        playBtn.setAttribute('aria-label', on ? 'Pause' : 'Lecture');
        document.getElementById('player').classList.toggle('playing', on);
    };
    audio.addEventListener('play', () => setPlaying(true));
    audio.addEventListener('pause', () => setPlaying(false));
    audio.addEventListener('ended', () => load(current + 1, true));
    audio.addEventListener('loadedmetadata', () => { tTot.textContent = fmt(audio.duration); });
    audio.addEventListener('timeupdate', () => {
        if (!audio.duration) return;
        fill.style.width = (audio.currentTime / audio.duration) * 100 + '%';
        tCur.textContent = fmt(audio.currentTime);
    });

    const seek = x => {
        const r = progress.getBoundingClientRect();
        if (audio.duration) audio.currentTime = Math.min(Math.max((x - r.left) / r.width, 0), 1) * audio.duration;
    };
    progress.addEventListener('click', e => seek(e.clientX));
    progress.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight') audio.currentTime += 5;
        if (e.key === 'ArrowLeft') audio.currentTime -= 5;
    });

    audio.volume = Number(vol.value);
    vol.addEventListener('input', () => { audio.volume = Number(vol.value); });

    dessiner();
    load(0, false);

    // liste remplacée (version plus récente, ou mode éditeur) : on garde le morceau en cours s'il existe encore
    window.DLBLecteur = {
        changer(nouvelle) {
            const enCours = !audio.paused && pistes[current] ? pistes[current].src : null;
            pistes = nouvelle.slice();
            dessiner();
            const k = enCours ? pistes.findIndex(t => t.src === enCours) : -1;
            if (k >= 0) { current = k; items.forEach((b, j) => b.classList.toggle('active', j === k)); }
            else load(Math.min(current, Math.max(pistes.length - 1, 0)), false);
        },
    };
}

/* ---------- Formulaires (Web3Forms : les messages arrivent par mail) ---------- */
function initWebForm(form, statusEl, { subject, ok }) {
    const btn = form.querySelector('button[type="submit"]');
    const setStatus = (type, text) => {
        statusEl.className = 'form-status ' + type;
        statusEl.textContent = text;
    };

    form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!form.reportValidity()) return;

        if (typeof WEB3FORMS_KEY === 'undefined' || !WEB3FORMS_KEY) {
            setStatus('err', "Le formulaire n'est pas encore activé. Écrivez-nous directement par mail en attendant.");
            return;
        }

        const data = new FormData(form);
        data.append('access_key', WEB3FORMS_KEY);
        data.append('subject', subject(data));
        data.append('from_name', 'Site Des Lyres en Brie');

        btn.disabled = true;
        const label = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi…';

        try {
            const res = await fetch('https://api.web3forms.com/submit', { method: 'POST', body: data });
            const json = await res.json();
            if (json.success) {
                form.reset();
                setStatus('ok', ok);
            } else {
                setStatus('err', "L'envoi a échoué. Réessayez ou écrivez-nous par mail.");
            }
        } catch {
            setStatus('err', "Impossible d'envoyer le message (connexion ?). Réessayez dans un instant.");
        } finally {
            btn.disabled = false;
            btn.innerHTML = label;
        }
    });
}

/* ---------- « On parle de nous » : l'article s'ouvre par-dessus la page ---------- */
function initArticles() {
    document.querySelectorAll('[data-article]').forEach(lien => lien.addEventListener('click', e => {
        if (typeof HTMLDialogElement === 'undefined' || e.ctrlKey || e.metaKey) return;   // sinon : l'image s'ouvre normalement
        e.preventDefault();
        const d = document.createElement('dialog');
        d.className = 'article-vue';
        d.setAttribute('aria-label', lien.dataset.article);
        d.innerHTML = '<button type="button" class="article-fermer" aria-label="Fermer"><i class="fas fa-xmark"></i></button><div class="article-defile"><picture><source media="(max-width: 760px)"><img></picture></div>';
        const img = d.querySelector('img');
        if (lien.dataset.tel) d.querySelector('source').srcset = lien.dataset.tel; else d.querySelector('source').remove();
        img.src = lien.getAttribute('href'); img.alt = lien.dataset.article;
        d.addEventListener('click', ev => { if (ev.target === d || ev.target.closest('.article-fermer')) d.close(); });
        d.addEventListener('close', () => { d.remove(); lien.focus({ preventScroll: true }); });
        document.body.append(d);
        d.showModal();
    }));
}

function initContactForm() {
    const form = document.getElementById('contactForm');
    if (!form) return;

    // contact.html?sujet=rejoindre|prestation présélectionne le sujet
    const preset = { rejoindre: "Rejoindre l'association", prestation: 'Demande de prestation' }[
        new URLSearchParams(location.search).get('sujet')];
    if (preset) form.querySelector('#sujet').value = preset;

    // envoi par mail à contact@deslyresenbrie.fr, via le script Google du site
    const SCRIPT = typeof CLASSEMENT_URL !== 'undefined' ? CLASSEMENT_URL : '';
    const statusEl = document.getElementById('formStatus');
    const btn = form.querySelector('button[type="submit"]');
    const setStatus = (type, text) => { statusEl.className = 'form-status ' + type; statusEl.textContent = text; };
    form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        if (!SCRIPT) { setStatus('err', "Le formulaire n'est pas disponible. Écrivez-nous à contact@deslyresenbrie.fr."); return; }
        const d = Object.fromEntries(new FormData(form));
        btn.disabled = true;
        const label = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi…';
        try {
            const r = await fetch(SCRIPT, { method: 'POST', body: JSON.stringify({
                action: 'contact', nom: d.nom, prenom: d.prenom, email: d.email, telephone: d.telephone, sujet: d.sujet, message: d.message, piege: d.botcheck ? 1 : 0,
            }) });
            const json = await r.json();
            if (!json.ok) throw new Error(json.erreur || '');
            form.reset();
            setStatus('ok', 'Merci ! Votre message a bien été envoyé, nous vous répondons vite.');
        } catch (err) {
            setStatus('err', err && err.message && !/fetch|network|json|token/i.test(err.message) ? err.message
                : "L'envoi n'a pas marché. Réessayez dans un instant, ou écrivez-nous à contact@deslyresenbrie.fr.");
        } finally {
            btn.disabled = false;
            btn.innerHTML = label;
        }
    });
}

/* ---------- Livre d'or ---------- */
const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function initGuestbook() {
    const list = document.getElementById('guestbook');
    const SCRIPT = typeof CLASSEMENT_URL !== 'undefined' ? CLASSEMENT_URL : '';
    const afficher = msgs => {
        if (!list) return;
        msgs = [...msgs].sort((a, b) => parseDate(b.date) - parseDate(a.date));
        document.getElementById('guestCount').textContent =
            msgs.length ? `${msgs.length} message${msgs.length > 1 ? 's' : ''}` : 'Vos messages';
        list.innerHTML = msgs.length
            ? msgs.map(m => {
                const d = parseDate(m.date);
                return `
                <article class="guest-message">
                    <div class="guest-header">
                        <strong>${escapeHTML(m.nom)}</strong>
                        <span class="guest-date">${d.getDate()} ${MOIS_LONGS[d.getMonth()]} ${d.getFullYear()}</span>
                    </div>
                    <p>${escapeHTML(m.message).replace(/\n/g, '<br>')}</p>
                </article>`;
            }).join('')
            : `<div class="events-empty"><i class="fas fa-feather-pointed"></i>Aucun message pour l'instant : soyez le premier à écrire dans notre livre d'or !</div>`;
    };
    const fixes = typeof GUESTBOOK !== 'undefined' ? GUESTBOOK : [];
    if (list) {
        afficher(fixes);
        // messages publiés : tableau Google du site (validés en mode éditeur)
        if (SCRIPT) fetch(`${SCRIPT}?livredor=1&t=${Date.now()}`).then(r => r.json()).then(d => {
            if (d && d.ok && Array.isArray(d.messages)) afficher(fixes.concat(d.messages));
        }).catch(() => { /* hors connexion : on garde la liste du site */ });
    }

    const form = document.getElementById('guestForm');
    if (!form) return;
    const statut = document.getElementById('guestStatus');
    const dire = (type, texte) => { statut.className = 'form-status ' + type; statut.textContent = texte; };
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const nom = form.elements.nom.value.trim(), message = form.elements.message.value.trim();
        if (nom.length < 2 || message.length < 3) { dire('err', 'Indiquez votre nom et un message.'); return; }
        if (!SCRIPT) { dire('err', "Le livre d'or n'est pas encore activé."); return; }
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        dire('ok', 'Envoi…');
        try {
            const r = await fetch(SCRIPT, { method: 'POST', body: JSON.stringify({ action: 'livredor', nom, message, piege: form.elements.botcheck?.checked ? 1 : 0 }) });
            const d = await r.json();
            if (!d.ok) throw new Error(d.erreur || 'refus');
            form.reset();
            if (Array.isArray(d.messages)) afficher(fixes.concat(d.messages));
            dire('ok', "Merci pour votre message ! Il est publié dans le livre d'or ci-dessous.");
        } catch (err) {
            dire('err', err && err.message && err.message !== 'refus' && !/fetch|network|json/i.test(err.message) ? err.message : "L'envoi n'a pas marché. Réessayez dans un instant.");
        } finally {
            btn.disabled = false;
        }
    });
}


/* =========================================================
   Application installable (PWA)
   - service worker (sw.js) : site plus rapide, pages déjà vues lisibles hors connexion
   - bouton « Installer l'appli » (Android / ordinateur) quand le navigateur le permet
   - sur iPhone : petite bulle qui explique « Partager → Sur l'écran d'accueil »
   ========================================================= */
(() => {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
    }

    // mode application : barre d'onglets en bas, panneau « Plus »
    const sheet = document.getElementById('appSheet'), plus = document.querySelector('[data-app-plus]');
    if (sheet && plus) {
        const ouvrir = on => { sheet.classList.toggle('open', on); sheet.setAttribute('aria-hidden', on ? 'false' : 'true'); plus.setAttribute('aria-expanded', on ? 'true' : 'false'); plus.classList.toggle('ouvert', on); };
        plus.addEventListener('click', () => ouvrir(!sheet.classList.contains('open')));
        sheet.addEventListener('click', e => { if (e.target.closest('[data-app-fermer], a')) ouvrir(false); });
        window.addEventListener('keydown', e => { if (e.key === 'Escape') ouvrir(false); });
    }

    const installee = document.documentElement.classList.contains('en-appli') || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (installee) { document.documentElement.classList.add('en-appli'); return; }

    const memo = {
        get: k => { try { return localStorage.getItem(k); } catch { return null; } },
        set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* rien */ } },
    };
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const mobile = window.matchMedia('(max-width: 900px)').matches;
    let invite = null;

    function bulleIOS() {
        if (document.querySelector('.app-ios')) return;
        document.body.insertAdjacentHTML('beforeend', `
            <div class="app-ios" role="dialog" aria-label="Installer l'appli sur iPhone">
                <button type="button" class="app-x" aria-label="Fermer"><i class="fas fa-xmark"></i></button>
                <img src="images/appli/icon-192.png" alt="" width="48" height="48">
                <div>
                    <strong>Installer l'appli Des Lyres en Brie</strong>
                    <p>Dans Safari, touchez <i class="fas fa-arrow-up-from-bracket"></i> <b>Partager</b>, puis <b>Sur l'écran d'accueil</b>. <a href="appli">Voir le tuto</a></p>
                </div>
            </div>`);
        const b = document.querySelector('.app-ios');
        b.querySelector('.app-x').addEventListener('click', () => b.remove());
    }

    async function installer() {
        if (invite) {
            invite.prompt();
            const choix = await invite.userChoice.catch(() => null);
            invite = null;
            if (choix && choix.outcome === 'accepted') { memo.set('appli-pastille', 'fermee'); cacher(); }
        } else if (ios) { memo.set('appli-pastille', 'fermee'); document.querySelector('.app-chip')?.remove(); bulleIOS(); }
    }

    // petite pastille sur téléphone, une fois par appareil tant qu'elle n'a pas été fermée
    // bandeau en bas de l'écran, façon bannière d'appli ; fermé = plus jamais proposé sur cet appareil
    function pastille() {
        if (!mobile || memo.get('appli-pastille') === 'fermee' || document.querySelector('.app-chip')) return;
        document.body.insertAdjacentHTML('beforeend', `
            <div class="app-chip" role="dialog" aria-label="Installer l'application">
                <button type="button" class="app-x" aria-label="Ne plus proposer"><i class="fas fa-xmark"></i></button>
                <img class="app-chip-icon" src="images/appli/icon-192.png" alt="" width="44" height="44">
                <span class="app-chip-txt"><strong>Des Lyres en Brie</strong><small>Notre appli, gratuite</small></span>
                <button type="button" class="app-chip-go" data-app-install>Installer</button>
            </div>`);
        const c = document.querySelector('.app-chip');
        c.querySelector('[data-app-install]').addEventListener('click', installer);
        c.querySelector('.app-x').addEventListener('click', () => { memo.set('appli-pastille', 'fermee'); c.classList.remove('vue'); setTimeout(() => c.remove(), 400); });
        setTimeout(() => c.classList.add('vue'), 2500);
    }

    function montrer() {
        document.querySelectorAll('.app-install-li').forEach(li => { li.hidden = false; });
        pastille();
    }
    function cacher() {
        document.querySelectorAll('.app-install-li, .app-chip, .app-ios').forEach(el => el.hidden = true);
    }

    document.addEventListener('click', e => { if (e.target.closest('.app-install-link[data-app-install]')) installer(); });
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; montrer(); });
    window.addEventListener('appinstalled', () => { memo.set('appli-pastille', 'fermee'); cacher(); });
    if (ios && !/crios|fxios|edgios/i.test(navigator.userAgent)) montrer();  // Safari iPhone : pas d'invite automatique
})();

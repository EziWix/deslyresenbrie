/* =========================================================
   Décors de saison (hors Noël, qui est dans js/noel.js).
   La saison est choisie toute seule d'après la date : voir SAISON dans js/data.js.
   Pour voir un décor avant l'heure : ajouter ?saison=printemps (ou musique, ete, automne) à l'adresse.
   ========================================================= */
(() => {
    const S = typeof SAISON === 'undefined' ? '' : SAISON;
    const DECORS = {
        printemps: { nb: 26, couleurs: ['#ffc4d6', '#ff9fbd', '#ffe0ea', '#fff'], forme: 'petale' },
        musique: { nb: 46, couleurs: ['#e3131f', '#ffd34d', '#4cb8ff', '#4cd97b', '#ff8ad8', '#ff9a3d'], forme: 'confetti' },
        ete: { nb: 26, couleurs: ['#ffd76a', '#ffb93d'], forme: 'luciole' },
        automne: { nb: 24, couleurs: ['#d9541e', '#e8912d', '#b5361c', '#c9a227'], forme: 'feuille' },
    };
    const D = DECORS[S];
    if (!D) return;
    document.documentElement.classList.add('saison-' + S);

    /* ---------- guirlande sous le menu ---------- */
    const fleur = c => `<svg viewBox="-10 -10 20 20" width="17" height="17">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="0" cy="-5.4" rx="3.5" ry="4.6" fill="${c}" transform="rotate(${a})"/>`).join('')}<circle r="2.6" fill="#ffc83d"/></svg>`;
    const fanion = c => `<svg viewBox="0 0 18 18" width="19" height="17"><path d="M0 0H18L9 17Z" fill="${c}"/></svg>`;
    const feuille = c => `<svg viewBox="-10 -11 20 22" width="17" height="18"><path d="M0 -10C7 -6 8 2 0 9C-8 2 -7 -6 0 -10Z" fill="${c}"/><path d="M0 -7V11" stroke="#6b2a12" stroke-width="1"/></svg>`;
    const PIECES = {
        printemps: i => fleur(['#ff9fbd', '#ffffff', '#ffc4d6', '#c9a7ff'][i % 4]),
        musique: i => fanion(D.couleurs[i % 6]),
        automne: i => feuille(D.couleurs[i % 4]),
        ete: () => '<b></b>',
    };
    const barre = document.querySelector('.header-inner');
    if (barre) {
        const box = document.createElement('div');
        box.className = 'saison-guirlande';
        box.setAttribute('aria-hidden', 'true');
        barre.appendChild(box);
        const poser = () => {
            const w = barre.clientWidth - 40;
            if (w <= 0) return;
            const n = Math.max(7, Math.round(w / 48)), pas = w / n;
            let d = 'M0 0';
            for (let i = 0; i < n; i++) d += ` Q${(i + .5) * pas} 12 ${(i + 1) * pas} 0`;
            box.innerHTML = `<svg class="fil" width="${w}" height="16" viewBox="0 -2 ${w} 16"><path d="${d}" fill="none" stroke="${S === 'printemps' ? '#5c8f4a' : '#5a4632'}" stroke-width="1.5"/></svg>`
                + Array.from({ length: n }, (_, i) => `<span style="left:${(i + .5) * pas}px;--d:${-(i % 5) * .5}s">${PIECES[S](i)}</span>`).join('');
        };
        poser();
        let t;
        addEventListener('resize', () => { clearTimeout(t); t = setTimeout(poser, 150); });
    }
    if (S === 'musique') document.querySelector('.hero-badge')?.insertAdjacentHTML('beforebegin', '<span class="noel-greeting saison-message"><i class="fas fa-music"></i> C’est la Fête de la musique !</span>');

    /* ---------- pétales, confettis, feuilles, lucioles ---------- */
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = document.createElement('canvas');
    cv.className = 'noel-snow saison-ciel';
    cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    const ctx = cv.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 2);
    const rnd = (a, b) => a + Math.random() * (b - a), au = l => l[Math.floor(Math.random() * l.length)];
    let W = 0, H = 0, l = [];
    const lucioles = S === 'ete';
    const neuf = partout => ({
        x: rnd(-20, W + 20), y: partout ? rnd(-20, H) : lucioles ? H + 12 : -20, vx: 0, vy: 0,
        t: S === 'musique' ? rnd(5, 9) : lucioles ? rnd(1.6, 3) : rnd(6, 11), c: au(D.couleurs), note: S === 'musique' && Math.random() < .22 ? au(['♪', '♫']) : '',
        chute: lucioles ? rnd(-16, -5) : rnd(24, 50), a: rnd(0, 6.28), va: rnd(-1.4, 1.4), f: rnd(0, 6.28), vf: rnd(1.2, 3), o: rnd(.65, .95),
    });
    function taille() {
        W = innerWidth; H = innerHeight;
        cv.width = W * dpr; cv.height = H * dpr;
        const n = Math.round(D.nb * Math.min(1, Math.max(.45, W * H / 1300000)));
        l = l.filter(p => !p.vie);
        while (l.length < n) l.push(neuf(true));
        l.length = n;
    }
    function forme(p) {
        const s = p.t;
        ctx.fillStyle = p.c;
        if (p.note) { ctx.font = `700 ${s * 2.6}px serif`; ctx.fillText(p.note, -s, s); return; }
        if (D.forme === 'confetti') { ctx.scale(1, Math.cos(p.f)); ctx.fillRect(-s / 2, -s * .8, s, s * 1.6); return; }
        ctx.scale(.35 + .65 * Math.abs(Math.cos(p.f)), 1);
        ctx.beginPath();
        if (D.forme === 'petale') {
            ctx.moveTo(0, s); ctx.bezierCurveTo(-s * 1.1, s * .2, -s * .8, -s, -s * .15, -s * .8); ctx.lineTo(0, -s * .6); ctx.lineTo(s * .15, -s * .8); ctx.bezierCurveTo(s * .8, -s, s * 1.1, s * .2, 0, s);
            ctx.fill(); ctx.strokeStyle = 'rgba(214,82,124,.35)'; ctx.lineWidth = .7; ctx.stroke();
        } else {
            ctx.moveTo(0, -s * 1.2); ctx.bezierCurveTo(s, -s * .5, s * .9, s * .5, 0, s); ctx.bezierCurveTo(-s * .9, s * .5, -s, -s * .5, 0, -s * 1.2);
            ctx.fill(); ctx.strokeStyle = 'rgba(80,25,5,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(0, s * 1.5); ctx.stroke();
        }
    }
    function gerbe(x, y, n, angle, ouvert, force) {
        for (let i = 0; i < n; i++) {
            const a = angle + rnd(-ouvert, ouvert), v = rnd(.35, 1) * force;
            l.push(Object.assign(neuf(true), { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vie: rnd(2.5, 4) }));
        }
    }
    document.addEventListener('pointerdown', e => {
        if (e.target.closest?.('#parade, input, textarea, select, canvas')) return;
        gerbe(e.clientX, e.clientY, 10, -Math.PI / 2, 1.6, 260);
    }, { passive: true });

    let avant = performance.now(), temps = 0, defile = scrollY;
    function image(now) {
        const dt = Math.min(.05, (now - avant) / 1000); avant = now; temps += dt;
        const dy = (scrollY - defile) * .3; defile = scrollY;
        const vent = Math.sin(temps * .23) * 18 + Math.sin(temps * .07) * 12;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        for (let i = l.length - 1; i >= 0; i--) {
            const p = l[i], frein = 1 - Math.min(1, dt * 1.5);
            p.vx *= frein; p.vy *= frein; p.f += p.vf * dt; p.a += p.va * dt * .6;
            p.x += ((lucioles ? vent * .4 : vent) + Math.sin(p.f * .7) * 20 + p.vx) * dt;
            p.y += (p.chute + p.vy) * dt - dy;
            if (p.vie !== undefined && (p.vie -= dt) <= 0) { l.splice(i, 1); continue; }
            if (p.y > H + 30 || p.y < -60) {
                if (p.vie !== undefined) { l.splice(i, 1); continue; }
                const bas = p.y < -60; Object.assign(p, neuf(false)); p.y = bas ? H + 12 : -20;
            }
            if (p.x < -40) p.x = W + 30; else if (p.x > W + 40) p.x = -30;
            const o = p.o * Math.min(1, p.vie ?? 1);
            if (lucioles) {
                const b = o * (.35 + .65 * Math.max(0, Math.sin(p.f)));
                const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.t * 5);
                g.addColorStop(0, `rgba(255,214,100,${b})`); g.addColorStop(.25, `rgba(255,185,61,${b * .5})`); g.addColorStop(1, 'rgba(255,185,61,0)');
                ctx.fillStyle = g; ctx.fillRect(p.x - p.t * 5, p.y - p.t * 5, p.t * 10, p.t * 10);
            } else { ctx.save(); ctx.globalAlpha = o; ctx.translate(p.x, p.y); ctx.rotate(p.a); forme(p); ctx.restore(); }
        }
        if (!document.hidden) requestAnimationFrame(image);
    }
    taille();
    if (S === 'musique' && document.querySelector('.hero')) setTimeout(() => { gerbe(0, H * .8, 45, -1.05, .35, 1100); gerbe(W, H * .8, 45, -2.1, .35, 1100); }, 700);
    let rt;
    addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(taille, 150); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { avant = performance.now(); requestAnimationFrame(image); } });
    requestAnimationFrame(image);
})();

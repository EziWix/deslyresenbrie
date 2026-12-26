/* =========================================================
   Lecteur « Écouter » : barres et projecteurs qui suivent la musique.
   Les niveaux viennent de audio/spectres/<morceau>.bin (outils/spectres.py) : le son lui-même
   n'est pas touché, la lecture continue donc écran éteint sur iPhone.
   Morceau sans fichier : analyse en direct si le navigateur le permet, sinon mouvement simple.
   ========================================================= */
(() => {
    const audio = document.getElementById('audio');
    const panneau = document.querySelector('.player-main');
    if (!audio || !panneau || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const BANDES = 16, IPS = 15;
    const place = document.createElement('div');
    place.className = 'player-scene';
    place.setAttribute('aria-hidden', 'true');
    panneau.prepend(place);
    const cv = document.createElement('canvas');
    cv.className = 'player-lumieres';
    cv.setAttribute('aria-hidden', 'true');
    panneau.prepend(cv);
    const ctx = cv.getContext('2d');
    const bouton = document.getElementById('playBtn');

    /* ---------- niveaux ---------- */
    const spectres = new Map();
    let direct = null;
    const nom = () => decodeURIComponent((audio.currentSrc || audio.src).split('/').pop().split('?')[0]).replace(/\.\w+$/, '');
    async function charger() {
        const n = nom();
        if (!n || spectres.has(n)) return;
        spectres.set(n, null);
        try {
            const r = await fetch(`audio/spectres/${encodeURIComponent(n)}.bin`);
            if (r.ok && !/html/.test(r.headers.get('content-type') || '')) { spectres.set(n, new Uint8Array(await r.arrayBuffer())); return; }
        } catch { /* hors connexion */ }
        ecouterEnDirect();
    }
    function ecouterEnDirect() {
        const capture = audio.captureStream || audio.mozCaptureStream;
        if (direct || !capture || audio.mozCaptureStream) return;
        try {
            const ac = new AudioContext(), an = ac.createAnalyser();
            an.fftSize = 2048; an.smoothingTimeConstant = .6;
            const flux = capture.call(audio);
            const brancher = () => { if (flux.getAudioTracks().length) ac.createMediaStreamSource(new MediaStream(flux.getAudioTracks())).connect(an); };
            brancher();
            flux.addEventListener('addtrack', brancher);
            direct = { ac, an, buf: new Uint8Array(an.frequencyBinCount) };
        } catch { direct = null; }
    }
    const cible = new Float32Array(BANDES);
    function lire(now) {
        if (audio.paused) { cible.fill(0); return; }
        const s = spectres.get(nom());
        if (s) {
            const t = audio.currentTime * IPS, i = Math.floor(t), k = t - i;
            for (let b = 0; b < BANDES; b++) {
                const a = s[i * BANDES + b] || 0, z = s[(i + 1) * BANDES + b] ?? a;
                cible[b] = (a + (z - a) * k) / 255;
            }
            return;
        }
        if (direct) {
            direct.an.getByteFrequencyData(direct.buf);
            const hz = direct.ac.sampleRate / 2 / direct.buf.length;
            let total = 0;
            for (let b = 0; b < BANDES; b++) {
                const a = Math.floor(55 * (8000 / 55) ** (b / BANDES) / hz), z = Math.max(a + 1, Math.ceil(55 * (8000 / 55) ** ((b + 1) / BANDES) / hz));
                let m = 0;
                for (let i = a; i < z; i++) m += direct.buf[i];
                cible[b] = (m / (z - a) / 255) ** 1.4; total += cible[b];
            }
            if (total > .01) return;
        }
        for (let b = 0; b < BANDES; b++) cible[b] = .35 + .25 * Math.sin(now / 260 + b * .8) + .15 * Math.sin(now / 115 + b * 2.1);
    }

    /* ---------- dessin ---------- */
    let W = 0, H = 0, base = 0, haut = 0;
    function taille() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        W = panneau.clientWidth; H = panneau.clientHeight;
        cv.width = W * dpr; cv.height = H * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        base = place.offsetTop + place.offsetHeight; haut = Math.min(place.offsetHeight - 6, 190);
        dessiner(0);
    }
    const niv = new Float32Array(BANDES), pic = new Float32Array(BANDES);
    let energie = 0, coup = 0, grave = 0;
    const COULEURS = ['255,90,99', '255,190,90', '255,255,255'];

    function dessiner(now) {
        ctx.clearRect(0, 0, W, H);
        // projecteurs qui balaient la scène
        if (energie > .01) {
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 3; i++) {
                const x = W * (.12 + i * .38), a = Math.sin(now / (1700 + i * 420) + i * 2) * .5 + (i - 1) * -.22;
                const L = H * 1.05, l = .13 + coup * .06, f = Math.min(.34, energie * .3 + coup * .2);
                const g = ctx.createRadialGradient(x, -10, 0, x, -10, L);
                g.addColorStop(0, `rgba(${COULEURS[i]},${f})`); g.addColorStop(1, `rgba(${COULEURS[i]},0)`);
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.moveTo(x, -10);
                ctx.lineTo(x + Math.sin(a - l) * L, Math.cos(a - l) * L); ctx.lineTo(x + Math.sin(a + l) * L, Math.cos(a + l) * L);
                ctx.fill();
            }
            ctx.globalCompositeOperation = 'source-over';
        }
        // barres en miroir : les graves au centre, les aigus sur les côtés
        const g0 = place.offsetLeft, larg = place.offsetWidth, n = BANDES * 2, pas = larg / n, l = Math.max(3, pas * .62);
        const g = ctx.createLinearGradient(0, base - haut, 0, base);
        g.addColorStop(0, '#ffd08a'); g.addColorStop(.45, '#ff5a63'); g.addColorStop(1, '#e3131f');
        for (let i = 0; i < n; i++) {
            const b = i < BANDES ? BANDES - 1 - i : i - BANDES;
            const h = Math.max(l, niv[b] * haut), x = g0 + i * pas + (pas - l) / 2;
            ctx.globalAlpha = .35 + .65 * Math.min(1, energie * 2.2);
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.roundRect(x, base - h, l, h, l / 2); ctx.fill();
            if (pic[b] * haut > h + 5) { ctx.globalAlpha *= .8; ctx.fillStyle = '#fff'; ctx.fillRect(x, base - pic[b] * haut - 3, l, 2); }
        }
        ctx.globalAlpha = 1;
    }

    let tourne = false, avant = 0, visible = true;
    function image(now) {
        const dt = Math.min(.05, (now - avant) / 1000); avant = now;
        lire(now);
        let somme = 0;
        for (let b = 0; b < BANDES; b++) {
            niv[b] += (cible[b] - niv[b]) * Math.min(1, dt * (cible[b] > niv[b] ? 26 : 9));
            pic[b] = Math.max(niv[b], pic[b] - dt * .45);
            somme += niv[b];
        }
        energie = somme / BANDES;
        const bas = (niv[0] + niv[1] + niv[2]) / 3;
        coup = Math.max(coup - dt * 3, Math.min(1, Math.max(0, bas - grave) * 3.5));
        grave += (bas - grave) * Math.min(1, dt * 3);
        bouton.style.setProperty('--coup', coup.toFixed(3));
        dessiner(now);
        if (visible && (!audio.paused || energie > .004)) requestAnimationFrame(image);
        else { tourne = false; bouton.style.removeProperty('--coup'); }
    }
    function lancer() {
        if (tourne || !visible) return;
        tourne = true; avant = performance.now();
        requestAnimationFrame(image);
    }
    audio.addEventListener('play', () => { charger(); direct?.ac.resume(); lancer(); });
    audio.addEventListener('loadstart', () => { if (!audio.paused) charger(); });
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !audio.paused) lancer(); }).observe(panneau);
    new ResizeObserver(taille).observe(panneau);
})();

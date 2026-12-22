/* =========================================================
   Le Grand Concert : jeu de rythme (canvas 2D + Web Audio).
   Les notes avancent sur la scène vers quatre pupitres ; on
   tape quand elles arrivent. Morceaux et notes : rythme-notes.js
   (généré par outils/rythme/creer-morceaux.py).
   ========================================================= */
(() => {
    const canvas = document.getElementById('concert');
    if (!canvas || typeof RYTHME_MORCEAUX === 'undefined') return;
    const ctx = canvas.getContext('2d');
    const $ = id => document.getElementById(id);
    const CALME = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const NOEL = typeof MODE_NOEL !== 'undefined' && !!MODE_NOEL;

    // ---------- Règles ----------
    // W est fixe ; la hauteur suit l'écran : en plein écran sur téléphone, la scène s'allonge pour tout remplir
    const W = 420;
    let H = 700, HAUT = 0, HORIZON = 168, LIGNE = 572;   // HAUT = marge du haut, HORIZON = fond de scène, LIGNE = où l'on tape
    const PUPITRES = [
        { nom: 'Tuba', img: 'tuba', c: '#3fa9ff', touches: ['KeyD', 'ArrowLeft', 'Digit1'], lettre: 'D' },
        { nom: 'Trombone', img: 'trombone', c: '#46d07c', touches: ['KeyF', 'ArrowDown', 'Digit2'], lettre: 'F' },
        { nom: 'Trompette', img: 'trompette', c: '#f8c33c', touches: ['KeyJ', 'ArrowUp', 'Digit3'], lettre: 'J' },
        { nom: 'Flûte', img: 'flute', c: '#ff5a63', touches: ['KeyK', 'ArrowRight', 'Digit4'], lettre: 'K' },
    ];
    const NIVEAUX = [
        { nom: 'Facile', avance: 2100, large: 1.25 },
        { nom: 'Normal', avance: 1650, large: 1 },
        { nom: 'Difficile', avance: 1250, large: 0.9 },
    ];
    const JUGES = [
        { nom: 'Parfait !', ms: 55, pts: 100, c: '#f8c33c' },
        { nom: 'Super', ms: 100, pts: 70, c: '#46d07c' },
        { nom: 'Bien', ms: 150, pts: 40, c: '#3fa9ff' },
    ];
    const PALIER = 10;                                // notes d'affilée pour +1 au multiplicateur (max ×4)
    const DEPART = 2.2;                               // secondes d'attente avant la musique

    const store = {
        get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
        set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } },
    };
    let records = {};
    try { records = JSON.parse(store.get('rythme-records-2') || '{}') || {}; } catch (e) { records = {}; }
    const cleRecord = () => `${morceau.id}:${niveau}`;

    let morceau = RYTHME_MORCEAUX.find(m => m.id === store.get('rythme-morceau')) || RYTHME_MORCEAUX[0];
    let niveau = [0, 1, 2].includes(+(store.get('rythme-niveau') ?? 0)) ? +(store.get('rythme-niveau') ?? 0) : 0;
    let reglage = Math.max(-300, Math.min(300, parseInt(store.get('rythme-reglage') || '0', 10) || 0));

    // ---------- Son ----------
    // Tout passe par l'horloge de la carte son : les notes restent calées même si l'image saccade.
    let actx = null, volume = null, source = null, debutSon = 0;
    const tampons = {};
    function ouvreSon() {
        if (!actx) {
            // morceaux entiers (jusqu'à 10 min) : 32 kHz en mono, comme les fichiers, pour ménager la mémoire des téléphones
            const Son = window.AudioContext || window.webkitAudioContext;
            try { actx = new Son({ latencyHint: 'interactive', sampleRate: 32000 }); } catch (e) { actx = new Son(); }
            volume = actx.createGain();
            volume.connect(actx.destination);
        }
        return actx.resume();
    }
    async function telecharge(m) {
        const r = await fetch(`audio/rythme/${m.id}.mp3?v=2`);
        if (!r.ok) throw new Error(r.status);
        const total = +r.headers.get('Content-Length') || 0;
        if (!r.body || !total) return r.arrayBuffer();
        const lecteur = r.body.getReader(), bouts = [];
        let recu = 0;
        for (;;) {
            const { done, value } = await lecteur.read();
            if (done) break;
            bouts.push(value);
            recu += value.length;
            if (m === morceau) $('concertChargeTxt').textContent = recu < total ? `Les musiciens s’installent… ${Math.round(100 * recu / total)} %` : 'L’orchestre s’accorde…';
        }
        return new Blob(bouts).arrayBuffer();
    }
    async function chargeMorceau(m) {
        if (!tampons[m.id]) {
            Object.keys(tampons).forEach(id => { delete tampons[id]; });   // un seul morceau en mémoire à la fois
            tampons[m.id] = telecharge(m)
                .then(b => new Promise((ok, non) => actx.decodeAudioData(b, ok, non)))
                .catch(e => { delete tampons[m.id]; throw e; });
        }
        return tampons[m.id];
    }
    // instant du morceau (ms) que l'on ENTEND maintenant. L'horloge audio avance par petits paliers : on la lisse.
    let lisse = 0, vuPerf = 0;
    function heure(perf = performance.now()) {
        const retard = Math.min(0.4, actx.outputLatency || actx.baseLatency || 0);
        const brut = (actx.currentTime - debutSon - retard) * 1000;
        const estime = lisse + (perf - vuPerf);
        lisse = Math.abs(brut - estime) > 60 || actx.state !== 'running' ? brut : estime + (brut - estime) * 0.08;
        vuPerf = perf;
        return lisse;
    }

    // ---------- État ----------
    let etat = 'menu';                                // menu | charge | jeu | pause | fin
    let notes = [], prochaine = 0, score, serie, maxSerie, compte, ambiance, t = 0, tempsVus = 0;
    let effets = [], eclats = [], jugement = null, appuis = [0, 0, 0, 0], tenu = [false, false, false, false], pulse = 0;

    const mult = () => Math.min(4, 1 + Math.floor(serie / PALIER));
    function prepare() {
        const brut = morceau.notes[niveau];
        notes = [];
        for (let i = 0; i < brut.length; i += 2) notes.push({ t: brut[i], p: brut[i + 1], etat: 0 });
        prochaine = 0; score = 0; serie = 0; maxSerie = 0; ambiance = 0.5; tempsVus = 0;
        compte = [0, 0, 0, 0];                        // parfait, super, bien, raté
        effets = []; eclats = []; jugement = null; pulse = 0;
    }

    const ecrans = { menu: $('concertMenu'), charge: $('concertCharge'), pause: $('concertPause'), fin: $('concertFin') };
    function montre(nom) {
        etat = nom;
        Object.entries(ecrans).forEach(([k, e]) => { e.hidden = k !== nom; });
        $('concertPauseBtn').disabled = nom !== 'jeu';
        $('concertPausePlein').hidden = nom !== 'jeu';
        canvas.closest('.parade-wrap').classList.toggle('en-jeu', nom === 'jeu');
    }

    let demande = 0;
    async function lance() {
        const moi = ++demande;
        arreteSon();
        document.querySelectorAll('audio').forEach(a => a.pause());
        montre('charge');
        if (!plein) stage.scrollIntoView({ behavior: CALME ? 'auto' : 'smooth', block: 'start' });
        $('concertChargeTxt').textContent = 'Les musiciens s’installent…';
        $('concertChargeRetour').hidden = true;
        try {
            await ouvreSon();
            const tampon = await chargeMorceau(morceau);
            if (moi !== demande || etat !== 'charge') return;
            prepare();
            source = actx.createBufferSource();
            source.buffer = tampon;
            source.connect(volume);
            volume.gain.cancelScheduledValues(0);
            volume.gain.value = 0.9;
            debutSon = actx.currentTime + DEPART;
            source.start(debutSon);
            vuPerf = performance.now();
            lisse = -DEPART * 1000;
            montre('jeu');
            if (document.hidden) pause();
        } catch (e) {
            if (moi !== demande) return;
            $('concertChargeTxt').textContent = 'Impossible de charger la musique. Vérifie ta connexion.';
            $('concertChargeRetour').hidden = false;
        }
    }
    function arreteSon() {
        if (source) { try { source.stop(); } catch (e) { /* pas encore parti */ } source.disconnect(); source = null; }
    }
    function pause() {
        if (etat !== 'jeu') return;
        actx.suspend();
        tenu.fill(false);
        montre('pause');
    }
    let reprise = 0;
    function reprend() {
        if (etat !== 'pause' || reprise) return;
        let n = 3;
        const bouton = $('concertReprendre'), texte = bouton.innerHTML;
        const pas = () => {
            if (etat !== 'pause') { bouton.innerHTML = texte; reprise = 0; return; }
            if (n === 0) {
                reprise = 0;
                bouton.innerHTML = texte;
                montre('jeu');
                actx.resume().then(() => { vuPerf = performance.now(); });
                return;
            }
            bouton.textContent = `${n--}…`;
            reprise = setTimeout(pas, 700);
        };
        pas();
    }
    function menu() {
        demande++;
        arreteSon();
        dessineMenu();
        montre('menu');
    }
    function fin() {
        arreteSon();
        notes.forEach(n => { if (!n.etat) compte[3]++; });      // concert terminé avant la fin : le reste compte comme raté
        const total = notes.length;
        const precision = (compte[0] + compte[1] * 0.75 + compte[2] * 0.45) / total;
        const etoiles = [0.3, 0.5, 0.68, 0.82, 0.93].filter(s => precision >= s).length;
        const ancien = records[cleRecord()] || { score: 0 };
        const record = score > ancien.score;
        if (record) {
            records[cleRecord()] = { score, etoiles };
            store.set('rythme-records-2', JSON.stringify(records));
        }
        $('concertBravo').innerHTML = ['Encore un <span>essai&nbsp;!</span>', 'C’est un <span>début&nbsp;!</span>', 'Bien <span>joué&nbsp;!</span>', 'Très beau <span>concert&nbsp;!</span>', 'Quel <span>talent&nbsp;!</span>', 'Standing <span>ovation&nbsp;!</span>'][etoiles];
        $('concertEtoiles').innerHTML = [0, 1, 2, 3, 4].map(i => `<i class="${i < etoiles ? 'fas' : 'far'} fa-star"></i>`).join('');
        $('concertEtoiles').setAttribute('aria-label', `${etoiles} étoile${etoiles > 1 ? 's' : ''} sur 5`);
        $('concertScore').textContent = score.toLocaleString('fr-FR');
        $('concertDetail').innerHTML = `<b>${compte[0]}</b> parfaits · <b>${compte[1]}</b> super · <b>${compte[2]}</b> bien · <b>${compte[3]}</b> ratés<br>Meilleure série : <b>${maxSerie}</b> · ${Math.round(100 * (total - compte[3]) / total)} % des notes`;
        const r = $('concertRecord');
        r.textContent = record ? 'Nouveau record !' : `Ton record : ${ancien.score.toLocaleString('fr-FR')}`;
        r.classList.toggle('is-record', record);
        montre('fin');
        prepareEnvoi({ morceau: morceau.id, niveau, score, compte: compte.slice() });
    }

    // ---------- Jouer ----------
    function tape(p, quand) {
        appuis[p] = 1;
        if (etat !== 'jeu') return;
        const h = heure(performance.now()) - Math.max(0, Math.min(120, performance.now() - quand)) + reglage * -1;
        const large = NIVEAUX[niveau].large, limite = JUGES[2].ms * large;
        let choix = null;
        for (let i = prochaine; i < notes.length; i++) {
            const n = notes[i];
            if (n.t - h > limite) break;
            if (n.p !== p || n.etat || h - n.t > limite) continue;
            if (!choix || Math.abs(n.t - h) < Math.abs(choix.t - h)) choix = n;
        }
        if (!choix) return;                           // taper dans le vide ne coûte rien
        const ecart = Math.abs(choix.t - h);
        const j = JUGES.findIndex(q => ecart <= q.ms * large);
        choix.etat = 1;
        choix.ecart = h - choix.t;
        serie++;
        maxSerie = Math.max(maxSerie, serie);
        score += JUGES[j].pts * mult();
        compte[j]++;
        ambiance = Math.min(1, ambiance + [0.03, 0.02, 0.008][j]);
        jugement = { txt: JUGES[j].nom, c: JUGES[j].c, vie: 1, cote: j ? (h < choix.t ? 'un peu tôt' : 'un peu tard') : '' };
        effets.push({ p, vie: 1, c: PUPITRES[p].c });
        if (!CALME) for (let k = 0; k < (j ? 7 : 14); k++) {
            const a = -Math.PI * (0.12 + 0.76 * Math.random()), v = 90 + Math.random() * 190;
            eclats.push({ x: xPupitre(p, 1), y: LIGNE, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vie: 1, c: Math.random() < 0.3 ? '#fff' : PUPITRES[p].c, r: 1.5 + Math.random() * 2.5 });
        }
        if (serie % PALIER === 0 && serie <= PALIER * 3) effets.push({ texte: `×${mult()}`, vie: 1.4 });
        volume.gain.cancelScheduledValues(actx.currentTime);
        volume.gain.setTargetAtTime(0.9, actx.currentTime, 0.02);
        if (!clavier && navigator.vibrate && !j) navigator.vibrate(8);
    }
    function rate(n) {
        n.etat = 2;
        compte[3]++;
        if (serie >= PALIER) effets = effets.filter(e => !e.texte), effets.push({ texte: 'Série perdue', vie: 1, petit: true });
        serie = 0;
        ambiance = Math.max(0, ambiance - 0.045);
        jugement = { txt: 'Raté', c: '#c9a9ad', vie: 1, cote: '' };
        // la musique faiblit un instant, comme si le musicien avait manqué son entrée
        const maintenant = actx.currentTime;
        volume.gain.cancelScheduledValues(maintenant);
        volume.gain.setTargetAtTime(0.45, maintenant, 0.02);
        volume.gain.setTargetAtTime(0.9, maintenant + 0.22, 0.09);
    }

    function pisteDe(e) {
        const b = canvas.getBoundingClientRect();
        const x = (e.clientX - b.left) / b.width * W;
        return Math.max(0, Math.min(3, Math.floor((x - (W - 4 * PAS) / 2) / PAS)));
    }
    const doigts = new Map();
    canvas.addEventListener('pointerdown', e => {
        if (etat !== 'jeu') return;
        e.preventDefault();
        const p = pisteDe(e);
        doigts.set(e.pointerId, p);
        tenu[p] = true;
        tape(p, e.timeStamp);
    });
    const leve = e => { const p = doigts.get(e.pointerId); if (p !== undefined) { doigts.delete(e.pointerId); tenu[p] = [...doigts.values()].includes(p); } };
    window.addEventListener('pointerup', leve);
    window.addEventListener('pointercancel', leve);
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    window.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (etat === 'jeu') {
            const p = PUPITRES.findIndex(q => q.touches.includes(e.code));
            if (p >= 0) {
                e.preventDefault();
                if (!e.repeat) { tenu[p] = true; tape(p, e.timeStamp); }
            } else if (e.code === 'Space' || e.code === 'KeyP' || e.code === 'Escape') { e.preventDefault(); pause(); }
        } else if (etat === 'pause' && (e.code === 'KeyP' || (e.code === 'Space' && e.target.tagName !== 'BUTTON'))) { e.preventDefault(); reprend(); }
    });
    window.addEventListener('keyup', e => { const p = PUPITRES.findIndex(q => q.touches.includes(e.code)); if (p >= 0) tenu[p] = false; });
    window.addEventListener('blur', () => { tenu.fill(false); doigts.clear(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

    // ---------- Dessin ----------
    const PAS = 92;                                   // largeur d'une piste à la ligne
    const RECUL = 2.6;                                // force de la perspective
    const echelle = av => 1 / (1 + RECUL * Math.max(-0.12, av));   // av = 0 à la ligne, 1 à l'horizon
    const H0 = echelle(1);
    const yDe = s => HORIZON + (LIGNE - HORIZON) * (s - H0) / (1 - H0);
    const xPupitre = (p, s) => W / 2 + (p - 1.5) * PAS * s;
    const images = PUPITRES.map(q => { const i = new Image(); i.src = `images/instruments/${q.img}.webp`; return i; });
    const logo = new Image(); logo.src = 'images/logo-mark.png';
    let fond = null, ech = 1, plein = false;

    function tailleEcran() {
        const b = canvas.getBoundingClientRect();
        if (!b.width) return;
        const d = Math.min(window.devicePixelRatio || 1, 2.5);
        H = Math.max(690, Math.min(980, W * b.height / b.width));
        // marge du haut : de l'air, et au moins la hauteur de l'encoche des iPhone (appli installée)
        const encoche = parseFloat(getComputedStyle(stage).getPropertyValue('--encoche')) || 0;
        HAUT = plein ? Math.max(encoche * W / b.width, Math.min(44, Math.max(0, (H - 700) * 0.3))) : 0;
        HORIZON = 168 + HAUT;
        LIGNE = H - 128;
        canvas.closest('.parade-wrap').style.setProperty('--haut', `${HAUT * b.width / W}px`);
        const l = Math.round(b.width * d), h = Math.round(l * H / W);
        if (canvas.width !== l || canvas.height !== h) { canvas.width = l; canvas.height = h; }
        ech = canvas.width / W;
        dessineFond();
    }
    // décor fixe, dessiné une seule fois : rideau, estrade, pistes
    function dessineFond() {
        fond = document.createElement('canvas');
        fond.width = canvas.width; fond.height = canvas.height;
        const g = fond.getContext('2d');
        g.scale(ech, ech);
        let d = g.createLinearGradient(0, 0, 0, H);
        d.addColorStop(0, '#2a0a10'); d.addColorStop(0.24, '#3a0d15'); d.addColorStop(0.25, '#1d0a0d'); d.addColorStop(1, '#0f0507');
        g.fillStyle = d; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 14; i++) {                // rideau
            const x = i * W / 14, l = W / 14;
            d = g.createLinearGradient(x, 0, x + l, 0);
            d.addColorStop(0, '#5c0c16'); d.addColorStop(0.45, '#b3141f'); d.addColorStop(1, '#4a0a12');
            g.fillStyle = d; g.fillRect(x, 0, l + 0.5, HORIZON - 4);
        }
        d = g.createLinearGradient(0, 0, 0, HORIZON);
        d.addColorStop(0, 'rgba(15,5,7,.72)'); d.addColorStop(0.5, 'rgba(15,5,7,.15)'); d.addColorStop(1, 'rgba(15,5,7,.6)');
        g.fillStyle = d; g.fillRect(0, 0, W, HORIZON);
        // plancher
        const bord = (s, k) => W / 2 + k * (2 * PAS + 8) * s, bas = echelle(-0.12) * 1.32;
        g.beginPath();
        g.moveTo(bord(H0, -1), HORIZON); g.lineTo(bord(H0, 1), HORIZON);
        g.lineTo(bord(bas, 1), yDe(bas)); g.lineTo(bord(bas, -1), yDe(bas)); g.closePath();
        d = g.createLinearGradient(0, HORIZON, 0, H);
        d.addColorStop(0, '#2b1218'); d.addColorStop(1, '#3b1a20');
        g.fillStyle = d; g.fill();
        g.save(); g.clip();
        PUPITRES.forEach((q, p) => {
            g.beginPath();
            g.moveTo(xPupitre(p - 0.5, H0), HORIZON); g.lineTo(xPupitre(p + 0.5, H0), HORIZON);
            g.lineTo(xPupitre(p + 0.5, bas), yDe(bas)); g.lineTo(xPupitre(p - 0.5, bas), yDe(bas)); g.closePath();
            d = g.createLinearGradient(0, HORIZON, 0, H);
            d.addColorStop(0, q.c + '08'); d.addColorStop(1, q.c + '30');
            g.fillStyle = d; g.fill();
        });
        g.strokeStyle = 'rgba(255,244,241,.20)'; g.lineWidth = 1.4;
        for (let p = 0; p <= 4; p++) { g.beginPath(); g.moveTo(xPupitre(p - 0.5, H0), HORIZON); g.lineTo(xPupitre(p - 0.5, bas), yDe(bas)); g.stroke(); }
        g.restore();
        g.strokeStyle = '#f2c14e'; g.lineWidth = 2.5;
        [-1, 1].forEach(k => { g.beginPath(); g.moveTo(bord(H0, k), HORIZON); g.lineTo(bord(bas, k), yDe(bas)); g.stroke(); });
        // bord de l'estrade
        g.fillStyle = '#16090b'; g.fillRect(0, HORIZON - 5, W, 6);
        g.fillStyle = 'rgba(242,193,78,.75)'; g.fillRect(0, HORIZON - 6, W, 1.6);
    }

    // musiciens au fond de la scène : ils sautent quand l'ambiance monte
    const MUSICIENS = ['tuba', 'trompette', 'clarinette', 'chef', 'flute', 'cor', 'tambour'];
    function musicien(x, y, k, genre, saut) {
        ctx.save();
        ctx.translate(x, y - saut);
        ctx.scale(k, k);
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.beginPath(); ctx.ellipse(0, saut / k + 1, 13 - saut * 0.2, 3, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#16090b'; ctx.fillRect(-7, -14, 5.5, 14); ctx.fillRect(1.5, -14, 5.5, 14);
        ctx.fillStyle = genre === 'chef' ? '#23262e' : '#e3131f';
        ctx.beginPath(); ctx.roundRect(-10, -37, 20, 25, 6); ctx.fill();
        ctx.fillStyle = '#fff4f1'; ctx.fillRect(-1.6, -36, 3.2, 21);
        ctx.fillStyle = '#f0c6a4'; ctx.beginPath(); ctx.arc(0, -44, 8, 0, 7); ctx.fill();
        if (NOEL) {
            ctx.fillStyle = '#e3131f'; ctx.beginPath(); ctx.moveTo(-8.5, -48); ctx.quadraticCurveTo(-2, -64, 11, -56); ctx.quadraticCurveTo(7, -54, 8.5, -48); ctx.fill();
            ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-9.5, -50, 19, 4, 2); ctx.fill(); ctx.beginPath(); ctx.arc(11, -55, 2.6, 0, 7); ctx.fill();
        } else if (genre !== 'chef') {
            ctx.fillStyle = '#16090b'; ctx.beginPath(); ctx.roundRect(-8, -57, 16, 9, 2); ctx.fill();
            ctx.fillStyle = '#fff4f1'; ctx.beginPath(); ctx.ellipse(0, -61, 2.4, 6, 0, 0, 7); ctx.fill();
        } else { ctx.fillStyle = '#4a2c20'; ctx.beginPath(); ctx.arc(0, -47, 8, Math.PI, 0); ctx.fill(); }
        const or = '#f2c14e';
        ctx.lineCap = 'round'; ctx.strokeStyle = or; ctx.fillStyle = or;
        if (genre === 'tuba') { ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(2, -26, 9, 11, 0, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(3, -36); ctx.lineTo(10, -62); ctx.lineTo(24, -60); ctx.lineTo(14, -34); ctx.fill(); }
        else if (genre === 'trompette') { ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(3, -41); ctx.lineTo(24, -44); ctx.stroke(); ctx.beginPath(); ctx.moveTo(21, -45); ctx.lineTo(30, -51); ctx.lineTo(30, -37); ctx.fill(); }
        else if (genre === 'clarinette') { ctx.strokeStyle = '#0d0608'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(1, -40); ctx.lineTo(9, -16); ctx.stroke(); ctx.strokeStyle = '#d9d9de'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(4, -34); ctx.lineTo(8, -21); ctx.stroke(); }
        else if (genre === 'flute') { ctx.strokeStyle = '#e4e6ec'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-3, -40.5); ctx.lineTo(23, -38); ctx.stroke(); }
        else if (genre === 'cor') { ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-1, -27, 8, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-6, -23); ctx.lineTo(-18, -20); ctx.lineTo(-12, -11); ctx.fill(); }
        else if (genre === 'tambour') { ctx.fillStyle = '#fff4f1'; ctx.beginPath(); ctx.roundRect(-12, -27, 24, 14, 3); ctx.fill(); ctx.fillStyle = or; ctx.fillRect(-12, -27, 24, 2.4); ctx.fillRect(-12, -15.4, 24, 2.4); ctx.strokeStyle = '#d9b48a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-15, -38 + saut); ctx.lineTo(-4, -29); ctx.moveTo(15, -33 - saut * 0.5); ctx.lineTo(4, -29); ctx.stroke(); }
        else { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(10, -32); ctx.lineTo(21, -44 - saut * 1.6); ctx.stroke(); }
        ctx.restore();
    }

    function etiquette(txt, x, y, taille, couleur, alpha = 1, align = 'center') {
        ctx.globalAlpha = alpha;
        ctx.font = `${taille}px "Paytone One", Poppins, sans-serif`;
        ctx.textAlign = align; ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(3, taille * 0.22); ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(15,5,7,.85)'; ctx.strokeText(txt, x, y);
        ctx.fillStyle = couleur; ctx.fillText(txt, x, y);
        ctx.globalAlpha = 1;
    }
    function dessineNote(n, h, avance) {
        const av = (n.t - h) / avance;
        const s = echelle(av), x = xPupitre(n.p, s), y = yDe(s), l = 37 * s, e = 17 * s, c = PUPITRES[n.p].c;
        const a = Math.min(1, (1 - av) * 5) * (av < 0 ? Math.max(0, 1 + av * 5) : 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(x, y + 6 * s, l * 1.03, e * 1.05, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff4f1'; ctx.beginPath(); ctx.ellipse(x, y, l, e, 0, 0, 7); ctx.fill();
        ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y - 1.5 * s, l * 0.86, e * 0.8, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(x, y - 6 * s, l * 0.62, e * 0.32, 0, 0, 7); ctx.fill();
        // petite croche au centre
        ctx.fillStyle = '#16090b';
        ctx.beginPath(); ctx.ellipse(x - 3 * s, y + 2.5 * s, 6 * s, 4 * s, -0.35, 0, 7); ctx.fill();
        ctx.fillRect(x + 1.2 * s, y - 13 * s, 2.2 * s, 15 * s);
        ctx.beginPath(); ctx.moveTo(x + 1.4 * s, y - 13 * s); ctx.quadraticCurveTo(x + 11 * s, y - 9 * s, x + 9 * s, y - 1 * s); ctx.quadraticCurveTo(x + 8 * s, y - 6 * s, x + 1.4 * s, y - 7.5 * s); ctx.fill();
        ctx.globalAlpha = 1;
    }

    let avant = performance.now(), demo = 0;
    function image(perf) {
        requestAnimationFrame(image);
        const dt = Math.min(0.05, (perf - avant) / 1000);
        avant = perf;
        if (!fond) return;
        const joue = etat === 'jeu';
        if (joue) {
            t = heure(performance.now());
            const large = JUGES[2].ms * NIVEAUX[niveau].large, h = t - reglage;
            while (prochaine < notes.length && (notes[prochaine].etat || h - notes[prochaine].t > large)) {
                if (!notes[prochaine].etat) rate(notes[prochaine]);
                prochaine++;
            }
            while (tempsVus < morceau.temps.length && morceau.temps[tempsVus] <= h) { pulse = 1; tempsVus++; }
            if (prochaine >= notes.length && t > morceau.duree * 1000 - 700) fin();
        } else if (etat !== 'pause') {
            demo += dt;
            if (demo > 0.55) { demo = 0; pulse = 1; }
        }
        if (etat === 'pause') { dessine(joue); return; }
        pulse = Math.max(0, pulse - dt * 3.2);
        for (let p = 0; p < 4; p++) appuis[p] = tenu[p] ? 1 : Math.max(0, appuis[p] - dt * 6);
        effets.forEach(e => { e.vie -= dt * (e.texte ? 1.1 : 3); });
        effets = effets.filter(e => e.vie > 0);
        eclats.forEach(e => { e.x += e.vx * dt; e.y += e.vy * dt; e.vy += 420 * dt; e.vie -= dt * 1.7; });
        eclats = eclats.filter(e => e.vie > 0);
        if (jugement && (jugement.vie -= dt * 1.6) <= 0) jugement = null;
        dessine(joue);
    }

    function dessine(joue) {
        const enScene = joue || etat === 'pause', amb = enScene ? ambiance : 0.6, h = t - reglage;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(fond, 0, 0);
        ctx.setTransform(ech, 0, 0, ech, 0, 0);

        // projecteurs
        ctx.globalCompositeOperation = 'lighter';
        const osc = CALME ? 0 : performance.now() / 1400;
        ['#e3131f', '#f2c14e', '#3fa9ff', '#e3131f'].forEach((c, i) => {
            const x0 = 40 + i * 113, x1 = x0 + Math.sin(osc + i * 1.7) * 90;
            const g = ctx.createLinearGradient(0, 0, 0, 330);
            const f = Math.round((0.10 + 0.22 * amb + (CALME ? 0 : 0.10 * pulse)) * 255).toString(16).padStart(2, '0');
            g.addColorStop(0, c + f); g.addColorStop(1, c + '00');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.moveTo(x0 - 5, 0); ctx.lineTo(x0 + 5, 0); ctx.lineTo(x1 + 62, 330); ctx.lineTo(x1 - 62, 330); ctx.fill();
        });
        ctx.globalCompositeOperation = 'source-over';

        MUSICIENS.forEach((g, i) => {
            const saut = CALME ? 0 : pulse * (2 + 7 * amb) * (i % 2 ? 1 : 0.7);
            musicien(42 + i * 56, HORIZON - 6, g === 'chef' ? 1.12 : 1, g, saut);
        });

        // barres de temps qui avancent sur le plancher
        const avance = NIVEAUX[niveau].avance;
        if (enScene) {
            for (let i = Math.max(0, tempsVus - 1); i < morceau.temps.length; i++) {
                const av = (morceau.temps[i] - h) / avance;
                if (av > 1) break;
                if (av < 0) continue;
                const s = echelle(av), y = yDe(s);
                ctx.strokeStyle = `rgba(255,244,241,${0.13 * Math.min(1, (1 - av) * 4)})`; ctx.lineWidth = 2 * s;
                ctx.beginPath(); ctx.moveTo(xPupitre(-0.5, s), y); ctx.lineTo(xPupitre(3.5, s), y); ctx.stroke();
            }
        }

        // faisceau des pistes appuyées, puis pupitres
        PUPITRES.forEach((q, p) => {
            const a = appuis[p], x = xPupitre(p, 1);
            if (a > 0.02) {
                const g = ctx.createLinearGradient(0, LIGNE, 0, HORIZON + 60);
                g.addColorStop(0, q.c + Math.round(a * 110).toString(16).padStart(2, '0')); g.addColorStop(1, q.c + '00');
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.moveTo(xPupitre(p - 0.5, 1), LIGNE); ctx.lineTo(xPupitre(p + 0.5, 1), LIGNE);
                ctx.lineTo(xPupitre(p + 0.5, H0), HORIZON); ctx.lineTo(xPupitre(p - 0.5, H0), HORIZON); ctx.fill();
            }
            ctx.fillStyle = 'rgba(15,5,7,.72)'; ctx.beginPath(); ctx.ellipse(x, LIGNE, 42, 20, 0, 0, 7); ctx.fill();
            ctx.lineWidth = 4.5 + 2 * a; ctx.strokeStyle = q.c; ctx.beginPath(); ctx.ellipse(x, LIGNE, 41 - 2 * a, 19.5 - a, 0, 0, 7); ctx.stroke();
            if (a > 0.02) { ctx.globalAlpha = a * 0.55; ctx.fillStyle = q.c; ctx.fill(); ctx.globalAlpha = 1; }
        });

        if (enScene) {
            for (let i = Math.min(notes.length - 1, notesVisibles(h, avance)); i >= Math.max(0, prochaine - 4); i--) {
                if (notes[i].etat !== 1) dessineNote(notes[i], h, avance);
            }
        }

        // instruments sous les pupitres
        PUPITRES.forEach((q, p) => {
            const x = xPupitre(p, 1.06), im = images[p], k = 1 + 0.10 * appuis[p];
            if (im.complete && im.naturalWidth) ctx.drawImage(im, x - 47 * k, LIGNE + 62 - 35 * k, 94 * k, 70.5 * k);
            if (clavier) {
                ctx.fillStyle = 'rgba(255,244,241,.14)'; ctx.beginPath(); ctx.roundRect(x - 12, LIGNE + 97, 24, 22, 6); ctx.fill();
                ctx.fillStyle = '#fff4f1'; ctx.font = '700 13px Poppins, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(q.lettre, x, LIGNE + 109);
            } else {
                ctx.fillStyle = 'rgba(255,244,241,.75)'; ctx.font = '600 12px Poppins, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(q.nom, x, LIGNE + 109);
            }
        });

        effets.forEach(e => {
            if (e.texte) { etiquette(e.texte, W / 2, HORIZON + 68 - (1 - Math.min(1, e.vie)) * 26, e.petit ? 20 : 44, e.petit ? '#c9a9ad' : '#f8c33c', Math.min(1, e.vie * 1.4)); return; }
            const u = 1 - e.vie;
            ctx.globalAlpha = e.vie; ctx.strokeStyle = e.c; ctx.lineWidth = 6 * e.vie + 1;
            ctx.beginPath(); ctx.ellipse(xPupitre(e.p, 1), LIGNE, 42 + 34 * u, 20 + 18 * u, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
        });
        eclats.forEach(e => { ctx.globalAlpha = Math.min(1, e.vie * 1.5); ctx.fillStyle = e.c; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 7); ctx.fill(); });
        ctx.globalAlpha = 1;

        if (!enScene) return;
        if (jugement) {
            const v = Math.min(1, jugement.vie * 2), gonfle = 1 + Math.max(0, jugement.vie - 0.85) * 1.6;
            etiquette(jugement.txt, W / 2, LIGNE - 72, 27 * gonfle, jugement.c, v);
            if (jugement.cote) etiquette(jugement.cote, W / 2, LIGNE - 47, 12.5, '#fff4f1', v * 0.85);
        }
        // bandeau du haut : score, série, ambiance
        const m = plein ? 66 : 10, y0 = HAUT + 10;    // en plein écran, on laisse la place aux boutons Quitter et Pause
        ctx.fillStyle = 'rgba(15,5,7,.62)'; ctx.beginPath(); ctx.roundRect(m, y0, W - 2 * m, 50, 14); ctx.fill();
        etiquette(score.toLocaleString('fr-FR'), m + 14, y0 + 20, 22, '#fff', 1, 'left');
        ctx.fillStyle = 'rgba(255,244,241,.16)'; ctx.beginPath(); ctx.roundRect(m + 14, y0 + 36, W - 2 * m - 28, 6, 3); ctx.fill();
        const avc = Math.max(0, Math.min(1, t / (morceau.duree * 1000)));
        ctx.fillStyle = '#e3131f'; ctx.beginPath(); ctx.roundRect(m + 14, y0 + 36, Math.max(6, (W - 2 * m - 28) * avc), 6, 3); ctx.fill();
        etiquette(`×${mult()}`, W - m - 14, y0 + 20, 22, mult() > 1 ? '#f8c33c' : '#c9a9ad', 1, 'right');
        if (serie > 2) etiquette(`Série ${serie}`, W / 2 + 14, y0 + 20, 15, '#fff4f1');
        // applaudimètre, à droite
        const ya = HORIZON + 32;
        ctx.fillStyle = 'rgba(15,5,7,.6)'; ctx.beginPath(); ctx.roundRect(W - 21, ya, 12, 190, 6); ctx.fill();
        const g = ctx.createLinearGradient(0, ya + 190, 0, ya);
        g.addColorStop(0, '#3fa9ff'); g.addColorStop(0.5, '#46d07c'); g.addColorStop(1, '#f8c33c');
        ctx.fillStyle = g; const hh = 186 * ambiance; ctx.beginPath(); ctx.roundRect(W - 19, ya + 188 - hh, 8, Math.max(4, hh), 4); ctx.fill();
        ctx.font = '15px serif'; ctx.textAlign = 'center'; ctx.fillText('👏', W - 16, ya - 12);
        // décompte avant la musique
        const premier = notes[0].t - h;
        if (t < 0) etiquette(t < -700 ? 'Prêt ?' : 'C’est parti !', W / 2, HORIZON + 132, 40, '#fff');
        else if (premier > 900) etiquette('Tape quand la note arrive sur le cercle', W / 2, HORIZON + 132, 17, '#fff4f1', Math.min(1, (premier - 900) / 300));
    }
    function notesVisibles(h, avance) {
        let i = prochaine;
        while (i < notes.length && notes[i].t - h < avance) i++;
        return i - 1;
    }

    // ---------- Menus ----------
    const clavier = matchMedia('(hover: hover) and (pointer: fine)').matches;
    document.querySelectorAll('[data-si]').forEach(e => { e.hidden = (e.dataset.si === 'clavier') !== clavier; });
    const liste = $('concertMorceaux'), niveaux = $('concertNiveaux');
    function dessineMenu() {
        liste.innerHTML = RYTHME_MORCEAUX.map(m => {
            const r = records[`${m.id}:${niveau}`];
            return `<button type="button" role="radio" aria-checked="${m === morceau}" class="${m === morceau ? 'active' : ''}" data-m="${m.id}">
                <span class="cm-titre">${m.titre}</span>
                <span class="cm-dif" aria-label="Difficulté ${m.difficulte} sur 3">${'♪'.repeat(m.difficulte)}<i>${'♪'.repeat(3 - m.difficulte)}</i></span>
                <span class="cm-rec">${r ? `<b class="cm-et" aria-label="${r.etoiles} étoiles sur 5">${r.etoiles}★</b> ${r.score.toLocaleString('fr-FR')}` : `${Math.round(m.duree / 60)} min`}</span></button>`;
        }).join('');
        niveaux.innerHTML = NIVEAUX.map((n, i) => `<button type="button" role="radio" aria-checked="${i === niveau}" class="${i === niveau ? 'active' : ''}" data-n="${i}">${n.nom}</button>`).join('');
    }
    liste.addEventListener('click', e => {
        const b = e.target.closest('[data-m]'); if (!b) return;
        morceau = RYTHME_MORCEAUX.find(m => m.id === b.dataset.m); store.set('rythme-morceau', morceau.id); dessineMenu();
        liste.querySelector('.active').focus({ preventScroll: true });
    });
    niveaux.addEventListener('click', e => {
        const b = e.target.closest('[data-n]'); if (!b) return;
        niveau = +b.dataset.n; store.set('rythme-niveau', niveau); dessineMenu();
        niveaux.querySelector('.active').focus({ preventScroll: true });
    });
    document.querySelectorAll('[data-concert-jouer]').forEach(b => b.addEventListener('click', lance));
    document.querySelectorAll('[data-concert-menu]').forEach(b => b.addEventListener('click', menu));
    $('concertPauseBtn').addEventListener('click', pause);
    $('concertPausePlein').addEventListener('click', pause);
    $('concertTerminer').addEventListener('click', fin);
    $('concertReprendre').addEventListener('click', reprend);

    // réglage du décalage (écouteurs Bluetooth…)
    const montreReglage = () => { $('concertReglage').textContent = `${reglage > 0 ? '+' : ''}${reglage} ms`; };
    document.querySelectorAll('[data-reglage]').forEach(b => b.addEventListener('click', () => {
        reglage = Math.max(-300, Math.min(300, reglage + +b.dataset.reglage));
        store.set('rythme-reglage', reglage); montreReglage();
    }));
    montreReglage();

    // ---------- Classement en ligne (script Google, cf. outils/classement-apps-script.gs) ----------
    // Un classement par morceau et un total. Tant que le script Google n'est pas à jour, rien ne s'affiche.
    const URL_TOP = typeof CLASSEMENT_URL !== 'undefined' ? CLASSEMENT_URL : '';
    const envoi = $('concertEnvoi'), pseudoChamp = $('concertPseudo'), envoiMsg = $('concertEnvoiMsg'), envoiBtn = envoi.querySelector('button');
    const choix = $('concertChoix'), topListe = $('concertTop'), topPied = $('concertTopPied');
    const PSEUDO_OK = /^[\p{L}\p{N} _.\-']{2,16}$/u;
    const cleTxt = p => String(p).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    let tops = null, aEnvoyer = null;
    pseudoChamp.value = store.get('parade-pseudo') || '';
    choix.append(new Option('Total des morceaux', 'total'), ...RYTHME_MORCEAUX.map(m => new Option(m.titre, m.id)));
    choix.addEventListener('change', dessineTop);

    function recoitTops(d) {
        if (!d || !d.ok || d.jeu !== 'concert' || !d.tops) return false;
        tops = d.tops;
        $('concertClassement').hidden = false;
        document.querySelector('.concert-layout').classList.add('avec-classement');
        dessineTop();
        requestAnimationFrame(tailleEcran);
        return true;
    }
    function dessineTop() {
        const { top = [], joueurs = 0 } = (tops && tops[choix.value]) || {};
        const moi = cleTxt(store.get('parade-pseudo') || '');
        topListe.textContent = '';
        if (!top.length) {
            const li = document.createElement('li');
            li.className = 'parade-top-empty';
            li.textContent = 'Personne pour l’instant : à toi de jouer !';
            topListe.append(li);
        }
        top.forEach((r, i) => {
            const li = document.createElement('li');
            if (i < 3) li.classList.add('podium', 'p' + (i + 1));
            if (moi && cleTxt(r.pseudo) === moi) li.classList.add('is-me');
            li.append(...[['rk', i + 1], ['nm', r.pseudo], ['pt', Number(r.score).toLocaleString('fr-FR')]].map(([c, v]) => {
                const e = document.createElement('span'); e.className = c; e.textContent = v; return e;
            }));
            topListe.append(li);
        });
        topPied.textContent = joueurs ? `${joueurs} joueur${joueurs > 1 ? 's' : ''} classé${joueurs > 1 ? 's' : ''}` : '';
    }
    function chargeTops() {
        if (!URL_TOP) return;
        fetch(`${URL_TOP}?jeu=concert`, { cache: 'no-store' }).then(r => r.json()).then(recoitTops).catch(() => { /* hors ligne : pas de classement */ });
    }
    function prepareEnvoi(resultat) {
        aEnvoyer = resultat;
        envoi.hidden = !tops || resultat.score <= 0;
        envoiBtn.disabled = false;
        envoiMsg.textContent = ''; envoiMsg.className = 'parade-send-msg';
    }
    envoi.addEventListener('submit', e => {
        e.preventDefault();
        const colis = aEnvoyer;
        if (!colis || envoiBtn.disabled) return;
        const dit = (texte, classe = '') => { if (aEnvoyer === colis) { envoiMsg.textContent = texte; envoiMsg.className = `parade-send-msg ${classe}`; } };
        const pseudo = pseudoChamp.value.trim().replace(/\s+/g, ' ');
        if (!PSEUDO_OK.test(pseudo)) { dit('Pseudo de 2 à 16 caractères (lettres, chiffres, espace, - _ .).', 'is-error'); return; }
        store.set('parade-pseudo', pseudo);
        envoiBtn.disabled = true;
        dit('Envoi…');
        fetch(URL_TOP, { method: 'POST', body: JSON.stringify({ action: 'concert', pseudo, ...colis }) })
            .then(r => r.json())
            .then(d => {
                if (!d || !d.ok) throw new Error((d && d.erreur) || 'Envoi refusé.');
                choix.value = colis.morceau;
                recoitTops(d);
                const e = n => (n === 1 ? '1er' : `${n}e`);
                dit(`Envoyé ! Tu es ${e(d.rang)} sur ce morceau, ${e(d.rangTotal)} au total !`, 'is-ok');
            })
            .catch(err => {
                if (aEnvoyer === colis) envoiBtn.disabled = false;
                dit(err && err.message && !/fetch|network|load|json/i.test(err.message) ? err.message : 'Envoi impossible, réessaie dans un instant.', 'is-error');
            });
    });
    chargeTops();

    // ---------- Plein écran (même principe que La Grande Parade) ----------
    const stage = $('concertStage');
    const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
    function pleinEcran(on) {
        plein = on;
        if (on) sortDeLaPage(stage, true);           // avant tout : retient où en était la page
        stage.classList.toggle('is-full', on);
        if (!on) sortDeLaPage(stage, false);
        if (on) {
            const f = stage.requestFullscreen || stage.webkitRequestFullscreen;
            if (f && !fsElement()) Promise.resolve(f.call(stage)).catch(() => { });
            if (screen.orientation && screen.orientation.lock) screen.orientation.lock('portrait').catch(() => { });
        } else if (fsElement()) Promise.resolve((document.exitFullscreen || document.webkitExitFullscreen).call(document)).catch(() => { });
        requestAnimationFrame(tailleEcran);
        setTimeout(tailleEcran, 250);
    }
    $('concertPlein').addEventListener('click', () => pleinEcran(true));
    $('concertQuitterPlein').addEventListener('click', () => pleinEcran(false));
    const surFs = () => { if (!fsElement() && plein && stage.dataset.native === '1') pleinEcran(false); stage.dataset.native = fsElement() ? '1' : ''; requestAnimationFrame(tailleEcran); };
    document.addEventListener('fullscreenchange', surFs);
    document.addEventListener('webkitfullscreenchange', surFs);

    prepare();
    dessineMenu();
    montre('menu');
    tailleEcran();
    window.addEventListener('resize', tailleEcran);
    requestAnimationFrame(image);
})();

/* =========================================================
   Fiche d'adhésion : envoyée au script Google du site, qui la
   transforme en bulletin PDF rempli et signé, reçu par mail à
   contact@deslyresenbrie.fr. Rien n'est gardé sur le site.
   ========================================================= */
(() => {
    const form = document.getElementById('adhesionForm');
    if (!form) return;
    const $ = id => document.getElementById(id);
    const SCRIPT = typeof CLASSEMENT_URL !== 'undefined' ? CLASSEMENT_URL : '';

    const auj = new Date(), an = auj.getFullYear() - (auj.getMonth() >= 6 ? 0 : 1);   // la saison commence en juillet
    $('adhSaison').textContent = `${an} / ${an + 1}`;
    const deuxChiffres = n => String(n).padStart(2, '0');
    form.elements.naissance.max = `${auj.getFullYear()}-${deuxChiffres(auj.getMonth() + 1)}-${deuxChiffres(auj.getDate())}`;
    $('adhDate').textContent = auj.toLocaleDateString('fr-FR');

    /* ---- signature au doigt ou à la souris : des traits dans un cadre de 1000 sur 400 ---- */
    const toile = $('adhSignature'), ctx = toile.getContext('2d');
    let traits = [], trait = null;
    const dessine = () => {
        const l = toile.clientWidth, h = toile.clientHeight, d = window.devicePixelRatio || 1;
        if (!l) return;
        toile.width = Math.round(l * d); toile.height = Math.round(h * d);
        ctx.scale(toile.width / 1000, toile.height / 400);
        ctx.strokeStyle = '#122b8c'; ctx.lineWidth = 7; ctx.lineCap = ctx.lineJoin = 'round';
        traits.forEach(t => {
            ctx.beginPath(); ctx.moveTo(t[0], t[1]);
            for (let i = 2; i < t.length; i += 2) ctx.lineTo(t[i], t[i + 1]);
            ctx.stroke();
        });
        toile.parentNode.classList.toggle('signee', traits.length > 0);
    };
    const point = e => {
        const r = toile.getBoundingClientRect();
        const borne = (v, m) => Math.max(0, Math.min(m, Math.round(v)));
        return [borne((e.clientX - r.left) / r.width * 1000, 1000), borne((e.clientY - r.top) / r.height * 400, 400)];
    };
    toile.addEventListener('pointerdown', e => {
        if (e.button > 0 || trait) return;
        e.preventDefault();
        try { toile.setPointerCapture(e.pointerId); } catch { /* sans gravité */ }
        const [x, y] = point(e);
        trait = [x, y, x + 1, y]; trait.doigt = e.pointerId;
        traits.push(trait); erreur('signature', ''); dessine();
    });
    toile.addEventListener('pointermove', e => {
        if (!trait || e.pointerId !== trait.doigt || trait.length >= 1200) return;
        const [x, y] = point(e), n = trait.length;
        if (Math.hypot(x - trait[n - 2], y - trait[n - 1]) < 4) return;
        trait.push(x, y); dessine();
    });
    const fini = e => { if (trait && e.pointerId === trait.doigt) trait = null; };
    ['pointerup', 'pointercancel'].forEach(t => toile.addEventListener(t, fini));
    $('adhEffacer').addEventListener('click', () => { traits = []; trait = null; dessine(); });
    window.addEventListener('resize', dessine);
    dessine();

    /* ---- vérifications : un message sous chaque case oubliée ---- */
    function erreur(nom, texte) {
        const bloc = form.querySelector(`[data-champ="${nom}"]`);
        bloc.classList.toggle('a-corriger', !!texte);
        let p = bloc.querySelector('.champ-erreur');
        if (!p) { p = document.createElement('p'); p.className = 'champ-erreur'; p.id = 'err-' + nom; bloc.append(p); }
        p.textContent = texte;
        bloc.querySelectorAll('input:not([type=radio]):not([type=checkbox])').forEach(i => {
            i.setAttribute('aria-invalid', texte ? 'true' : 'false'); i.setAttribute('aria-describedby', p.id);
        });
    }
    const valeur = n => String(form.elements[n].value || '').trim();
    const cochees = n => [...form.querySelectorAll(`[name="${n}"]:checked`)].map(i => i.value);
    // moins de 18 ans : le représentant légal donne son nom et signe (règlement intérieur, article 13)
    const majeurLe = `${auj.getFullYear() - 18}${form.elements.naissance.max.slice(4)}`;
    const mineur = () => valeur('naissance') > majeurLe;
    const montreMineur = () => { $('adhMineur').hidden = !mineur(); };
    form.elements.naissance.addEventListener('input', montreMineur);
    form.elements.naissance.addEventListener('change', montreMineur);
    montreMineur();
    const REGLES = {
        nom: () => valeur('nom') ? '' : 'Indiquez votre nom.',
        prenom: () => valeur('prenom') ? '' : 'Indiquez votre prénom.',
        naissance: () => { const v = valeur('naissance'); return v && v >= '1900-01-01' && v <= form.elements.naissance.max ? '' : 'Indiquez votre date de naissance.'; },
        adresse: () => valeur('adresse') ? '' : 'Indiquez votre adresse.',
        cp: () => /^\d{5}$/.test(valeur('cp').replace(/\s/g, '')) ? '' : 'Code postal à 5 chiffres.',
        ville: () => valeur('ville') ? '' : 'Indiquez votre ville.',
        telephone: () => valeur('telephone').replace(/\D/g, '').length >= 10 ? '' : 'Indiquez un numéro de téléphone complet.',
        email: () => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valeur('email')) ? '' : 'Vérifiez votre adresse e-mail.',
        instrument: () => valeur('instrument') ? '' : 'Indiquez votre instrument.',
        formations: () => cochees('formations').length ? '' : 'Choisissez au moins une formation.',
        reglement: () => cochees('reglement').length ? '' : 'Choisissez un moyen de règlement.',
        image: () => cochees('image').length ? '' : 'Répondez oui ou non.',
        engagement: () => form.elements.engagement.checked ? '' : 'Cochez cette case pour adhérer.',
        responsable: () => !mineur() || valeur('responsable') ? '' : 'Indiquez le nom du représentant légal.',
        faitA: () => valeur('faitA') ? '' : 'Indiquez la ville où vous signez.',
        signature: () => traits.reduce((s, t) => s + t.length, 0) >= 10 ? '' : 'Signez dans le cadre.',
    };
    form.addEventListener('input', e => { const n = e.target.name; if (REGLES[n] && form.querySelector(`[data-champ="${n}"].a-corriger`)) erreur(n, REGLES[n]()); });

    /* ---- envoi ---- */
    const statut = $('adhStatut'), btn = form.querySelector('button[type="submit"]');
    const dire = (type, texte) => { statut.className = 'form-status ' + type; statut.textContent = texte; };
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const fautes = Object.keys(REGLES).filter(n => { const t = REGLES[n](); erreur(n, t); return t; });
        if (fautes.length) {
            dire('err', fautes.length === 1 ? 'Il reste une case à remplir, indiquée en rouge.' : `Il reste ${fautes.length} cases à remplir, indiquées en rouge.`);
            const bloc = form.querySelector(`[data-champ="${fautes[0]}"]`);
            bloc.scrollIntoView({ block: 'center' });
            const champ = bloc.querySelector('input'); if (champ) champ.focus({ preventScroll: true });
            return;
        }
        const label = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi…';
        dire('', '');
        try {
            const envoi = { action: 'adhesion', formations: cochees('formations'), reglement: cochees('reglement')[0], image: cochees('image')[0],
                engagement: true, signature: traits.map(t => [...t]), piege: form.elements.botcheck.checked ? 1 : 0 };
            ['nom', 'prenom', 'naissance', 'adresse', 'ville', 'telephone', 'email', 'instrument', 'serie', 'faitA'].forEach(n => { envoi[n] = valeur(n); });
            envoi.responsable = mineur() ? valeur('responsable') : '';
            // pour l'instant, toutes les fiches vont à l'adresse MAIL_ESSAI du script Google (objet « [ESSAI] »).
            // Pour les recevoir à contact@ : mettre VERS_CONTACT à true (l'aperçu et ?essai restent des essais).
            const VERS_CONTACT = false;
            if (!VERS_CONTACT || location.hostname === 'localhost' || new URLSearchParams(location.search).has('essai')) envoi.essai = true;
            envoi.cp = valeur('cp').replace(/\s/g, '');
            const r = await (await fetch(SCRIPT, { method: 'POST', body: JSON.stringify(envoi) })).json();
            if (!r.ok || !r.adhesion) throw new Error('refus:' + (r.adhesion === undefined && r.ok ? '' : r.erreur || ''));
            $('adhPrenom').textContent = envoi.prenom;
            $('adhReglement').textContent = { 'Chèque': 'par chèque', 'Espèces': 'en espèces', 'Virement': 'par virement' }[envoi.reglement];
            form.reset(); traits = []; dessine();
            form.hidden = true;
            const merci = $('adhMerci'); merci.hidden = false; merci.focus({ preventScroll: true }); merci.scrollIntoView({ block: 'center' });
        } catch (err) {
            const m = /^refus:(.+)/.exec(err && err.message || '');
            dire('err', (m ? m[1] + ' ' : "L'envoi n'a pas marché. ") + 'Votre fiche est toujours là : réessayez dans un instant, ou écrivez-nous à contact@deslyresenbrie.fr.');
        } finally {
            btn.disabled = false;
            btn.innerHTML = label;
        }
    });
})();

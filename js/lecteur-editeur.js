/* =========================================================
   Lecteur « Écouter » de l'accueil : mode éditeur.
   Ajouter un MP3, renommer, changer l'ordre, retirer un morceau.
   Accès discret : clé éditeur déjà ouverte dans cet onglet (espace
   membres), ou « ?editeur » à la fin de l'adresse.
   La liste est la constante TRACKS de js/data.js (un morceau par ligne,
   au format JSON) et les fichiers sont dans audio/ : chaque action est
   enregistrée en un seul envoi.
   ========================================================= */

(() => {
    const API = 'https://api.github.com';
    const REPO = 'EziWix/deslyresenbrie';
    const BRANCHE = 'main';
    const FICHIER = 'js/data.js';
    const STORE_ED = 'dlb_editeur_cle';
    const MAX_MO = 40;

    let write = null, liste = [];
    const apercus = new Map();   // morceau tout juste envoyé -> lecture locale (le site met ~1 min à le publier)
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
    const b64ToUtf8 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
    const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
    const zone = () => document.getElementById('lecteurEditeur');

    function status(type, texte) {
        const el = document.getElementById('lecStatut');
        if (!el) return;
        el.hidden = !texte;
        el.className = 'form-status ' + type;
        el.textContent = texte || '';
    }

    /* ---------- GitHub : data.js + fichiers audio en un seul envoi ---------- */
    async function gh(chemin, { method = 'GET', body } = {}) {
        const r = await fetch(`${API}/repos/${REPO}/${chemin}`, {
            method, cache: 'no-store',
            headers: {
                Authorization: `Bearer ${write.jeton}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
                ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
        });
        if (!r.ok) throw Object.assign(new Error('GitHub ' + r.status), { status: r.status });
        return r.json();
    }
    const bloc = l => 'const TRACKS = [\n' + l.map(t => '    ' + JSON.stringify(t)).join(',\n') + '\n];';
    async function lire(ref = BRANCHE) {
        const f = await gh(`contents/${FICHIER}?ref=${ref}`);
        const texte = b64ToUtf8(f.content);
        const l = listeDepuisTexte(texte, 'TRACKS');
        if (!l) throw new Error('Liste TRACKS introuvable dans data.js');
        return { texte, liste: l };
    }
    // ajouts : [{ path, b64 }] ; suppressions : [path]
    async function enregistrer(message, changer, ajouts = [], suppressions = []) {
        for (const a of ajouts) {
            if (!a.sha) a.sha = (await gh('git/blobs', { method: 'POST', body: { content: a.b64, encoding: 'base64' } })).sha;
        }
        for (let essai = 0; essai < 2; essai++) {
            try {
                const tete = (await gh(`git/ref/heads/${BRANCHE}`)).object.sha;
                const base = (await gh(`git/commits/${tete}`)).tree.sha;
                const { texte, liste: actuelle } = await lire(tete);
                const nouvelle = changer(actuelle.map(t => ({ ...t })));
                const contenu = texte.replace(/const TRACKS = \[[\s\S]*?\n\];/, bloc(nouvelle));
                const arbre = ajouts.map(a => ({ path: a.path, mode: '100644', type: 'blob', sha: a.sha }))
                    .concat(suppressions.map(p => ({ path: p, mode: '100644', type: 'blob', sha: null })))
                    .concat([{ path: FICHIER, mode: '100644', type: 'blob', content: contenu }]);
                const t = await gh('git/trees', { method: 'POST', body: { base_tree: base, tree: arbre } });
                const c = await gh('git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [tete] } });
                await gh(`git/refs/heads/${BRANCHE}`, { method: 'PATCH', body: { sha: c.sha } });
                return nouvelle;
            } catch (e) {
                if (essai === 1 || [401, 403, 404].includes(e.status)) throw e;
            }
        }
    }
    function erreur(e) {
        console.warn('Lecteur', e);
        status('err', e && [401, 403, 404].includes(e.status)
            ? "La clé d'écriture n'a pas le droit de modifier le site. Rien n'a été enregistré."
            : "L'enregistrement a échoué. Rechargez la page et réessayez.");
    }
    async function sauver(message, changer, ok, ajouts, suppressions) {
        status('ok', ajouts && ajouts.length ? 'Envoi du morceau… (quelques secondes à une minute selon la taille)' : 'Enregistrement…');
        try {
            liste = await enregistrer(message, changer, ajouts, suppressions);
            afficher();
            status('ok', ok + ' Visible par tous dans une minute environ.');
        } catch (e) {
            erreur(e);
        }
    }

    /* ---------- affichage ---------- */
    function afficher() {
        // le lecteur de la page joue la liste à jour (les morceaux tout juste envoyés depuis l'ordinateur)
        window.DLBLecteur?.changer(liste.map(t => ({ ...t, src: apercus.get(t.src) || t.src })));
        const panneau = zone().querySelector('.lec-panneau');
        panneau.innerHTML = `
            <ol class="lec-liste">${liste.map((t, i) => `
                <li data-src="${esc(t.src)}">
                    <span class="track-num">${i + 1}</span>
                    <input type="text" class="lec-titre" value="${esc(t.titre)}" maxlength="80" aria-label="Titre du morceau">
                    <button type="button" data-act="haut" title="Monter"${i === 0 ? ' disabled' : ''}><i class="fas fa-arrow-up"></i></button>
                    <button type="button" data-act="bas" title="Descendre"${i === liste.length - 1 ? ' disabled' : ''}><i class="fas fa-arrow-down"></i></button>
                    <button type="button" data-act="suppr" class="lec-suppr" title="Retirer"><i class="fas fa-trash"></i></button>
                </li>`).join('') || '<li class="lec-vide">Aucun morceau : ajoutez-en un ci-dessous.</li>'}</ol>
            <label class="gal-drop lec-drop">
                <i class="fas fa-cloud-arrow-up"></i>
                <span><strong>Glissez un MP3 ici</strong> ou <u>choisissez-le</u> · ${MAX_MO} Mo max</span>
                <input type="file" accept="audio/mpeg,.mp3,audio/*" multiple hidden>
            </label>`;
        brancher(panneau);
    }

    function brancher(panneau) {
        panneau.querySelectorAll('.lec-liste li[data-src]').forEach(li => {
            const src = li.dataset.src;
            const t = liste.find(x => x.src === src);
            const champ = li.querySelector('.lec-titre');
            let envoye = false;
            const valider = () => {
                const v = champ.value.replace(/\s+/g, ' ').trim();
                if (!v) { champ.value = t.titre; return; }
                if (v === t.titre || envoye) return;
                envoye = true;
                sauver(`Lecteur : « ${t.titre} » renommé`, l => l.map(x => (x.src === src ? { ...x, titre: v } : x)), `Morceau renommé en « ${v} ».`);
            };
            champ.addEventListener('keydown', e => {
                if (e.key === 'Enter') { e.preventDefault(); valider(); }
                if (e.key === 'Escape') { champ.value = t.titre; champ.blur(); }
            });
            champ.addEventListener('blur', valider);
            li.querySelectorAll('[data-act="haut"], [data-act="bas"]').forEach(b => b.addEventListener('click', () => {
                const d = b.dataset.act === 'haut' ? -1 : 1;
                sauver('Lecteur : ordre des morceaux', l => {
                    const i = l.findIndex(x => x.src === src), j = i + d;
                    if (i < 0 || j < 0 || j >= l.length) return l;
                    [l[i], l[j]] = [l[j], l[i]];
                    return l;
                }, 'Nouvel ordre enregistré.');
            }));
            const suppr = li.querySelector('[data-act="suppr"]');
            suppr.addEventListener('click', () => {
                if (suppr.dataset.confirm !== '1') {
                    suppr.dataset.confirm = '1';
                    suppr.innerHTML = '<i class="fas fa-trash"></i> Retirer ?';
                    setTimeout(() => { if (suppr.isConnected) { suppr.dataset.confirm = ''; suppr.innerHTML = '<i class="fas fa-trash"></i>'; } }, 4000);
                    return;
                }
                const fichier = /^audio\//.test(src) ? [src] : [];
                sauver(`Lecteur : « ${t.titre} » retiré`, l => l.filter(x => x.src !== src), `« ${t.titre} » retiré du lecteur.`, [], fichier);
            });
        });

        const drop = panneau.querySelector('.lec-drop');
        const input = drop.querySelector('input');
        input.addEventListener('change', () => { if (input.files.length) ajouter(input.files); input.value = ''; });
        drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('over'));
        drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) ajouter(e.dataTransfer.files); });
    }

    /* ---------- ajout de morceaux ---------- */
    const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'morceau';
    const blobB64 = blob => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = ko; r.readAsDataURL(blob); });
    async function ajouter(fichiers) {
        const mp3 = [...fichiers].filter(f => /\.mp3$/i.test(f.name) || f.type === 'audio/mpeg');
        const refuses = fichiers.length - mp3.length;
        const tropGros = mp3.filter(f => f.size > MAX_MO * 1048576);
        const ok = mp3.filter(f => f.size <= MAX_MO * 1048576);
        if (!ok.length) {
            status('err', tropGros.length ? `Fichier trop lourd (plus de ${MAX_MO} Mo).` : 'Seuls les fichiers MP3 sont acceptés.');
            return;
        }
        const pris = new Set(liste.map(t => t.src));
        const ajouts = [], nouveaux = [];
        for (const [i, f] of ok.entries()) {
            status('ok', `Préparation (${i + 1}/${ok.length}) : ${f.name}…`);
            const titre = f.name.replace(/\.mp3$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
            let path = `audio/${slug(titre)}.mp3`, k = 2;
            while (pris.has(path)) path = `audio/${slug(titre)}-${k++}.mp3`;
            pris.add(path);
            ajouts.push({ path, b64: await blobB64(f) });
            apercus.set(path, URL.createObjectURL(f));
            nouveaux.push({ titre, src: path });
        }
        const note = [refuses ? `${refuses} fichier(s) ignoré(s) (pas un MP3)` : '', tropGros.length ? `${tropGros.length} trop lourd(s)` : ''].filter(Boolean).join(', ');
        sauver(`Lecteur : ajout de ${nouveaux.map(n => n.titre).join(', ')}`, l => l.concat(nouveaux),
            `${plural(nouveaux.length, 'morceau')} ajouté${nouveaux.length > 1 ? 's' : ''}${note ? ' (' + note + ')' : ''}. Vous pouvez corriger le titre dans la liste.`, ajouts);
    }

    /* ---------- déverrouillage (discret) ---------- */
    async function cleEditeur(mdp) {
        const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(mdp), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: fromB64(EDITEUR_DATA.salt), iterations: EDITEUR_DATA.iterations, hash: 'SHA-256' },
            base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
    }
    async function dechiffrer(k) {
        return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(EDITEUR_DATA.iv) }, k, fromB64(EDITEUR_DATA.data))));
    }
    async function activer(acces) {
        write = acces;
        window.LECTEUR_EDITEUR = true;
        const z = zone();
        z.hidden = false;
        z.innerHTML = `<div class="editor-bar on"><span><i class="fas fa-pen-to-square"></i> <strong>Mode éditeur du lecteur</strong> : ajoutez un MP3, corrigez un titre (Entrée pour valider), changez l'ordre ou retirez un morceau.</span>
            <button type="button" class="btn btn-outline lec-quitter"><i class="fas fa-lock"></i> Quitter</button></div>
            <p id="lecStatut" class="form-status" hidden role="status"></p>
            <div class="lec-panneau"></div>`;
        z.querySelector('.lec-quitter').addEventListener('click', () => { try { sessionStorage.removeItem(STORE_ED); } catch { /* rien */ } location.href = location.pathname; });
        status('ok', 'Chargement de la liste à jour…');
        try {
            liste = (await lire()).liste;
            afficher();
            status('', '');
        } catch (e) { erreur(e); }
    }
    function formulaireMdp() {
        const z = zone();
        z.hidden = false;
        z.innerHTML = `<div class="editor-bar"><span><i class="fas fa-pen-to-square"></i> Modifier les morceaux du lecteur</span>
            <form class="editor-form"><input type="password" placeholder="Mot de passe éditeur" aria-label="Mot de passe éditeur" autocomplete="current-password" required>
            <button type="submit" class="btn btn-dark"><i class="fas fa-unlock"></i> Déverrouiller</button></form>
            <p class="editor-error" hidden><i class="fas fa-circle-exclamation"></i> Mot de passe éditeur incorrect</p></div>`;
        const form = z.querySelector('form'), champ = form.querySelector('input'), err = z.querySelector('.editor-error');
        document.getElementById('ecouter')?.scrollIntoView({ block: 'start' });
        champ.focus({ preventScroll: true });
        form.addEventListener('submit', async e => {
            e.preventDefault();
            err.hidden = true;
            try {
                const k = await cleEditeur(champ.value);
                const acces = await dechiffrer(k);
                try { sessionStorage.setItem(STORE_ED, toB64(await crypto.subtle.exportKey('raw', k))); } catch { /* rien */ }
                activer(acces);
            } catch { err.hidden = false; champ.value = ''; champ.focus(); }
        });
    }

    async function init() {
        if (typeof EDITEUR_DATA === 'undefined' || !zone()) return;
        let garde = null;
        try { garde = sessionStorage.getItem(STORE_ED); } catch { /* rien */ }
        if (garde) {
            try {
                const k = await crypto.subtle.importKey('raw', fromB64(garde), 'AES-GCM', false, ['decrypt']);
                activer(await dechiffrer(k));
                return;
            } catch { /* clé périmée */ }
        }
        if (/[?&]editeur\b/.test(location.search)) formulaireMdp();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init)); else setTimeout(init);
})();

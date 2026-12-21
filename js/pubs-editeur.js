/* =========================================================
   Page Publicités : mode éditeur (accès discret : clé éditeur
   ouverte dans cet onglet, ou « ?editeur » dans l'adresse).
   Ajouter, modifier, supprimer, changer l'ordre d'une pub,
   avec son affiche et ses boutons.
   La liste est la constante PUBS de js/data.js (une pub par ligne,
   au format JSON) ; les affiches sont dans images/pubs/.
   ========================================================= */

(() => {
    const API = 'https://api.github.com';
    const REPO = 'EziWix/deslyresenbrie';
    const BRANCHE = 'main';
    const FICHIER = 'js/data.js';
    const DOSSIER = 'images/pubs';
    const RAW = `https://raw.githubusercontent.com/${REPO}/${BRANCHE}/`;
    const STORE_ED = 'dlb_editeur_cle';
    const MAX_PX = 1400;

    let write = null, liste = [];
    const apercus = new Map();
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
    const b64ToUtf8 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
    const aujourdhui = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
    const terminee = p => !!(p.fin || p.date) && parseDate(p.fin || p.date) < aujourdhui();

    function status(type, texte) {
        const el = document.getElementById('pubStatut');
        if (!el) return;
        el.hidden = !texte;
        el.className = 'form-status ' + type;
        el.textContent = texte || '';
    }

    /* ---------- GitHub : data.js + affiches en un seul envoi ---------- */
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
    const bloc = l => 'const PUBS = [\n' + l.map(p => '    ' + JSON.stringify(p)).join(',\n') + '\n];';
    async function lire(ref = BRANCHE) {
        const f = await gh(`contents/${FICHIER}?ref=${ref}`);
        const texte = b64ToUtf8(f.content);
        const l = listeDepuisTexte(texte, 'PUBS');
        if (!l) throw new Error('Liste PUBS introuvable dans data.js');
        return { texte, liste: l };
    }
    async function enregistrer(message, changer, ajouts = [], suppressions = []) {
        for (const a of ajouts) {
            if (!a.sha) a.sha = (await gh('git/blobs', { method: 'POST', body: { content: a.b64, encoding: 'base64' } })).sha;
        }
        for (let essai = 0; essai < 2; essai++) {
            try {
                const tete = (await gh(`git/ref/heads/${BRANCHE}`)).object.sha;
                const base = (await gh(`git/commits/${tete}`)).tree.sha;
                const { texte, liste: actuelle } = await lire(tete);
                const nouvelle = changer(actuelle.map(p => JSON.parse(JSON.stringify(p))));
                const contenu = texte.replace(/const PUBS = \[[\s\S]*?\n\];/, bloc(nouvelle));
                // une affiche n'est effacée que si plus aucune pub ne l'utilise
                const encore = new Set(nouvelle.map(p => p.image).filter(Boolean));
                const arbre = ajouts.map(a => ({ path: a.path, mode: '100644', type: 'blob', sha: a.sha }))
                    .concat(suppressions.filter(p => !encore.has(p)).map(p => ({ path: p, mode: '100644', type: 'blob', sha: null })))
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
        console.warn('Publicités', e);
        status('err', e && [401, 403, 404].includes(e.status)
            ? "La clé d'écriture n'a pas le droit de modifier le site. Rien n'a été enregistré."
            : "L'enregistrement a échoué. Rechargez la page et réessayez.");
    }
    async function sauver(message, changer, ok, ajouts = [], suppressions = []) {
        status('ok', 'Enregistrement…');
        try {
            liste = await enregistrer(message, changer, ajouts, suppressions);
            afficher();
            status('ok', ok + ' Visible par tous dans une minute environ.');
        } catch (e) { erreur(e); }
    }

    /* ---------- affichage en mode éditeur ---------- */
    const pourAffichage = p => ({ ...p, image: p.image ? (apercus.get(p.image) || RAW + p.image) : p.image });
    function afficher() {
        window.PUBS_LIVE = liste.map(pourAffichage);
        renderPubs();
        document.querySelectorAll('#pubs .reveal').forEach(el => el.classList.remove('reveal'));
        const actives = liste.filter(p => !terminee(p));
        document.querySelectorAll('#pubs .pub[data-k]').forEach(art => {
            const i = actives.findIndex(p => p.titre === art.dataset.k);
            art.insertAdjacentHTML('afterbegin', `<div class="pub-edition">
                <button type="button" data-act="haut" title="Monter"${i <= 0 ? ' disabled' : ''}><i class="fas fa-arrow-up"></i></button>
                <button type="button" data-act="bas" title="Descendre"${i === actives.length - 1 ? ' disabled' : ''}><i class="fas fa-arrow-down"></i></button>
                <button type="button" data-act="modifier"><i class="fas fa-pen"></i> Modifier</button>
                <button type="button" data-act="suppr" class="pub-suppr" title="Supprimer"><i class="fas fa-trash"></i></button>
            </div>`);
        });
        const finies = liste.filter(terminee);
        let bloc = document.getElementById('pubFinies');
        if (!bloc) {
            bloc = document.createElement('details');
            bloc.id = 'pubFinies';
            bloc.className = 'ag-passees';
            document.getElementById('pubs').after(bloc);
        }
        bloc.hidden = !finies.length;
        bloc.innerHTML = `<summary>Pubs terminées (${finies.length}) : elles ne s'affichent plus</summary>
            ${finies.map(p => `<div class="ag-passee" data-k="${esc(p.titre)}"><span>${esc(p.titre)}${p.qui ? ' · ' + esc(p.qui) : ''}</span>
                <span class="pub-edition"><button type="button" data-act="modifier"><i class="fas fa-pen"></i></button><button type="button" data-act="suppr" class="pub-suppr"><i class="fas fa-trash"></i></button></span></div>`).join('')}`;
    }

    document.addEventListener('click', e => {
        if (!write) return;
        const btn = e.target.closest('.pub-edition button, #pubAjouter');
        if (!btn) return;
        e.preventDefault();
        if (btn.id === 'pubAjouter') { formulaire(null); return; }
        const k = btn.closest('[data-k]')?.dataset.k;
        const p = liste.find(x => x.titre === k);
        if (!p) return;
        const act = btn.dataset.act;
        if (act === 'modifier') { formulaire(p); return; }
        if (act === 'haut' || act === 'bas') {
            sauver('Publicités : ordre', l => {
                const actives = l.filter(x => !terminee(x));
                const i = actives.findIndex(x => x.titre === k), j = i + (act === 'haut' ? -1 : 1);
                if (i < 0 || j < 0 || j >= actives.length) return l;
                const a = l.indexOf(actives[i]), b = l.indexOf(actives[j]);
                [l[a], l[b]] = [l[b], l[a]];
                return l;
            }, 'Nouvel ordre enregistré.');
            return;
        }
        if (act === 'suppr') {
            if (btn.dataset.confirm !== '1') {
                btn.dataset.confirm = '1';
                btn.innerHTML = '<i class="fas fa-trash"></i> Supprimer ?';
                setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = ''; btn.innerHTML = '<i class="fas fa-trash"></i>'; } }, 4000);
                return;
            }
            sauver(`Publicités : « ${p.titre} » supprimée`, l => l.filter(x => x.titre !== k), `Pub « ${p.titre} » supprimée.`, [],
                p.image && p.image.startsWith(DOSSIER + '/') ? [p.image] : []);
        }
    });

    /* ---------- affiche : réduite avant l'envoi ---------- */
    async function preparerImage(f) {
        const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
        const k = Math.min(1, MAX_PX / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * k);
        c.height = Math.round(bmp.height * k);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        let blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.84));
        let ext = 'webp';
        if (!blob || blob.type !== 'image/webp') { blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86)); ext = 'jpg'; }
        return { blob, ext };
    }
    const blobB64 = blob => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = ko; r.readAsDataURL(blob); });
    const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'pub';

    /* ---------- formulaire ---------- */
    function ligneLien(l = {}) {
        return `<div class="pub-lien-ligne">
            <input type="text" name="lienTexte" placeholder="Texte du bouton (ex. Réserver – samedi)" value="${esc(l.texte)}">
            <input type="url" name="lienUrl" placeholder="https://…" value="${esc(l.url)}">
            <button type="button" class="pub-lien-moins" title="Retirer ce bouton"><i class="fas fa-xmark"></i></button>
        </div>`;
    }
    function formulaire(p) {
        fermer();
        const v = p || {};
        const liens = v.liens || (v.lien ? [{ texte: v.bouton || 'En savoir plus', url: v.lien }] : []);
        let nouvelleImage = null, retirerImage = false;
        const fond = document.createElement('div');
        fond.className = 'ag-modal';
        fond.innerHTML = `
            <form class="ag-form pub-form" novalidate>
                <h2>${p ? 'Modifier la pub' : 'Ajouter une pub'}</h2>
                <div class="ag-grille">
                    <label class="ag-large">Titre *<input type="text" name="titre" required value="${esc(v.titre)}" placeholder="ex. Concert de printemps"></label>
                    <label class="ag-large">Orchestre / organisateur<input type="text" name="qui" value="${esc(v.qui)}" placeholder="ex. Harmonie de …"></label>
                    <label>Date<input type="date" name="date" value="${esc(v.date)}"></label>
                    <label>Dernier jour (si plusieurs)<input type="date" name="fin" value="${esc(v.fin)}"></label>
                    <label>Heure<input type="text" name="heure" value="${esc(v.heure)}" placeholder="ex. 20h30"></label>
                    <label>Lieu<input type="text" name="lieu" value="${esc(v.lieu)}" placeholder="ex. Salle des fêtes, Coulommiers"></label>
                    <label class="ag-large">Dates en toutes lettres (facultatif, remplace l'affichage de la date)<input type="text" name="quand" value="${esc(v.quand)}" placeholder="ex. Samedi 6 mars à 20h · Dimanche 7 mars à 15h"></label>
                    <label class="ag-large">Texte<textarea name="texte" rows="3" placeholder="Quelques lignes de présentation">${esc(v.texte)}</textarea></label>
                    <label class="ag-large">Infos (une par ligne : tarifs…)<textarea name="details" rows="2">${esc((v.details || []).join('\n'))}</textarea></label>
                    <div class="ag-large pub-affiche">
                        <span>Affiche</span>
                        <div class="pub-affiche-zone">
                            <img class="pub-affiche-apercu" alt=""${v.image ? ` src="${esc(apercus.get(v.image) || RAW + v.image)}"` : ' hidden'}>
                            <label class="btn btn-outline"><i class="fas fa-image"></i> ${v.image ? 'Changer l\'affiche' : 'Choisir une affiche'}<input type="file" accept="image/*" hidden></label>
                            <button type="button" class="btn btn-outline pub-affiche-retirer"${v.image ? '' : ' hidden'}><i class="fas fa-xmark"></i> Retirer</button>
                        </div>
                    </div>
                    <div class="ag-large pub-liens">
                        <span>Boutons (les « Réserver… » sont rouges)</span>
                        <div class="pub-liens-liste">${liens.map(ligneLien).join('')}</div>
                        <button type="button" class="btn btn-outline pub-lien-plus"><i class="fas fa-plus"></i> Ajouter un bouton</button>
                    </div>
                </div>
                <p class="ag-erreur" hidden></p>
                <div class="ag-boutons">
                    <button type="button" class="btn btn-outline" data-fermer>Annuler</button>
                    <button type="submit" class="btn btn-primary"><i class="fas fa-check"></i> Enregistrer</button>
                </div>
            </form>`;
        document.body.appendChild(fond);
        document.body.style.overflow = 'hidden';
        const form = fond.querySelector('form');
        form.elements.titre.focus();
        fond.addEventListener('click', e => { if (e.target === fond || e.target.closest('[data-fermer]')) fermer(); });
        fond.addEventListener('keydown', e => { if (e.key === 'Escape') fermer(); });

        const apercu = form.querySelector('.pub-affiche-apercu');
        const retirer = form.querySelector('.pub-affiche-retirer');
        form.querySelector('.pub-affiche input').addEventListener('change', e => {
            const f = e.target.files[0];
            if (!f) return;
            nouvelleImage = f;
            retirerImage = false;
            apercu.src = URL.createObjectURL(f);
            apercu.hidden = false;
            retirer.hidden = false;
        });
        retirer.addEventListener('click', () => { nouvelleImage = null; retirerImage = true; apercu.hidden = true; retirer.hidden = true; });
        const listeLiens = form.querySelector('.pub-liens-liste');
        form.querySelector('.pub-lien-plus').addEventListener('click', () => { listeLiens.insertAdjacentHTML('beforeend', ligneLien()); listeLiens.lastElementChild.querySelector('input').focus(); });
        listeLiens.addEventListener('click', e => { if (e.target.closest('.pub-lien-moins')) e.target.closest('.pub-lien-ligne').remove(); });

        form.addEventListener('submit', async e => {
            e.preventDefault();
            const val = n => (form.elements[n]?.value || '').trim();
            const n = {};
            ['titre', 'qui', 'quand', 'date', 'fin', 'heure', 'lieu', 'texte'].forEach(c => { if (val(c)) n[c] = val(c); });
            const details = val('details').split('\n').map(x => x.trim()).filter(Boolean);
            if (details.length) n.details = details;
            const nouveauxLiens = [...listeLiens.querySelectorAll('.pub-lien-ligne')].map(l => ({
                texte: l.querySelector('[name="lienTexte"]').value.trim(), url: l.querySelector('[name="lienUrl"]').value.trim(),
            })).filter(l => l.url);
            const ancien = p && (p.liens || []);
            if (nouveauxLiens.length) n.liens = nouveauxLiens.map(l => {
                const avant = ancien && ancien.find(a => a.url === l.url);
                return { texte: l.texte || 'En savoir plus', ...(avant && avant.icone ? { icone: avant.icone } : /r[ée]serv/i.test(l.texte) ? { icone: 'fas fa-ticket' } : /facebook\.com/i.test(l.url) ? { icone: 'fab fa-facebook' } : {}), url: l.url };
            });
            const err = form.querySelector('.ag-erreur');
            const probleme = !n.titre ? 'Indiquez un titre.'
                : nouveauxLiens.some(l => !/^https?:\/\//i.test(l.url)) ? 'Les liens doivent commencer par https://'
                : n.fin && n.date && n.fin < n.date ? 'Le dernier jour est avant la date.'
                : liste.some(x => x.titre === n.titre && x !== p) ? 'Il y a déjà une pub avec ce titre.'
                : '';
            if (probleme) { err.textContent = probleme; err.hidden = false; return; }

            const ajouts = [], suppressions = [];
            if (nouvelleImage) {
                try {
                    const { blob, ext } = await preparerImage(nouvelleImage);
                    const path = `${DOSSIER}/${slug(n.titre)}-${Date.now().toString(36)}.${ext}`;
                    ajouts.push({ path, b64: await blobB64(blob) });
                    apercus.set(path, URL.createObjectURL(blob));
                    n.image = path;
                } catch {
                    err.textContent = "Cette image n'a pas pu être lue (format HEIC d'iPhone ? Exportez-la en JPG).";
                    err.hidden = false;
                    return;
                }
                if (p && p.image && p.image.startsWith(DOSSIER + '/')) suppressions.push(p.image);
            } else if (p && p.image && !retirerImage) {
                n.image = p.image;
            } else if (p && p.image && retirerImage && p.image.startsWith(DOSSIER + '/')) {
                suppressions.push(p.image);
            }
            fermer();
            if (p) {
                const k = p.titre;
                sauver(`Publicités : « ${n.titre} » modifiée`, l => l.map(x => (x.titre === k ? n : x)), `Pub « ${n.titre} » mise à jour.`, ajouts, suppressions);
            } else {
                sauver(`Publicités : « ${n.titre} » ajoutée`, l => [n].concat(l), `Pub « ${n.titre} » ajoutée en haut de la page.`, ajouts, suppressions);
            }
        });
    }
    function fermer() {
        document.querySelectorAll('.ag-modal').forEach(m => m.remove());
        document.body.style.overflow = '';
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
        window.PUBS_EDITEUR = true;
        const barre = document.getElementById('pubEditeur');
        barre.className = 'editor-bar on';
        barre.hidden = false;
        barre.innerHTML = `<span><i class="fas fa-pen-to-square"></i> <strong>Mode éditeur</strong> : ajoutez une pub, ou modifiez, déplacez, supprimez une pub avec ses boutons.</span>
            <span class="ag-barre-boutons"><button type="button" class="btn btn-primary" id="pubAjouter"><i class="fas fa-plus"></i> Ajouter une pub</button>
            <button type="button" class="btn btn-outline pub-quitter"><i class="fas fa-lock"></i> Quitter</button></span>`;
        barre.querySelector('.pub-quitter').addEventListener('click', () => { try { sessionStorage.removeItem(STORE_ED); } catch { /* rien */ } location.href = location.pathname; });
        status('ok', 'Chargement des pubs à jour…');
        try {
            liste = (await lire()).liste;
            afficher();
            status('', '');
        } catch (e) { erreur(e); }
    }
    function formulaireMdp() {
        const barre = document.getElementById('pubEditeur');
        barre.className = 'editor-bar';
        barre.hidden = false;
        barre.innerHTML = `<span><i class="fas fa-pen-to-square"></i> Modifier les publicités</span>
            <form class="editor-form"><input type="password" placeholder="Mot de passe éditeur" aria-label="Mot de passe éditeur" autocomplete="current-password" required>
            <button type="submit" class="btn btn-dark"><i class="fas fa-unlock"></i> Déverrouiller</button></form>
            <p class="editor-error" hidden><i class="fas fa-circle-exclamation"></i> Mot de passe éditeur incorrect</p>`;
        const form = barre.querySelector('form'), champ = form.querySelector('input'), err = barre.querySelector('.editor-error');
        champ.focus();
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
        if (typeof EDITEUR_DATA === 'undefined' || !document.getElementById('pubEditeur')) return;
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

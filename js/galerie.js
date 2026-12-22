/* =========================================================
   Galerie : 3 cases (Harmonie, Marching Band, Fanfare).
   - Tout le monde : photos rangées par case, visionneuse.
   - Mode éditeur (même mot de passe que pour les partitions) :
     déposer des photos (glisser-déposer ou bouton), les supprimer,
     les déplacer (glisser, ou changer de case), écrire une légende.
   Les photos sont enregistrées dans le dépôt du site (images/galerie/)
   et la liste dans galerie/photos.json, en un seul envoi par action.
   ========================================================= */

window.DLBGalerie = (() => {
    const API = 'https://api.github.com';
    const REPO = 'EziWix/deslyresenbrie';
    const BRANCHE = 'main';
    const FICHIER = 'galerie/photos.json';
    const DOSSIER = 'images/galerie';
    const RAW = `https://raw.githubusercontent.com/${REPO}/${BRANCHE}/`;
    const STORE_ED = 'dlb_editeur_cle';
    const CASES = [
        { nom: 'Harmonie', icone: 'fa-music' },
        { nom: 'Marching Band', icone: 'fa-drum' },
        { nom: 'Fanfare', icone: 'fa-bullhorn' },
    ];
    const MAX_PX = 1800;

    let data = { photos: [] };
    let write = null;          // { jeton } quand le mode éditeur est déverrouillé
    let box = null, statut = null;
    let file = Promise.resolve();   // les envois se font l'un après l'autre
    const apercus = new Map();       // photo tout juste envoyée -> aperçu local (le site met ~1 min à la publier)

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
    const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
    const src = p => apercus.get(p.src) || (write ? RAW + p.src : p.src);

    function status(type, texte) {
        if (!statut) return;
        statut.hidden = !texte;
        statut.className = 'gal-statut form-status ' + type;
        statut.textContent = texte || '';
    }

    /* ---------- lecture ---------- */
    async function chargerPublic() {
        try {
            const r = await fetch(`${FICHIER}?t=${Date.now()}`, { cache: 'no-store' });
            if (r.ok) return await r.json();
        } catch { /* hors connexion */ }
        return { photos: [] };
    }
    async function chargerEditeur() {  // version à jour, sans attendre la publication du site
        const r = await fetch(`${API}/repos/${REPO}/contents/${FICHIER}?ref=${BRANCHE}`, { cache: 'no-store', headers: entetes(true) });
        if (r.status === 404) return { photos: [] };
        if (!r.ok) throw Object.assign(new Error('GitHub ' + r.status), { status: r.status });
        return r.json();
    }
    // couvertures : { case: src } = photo de fond du carré (sinon la première photo de la case)
    const propre = d => ({ ...(d && d.couvertures ? { couvertures: d.couvertures } : {}), photos: (d && Array.isArray(d.photos) ? d.photos : []).filter(p => p && p.src) });

    /* ---------- écriture (API GitHub, un seul envoi par action) ---------- */
    function entetes(raw, body) {
        return {
            Authorization: `Bearer ${write.jeton}`,
            Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        };
    }
    async function gh(chemin, { method = 'GET', body } = {}) {
        const r = await fetch(`${API}/repos/${REPO}/${chemin}`, {
            method, cache: 'no-store', headers: entetes(false, body), body: body ? JSON.stringify(body) : undefined,
        });
        if (!r.ok) throw Object.assign(new Error('GitHub ' + r.status), { status: r.status });
        return r.json();
    }
    // ajouts : [{ path, b64 }] ; suppressions : [path] ; la liste des photos est toujours réécrite
    function enregistrer(message, ajouts = [], suppressions = []) {
        const tache = file.then(async () => {
            for (let essai = 0; essai < 2; essai++) {
                try {
                    for (const a of ajouts) {
                        if (!a.sha) a.sha = (await gh('git/blobs', { method: 'POST', body: { content: a.b64, encoding: 'base64' } })).sha;
                    }
                    const tete = (await gh(`git/ref/heads/${BRANCHE}`)).object.sha;
                    const base = (await gh(`git/commits/${tete}`)).tree.sha;
                    const arbre = ajouts.map(a => ({ path: a.path, mode: '100644', type: 'blob', sha: a.sha }))
                        .concat(suppressions.map(p => ({ path: p, mode: '100644', type: 'blob', sha: null })))
                        .concat([{ path: FICHIER, mode: '100644', type: 'blob', content: JSON.stringify(data, null, 1) + '\n' }]);
                    const t = await gh('git/trees', { method: 'POST', body: { base_tree: base, tree: arbre } });
                    const c = await gh('git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [tete] } });
                    await gh(`git/refs/heads/${BRANCHE}`, { method: 'PATCH', body: { sha: c.sha } });
                    return;
                } catch (e) {
                    if (essai === 1 || e.status === 401 || e.status === 403 || e.status === 404) throw e;
                }
            }
        });
        file = tache.catch(() => {});
        return tache;
    }
    function erreur(e) {
        console.warn('Galerie', e);
        if (e && (e.status === 401 || e.status === 403 || e.status === 404)) {
            status('err', "La clé d'écriture n'a pas encore le droit de modifier le site (voir les réglages GitHub). Rien n'a été enregistré.");
        } else {
            status('err', "L'enregistrement a échoué. Rechargez la page et réessayez.");
        }
    }

    /* ---------- photos : réduction avant envoi ---------- */
    async function preparer(f) {
        const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
        const k = Math.min(1, MAX_PX / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * k);
        c.height = Math.round(bmp.height * k);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close?.();
        let blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.82));
        let ext = 'webp';
        if (!blob || blob.type !== 'image/webp') { blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)); ext = 'jpg'; }
        return { blob, ext, w: c.width, h: c.height };
    }
    const blobB64 = blob => new Promise((ok, ko) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(',')[1]);
        r.onerror = ko;
        r.readAsDataURL(blob);
    });

    // album / photographe à appliquer aux photos qu'on dépose (champs du mode éditeur, gardés pour la session)
    const ajout = { album: '', credit: '', creditLien: '' };
    try { Object.assign(ajout, JSON.parse(sessionStorage.getItem('gal-ajout') || '{}')); } catch { /* rien */ }
    function infosAjout() {
        const o = {};
        if (ajout.album) o.album = ajout.album;
        if (ajout.credit) o.credit = ajout.credit;
        if (ajout.credit && /^https?:\/\//i.test(ajout.creditLien)) o.creditLien = ajout.creditLien;
        return o;
    }

    async function ajouter(cas, fichiers) {
        const images = [...fichiers].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name));
        if (!images.length) { status('err', 'Aucune image dans ce que vous avez déposé (JPG, PNG, WebP…).'); return; }
        const ajouts = [], nouvelles = [];
        let ratees = 0;
        for (const [i, f] of images.entries()) {
            status('ok', `Préparation des photos (${i + 1}/${images.length})…`);
            try {
                const { blob, ext, w, h } = await preparer(f);
                const path = `${DOSSIER}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
                ajouts.push({ path, b64: await blobB64(blob) });
                apercus.set(path, URL.createObjectURL(blob));
                nouvelles.push({ src: path, cat: cas, legende: '', w, h, ...infosAjout() });
            } catch (e) {
                console.warn('Photo illisible', f.name, e);
                ratees++;
            }
        }
        if (!nouvelles.length) { status('err', "Ces images n'ont pas pu être lues (format HEIC d'iPhone ? Exportez-les en JPG)."); return; }
        const avant = data.photos.slice();
        data.photos.push(...nouvelles);
        rendu();
        status('ok', `Envoi de ${plural(nouvelles.length, 'photo')} dans « ${cas} »…`);
        try {
            await enregistrer(`Galerie : ${plural(nouvelles.length, 'photo')} dans ${cas}`, ajouts);
            status('ok', `${plural(nouvelles.length, 'photo')} ajoutée${nouvelles.length > 1 ? 's' : ''} dans « ${cas} »${ratees ? ` (${ratees} illisible${ratees > 1 ? 's' : ''})` : ''}. Visible par tous d'ici une minute.`);
        } catch (e) {
            data.photos = avant;
            rendu();
            erreur(e);
        }
    }

    async function modifier(message, changer, suppressions = [], ok = 'Enregistré : visible par tous d\'ici une minute.') {
        const avant = JSON.parse(JSON.stringify(data));
        changer();
        rendu();
        status('ok', 'Enregistrement…');
        try {
            await enregistrer(message, [], suppressions);
            status('ok', ok);
        } catch (e) {
            data = avant;
            rendu();
            erreur(e);
        }
    }

    /* ---------- affichage ---------- */
    function photoHTML(p) {
        const i = data.photos.indexOf(p);
        return `
            <figure class="gallery-item gal-item${p.legende ? ' a-legende' : ''}" data-i="${i}"${write ? ' draggable="true"' : ''}>
                <img src="${esc(src(p))}" alt="${esc(p.legende || 'Photo ' + p.cat)}" loading="lazy"${p.w ? ` width="${p.w}" height="${p.h}"` : ''}>
                ${p.legende ? `<figcaption>${esc(p.legende)}</figcaption>` : ''}
                ${p.credit ? `<span class="gal-credit">© ${esc(p.credit)}</span>` : ''}
                ${write ? `<div class="gal-actions">
                    <select data-act="cat" aria-label="Changer de case">${CASES.map(c => `<option${c.nom === p.cat ? ' selected' : ''}>${esc(c.nom)}</option>`).join('')}</select>
                    <button type="button" data-act="legende" title="Légende"><i class="fas fa-pen"></i></button>
                    <button type="button" data-act="suppr" class="gal-suppr" title="Supprimer"><i class="fas fa-trash"></i></button>
                </div>` : ''}
            </figure>`;
    }

    // Vue : les 3 grands carrés (vue = null), ou les photos d'une case (vue = son nom), retenue dans l'adresse (#harmonie…)
    const slug = nom => nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
    const depuisAdresse = () => CASES.find(c => '#' + slug(c.nom) === location.hash)?.nom || null;
    let vue = depuisAdresse();
    function ouvrir(nom) {
        vue = nom;
        if (nom) history.pushState(null, '', '#' + slug(nom)); else history.pushState(null, '', location.pathname + location.search);
        rendu();
        const haut = box.getBoundingClientRect().top + window.scrollY - 120;
        if (window.scrollY > haut) window.scrollTo({ top: haut, behavior: 'smooth' });
    }
    window.addEventListener('popstate', () => { vue = depuisAdresse(); if (box) rendu(); });

    function albumsHTML() {
        return `<div class="gal-albums">${CASES.map(c => {
            const liste = data.photos.filter(p => p.cat === c.nom);
            const couv = liste.find(p => p.src === (data.couvertures || {})[c.nom]) || liste[0];
            return `
            <button type="button" class="gal-album${couv ? ' a-photo' : ''}" data-cat="${esc(c.nom)}"${couv ? ` style="--couv: url('${esc(new URL(src(couv), document.baseURI).href)}')"` : ''}>
                <span class="gal-album-contenu">
                    <i class="fas ${c.icone}"></i>
                    <strong>${esc(c.nom)}</strong>
                    <small>${liste.length ? plural(liste.length, 'photo') : (write ? 'Glissez des photos ici' : 'Les photos arrivent bientôt')}</small>
                </span>
            </button>`;
        }).join('')}</div>`;
    }

    // albums d'une case, dans l'ordre où ils apparaissent ; les photos sans album d'abord
    function albumsDe(liste) {
        const ordre = [], par = new Map();
        liste.forEach(p => {
            const nom = p.album || '';
            if (!par.has(nom)) { par.set(nom, []); ordre.push(nom); }
            par.get(nom).push(p);
        });
        ordre.sort((a, b) => (a === '' ? -1 : b === '' ? 1 : 0));
        return ordre.map(nom => ({ nom, photos: par.get(nom) }));
    }
    const lienCredit = p => p.creditLien
        ? `<a href="${esc(p.creditLien)}" target="_blank" rel="noopener">${esc(p.credit)}</a>` : esc(p.credit);
    function creditCommun(photos) {
        const c = photos[0] && photos[0].credit;
        if (!c || !photos.every(p => p.credit === c)) return '';
        return `<p class="gal-album-credit"><i class="fas fa-camera"></i> Photos : ${lienCredit(photos[0])}</p>`;
    }

    function rendu() {
        if (!vue) { box.innerHTML = albumsHTML(); brancher(); return; }
        box.innerHTML = CASES.filter(c => c.nom === vue).map(c => {
            const liste = data.photos.filter(p => p.cat === c.nom);
            return `
            <section class="gal-case" data-cat="${esc(c.nom)}">
                <button type="button" class="gal-retour"><i class="fas fa-arrow-left"></i> Toutes les photos</button>
                <h2 class="gal-titre"><i class="fas ${c.icone}"></i> ${esc(c.nom)} <small>${liste.length ? plural(liste.length, 'photo') : ''}</small></h2>
                ${write ? `<label class="gal-drop" data-cat="${esc(c.nom)}">
                    <i class="fas fa-cloud-arrow-up"></i>
                    <span><strong>Glissez des photos ici</strong> ou <u>choisissez-les</u> · elles iront dans « ${esc(c.nom)} »</span>
                    <input type="file" accept="image/*" multiple hidden>
                </label>` : ''}
                ${write ? `<div class="gal-ajout">
                    <label>Album (titre)<input type="text" data-ajout="album" value="${esc(ajout.album)}" placeholder="ex. Trélou-sur-Marne – 19/12/2026"></label>
                    <label>Photographe<input type="text" data-ajout="credit" value="${esc(ajout.credit)}" placeholder="Nom affiché « © … »"></label>
                    <label>Site du photographe<input type="url" data-ajout="creditLien" value="${esc(ajout.creditLien)}" placeholder="https://… (facultatif)"></label>
                    <small>Ces infos s'appliquent aux photos que vous déposez ensuite.</small>
                </div>` : ''}
                ${albumsDe(liste).map(a => `
                <div class="gal-album-bloc">
                    ${a.nom ? `<h3 class="gal-album-titre">${esc(a.nom)} <small>${plural(a.photos.length, 'photo')}</small></h3>` : ''}
                    ${creditCommun(a.photos)}
                    <div class="gallery gal-grille" data-cat="${esc(c.nom)}" data-album="${esc(a.nom)}">${a.photos.map(photoHTML).join('')}</div>
                </div>`).join('') ||
                    `<div class="gallery gal-grille" data-cat="${esc(c.nom)}" data-album=""><div class="gallery-placeholder gal-vide"><div><i class="fas fa-camera"></i>${write ? 'Aucune photo : glissez-en ici' : 'Les photos arrivent bientôt'}</div></div></div>`}
            </section>`;
        }).join('');
        brancher();
    }

    /* ---------- visionneuse ---------- */
    const lb = document.getElementById('lightbox');
    let ordre = [], courant = 0;
    function montrer(i) {
        courant = (i + ordre.length) % ordre.length;
        const p = ordre[courant];
        const img = lb.querySelector('img');
        img.src = src(p);
        img.alt = p.legende || '';
        let cap = lb.querySelector('.lb-legende');
        if (!cap) { cap = document.createElement('p'); cap.className = 'lb-legende'; lb.appendChild(cap); }
        cap.innerHTML = [esc(p.album || p.cat), esc(p.legende), p.credit ? '© ' + lienCredit(p) : ''].filter(Boolean).join(' · ');
    }
    if (lb) {
        const fermer = () => lb.classList.remove('open');
        lb.querySelector('.lb-close').addEventListener('click', fermer);
        lb.querySelector('.lb-prev').addEventListener('click', () => montrer(courant - 1));
        lb.querySelector('.lb-next').addEventListener('click', () => montrer(courant + 1));
        lb.addEventListener('click', e => { if (e.target === lb) fermer(); });
        document.addEventListener('keydown', e => {
            if (!lb.classList.contains('open')) return;
            if (e.key === 'Escape') fermer();
            if (e.key === 'ArrowLeft') montrer(courant - 1);
            if (e.key === 'ArrowRight') montrer(courant + 1);
        });
    }

    /* ---------- interactions ---------- */
    function brancher() {
        // les 3 carrés : un clic ouvre la case ; en mode éditeur, on peut y lâcher des photos directement
        box.querySelectorAll('.gal-album').forEach(al => {
            const cas = al.dataset.cat;
            al.addEventListener('click', () => ouvrir(cas));
            if (!write) return;
            const aDesFichiers = e => [...(e.dataTransfer?.types || [])].includes('Files');
            al.addEventListener('dragover', e => { if (!aDesFichiers(e)) return; e.preventDefault(); al.classList.add('gal-over'); });
            al.addEventListener('dragleave', e => { if (!al.contains(e.relatedTarget)) al.classList.remove('gal-over'); });
            al.addEventListener('drop', e => {
                if (!aDesFichiers(e)) return;
                e.preventDefault();
                al.classList.remove('gal-over');
                if (e.dataTransfer.files.length) ajouter(cas, e.dataTransfer.files);
            });
        });
        box.querySelector('.gal-retour')?.addEventListener('click', () => ouvrir(null));

        box.querySelectorAll('[data-ajout]').forEach(champ => champ.addEventListener('input', () => {
            ajout[champ.dataset.ajout] = champ.value.replace(/\s+/g, ' ').trim();
            try { sessionStorage.setItem('gal-ajout', JSON.stringify(ajout)); } catch { /* rien */ }
        }));

        ordre = data.photos.filter(p => p.cat === vue);
        box.querySelectorAll('.gal-item').forEach(fig => fig.addEventListener('click', e => {
            if (e.target.closest('.gal-actions') || !lb) return;
            montrer(ordre.indexOf(data.photos[+fig.dataset.i]));
            lb.classList.add('open');
        }));
        if (!write) return;

        // dépôt de fichiers (zone de la case, ou n'importe où dans la case)
        box.querySelectorAll('.gal-case').forEach(sec => {
            const cas = sec.dataset.cat;
            const input = sec.querySelector('.gal-drop input');
            input.addEventListener('change', () => { if (input.files.length) ajouter(cas, input.files); input.value = ''; });
            const aDesFichiers = e => [...(e.dataTransfer?.types || [])].includes('Files');
            sec.addEventListener('dragover', e => { if (!aDesFichiers(e)) return; e.preventDefault(); sec.classList.add('gal-over'); });
            sec.addEventListener('dragleave', e => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('gal-over'); });
            sec.addEventListener('drop', e => {
                if (!aDesFichiers(e)) return;
                e.preventDefault();
                sec.classList.remove('gal-over');
                if (e.dataTransfer.files.length) ajouter(cas, e.dataTransfer.files);
            });
        });

        // boutons : légende, suppression, changement de case
        box.querySelectorAll('.gal-actions').forEach(act => {
            const fig = act.closest('.gal-item');
            const p = data.photos[+fig.dataset.i];
            act.querySelector('[data-act="cat"]').addEventListener('change', e => {
                const cas = e.target.value;
                modifier(`Galerie : photo déplacée dans ${cas}`, () => {
                    data.photos.splice(data.photos.indexOf(p), 1);
                    p.cat = cas;
                    data.photos.push(p);
                }, [], `Photo déplacée dans « ${cas} ».`);
            });
            act.querySelector('[data-act="legende"]').addEventListener('click', () => legende(fig, p));
            const suppr = act.querySelector('[data-act="suppr"]');
            suppr.addEventListener('click', () => {
                if (suppr.dataset.confirm !== '1') {
                    suppr.dataset.confirm = '1';
                    suppr.innerHTML = '<i class="fas fa-trash"></i> Sûr ?';
                    setTimeout(() => { if (suppr.isConnected) { suppr.dataset.confirm = ''; suppr.innerHTML = '<i class="fas fa-trash"></i>'; } }, 4000);
                    return;
                }
                modifier('Galerie : photo supprimée', () => { data.photos.splice(data.photos.indexOf(p), 1); },
                    [p.src], 'Photo supprimée.');
            });
        });

        // glisser-déposer d'une photo : changer l'ordre, ou de case
        let glisse = null;
        box.querySelectorAll('.gal-item').forEach(fig => {
            fig.addEventListener('dragstart', e => {
                glisse = fig;
                fig.classList.add('dragging');
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', fig.dataset.i);
            });
            fig.addEventListener('dragend', () => {
                fig.classList.remove('dragging');
                box.querySelectorAll('.gal-over').forEach(x => x.classList.remove('gal-over'));
                if (!glisse) return;
                glisse = null;
                const nouvel = [];
                box.querySelectorAll('.gal-grille').forEach(g => g.querySelectorAll('.gal-item').forEach(f => {
                    const p = data.photos[+f.dataset.i];
                    nouvel.push({ p, cat: g.dataset.cat, album: g.dataset.album || '' });
                }));
                const avant = data.photos.filter(p => p.cat === vue).map(p => p.src + '>' + p.cat + '>' + (p.album || '')).join('|');
                const apres = nouvel.map(x => x.p.src + '>' + x.cat + '>' + x.album).join('|');
                if (avant === apres) return;
                modifier('Galerie : photos réorganisées', () => {
                    const autres = data.photos.filter(p => p.cat !== vue);
                    data.photos = autres.concat(nouvel.map(x => {
                        const p = Object.assign(x.p, { cat: x.cat });
                        if (x.album) p.album = x.album; else delete p.album;
                        return p;
                    }));
                }, [], 'Nouvel ordre enregistré.');
            });
            fig.addEventListener('dragover', e => {
                if (!glisse || glisse === fig) return;
                e.preventDefault();
                e.stopPropagation();
                const r = fig.getBoundingClientRect();
                const avant = r.width > r.height * 1.4 ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2;
                fig.parentNode.insertBefore(glisse, avant ? fig : fig.nextSibling);
            });
        });
        box.querySelectorAll('.gal-grille').forEach(g => g.addEventListener('dragover', e => {
            if (!glisse) return;
            e.preventDefault();
            if (glisse.parentNode !== g) { g.querySelector('.gal-vide')?.remove(); g.appendChild(glisse); }
        }));
    }

    function legende(fig, p) {
        if (fig.querySelector('.gal-legende-champ')) return;
        const champ = document.createElement('input');
        champ.type = 'text';
        champ.className = 'gal-legende-champ';
        champ.maxLength = 140;
        champ.placeholder = 'Légende (Entrée pour valider)';
        champ.value = p.legende || '';
        fig.appendChild(champ);
        champ.focus();
        let fini = false;
        const finir = garder => {
            if (fini) return;
            fini = true;
            const v = champ.value.replace(/\s+/g, ' ').trim();
            champ.remove();
            if (!garder || v === (p.legende || '')) return;
            modifier('Galerie : légende', () => { p.legende = v; }, [], 'Légende enregistrée.');
        };
        champ.addEventListener('keydown', e => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); finir(true); }
            if (e.key === 'Escape') { e.preventDefault(); finir(false); }
        });
        champ.addEventListener('click', e => e.stopPropagation());
        champ.addEventListener('blur', () => finir(true));
    }

    /* ---------- mode éditeur ---------- */
    async function cleEditeur(motDePasse) {
        const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(motDePasse), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey(
            { name: 'PBKDF2', salt: fromB64(EDITEUR_DATA.salt), iterations: EDITEUR_DATA.iterations, hash: 'SHA-256' },
            base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
    }
    async function dechiffrer(cle) {
        const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(EDITEUR_DATA.iv) }, cle, fromB64(EDITEUR_DATA.data));
        return JSON.parse(new TextDecoder().decode(clair));
    }
    async function activer(acces) {
        write = acces;
        const barre = document.getElementById('galEditeur');
        barre.innerHTML = `<span><i class="fas fa-pen-to-square"></i> <strong>Mode éditeur</strong> : glissez des photos dans une case, déplacez-les en les faisant glisser, changez leur case, légendez ou supprimez-les.</span>
            <button type="button" class="btn btn-outline gal-quitter"><i class="fas fa-lock"></i> Quitter</button>`;
        barre.classList.add('editor-bar', 'on');
        barre.hidden = false;
        barre.querySelector('.gal-quitter').addEventListener('click', () => {
            try { sessionStorage.removeItem(STORE_ED); } catch { /* rien */ }
            location.reload();
        });
        status('ok', 'Chargement de la galerie à jour…');
        try {
            data = propre(await chargerEditeur());
            status('', '');
        } catch (e) {
            erreur(e);
        }
        rendu();
    }
    function formulaireEditeur() {
        const barre = document.getElementById('galEditeur');
        barre.className = 'editor-bar';
        barre.hidden = false;
        barre.innerHTML = `
            <span><i class="fas fa-pen-to-square"></i> Responsable de la galerie ? Déverrouillez le mode éditeur.</span>
            <form class="editor-form">
                <input type="password" placeholder="Mot de passe éditeur" aria-label="Mot de passe éditeur" autocomplete="current-password" required>
                <button type="submit" class="btn btn-dark"><i class="fas fa-unlock"></i> Déverrouiller</button>
            </form>
            <p class="editor-error" hidden><i class="fas fa-circle-exclamation"></i> Mot de passe éditeur incorrect</p>`;
        const form = barre.querySelector('form'), champ = form.querySelector('input'), err = barre.querySelector('.editor-error');
        champ.focus();
        form.addEventListener('submit', async e => {
            e.preventDefault();
            err.hidden = true;
            try {
                const cle = await cleEditeur(champ.value);
                const acces = await dechiffrer(cle);
                try { sessionStorage.setItem(STORE_ED, toB64(await crypto.subtle.exportKey('raw', cle))); } catch { /* rien */ }
                activer(acces);
            } catch {
                err.hidden = false;
                champ.value = '';
                champ.focus();
            }
        });
    }

    async function init() {
        box = document.getElementById('galerie');
        statut = document.getElementById('galStatut');
        if (!box) return;
        data = propre(await chargerPublic());
        rendu();
        if (typeof EDITEUR_DATA === 'undefined') return;
        // accès discret : rien n'est visible ; ?editeur dans l'adresse affiche la demande de mot de passe
        const demande = /[?&]editeur\b/.test(location.search);
        let garde = null;
        try { garde = sessionStorage.getItem(STORE_ED); } catch { /* rien */ }
        if (garde) {
            try {
                const cle = await crypto.subtle.importKey('raw', fromB64(garde), 'AES-GCM', false, ['decrypt']);
                activer(await dechiffrer(cle));
                return;
            } catch { /* clé périmée : on reste en lecture */ }
        }
        if (demande) formulaireEditeur();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    return {};
})();

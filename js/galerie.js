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

    // concert / photographe des photos qu'on dépose : pré-remplis avec le concert affiché
    const ajout = { album: '', credit: '', creditLien: '' };
    let ajoutPour = null;
    function preremplir(cle, photos) {
        if (ajoutPour === cle) return;  // même page : on garde ce qui est en train d'être saisi
        ajoutPour = cle;
        Object.assign(ajout, infosDe(photos));
    }
    const infosDe = photos => {
        const p = (photos && photos[0]) || {};
        return { album: p.album || '', credit: p.credit || '', creditLien: p.creditLien || '' };
    };
    // un concert déjà présent dans la case garde son écriture exacte (tiret, accents…)
    const nomConcert = (cas, nom) => nom && (data.photos.find(p => p.cat === cas && p.album && slug(p.album) === slug(nom))?.album || nom);
    function appliquerInfos(p, infos) {
        ['album', 'credit', 'creditLien'].forEach(k => delete p[k]);
        const album = nomConcert(p.cat, infos.album);
        if (album) p.album = album;
        if (infos.credit) p.credit = infos.credit;
        if (infos.credit && /^https?:\/\//i.test(infos.creditLien)) p.creditLien = infos.creditLien;
        return p;
    }

    async function ajouter(cas, fichiers, infos) {
        infos = { ...infos };  // figées : la saisie peut changer pendant l'envoi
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
                nouvelles.push(appliquerInfos({ src: path, cat: cas, legende: '', w, h }, infos));
            } catch (e) {
                console.warn('Photo illisible', f.name, e);
                ratees++;
            }
        }
        if (!nouvelles.length) { status('err', "Ces images n'ont pas pu être lues (format HEIC d'iPhone ? Exportez-les en JPG)."); return; }
        const avant = data.photos.slice();
        data.photos.push(...nouvelles);
        vue = cas;
        dossier = slugConcert(nouvelles[0].album);
        history.replaceState(null, '', adresse(vue, dossier));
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
    // menu « déplacer vers » : chaque case, avec ses concerts
    function choixHTML(p) {
        return CASES.map(c => {
            const noms = albumsDe(data.photos.filter(x => x.cat === c.nom)).map(a => a.nom).filter(Boolean).concat('');
            return `<optgroup label="${esc(c.nom)}">${noms.map(n =>
                `<option value="${esc(JSON.stringify([c.nom, n]))}"${c.nom === p.cat && n === (p.album || '') ? ' selected' : ''}>${n ? esc(n) : esc(c.nom) + ' (sans concert)'}</option>`).join('')}</optgroup>`;
        }).join('');
    }

    function photoHTML(p) {
        const i = data.photos.indexOf(p);
        return `
            <figure class="gallery-item gal-item${p.legende ? ' a-legende' : ''}" data-i="${i}"${write ? ' draggable="true"' : ''}>
                <img src="${esc(src(p))}" alt="${esc(p.legende || 'Photo ' + p.cat)}" loading="lazy"${p.w ? ` width="${p.w}" height="${p.h}"` : ''}>
                ${p.legende ? `<figcaption>${esc(p.legende)}</figcaption>` : ''}
                ${p.credit ? `<span class="gal-credit">© ${esc(p.credit)}</span>` : ''}
                ${write ? `<div class="gal-actions">
                    <select data-act="cat" aria-label="Changer de case ou de concert">${choixHTML(p)}</select>
                    <button type="button" data-act="legende" title="Légende"><i class="fas fa-pen"></i></button>
                    <button type="button" data-act="suppr" class="gal-suppr" title="Supprimer"><i class="fas fa-trash"></i></button>
                </div>` : ''}
            </figure>`;
    }

    // Vue : les 3 grands carrés (vue = null), une case (vue = son nom), ou un concert de la case
    // (dossier = son nom simplifié). Retenue dans l'adresse : #harmonie, #harmonie/trelou-sur-marne-19-12-2026
    function slug(nom) { return nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
    function slugConcert(nom) { return nom ? slug(nom) || 'concert' : 'autres-photos'; }
    function adresse(cas, d) { return cas ? '#' + slug(cas) + (d ? '/' + d : '') : location.pathname + location.search; }
    let vue = null, dossier = null;
    function lireAdresse() {
        const [cas, d] = location.hash.slice(1).split('/');
        vue = CASES.find(c => slug(c.nom) === cas)?.nom || null;
        dossier = (vue && d) || null;
    }
    lireAdresse();
    function ouvrir(nom, d = null) {
        vue = nom;
        dossier = d;
        history.pushState(null, '', adresse(vue, dossier));
        rendu();
        const haut = box.getBoundingClientRect().top + window.scrollY - 120;
        if (window.scrollY > haut) window.scrollTo({ top: haut, behavior: 'smooth' });
    }
    window.addEventListener('popstate', () => { lireAdresse(); if (box) rendu(); });

    const fond = p => (p ? ` style="--couv: url('${esc(new URL(src(p), document.baseURI).href)}')"` : '');
    const couverture = (cas, liste) => liste.find(p => p.src === (data.couvertures || {})[cas]) || liste[0];

    // un carré par concert ; la date en fin de titre passe sur la ligne du dessous
    function concertsHTML(c, groupes) {
        return `<div class="gal-albums gal-concerts">${groupes.map(a => {
            const m = a.nom.match(/^(.+?)\s*[–—-]\s*(\d{1,2}\/\d{1,2}\/\d{4})$/);
            return `
            <button type="button" class="gal-album a-photo" data-cat="${esc(c.nom)}" data-dossier="${esc(slugConcert(a.nom))}"${fond(couverture(c.nom, a.photos))}>
                <span class="gal-album-contenu">
                    <strong>${esc(m ? m[1] : a.nom || 'Autres photos')}</strong>
                    <small>${m ? esc(m[2]) + ' · ' : ''}${plural(a.photos.length, 'photo')}</small>
                </span>
            </button>`;
        }).join('')}</div>`;
    }

    function albumsHTML() {
        return `<div class="gal-albums">${CASES.map(c => {
            const liste = data.photos.filter(p => p.cat === c.nom);
            const couv = couverture(c.nom, liste);
            return `
            <button type="button" class="gal-album${couv ? ' a-photo' : ''}" data-cat="${esc(c.nom)}"${fond(couv)}>
                <span class="gal-album-contenu">
                    <i class="fas ${c.icone}"></i>
                    <strong>${esc(c.nom)}</strong>
                    <small>${liste.length ? plural(liste.length, 'photo') : (write ? 'Glissez des photos ici' : 'Les photos arrivent bientôt')}</small>
                </span>
            </button>`;
        }).join('')}</div>`;
    }

    // concerts d'une case : du plus récent au plus ancien (date jj/mm/aaaa du titre), puis sans date, puis les photos sans concert
    function albumsDe(liste) {
        const ordre = [], par = new Map();
        liste.forEach(p => {
            const nom = p.album || '';
            if (!par.has(nom)) { par.set(nom, []); ordre.push(nom); }
            par.get(nom).push(p);
        });
        const rang = nom => {
            const m = nom.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
            return !nom ? -1 : m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : 0;
        };
        ordre.sort((a, b) => rang(b) - rang(a));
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
        if (!vue) { ajoutPour = null; box.innerHTML = albumsHTML(); brancher(); return; }
        box.innerHTML = CASES.filter(c => c.nom === vue).map(c => {
            const liste = data.photos.filter(p => p.cat === c.nom);
            const groupes = albumsDe(liste);
            // le concert demandé ; sinon, s'il n'y en a qu'un, ses photos directement
            const seul = groupes.find(a => slugConcert(a.nom) === dossier) || (groupes.length === 1 ? groupes[0] : null);
            const parConcert = groupes.length > 1;
            if (write) preremplir(c.nom + '/' + (seul ? slugConcert(seul.nom) : ''), seul && seul.photos);
            const champ = (nom, titre, type, exemple) =>
                `<label>${titre}<input type="${type}" data-ajout="${nom}" value="${esc(ajout[nom])}" placeholder="${exemple}"></label>`;
            return `
            <section class="gal-case" data-cat="${esc(c.nom)}">
                <button type="button" class="gal-retour"${seul && parConcert ? ' data-vers="case"' : ''}><i class="fas fa-arrow-left"></i> ${seul && parConcert ? esc(c.nom) + ' : tous les concerts' : 'Toutes les photos'}</button>
                <h2 class="gal-titre"><i class="fas ${c.icone}"></i> ${esc(c.nom)} <small>${liste.length ? (parConcert ? plural(groupes.filter(a => a.nom).length, 'concert') + ' · ' : '') + plural(liste.length, 'photo') : ''}</small></h2>
                ${write ? `<div class="gal-ajout">
                    ${champ('album', 'Concert (titre – date)', 'text', 'ex. Coulommiers – 17/01/2027')}
                    ${champ('credit', 'Photographe', 'text', 'Nom affiché « © … »')}
                    ${champ('creditLien', 'Site du photographe', 'url', 'https://… (facultatif)')}
                    <small>Nouveau concert : écrivez son titre, puis déposez les photos.${seul ? ` Pour corriger ces infos sur les photos affichées : <button type="button" class="gal-appliquer">Appliquer aux ${plural(seul.photos.length, 'photo')}</button>` : ''}</small>
                </div>
                <label class="gal-drop" data-cat="${esc(c.nom)}">
                    <i class="fas fa-cloud-arrow-up"></i>
                    <span><strong>Glissez des photos ici</strong> ou <u>choisissez-les</u> · elles iront dans « <span class="gal-cible">${esc(ajout.album || c.nom)}</span> »</span>
                    <input type="file" accept="image/*" multiple hidden>
                </label>` : ''}
                ${seul ? `
                <div class="gal-album-bloc">
                    ${seul.nom || parConcert ? `<h3 class="gal-album-titre">${esc(seul.nom || 'Autres photos')} <small>${plural(seul.photos.length, 'photo')}</small></h3>` : ''}
                    ${creditCommun(seul.photos)}
                    <div class="gallery gal-grille" data-cat="${esc(c.nom)}">${seul.photos.map(photoHTML).join('')}</div>
                </div>` : parConcert ? concertsHTML(c, groupes) :
                    `<div class="gallery gal-grille" data-cat="${esc(c.nom)}"><div class="gallery-placeholder gal-vide"><div><i class="fas fa-camera"></i>${write ? 'Aucune photo : glissez-en ici' : 'Les photos arrivent bientôt'}</div></div></div>`}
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
            al.addEventListener('click', () => ouvrir(cas, al.dataset.dossier || null));
            if (!write) return;
            const aDesFichiers = e => [...(e.dataTransfer?.types || [])].includes('Files');
            al.addEventListener('dragover', e => { if (!aDesFichiers(e)) return; e.preventDefault(); al.classList.add('gal-over'); });
            al.addEventListener('dragleave', e => { if (!al.contains(e.relatedTarget)) al.classList.remove('gal-over'); });
            al.addEventListener('drop', e => {
                if (!aDesFichiers(e)) return;
                e.preventDefault();
                e.stopPropagation();  // sinon la case autour l'ajouterait aussi
                al.classList.remove('gal-over');
                const photos = data.photos.filter(p => p.cat === cas && slugConcert(p.album) === al.dataset.dossier);
                if (e.dataTransfer.files.length) ajouter(cas, e.dataTransfer.files, infosDe(photos));
            });
        });
        box.querySelector('.gal-retour')?.addEventListener('click', e => ouvrir(e.currentTarget.dataset.vers ? vue : null));

        box.querySelectorAll('[data-ajout]').forEach(champ => champ.addEventListener('input', () => {
            ajout[champ.dataset.ajout] = champ.value.replace(/\s+/g, ' ').trim();
            const cible = box.querySelector('.gal-cible');
            if (cible) cible.textContent = nomConcert(vue, ajout.album) || vue;
        }));

        // photos affichées, dans l'ordre de l'écran (la visionneuse reste dans le concert ouvert)
        const affichees = [...box.querySelectorAll('.gal-item')].map(f => data.photos[+f.dataset.i]);
        ordre = affichees;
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
            input.addEventListener('change', () => { if (input.files.length) ajouter(cas, input.files, ajout); input.value = ''; });
            const aDesFichiers = e => [...(e.dataTransfer?.types || [])].includes('Files');
            sec.addEventListener('dragover', e => { if (!aDesFichiers(e)) return; e.preventDefault(); sec.classList.add('gal-over'); });
            sec.addEventListener('dragleave', e => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('gal-over'); });
            sec.addEventListener('drop', e => {
                if (!aDesFichiers(e)) return;
                e.preventDefault();
                sec.classList.remove('gal-over');
                if (e.dataTransfer.files.length) ajouter(cas, e.dataTransfer.files, ajout);
            });
        });

        // corriger le titre, la date ou le photographe de tout le concert affiché
        box.querySelector('.gal-appliquer')?.addEventListener('click', e => {
            const b = e.currentTarget;
            if (b.dataset.confirm !== '1') {
                const texte = b.textContent;
                b.dataset.confirm = '1';
                b.textContent = `Confirmer (${plural(affichees.length, 'photo')}) ?`;
                setTimeout(() => { if (b.isConnected) { b.dataset.confirm = ''; b.textContent = texte; } }, 4000);
                return;
            }
            const infos = { ...ajout };
            modifier(`Galerie : infos du concert ${infos.album || vue}`, () => {
                affichees.forEach(p => { delete p.album; });  // pour pouvoir corriger un accent ou un tiret du titre
                affichees.forEach(p => appliquerInfos(p, infos));
                dossier = slugConcert(affichees[0].album);
                history.replaceState(null, '', adresse(vue, dossier));
            }, [], 'Infos du concert mises à jour.');
        });

        // boutons : légende, suppression, changement de case
        box.querySelectorAll('.gal-actions').forEach(act => {
            const fig = act.closest('.gal-item');
            const p = data.photos[+fig.dataset.i];
            act.querySelector('[data-act="cat"]').addEventListener('change', e => {
                const [cas, album] = JSON.parse(e.target.value);
                modifier(`Galerie : photo déplacée dans ${album || cas}`, () => {
                    data.photos.splice(data.photos.indexOf(p), 1);
                    p.cat = cas;
                    if (album) p.album = album; else delete p.album;
                    data.photos.push(p);
                }, [], `Photo déplacée dans « ${album || cas} ».`);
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
                const nouvel = [...box.querySelectorAll('.gal-item')].map(f => data.photos[+f.dataset.i]);
                if (nouvel.every((p, i) => p === affichees[i])) return;
                modifier('Galerie : photos réorganisées', () => {
                    const visibles = new Set(affichees);
                    const suite = nouvel.slice();
                    data.photos = data.photos.map(p => (visibles.has(p) ? suite.shift() : p));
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

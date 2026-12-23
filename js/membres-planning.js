/* =========================================================
   Planning de l'espace membres, modifiable depuis le site.

   Les données (répétitions, planning des concerts, infos pratiques)
   sont dans le dépôt GitHub privé des partitions, fichier
   _site/espace-membres.json :
   - Membres  : lecture, avec la clé de lecture de l'espace membres.
   - Éditeurs : une fois le mode éditeur déverrouillé (même mot de
                passe que pour les partitions), un bouton « Modifier »
                apparaît sur chaque bloc : ajouter, réécrire, supprimer,
                réordonner, puis « Enregistrer » (visible tout de suite
                par tout le monde).
   Si le fichier est introuvable, le contenu écrit dans l'espace
   membres chiffré reste affiché tel quel.
   ========================================================= */

window.DLBPlanning = (() => {
    const API = 'https://api.github.com';
    const FICHIER = '_site/espace-membres.json';
    const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    let root = null, read = null, write = null, data = null;

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const utf8ToB64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
    const b64ToUtf8 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
    const today = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
    const parse = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
    const dateLongue = iso => { if (!iso) return ''; const d = parse(iso); return `${JOURS[d.getDay()]} ${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}`; };
    const dateCourte = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
    const parDate = (a, b) => (a.date || '9999').localeCompare(b.date || '9999');

    function headers(cred, body) {
        return {
            Authorization: `Bearer ${cred.jeton}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        };
    }
    const COPIE = `${location.origin}/__hors-ligne/_liste/espace-membres.json`;
    async function lireFichier(cred) {
        let res;
        try {
            res = await fetch(`${API}/repos/${cred.depot}/contents/${FICHIER}`, { cache: 'no-store', headers: headers(cred) });
        } catch (e) {
            // pas de réseau : dernière version vue sur ce téléphone (lecture seulement)
            if (cred === write || !('caches' in window)) throw e;
            const r = await (await caches.open('dlb-partitions-hors-ligne')).match(COPIE);
            if (!r) throw e;
            return { sha: null, data: await r.json() };
        }
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`GitHub ${res.status}`);
        const j = await res.json();
        const data = JSON.parse(b64ToUtf8(j.content));
        if ('caches' in window) caches.open('dlb-partitions-hors-ligne').then(c => c.put(COPIE, new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }))).catch(() => { });
        return { sha: j.sha, data };
    }
    // Remplace un seul bloc dans la version la plus récente du fichier
    // (deux responsables qui modifient des blocs différents ne s'écrasent pas)
    async function ecrireBloc(bloc, valeur, message) {
        for (let essai = 0; essai < 2; essai++) {
            const actuel = await lireFichier(write);
            const contenu = { ...(actuel && actuel.data && typeof actuel.data === 'object' ? actuel.data : data), [bloc]: valeur };
            const res = await fetch(`${API}/repos/${write.depot}/contents/${FICHIER}`, {
                method: 'PUT', headers: headers(write, true),
                body: JSON.stringify({ message, content: utf8ToB64(JSON.stringify(contenu, null, 2) + '\n'), ...(actuel ? { sha: actuel.sha } : {}) }),
            });
            if (res.ok) return contenu;
            if (res.status !== 409 || essai === 1) throw new Error(`GitHub ${res.status}`);
        }
    }

    /* ---------- les trois blocs : description des champs ---------- */
    const BLOCS = {
        repetitions: {
            titre: 'les répétitions',
            colonnes: [
                { cle: 'date', label: 'Date', type: 'date' },
                { cle: 'heure', label: 'Heure', type: 'text', ph: '9h00 – 12h30' },
                { cle: 'quoi', label: 'Quoi', type: 'text', ph: 'générale, répétition…', large: true },
                { cle: 'lieu', label: 'Lieu', type: 'text', ph: 'La Sucrerie (Coulommiers)', large: true },
            ],
            trier: true,
        },
        planning: {
            titre: 'le planning',
            colonnes: [
                { cle: 'date', label: 'Date', type: 'date' },
                { cle: 'evenement', label: 'Événement', type: 'text', ph: 'Concert…', large: true },
                { cle: 'lieu', label: 'Lieu', type: 'text', ph: 'Ville, salle', large: true },
                { cle: 'heure', label: 'Heure', type: 'text', ph: '15h00' },
                { cle: 'important', label: 'En avant', type: 'check' },
            ],
            trier: true,
        },
        infos: {
            titre: 'les infos pratiques',
            colonnes: [
                { cle: 'titre', label: 'Titre', type: 'text', ph: 'Marching band', large: true },
                { cle: 'texte', label: 'Texte', type: 'text', ph: 'Jeudi, 20h30 – 22h00', large: true },
            ],
            trier: false,
        },
    };

    /* ---------- affichage pour tous ---------- */
    function rendreRepetitions() {
        const t = today();
        const liste = (data.repetitions || []).filter(r => !r.date || r.date >= t).sort(parDate);
        let box = root.querySelector('.members-alert');
        if (!box) {
            root.querySelector('.members-tabs')?.insertAdjacentHTML('beforebegin', '<div class="members-alert"></div>');
            box = root.querySelector('.members-alert');
            const bar = root.querySelector('.editor-bar');
            if (bar) box.before(bar);
        }
        box.dataset.bloc = 'repetitions';
        box.innerHTML = `
            <i class="fas fa-calendar-check"></i>
            <div class="bloc-corps">
                <strong>Prochaines répétitions</strong>
                ${liste.length ? `<ul>${liste.map(r => `<li>${esc(dateLongue(r.date))}${r.heure ? ', ' + esc(r.heure) : ''}${r.quoi ? ' : ' + esc(r.quoi) : ''}${r.lieu ? ', ' + esc(r.lieu) : ''}</li>`).join('')}</ul>`
                : '<p class="members-empty">Aucune répétition prévue pour le moment.</p>'}
            </div>`;
        box.hidden = !liste.length && !write;
        boutonModifier(box, 'repetitions');
    }

    function rendrePlanning() {
        const box = root.querySelector('[data-bloc="planning"]') || root.querySelector('#tab-planning .members-box');
        if (!box) return;
        const t = today();
        const liste = (data.planning || []).filter(p => !p.date || p.date >= t).sort(parDate);
        box.dataset.bloc = 'planning';
        box.innerHTML = `
            <h3><i class="fas fa-calendar-days"></i> Planning</h3>
            <div class="table-wrap">
                <table class="members-table">
                    <thead><tr><th>Date</th><th>Événement</th><th>Lieu</th><th>Heure</th></tr></thead>
                    <tbody>${liste.length ? liste.map(p => `
                        <tr${p.important ? ' class="hl"' : ''}><td>${esc(dateCourte(p.date))}</td><td>${p.important ? `<strong>${esc(p.evenement)}</strong>` : esc(p.evenement)}</td><td>${esc(p.lieu) || '—'}</td><td>${esc(p.heure) || '—'}</td></tr>`).join('')
                    : '<tr><td colspan="4" class="members-empty">Aucune date à venir pour le moment.</td></tr>'}
                    </tbody>
                </table>
            </div>`;
        boutonModifier(box, 'planning');
    }

    function rendreInfos() {
        const box = [...root.querySelectorAll('#tab-planning .members-box')].find(b => b.querySelector('.info-boxes'));
        if (!box) return;
        box.dataset.bloc = 'infos';
        box.innerHTML = `
            <h3><i class="fas fa-circle-info"></i> Infos pratiques</h3>
            <div class="info-boxes">${(data.infos || []).map(i => `
                <div class="info-box"><h4><i class="fas ${esc(i.icone || 'fa-circle-info')}"></i> ${esc(i.titre)}</h4><p>${esc(i.texte)}</p></div>`).join('')}
            </div>`;
        boutonModifier(box, 'infos');
    }

    function rendreTout() {
        rendreRepetitions();
        rendrePlanning();
        rendreInfos();
        rendreFiches();
        rendreNotifs();
    }

    /* =========================================================
       NOTIFICATIONS : interrupteur « membres » pour tous,
       et formulaire d'envoi en mode éditeur. Envoyer = écrire
       _site/notification.json dans le dépôt privé : le service
       d'envoi (GitHub Actions) part tout seul à chaque écriture.
       ========================================================= */
    const FICHIER_NOTIF = '_site/notification.json';
    function rendreNotifs() {
        if (!window.DLBNotifs) return;
        const tabs = root.querySelector('.members-tabs');
        if (!tabs) return;
        let carte = root.querySelector('.notifs-membres');
        if (!carte) {
            tabs.insertAdjacentHTML('beforebegin', '<button type="button" class="notifs-membres notifs-carte" data-notifs="membres"></button>');
            carte = root.querySelector('.notifs-membres');
        }
        window.DLBNotifs.rendre(root);
        if (!write || root.querySelector('.notif-envoi')) return;
        tabs.insertAdjacentHTML('beforebegin', `
            <details class="notif-envoi members-box">
                <summary><i class="fas fa-paper-plane"></i> Envoyer une notification</summary>
                <form class="notif-form">
                    <label>À qui
                        <select name="canal">
                            <option value="membres">Aux membres</option>
                            <option value="tous">À tout le monde (membres et public)</option>
                        </select>
                    </label>
                    <label>Titre <input name="titre" maxlength="60" required placeholder="Répétition annulée ce soir"></label>
                    <label>Message <textarea name="texte" maxlength="240" rows="3" required placeholder="La salle n'est pas disponible, on se retrouve jeudi."></textarea></label>
                    <label>Ouvrir en touchant la notification
                        <select name="url">
                            <option value="membres">L'espace membres</option>
                            <option value="agenda">L'agenda</option>
                            <option value="./">L'accueil</option>
                        </select>
                    </label>
                    <p class="notif-apercu"><img src="images/appli/icon-192.png" alt="" width="36" height="36"><span><strong data-ap="titre">Titre</strong><small data-ap="texte">Message</small></span></p>
                    <div class="notif-actions"><span class="notif-msg" role="status"></span><button type="submit" class="btn btn-primary"><i class="fas fa-paper-plane"></i> Envoyer</button></div>
                </form>
            </details>`);
        const form = root.querySelector('.notif-form'), msg = form.querySelector('.notif-msg');
        const apercu = () => {
            form.querySelector('[data-ap="titre"]').textContent = form.titre.value.trim() || 'Titre';
            form.querySelector('[data-ap="texte"]').textContent = form.texte.value.trim() || 'Message';
        };
        form.addEventListener('input', apercu);
        form.addEventListener('submit', async e => {
            e.preventDefault();
            const notif = {
                canal: form.canal.value, titre: form.titre.value.trim(), texte: form.texte.value.trim(),
                url: form.url.value, demande_le: new Date().toISOString(),
            };
            if (!notif.titre || !notif.texte) return;
            const qui = notif.canal === 'tous' ? 'tout le monde' : 'les membres';
            if (!confirm(`Envoyer « ${notif.titre} » à ${qui} ?`)) return;
            const bouton = form.querySelector('button[type="submit"]');
            bouton.disabled = true; msg.textContent = 'Envoi…'; msg.className = 'notif-msg';
            try {
                let sha;
                const r = await fetch(`${API}/repos/${write.depot}/contents/${FICHIER_NOTIF}`, { cache: 'no-store', headers: headers(write) });
                if (r.ok) sha = (await r.json()).sha; else if (r.status !== 404) throw new Error(`GitHub ${r.status}`);
                const res = await fetch(`${API}/repos/${write.depot}/contents/${FICHIER_NOTIF}`, {
                    method: 'PUT', headers: headers(write, true),
                    body: JSON.stringify({ message: `Notification : ${notif.titre}`, content: utf8ToB64(JSON.stringify(notif, null, 2) + '\n'), ...(sha ? { sha } : {}) }),
                });
                if (!res.ok) throw new Error(`GitHub ${res.status}`);
                msg.textContent = 'Envoyée ! Elle arrive sur les téléphones d\'ici une minute.'; msg.className = 'notif-msg ok';
                form.reset(); apercu();
            } catch (err) {
                msg.textContent = `Échec de l'envoi (${err.message}). Réessayez.`; msg.className = 'notif-msg err';
            }
            bouton.disabled = false;
        });
    }

    /* =========================================================
       FICHES LIBRES (fiche d'un concert, bilan de réunion, documents…)
       Chaque fiche : { id, onglet: 'planning'|'documents', titre, icone,
       fin: 'AAAA-MM-JJ' facultatif (cachée aux membres après), html }
       ========================================================= */
    const ONGLETS = { planning: 'Planning', documents: 'Documents', cotisation: 'Cotisation' };
    const FICHE_RIB = '<p>Faites un virement avec ces informations :</p><ul><li><strong>Titulaire du compte :</strong> à compléter</li><li><strong>IBAN :</strong> à compléter</li><li><strong>BIC :</strong> à compléter</li><li><strong>Montant :</strong> 30 €</li><li><strong>Texte du virement :</strong> Adhésion + votre nom et prénom</li></ul>';
    // Cherche l'IBAN écrit dans une fiche. Il n'est proposé à la copie que s'il est complet et juste
    // (clé de contrôle : reste 1 dans la division par 97 ; 27 caractères pour la France).
    const ibanJuste = n => n.length >= 15 && n.length <= 34 && (!n.startsWith('FR') || n.length === 27)
        && [...n.slice(4) + n.slice(0, 4)].reduce((r, c) => Number(r + String(parseInt(c, 36))) % 97, 0) === 1;
    function trouverIban(element) {
        const copie = element.cloneNode(true);
        copie.querySelectorAll('li, p, div, h4, td, th, br').forEach(x => { x.before('\n'); x.after('\n'); });
        let presque = false;
        for (const ligne of copie.textContent.split('\n')) {
            const m = /[A-Z]{2}\d{2}[ \u00a0]?[A-Z0-9][A-Z0-9 \u00a0]{8,}/.exec(ligne);
            if (!m) continue;
            const n = m[0].replace(/\s/g, '');
            if (ibanJuste(n)) return { iban: n };
            presque = true;
        }
        return presque ? { faux: true } : null;
    }
    const ICONES = [['fa-star', 'Concert'], ['fa-file-lines', 'Document'], ['fa-circle-info', 'Info'], ['fa-list-check', 'À faire'],
        ['fa-music', 'Musique'], ['fa-bullhorn', 'Annonce'], ['fa-bus', 'Déplacement'], ['fa-shirt', 'Tenue'], ['fa-building-columns', 'Banque']];

    // Nettoyage du contenu : seules des balises de mise en forme sont gardées
    const BALISES = new Set(['H4', 'P', 'BR', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'U', 'A', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'DIV', 'SPAN', 'I']);
    const CLASSES = /^(members-[a-z-]+|hl|table-wrap|fas|far|fa-[a-z0-9-]+)$/;
    function nettoyer(html) {
        const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
        const net = noeud => {
            [...noeud.childNodes].forEach(n => {
                if (n.nodeType === 3) return;
                if (n.nodeType !== 1) { n.remove(); return; }
                if (n.tagName === 'B') { const s = doc.createElement('strong'); s.append(...n.childNodes); n.replaceWith(s); net(s); return; }
                if (!BALISES.has(n.tagName)) { if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED)$/.test(n.tagName)) n.remove(); else { net(n); n.replaceWith(...n.childNodes); } return; }
                [...n.attributes].forEach(a => {
                    const nom = a.name.toLowerCase();
                    if (nom === 'class') { const c = a.value.split(/\s+/).filter(x => CLASSES.test(x)); c.length ? n.setAttribute('class', c.join(' ')) : n.removeAttribute('class'); }
                    else if (nom === 'colspan' && /^\d+$/.test(a.value)) { /* gardé */ }
                    else if (nom === 'href' && n.tagName === 'A' && /^(https?:|mailto:)/i.test(a.value)) { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
                    else if (!(n.tagName === 'A' && (nom === 'target' || nom === 'rel'))) n.removeAttribute(a.name);
                });
                if (n.tagName === 'I' && !(n.getAttribute('class') || '').includes('fa-')) { const e = doc.createElement('em'); e.append(...n.childNodes); n.replaceWith(e); net(e); return; }
                if (n.tagName === 'TABLE') n.classList.add('members-table');
                if (n.tagName === 'UL' && !n.classList.contains('members-list')) n.classList.add('members-list');
                if (n.tagName === 'H4') n.classList.add('members-sub');
                net(n);
            });
        };
        const racine = doc.body.firstChild;
        net(racine);
        // tableaux toujours dans un bloc qui défile sur téléphone
        racine.querySelectorAll('table').forEach(t => { if (!t.parentElement.classList.contains('table-wrap')) { const w = doc.createElement('div'); w.className = 'table-wrap'; t.replaceWith(w); w.append(t); } });
        return racine.innerHTML.trim();
    }

    function zoneFiches(onglet) {
        const panneau = root.querySelector(`#tab-${onglet}`);
        if (!panneau) return null;
        let zone = panneau.querySelector('.fiches-zone');
        if (!zone) {
            zone = document.createElement('div');
            zone.className = 'fiches-zone';
            const planning = panneau.querySelector('[data-bloc="planning"]');
            if (onglet === 'planning' && planning) planning.after(zone); else panneau.prepend(zone);
        }
        return zone;
    }

    function rendreFiches() {
        if (!Array.isArray(data.fiches)) return;  // pas encore de fiches dans le fichier : on garde le contenu chiffré
        // les blocs écrits en dur dans l'espace membres sont remplacés par les fiches
        root.querySelectorAll('#tab-planning .members-box:not([data-bloc]):not(.fiche), #tab-documents .members-box:not(.fiche)').forEach(b => b.remove());
        const t = today();
        Object.keys(ONGLETS).forEach(onglet => {
            const zone = zoneFiches(onglet);
            if (!zone) return;
            const liste = data.fiches.filter(f => (f.onglet || 'planning') === onglet && (write || !f.fin || f.fin >= t));
            zone.innerHTML = liste.map(f => `
                <div class="members-box fiche" data-fiche="${esc(f.id)}">
                    <h3><i class="fas ${esc(f.icone || 'fa-file-lines')}"></i> ${esc(f.titre)}</h3>
                    ${write && f.fin ? `<p class="fiche-fin${f.fin < t ? ' passee' : ''}"><i class="fas fa-eye-slash"></i> ${f.fin < t ? 'Cachée aux membres depuis' : 'Cachée aux membres après'} le ${esc(dateLongue(f.fin).toLowerCase())}</p>` : ''}
                    <div class="fiche-contenu">${nettoyer(f.html)}</div>
                </div>`).join('') + (write ? `<button type="button" class="btn btn-outline fiche-ajout" data-onglet="${onglet}"><i class="fas fa-plus"></i> Ajouter une fiche dans « ${ONGLETS[onglet]} »</button>` : '');
            if (onglet === 'documents' && !liste.length && !write) zone.innerHTML = '<div class="members-box fiche"><p class="members-empty"><i class="fas fa-hourglass-half"></i> Aucun document pour le moment.</p></div>';
            if (onglet === 'cotisation') {
                if (!liste.length && !write) zone.innerHTML = '<div class="members-box fiche"><p class="members-empty"><i class="fas fa-hourglass-half"></i> Le RIB sera bientôt affiché ici. En attendant, écrivez à <a href="mailto:contact@deslyresenbrie.fr">contact@deslyresenbrie.fr</a>.</p></div>';
                zone.querySelectorAll('.fiche-contenu').forEach(c => {
                    const trouve = trouverIban(c);
                    if (trouve && trouve.faux && write) c.insertAdjacentHTML('afterend', '<p class="ed-statut erreur"><i class="fas fa-triangle-exclamation"></i> Cet IBAN n\'est pas valide : vérifiez les chiffres.</p>');
                    if (!trouve || !trouve.iban) return;
                    c.insertAdjacentHTML('afterend', '<button type="button" class="btn btn-primary copier-iban"><i class="fas fa-copy"></i> <span>Copier l\'IBAN</span></button>');
                    const b = c.nextElementSibling, texte = b.querySelector('span');
                    b.addEventListener('click', async () => {
                        try { await navigator.clipboard.writeText(trouve.iban); texte.textContent = 'IBAN copié !'; } catch { texte.textContent = 'Copie impossible : sélectionnez le numéro'; }
                        setTimeout(() => { texte.textContent = "Copier l'IBAN"; }, 2500);
                    });
                });
            }
            if (!write) return;
            zone.querySelectorAll('.fiche[data-fiche]').forEach(box => {
                box.classList.add('bloc-editable');
                box.insertAdjacentHTML('afterbegin', '<button type="button" class="btn btn-outline bloc-modifier"><i class="fas fa-pen"></i> Modifier</button>');
                box.querySelector('.bloc-modifier').addEventListener('click', () => editerFiche(box, data.fiches.find(f => f.id === box.dataset.fiche)));
            });
            zone.querySelector('.fiche-ajout').addEventListener('click', () => {
                const nouvelle = { id: 'f' + Date.now().toString(36), onglet, titre: '', icone: onglet === 'planning' ? 'fa-star' : 'fa-file-lines', html: '<p></p>' };
                if (onglet === 'cotisation') Object.assign(nouvelle, { titre: 'Régler ma cotisation', icone: 'fa-building-columns', html: FICHE_RIB });
                const box = document.createElement('div');
                box.className = 'members-box fiche';
                zone.querySelector('.fiche-ajout').before(box);
                editerFiche(box, nouvelle, true);
            });
        });
    }

    /* ---------- éditeur de fiche (texte mis en forme directement) ---------- */
    const TABLEAU_VIDE = '<div class="table-wrap"><table class="members-table"><thead><tr><th>Colonne 1</th><th>Colonne 2</th><th>Colonne 3</th></tr></thead><tbody><tr><td>…</td><td>…</td><td>…</td></tr><tr><td>…</td><td>…</td><td>…</td></tr></tbody></table></div><p></p>';

    function editerFiche(box, fiche, nouvelle) {
        if (!fiche) return;
        box.classList.add('bloc-edition');
        box.classList.remove('bloc-editable');
        box.innerHTML = `
            <h3><i class="fas fa-pen-to-square"></i> ${nouvelle ? 'Nouvelle fiche' : 'Modifier la fiche'}</h3>
            <div class="fiche-champs">
                <label class="fiche-champ large"><span>Titre</span><input type="text" class="ed-input" data-f="titre" value="${esc(fiche.titre)}" placeholder="Concert du…"></label>
                <label class="fiche-champ"><span>Onglet</span><select class="ed-input" data-f="onglet">${Object.entries(ONGLETS).map(([k, v]) => `<option value="${k}"${(fiche.onglet || 'planning') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
                <label class="fiche-champ"><span>Icône</span><select class="ed-input" data-f="icone">${ICONES.map(([k, v]) => `<option value="${k}"${fiche.icone === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
                <label class="fiche-champ"><span>Cacher après le <small>(facultatif)</small></span><input type="date" class="ed-input" data-f="fin" value="${esc(fiche.fin || '')}"></label>
            </div>
            <div class="rte-barre" role="toolbar" aria-label="Mise en forme">
                <button type="button" data-cmd="titre" title="Sous-titre"><i class="fas fa-heading"></i></button>
                <button type="button" data-cmd="texte" title="Texte normal"><i class="fas fa-paragraph"></i></button>
                <button type="button" data-cmd="gras" title="Gras"><i class="fas fa-bold"></i></button>
                <button type="button" data-cmd="liste" title="Liste à puces"><i class="fas fa-list-ul"></i></button>
                <button type="button" data-cmd="numeros" title="Liste numérotée"><i class="fas fa-list-ol"></i></button>
                <button type="button" data-cmd="lien" title="Lien"><i class="fas fa-link"></i></button>
                <span class="rte-sep"></span>
                <button type="button" data-cmd="tableau" title="Insérer un tableau"><i class="fas fa-table"></i></button>
                <button type="button" data-cmd="ligne+" title="Ajouter une ligne au tableau" class="rte-tab"><i class="fas fa-plus"></i> ligne</button>
                <button type="button" data-cmd="ligne-" title="Supprimer la ligne du tableau" class="rte-tab"><i class="fas fa-minus"></i> ligne</button>
                <button type="button" data-cmd="col+" title="Ajouter une colonne" class="rte-tab"><i class="fas fa-plus"></i> colonne</button>
                <button type="button" data-cmd="col-" title="Supprimer la colonne" class="rte-tab"><i class="fas fa-minus"></i> colonne</button>
                <button type="button" data-cmd="avant" title="Mettre la ligne en avant" class="rte-tab"><i class="fas fa-highlighter"></i></button>
            </div>
            <div class="rte" contenteditable="true" spellcheck="true">${nettoyer(fiche.html) || '<p></p>'}</div>
            <p class="ed-aide">Écrivez directement dans le cadre comme dans un traitement de texte. Pour un tableau : cliquez dans une case, puis utilisez les boutons « ligne » et « colonne ».</p>
            <div class="ed-barre">
                ${nouvelle ? '' : '<button type="button" class="btn btn-outline ed-suppr-fiche" data-ed="supprfiche"><i class="fas fa-trash"></i> Supprimer la fiche</button>'}
                <span class="ed-espace"></span>
                <button type="button" class="btn btn-outline" data-ed="annuler">Annuler</button>
                <button type="button" class="btn btn-primary" data-ed="enregistrer"><i class="fas fa-floppy-disk"></i> Enregistrer</button>
            </div>
            <p class="ed-statut" role="status"></p>`;
        const zone = box.querySelector('.rte');
        const statut = box.querySelector('.ed-statut');
        const champ = n => box.querySelector(`[data-f="${n}"]`);
        try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* rien */ }

        // case / ligne du tableau où se trouve le curseur
        const caseCourante = () => {
            const sel = getSelection();
            const n = sel && sel.anchorNode;
            const el = n && (n.nodeType === 1 ? n : n.parentElement);
            return el && zone.contains(el) ? el.closest('td, th') : null;
        };
        const majBarre = () => box.querySelectorAll('.rte-tab').forEach(b => b.disabled = !caseCourante());
        document.addEventListener('selectionchange', majBarre);
        majBarre();

        box.querySelector('.rte-barre').addEventListener('mousedown', e => e.preventDefault());  // garder la sélection
        box.querySelector('.rte-barre').addEventListener('click', e => {
            const b = e.target.closest('[data-cmd]');
            if (!b) return;
            zone.focus();
            const c = caseCourante(), tr = c && c.parentElement, table = c && c.closest('table');
            const idx = c ? [...tr.children].indexOf(c) : -1;
            switch (b.dataset.cmd) {
                case 'titre': document.execCommand('formatBlock', false, 'h4'); break;
                case 'texte': document.execCommand('formatBlock', false, 'p'); break;
                case 'gras': document.execCommand('bold'); break;
                case 'liste': document.execCommand('insertUnorderedList'); break;
                case 'numeros': document.execCommand('insertOrderedList'); break;
                case 'lien': { const url = prompt('Adresse du lien (https://…)'); if (url && /^(https?:|mailto:)/i.test(url.trim())) document.execCommand('createLink', false, url.trim()); break; }
                case 'tableau': document.execCommand('insertHTML', false, TABLEAU_VIDE); break;
                case 'ligne+': if (tr) { const n = tr.cloneNode(true); n.classList.remove('hl'); [...n.children].forEach(x => { const td = document.createElement(tr.parentElement.tagName === 'THEAD' ? 'th' : 'td'); td.textContent = '…'; x.replaceWith(td); }); if (tr.parentElement.tagName === 'THEAD') { const tb = table.tBodies[0] || table.createTBody(); const r = document.createElement('tr'); [...tr.children].forEach(() => { const td = document.createElement('td'); td.textContent = '…'; r.append(td); }); tb.prepend(r); } else tr.after(n); } break;
                case 'ligne-': if (tr && tr.parentElement.tagName !== 'THEAD') tr.remove(); break;
                case 'col+': if (table) [...table.rows].forEach(r => { const ref = r.children[idx]; const x = document.createElement(ref && ref.tagName === 'TH' ? 'th' : 'td'); x.textContent = '…'; (ref ? ref.after(x) : r.append(x)); }); break;
                case 'col-': if (table && tr.children.length > 1) [...table.rows].forEach(r => r.children[idx]?.remove()); break;
                case 'avant': if (tr && tr.parentElement.tagName !== 'THEAD') tr.classList.toggle('hl'); break;
            }
            majBarre();
        });

        const fermer = () => { document.removeEventListener('selectionchange', majBarre); rendreTout(); };
        box.querySelector('.ed-barre').addEventListener('click', async e => {
            const b = e.target.closest('[data-ed]');
            if (!b) return;
            if (b.dataset.ed === 'annuler') { fermer(); return; }
            let liste;
            if (b.dataset.ed === 'supprfiche') {
                if (!b.classList.contains('arme')) { b.classList.add('arme'); b.innerHTML = '<i class="fas fa-trash"></i> Vraiment supprimer ?'; setTimeout(() => { if (b.isConnected) { b.classList.remove('arme'); b.innerHTML = '<i class="fas fa-trash"></i> Supprimer la fiche'; } }, 4000); return; }
                liste = data.fiches.filter(f => f.id !== fiche.id);
            } else {
                const maj = { ...fiche, titre: champ('titre').value.trim(), onglet: champ('onglet').value, icone: champ('icone').value, html: nettoyer(zone.innerHTML) };
                const fin = champ('fin').value; if (fin) maj.fin = fin; else delete maj.fin;
                if (!maj.titre) { statut.className = 'ed-statut erreur'; statut.textContent = 'Donnez un titre à la fiche.'; champ('titre').focus(); return; }
                liste = nouvelle ? [...data.fiches, maj] : data.fiches.map(f => f.id === fiche.id ? maj : f);
            }
            box.querySelectorAll('.ed-barre button').forEach(x => x.disabled = true);
            statut.className = 'ed-statut'; statut.textContent = 'Enregistrement…';
            try {
                // on repart des fiches les plus récentes en ligne pour ne pas écraser celles d'un autre responsable
                const enLigne = (await lireFichier(write))?.data?.fiches;
                const base = Array.isArray(enLigne) ? enLigne : data.fiches;
                const ids = new Set(base.map(f => f.id));
                let fusion;
                if (b.dataset.ed === 'supprfiche') fusion = base.filter(f => f.id !== fiche.id);
                else { const maj = liste.find(f => f.id === fiche.id); fusion = ids.has(fiche.id) ? base.map(f => f.id === fiche.id ? maj : f) : [...base, maj]; }
                data = await ecrireBloc('fiches', fusion, `Espace membres : fiche « ${fiche.titre || liste.find(f => f.id === fiche.id)?.titre || ''} » ${b.dataset.ed === 'supprfiche' ? 'supprimée' : 'mise à jour'} depuis le site`);
                fermer();
            } catch {
                box.querySelectorAll('.ed-barre button').forEach(x => x.disabled = false);
                statut.className = 'ed-statut erreur';
                statut.textContent = 'Échec de l’enregistrement (connexion ou droits). Réessayez dans un instant.';
            }
        });
        if (nouvelle) champ('titre').focus();
    }

    /* ---------- édition ---------- */
    function boutonModifier(box, bloc) {
        if (!write) return;
        box.classList.add('bloc-editable');
        box.insertAdjacentHTML('afterbegin', `<button type="button" class="btn btn-outline bloc-modifier" data-bloc="${bloc}"><i class="fas fa-pen"></i> Modifier</button>`);
        box.querySelector('.bloc-modifier').addEventListener('click', () => ouvrirEditeur(box, bloc));
    }

    function ligneHTML(def, ligne, passe) {
        return `<tr class="${passe ? 'ed-passe' : ''}">${def.colonnes.map(c => `<td data-label="${esc(c.label)}">${c.type === 'check'
            ? `<label class="ed-check"><input type="checkbox" data-cle="${c.cle}"${ligne[c.cle] ? ' checked' : ''}><span>oui</span></label>`
            : `<input type="${c.type}" class="ed-input${c.large ? ' ed-large' : ''}" data-cle="${c.cle}" value="${esc(ligne[c.cle] || '')}" placeholder="${esc(c.ph || '')}">`}</td>`).join('')}
            <td class="ed-actions">
                ${def.trier ? '' : '<button type="button" class="ed-btn" data-ed="haut" title="Monter"><i class="fas fa-arrow-up"></i></button><button type="button" class="ed-btn" data-ed="bas" title="Descendre"><i class="fas fa-arrow-down"></i></button>'}
                <button type="button" class="ed-btn ed-suppr" data-ed="suppr" title="Supprimer cette ligne"><i class="fas fa-trash"></i></button>
            </td></tr>`;
    }

    function ouvrirEditeur(box, bloc) {
        const def = BLOCS[bloc];
        const t = today();
        let lignes = (data[bloc] || []).map(x => ({ ...x }));
        if (def.trier) lignes.sort(parDate);
        box.classList.add('bloc-edition');
        box.innerHTML = `
            <h3><i class="fas fa-pen-to-square"></i> Modifier ${def.titre}</h3>
            ${def.trier ? '<p class="ed-aide">Les lignes sont rangées par date automatiquement. Les dates passées (en gris) ne sont plus affichées aux membres : vous pouvez les supprimer.</p>' : ''}
            <div class="table-wrap">
                <table class="members-table ed-table">
                    <thead><tr>${def.colonnes.map(c => `<th>${c.label}</th>`).join('')}<th></th></tr></thead>
                    <tbody>${lignes.map(l => ligneHTML(def, l, def.trier && l.date && l.date < t)).join('')}</tbody>
                </table>
            </div>
            <div class="ed-barre">
                <button type="button" class="btn btn-outline" data-ed="ajout"><i class="fas fa-plus"></i> Ajouter une ligne</button>
                <span class="ed-espace"></span>
                <button type="button" class="btn btn-outline" data-ed="annuler">Annuler</button>
                <button type="button" class="btn btn-primary" data-ed="enregistrer"><i class="fas fa-floppy-disk"></i> Enregistrer</button>
            </div>
            <p class="ed-statut" role="status"></p>`;
        const tbody = box.querySelector('tbody');
        const statut = box.querySelector('.ed-statut');

        box.addEventListener('click', async function onClic(e) {
            const b = e.target.closest('[data-ed]');
            if (!b) return;
            const tr = b.closest('tr');
            switch (b.dataset.ed) {
                case 'ajout': {
                    tbody.insertAdjacentHTML('beforeend', ligneHTML(def, {}, false));
                    tbody.lastElementChild.querySelector('input')?.focus();
                    break;
                }
                case 'suppr':
                    if (b.classList.contains('arme')) tr.remove();
                    else { b.classList.add('arme'); b.innerHTML = '<i class="fas fa-trash"></i> Sûr ?'; setTimeout(() => { if (b.isConnected) { b.classList.remove('arme'); b.innerHTML = '<i class="fas fa-trash"></i>'; } }, 3000); }
                    break;
                case 'haut': if (tr.previousElementSibling) tr.previousElementSibling.before(tr); break;
                case 'bas': if (tr.nextElementSibling) tr.nextElementSibling.after(tr); break;
                case 'annuler':
                    box.removeEventListener('click', onClic);
                    box.classList.remove('bloc-edition');
                    rendreTout();
                    break;
                case 'enregistrer': {
                    const nouvelles = [...tbody.rows].map(row => {
                        const l = {};
                        row.querySelectorAll('[data-cle]').forEach(inp => {
                            const v = inp.type === 'checkbox' ? inp.checked : inp.value.trim();
                            if (v) l[inp.dataset.cle] = v;
                        });
                        return l;
                    }).filter(l => Object.keys(l).some(k => k !== 'important'));
                    // garder l'icône des infos pratiques existantes (même titre)
                    if (bloc === 'infos') nouvelles.forEach(n => { n.icone = (data.infos || []).find(o => o.titre === n.titre)?.icone || 'fa-circle-info'; });
                    const sansDate = def.trier && nouvelles.find(n => !n.date);
                    if (sansDate) { statut.className = 'ed-statut erreur'; statut.textContent = 'Chaque ligne doit avoir une date.'; return; }
                    b.disabled = true;
                    statut.className = 'ed-statut'; statut.textContent = 'Enregistrement…';
                    try {
                        data = await ecrireBloc(bloc, def.trier ? nouvelles.sort(parDate) : nouvelles,
                            `Espace membres : mise à jour de ${def.titre} depuis le site`);
                        box.removeEventListener('click', onClic);
                        box.classList.remove('bloc-edition');
                        rendreTout();
                        const ok = root.querySelector(`[data-bloc="${bloc}"]`);
                        ok?.insertAdjacentHTML('beforeend', '<p class="ed-statut ok"><i class="fas fa-check"></i> Enregistré : c’est en ligne pour tous les membres.</p>');
                        setTimeout(() => ok?.querySelector('.ed-statut.ok')?.remove(), 5000);
                    } catch (err) {
                        b.disabled = false;
                        statut.className = 'ed-statut erreur';
                        statut.textContent = 'Échec de l’enregistrement (connexion ou droits). Réessayez dans un instant.';
                    }
                    break;
                }
            }
        });
    }

    /* ---------- démarrage ---------- */
    async function init(container) {
        root = container;
        try { read = JSON.parse(root.querySelector('#partitionsConfig')?.textContent || 'null'); } catch { read = null; }
        if (!read || !read.jeton || read.jeton.includes('{{')) return;
        try {
            const f = await lireFichier(read);
            if (!f) return;  // pas encore de fichier : le contenu chiffré reste affiché
            data = f.data;
            rendreTout();
        } catch { /* hors ligne / quota : on garde le contenu chiffré */ }
    }

    // appelé par js/partitions.js quand le mode éditeur est déverrouillé
    function editeur(cred) {
        write = cred;
        if (data) rendreTout();
    }

    return { init, editeur };
})();

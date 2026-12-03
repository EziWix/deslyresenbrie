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
    async function lireFichier(cred) {
        const res = await fetch(`${API}/repos/${cred.depot}/contents/${FICHIER}`, { cache: 'no-store', headers: headers(cred) });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`GitHub ${res.status}`);
        const j = await res.json();
        return { sha: j.sha, data: JSON.parse(b64ToUtf8(j.content)) };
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
        const box = root.querySelector('#tab-planning .members-box');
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
    }

    /* ---------- édition ---------- */
    function boutonModifier(box, bloc) {
        if (!write) return;
        box.classList.add('bloc-editable');
        box.insertAdjacentHTML('afterbegin', `<button type="button" class="btn btn-outline bloc-modifier" data-bloc="${bloc}"><i class="fas fa-pen"></i> Modifier</button>`);
        box.querySelector('.bloc-modifier').addEventListener('click', () => ouvrirEditeur(box, bloc));
    }

    function ligneHTML(def, ligne, passe) {
        return `<tr class="${passe ? 'ed-passe' : ''}">${def.colonnes.map(c => `<td>${c.type === 'check'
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

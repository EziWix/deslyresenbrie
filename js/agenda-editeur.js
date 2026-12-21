/* =========================================================
   Agenda : mode éditeur (même mot de passe que pour les partitions).
   Ajouter, modifier ou supprimer une date depuis la page Agenda.
   La liste est la constante EVENTS de js/data.js : elle est réécrite
   en place dans le dépôt du site (l'accueil, l'agenda et les rappels
   de la veille la lisent tous là).
   ========================================================= */

(() => {
    const API = 'https://api.github.com';
    const REPO = 'EziWix/deslyresenbrie';
    const BRANCHE = 'main';
    const FICHIER = 'js/data.js';
    const STORE_ED = 'dlb_editeur_cle';
    const TYPES = ['Harmonie', 'Marching band', 'Fanfare', 'Animation'];
    const CHAMPS = ['date', 'heure', 'titre', 'lieu', 'ville', 'type', 'billetterie', 'lien'];

    let write = null, liste = [], shaFichier = null;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
    const utf8ToB64 = s => { const b = new TextEncoder().encode(s); let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t); };
    const b64ToUtf8 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
    const cle = ev => ev.date + '|' + ev.titre;
    const statut = () => document.getElementById('agStatut');

    function status(type, texte) {
        const el = statut();
        if (!el) return;
        el.hidden = !texte;
        el.className = 'form-status ' + type;
        el.textContent = texte || '';
    }

    /* ---------- GitHub ---------- */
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
    async function lire() {
        const f = await gh(`contents/${FICHIER}?ref=${BRANCHE}`);
        shaFichier = f.sha;
        const texte = b64ToUtf8(f.content);
        const l = agendaDepuisTexte(texte);
        if (!l) throw new Error('Liste EVENTS introuvable dans data.js');
        return { texte, liste: l };
    }
    const bloc = l => 'const EVENTS = [\n' + l.map(ev => '    ' + JSON.stringify(ev)).join(',\n') + '\n];';
    // réécrit la liste dans data.js ; relit le fichier juste avant pour ne rien écraser
    async function enregistrer(message, changer) {
        for (let essai = 0; essai < 2; essai++) {
            const { texte, liste: actuelle } = await lire();
            const nouvelle = changer(actuelle.map(e => ({ ...e })));
            nouvelle.sort((a, b) => a.date.localeCompare(b.date));
            const contenu = texte.replace(/const EVENTS = \[[\s\S]*?\n\];/, bloc(nouvelle));
            try {
                await gh(`contents/${FICHIER}`, { method: 'PUT', body: { message, content: utf8ToB64(contenu), sha: shaFichier, branch: BRANCHE } });
                return nouvelle;
            } catch (e) {
                if (essai === 1 || e.status !== 409) throw e;  // 409 : modifié entre-temps, on recommence
            }
        }
    }
    function erreur(e) {
        console.warn('Agenda', e);
        status('err', e && (e.status === 401 || e.status === 403 || e.status === 404)
            ? "La clé d'écriture n'a pas le droit de modifier le site. Rien n'a été enregistré."
            : "L'enregistrement a échoué. Rechargez la page et réessayez.");
    }

    /* ---------- affichage en mode éditeur ---------- */
    function afficher() {
        window.AGENDA = liste;
        reafficherAgenda();
        document.querySelectorAll('#upcomingEvents .agenda-item').forEach(art => {
            if (art.querySelector('.ag-actions')) return;
            art.insertAdjacentHTML('beforeend', `<div class="ag-actions">
                <button type="button" data-act="modifier" title="Modifier"><i class="fas fa-pen"></i><span> Modifier</span></button>
                <button type="button" data-act="suppr" class="ag-suppr" title="Supprimer"><i class="fas fa-trash"></i></button>
            </div>`);
        });
        // dates passées : pour pouvoir faire le ménage
        const passees = liste.filter(ev => parseDate(ev.date) < new Date(new Date().setHours(0, 0, 0, 0)));
        let bloc = document.getElementById('agPassees');
        if (!bloc) {
            bloc = document.createElement('details');
            bloc.id = 'agPassees';
            bloc.className = 'ag-passees';
            document.getElementById('upcomingEvents').after(bloc);
        }
        bloc.hidden = !passees.length;
        bloc.innerHTML = `<summary>Dates passées (${passees.length}) : elles ne s'affichent plus sur le site</summary>
            ${passees.slice().reverse().map(ev => `<div class="ag-passee" data-k="${esc(cle(ev))}"><span>${esc(ev.date.split('-').reverse().join('/'))} · ${esc(ev.titre)}${ev.ville ? ' · ' + esc(ev.ville) : ''}</span>
                <span class="ag-actions"><button type="button" data-act="modifier" title="Modifier"><i class="fas fa-pen"></i></button><button type="button" data-act="suppr" class="ag-suppr" title="Supprimer"><i class="fas fa-trash"></i></button></span></div>`).join('')}`;
    }

    document.addEventListener('click', e => {
        if (!write) return;
        const btn = e.target.closest('.ag-actions button, #agAjouter');
        if (!btn) return;
        if (btn.id === 'agAjouter') { formulaire(null); return; }
        const k = btn.closest('[data-k]')?.dataset.k;
        const ev = liste.find(x => cle(x) === k);
        if (!ev) return;
        if (btn.dataset.act === 'modifier') { formulaire(ev); return; }
        if (btn.dataset.act === 'suppr') {
            if (btn.dataset.confirm !== '1') {
                btn.dataset.confirm = '1';
                btn.innerHTML = '<i class="fas fa-trash"></i> Supprimer ?';
                setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = ''; btn.innerHTML = '<i class="fas fa-trash"></i>'; } }, 4000);
                return;
            }
            sauver(`Agenda : suppression du ${ev.date} (${ev.titre})`, l => l.filter(x => cle(x) !== k), `« ${ev.titre} » supprimé de l'agenda.`);
        }
    });

    async function sauver(message, changer, ok) {
        status('ok', 'Enregistrement…');
        try {
            liste = await enregistrer(message, changer);
            afficher();
            status('ok', ok + ' Visible par tous dans une minute environ.');
        } catch (e) {
            erreur(e);
        }
    }

    /* ---------- formulaire ajouter / modifier ---------- */
    function formulaire(ev) {
        fermer();
        const v = ev || { type: 'Harmonie' };
        const types = TYPES.includes(v.type) || !v.type ? TYPES : TYPES.concat(v.type);
        const fond = document.createElement('div');
        fond.className = 'ag-modal';
        fond.innerHTML = `
            <form class="ag-form" novalidate>
                <h2>${ev ? 'Modifier la date' : 'Ajouter une date'}</h2>
                <div class="ag-grille">
                    <label>Date *<input type="date" name="date" required value="${esc(v.date)}"></label>
                    <label>Heure<input type="text" name="heure" placeholder="ex. 20h30, 15h00 – 17h00" value="${esc(v.heure)}"></label>
                    <label class="ag-large">Titre *<input type="text" name="titre" required placeholder="ex. Concert de la Sainte-Cécile" value="${esc(v.titre)}"></label>
                    <label>Formation<select name="type">${types.map(t => `<option${t === v.type ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
                    <label>Ville<input type="text" name="ville" placeholder="ex. Coulommiers" value="${esc(v.ville)}"></label>
                    <label class="ag-large">Lieu précis<input type="text" name="lieu" placeholder="ex. Salle des fêtes, église…" value="${esc(v.lieu)}"></label>
                    <label class="ag-large">Lien de billetterie<input type="url" name="billetterie" placeholder="https://… (affiche un bouton « Réserver »)" value="${esc(v.billetterie)}"></label>
                    <label class="ag-large">Lien d'informations<input type="url" name="lien" placeholder="https://… (page de l'événement, Facebook…)" value="${esc(v.lien)}"></label>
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
        form.querySelector(ev ? '[name="titre"]' : '[name="date"]').focus();
        fond.addEventListener('click', e => { if (e.target === fond || e.target.closest('[data-fermer]')) fermer(); });
        fond.addEventListener('keydown', e => { if (e.key === 'Escape') fermer(); });
        form.addEventListener('submit', e => {
            e.preventDefault();
            const n = {};
            CHAMPS.forEach(c => { const x = (form.elements[c]?.value || '').trim(); if (x) n[c] = x; });
            if (ev && ev.aConfirmer) n.aConfirmer = true;
            const err = form.querySelector('.ag-erreur');
            const probleme = !/^\d{4}-\d{2}-\d{2}$/.test(n.date || '') ? 'Indiquez la date.'
                : !n.titre ? 'Indiquez un titre.'
                : [n.billetterie, n.lien].some(u => u && !/^https?:\/\//i.test(u)) ? 'Les liens doivent commencer par https://'
                : liste.some(x => cle(x) === cle(n) && (!ev || cle(ev) !== cle(n))) ? 'Il y a déjà une date avec ce titre ce jour-là.'
                : '';
            if (probleme) { err.textContent = probleme; err.hidden = false; return; }
            fermer();
            const jolie = n.date.split('-').reverse().join('/');
            if (ev) {
                const k = cle(ev);
                sauver(`Agenda : ${jolie} (${n.titre}) modifié`, l => l.map(x => (cle(x) === k ? n : x)), `« ${n.titre} » (${jolie}) mis à jour.`);
            } else {
                sauver(`Agenda : ajout du ${jolie} (${n.titre})`, l => l.concat(n), `« ${n.titre} » ajouté le ${jolie}.`);
            }
        });
    }
    function fermer() {
        document.querySelectorAll('.ag-modal').forEach(m => m.remove());
        document.body.style.overflow = '';
    }

    /* ---------- déverrouillage ---------- */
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
        window.AGENDA_EDITEUR = true;
        const barre = document.getElementById('agEditeur');
        barre.className = 'editor-bar on';
        barre.hidden = false;
        barre.innerHTML = `<span><i class="fas fa-pen-to-square"></i> <strong>Mode éditeur</strong> : ajoutez une date, ou modifiez / supprimez une date avec ses boutons.</span>
            <span class="ag-barre-boutons"><button type="button" class="btn btn-primary" id="agAjouter"><i class="fas fa-plus"></i> Ajouter une date</button>
            <button type="button" class="btn btn-outline ag-quitter"><i class="fas fa-lock"></i> Quitter</button></span>`;
        barre.querySelector('.ag-quitter').addEventListener('click', () => { try { sessionStorage.removeItem(STORE_ED); } catch { /* rien */ } location.reload(); });
        status('ok', "Chargement de l'agenda à jour…");
        try {
            liste = (await lire()).liste;
            afficher();
            status('', '');
        } catch (e) { erreur(e); }
    }
    function formulaireMdp() {
        const barre = document.getElementById('agEditeur');
        barre.className = 'editor-bar';
        barre.hidden = false;
        barre.innerHTML = `<span><i class="fas fa-pen-to-square"></i> Responsable de l'agenda ? Déverrouillez le mode éditeur.</span>
            <form class="editor-form"><input type="password" placeholder="Mot de passe éditeur" aria-label="Mot de passe éditeur" autocomplete="current-password" required>
            <button type="submit" class="btn btn-dark"><i class="fas fa-unlock"></i> Déverrouiller</button></form>
            <p class="editor-error" hidden><i class="fas fa-circle-exclamation"></i> Mot de passe éditeur incorrect</p>`;
        const form = barre.querySelector('form'), champ = form.querySelector('input'), err = barre.querySelector('.editor-error');
        barre.scrollIntoView({ block: 'center', behavior: 'smooth' });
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
        if (typeof EDITEUR_DATA === 'undefined' || !document.getElementById('upcomingEvents')) return;
        // accès discret : rien n'est visible ; ?editeur dans l'adresse affiche la demande de mot de passe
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
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else setTimeout(init);
})();

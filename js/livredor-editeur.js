/* =========================================================
   Livre d'or : modération en mode éditeur (accès discret :
   clé éditeur ouverte dans cet onglet, ou « ?editeur » dans l'adresse).
   Les messages arrivent « en attente » dans le tableau Google du site ;
   ici on les publie, les refuse ou les supprime.
   La preuve envoyée au script est tirée de la clé d'écriture des
   éditeurs (la clé elle-même ne quitte pas le navigateur).
   ========================================================= */

(() => {
    const SCRIPT = typeof CLASSEMENT_URL !== 'undefined' ? CLASSEMENT_URL : '';
    const STORE_ED = 'dlb_editeur_cle';
    let preuve = null, messages = [];
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
    const zone = () => document.getElementById('livreEditeur');

    function status(type, texte) {
        const el = document.getElementById('livreStatut');
        if (!el) return;
        el.hidden = !texte;
        el.className = 'form-status ' + type;
        el.textContent = texte || '';
    }
    async function appel(corps) {
        const r = await fetch(SCRIPT, { method: 'POST', body: JSON.stringify({ ...corps, preuve }) });
        const d = await r.json();
        if (!d.ok) throw new Error(d.erreur || 'Refus');
        return d;
    }
    function erreur(e) {
        console.warn('Livre d\'or', e);
        status('err', /refus|accès/i.test(e && e.message)
            ? "Le script Google n'accepte pas encore la modération : il faut y coller la nouvelle version (voir les explications)."
            : "Impossible de joindre le tableau des messages. Réessayez dans un instant.");
    }

    function afficher() {
        const attente = messages.filter(m => !/^publi|^refus/i.test(m.statut));
        const traites = messages.filter(m => /^publi|^refus/i.test(m.statut));
        const ligne = m => `
            <article class="livre-modo${/^publi/i.test(m.statut) ? ' publie' : /^refus/i.test(m.statut) ? ' refuse' : ''}" data-id="${esc(m.id)}">
                <div class="livre-modo-tete"><strong>${esc(m.nom)}</strong><span>${esc(m.date.split('-').reverse().join('/'))} · ${esc(m.statut || 'en attente')}</span></div>
                <p>${esc(m.message).replace(/\n/g, '<br>')}</p>
                <div class="livre-modo-boutons">
                    ${/^publi/i.test(m.statut) ? '' : '<button type="button" class="btn btn-primary" data-act="publié"><i class="fas fa-check"></i> Publier</button>'}
                    ${/^refus/i.test(m.statut) ? '' : `<button type="button" class="btn btn-outline" data-act="refusé"><i class="fas fa-eye-slash"></i> ${/^publi/i.test(m.statut) ? 'Retirer du site' : 'Refuser'}</button>`}
                    <button type="button" class="btn btn-outline livre-suppr" data-act="supprimer"><i class="fas fa-trash"></i></button>
                </div>
            </article>`;
        zone().querySelector('.livre-panneau').innerHTML = `
            <h3>Messages en attente (${attente.length})</h3>
            ${attente.map(ligne).join('') || '<p class="livre-vide">Aucun message en attente.</p>'}
            ${traites.length ? `<details class="ag-passees"><summary>Messages déjà traités (${traites.length})</summary>${traites.map(ligne).join('')}</details>` : ''}`;
    }

    document.addEventListener('click', async e => {
        if (!preuve) return;
        const btn = e.target.closest('.livre-modo-boutons button, .livre-recharger');
        if (!btn) return;
        if (btn.classList.contains('livre-recharger')) { charger(); return; }
        const id = btn.closest('[data-id]').dataset.id;
        const m = messages.find(x => x.id === id);
        const act = btn.dataset.act;
        if (act === 'supprimer' && btn.dataset.confirm !== '1') {
            btn.dataset.confirm = '1';
            btn.innerHTML = '<i class="fas fa-trash"></i> Supprimer ?';
            setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = ''; btn.innerHTML = '<i class="fas fa-trash"></i>'; } }, 4000);
            return;
        }
        btn.disabled = true;
        status('ok', 'Enregistrement…');
        try {
            if (act === 'supprimer') {
                await appel({ action: 'livredor_supprimer', id });
                messages = messages.filter(x => x.id !== id);
                status('ok', `Message de ${m.nom} supprimé.`);
            } else {
                await appel({ action: 'livredor_statut', id, statut: act });
                m.statut = act;
                status('ok', act === 'publié' ? `Message de ${m.nom} publié : il apparaît dans le livre d'or (jusqu'à 2 minutes).` : `Message de ${m.nom} masqué.`);
            }
            afficher();
        } catch (err) {
            btn.disabled = false;
            erreur(err);
        }
    });

    async function charger() {
        status('ok', 'Chargement des messages…');
        try {
            messages = (await appel({ action: 'livredor_liste' })).messages || [];
            afficher();
            status('', '');
        } catch (e) { erreur(e); }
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
        const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('dlb-livredor:' + acces.jeton));
        preuve = [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
        const z = zone();
        z.hidden = false;
        z.innerHTML = `<div class="editor-bar on"><span><i class="fas fa-pen-to-square"></i> <strong>Modération du livre d'or</strong> : publiez ou refusez les messages reçus.</span>
                <span class="ag-barre-boutons"><button type="button" class="btn btn-outline livre-recharger"><i class="fas fa-rotate"></i> Actualiser</button>
                <button type="button" class="btn btn-outline livre-quitter"><i class="fas fa-lock"></i> Quitter</button></span></div>
            <p id="livreStatut" class="form-status" hidden role="status"></p>
            <div class="livre-panneau"></div>`;
        z.querySelector('.livre-quitter').addEventListener('click', () => { try { sessionStorage.removeItem(STORE_ED); } catch { /* rien */ } location.href = location.pathname; });
        charger();
    }
    function formulaireMdp() {
        const z = zone();
        z.hidden = false;
        z.innerHTML = `<div class="editor-bar"><span><i class="fas fa-pen-to-square"></i> Modération du livre d'or</span>
            <form class="editor-form"><input type="password" placeholder="Mot de passe éditeur" aria-label="Mot de passe éditeur" autocomplete="current-password" required>
            <button type="submit" class="btn btn-dark"><i class="fas fa-unlock"></i> Déverrouiller</button></form>
            <p class="editor-error" hidden><i class="fas fa-circle-exclamation"></i> Mot de passe éditeur incorrect</p></div>`;
        const form = z.querySelector('form'), champ = form.querySelector('input'), err = z.querySelector('.editor-error');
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
        if (typeof EDITEUR_DATA === 'undefined' || !SCRIPT || !zone()) return;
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

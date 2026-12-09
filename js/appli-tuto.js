/* Page « Installer l'appli » : onglets iPhone / Android, le bon onglet s'ouvre selon le téléphone */
(() => {
    const onglets = document.querySelectorAll('.tuto-onglet');
    if (!onglets.length) return;
    const montrer = cle => {
        onglets.forEach(o => { const on = o.dataset.tuto === cle; o.classList.toggle('active', on); o.setAttribute('aria-selected', on); });
        document.querySelectorAll('.tuto-panneau').forEach(p => { p.hidden = p.id !== 'tuto-' + cle; });
    };
    onglets.forEach(o => o.addEventListener('click', () => montrer(o.dataset.tuto)));
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    montrer(/android/i.test(navigator.userAgent) ? 'android' : ios ? 'iphone' : 'iphone');

    // Android / ordinateur : bouton « Installer maintenant » quand le navigateur le permet
    const btn = document.querySelector('.tuto-installer');
    window.addEventListener('beforeinstallprompt', () => { if (btn) btn.hidden = false; });
    btn?.addEventListener('click', () => document.querySelector('.app-install-link[data-app-install], .app-chip [data-app-install]')?.click());
})();

/* =========================================================
   Plein écran des jeux : le jeu sort de la page (posé directement
   dans <body>) et tout le reste est masqué. La page ne défile donc
   plus du tout : sur iPhone, un élément « fixed » se décalait quand
   la page derrière était longue et déjà descendue.
   ========================================================= */
function sortDeLaPage(jeu, oui) {
    const racine = document.documentElement;
    if (oui && !jeu.repere) {
        jeu.repere = document.createComment('place du jeu');
        jeu.hauteurPage = window.scrollY;
        jeu.before(jeu.repere);
        document.body.append(jeu);
        racine.classList.add('parade-full-lock');
        window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (!oui && jeu.repere) {
        racine.classList.remove('parade-full-lock');
        jeu.repere.replaceWith(jeu);
        jeu.repere = null;
        // retour à l'endroit d'où l'on vient (deux fois : la page retrouve sa hauteur à l'image suivante)
        const revient = () => window.scrollTo({ top: jeu.hauteurPage, behavior: 'instant' });
        revient();
        requestAnimationFrame(revient);
    }
}

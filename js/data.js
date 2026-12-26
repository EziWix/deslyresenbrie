/* =========================================================
   CONTENU MODIFIABLE — c'est le seul fichier à toucher
   pour ajouter des concerts ou des photos.
   ========================================================= */

/*
   AGENDA (se modifie aussi depuis le site : page Agenda › Mode éditeur, qui réécrit la liste ci-dessous ;
   garder une date par ligne, au format JSON)
   - date  : "AAAA-MM-JJ" (les dates passées basculent toutes seules dans "Déjà joué")
   - heure, lieu, ville, type : texte libre
   - lien  : facultatif (billetterie, page Facebook de l'événement…)
   - billetterie : facultatif, lien de réservation (affiche un bouton « Billetterie » tant que la date n'est pas passée)
   - aConfirmer : true pour afficher l'étiquette « À confirmer »
*/
const EVENTS = [
    {"date":"2026-10-30","heure":"20h00","titre":"Prestation de la fanfare","ville":"La Ferté-sous-Jouarre","type":"Fanfare"},
    {"date":"2026-10-31","heure":"10h – 12h","titre":"Prestation du marching band","ville":"La Ferté-sous-Jouarre","type":"Marching band"},
    {"date":"2026-11-08","titre":"Concert de l'harmonie (CMF)","ville":"Beaumont-sur-Oise (95)","type":"Harmonie"},
    {"date":"2026-11-21","titre":"Concert de la Sainte-Cécile","ville":"Saint-Jean-les-Deux-Jumeaux","type":"Harmonie"},
    {"date":"2026-11-29","heure":"15h00","titre":"Concert de la Sainte-Cécile","ville":"Chailly-en-Brie","type":"Harmonie"},
    {"date":"2026-12-04","titre":"Illuminations","ville":"La Ferté-sous-Jouarre","type":"Marching band"},
    {"date":"2026-12-05","titre":"Prestation du marching band","ville":"Jouarre","type":"Marching band"},
    {"date":"2026-12-19","heure":"En soirée","titre":"Concert","ville":"Trélou-sur-Marne (02)","type":"Harmonie"},
    {"date":"2027-01-17","heure":"16h00","titre":"Concert du Nouvel An","lieu":"La Sucrerie","ville":"Coulommiers","type":"Harmonie","billetterie":"https://www.helloasso.com/associations/orchestre-d-harmonie-de-coulommiers/evenements/concert-du-nouvel-an-17-janvier-2027-a-16h00-2"},
    {"date":"2027-03-21","heure":"15h00","titre":"Concert caritatif – La Symphonie du Grand Écran","lieu":"Salle Les Passerelles","ville":"Pontault-Combault","type":"Harmonie","billetterie":"https://my.weezevent.com/la-symphonie-du-grand-ecran"},
    {"date":"2027-11-14","titre":"Rencontre FM77","ville":"Vaires-sur-Marne","type":"Harmonie"}
];

/*
   ÉCOUTER (lecteur de l'accueil)
   Se modifie depuis le site : accueil › lecteur › « Modifier les morceaux » (mode éditeur).
   À la main : déposer le .mp3 dans audio/, puis ajouter une ligne ici au format JSON
   {"titre": "...", "src": "audio/nom.mp3"} (un morceau par ligne).
*/
const TRACKS = [
    {"titre":"Le Roi Lion","src":"audio/le-roi-lion.mp3"},
    {"titre":"Avatar","src":"audio/avatar.mp3"},
    {"titre":"James Bond","src":"audio/james-bond.mp3"},
    {"titre":"The Witch and the Saint","src":"audio/the-witch-and-the-saint.mp3"},
    {"titre":"Dans les yeux d'Émilie","src":"audio/dans-les-yeux-demilie.mp3"},
    {"titre":"France Gall","src":"audio/france-gall.mp3"},
    {"titre":"Forrest Gump","src":"audio/forrest-gump.mp3"},
    {"titre":"A Klezmer Karnival","src":"audio/a-klezmer-karnival.mp3"}
];

/*
   GALERIE
   - Déposer les photos dans le dossier images/galerie/
   - Puis ajouter une ligne ici : { src: "images/galerie/nom.jpg", legende: "..." }
*/
const PHOTOS = [
    // { src: "images/galerie/repetition-1.jpg", legende: "Première répétition" },
];

/*
   PUBLICITÉS (page « Publicités » : orchestres amis, leurs concerts, partenaires…)
   - titre   : obligatoire
   - qui     : facultatif, l'orchestre ou la structure (ex. "Harmonie de …")
   - texte   : facultatif, quelques lignes
   - date    : facultatif, "AAAA-MM-JJ" ; une fois passée, la pub disparaît toute seule
   - heure, lieu : facultatif
   - image   : facultatif, l'affiche, à déposer dans images/pubs/ (ex. "images/pubs/concert.jpg")
   - lien    : facultatif, site, billetterie ou page Facebook ; bouton : texte du bouton (par défaut « En savoir plus »)
   - liens   : à la place de lien, pour plusieurs boutons : [{ texte: "…", url: "…", icone: "fas fa-ticket" }, …]
               (les boutons « Réserver… » sont rouges, les autres blancs)
   - quand   : facultatif, remplace l'affichage de la date (ex. plusieurs dates) ; fin : dernière date, "AAAA-MM-JJ"
   - details : facultatif, petite liste d'infos (tarifs…) : ["…", "…"]
   Les pubs s'affichent dans l'ordre de cette liste.
   Se modifie depuis le site : page Publicités en mode éditeur (?editeur). Une pub par ligne, au format JSON.
*/
const PUBS = [
    {"titre":"Des Femmes Jouent pour Des Femmes","qui":"Collectif Musique Solidaire","quand":"Samedi 6 mars 2027 à 20h00 · Dimanche 7 mars 2027 à 15h00","fin":"2027-03-07","lieu":"Le Palais des Rencontres, Champagne-sur-Seine (77)","texte":"Deux grands concerts caritatifs à l'occasion de la Journée des droits des femmes, au profit de l'association Des Étoiles et Des Femmes. Ensemble, illuminons l'espoir !","details":["12 € jusqu'au 20 février, 15 € à partir du 21 février ou sur place","5 € pour les enfants de 6 à 8 ans, gratuit pour les moins de 5 ans"],"image":"images/pubs/des-femmes-jouent-pour-des-femmes-2027.webp","liens":[{"texte":"Réserver – samedi 6 mars","icone":"fas fa-ticket","url":"https://www.helloasso.com/associations/collectif-musique-solidaire/evenements/des-femmes-jouent-pour-des-femmes-2027-concert-du-samedi-6-mars"},{"texte":"Réserver – dimanche 7 mars","icone":"fas fa-ticket","url":"https://www.helloasso.com/associations/collectif-musique-solidaire/evenements/des-femmes-jouent-pour-des-femmes-2027-concert-du-dimanche-7-mars"},{"texte":"Parrains et marraines (samedi soir)","icone":"fab fa-facebook","url":"https://www.facebook.com/permalink.php?story_fbid=pfbid0ipgYAwxoi2siMFsjYrXLsFzv4pv6fGHE59qt9TTHeQRvxAFDNXdkNHzGJjni8BuKl&id=100086239823683"}]}
];

/*
   LIVRE D'OR
   Les messages envoyés depuis le site arrivent dans le tableau Google du site (onglet « Livre d'or »)
   et se publient depuis la page Livre d'or en mode éditeur (?editeur).
   On peut aussi en ajouter un ici, à la main :
   { nom: "...", date: "AAAA-MM-JJ", message: "..." }
*/
const GUESTBOOK = [
];

/*
   FORMULAIRE DE CONTACT
   Clé gratuite à créer sur https://web3forms.com (les messages arrivent par mail).
   Tant qu'elle est vide, le formulaire affiche un message d'erreur.
*/
const WEB3FORMS_KEY = "";

/*
   Classement du jeu « La Grande Parade » : URL du script Google (finit par /exec).
   Installation expliquée en haut de outils/classement-apps-script.gs.
   Tant qu'elle est vide, le classement n'apparaît pas.
*/
const CLASSEMENT_URL = "https://script.google.com/macros/s/AKfycbzGCCoLnuYByTmV8D2X0AY-sOxsxoVnFBMJ6NQp_o1QbYcBkZ6NhVJbfTr_7jUXlr7e/exec";

/*
   Notifications de l'appli : clé publique d'envoi (créée par outils/cles-notifications.mjs).
   Les abonnés sont gardés par le script Google ci-dessus (CLASSEMENT_URL).
   Vide = notifications désactivées.
*/
const NOTIFS_CLE = "BHwkADUN96EVONHv7QAoR75N1jjr3HdYjpJt7Si3EPlRle-9kRxKCrSndlsyWcFRwfbodAw60zYYdPe1D35zEUA";
/*
   Décor de saison, choisi tout seul d'après la date :
   - noel      : du 1er décembre au 6 janvier (neige, guirlande, lyre de Noël, jeu enneigé)
   - printemps : du 20 mars au 17 juin (pétales et fleurs)
   - musique   : du 18 au 22 juin, Fête de la musique (confettis et fanions)
   - ete       : du 23 juin au 21 septembre (lucioles et guinguette)
   - automne   : du 22 septembre au 30 novembre (feuilles)
   - le reste de l'hiver : aucun décor
   Pour forcer un décor, écrire son nom dans SAISON_FORCEE ('aucun' = pas de décor) ; vide = automatique.
   Pour en voir un avant l'heure : ajouter ?saison=printemps à l'adresse du site.
*/
const SAISON_FORCEE = "";
const SAISON = (() => {
    const voulue = new URLSearchParams(location.search).get('saison') || SAISON_FORCEE;
    if (voulue) return voulue;
    const d = new Date(), j = (d.getMonth() + 1) * 100 + d.getDate();   // 25 décembre = 1225
    if (j >= 1201 || j <= 106) return 'noel';
    if (j < 320) return '';
    if (j < 618) return 'printemps';
    if (j <= 622) return 'musique';
    if (j < 922) return 'ete';
    return 'automne';
})();
const MODE_NOEL = SAISON === 'noel';

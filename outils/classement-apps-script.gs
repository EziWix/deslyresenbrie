/**
 * Classement de « La Grande Parade » (deslyresenbrie.fr/jeu)
 * ----------------------------------------------------------
 * Script Google Apps Script relié à une feuille Google Sheets.
 * Les scores sont enregistrés dans l'onglet « Scores » (créé tout seul).
 *
 * INSTALLATION (une seule fois) :
 *  1. Ouvrir https://sheets.new (nouvelle feuille), la nommer « Classement Parade ».
 *  2. Menu Extensions > Apps Script. Tout effacer, coller ce fichier, enregistrer.
 *  3. Bouton Déployer > Nouveau déploiement > type « Application Web » :
 *       - Exécuter en tant que : Moi
 *       - Qui a accès : Tout le monde
 *     Déployer, autoriser l'accès demandé par Google.
 *  4. Copier l'URL qui finit par /exec et la mettre dans CLASSEMENT_URL (js/data.js).
 *
 * MODÉRATION : supprimer une ligne de l'onglet « Scores » suffit à retirer un score.
 *
 * NOTIFICATIONS (même script) : l'onglet « Abonnés » garde la liste des téléphones
 * qui ont activé les notifications de l'appli (adresse d'envoi + canaux public/membres).
 * Le service d'envoi (GitHub Actions du dépôt des partitions) lit cette liste avec un
 * mot de passe dont seule l'empreinte SHA-256 est écrite ici (CLE_ENVOI_SHA256).
 * LIVRE D'OR (même script) : l'onglet « Livre d'or » reçoit les messages envoyés depuis le
 * site ; ils sont publiés tout de suite (statut « publié »), sauf s'ils contiennent un gros mot.
 * Pour retirer un message : sur la page Livre d'or du site en mode éditeur (preuve tirée de la
 * clé d'écriture des éditeurs, seule son empreinte est ici : MODERATION_SHA256), ou bien
 * écrire « refusé » dans sa colonne Statut, ou supprimer sa ligne dans la feuille.
 *
 * LE GRAND CONCERT (jeu de rythme, même script) : l'onglet « Scores Concert » reçoit les scores.
 * Un classement par morceau, plus un total (meilleur score de chaque morceau, additionnés).
 *
 * CONTACT (même script) : le formulaire de la page Contact envoie un mail à CONTACT_MAIL
 * (« Répondre » écrit directement à la personne). Rien n'est gardé dans la feuille.
 * ADHÉSION (même script) : la fiche remplie sur la page Adhésion arrive au même endroit, avec le
 * bulletin rempli et signé en pièce jointe (PDF). Rien n'est gardé dans la feuille non plus.
 * Expéditeur : une adresse ajoutée dans Gmail (Paramètres > Comptes > Envoyer des e-mails en
 * tant que) : CONTACT_MAIL en priorité, sinon la première de la liste ; à défaut, le Gmail du compte.
 *
 * Après une modification de ce script : Déployer > Gérer les déploiements > modifier
 * (crayon) > Version : Nouvelle version (l'URL reste la même).
 */

// identifiant de la feuille « Classement Parade » (dans son adresse : /spreadsheets/d/<ID>/edit)
const ID_FEUILLE = '1k4nY_V3zA7PEoHTmAbltcJcr14jNKd-ulsOmCCKOYDU';
const ONGLET = 'Scores';
const TOP = 20;
const MOTS_INTERDITS = ['merde', 'pute', 'putain', 'connard', 'conard', 'salope', 'encule', 'nique', 'batard', 'bite', 'couille', 'nazi', 'hitler', 'fdp', 'ntm', 'pd'];

// empreinte SHA-256 du mot de passe du service d'envoi des notifications (le mot de passe n'est pas ici)
const CLE_ENVOI_SHA256 = 'ca4fd02696350e3b61433b86f8b2a0b5c645a2d90cf4fba146fe3d2023b03e27';
const ONGLET_ABONNES = 'Abonnés';
const ONGLET_LIVRE = "Livre d'or";
const CONTACT_MAIL = 'contact@deslyresenbrie.fr';
const SUJETS_CONTACT = ['Renseignement', "Rejoindre l'association", 'Demande de prestation', 'Autre'];
// empreinte de la preuve des éditeurs (calculée à partir de leur clé d'écriture, qui n'est pas ici)
const MODERATION_SHA256 = '1e90418461faeb3a46a0408f487bc4246dcc94e464becb6ca7e146ea37b4f793';
const CANAUX = ['public', 'membres'];
// services d'envoi des navigateurs (Chrome/Android, Safari/iPhone, Firefox, Edge)
const SERVICES_PUSH = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;

function feuille_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(ID_FEUILLE);
  let sh = ss.getSheetByName(ONGLET);
  if (!sh) {
    sh = ss.insertSheet(ONGLET);
    sh.appendRow(['Date', 'Pseudo', 'Score', 'Mètres', 'Notes', 'Durée (s)']);
    sh.setFrozenRows(1);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function normalise_(p) {
  return String(p || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pseudoValide_(p) {
  if (!/^[\p{L}\p{N} _.\-']{2,16}$/u.test(p)) return false;
  const n = normalise_(p).replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
  return n.length >= 2 && !MOTS_INTERDITS.some(m => (m.length <= 3 ? n === m : n.indexOf(m) !== -1));
}

/** Meilleur score de chaque pseudo, du plus haut au plus bas. */
function classement_() {
  const cache = CacheService.getScriptCache();
  const enCache = cache.get('top');
  if (enCache) return JSON.parse(enCache);
  const sh = feuille_();
  const n = sh.getLastRow() - 1;
  const meilleurs = {};
  if (n > 0) {
    sh.getRange(2, 1, n, 6).getValues().forEach(r => {
      const pseudo = String(r[1]).trim(), score = Number(r[2]) || 0;
      if (!pseudo) return;
      const cle = normalise_(pseudo);
      if (!meilleurs[cle] || score > meilleurs[cle].score) {
        meilleurs[cle] = { pseudo, score, metres: Number(r[3]) || 0 };
      }
    });
  }
  const liste = Object.keys(meilleurs).map(k => meilleurs[k]).sort((a, b) => b.score - a.score);
  cache.put('top', JSON.stringify(liste), 60);
  return liste;
}

/* ---------- Le Grand Concert (jeu de rythme) ---------- */
const ONGLET_CONCERT = 'Scores Concert';
const NIVEAUX_CONCERT = ['Facile', 'Normal', 'Difficile'];
// nombre de notes de chaque morceau [facile, normal, difficile] : affiché par outils/rythme/creer-morceaux.py
const NOTES_CONCERT = {
  'le-roi-lion': [537, 1027, 2107],
  'france-gall': [652, 1219, 2202],
  'the-witch-and-the-saint': [684, 1303, 2612],
  'forrest-gump': [382, 742, 1551],
  'james-bond': [251, 470, 829],
  'avatar': [474, 934, 1825],
  'dans-les-yeux-demilie': [488, 1052, 1592],
  'a-klezmer-karnival': [358, 713, 1269],
};

function feuilleConcert_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(ID_FEUILLE);
  let sh = ss.getSheetByName(ONGLET_CONCERT);
  if (!sh) {
    sh = ss.insertSheet(ONGLET_CONCERT);
    sh.appendRow(['Date', 'Pseudo', 'Score', 'Morceau', 'Niveau', 'Parfait', 'Super', 'Bien', 'Raté']);
    sh.setFrozenRows(1);
  }
  return sh;
}

/** { total: [...], '<morceau>': [...] } : meilleur score de chaque pseudo, du plus haut au plus bas. */
function classementsConcert_() {
  const sh = feuilleConcert_();
  const n = sh.getLastRow() - 1;
  const parMorceau = {}, noms = {};
  Object.keys(NOTES_CONCERT).forEach(id => { parMorceau[id] = {}; });
  if (n > 0) {
    sh.getRange(2, 1, n, 4).getValues().forEach(r => {
      const pseudo = String(r[1]).trim(), score = Number(r[2]) || 0, m = parMorceau[String(r[3])];
      if (!pseudo || !m) return;
      const cle = normalise_(pseudo);
      noms[cle] = pseudo;
      m[cle] = Math.max(m[cle] || 0, score);
    });
  }
  const total = {}, listes = {};
  const range_ = o => Object.keys(o).map(k => ({ pseudo: noms[k], score: o[k] })).sort((a, b) => b.score - a.score);
  Object.keys(parMorceau).forEach(id => {
    Object.keys(parMorceau[id]).forEach(k => { total[k] = (total[k] || 0) + parMorceau[id][k]; });
    listes[id] = range_(parMorceau[id]);
  });
  listes.total = range_(total);
  return listes;
}

/** Ce que le site affiche : les premiers de chaque classement. */
function topsConcert_(listes) {
  const cache = CacheService.getScriptCache();
  if (!listes) {
    const enCache = cache.get('concert');
    if (enCache) return JSON.parse(enCache);
    listes = classementsConcert_();
  }
  const tops = {};
  Object.keys(listes).forEach(id => { tops[id] = { top: listes[id].slice(0, TOP), joueurs: listes[id].length }; });
  cache.put('concert', JSON.stringify(tops), 60);
  return tops;
}

/** Score maximum possible avec n notes : 100 points par note, ×2 dès la 10e d'affilée, ×3 la 20e, ×4 la 30e. */
function maxConcert_(n) {
  let s = 0;
  for (let i = 1; i <= n; i++) s += 100 * Math.min(4, 1 + Math.floor(i / 10));
  return s;
}

function concert_(d) {
  const pseudo = String(d.pseudo || '').trim().replace(/\s+/g, ' ');
  if (!pseudoValide_(pseudo)) return json_({ ok: false, erreur: 'Pseudo refusé (2 à 16 lettres ou chiffres, et poli !).' });
  const morceau = String(d.morceau), niveau = Number(d.niveau), score = Number(d.score);
  const compte = Array.isArray(d.compte) ? d.compte.map(Number) : [];
  const connu = Object.prototype.hasOwnProperty.call(NOTES_CONCERT, morceau) && [0, 1, 2].indexOf(niveau) !== -1;
  const entiers = compte.length === 4 && compte.concat(score).every(v => Number.isInteger(v) && v >= 0);
  if (!connu || !entiers) return json_({ ok: false, erreur: 'Score invalide.' });
  // garde-fous contre les scores inventés : le détail doit correspondre au morceau et au score
  // (20 % de marge sur le nombre de notes : on peut retoucher un morceau sans redéployer ce script)
  const prevu = NOTES_CONCERT[morceau][niveau], n = compte.reduce((a, b) => a + b, 0);
  const base = compte[0] * 100 + compte[1] * 70 + compte[2] * 40;
  const plausible = n >= prevu * 0.8 && n <= prevu * 1.2
    && score > 0 && score >= base && score <= base * 4 && score <= maxConcert_(n - compte[3]);
  if (!plausible) return json_({ ok: false, erreur: 'Score refusé.' });

  const verrou = LockService.getScriptLock();
  verrou.waitLock(10000);
  let listes;
  try {
    feuilleConcert_().appendRow([new Date(), pseudo, score, morceau, NIVEAUX_CONCERT[niveau]].concat(compte));
    SpreadsheetApp.flush();
    listes = classementsConcert_();
  } finally {
    verrou.releaseLock();
  }
  const cle = normalise_(pseudo);
  const rang = id => listes[id].findIndex(x => normalise_(x.pseudo) === cle) + 1;
  return json_({ ok: true, jeu: 'concert', rang: rang(morceau), rangTotal: rang('total'), tops: topsConcert_(listes) });
}

/* ---------- notifications : abonnés ---------- */
function abonnes_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(ID_FEUILLE);
  let sh = ss.getSheetByName(ONGLET_ABONNES);
  if (!sh) {
    sh = ss.insertSheet(ONGLET_ABONNES);
    sh.appendRow(['Date', 'Adresse d\'envoi', 'p256dh', 'auth', 'Canaux', 'Appareil']);
    sh.setFrozenRows(1);
  }
  return sh;
}

function cleValide_(cle) {
  const octets = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(cle || ''), Utilities.Charset.UTF_8);
  const hex = octets.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
  return hex === CLE_ENVOI_SHA256;
}

function ligneAbonne_(sh, endpoint) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  const adresses = sh.getRange(2, 2, n, 1).getValues();
  for (let i = 0; i < n; i++) if (adresses[i][0] === endpoint) return i + 2;
  return 0;
}

function notifications_(d) {
  const verrou = LockService.getScriptLock();
  verrou.waitLock(10000);
  try {
    const sh = abonnes_();
    if (d.action === 'abonner') {
      const a = d.abonnement || {}, k = a.keys || {};
      const endpoint = String(a.endpoint || '');
      if (!SERVICES_PUSH.test(endpoint) || endpoint.length > 1000 || !/^[\w-]{20,200}$/.test(k.p256dh || '') || !/^[\w-]{8,100}$/.test(k.auth || '')) {
        return json_({ ok: false, erreur: 'Abonnement invalide.' });
      }
      const canaux = (Array.isArray(d.canaux) ? d.canaux : []).filter(c => CANAUX.indexOf(c) !== -1);
      if (!canaux.length) return json_({ ok: false, erreur: 'Aucun canal.' });
      const ligne = [new Date(), endpoint, k.p256dh, k.auth, canaux.join(','), String(d.appareil || '').slice(0, 60)];
      const n = ligneAbonne_(sh, endpoint);
      if (n) sh.getRange(n, 1, 1, 6).setValues([ligne]); else sh.appendRow(ligne);
      return json_({ ok: true, canaux });
    }
    if (d.action === 'desabonner') {
      const n = ligneAbonne_(sh, String(d.endpoint || ''));
      if (n) sh.deleteRow(n);
      return json_({ ok: true });
    }
    // réservé au service d'envoi
    if (!cleValide_(d.cle)) return json_({ ok: false, erreur: 'Accès refusé.' });
    if (d.action === 'abonnes') {
      const n = sh.getLastRow() - 1;
      const liste = n < 1 ? [] : sh.getRange(2, 2, n, 4).getValues()
        .filter(r => r[0])
        .map(r => ({ endpoint: r[0], keys: { p256dh: r[1], auth: r[2] }, canaux: String(r[3]).split(',') }));
      return json_({ ok: true, abonnes: liste });
    }
    if (d.action === 'purger') {
      const morts = (d.endpoints || []).map(String);
      for (let i = morts.length - 1; i >= 0; i--) {
        const n = ligneAbonne_(sh, morts[i]);
        if (n) sh.deleteRow(n);
      }
      return json_({ ok: true, retires: morts.length });
    }
    return json_({ ok: false, erreur: 'Action inconnue.' });
  } finally {
    verrou.releaseLock();
  }
}

/* ---------- livre d'or ---------- */
function livre_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(ID_FEUILLE);
  let sh = ss.getSheetByName(ONGLET_LIVRE);
  if (!sh) {
    sh = ss.insertSheet(ONGLET_LIVRE);
    sh.appendRow(['Date', 'Id', 'Nom', 'Message', 'Statut']);
    sh.setFrozenRows(1);
  }
  return sh;
}

function hex256_(texte) {
  const octets = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texte || ''), Utilities.Charset.UTF_8);
  return octets.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function messages_(publiesSeulement) {
  const sh = livre_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, 5).getValues()
    .filter(r => r[1] && (!publiesSeulement || String(r[4]).toLowerCase().indexOf('publi') === 0))
    .map(r => ({ date: Utilities.formatDate(new Date(r[0]), 'Europe/Paris', 'yyyy-MM-dd'), id: String(r[1]), nom: String(r[2]), message: String(r[3]), statut: String(r[4]) }))
    .reverse();
}

function publies_() {
  const cache = CacheService.getScriptCache();
  const enCache = cache.get('livredor');
  if (enCache) return JSON.parse(enCache);
  const liste = messages_(true);
  cache.put('livredor', JSON.stringify(liste), 120);
  return liste;
}

function ligneMessage_(sh, id) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  const ids = sh.getRange(2, 2, n, 1).getValues();
  for (let i = 0; i < n; i++) if (String(ids[i][0]) === id) return i + 2;
  return 0;
}

function livredor_(d) {
  if (d.action === 'livredor') {
    if (d.piege) return json_({ ok: true });  // robot : on fait semblant
    const nom = String(d.nom || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const message = String(d.message || '').trim().replace(/\r/g, '').slice(0, 1500);
    if (nom.length < 2 || message.length < 3) return json_({ ok: false, erreur: 'Indiquez votre nom et un message.' });
    const mots = (nom + ' ' + message).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/);
    if (mots.some(m => MOTS_INTERDITS.indexOf(m) !== -1)) return json_({ ok: false, erreur: 'Message refusé : merci de rester poli.' });
    // pas plus de 20 messages par heure pour tout le site (contre les robots)
    const cache = CacheService.getScriptCache();
    const cle = 'lo' + Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyyMMddHH');
    const nb = Number(cache.get(cle) || 0);
    if (nb >= 20) return json_({ ok: false, erreur: 'Beaucoup de messages en ce moment : réessayez plus tard.' });
    cache.put(cle, String(nb + 1), 3600);
    const verrou = LockService.getScriptLock();
    verrou.waitLock(10000);
    try {
      livre_().appendRow([new Date(), Utilities.getUuid().slice(0, 8), nom, message, 'publié']);
      CacheService.getScriptCache().remove('livredor');
    } finally {
      verrou.releaseLock();
    }
    return json_({ ok: true, messages: publies_() });
  }
  // modération : réservée aux éditeurs du site
  if (hex256_(d.preuve) !== MODERATION_SHA256) return json_({ ok: false, erreur: 'Accès refusé.' });
  if (d.action === 'livredor_liste') return json_({ ok: true, messages: messages_(false) });
  const verrou = LockService.getScriptLock();
  verrou.waitLock(10000);
  try {
    const sh = livre_();
    const n = ligneMessage_(sh, String(d.id || ''));
    if (!n) return json_({ ok: false, erreur: 'Message introuvable.' });
    if (d.action === 'livredor_statut') sh.getRange(n, 5).setValue(d.statut === 'publié' ? 'publié' : 'refusé');
    else if (d.action === 'livredor_supprimer') sh.deleteRow(n);
    else return json_({ ok: false, erreur: 'Action inconnue.' });
    CacheService.getScriptCache().remove('livredor');
    return json_({ ok: true });
  } finally {
    verrou.releaseLock();
  }
}

/* ---------- contact : envoi par mail ---------- */
function contact_(d) {
  if (d.piege) return json_({ ok: true });  // robot : on fait semblant
  const propre = (v, n) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, n);
  const nom = propre(d.nom, 60), prenom = propre(d.prenom, 60), email = propre(d.email, 120), tel = propre(d.telephone, 30);
  const sujet = SUJETS_CONTACT.indexOf(d.sujet) !== -1 ? d.sujet : 'Autre';
  const message = String(d.message || '').trim().replace(/\r/g, '').slice(0, 5000);
  if (!nom || !prenom || message.length < 3) return json_({ ok: false, erreur: 'Merci de remplir votre nom, prénom et message.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json_({ ok: false, erreur: 'Adresse e-mail invalide.' });
  // pas plus de 30 demandes par heure pour tout le site (contre les robots)
  const cache = CacheService.getScriptCache();
  const cle = 'ct' + Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyyMMddHH');
  const nb = Number(cache.get(cle) || 0);
  if (nb >= 30) return json_({ ok: false, erreur: 'Beaucoup de demandes en ce moment : réessayez plus tard ou écrivez-nous directement.' });
  cache.put(cle, String(nb + 1), 3600);
  const html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const corps = 'Nouvelle demande depuis le site deslyresenbrie.fr\n\n'
    + 'Sujet : ' + sujet + '\nNom : ' + prenom + ' ' + nom + '\nE-mail : ' + email + (tel ? '\nTéléphone : ' + tel : '')
    + '\n\nMessage :\n' + message + '\n\n(Répondez simplement à ce mail pour écrire à ' + prenom + '.)';
  const corpsHtml = '<p style="color:#7a6366">Nouvelle demande depuis le site <b>deslyresenbrie.fr</b></p>'
    + '<table style="border-collapse:collapse;font-family:sans-serif">'
    + '<tr><td style="padding:4px 12px 4px 0;color:#7a6366">Sujet</td><td><b>' + html(sujet) + '</b></td></tr>'
    + '<tr><td style="padding:4px 12px 4px 0;color:#7a6366">Nom</td><td>' + html(prenom + ' ' + nom) + '</td></tr>'
    + '<tr><td style="padding:4px 12px 4px 0;color:#7a6366">E-mail</td><td><a href="mailto:' + html(email) + '">' + html(email) + '</a></td></tr>'
    + (tel ? '<tr><td style="padding:4px 12px 4px 0;color:#7a6366">Téléphone</td><td><a href="tel:' + html(tel) + '">' + html(tel) + '</a></td></tr>' : '')
    + '</table><p style="white-space:pre-wrap;font-family:sans-serif;border-left:4px solid #e3131f;padding-left:12px">' + html(message) + '</p>'
    + '<p style="color:#7a6366;font-size:13px">Répondez simplement à ce mail pour écrire à ' + html(prenom) + '.</p>';
  const objet = '[Site] ' + sujet + ' — ' + prenom + ' ' + nom;
  return json_({ ok: true, expediteur: envoieMail_(objet, corps, corpsHtml, email, []) });
}

/** Envoie un mail à l'association ; « Répondre » écrit à la personne. */
function envoieMail_(objet, corps, corpsHtml, repondreA, pieces, vers) {
  vers = vers || CONTACT_MAIL;
  // expéditeur « contact@deslyresenbrie.fr » si cette adresse est ajoutée dans Gmail (Envoyer en tant que),
  // sinon le Gmail du compte qui possède ce script
  // (n'importe quelle adresse ajoutée dans « Envoyer en tant que » convient : contact@ en priorité, sinon la première)
  let alias = '';
  try {
    const liste = GmailApp.getAliases();
    alias = liste.indexOf(CONTACT_MAIL) !== -1 ? CONTACT_MAIL : (liste[0] || '');
  } catch (err) { alias = ''; }
  if (alias) {
    GmailApp.sendEmail(vers, objet, corps, { from: alias, name: 'Site Des Lyres en Brie', replyTo: repondreA, htmlBody: corpsHtml, attachments: pieces });
  } else {
    MailApp.sendEmail({ to: vers, replyTo: repondreA, name: 'Site Des Lyres en Brie', subject: objet, body: corps, htmlBody: corpsHtml, attachments: pieces });
  }
  return alias ? 'alias' : 'gmail';
}

function doGet(e) {
  if (e && e.parameter && e.parameter.livredor) return json_({ ok: true, messages: publies_() });
  if (e && e.parameter && e.parameter.jeu === 'concert') return json_({ ok: true, jeu: 'concert', tops: topsConcert_() });
  const liste = classement_();
  return json_({ ok: true, top: liste.slice(0, TOP), joueurs: liste.length });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, erreur: 'Données illisibles.' }); }
  if (d && d.action === 'contact') return contact_(d);
  if (d && d.action === 'adhesion') return adhesion_(d);
  if (d && d.action === 'concert') return concert_(d);
  if (d && d.action && String(d.action).indexOf('livredor') === 0) return livredor_(d);
  if (d && d.action) return notifications_(d);

  const pseudo = String(d.pseudo || '').trim().replace(/\s+/g, ' ');
  const score = Math.floor(Number(d.score)), metres = Math.floor(Number(d.metres));
  const notes = Math.floor(Number(d.notes)), duree = Number(d.duree);

  if (!pseudoValide_(pseudo)) return json_({ ok: false, erreur: 'Pseudo refusé (2 à 16 lettres ou chiffres, et poli !).' });
  if (![score, metres, notes, duree].every(v => isFinite(v) && v >= 0)) return json_({ ok: false, erreur: 'Score invalide.' });
  // garde-fous contre les scores inventés (calculés sur les règles du jeu, avec de la marge) :
  // vitesse max ≈ 19,5 m/s ; au plus 5 notes tous les 7 m ; multiplicateur max ×4 ;
  // une lyre au plus tous les 7 m (400 points max quand la troupe est complète)
  const plausible = metres <= duree * 20 + 20
    && notes <= metres * 0.75 + 10
    && score <= metres * 4 + notes * 40 + (metres / 7) * 400 + 1000;
  if (!plausible || score > 10000000) return json_({ ok: false, erreur: 'Score refusé.' });

  const verrou = LockService.getScriptLock();
  verrou.waitLock(10000);
  try {
    feuille_().appendRow([new Date(), pseudo, score, metres, notes, Math.round(duree)]);
    CacheService.getScriptCache().remove('top');
  } finally {
    verrou.releaseLock();
  }

  const liste = classement_();
  const cle = normalise_(pseudo);
  const rang = liste.findIndex(x => normalise_(x.pseudo) === cle) + 1;
  return json_({ ok: true, rang, top: liste.slice(0, TOP), joueurs: liste.length });
}

/* ---------- Fiche d'adhésion : reçue du site, renvoyée par mail en PDF déjà rempli et signé ----------
   Rien n'est gardé dans la feuille Google : les informations ne sont que dans le mail. */
const COTISATION = '30 euros';
// fiches d'essai (aperçu sur l'ordinateur, ou page ouverte avec ?essai) : envoyées à cette adresse, jamais à
// CONTACT_MAIL. À remplir seulement dans l'éditeur Google : ce fichier-ci est public.
const MAIL_ESSAI = '';
const FORMATIONS = ["Orchestre d'harmonie", 'Marching band', 'Fanfare'];
const REGLEMENTS = ['Chèque', 'Espèces', 'Virement'];

function saison_(date) {  // la saison commence en juillet : inscriptions d'été pour la rentrée
  const a = Number(Utilities.formatDate(date, 'Europe/Paris', 'yyyy')), m = Number(Utilities.formatDate(date, 'Europe/Paris', 'MM'));
  return m >= 7 ? a + ' / ' + (a + 1) : (a - 1) + ' / ' + a;
}

function adhesion_(d) {
  if (d.piege) return json_({ ok: true, adhesion: true });  // robot : on fait semblant
  const refus = t => json_({ ok: false, erreur: t });
  if (d.essai && !MAIL_ESSAI) return refus("Pas d'adresse d'essai dans le script.");
  const propre = (v, n) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, n);
  const f = {
    nom: propre(d.nom, 60), prenom: propre(d.prenom, 60), adresse: propre(d.adresse, 120), cp: propre(d.cp, 10), ville: propre(d.ville, 60),
    telephone: propre(d.telephone, 30), email: propre(d.email, 120), instrument: propre(d.instrument, 80), serie: propre(d.serie, 60), faitA: propre(d.faitA, 60), responsable: propre(d.responsable, 80),
    formations: FORMATIONS.filter(x => Array.isArray(d.formations) && d.formations.indexOf(x) !== -1),
    reglement: REGLEMENTS.indexOf(d.reglement) !== -1 ? d.reglement : '',
    image: d.image === 'Oui' || d.image === 'Non' ? d.image : '',
  };
  if (!f.nom || !f.prenom || !f.adresse || !f.cp || !f.ville || !f.telephone || !f.instrument || !f.faitA) return refus('Il manque des informations dans la fiche.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) return refus('Adresse e-mail invalide.');
  const n = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d.naissance || ''));
  if (!n || Number(n[1]) < 1900 || new Date(d.naissance + 'T00:00:00Z') > new Date()) return refus('Date de naissance invalide.');
  // moins de 18 ans : le représentant légal donne son nom et signe (règlement intérieur, article 13)
  const mineur = String(d.naissance) > (Number(Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy')) - 18) + Utilities.formatDate(new Date(), 'Europe/Paris', '-MM-dd');
  if (!mineur) f.responsable = '';
  if (mineur && !f.responsable) return refus('Indiquez le nom du représentant légal.');
  f.naissance = n[3] + ' / ' + n[2] + ' / ' + n[1];
  if (!f.formations.length) return refus('Choisissez au moins une formation.');
  if (!f.reglement) return refus('Choisissez un moyen de règlement.');
  if (!f.image) return refus("Répondez à la question sur le droit à l'image.");
  if (d.engagement !== true) return refus('Il faut accepter le règlement intérieur.');
  // signature : des traits (x, y, x, y…) dans un cadre de 1000 sur 400, jamais une image
  f.signature = (Array.isArray(d.signature) ? d.signature : []).slice(0, 80)
    .map(t => (Array.isArray(t) ? t : []).slice(0, 1200).map(v => Math.max(0, Math.min(1000, Math.round(Number(v)) || 0))))
    .filter(t => t.length >= 4 && t.length % 2 === 0);
  if (f.signature.reduce((s, t) => s + t.length, 0) < 10) return refus('Il manque la signature.');
  // pas plus de 20 fiches par heure pour tout le site (contre les robots)
  const cache = CacheService.getScriptCache(), maintenant = new Date();
  const cle = 'ad' + Utilities.formatDate(maintenant, 'Europe/Paris', 'yyyyMMddHH');
  const nb = Number(cache.get(cle) || 0);
  if (nb >= 20) return refus('Beaucoup de demandes en ce moment : réessayez plus tard.');
  cache.put(cle, String(nb + 1), 3600);

  f.date = Utilities.formatDate(maintenant, 'Europe/Paris', 'dd / MM / yyyy');
  f.saison = saison_(maintenant);
  const fichier = 'Adhesion ' + (f.saison + ' ' + f.nom + ' ' + f.prenom).replace(/ \/ /g, '-').normalize('NFD').replace(/[^\w -]/g, '') + '.pdf';
  const pdf = Utilities.newBlob(fichePdf_(f), 'application/pdf', fichier);

  const html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lignes = [['Nom', f.prenom + ' ' + f.nom], ['Né(e) le', f.naissance], ['Mineur, représentant légal', f.responsable], ['Adresse', f.adresse + ', ' + f.cp + ' ' + f.ville], ['Téléphone', f.telephone], ['E-mail', f.email],
    ['Instrument', f.instrument + (f.serie ? ' (n° de série : ' + f.serie + ')' : '')], ['Formations', f.formations.join(', ')],
    ['Cotisation', COTISATION + ' à régler : ' + f.reglement], ["Droit à l'image", f.image]].filter(l => l[1]);
  const objet = (d.essai ? '[ESSAI] ' : '[Site] ') + 'Adhésion ' + f.saison + ' — ' + f.prenom + ' ' + f.nom;
  const corps = 'Nouvelle fiche d\'adhésion remplie sur le site. Le bulletin rempli et signé est en pièce jointe.\n\n'
    + lignes.map(l => l[0] + ' : ' + l[1]).join('\n') + '\n\n(Répondez simplement à ce mail pour écrire à ' + f.prenom + '.)';
  const corpsHtml = '<div style="font-family:sans-serif"><p>Nouvelle <b>fiche d\'adhésion</b> remplie sur le site. Le bulletin rempli et signé est <b>en pièce jointe</b>.</p><table style="border-collapse:collapse">'
    + lignes.map(l => '<tr><td style="padding:4px 14px 4px 0;color:#7a6366">' + html(l[0]) + '</td><td><b>' + html(l[1]) + '</b></td></tr>').join('')
    + '</table><p style="color:#7a6366;font-size:13px">Répondez simplement à ce mail pour écrire à ' + html(f.prenom) + '.</p></div>';
  envoieMail_(objet, corps, corpsHtml, f.email, [pdf], d.essai ? MAIL_ESSAI : CONTACT_MAIL);
  return json_({ ok: true, adhesion: true });
}

// largeurs des lettres d'Helvetica (espace à ~), pour placer le texte dans le PDF
const LARGEURS = {
  F1: '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number),
  F2: '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number),
};

/** Le bulletin d'adhésion de l'association, rempli : PDF d'une page A4 écrit uniquement en caractères simples. */
function fichePdf_(f) {
  const ENCRE = '0.07 0.17 0.55', NOIR = '0 0 0', GAUCHE = 71, DROITE = 524;
  const SPECIAUX = { '’': 146, '‘': 145, '“': 147, '”': 148, '–': 150, '—': 151, '…': 133, '€': 128, 'œ': 156, 'Œ': 140, 'Š': 138, 'š': 154, 'Ž': 142, 'ž': 158, 'Ÿ': 159, 'ł': 108, 'Ł': 76 };
  const codes = s => Array.from(String(s).normalize('NFC')).map(c => {
    const k = c.codePointAt(0);
    if ((k >= 32 && k < 127) || (k >= 160 && k < 256)) return k;
    if (SPECIAUX[c]) return SPECIAUX[c];
    const b = c.normalize('NFD').charCodeAt(0);
    return b >= 32 && b < 127 ? b : 63;
  });
  const largeurLettre = (k, police) => {
    if (k > 126) {
      if (k === 133 || k === 151 || k === 140) return 1000;
      if (k === 156) return 944;
      if (k === 145 || k === 146) return police === 'F2' ? 278 : 222;
      k = k < 192 ? 48 : String.fromCharCode(k).normalize('NFD').charCodeAt(0);
      if (k > 126) k = 111;
    }
    return LARGEURS[police][k - 32];
  };
  const largeur = (s, police, taille) => codes(s).reduce((t, k) => t + largeurLettre(k, police), 0) * taille / 1000;
  const o = [];
  const haut = y => (842 - y).toFixed(1);
  const texte = (x, y, s, police, taille, couleur) => {
    o.push('BT ' + (couleur || NOIR) + ' rg /' + police + ' ' + taille.toFixed(2) + ' Tf ' + x.toFixed(1) + ' ' + haut(y) + ' Td ('
      + codes(s).map(k => k > 126 || k === 40 || k === 41 || k === 92 ? '\\' + ('00' + k.toString(8)).slice(-3) : String.fromCharCode(k)).join('') + ') Tj ET');
    return x + largeur(s, police, taille);
  };
  // « Libellé : » en gras, pointillés jusqu'à fin, réponse au stylo bleu (réduite si elle est très longue)
  const champ = (x, y, libelle, valeur, fin) => {
    const d = texte(x, y, libelle + ' :', 'F2', 10.5) + 4;
    o.push('0.55 G 0.6 w [0.6 2.2] 0 d 1 J ' + d.toFixed(1) + ' ' + haut(y + 2) + ' m ' + fin + ' ' + haut(y + 2) + ' l S [] 0 d');
    if (valeur) { const t = Math.min(11, 11 * (fin - d - 4) / largeur(valeur, 'F1', 11)); texte(d + 3, y - 0.5, valeur, 'F1', t, ENCRE); }
    return fin;
  };
  const coche = (x, y, libelle, oui, police) => {
    o.push('0 G 0.8 w ' + x.toFixed(1) + ' ' + haut(y + 0.8) + ' 8.5 8.5 re S');
    if (oui) o.push(ENCRE + ' RG 1.7 w 1 J 1 j ' + (x + 1.6).toFixed(1) + ' ' + haut(y - 3.4) + ' m ' + (x + 3.7).toFixed(1) + ' ' + haut(y - 1) + ' l ' + (x + 8.4).toFixed(1) + ' ' + haut(y - 8.6) + ' l S');
    return texte(x + 12.5, y, libelle, police || 'F2', 10.5);
  };
  const phrase = (y, morceaux) => {  // texte qui va à la ligne tout seul
    let x = GAUCHE;
    morceaux.forEach(m => m[0].split(' ').filter(String).forEach(mot => {
      if (x + largeur(mot, m[1], 10.5) > DROITE) { x = GAUCHE; y += 15; }
      x = texte(x, y, mot, m[1], 10.5) + 2.9;
    }));
    return y;
  };

  o.push('q 104 0 0 104 245.5 ' + haut(138) + ' cm /Logo Do Q');
  const titre = 'BULLETIN D’ADHÉSION – SAISON ' + f.saison;
  texte((595 - largeur(titre, 'F2', 19)) / 2, 185, titre, 'F2', 19);
  texte(GAUCHE, 216, 'ADHÉRENT', 'F2', 11);
  champ(GAUCHE, 239, 'Nom', f.nom, 430);
  champ(GAUCHE, 256, 'Prénom', f.prenom, 430);
  champ(GAUCHE, 279, 'Date de naissance', f.naissance, 290);
  champ(GAUCHE, 302, 'Adresse', f.adresse, DROITE);
  champ(champ(GAUCHE, 319, 'CP', f.cp, 165) + 8, 319, 'Ville', f.ville, 430);
  champ(GAUCHE, 342, 'Téléphone', f.telephone, 430);
  champ(GAUCHE, 359, 'E-mail', f.email, 430);
  champ(GAUCHE, 382, 'Instrument', f.instrument, 430);
  champ(GAUCHE, 405, 'N° de série de l’instrument', f.serie, 430);
  texte(GAUCHE, 442, 'FORMATION(S) CHOISIE(S)', 'F2', 11);
  [GAUCHE, 225, 345].forEach((x, i) => coche(x, 464, FORMATIONS[i].replace("'", '’'), f.formations.indexOf(FORMATIONS[i]) !== -1));
  texte(GAUCHE, 500, 'COTISATION ANNUELLE', 'F2', 11);
  coche(GAUCHE, 522, COTISATION, true);
  let x = texte(GAUCHE, 543, 'Règlement :', 'F2', 10.5) + 6;
  REGLEMENTS.forEach(r => { x = coche(x, 543, r, f.reglement === r, 'F1') + 12; });
  texte(GAUCHE, 575, 'DROIT À L’IMAGE', 'F2', 11);
  phrase(595, [['J’autorise l’association', 'F1'], ['Des Lyres en Brie', 'F2'], ['à utiliser les photographies ou vidéos sur lesquelles je peux apparaître, réalisées dans le cadre de ses activités, pour sa communication.', 'F1']]);
  coche(coche(GAUCHE, 632, 'Oui', f.image === 'Oui') + 14, 632, 'Non', f.image === 'Non');
  texte(GAUCHE, 666, 'ENGAGEMENT', 'F2', 11);
  phrase(686, [['Je reconnais avoir pris connaissance du règlement intérieur de l’association', 'F1'], ['Des Lyres en Brie', 'F2'], ['et m’engage à le respecter.', 'F1']]);
  champ(champ(GAUCHE, 727, 'Fait à', f.faitA, 225) + 8, 727, 'Le', f.date, 325);
  texte(345, 727, f.responsable ? 'Signature du représentant légal :' : 'Signature :', 'F2', 10.5);
  if (f.responsable) {
    texte(GAUCHE, 751, 'Adhérent mineur, représentant légal :', 'F2', 10.5);
    champ(GAUCHE, 768, 'Nom et prénom', f.responsable, 340);
  }
  // signature : cadre de 1000 sur 400 ramené à 150 sur 60 points
  o.push(ENCRE + ' RG 1.3 w 1 J 1 j');
  f.signature.forEach(t => {
    let l = '';
    for (let i = 0; i < t.length; i += 2) l += (365 + t[i] * 0.15).toFixed(1) + ' ' + haut(735 + Math.min(400, t[i + 1]) * 0.15) + (i ? ' l ' : ' m ');
    o.push(l + 'S');
  });
  texte(GAUCHE, 812, 'Rempli et signé en ligne sur deslyresenbrie.fr', 'F1', 7.5, '0.5 0.5 0.5');

  const flux = o.join('\n');
  const police = n => '<< /Type /Font /Subtype /Type1 /BaseFont /' + n + ' /Encoding /WinAnsiEncoding >>';
  const objets = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> /XObject << /Logo 7 0 R >> >> >>',
    '<< /Length ' + flux.length + ' >>\nstream\n' + flux + '\nendstream',
    police('Helvetica'), police('Helvetica-Bold'),
    '<< /Type /XObject /Subtype /Image /Width 300 /Height 300 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ' + (LOGO_FICHE.length + 1) + ' >>\nstream\n' + LOGO_FICHE + '>\nendstream',
  ];
  let pdf = '%PDF-1.4\n';
  const places = objets.map((c, i) => { const p = pdf.length; pdf += (i + 1) + ' 0 obj\n' + c + '\nendobj\n'; return p; });
  const table = pdf.length;
  return pdf + 'xref\n0 ' + (objets.length + 1) + '\n0000000000 65535 f \n' + places.map(p => ('000000000' + p).slice(-10) + ' 00000 n \n').join('')
    + 'trailer\n<< /Size ' + (objets.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + table + '\n%%EOF\n';
}

// logo de la fiche (image JPEG 300 x 300, écrite en chiffres)
const LOGO_FICHE = [
  'ffd8fffe000f4c61766336332e312e31303200ffdb004300080c0c0e0c0e1010101010101312131414141313131314141415151519191915151514141515181819191b1c1b1a1a191a1c1c1e1e1e242422222a2a2b33333effc400bb00010003000301010000000000000000000007060805040103020101',
  '000203010100000000000000000000000103040506020710000201030104060308100405050101010102030004110521120631411351612271813214914272b1152382a16235745407d252739333b3b216c292a234244383c1d336539417f0a34463e1846411000201020305070203070501010000000001',
  '0203110431211241718105325161911322c1b14252d1a17214622373e1c2433383a2823444ffc0001108012c012c03012200021100031100ffda000c03010002110311003f009ee94a500a52940294a500a52940294a500a52940294a500a52940294a500a52940294a500a52940294a500a52940294a500',
  'a52940294a500a52940294a500a5295040a52b8fbe8e69ad2e12090c52b44e2275d8564dd3ba7ddc501c852b84d22fc6a7616f75c9a441d62fe4cabe1917d0e0d73740294a500a52940294ae85e5edbd84266b8916341d27993f92a06d627b050f49393492bb792477e950dddf1d6188b5b5caf43ccc413f',
  '41397f557463e3aba0df3b69032fd834887fbb7c555ea47bcd92e9f896afb0978392b93952aaba4f10596afe18d8c7281930c980f8e92a46c71e5b4748ab55589a66be70953938ce2e2d6e6294ae0756d561d22dbaf941624eea46b8de76c67193c801b49e8147a1118ca72518abb7a2473d4a8ab4ee348e',
  'eae121b8b7ea048c15645937c024e0070557009d991cbb2a55a84d3c8b6ad0a941a5523b37d56f4f9a14a57c659638236925758d1065998e001da49af4507da95135f71c411b15b481a7c7fa921ead0f92e0b91e7bb5c1af1d5ee7c56b6c47606901f7727e2aafd48f79b28f4fc4c95f62dc6493f2275a55',
  '0f4ae2ab2d49d62706da66d8aae41473d8926c19ee600f655f2bda69e46154a53a52d99c5c5f8fc778a5295252294a500a52940294a500a52940294a500a52940294a5011ce9127c9fad6a5a61d8931f6fb6f297f5aa3c9b901d86a46a8a38bcb69b73a5eb1183fe5a6ea66c7be8a4db83e8df1e6d52a23a',
  'c8aae8432b00ca472208c83e91407ee94a500a529402b337126a6fa8ea128de3d540cd144bd1e13867f36239f6605699ac877b0b5bdd5c44e30c92c8a7d0c7e3e75455c91d074a8c5d49c9e718ab737ab3a55e52b904b4924b596e576ac3222483f27ac0771bc89054f61c76d631d4b6967a6b6e6ceac52c',
  '90489246c51d086565d8548e4456a3d17521aad8c571b03fa92a8e4245f5bd07d61dc6b2b54c1c09727acbcb6e82a928f30771be35ab69bb4adde6a3a95253a3b7be9eb7f079af926aa8fb8b34ab8d4ad626b752f240ecdd58e6eacb83bbdac30081d2335d5bde33b4b5ba6812096711b157915954641c1d',
  'c07d6c72ce403d15205adcc5790453c2dbd1c8a194f2f411d041d8476d64692bab9cda8d6c23a759c1adf1be4f4c9f75d19a747d16eb52ba5554658e39075d211809ba412bdefd0179f6d6a1a8f384ff0055a89fff00ef9bfe15f5d5f8aadb4ab8f67113dc48a019375951532320648396c6dc01b3b6bc42',
  'd157ef33716eae2ebfa718df6168978a4db6d97eacfbc5bac35e5d35a46df316ed860394928e64f684f557bf26a5c835ab7bbd326bf8720451c8595bd64745ceeb6323b3046c20d65d2c589663924924f693b4fd75e6a4b456de5fd370ff00cc9ca6ace9fb527ba4ff0025f53ca577acad25bfb88ede2f59',
  'cf33c94019663dca0126ba471938e59d9e558e74f757b6fcfccf2b4870aea6fa8e9f8958b4b03754cc79b0c6518f7e361ed23359baa72e058596d6ee523c324a8abdfd5aedfdec55b4fb46a7a9462f0edbce328ecf3766bc896294a5659c60a52940294a500a52940294a500a52940294a5492294a5402bb',
  'af587ca5a5dddb632cf1129f9c4f1a7f7002aadc0fa97b7692b0b9cc968dd4b76ee738cff4e57e8d49759ff4e7fe1fe2eb8b43e182f5b0bd9f3bf39163c9c98fd3420d014a52805294a0151af1170c7ca6fed56a5527c61d5b624b8e473ef5c0d99e4473a92a950d27997d2ab3a335383b3fd1aee66665e1',
  '6d65a4dcf642bf64d24613cf7831fa81a976d387d2c747bab462249278dcc8e3917ddf085ceddd4c0c67693b6af95d6b9904504ce79246ec7c829355a8246755c756afb317b314a49da37d5a7a66d98faa48e09246a8fdf6f267d0e951b8a957816226f2ea5e848557d2ef9f896b1e1da5c4e9f1aed86ab7',
  'fc36f3670faaf0edc5bea71dbc4d1b8bc791a02cd8c0cef309361c6ee798ce6a75d2ac7e4db282d77b7fab5dadcb2cc4b3103b327677555b56fb7fa27ffe8fdda906b223149b397c5622a55a54549e70da7a66d371fa223de12fd45ffddf3ffc2a91c5ba2cb0dcb5f232b4571222904e1925618c761538ce',
  '7a2aefc23fe1afbeef9ff96bde31fb5d0fdd96ff00cd5e6d781950a92a78f76fba5b2f86ca38b6d2a4d1b86efe3770d2c88cf26ee77573babba09c67006d3d26a0bad5bacc3d7e9b7b18e660971e61491f15651af1515adc0d8f4da8eac6aca5ac9d4bbe7125ae05b60d3dddc11b63448d7bb7c927ea515d',
  '4d63846f229de4b24ebe1762c1010248f273bb86237947410738e62b98e039062fa3e9cc2fe8c3afc7531d7b8c54a2b99afc4626ae1f1751c6d94559e4d5b433a587086a57520ebd3d923cf899ca97c7d8a29393f0b02a7db3b486c6de3b78577638c600e67bc93d249da4f6d77a956462a26bb118aa989b',
  '6d592594565c7c45294af6610a52940294a500a52940294a500a52940294a50814a52805411f844b364365a8c795646ea5987307f5911f410f53bd55b88ac3e52d26eedc0cb98cbc7dbd647e35c7991bbe9a03bba3ea0baa69f6d7631f3b182c074483c2ebe8606b9ca813f075a96cb9d3dcf2ff003117d4',
  'b20fdd6c79d4f740294a500a529402a81c5f7fec9a6b440fce5d1ea87c0e721f73c3f4aaff00599f89b52f947517dc398a0f998fb0e0f8dfe937d405573765c4da6028fad5d5fb30f73e592f329d53ef04daf55a7c9391b6794e3e0463747f76f540a88d232a20cb310aa3b493803ddad6b616ab636905ba',
  'f28a354f320788fa5b26a9a6b5bf71baea953669461be72bf28ff7b14fd53fea1d187d8dc1fed35215479a97fd49a3fe6ee3f75aa42ac88e72e3f07395bb143fa5fe7223ce10ff000979f774ff00cb5fae31fb5d0fdd96ff00cd5e707ff82bafbba7fe5af78c3ed7c3f765bff3557fe9f233bffdff00f27f',
  '897f6018107683907c8d645bcb7369733c0dce291d3d0adb3eac56bcacf9c6765d46a22703c37280ff00b89e16fab74d2aad2fdc5bd2ea6cd5943f1c74e31fed738ce16bef61d522de3849c750fddbc46e1f4381eed696ac6dcb96cefad4fa1ea2353d3e19c9f181b92f7489b0ff0056c61dc6bcd27b8bba',
  'a51d63556ff6cbe3f22c54a52b20e6c5294a014a5280578766daaeeb7ac43a2da99e4064763b90c2beb4b21e4a39ece9638381df8a8b63935be23bf6d32f9a2b6b78d527bb8edb219558652d9df2de26c82c3a369e631404dd14f14e098a48e4036128cad83d87749c57dea1ebad3ed340d6b483a70ea3da',
  'a46827843b32c91e061c86627209ce7a481530d00a52940294a500a52940294a501c26afa947a458cf7920de112ec5ce379d8eeaae7a32c464f40aa44369c57791add36a56f68ee03ada0b7568d41da15dc82d9c73f588edafbf1a4c92d8ae9c8924d757aea2de38f19cc6c18bb676041c8f9f6035c9dceb',
  '373a4436af7d66dd498905c5c40e25104dcb0d1ee83b87a1c1e671520ceb0c977c39af24b731752f1cdbd222fa8d148486eaf9828549ddf2ed15b0158300ca41040208e441e47dca8167d1b53e34b78f5179edadd49905b41d592445be47ce4abe22495ec23a4633565b57e29d1ed6289acecefe2b7409f3',
  '33389d91760f5b00903660213b39540257a557f48d62db5980cb0ef2b236e4b138c4913fe4b8f88f23e7560a014a57cddd6346772155416663c8003249f21405338a356f936c4aa3627b8cc71f6a8c78e4fa20e07d91159b2ac3ad6a6dab5ec939c841e0894fbd8c72f4b7ac7bcd57ab0a72da677583c3fe',
  'ef4927da96b2e3ddc8bff08d87b66a4b2b0ca5a8eb4fc33b231eee5be8d68baa3f0ae9fec3a6a330c4971f3cdda011e05f42edf326a03e34bc9a5d76e177d82dbf571c60311bbe05638eccb124d64c15a272f8eadeb5795b28fb572cdf99396a1ff52e93f99b8f89aa43ac73a67125dd9dedadcdc33de2db',
  '8655591cef04704101ce4ecce46722b52e9badd86a96bed50cca1171d609084688f64809c0ee39c1e835e92cf898b526a51a497db0d97c769bf92bbc1ffe02e3eed9ff0096bde30fb5f0fdd96ffcd5d5e11b98174eba66962012ea77725d70a9e1f136dd8bde76546dc57c5f16a2a2d2c9498e39564f686d',
  '8599338ead0f25dbcdb69ec15e52bc2de0664e6a9e31cdeaa33be9aee348965520120163b012013e5db549e2bb0f6dd32465197b73d72f6ee8d8e3fa727d1592e6bcb9b897af9669649739eb1dd8b0236820939183cb1cab6eda49ed369048fb7ad82366cf4efc609f7735edabab1814aa3a538cd6716999',
  '1aa43e11d53d86f7d9e4388aeb0bb792ca3d43f4bd53e8aab6af6274dbe9edfdea3650f6c6db50fb9b3cc570b9ac2d62f81dece30c4526bed9c747c754f91b269551e1cd57e55b1567399a2c4737790363fd31b7cf356eacd4efa9c0d484a9ce509671766294aa2f17dddc5968f33c0e626678e369579c69',
  '23619811b41e8cf319d952565dc3a925430247319191e639d7eea2c7e0ab05b70f632cf05daaef477626725df190ce338dd6e9ddc62abf3f125d5fe8f1d8a8c6a973335848a36152b8124a40f5779481d8096239501cb58baeb9aadceb136db2d377e3b307d56741bd24fd9de0f7afe4d74f4dbd7d3787ef',
  'b59233737f3c92a676f89e4eae25c74aa9de6c765731ad469a3683169569e29ae42d9c2a3d691a43f3b21f3c9c9e40b0af86bb6cb6d6ba06949839bcb64f84900f1b7bad93520ea5cf0a5a45a45cdcde3c926a0217b87bb695f796655df0abe2dddd07c3cb27dca90341b996f349b29e624c8f0216279b11',
  'b378fc2c67d3542b4b21c5f3dcdedeb48d631caf0d9db2bb22304d8d3b6e904927977e47215ca709192de4d534d3234b1585ceec05f6911bef6133ddbb9f3268093294a54014a52805294a014a57e186f2919c64119ecc8c5010cbcfa96b5abfca3a55bc062b112daa4972e424ec73be502f88633b0e7b32',
  '7a2ad769afacd37c9dab5afb0dcc80aaa4843dbdca9d844727aa73cb74f96735c4f09dec1a7e89325c1eace9f3cd1dc78598ae64cef15505b1b79e3a0f655d350b0b2d7acbab937658e41bd14c841287a2489c748f70f23404642eafb836e52c5616bfb1b8677b5c1dd9a2f7cf16482095e783cf39046d15',
  '25e8dabc7addafb4c50cf147bc5475c106feef32bbacd950766766d06a0abe4d5f56b1b986e1e329a199d649c1265b8913c2bee2736e91cf26a74d01234d1f4f11e377d9613b3b4a02c7d2c4e680a9ce834ce2ab5923f0a6a90491caa3919a1190fe67c23d27b6a4fa8d35bf9de22e1f8979a1b995bb9428',
  'fc53525d00a8978cf56eaa25d3e26f14a03cd8e88fdea7d33b4fd88efa932f2ea3b1b696e25f52242c7bfb1477b1c01de6b285ddd497b712dc4a72f2b163dd9e407728c01dc2a9a92b2b779bbe9b87f52a7a92ecc32f196ef2cce9573da3581d4afe0b7f7a5b7a4ee8d36b7bbeaf99ae06a70e08b0dc826b',
  'd61b653d547f013d623cdf67d1ac78abb47458bade8519cb7e51e2ff002cc960000600c0ececac75c59f6f750fceff0022d6b4bcd42d2c027b4cf1c3d630440c76b31380154649ef38c0e9ac9fc5e8535ebf07a6446fea890d671c1948afd06600804e0e3233b0e396474e2bf488f2304456766380aa0924',
  'f600369352c59fe0ff0052b9b532c92456d29c148240c4eeff00fa32e770f60c31edc501128665ce0919183838c8ce707b4640d95f9a99a2fc1cea052432dd5aa3853d5aa6fb866ec762abba0f680c7baa2cbed3eeb4d99a0ba85e171d0c3630ed56f5597bd491420e32b71e93f6bac7ee5b7fd92d61cadb',
  '161796b0adad834d18b95b584f524e1caee01900f3e4760c9e9a0289c6fa7efc50dea8db19eaa4f82c7287d0d91f4aa12ad757d6897d6b3db3f2951973d87de9f4360d649911a27647186462ac3b194e08f76b16a2b3bf79d7f4cabb749c1e74de9fb2f2f2772cdc3faa9d2af92463f3327cdcc3ec09f5bc',
  'd0edf2c8ad3e082320e41e4474d636ad09c21aa7b6597b348732dae14679b447d43f47d53e42a69bdc51d530f74ab2cd692e1b9f2c891aba17b6915fdacd6d28ca4c8c87bb3c88ef53823bc577ebf2cc14163c8027dcdb59272e50783eea59b4d36f31de92c6792d18f688b1bbee03bbe8aac5bd9c1a4f15',
  'cd35dc6545f1636336c31895ff00588dd2b21ceeafc2efae7782017d366b93ceeef2e263ee85f8c1aef7185bf5fa448c8332c32c124181e212f5ca8377a724311405c9eda09658a678a37921deeae46505e3de186dd63b46473c5453c4f697cb7c9751033b491fb1582229c5bcb38612cd2b7207733b87d2',
  '71b9b65f19c0cf3e9f3afd501c0585ac3a2699142587576b092efdb805e47f49c9aa9f0646f2daddea12021b50bb96619fc80485faf7b1dd5f8e2dba92e05be8b6a7fcc5fb80f8ff004edd4e599bb8e3d2aad5215adb47670456f10c2448b1a8ee518dbde799efa9076e94a54014a52805294a014a52808a',
  '75985f42d44eaf1c665b3ba510ea5081bdb0ec13eef23d8ddf91efabb10f0e4653aed1f55bab2b79c6ff005709eb613bdd318620a1f4920eca92dd164564750cac0ab2b004303b0820ec208e62a2c7d2b54e1d95e6d1ff00cd59bb16934e918e509e66063f173ed0d405d74dd1ad34cb36b48c348b26f999',
  'a43bcf3338c3339ef1b3cabe9a4e9c74ab5f651299638ddfa9de1864898ef08d8e4ef1524e1b66cc6caad5af196972b7557265d3e61eb45748cb83f0c0c7f56ef9575af38ad2e09b5d1636d42e9b606552208b3efe476c0207f4f69a907156d7f6f3718dd0b87dc786016b68adc99b633ede418e5b7474e7',
  '1cea60a81753d2974fb7d32cfacf68d56eb514ba7947adbdfea383cc46bb319c6482d8a9ea808738e350c082c50f3f9e97c86c8d4fa72de8150c55835cbbf6dd4aee6ce4758513e047e05f8b3e9aafd6049ddb3bec2d2f468c23bed77c5eacf402760e7d1e7529dff17db68967169fa684b89a18c46f3738',
  '51f1e22b8fd636f64ecf0f79e551518e4955d6352edb8e42a8c9c2a96638ee504fa2aa1575259b34bd5a7ad387193fa2f93bf757b737d399ee2679656e6ec76f701d0a07401802b481e1cd3f8aa1b3d5259278e496de2eb7aa64c3b20dd39de46c10415c8e815982b4d7e0f2f7aed366b6276db4d903ec25',
  '1bc3fbc35649ce1c368da641a7f184f6f6c8cb15bdae46f3163968a3cb127a497353a492c70a34923ac68a32cee42aa8ed24e00155db7d27a9d62f7512ca7da218635519caee0f1e7a30775318efaaff001b69f79a8e9412d15a42932c8f12fad220561803df15621b77a71b2a082f36b7b6b7c85eda78a7',
  '50705a275700f61c1d87cea2cfc22a6f6996a71caed47bb13d70bc03a4ea3697371713c52dbc2d0f56165528647df0410ad838400f888f7d81d3529ebda4fcb36b1c1bcabb9710cb96cfaa8de31b33b4a138efa9053d7f07fa4f5d1ca1ee4282ac612eac871b77778a6feef6edce3a6a07e20d40df6b1777',
  '28c40eb8ac441c6122f0a15c72d8b9d95ab35fbef9374abcb8ce1962654fce49e04fac83e8ac53404d7a0f1ecd6fbb06a7bd3c7c85c2ed993e18ff00500edf5fceba3c46b036a0d716ce924374ab3a3a1ca927c2fe443a9c83b413b6a22ab1d9413fb3b4e54f5264ead5ba0c9bbbc40fa3827d154d45ede0',
  '6dfa74f671097e34e3f2be8776acba0ea074dd460989c231eae5fcdbec27e89c37a2ab54ac4c8ec270538b8bca49a7ccd955f9650c0a9e44107d3b2abba05dfb6e976b29396eaf71fe147e039f3c67d35d6e27b99ecf46bd9adc9122c60061cd433aab30ef5524e7a39d6c16a7cee717094a2f38b6bc8aef',
  '054a22b5bad3588eb6c2ea542bf60cc486f22c18549f8a8422d326e1f5b3d5b4a8daf217b545bd8412d24a180733c7cf6e7a072c72c1357db3e2ad1af5030bc8a16e98e7221753d843ec38fb12450f05cab81d5f56b6d1ad1ee6e0f2d8880f8a57e845ef3d27a06d3557bde31b18dba8b059353b96d891db',
  'ab14cfd9498e5f0437a2bafa7683777d749a9eb6cb24cbb60b45db0db74ed192198799dbb4927901d8e1ad36e0bcdabea03fce5e7aa87ffaf07bd8c03c89006473000076e6a46a52a40a5295005294a014a52805294a014a528089f5cd3a7b5d546a91d82ea904b0886e2dca2bc8857d5963560d9d807207',
  'a73cf3559bee39160ad6d65a5fb1483989d047b991b0f528173b368c9f454fd50df1de806f601a85bae65b75c4ca39bc236ef7798f69f824f65010049aa5ecb782f9e776b80eae252768653b3039051d0a0631b315abf4ad7e2d5b4a92ed30b2c513f5d1e76c722a13fd2d8ca1ecd9cc1ac73523707b1f68',
  'd45013e3d32ef66761202e3674e36e287b8eb28af15f5389ce769e9db4af07215ed6bcfa4175e1300eb36d9ec9bf64d55ee2fd07e46be2f12e2d6e0978b1c91bdf45f44ed5fb123b2bbda0dc0b6d56ca42703ae0a4f7480a7f35688d674a8759b196d65d9bdb637e98e41eab8f88f6a922b26964f89c8f55',
  '5fce83ef87d1b312d4a7c037becdabf524f86ea268fe9af8d7e261e9a8e6eed66b2b896de65dc922628cbde3b3b41e60f48db5fbb1ba6b2bbb7b95e70ca9279eeb038f48d9579a337552be71baca8ae872aea194f686191f55471c71797b67a4ef5ab3c7bf32a4b2212192321bdf0dabbcd8527d1d342092',
  'e95017e0faff0050b89eea1964966b75883e64667eae52c000acd9c6f2ef12bdd9a9f680843f08d7db96d6b64a76cae667f8318dd5cf716627e8d674abef195ffb76b57383948316e9fedfadfde5aa860676509397d2f4d9f56bc8ad601e290ed6f7a8a3d676ee51b7bf954f9c53610699a3d85ac0b848a6',
  'c0ed63d5b1676ef63b4d73bc1fc3ff0023d9f5b32e2eae0032679c69cd62f3e97fb2d9d15c171dce3fc94039fce4a7ea45fe6aae7d966c302af89a5e0dbf24c86e94a5619dc93df03ca5b4f9e3ff00b77071e4e8a7e3cd5438df89c307d2ed1f3d175229d9b3fd053fb4fe9edae0edefae74ee1ebf96de43',
  '13cb770c3be3d601a225b74fbd38e91b474543fceb361d9470b8d56c4d5fdaf84493c3dc6175a2a8b7913da6db39085b75e3cf3eadb6ece9dd2319e58abe5deb7a46b3196b6d0e6bcbb90109bd6c98df3b379e58d892aa79fc62a1bd17489f5abd8eda2d80f8a47e88e31eb39f89474b6056ccb4b586c6de',
  '2b6817723894228ee1d27b49e64f493561af2bdc37a47c8fa6c30384ebf05a6650325998b6eef0196099ddf455ba94a80294a500a52940294a500a5295248a5295005294a014a528419d38ab831e167bdd3632f11cb4b6ea32d11e968874a76a8dabd1b3952b842658b5ab747d8b3892ddbfdd8ca8feec56',
  'c0aa5ea3c2fa6ea130b9dc6b6b9560e27830adbea721994828c723991bddf424cdf2c4d048f130c346cc87cd491ff0af8d5ff8bb4f369a89980f05d0eb01e8eb060483ddc37d2aa0560356763e8746a2ab4e135f724f9eff00d4f412368d84723d87b6b576917eba958c1700f8997120ec917638f7768ee3',
  '5942a40e16d68699706199b16f3919279472720fe47d56f41e8ab212b3e26bfa861dd6a578abca1aaf15bd7c965e3ae1ff006c83e51b74ccd02e2651ce4847beef68feb4f2159aab7cec23b41aca1c61c3df23ddf5d0ae2d2e1894c7289f9b45e5d29f63b3a2b2ce2c9d383af7dbb44b624e5a0cdbb7fb7e',
  'aff615abcba2c8a55d432b0c15600823b083b08acfbf838bddd96f2c89f5d56741de8775fdd0cbee54a3c4fae9d06c44c91896592411c61b3b80e0b166c609000e408c9a02d90dbc36cbb90c51c2b9ceec68a8b9edc2802ba7a95e2e9f657374dca189dfcd80f08f4b605479c25c573eb92cd6d73146b2c6',
  '9d6abc4182b2ef0521958b608246083b457c3f0857dd469b15a83e2ba9768fff0038bc47fbca501999dda46666396624927a493927dda99781b877dae51a95c266185be614ff00a92afbff008319e5dafe5544e1ed125d76f5615cac49879e4fc84cf21d1bedc947a790ad8b6f0456b0c70c48238e35088a',
  '39051c87ff00de9a90762b2e7106a0352d4a7954e6353d545f013667e91cb7a6a58e2cd6c59c06ce16f9f997c64738a23cfc99f92f764f6540158b525b8ea7a661dc53ad25da568f0def9ee14a5772d6da4bc9e2b78865e5708bdd9e93dc06d3dc2a83a16d257792d59ded59fd9f41b083df5d5ccd74474e',
  'e463aa4cf9edc554b4ad22f358b8105ac7bc7dfb9d91c6bf94edd03bb99e815a32e782edefaed25bab891a08628e182de21b988e35f7f21c9259b2cdba073e752159d95b69f0886da148631ef50636f693cd8f7924d67a56491f3cad53d5a939fe2937cb77e8709a0e856da15af53178e46c19a6230d237f',
  'c107bd5e8f3356aa52a4a05294a12294a500a5295205294a80294a50814a52805294a014a52805294a02b7ade94babd9bc3b1645f1c4e7deb8edfb161e16ee39acc134324123c52a947462aca79823a3ff007ceb61d5235ee1d8b575eb232b15ca8c07f7ae0724931b7c9b98ef154ce37d5666eb038c541e',
  'c4fb0ddeff0085fe4f799b295c85e58dcd84a62b989a271cb3c9876a37261de2b8fac53af4d49269a69e4d644a7c3dc526cc2dade92d08d91cbb4b443f25ba590741e6bde2a5dbdb4b4d6ac5e072b2433af85d08383ef6446da32a768f70d650ae6f4fd5ef74b6cdb4c5549c98dbc51b79a1d99ef183df57',
  '46a5b4669315d3a355b9d36a1279afb5fe4cf8e9d14fc31c4904571b372511b37257866f00907d8e0ef77118e62b4d6a9a55aeb16c6dae94b264302a70e8e39321db83b48da0820eda8075bd5edf5fb551716e60bc876c33c47791bb6370d87553cc1cb6eb6deda9f747bcf6fd3ed6e0facf12eff748a375',
  'c7f503590a4a59339bab87ab43b7069657cd3e68e3344e1cb1d04486dfac779301a595817dd1b428dd0aa0676ec1b7a6a0ee30926d678816c6dc191a2096e8a39190f8dcf7633863d016b4b5c4e96d0cb33ec58919dbc9466b3ae87ab59e946e2fa68a4bad42e9dd8f258e157624a876c9258ed621796147',
  '4d4b6966cf34e855add884a5df6c97179136683a343a1d925ba619cf8a6931b64931b4fc11c94740efae075de29834f0d05a959ae791236c7177b11eb30fc81f4aa2fd4b8a351d4414df16f11e71c39048fb27f58fa303baa9558f2a9dde66ff000fd32cd4ab34ff008165ff00a7f08fbcb2c93c8f248c5d',
  'dc96666392c4f49af8d795f444691951159d98e155412c4f600369aa0e8f2f0b1f8a9d78474436a9edd70b89645c42a79a4679b11d0cfd1d8be75d4d0384cc6c973a828c8c3476fb0807a1a5e82474272edeca97eb2210def91cc63f1aa49d2a6ee9f6a4b27fc2be58a529590738294a500a52940294a500',
  'a52940294a500a52940294a500a52940294a500a52940294a501d3b9b4b7bc8cc571124c87deb8cfa47483de306a33bee07b7932d673b427fedca3ac4f430c38f4ef54af903babdaf2e29e664d2c455a1d89b8f866bc9e866ab9e14d5edb38804e3f2a170ffda775feaaab4d69736e712c1345f0e375f8c5',
  '6bea554e92ef36f0eab5176a109706e3f9a31a64768a9ab81aff00297164c7d53d747e470ae3d0774fa6a537b2b597d7b781fe1448df1ad7ce1d3ecade4eb22b58227c11be912ab60f3190073a460e2ef73ce23a853c452941d3926f54f693b3471badea96fa5da33ce825eb328909c7ce1236839c8dd03d',
  '6383598ee6759e5690450400ff00a70aee20f20493e9ad6571656b77bbd7c114db99ddeb115f773cf191b338af9a69d651fa9696ebe50c63f96bd4a2e5bf429c2e2e961a2fd9294de6f6925c9193238a494e234773d88acdfba0d58edf87756b9c6e59caa3f2a5c443fbc83f556a0550a30a028ec031f157',
  'eabcfa5e264cbab4df669c5716dfd2c42965c0d21c1bcb9551d2900de3e5bee001e85352769fa3d8e983fcb42aad8c190f8a46f373b7d0303bab9da558a296e35557175abe939e9f8568bc97c8a5295ecc314a52805294a014a52805294a014a52805294a014a5280ce9c79a8deda6a914705d5c4286d518',
  'ac72ba2e4c926dc29033b06da8a8eafa99e77f79ff009137e3d487f844fb6f0fdc91fed24aa870c58dbea5abdb5b5c29789facde50c573bb1330daa41e6072a03a316bbab407297f783fdf9187b8c48faaa47d23f081790baa6a2a2e623b0ca8a1265efc0c23f9614f7d5e6ff8034b9e26f64325acb8f09d',
  'f692327b1d5f2d8ef5208efacd7756d2d94f2dbccbbb244e51c7783d1da3a41e91406e3b6b986f2049e091648e45de475e447c608e441da0ec3594f89353bf8b59bf48ef2e9156760aab3caaa0606c003002ad5f83dd55e3b9974e7625255696207dec883c407c24da7bd6a81c51f6f350fcfb7c4280e2be',
  '57d4befebcff00c89bf1e9f2b6a5f7f5e7fe44df8f573e0bd22cb58bcb88ef2332a241bea03ba78bac519ca10791a9b3f82387fef46fd3cfff0032a41c3f005ccf73a75cb4f34b3117440323b3903aa438058938aa571371b5c4b3496ba6c8618509569d7f59291cf71bde267911e23cf38a94af2c2db40d',
  '0f5216119847532bfaeee77d93737b2e49d83e2ac855049d89279a56df792476fca66663ee924d59b4ae25d4f4975314ef2479f1432b1789876609caf9a906a64e10d0b46bdd212692086e6672e262fe231b06202019f07870766d39ce6b8d9bf0781b530629babb03e32339994e76c4b91b41f7ae790e79',
  '2368825cd1f558759b28eea10543655d0f38e45f5909e9c7307a4106b9eae9da5a41630476f6f1ac514630aabd1e7d249e649da4ed35dca9042bc6d713437568239658c185c908eca09df1b4ee91549d1ef2e9b53b20d713b03711020cb210416e4416c1156de3aff1769f997fda551b44fb6963f74c5fbd',
  '5852edf33b3c3457ee51d17fb73dcbc4d5646411dbd959735337fa75e4f6cd75727ab7f09eba4f121da8deb74a91e9ad4951171b69bbf1457c836c788a5f80c7c0c7e0b6cfa557d45757ee349d36aa855d895ad515b54bb4b2f3c8fc705eab24ad3d9cf23c8dfae88bb1638d81d72c49ec603ceaf5afea1f',
  '26e9d3cca71230eae2fce3ec07e88cb7a2b3869b7ada75e4172bfe9382c3b5393afa549abc7196a4b75710dbc4dbd1c482424722f28047b898feaaad4ed07de6c6b60f6b190697b25ee9777b735cf4287edf79f7d5cfe9a4fc6ab6eaab7ba7d8e9a1ee6e44932cd33e669366f18f757d6f7ab8cf7935c670',
  'ee9bf29ea31230cc51fcecbd9baa762fd26c0f2cd5d78eff005963f026fde4af097b5be46754a91fde68d24a3f74a5a2fc2ecbe48bbdb6ecff00f66e3f4d27e3505edd29c8b8b807f3b27e357e2d5164b88118655a58d5876867008f72b41dcf08e93344eb142607c1dd74790e0f4643330233cc5428b95e',
  'c7baf88a38671538f6b7a8a695bbc8a34ee2ad4ac9d7ac90dd459f124a72d8fb193d607b3391dd53a9bd8ef34c92eadd8eebdbcaca7932908db0f6329d87bc5654230483cc120f98d9531f0acccda3ea711e51f5857bb7e039fac66bdc24f2e260e3f0d4f65558a516a51bd9594937dc456350bdc0ff0035',
  '73cbfef4bf8d5efca17bf7d5cfe9a5fc6ae34721e42a5fe17d0f4fd4ac5e6b984c8e277407ac917c21548185603a4d56939686d2bd4a78786dca37574b48c6fa9197ca17bf7d5cfe9a5fc6ad27a65d2c5a35adc5c487756d51e477249d8bb4927693f59ae3ff0084f45fbd8fe9a6fc7ae1b8b42d968d0db4',
  '20a46658a2c649c222b305c9da76a8e757a4e176fb8d056ad4b1b2a34a9c5c6f3d5b8c5696f023fd5b8a6f6fdd96177b58392a21dd91876c8e36e4fe4a90077d527ac933bdbef9edde6cfbb9cd7cab455a70c68f2d9443a912efc6add7876df62cb9de560703b8631dd5524e6dea6dead4a1818c16c68ddb',
  'da96ededbcc8a74be26bfd39d4348d730f4c52364e3ec1ce594f6735eead13697515ec115c4277a3954329e47c8f783b0f7d44169c1320bd717120368872a54fce4c3a1481ea63939fe9a99a38d22454455445015554600039002aea6a4b33438f9e1e6e2e95b6b3938ab2b773fe23eb4a52af34c294a541',
  '0661fc227db787ee48ff006925709c13ff005059ff00bdfb17ae6ff089f6de1fb923fda495c2704fdbfb3f29bf62f520d7359578fa258f5b661ce582176f3c14f89456aaac8bc697a979addc6e10cb0848011db18f17b8e587a2a01c770b4863d734f23a6755f4382a7ea35e714fdbcd43f3edf10aef706d',
  'b1b8d76d3036445e66ee11a1c7f7607a6ba3c51f6f350fcfb7c4280e374cd5ef74791e5b39444eebb8c4a23e5720e30e08e62ad1fc71affdf6bfa083fe5d75f85742875eb99a19a592211c5d6031eee49df0b83bc0ecdb52b7fe9c69ff007e5dfb917e2d01235a0f95747805cf88ddd9a75a40033d6c5e22',
  '00d839e45642d574bb8d22ee4b6b8520a9f0b63c322743a9e907ea3b0edada5676cb676d05ba12cb0c491296c6484500138d99d95d0d474db0d5e336f751a4bbbb46dc49196e4cac3c4b9c791c6dcd018e34fd4ef34a97adb499e16d99c6d5603a1d4e558798ad09c3fc7306a0c96f7cab6d3b10ab20fd4c',
  '8dd9b76c6c7a01254f6f45477aff00045ce968f736ae6eadd01660462689474b01b1d474b2f2e6571514501bea9542e0ed464d4b4785a562d242cd0331e6db982a4f7ee1193d2466afb40417c75fe2ed3f30ff00b4aa3e8bf6d2c7ee98bf7aaefc75fe32d3f30dfb4aa3e8bf6d2c7ee98bf78561cbb7cced',
  '70dffc51fe9cbe4d5b5d4bab68ef209609065254646f22398ef1cc576e95987169b566b468c83756f25a4f2c126c789ca377e0f3f22368ee35d4ce79d49dc6f02477d04aa30d34277fbcc6dba0f9e0e3d02a87a7409737b6b0bfab2cd1a363f259803f5560356763e8146b7a946355ef8ddf2cfe84efc23a',
  '6fb158099c624bac487b4463f563d232de9aaaf1e7eb2c7e04dfbc9534a80a0003006c007401d150af1e7eb6c7e04dfbc9593256858e630951d6c6a9bce5b4ff00eaecb9222ab690453c3236709246c71cf0ae09c7a054cf7dc6f6dd4b8b48a632b0215a45554427df1c33138e81f5d42488d232a282ccc4',
  '2a81cc927000f335fb96292091a391591d0eeb2b6c20f61ac7526b23a5ad86a55e5173d5c7257b697deb79f1a9df87ac9ad741ba91c61ae639a503ec3aa2a9ee805bc8d50b85b4eb2d46ed92e99898d43a43b02ca01f16f1e7e1d9951cc74d4fb7c00b2b900600825d83f366ada71dfc4d4f51c46b1a093e',
  'd46527bb3d123238e43c8558ec35dd434d88c36d308d0b1720c68de2200272ca4f40aae0e43c85495a070d41ac5a34f24f34644ad1e102630154e7c409cedaa6376f4373889d2842f55271bacd6d6bbb43e763c51abcd776d1bdc2b2bcd12b0ea6219567008c85cf2a97f5fd34ea9a7cb027eb0112459e5b',
  'e9c87d2195f4d562df82ed2de68a617370c63911c0223c128c0e0e1738d9526d65453b352fa9ca62ab51f529cf0e9476757edd9d6fa7131cba3c4cc8ea559495656182a4730476d5934ad7efb493bb13efc59c9864c94efdde943f076768353a6afc3b67abf8d81867c604c8369ec0ebc9c79edec3503eab',
  'a1de690df3ca1a363859936a3771e956ee3e8cd50e2e1afea6fa8e2a86323b124aef384b7fecbdff00527bd1f5fb4d5d7084c73019685c8dec76a9e4ebde368e902ad558f609a4b69526898a491b06561d047fef68e915abb4dbc17f676f72063ad8c311d8dc987a181abe13dae268b1d835876a50ec4b4b',
  '3ce2fbb8771ca5294ab4d38a52940661fc227db787ee48ff00692551f41d4d747d460bc68cca22dfca02149df465d84823667353271970dea9abea31cf690ac91adba46499634f10772461d81e446da8ebf8235ffbd17f4f07fcca02d1aa7e10ee2e2268acadfd94b0c1999f7e419fc8015554fd91ce3a2a',
  '15249393b7bea4d8380b5b9480f1c100ed92653f547be6a57d1381acb4d759ee5bdb265daa0aeec287b421c9623a0b6ce9c501d7e06d05f4eb67bdb842935ca808ac30c908da33d8643e223a001508714fdbcd47f3edf10ad9959a75ee13d6af755bcb882d43c52ca591bae84641036e19c11e914054f863',
  '5e8f40b99a6785a61245d5e15829077c367683d9529ffea4dafde33fe963fc5a8dbf8235ff00bcc7e9e0ff00994fe08d7fef31fa783fe65012cdef1948fa1b6a1696ac8cd706db32157588ee86eb081cf39c283b37b9f7c25a4f10de699a89be2cd3b4bfaf5763f3ca79e4edc30e6a7a3cb654ff00c33a0c',
  'b6fa2cf61a940075d3485a3de56ca32a0077909c1cae410720806a2ad5f80f51b4919ac87b643d182a2651d8c8701bcd39f60a0240bce3ed2deca4ea927699e365589e3000665c78df78aee8e9c649accf5665e1dd659b7469d799ef85c0f74803eba93341e029da449f540238d483eceac19dfba465caaa',
  'f6804b1e5b28090381acded34588b8c1b891e700fe4b6154fa55778771a922bf2aa140000000c00060003a00ecafd50104f1d7f8db5fb9dbf686a3bb1b8169756f70577fa99524dd0705b74e719e8a98b8af46bfd4aea092d61eb15212ac77d17077c9c6198745503f8535afbd7ff961fc7ac4927b4f4676',
  '584ab4561a9c65520bdad34e493cd97afe3b87ef297f4a9f8b5dfb2e328af2ea0b71692a19a458c3191081bdd2462a36fe14d6bef5ff00e587f1eb98d2b86b56b6d42d2696dc2a47323bb75b11c2a9c9380c49f457ada9f8f918f3c3e014656942f676fe66fb69bceef1dff89b3fccc9fbe2a87a37db3b1f',
  'ba61fdf152cf1668f7da9cf6cf6b1758123756f1a2e096047acc2aa5a670d6ad6f7d692c96c15239e3763d6c470aac09380e49f454493dac9e65b86ad4a3838c5d4827b12d1b57dfb8d0550a71dfeb6c7e04dfbc9535d459c5ba4df6a525ab5ac265089206c322e0b3291eb30ecaba7d9668701250c441c9',
  'a8ab4b57a2ec90ee9bfe3ad3ee887f68b527f1ae95b57508c76473e3dc493f90fd1aadd8f0d6af15ddbc8f6a555268998f5916c557049d8f9d82b405cdbc7770cb04a3792552ac3b8ffc4731df554637524cdbe2f151a75e8d48494924d4b65a7a37aad3cd1936ceea5b2b88ae2238789830efed53dcc320',
  'f71ad38d7915fe9525c447c125b4ac3b41eadb2a7bd4e41a82a6e14d5e391d52d8caaac42c81e301d73b1b05c1191d07955ef87f4fd5ecedaf6d2e2dca452c3218b3246712b2eeee8018ec7e67a011df485d6967a9ef1de8d68c2a46a41ca0d7dcaee2de5cb320f1c8790a92341e258b47b4681ede594995',
  'a4de564030c1463c5b7a2b8b1c27ad607f951fa687f1e9fc29ad7dea3f4d0fe3d56949649f91b1ad3c2d68eccea536af7eda597065f7f8eedfef39ff00491d7735ee267b3b6b716c8565ba85665760088918747433fd4399a8dbf8535afbd47e9a1fc7a97eef415d4b4ab5b69be6a78218c238f16e384019',
  '4e3d6438c1c798ab56db4ff234d56181a33a4d5a51da7b494b6b4b68dabe57233e1fe267d3e474bc69668656de2e49778dcf36da7255bdf01e62adbc45c41a65ce9b3410ccb7124c1428556f06181df62c06318d839e6a2cbed1351d3d889ade42a39491832467bc328d9e4c01ae19209a56dd48a5763d0a',
  '8ec7dc02abda9256366f0b87ab5235a32c9a7ed6b65db27e07c2b51f0f40f6da4d9c6e30dd5ef11d9bec5f1ee1a8cb42e129a49127bf4eaa25218407d7908e5be3dea7683e23cb654e756d38b5ab355d4b130a9b34e0d4acef26b2be56bfd45294abce785294a9245294a8205294a014a52805294a014a80',
  '669cdc6b7aac373aedce9b1c322f52a2728a7236850cc00c6cd83b6a4de1f8238e195e2d526d551dc0eb2493ac11941b554e4e33bc09f45482e34ae85eb325a5c3292acb0ca411cc1084823bc5435c27c45771982db5392474bcde6b3b995b7b79958a342ce7ec87873b4138e4c2a013a52a38d16eee26d7',
  'f5c8649a478e230f571b31291e41cee29d8b9e9c548f40294aaf6bd2c906937f246ed1ba5b4acaea486521761046d0450161a566e5ba0ba50bcfe26bb5bc10effb319b7fe70728ca64b6de5b7973353ae8f3dcdce9d692ddaeecef12b4831bbb4f495e8246091d19a039ca55338b2e26b5d12f2582478a45',
  '116eba3156199501c11b4646ca8fafadf53d274a8f558f5bbb7709049d4dc10f1bf5bbb940198e4edece40f2a0274a574ace63736b04ccbba658a390afe49740c47a33547e34bab8b4d3627b79a485cddc2a5a3628dba43e464741c6d14048b4a5459c6b753dbc7a708aee5b3596ec24b2c6e531191b4920',
  '8c851b76eca0253a5449a65b5b3de41d5713dcdebab87f67ebc309426d2a5431cae06deea96e805294a014a52805294a014a52805294a014a52805294a014a52805294a014a52808165b792db5ad566b8d0a7d4e29a45ea9ba9de55dd1b4a96561e2c8e5d9525e8138922991749974a4460423a041217072',
  'ca02af2dd00fa2adf4a90746f559ed2e1541666865000e64942001e751a699c3ff002870c41637913dbcca6568cba9592193ad72ad8383820ed1d2a6a59a54021fe0fb2d52daff00537d4629048e215eb597c3298cb0de47c61f660e473e66a60a52a40aaf6bb1493e937f1c68d23bdb4aaa8a32ccc57600',
  '06d24d5869500cf96eaeba5ad9bf0b4f2cfd498faf681172e73872fd5ef8c139ce73b39d4b7c3b677561a4dadbddb6668d4ef0cef6e82c4aa67a771481b36766cab452a414ce2cb79aeb44bc8a08de591845ba88a598e25427006d38033519de70afb026997b05a4f7a13aaf6cb27de918ef2824aaecf54e',
  '415e59c67666a7fa501f84219548040201008dd23239107683ddd151ef1a5adc5e69b1476f0c93b8bb858ac6a598280f96c0e8191b6a45a5401516f1a5acf729a718ad25bc115d89258a342f94006436c3b1b96dd9529528089f4db9892f21eab85e7b366709ed1d4a27541f6162c10617076ede552c5295',
  '205294a80294a500a52940294a500a52940294a500a52940294a500a52940294a500a52940294a500a52940294a500a52940294a50914a52840a52940294a500a52940294a500a52940294a500a52940294a500a57b4a03ca52940295ed280f295ed280f295ed280f295ed280f295ed280f295ed280f295e',
  'd280f295ed280f294af680f295ed280f295ed280f295ed280f295ed280f295ed280f295ed280f295ed7e6849ffd9',
].join('');

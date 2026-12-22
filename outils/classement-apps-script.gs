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
  // expéditeur « contact@deslyresenbrie.fr » si cette adresse est ajoutée dans Gmail (Envoyer en tant que),
  // sinon le Gmail du compte qui possède ce script
  // (n'importe quelle adresse ajoutée dans « Envoyer en tant que » convient : contact@ en priorité, sinon la première)
  let alias = '';
  try {
    const liste = GmailApp.getAliases();
    alias = liste.indexOf(CONTACT_MAIL) !== -1 ? CONTACT_MAIL : (liste[0] || '');
  } catch (err) { alias = ''; }
  if (alias) {
    GmailApp.sendEmail(CONTACT_MAIL, objet, corps, { from: alias, name: 'Site Des Lyres en Brie', replyTo: email, htmlBody: corpsHtml });
  } else {
    MailApp.sendEmail({ to: CONTACT_MAIL, replyTo: email, name: 'Site Des Lyres en Brie', subject: objet, body: corps, htmlBody: corpsHtml });
  }
  return json_({ ok: true, expediteur: alias ? 'alias' : 'gmail' });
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

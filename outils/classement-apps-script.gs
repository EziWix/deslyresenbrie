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

function doGet() {
  const liste = classement_();
  return json_({ ok: true, top: liste.slice(0, TOP), joueurs: liste.length });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, erreur: 'Données illisibles.' }); }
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

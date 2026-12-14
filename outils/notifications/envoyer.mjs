// Service d'envoi des notifications de l'appli Des Lyres en Brie.
// Tourne dans GitHub Actions (dépôt privé des partitions, .github/notifications/envoyer.mjs) :
//   node envoyer.mjs message   -> envoie _site/notification.json (écrit par le mode éditeur)
//   node envoyer.mjs rappels   -> rappels de la veille (répétitions + planning membres, concerts de l'agenda)
//   node envoyer.mjs test "Titre" "Texte" [canal]   -> envoi manuel
// Variables d'environnement : VAPID_PRIVEE, CLE_ENVOI (secrets GitHub).
// Web Push « fait main » (RFC 8291 aes128gcm + RFC 8292 VAPID) : aucune dépendance npm.
import crypto from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const VAPID_PUBLIQUE = 'BHwkADUN96EVONHv7QAoR75N1jjr3HdYjpJt7Si3EPlRle-9kRxKCrSndlsyWcFRwfbodAw60zYYdPe1D35zEUA';
const SUJET = 'https://deslyresenbrie.fr';
const SERVEUR = process.env.SERVEUR_ABONNES || 'https://script.google.com/macros/s/AKfycbzGCCoLnuYByTmV8D2X0AY-sOxsxoVnFBMJ6NQp_o1QbYcBkZ6NhVJbfTr_7jUXlr7e/exec';
const SITE = process.env.SITE || 'https://deslyresenbrie.fr';
const DOSSIER = process.env.DOSSIER_SITE || '_site';

const b64u = b => Buffer.from(b).toString('base64url');
const deb64u = s => Buffer.from(s, 'base64url');

/* ---------- VAPID (jeton signé ES256) ---------- */
let clePrivee = null;
function cleVapid() {
    if (clePrivee) return clePrivee;
    const d = process.env.VAPID_PRIVEE;
    if (!d) throw new Error('VAPID_PRIVEE manquante');
    const pub = deb64u(VAPID_PUBLIQUE);
    clePrivee = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) } });
    return clePrivee;
}
function jetonVapid(endpoint) {
    const aud = new URL(endpoint).origin;
    const entete = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const corps = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUJET }));
    const sig = crypto.sign('sha256', Buffer.from(`${entete}.${corps}`), { key: cleVapid(), dsaEncoding: 'ieee-p1363' });
    return `${entete}.${corps}.${b64u(sig)}`;
}

/* ---------- chiffrement du message (aes128gcm) ---------- */
export function chiffrer(abonnement, texte) {
    const uaPub = deb64u(abonnement.keys.p256dh), auth = deb64u(abonnement.keys.auth);
    const ecdh = crypto.createECDH('prime256v1');
    const asPub = ecdh.generateKeys();
    const secret = ecdh.computeSecret(uaPub);
    const ikm = Buffer.from(crypto.hkdfSync('sha256', secret, auth, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]), 32));
    const sel = crypto.randomBytes(16);
    const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, sel, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
    const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, sel, Buffer.from('Content-Encoding: nonce\0'), 12));
    const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
    const chiffre = Buffer.concat([c.update(Buffer.concat([Buffer.from(texte, 'utf8'), Buffer.from([2])])), c.final(), c.getAuthTag()]);
    const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
    return Buffer.concat([sel, rs, Buffer.from([asPub.length]), asPub, chiffre]);
}

export async function pousser(abonnement, message, { ttl = 86400, urgence = 'normal' } = {}) {
    const res = await fetch(abonnement.endpoint, {
        method: 'POST',
        headers: {
            TTL: String(ttl), Urgency: urgence,
            'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
            Authorization: `vapid t=${jetonVapid(abonnement.endpoint)}, k=${VAPID_PUBLIQUE}`,
        },
        body: chiffrer(abonnement, JSON.stringify(message)),
    });
    return res.status;
}

/* ---------- abonnés (script Google) ---------- */
async function serveur(corps) {
    const r = await fetch(SERVEUR, { method: 'POST', body: JSON.stringify({ ...corps, cle: process.env.CLE_ENVOI }), redirect: 'follow' });
    const d = await r.json();
    if (!d.ok) throw new Error(`Script Google : ${d.erreur}`);
    return d;
}

async function envoyerA(abonnes, messages) {
    const morts = [];
    let ok = 0, ko = 0;
    for (const a of abonnes) {
        for (const m of messages(a)) {
            try {
                const { urgence, ...charge } = m;
                const st = await pousser(a, charge, { urgence: urgence || 'normal' });
                if (st === 404 || st === 410) { morts.push(a.endpoint); break; }
                if (st >= 200 && st < 300) ok++; else { ko++; console.log(`  refus ${st} (${new URL(a.endpoint).host})`); }
            } catch (e) { ko++; console.log(`  erreur ${e.message}`); }
        }
    }
    if (morts.length) await serveur({ action: 'purger', endpoints: morts }).catch(e => console.log(e.message));
    console.log(`Envoyées : ${ok}, échecs : ${ko}, abonnements périmés retirés : ${morts.length}`);
}

/* ---------- dates (heure de Paris) ---------- */
function demainParis() {
    const p = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
    return p.format(new Date(Date.now() + 864e5));   // AAAA-MM-JJ
}
const lieuDe = (...l) => l.filter(Boolean).join(', ');
const ligne = (...l) => l.filter(Boolean).join(' · ');

async function evenementsPublics() {
    const r = await fetch(`${SITE}/js/data.js?t=${Date.now()}`);
    if (!r.ok) throw new Error(`data.js ${r.status}`);
    return vm.runInNewContext(`${await r.text()}\n;({ EVENTS })`, {}, { timeout: 2000 }).EVENTS || [];
}
function lireJson(nom) {
    const f = `${DOSSIER}/${nom}`;
    return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

async function rappels() {
    const demain = demainParis();
    console.log('Rappels pour le', demain);
    const membres = lireJson('espace-membres.json') || {};
    const reps = (membres.repetitions || []).filter(r => r.date === demain).map(r => ({
        titre: r.quoi && !/^r[ée]p[ée]tition$/i.test(r.quoi) ? `Demain : ${r.quoi}` : 'Répétition demain',
        texte: ligne(r.heure, r.lieu) || 'Pensez à vos partitions !',
        url: 'membres', tag: `rep-${r.date}`,
    }));
    const planning = (membres.planning || []).filter(p => p.date === demain).map(p => ({
        titre: `Demain : ${p.evenement}`, texte: ligne(p.heure, p.lieu) || 'Rendez-vous demain !', url: 'membres', tag: `plan-${p.date}`,
    }));
    let publics = [];
    try {
        publics = (await evenementsPublics()).filter(e => e.date === demain).map(e => ({
            titre: `Demain : ${e.titre}`,
            texte: ligne(e.heure, lieuDe(e.lieu, e.ville)) + (e.billetterie ? '. Billetterie en ligne' : '. Venez nombreux !'),
            url: 'agenda', tag: `agenda-${e.date}`,
        }));
    } catch (e) { console.log('Agenda illisible :', e.message); }
    const pourMembres = [...reps, ...planning];
    if (!pourMembres.length && !publics.length) { console.log('Rien demain.'); return; }
    const { abonnes } = await serveur({ action: 'abonnes' });
    console.log(`${abonnes.length} abonné(s) ; membres : ${pourMembres.length} rappel(s), public : ${publics.length}`);
    await envoyerA(abonnes, a => {
        const m = a.canaux.includes('membres');
        const out = m ? [...pourMembres] : [];
        // un membre reçoit déjà le rappel du planning : pas de doublon avec l'agenda public le même jour
        if (a.canaux.includes('public') && !(m && planning.length)) out.push(...publics);
        return out;
    });
}

async function message(notif) {
    if (!notif || !notif.titre) { console.log('Pas de message.'); return; }
    const canal = notif.canal === 'tous' ? null : (notif.canal || 'membres');
    const { abonnes } = await serveur({ action: 'abonnes' });
    const cibles = abonnes.filter(a => !canal || a.canaux.includes(canal));
    console.log(`Message « ${notif.titre} » -> ${cibles.length} abonné(s) (${canal || 'tous'})`);
    const m = { titre: String(notif.titre).slice(0, 80), texte: String(notif.texte || '').slice(0, 300), url: notif.url || 'membres', urgence: 'high' };
    await envoyerA(cibles, () => [m]);
}

const [mode, ...args] = process.argv.slice(2);
if (mode === 'rappels') await rappels();
else if (mode === 'message') await message(lireJson('notification.json'));
else if (mode === 'test') await message({ titre: args[0] || 'Test', texte: args[1] || 'Ceci est un test.', canal: args[2] || 'tous', url: './' });
else if (mode) { console.error('Mode inconnu :', mode); process.exit(1); }

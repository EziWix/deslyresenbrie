// Crée les clés des notifications (une seule fois) :
//   node outils/cles-notifications.mjs
// - paire VAPID (P-256) : la clé publique va dans js/data.js (NOTIFS_CLE), la privée dans les secrets GitHub
// - mot de passe du service d'envoi : la version hachée (SHA-256) va dans le script Google, le mot de passe dans les secrets GitHub
// Tout ce qui est secret est écrit dans _prive/notifications.txt (jamais publié).
import { generateKeyPairSync, randomBytes, createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

const FICHIER = new URL('../_prive/notifications.txt', import.meta.url);
if (existsSync(FICHIER) && !process.argv.includes('--forcer')) {
    console.error('_prive/notifications.txt existe déjà (ajouter --forcer pour tout régénérer : les abonnés devront se réabonner).');
    process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = publicKey.export({ format: 'jwk' }), priv = privateKey.export({ format: 'jwk' });
const b64 = b => Buffer.from(b).toString('base64url');
const brute = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);
const VAPID_PUBLIQUE = b64(brute), VAPID_PRIVEE = priv.d;
const CLE_ENVOI = randomBytes(24).toString('base64url');
const HACHE = createHash('sha256').update(CLE_ENVOI).digest('hex');

writeFileSync(FICHIER, `NOTIFICATIONS - Des Lyres en Brie (ne jamais publier ce fichier)

À mettre dans les secrets GitHub du dépôt EziWix/deslyresenbrie-partitions
(Settings > Secrets and variables > Actions > New repository secret) :

  Nom : VAPID_PRIVEE
  Valeur : ${VAPID_PRIVEE}

  Nom : CLE_ENVOI
  Valeur : ${CLE_ENVOI}

Public (déjà dans le site / le script Google) :
  VAPID_PUBLIQUE = ${VAPID_PUBLIQUE}
  SHA-256 de CLE_ENVOI = ${HACHE}
`, 'utf8');
console.log('VAPID_PUBLIQUE', VAPID_PUBLIQUE);
console.log('HACHE', HACHE);

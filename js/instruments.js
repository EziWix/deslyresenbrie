/* =========================================================
   Page Instruments : visionneuse 3D + fiches
   ========================================================= */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { build } from './instruments-models.js';

/* ---------- Modèles 3D (.glb dans models/) ----------
   Un fichier models/<id>.glb remplace le modèle codé de l'instrument.
   view : direction de la caméra au premier affichage
   rot  : rotation [x, y, z] en degrés appliquée au modèle (facultatif) */
const MODELS_VERSION = 12;  // à incrémenter quand on remplace un .glb (et refaire sa vignette dans images/instruments/)
const GLB = {
    'trompette':     { view: [0.3, 0.25, 1] },
    'bugle':         { view: [0.3, 0.25, 1] },
    'trombone':      { view: [0.3, 0.25, 1] },
    'cor':           { view: [0.25, 0.15, 1] },
    'tuba':          { view: [0.6, 0.15, 1] },
    'flute':         { view: [0.25, 0.4, 1] },
    'piccolo':       { view: [0.25, 0.4, 1] },
    'clarinette':    { view: [0.4, 0.2, 1], rot: [0, 0, -40] },
    'hautbois':      { view: [0.4, 0.2, 1], rot: [0, 0, -40] },
    'basson':        { view: [0.35, 0.15, 1], rot: [0, 0, -24] },
    'sax-soprano':   { view: [0.5, 0.15, 1], rot: [0, 0, -40] },
    'saxophone':     { view: [0.5, 0.1, 1] },
    'sax-tenor':     { view: [0.5, 0.1, 1] },
    'sax-baryton':   { view: [0.5, 0.15, 1] },
    'clarinette-basse': { view: [0.8, 0.15, 1], rot: [0, 0, -18] },
    'euphonium':     { view: [0.55, 0.2, 1] },
    'contrebasse':   { view: [0.45, 0.12, 1], rot: [0, 0, -14] },
    'piano':         { view: [0.6, 0.65, 1] },
    'melodica':      { view: [0.25, 0.75, 1] },
    'batterie':      { view: [0.45, 0.45, 1] },
    'timbales':      { view: [0.25, 0.6, 1] },
    'petites-percussions': { view: [0.3, 0.55, 1] },
    'xylophone':     { view: [0.3, 0.75, 1] },
};

/* ---------- Contenu ---------- */
const CATEGORIES = [
    {
        id: 'cuivres', label: 'Cuivres', icon: 'fa-bullhorn',
        intro: "Instruments à vent : le son naît de la vibration des lèvres du musicien dans une embouchure en forme de petite coupe."
    },
    {
        id: 'bois', label: 'Bois', icon: 'fa-feather',
        intro: "Instruments à vent aussi : le son vient d'une anche qui vibre (clarinette, saxophone, hautbois, basson) ou du souffle sur un biseau (flûte). Ce n'est pas la matière qui compte : la flûte et le saxophone sont en métal, mais ce sont bien des bois !"
    },
    {
        id: 'percussions', label: 'Percussions', icon: 'fa-drum',
        intro: "Frappées, secouées ou entrechoquées : elles donnent le rythme et colorent l'orchestre."
    },
    {
        id: 'cordes-claviers', label: 'Cordes & claviers', icon: 'fa-guitar',
        intro: "La contrebasse, dont on frotte ou pince les cordes, le piano, dont les cordes sont frappées par des marteaux, et le mélodica, un petit clavier dans lequel on souffle, complètent l'orchestre."
    },
];

const INSTRUMENTS = [
    { id: 'trompette', cat: 'cuivres', nom: 'Trompette',
      resume: "La plus aiguë des cuivres de l'harmonie. Brillante et puissante, elle porte souvent la mélodie et les sonneries de fanfare.",
      role: "Mélodies, fanfares, solos éclatants.",
      anecdote: "Déplié, son tube mesure près d'un mètre cinquante." },
    { id: 'bugle', cat: 'cuivres', nom: "Bugle",
      resume: "Le cousin tout en rondeur de la trompette. Son tube plus large et plus évasé lui donne un son doux et velouté.",
      role: "Mélodies tendres et solos chantants.",
      anecdote: "Il se joue avec les mêmes doigtés que la trompette : les trompettistes passent souvent de l'un à l'autre dans le même concert." },
    { id: 'trombone', cat: 'cuivres', nom: 'Trombone',
      resume: "Reconnaissable à sa coulisse : on change de note en allongeant ou en raccourcissant le tube.",
      role: "Harmonies chaudes et contre-chants puissants.",
      anecdote: "C'est l'un des rares instruments capables de glisser d'une note à l'autre sans interruption : le glissando." },
    { id: 'cor', cat: 'cuivres', nom: 'Cor',
      resume: "Son tube enroulé sur lui-même lui donne un son rond et doux. Le musicien garde une main dans le pavillon pour ajuster le timbre.",
      role: "Fait le lien entre les cuivres et les bois.",
      anecdote: "Déroulé, son tube dépasse 3,50 mètres." },
    { id: 'euphonium', cat: 'cuivres', nom: "Euphonium",
      resume: "Le ténor des cuivres graves : une sorte de petit tuba au son rond et chantant, souvent chargé des grands solos.",
      role: "Mélodies, contre-chants et solos lyriques.",
      anecdote: "Dans les harmonies, il joue souvent les parties que tient le violoncelle dans un orchestre symphonique." },
    { id: 'tuba', cat: 'cuivres', nom: 'Tuba',
      resume: "Le plus grave et le plus imposant des cuivres. Il pose les fondations sur lesquelles tout l'orchestre s'appuie.",
      role: "Ligne de basse et soutien rythmique.",
      anecdote: "Un tuba en si bémol compte environ 5,50 mètres de tube." },
    { id: 'flute', cat: 'bois', nom: 'Flûte traversière',
      resume: "Pas d'anche ici : le son naît du souffle dirigé contre le bord de l'embouchure, un peu comme quand on souffle sur une bouteille.",
      role: "Mélodies aériennes et traits virtuoses dans l'aigu.",
      anecdote: "Elle est en métal, mais les premières flûtes étaient en bois : c'est pour ça qu'elle reste dans la famille des bois." },
    { id: 'piccolo', cat: 'bois', nom: "Piccolo",
      resume: "La petite sœur de la flûte traversière : deux fois plus courte, elle sonne une octave plus haut.",
      role: "Traits brillants et touches de lumière tout en haut de l'orchestre.",
      anecdote: "C'est l'instrument le plus aigu de l'harmonie : même seul, on l'entend par-dessus tout l'orchestre." },
    { id: 'clarinette', cat: 'bois', nom: 'Clarinette',
      resume: "Une anche simple vibre contre le bec. Son registre très étendu va d'un grave chaleureux à un aigu brillant.",
      role: "Souvent les mélodies principales : c'est un peu le violon de l'harmonie.",
      anecdote: "Dans une harmonie, les clarinettes forment souvent le pupitre le plus nombreux." },
    { id: 'clarinette-basse', cat: 'bois', nom: "Clarinette basse",
      resume: "La grande sœur de la clarinette, une octave plus grave. Son bocal recourbé et son pavillon métallique tourné vers le haut la rendent reconnaissable.",
      role: "Lignes de basse chaleureuses et soutien des bois.",
      anecdote: "Elle est si longue qu'elle repose au sol sur une pique, comme une contrebasse." },
    { id: 'hautbois', cat: 'bois', nom: 'Hautbois',
      resume: "Son anche double, faite de deux fines lamelles de roseau, lui donne un timbre chantant et très expressif.",
      role: "Solos expressifs et couleurs délicates.",
      anecdote: "C'est le hautbois qui donne le « la » pour accorder l'orchestre symphonique." },
    { id: 'basson', cat: 'bois', nom: "Basson",
      resume: "Le grave de la famille du hautbois : on souffle dans une anche double, au bout d'un fin tube de métal recourbé, le bocal.",
      role: "Lignes de basse légères et solos pleins de caractère.",
      anecdote: "Son tube est replié sur lui-même : déplié, il mesurerait environ 2,50 mètres." },
    { id: 'sax-soprano', cat: 'bois', nom: "Saxophone soprano",
      resume: "Le plus aigu des saxophones de l'harmonie. Le plus souvent tout droit, il ressemble à une clarinette dorée.",
      role: "Mélodies aiguës et solos expressifs.",
      anecdote: "Il existe aussi en version recourbée : on dirait alors un saxophone alto en miniature." },
    { id: 'saxophone', cat: 'bois', nom: 'Saxophone alto',
      resume: "Le plus courant des saxophones. Inventé par le Belge Adolphe Sax dans les années 1840, il marie un corps en laiton et l'anche d'une clarinette.",
      role: "Contre-chants, mélodies, et une touche de jazz.",
      anecdote: "Malgré son corps en métal, c'est un bois : son son vient de son anche." },
    { id: 'sax-tenor', cat: 'bois', nom: "Saxophone ténor",
      resume: "Plus grand et plus grave que l'alto, avec un bocal recourbé caractéristique. Son timbre chaud a fait sa réputation dans le jazz.",
      role: "Contre-chants et mélodies dans le médium grave.",
      anecdote: "On le reconnaît à la bosse de son bocal, qui le distingue de l'alto au premier coup d'œil." },
    { id: 'sax-baryton', cat: 'bois', nom: "Saxophone baryton",
      resume: "Le géant de la famille : son tube est si long qu'il fait une boucle au-dessus du corps. Il donne une assise grave et puissante.",
      role: "Ligne de basse des saxophones.",
      anecdote: "Il est si lourd que le musicien le porte avec un harnais ou le pose sur un support." },
    { id: 'batterie', cat: 'percussions', nom: 'Batterie',
      resume: "Plusieurs instruments joués par un seul musicien : grosse caisse au pied, caisse claire, toms, charleston et cymbales.",
      role: "Le moteur rythmique : elle donne le tempo et l'énergie à tout l'orchestre.",
      anecdote: "Le batteur joue avec ses quatre membres à la fois : les deux pieds actionnent la grosse caisse et la charleston." },
    { id: 'timbales', cat: 'percussions', nom: 'Timbales',
      resume: "De grandes bassines en cuivre recouvertes d'une peau. Une pédale change la tension de la peau, et donc la note, pendant qu'on joue.",
      role: "Roulements spectaculaires et notes graves accordées.",
      anecdote: "Contrairement à la plupart des tambours, les timbales jouent de vraies notes : on les accorde avant chaque morceau." },
    { id: 'petites-percussions', cat: 'percussions', nom: 'Petites percussions',
      resume: "Congas, triangle, tambourin, maracas, cloche, wood-block, claves et cymbales : toute une palette de sons pour colorer la musique.",
      role: "Couleurs, effets et ambiances, du tintement du triangle au groove des congas.",
      anecdote: "Un percussionniste peut changer d'instrument plusieurs fois dans un même morceau !" },
    { id: 'xylophone', cat: 'percussions', nom: 'Xylophone',
      resume: "Des lames de bois accordées, frappées avec des maillets. Les tubes placés dessous amplifient le son.",
      role: "Mélodies sautillantes et couleurs brillantes.",
      anecdote: "Plus la lame est courte, plus la note est aiguë." },
    { id: 'contrebasse', cat: 'cordes-claviers', nom: "Contrebasse",
      resume: "La plus grande et la plus grave des cordes frottées. On en joue debout ou assis sur un haut tabouret, à l'archet ou en pinçant les cordes.",
      role: "Assise grave de l'orchestre, souvent aux côtés des tubas.",
      anecdote: "Elle mesure près de 1,80 mètre : plus grande que beaucoup de ses musiciens !" },
    { id: 'piano', cat: 'cordes-claviers', nom: "Piano",
      resume: "Quand on enfonce une touche, un marteau feutré frappe les cordes. Avec ses 88 touches, il couvre presque toute l'étendue de l'orchestre.",
      role: "Harmonies, accompagnement et effets.",
      anecdote: "Un piano à queue contient plus de 200 cordes tendues : leur tension totale atteint une vingtaine de tonnes." },
    { id: 'melodica', cat: 'cordes-claviers', nom: "Mélodica",
      resume: "Un petit clavier dans lequel on souffle : chaque touche ouvre le passage de l'air vers une anche métallique, comme dans un harmonica.",
      role: "Mélodies et accords, facile à emporter en défilé comme en concert.",
      anecdote: "C'est à la fois un instrument à vent et un instrument à clavier : les doigts choisissent les notes, le souffle les fait sonner." },
];

const byId = Object.fromEntries(INSTRUMENTS.map(i => [i.id, i]));
const catOf = id => CATEGORIES.find(c => c.id === id);

/* ---------- 3D : outils communs ---------- */
function makeRenderer(opts = {}) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, ...opts });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    return r;
}

function makeScene(renderer) {
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
    pmrem.dispose();
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(3, 5, 4);
    // lumière de contour, pour détacher les instruments sombres du fond
    const rim = new THREE.DirectionalLight(0xfff1d6, 1.6);
    rim.position.set(-3, 2, -4);
    scene.add(key, rim, new THREE.HemisphereLight(0xfff4dd, 0x1a1a1a, 0.5));
    return scene;
}

// Ombre douce posée sous l'instrument
const shadowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,0.45)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
})();
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

const loader = new GLTFLoader();
const glbCache = new Map();

// Charge models/<id>.glb une seule fois ; null si absent ou illisible
function loadGlb(id) {
    if (!GLB[id]) return Promise.resolve(null);
    if (!glbCache.has(id)) {
        glbCache.set(id, loader.loadAsync(`models/${id}.glb?v=${MODELS_VERSION}`)
            .then(gltf => gltf.scene)
            .catch(err => {
                console.warn(`Modèle ${id}.glb indisponible, modèle codé utilisé`, err);
                return null;
            }));
    }
    return glbCache.get(id);
}

// Le .glb s'il existe, sinon le modèle codé
async function instrumentObject(id) {
    const scene = await loadGlb(id);
    if (!scene) {
        try { return { ...build(id), shared: false }; }
        catch { return { group: new THREE.Group(), view: new THREE.Vector3(0.3, 0.3, 1), shared: false }; }
    }
    const cfg = GLB[id];
    const group = new THREE.Group();
    const model = scene.clone(true);  // les géométries restent partagées avec le cache
    if (cfg.rot) model.rotation.set(...cfg.rot.map(THREE.MathUtils.degToRad));
    group.add(model);
    return { group, view: new THREE.Vector3(...cfg.view), shared: true };
}

// Met l'instrument à une taille commune, centré, avec son ombre
async function prepare(id) {
    const { group, view, shared } = await instrumentObject(id);
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    group.scale.setScalar(3.2 / Math.max(size.x, size.y, size.z));
    box.setFromObject(group);
    group.position.sub(box.getCenter(new THREE.Vector3()));

    const root = new THREE.Group();
    root.add(group);
    box.setFromObject(root);
    const s = box.getSize(new THREE.Vector3());
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(s.x * 1.3 + 0.4, s.z * 1.3 + 0.4, 1);
    shadow.position.y = box.min.y - 0.02;
    root.add(shadow);

    const radius = box.getBoundingSphere(new THREE.Sphere()).radius;
    return { root, view, radius, shared };
}

// Libère les géométries, sauf celles d'un .glb gardé en cache
function dispose(p) {
    if (p.shared) return;
    p.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
}

// Distance de caméra pour que l'instrument tienne dans le cadre
function fitDistance(camera, radius) {
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    return radius / Math.sin(Math.min(vFov, hFov) / 2) * 1.02;
}

/* ---------- Interface ---------- */
const viewerEl = document.getElementById('viewer');
const infoEl = document.getElementById('viewerInfo');
const gridEl = document.getElementById('instruGrid');
const tabsEl = document.getElementById('instruTabs');
let filter = 'all';
let currentId = null;

function renderGrid() {
    gridEl.innerHTML = CATEGORIES.map(c => `
        <div class="instru-cat" data-cat="${c.id}">
            <div class="instru-cat-head">
                <h2><i class="fas ${c.icon}"></i> ${c.label}</h2>
                <p>${c.intro}</p>
            </div>
            <div class="instru-cards">
                ${INSTRUMENTS.filter(i => i.cat === c.id).map(i => `
                    <button class="instru-card" type="button" data-id="${i.id}">
                        <span class="instru-thumb"><img data-thumb="${i.id}" src="images/instruments/${i.id}.webp?v=${MODELS_VERSION}" width="360" height="270" loading="lazy" alt=""></span>
                        <span class="instru-name">${i.nom}</span>
                    </button>`).join('')}
            </div>
        </div>`).join('');

    gridEl.querySelectorAll('.instru-card').forEach(btn => btn.addEventListener('click', () => {
        show(btn.dataset.id);
        remonteAuModele();
    }));
}

// Ramène la page sur le modèle 3D. Le navigateur annule parfois un défilement doux pendant un chargement :
// si la page s'arrête en route on relance, sauf si le visiteur défile lui-même.
let suiviRemontee = 0;
['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(e => window.addEventListener(e, () => clearInterval(suiviRemontee), { passive: true }));
function remonteAuModele() {
    const doux = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    const va = behavior => viewerEl.scrollIntoView({ behavior, block: 'start' });
    const marge = parseFloat(getComputedStyle(viewerEl).scrollMarginTop) || 0;
    let avant = window.scrollY, essais = 0;
    clearInterval(suiviRemontee);
    va(doux);
    suiviRemontee = setInterval(() => {
        if (Math.abs(viewerEl.getBoundingClientRect().top - marge) < 3) return clearInterval(suiviRemontee);
        if (Math.abs(window.scrollY - avant) < 2) {
            if (++essais > 2) { clearInterval(suiviRemontee); return va('instant'); }
            va(doux);
        }
        avant = window.scrollY;
    }, 350);
}

/* ---------- Bouton « Écouter » ----------
   audio/instruments/<id>.mp3 : le même air (l'Hymne à la joie) pour comparer les timbres, un rythme pour les percussions.
   Assemblés à partir de vraies notes libres de droits (VSCO 2 CE et VCSL, CC0) ; voir outils/sons/.
   Ajouter un son : déposer le .mp3 et inscrire l'instrument ici. */
const SONS_VERSION = 1;
const SONS = new Set(['trompette', 'trombone', 'cor', 'tuba', 'flute', 'clarinette', 'hautbois', 'sax-tenor',
    'batterie', 'timbales', 'petites-percussions', 'xylophone', 'contrebasse', 'piano', 'basson', 'piccolo', 'sax-soprano']);
const son = new Audio();
son.preload = 'none';
let sonDe = null;

function etatSon() {
    const b = document.getElementById('btnSon');
    if (!b) return;
    const joue = sonDe === currentId && !son.paused;
    b.classList.toggle('joue', joue);
    b.innerHTML = joue ? '<i class="fas fa-stop"></i> Arrêter' : '<i class="fas fa-volume-high"></i> Écouter';
    b.style.setProperty('--avance', joue && son.duration ? son.currentTime / son.duration : 0);
}
['play', 'pause', 'ended', 'timeupdate'].forEach(e => son.addEventListener(e, etatSon));
son.addEventListener('error', () => {
    const b = document.getElementById('btnSon');
    if (b && sonDe === currentId) b.innerHTML = '<i class="fas fa-triangle-exclamation"></i> Son indisponible';
});

function ecouter() {
    if (sonDe === currentId && !son.paused) { son.pause(); return; }
    sonDe = currentId;
    son.src = `audio/instruments/${currentId}.mp3?v=${SONS_VERSION}`;
    son.play().catch(() => { /* arrêté avant d'avoir démarré, ou fichier absent (géré par « error ») */ });
}

function renderInfo(inst) {
    const c = catOf(inst.cat);
    infoEl.innerHTML = `
        <span class="section-tag"><i class="fas ${c.icon}"></i> ${c.label}</span>
        <h2>${inst.nom}</h2>
        <p class="instru-resume">${inst.resume}</p>
        <dl class="instru-facts">
            <div><dt><i class="fas fa-music"></i> Rôle dans l'orchestre</dt><dd>${inst.role}</dd></div>
            <div><dt><i class="fas fa-lightbulb"></i> Le saviez-vous ?</dt><dd>${inst.anecdote}</dd></div>
        </dl>
        <div class="instru-actions">
            ${SONS.has(inst.id) ? '<button type="button" class="btn btn-primary btn-son" id="btnSon"></button>' : ''}
            <a href="association#rejoindre" class="btn btn-dark">J'ai envie d'en jouer <i class="fas fa-arrow-right"></i></a>
        </div>`;
    document.getElementById('btnSon')?.addEventListener('click', ecouter);
    etatSon();
}

function visibleList() {
    return INSTRUMENTS.filter(i => filter === 'all' || i.cat === filter);
}

function setFilter(cat) {
    filter = cat;
    tabsEl.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.cat === cat));
    gridEl.querySelectorAll('.instru-cat').forEach(el => { el.hidden = cat !== 'all' && el.dataset.cat !== cat; });
    if (cat !== 'all' && byId[currentId]?.cat !== cat) show(visibleList()[0].id);
}

/* ---------- Visionneuse ---------- */
let renderer, scene, camera, controls, current = null, homePos = null;

function setAutoRotate(on) {
    controls.autoRotate = on;
    document.getElementById('btnRotate').classList.toggle('active', on);
}

async function show(id) {
    const inst = byId[id];
    if (!inst) return;
    if (id !== currentId) son.pause();
    currentId = id;
    renderInfo(inst);
    gridEl.querySelectorAll('.instru-card').forEach(b => b.classList.toggle('active', b.dataset.id === id));
    history.replaceState(null, '', '#' + id);
    if (!renderer) return;

    viewerEl.classList.add('loading');
    const next = await prepare(id);
    if (currentId !== id) {  // un autre instrument a été demandé entre-temps
        dispose(next);
        return;
    }
    viewerEl.classList.remove('loading');
    if (current) {
        scene.remove(current.root);
        dispose(current);
    }
    current = next;
    scene.add(current.root);
    homePos = current.view.clone().normalize().multiplyScalar(fitDistance(camera, current.radius));
    camera.position.copy(homePos);
    controls.target.set(0, 0, 0);
    controls.update();
}

function step(delta) {
    const list = visibleList();
    const i = list.findIndex(x => x.id === currentId);
    show(list[(i + delta + list.length) % list.length].id);
}

function initViewer() {
    try {
        renderer = makeRenderer();
    } catch {
        viewerEl.classList.add('no-webgl');
        viewerEl.querySelector('.viewer-loading').innerHTML =
            '<i class="fas fa-triangle-exclamation"></i> La 3D n\'est pas disponible sur cet appareil.';
        return false;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    viewerEl.prepend(renderer.domElement);
    scene = makeScene(renderer);
    camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 1.8;
    controls.maxDistance = 12;
    controls.autoRotateSpeed = 1.4;
    controls.addEventListener('start', () => {
        setAutoRotate(false);
        viewerEl.classList.add('touched');
    });

    const resize = () => {
        const { clientWidth: w, clientHeight: h } = viewerEl;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    };
    new ResizeObserver(resize).observe(viewerEl);
    resize();

    // On ne dessine que quand la visionneuse est à l'écran
    const loop = () => { controls.update(); renderer.render(scene, camera); };
    new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? loop : null))
        .observe(viewerEl);

    document.getElementById('btnRotate').addEventListener('click', () => setAutoRotate(!controls.autoRotate));
    document.getElementById('btnReset').addEventListener('click', () => {
        camera.position.copy(homePos);
        controls.target.set(0, 0, 0);
    });
    document.getElementById('btnPrev').addEventListener('click', () => step(-1));
    document.getElementById('btnNext').addEventListener('click', () => step(1));
    setAutoRotate(true);
    viewerEl.classList.add('ready');
    return true;
}

// Vignettes des cartes : images toutes faites (images/instruments/<id>.webp), pour ne pas charger tous les
// modèles 3D d'un coup. S'il en manque une, elle est dessinée ici à partir du modèle.
const sansVignette = new Set();
let vignettesEnCours = false;
function surveillerVignettes() {
    gridEl.querySelectorAll('[data-thumb]').forEach(img => {
        const absente = () => { sansVignette.add(img.dataset.thumb); if (renderer) makeThumbs(); };
        if (img.complete && !img.naturalWidth && img.currentSrc) absente();
        else img.addEventListener('error', absente, { once: true });
    });
}

async function makeThumbs() {
    if (vignettesEnCours) return;
    vignettesEnCours = true;
    const W = 360, H = 270;
    const tr = makeRenderer({ preserveDrawingBuffer: true });
    tr.setPixelRatio(1);
    tr.setSize(W, H, false);
    const ts = makeScene(tr);
    const cam = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);
    for (const id of sansVignette) {  // un Set accepte les ajouts en cours de route
        await new Promise(r => setTimeout(r, 16));
        const p = await prepare(id);
        ts.add(p.root);
        cam.position.copy(p.view.clone().normalize().multiplyScalar(fitDistance(cam, p.radius) * 0.92));
        cam.lookAt(0, 0, 0);
        tr.render(ts, cam);
        const img = gridEl.querySelector(`[data-thumb="${id}"]`);
        if (img) img.src = tr.domElement.toDataURL('image/png');
        ts.remove(p.root);
        dispose(p);
        sansVignette.delete(id);
    }
    tr.dispose();
    vignettesEnCours = false;
}

/* ---------- Démarrage ---------- */
renderGrid();
tabsEl.querySelectorAll('button').forEach(b => b.addEventListener('click', () => setFilter(b.dataset.cat)));
initViewer();
show(byId[location.hash.slice(1)] ? location.hash.slice(1) : 'trompette');
surveillerVignettes();

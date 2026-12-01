import { geometryStride, startChalet } from './chalet.js';

// L’interface reste inactive jusqu’au premier rendu complet.
function finishChaletLoading() {
  document.querySelector('#chalet-loading').hidden = true;
  const chalet = document.querySelector('main');
  chalet.removeAttribute('inert');
  chalet.removeAttribute('aria-busy');
}
function showRenderError(error) {
  finishChaletLoading();
  const message = document.querySelector('#error');
  message.style.display = 'block';
  message.textContent = 'Impossible d’afficher la vue 3D. ' + error.message;
  console.error(error);
}
function unshuffleGeometry(shuffled, stride) {
  const count = shuffled.length / stride;
  const bytes = new Uint8Array(shuffled.length);
  // Le fichier stocke les écarts entre octets d’une même colonne, modulo 256. On les remet dans l’ordre des sommets ou des indices.
  for (let offset = 0; offset < stride; offset++) {
    let value = 0;
    for (let i = 0; i < count; i++) {
      value = (value + shuffled[offset * count + i]) & 255;
      bytes[i * stride + offset] = value;
    }
  }
  return bytes;
}
async function loadAsset(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Ressource indisponible : ${path} (${response.status})`);
  return response;
}
async function inflateGeometry(path, stride) {
  const response = await loadAsset(path);
  const stream = response.body.pipeThrough(new DecompressionStream('deflate'));
  return unshuffleGeometry(new Uint8Array(await new Response(stream).arrayBuffer()), stride);
}
async function preloadImage(path) {
  const image = new Image();
  image.src = path;
  await image.decode();
}

const televisionClips = {
  // bpwebster, “Tapping on window - 3 types”, CC0. First damped-glass tap.
  glassTapRecording: 'medias/audio/televiseur/impact-vitre.mp3',
  // DiArchangeli, “TV Static.wav”, CC0. Mono excerpt with a crossfaded seam.
  staticRecording: 'medias/audio/televiseur/neige-tv.mp3',
  // Fission9, “CRT TV Switches On”, CC0. Shortened first PAL set take.
  coldStartRecording: 'medias/audio/televiseur/demarrage-tv.mp3',
  // Ronflement en boucle d’après l’enregistrement du téléviseur PAL de Fission9 (CC0).
  tubeHumRecording: 'medias/audio/televiseur/ronflement-tube.mp3',
};
// Pierre SIBANARCO, VHS player #2688 (BigSoundBank, CC0).
const deckClips = {
  // Vrymaa, Furniture - Drawers open & close (Freesound #802695, CC0).
  drawer: 'medias/audio/mecanique/tiroir.mp3',
  // Short contacts from cupido-1’s small spring recording (Freesound #492978, CC0).
  'spring-return': 'medias/audio/mecanique/ressort-retour.mp3',
  'spring-shift-a': 'medias/audio/mecanique/ressort-contact-a.mp3',
  'spring-shift-b': 'medias/audio/mecanique/ressort-contact-b.mp3',
  // Volet : extraits de « Metal Plastic Click Clack » de Geoff Bremner (CC BY-NC 4.0).
  'lid-open': 'medias/audio/mecanique/volet-ouverture.mp3',
  'lid-close': 'medias/audio/mecanique/volet-fermeture.mp3',
  repairChime: 'medias/audio/mecanique/reparation.mp3',
  'wand-fall': 'medias/audio/mecanique/baguette-chute.mp3',
  'wand-lift': 'medias/audio/mecanique/baguette-levee.mp3',
  // Pose sur l’étagère : enregistrement de bwarpus99 (CC0).
  shelf: 'medias/audio/mecanique/pose-etagere.mp3',
  'deck-still': 'medias/audio/mecanique/pause.mp3',
  // redpanda69, Plastic snap (Freesound #686167, CC0).
  latch: 'medias/audio/mecanique/verrou.mp3',
  tapeLimit: 'medias/audio/mecanique/fin-bande.mp3',
  load: 'medias/audio/mecanique/insertion.mp3',
  'load-quick': 'medias/audio/mecanique/insertion-rapide.mp3',
  eject: 'medias/audio/mecanique/ejection.mp3',
  'eject-quick': 'medias/audio/mecanique/ejection-rapide.mp3',
  remove: 'medias/audio/mecanique/retrait.mp3',
  rolling: 'medias/audio/mecanique/lecture.mp3',
  ff: 'medias/audio/mecanique/avance-rapide.mp3',
  rew: 'medias/audio/mecanique/rembobinage.mp3',
  stop: 'medias/audio/mecanique/arret.mp3',
};
const interfaceImages = [
  'medias/curseurs/arrow.png',
  'medias/curseurs/point.png',
  'medias/curseurs/press.png',
  'medias/curseurs/grab.png',
  'medias/curseurs/grabbing.png',
  'medias/curseurs/locked.png',
  'medias/curseurs/moon.png',
  'medias/logos/tf1.svg',
  'medias/logos/france-2.svg',
  'medias/logos/france-3.svg',
  'medias/logos/la-cinquieme.png',
  'medias/logos/m6.svg',
];

async function loadRecordings(clips) {
  const entries = await Promise.all(
    Object.entries(clips).map(async ([name, path]) => [
      name,
      await loadAsset(path).then((response) => response.arrayBuffer()),
    ])
  );
  return Object.fromEntries(entries);
}

async function loadInterface() {
  const sheet = await loadAsset('medias/autocollants/planche.html').then((response) => response.text());
  document.querySelector('#sticker-sheet-content').innerHTML = sheet;
}

async function loadChalet() {
  const [vertices, indices, scene, badgePixels, tv, deck] = await Promise.all([
    inflateGeometry('medias/scene/sommets.deflate', geometryStride),
    inflateGeometry('medias/scene/indices.deflate', Uint16Array.BYTES_PER_ELEMENT),
    loadAsset('medias/scene/chalet.json').then((response) => response.json()),
    loadAsset('medias/scene/ecusson.rgba').then(
      async (response) => new Uint8Array(await response.arrayBuffer())
    ),
    loadRecordings(televisionClips),
    loadRecordings(deckClips),
    loadInterface(),
    document.fonts?.load('600 16px Fraunces').catch(() => undefined),
    ...interfaceImages.map(preloadImage),
  ]);
  startChalet(vertices, indices, scene, badgePixels, { ...tv, deck }, finishChaletLoading);
}

export function bootChalet() {
  // Laisse le navigateur peindre l’écran de chargement avant de décoder les maillages.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      loadChalet().catch(showRenderError);
    })
  );
}

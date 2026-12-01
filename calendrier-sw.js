'use strict';

const cachePrefix = 'chalet-avent-';
const cacheName = cachePrefix + 'v33';
const entryPage = new URL('index.html', self.registration.scope).href;
const legacyPage = new URL('calendrier-avent.html', self.registration.scope).href;
const moonMusic = new URL('medias/audio/boite-a-musique-lune.mp3', self.registration.scope).href;
const listings = new URL('television/', self.registration.scope).href;
const shell = new Set(
  [
    'index.html',
    'calendrier-avent.html',
    'medias/audio/mecanique/arret.mp3',
    'medias/audio/mecanique/avance-rapide.mp3',
    'medias/audio/mecanique/baguette-chute.mp3',
    'medias/audio/mecanique/baguette-levee.mp3',
    'medias/audio/mecanique/ejection-rapide.mp3',
    'medias/audio/mecanique/ejection.mp3',
    'medias/audio/mecanique/fin-bande.mp3',
    'medias/audio/mecanique/insertion-rapide.mp3',
    'medias/audio/mecanique/insertion.mp3',
    'medias/audio/mecanique/lecture.mp3',
    'medias/audio/mecanique/pause.mp3',
    'medias/audio/mecanique/pose-etagere.mp3',
    'medias/audio/mecanique/rembobinage.mp3',
    'medias/audio/mecanique/reparation.mp3',
    'medias/audio/mecanique/ressort-contact-a.mp3',
    'medias/audio/mecanique/ressort-contact-b.mp3',
    'medias/audio/mecanique/ressort-retour.mp3',
    'medias/audio/mecanique/retrait.mp3',
    'medias/audio/mecanique/tiroir.mp3',
    'medias/audio/mecanique/verrou.mp3',
    'medias/audio/mecanique/volet-fermeture.mp3',
    'medias/audio/mecanique/volet-ouverture.mp3',
    'medias/audio/televiseur/demarrage-tv.mp3',
    'medias/audio/televiseur/impact-vitre.mp3',
    'medias/audio/televiseur/neige-tv.mp3',
    'medias/audio/televiseur/ronflement-tube.mp3',
    'medias/autocollants/planche.html',
    'medias/curseurs/arrow.png',
    'medias/curseurs/grab.png',
    'medias/curseurs/grabbing.png',
    'medias/curseurs/locked.png',
    'medias/curseurs/moon.png',
    'medias/curseurs/point.png',
    'medias/curseurs/press.png',
    'medias/logos/france-2.svg',
    'medias/logos/france-3.svg',
    'medias/logos/la-cinquieme.png',
    'medias/logos/m6.svg',
    'medias/logos/signature-credits.svg',
    'medias/logos/signature-neige.svg',
    'medias/logos/tf1.svg',
    'medias/polices/fraunces-600.woff2',
    'medias/polices/fraunces-OFL.txt',
    'medias/scene/chalet.json',
    'medias/scene/ecusson.rgba',
    'medias/scene/indices.deflate',
    'medias/scene/sommets-fixes.deflate',
    'medias/textures/vhs-face.webp',
    'medias/textures/vhs-tranche.webp',
    'scripts/calendrier/autocollants.js',
    'scripts/calendrier/courriers.js',
    'scripts/calendrier/messages.js',
    'scripts/calendrier/pose-autocollants.js',
    'scripts/calendrier/sauvegarde.js',
    'scripts/chalet.js',
    'scripts/demarrage.js',
    'scripts/main.js',
    'scripts/scene/camera.js',
    'scripts/scene/ciel.js',
    'scripts/scene/composition.js',
    'scripts/scene/contexte-webgl.js',
    'scripts/scene/courrier.js',
    'scripts/scene/etoiles.js',
    'scripts/scene/gestes-pointeur.js',
    'scripts/scene/maillages.js',
    'scripts/scene/pointage.js',
    'scripts/scene/rendu-modele.js',
    'scripts/scene/resolution-orbite.js',
    'scripts/scene/ressources-webgl.js',
    'scripts/scene/shaders.js',
    'scripts/scene/vecteurs.js',
    'scripts/television/affichage-crt.js',
    'scripts/television/afficheur-vhs.js',
    'scripts/television/commandes.js',
    'scripts/television/diffusion.js',
    'scripts/television/image-crt.js',
    'scripts/television/lecture-vhs.js',
    'scripts/television/noeuds-audio.js',
    'scripts/television/optique-crt.js',
    'scripts/television/pose-cassette.js',
    'scripts/television/projection.js',
    'scripts/television/recherche-vhs.js',
    'scripts/television/reglages.js',
    'scripts/television/reparation-vhs.js',
    'scripts/television/signal-crt.js',
    'scripts/television/son.js',
    'scripts/television/telecommande.js',
    'television/donnees-grille.js',
    'television/grille.js',
    'television/cadrage-programmes.js',
    'television/reperes-films.js',
    'television/videos-de-secours.js',
    'credits/pages-de-pub.html',
    'credits/programmes.html',
    'calendrier.webmanifest',
    'favicon.ico',
    'medias/icones/favicon.svg',
    'medias/icones/icone-apple-180.png',
    'medias/icones/icone-192.png',
    'medias/icones/icone-512.png',
    'medias/icones/icone-masquable-512.png',
  ].map((path) => new URL(path, self.registration.scope).href)
);
shell.add(moonMusic);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      // Remplir le cache neuf avant de prendre le relais sur les onglets ouverts.
      await cache.addAll([...shell].map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

async function playCachedMusic(cache, request) {
  const cached = await cache.match(moonMusic);
  if (!cached) return fetch(request);
  const range = request.headers.get('Range');
  if (!range) return cached;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (!match || (!match[1] && !match[2])) return fetch(request);

  // Media elements can ask for slices even when the complete file is cached.
  const body = await cached.blob();
  const start = match[1] ? Number(match[1]) : Math.max(0, body.size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), body.size - 1) : body.size - 1;
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${body.size}` } });
  }
  return new Response(body.slice(start, end + 1), {
    status: 206,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${body.size}`,
      'Content-Type': cached.headers.get('Content-Type') || 'audio/mpeg',
    },
  });
}

const listingsWaitMs = 450;

async function liveListing(request, cacheKey, cache, cached, event) {
  const update = fetch(request)
    .then((response) => {
      if (response.ok && response.type === 'basic') {
        event.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
      }
      return response.ok ? response : cached ?? response;
    })
    .catch((error) => {
      if (cached) return cached;
      throw error;
    });
  if (!cached) return update;
  // Une connexion lente ne doit pas bloquer l’ouverture du chalet déjà installé.
  event.waitUntil(update);
  let timer;
  try {
    return await Promise.race([
      update,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(cached), listingsWaitMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Les paramètres de démo et les ancres ne changent pas le fichier à servir.
  url.search = '';
  url.hash = '';
  if (url.href === moonMusic) {
    event.respondWith(caches.open(cacheName).then((cache) => playCachedMusic(cache, request)));
    return;
  }
  const cacheKey = url.href === self.registration.scope ? entryPage : url.href;
  if (!shell.has(cacheKey) || request.headers.has('Range')) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(cacheKey);
      // Le worker installe le chalet par version. Les données de diffusion
      // restent actualisables en ligne, même entre deux versions du chalet.
      if (cached && !cacheKey.startsWith(listings)) return cached;
      if (cacheKey.startsWith(listings)) return liveListing(request, cacheKey, cache, cached, event);
      return fetch(request);
    })()
  );
});

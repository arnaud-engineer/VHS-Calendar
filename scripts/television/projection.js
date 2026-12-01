import { clamp } from '../scene/vecteurs.js';
import { paintSearchField } from './recherche-vhs.js';

// Projection du lecteur sur les quatre coins fixes de la vitre.
export function createBroadcastProjection({
  searchContext,
  stationShowSearch,
  reduced,
  station,
  searchRunout,
  stationState,
  searchLayer,
  broadcastSurface,
  scene,
  project,
  projectScreenOutline,
  syncStation,
  adventEnabled,
  syncLiveTV,
  liveTVActive,
  scrambledBroadcast,
  encryptedCarrierReady,
  livePlayer,
  broadcastInterlude,
  tv,
  adventRecordedSnow,
  vhsPlayback,
  broadcast,
  cassette,
  prepareTubePicture,
  paintScrambledBroadcast,
  stationPictureFilter,
  paintStationGlass,
  syncAudioAfterPicture,
  liveLogos,
  liveProgrammePicture,
  setLiveAudio,
  focusPlaybackScreen,
  syncStationAudio,
  layoutSizedPicture,
  broadcastOverlay,
  broadcastOSD,
  osdLayer,
}) {
  let searchFieldKey = '',
    searchImage;
  let lastStationProjection,
    lastBroadcastOSD,
    broadcastPictureAnchors,
    projectedScreenVisible = false;

  function updateStationSearch(now) {
    if (!searchContext) return;
    if (!stationShowSearch(now)) {
      if (searchLayer.hidden) return;
      searchLayer.hidden = true;
      searchFieldKey = '';
      for (const property of ['--search-x', '--search-y', '--search-color'])
        broadcastSurface.style.removeProperty(property);
      return;
    }
    // Keep the PAL-sized raster stable in reduced-motion mode.
    const still = reduced.matches;
    const field = still ? 5 : Math.max(0, Math.floor((now - station.seekStarted) / 40));
    const fade = station.seekHeld ? 1 : clamp((station.seekPictureUntil - now) / searchRunout, 0, 1);
    const strength = still ? 0.52 : Math.min(1, 0.54 + field * 0.22) * fade;
    const state = station.player?.getPlayerState?.() ?? station.lastState;
    const signalLoss =
      station.seekWasPlaying && (state === stationState.buffering || state === stationState.paused);
    const key = [
      station.seekStarted,
      station.seekDirection,
      field,
      Math.round(strength * 24),
      signalLoss,
    ].join(':');
    if (key === searchFieldKey) return;
    searchFieldKey = key;
    searchLayer.hidden = false;
    const { width, height } = searchLayer;
    searchImage ??= searchContext.createImageData(width, height);
    paintSearchField(searchImage.data, width, height, field, station.seekDirection, strength, signalLoss);
    searchContext.putImageData(searchImage, 0, 0);
    // Time-base error shifts the underlying picture as the head loses lock.
    const direction = station.seekDirection;
    const jolt = still ? 0 : Math.sin(field * 2.39) * strength;
    broadcastSurface.style.setProperty('--search-x', (direction * jolt * 4.6).toFixed(2) + 'px');
    broadcastSurface.style.setProperty(
      '--search-y',
      (jolt * (field % 6 === 0 ? 3.9 : 1.2)).toFixed(2) + 'px'
    );
    broadcastSurface.style.setProperty(
      '--search-color',
      (1 - strength * (0.24 + 0.18 * Math.cos(field * 1.13))).toFixed(2)
    );
  }
  const garlandCutout = document.querySelector('#broadcast-garland-cutout');
  const liveLogo = document.querySelector('#live-tv-logo');
  function maskBroadcastGarland(aperture, sx, sy) {
    if (!garlandCutout) return;
    const [vertices, indices] = scene.garlandMask;
    const left = Math.max(0, Math.min(...aperture.map(([x]) => x)));
    const right = Math.min(2 * sx, Math.max(...aperture.map(([x]) => x)));
    const top = Math.max(0, Math.min(...aperture.map(([, y]) => y)));
    const bottom = Math.min(2 * sy, Math.max(...aperture.map(([, y]) => y)));
    if (left > right || top > bottom) {
      garlandCutout.setAttribute('d', '');
      return;
    }
    const points = vertices.map((point) => {
      const [x, y, depth] = project(point);
      return depth > 0 ? [(x + 1) * sx, (1 - y) * sy] : null;
    });
    const pixels = [];
    const pixel = (index, [x, y]) => (pixels[index] ??= x.toFixed(2) + ',' + y.toFixed(2));
    const path = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = points[indices[i]],
        b = points[indices[i + 1]],
        c = points[indices[i + 2]];
      if (
        !a ||
        !b ||
        !c ||
        Math.max(a[0], b[0], c[0]) < left ||
        Math.min(a[0], b[0], c[0]) > right ||
        Math.max(a[1], b[1], c[1]) < top ||
        Math.min(a[1], b[1], c[1]) > bottom
      )
        continue;
      const clockwise = (b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0]);
      const first = pixel(indices[i], a);
      const next = pixel(indices[i + 1], b);
      const last = pixel(indices[i + 2], c);
      // Keep every triangle's winding consistent, so overlaps form a union.
      path.push(clockwise ? 'M' + first + 'L' + next + ' ' + last + 'Z' : 'M' + first + 'L' + last + ' ' + next + 'Z');
    }
    garlandCutout.setAttribute('d', path.join(''));
  }
  let menuAudioRevision = null;
  function drawStation({ camera, osdKey, advent, width: viewportWidth, height: viewportHeight }) {
    const now = Date.now();
    const tapeVisible = syncStation();
    const liveVisible = adventEnabled && syncLiveTV(now);
    const live = adventEnabled && liveTVActive();
    const scrambled = live && scrambledBroadcast();
    const receivingScramble = scrambled && encryptedCarrierReady(now);
    const interlude = live && livePlayer.programme?.interlude;
    if (broadcastInterlude.hidden === Boolean(interlude)) broadcastInterlude.hidden = !interlude;
    const visible = live ? liveVisible || interlude || receivingScramble : tapeVisible;
    if (adventEnabled) {
      const signal = receivingScramble ? (liveVisible ? 'film' : 'carrier') : '';
      if (broadcast.dataset.crtSignal !== signal) broadcast.dataset.crtSignal = signal;
      const channel = live ? String(tv.liveChannel) : '';
      if (broadcast.dataset.live !== channel) {
        broadcast.dataset.live = channel;
        const logoSource = live ? liveLogos[tv.liveChannel] : null;
        if (logoSource) liveLogo.src = logoSource;
      }
      const logoHidden =
        !liveLogos[tv.liveChannel] ||
        !liveVisible ||
        Boolean(livePlayer.programme?.adPage || liveProgrammePicture()?.sourceLogo);
      if (liveLogo.hidden !== logoHidden) liveLogo.hidden = logoHidden;
      setLiveAudio(liveVisible);
    }
    const menu = Boolean(tv.menu);
    const snowOnTape = adventRecordedSnow(now);
    const stationSearchVisible = !menu && !snowOnTape && stationShowSearch(now);
    vhsPlayback.setPictureVisibility({ snow: snowOnTape, searching: stationSearchVisible });
    updateStationSearch(now);
    const holdingChapter =
      vhsPlayback.nextChapterPlayer?.ending &&
      vhsPlayback.nextChapterPlayer.revision === tv.tuning &&
      station.visible;
    const broadcastHidden = menu || snowOnTape || !(visible || stationSearchVisible || holdingChapter);
    if (broadcast.hidden !== broadcastHidden) broadcast.hidden = broadcastHidden;
    if (!menu && visible && adventEnabled && advent.chapter && cassette.focusOnPlay) {
      cassette.focusOnPlay = false;
      tv.message = '';
      focusPlaybackScreen();
    }
    const picture = visible && !stationSearchVisible && !station.tapeLimit && !station.stillFrame;
    // The tube shader already supplies the blank raster in deck stop mode.
    const blankDeck =
      !live &&
      (snowOnTape || station.tapeLimit === 'ff' || (station.deckStopped && station.tapeLimit !== 'rew'));
    broadcast.classList.toggle('projected', !menu && (live || station.visible) && !blankDeck);
    if (menu) {
      if (vhsPlayback.pictureAudioReady) menuAudioRevision = tv.tuning;
      if (!station.visible || blankDeck) {
        menuAudioRevision = null;
        syncAudioAfterPicture(false);
      } else if (picture && menuAudioRevision === tv.tuning) {
        vhsPlayback.allowPictureAudio();
        syncStationAudio(true);
      } else if (!picture) syncAudioAfterPicture(false);
      return;
    }
    menuAudioRevision = null;
    if ((!live && !station.visible) || blankDeck) {
      syncAudioAfterPicture(false);
      return;
    }
    const [w, h, y, z] = scene.tv.screen;
    const sx = viewportWidth / 2,
      sy = viewportHeight / 2;
    const projection = [
      live,
      sx,
      sy,
      devicePixelRatio,
      ...camera.eye,
      ...camera.right,
      ...camera.up,
      ...camera.mag,
    ].join(',');
    if (projection !== lastStationProjection) {
      lastStationProjection = projection;
      // L’image reste accrochée à quatre points du tube quand la caméra tourne. La vitre bombée en découpe le contour.
      broadcastPictureAnchors ??= [
        [-w / 2, y + h / 2, z - 0.08],
        [w / 2, y + h / 2, z - 0.08],
        [-w / 2, y - h / 2, z - 0.08],
        [w / 2, y - h / 2, z - 0.08],
      ];
      const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = broadcastPictureAnchors.map((point) => {
        const [x, b] = project(point);
        return [(x + 1) * sx, (1 - b) * sy];
      });
      const a = x1 - x3,
        b = x2 - x3,
        c = y1 - y3,
        d = y2 - y3,
        dx = x0 - x1 - x2 + x3,
        dy = y0 - y1 - y2 + y3;
      const det = a * d - b * c;
      const front = camera.eye[2] > z - 0.1 && det < -1e-4;
      broadcast.classList.toggle('off-axis', !front);
      if (!front) {
        projectedScreenVisible = false;
        if (!live) syncAudioAfterPicture(picture, false);
        return;
      }
      const aperture = projectScreenOutline().map(([x, y]) => [(x + 1) * sx, (1 - y) * sy]);
      projectedScreenVisible =
        aperture.some(([x]) => x >= 0) &&
        aperture.some(([x]) => x <= 2 * sx) &&
        aperture.some(([, y]) => y >= 0) &&
        aperture.some(([, y]) => y <= 2 * sy);
      const g = (dx * d - b * dy) / det,
        j = (a * dy - dx * c) / det;
      const ax = x1 - x0 + g * x1,
        bx = x2 - x0 + j * x2;
      const ay = y1 - y0 + g * y1,
        by = y2 - y0 + j * y2;
      const mask = aperture.map((point) => point.map((n) => n.toFixed(3) + 'px').join(' '));
      broadcast.style.clipPath = `polygon(${mask.join(',')})`;
      maskBroadcastGarland(aperture, sx, sy);
      const projectionMatrix = `matrix3d(${ax / 480},${ay / 480},0,${g / 480},${bx / 360},${by / 360},0,${j / 360},0,0,1,0,${x0},${y0},0,1)`;
      // Square-pixel 4:3 raster with 576 active picture lines for live channels.
      // The iframe can request a cleaner source without changing the tube geometry.
      const height = live ? 576 : layoutSizedPicture ? 480 : 360;
      const width = (height * 4) / 3;
      broadcastSurface.style.width = `${width}px`;
      broadcastSurface.style.height = `${height}px`;
      if (layoutSizedPicture) broadcast.setAttribute('data-layout-sized-picture', '');
      if (broadcastOverlay) broadcastOverlay.style.transform = projectionMatrix;
      // La vidéo et le filtre ont des résolutions différentes, mais se projettent sur les mêmes coins.
      broadcastSurface.style.transform =
        width === 480
          ? projectionMatrix
          : `matrix3d(${ax / width},${ay / width},0,${g / width},${bx / height},${by / height},0,${j / height},0,0,1,0,${x0},${y0},0,1)`;
      // Fade out the raster and phosphor mask before their projected spacing aliases.
      const linePitch =
        (Math.min(Math.hypot(x2 - x0, y2 - y0), Math.hypot(x3 - x1, y3 - y1)) * devicePixelRatio) / 288;
      const maskPitch =
        (Math.min(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x3 - x2, y3 - y2)) * devicePixelRatio) / 320;
      const raster = clamp((linePitch - 1.05) / 0.8, 0, 1);
      const phosphor = clamp((maskPitch - 2.1) / 1.7, 0, 1);
      broadcastOverlay?.style.setProperty('--tube-raster', (0.3 * raster).toFixed(3));
      broadcastOverlay?.style.setProperty('--phosphor-mask', (0.042 * phosphor).toFixed(3));
    }
    if (!projectedScreenVisible) {
      if (!live) syncAudioAfterPicture(picture, false);
      return;
    }
    prepareTubePicture();
    if (adventEnabled) paintScrambledBroadcast(now);
    stationPictureFilter(live);
    paintStationGlass(camera);
    if (lastBroadcastOSD !== osdKey) {
      lastBroadcastOSD = osdKey;
      broadcastOSD.clearRect(0, 0, 320, 240);
      broadcastOSD.drawImage(osdLayer.canvas, 0, 0);
    }
    if (!live) syncAudioAfterPicture(picture, projectedScreenVisible);
  }
  return {
    drawStation,
    updateStationSearch,
    get visible() {
      return projectedScreenVisible;
    },
  };
}

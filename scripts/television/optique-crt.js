import { crtFill, crtWindow } from '../scene/shaders.js';
import { clamp, cross, dot, unit } from '../scene/vecteurs.js';

export function createBroadcastOptics({
  tv,
  isScrambled,
  scene,
  livePlayer,
  liveProgrammePicture,
  liveFilmLogoAnchors,
  layoutSizedPicture,
  pictureOverscan,
  broadcast,
  broadcastCrop,
  broadcastCover,
  opticsContext,
  opticsLayer,
}) {
  let lastPictureFilter;
  function placeLiveFilmLogo(anchor, scaleX, scaleY) {
    const logo = document.querySelector('#live-tv-logo');
    logo.toggleAttribute('data-source-centered', Boolean(anchor));
    if (!anchor) return;
    // Match YouTube's centered aspect-ratio fit inside the zoomed player.
    const sourceWidth = Math.min(scaleX, (scaleY * anchor.aspect) / (4 / 3));
    const sourceHeight = Math.min(scaleY, (scaleX * (4 / 3)) / anchor.aspect);
    logo.style.setProperty('--tube-logo-x', `${50 + 100 * (anchor.x - 0.5) * sourceWidth}%`);
    logo.style.setProperty('--tube-logo-y', `${50 + 100 * (anchor.y - 0.5) * sourceHeight}%`);
  }
  function stationPictureFilter(live) {
    const standard = tv.standard || 2;
    const scrambled = isScrambled();
    const chroma = standard === 3 ? 0 : (tv.color / 12) * (scrambled ? 0.38 : standard === 2 ? 0.8 : 0.91);
    // Preserve the detail of soft sources. Limit only the excess bandwidth above SD.
    const excess = live ? clamp(1 - 576 / Math.max(576, livePlayer.sourceLines), 0, 0.85) : 0;
    const blur = live
      ? excess * (0.75 + (24 - tv.detail) / 45)
      : ((24 - tv.detail) / 65 + (standard === 2 ? 0.45 : 0.35)) * (layoutSizedPicture ? 4 / 3 : 1);
    const colorFilter = `brightness(${0.55 + 0.0375 * tv.brightness}) contrast(${0.55 + 0.0375 * tv.contrast}) saturate(${chroma})`;
    const filter = `blur(${blur}px) ${colorFilter}`;
    // The logo joins the signal before the CRT. Match softer sources without
    // applying a second blur to the programme itself.
    const logoBlur = Math.max(blur, 0.65) + Math.max(0, 576 / (livePlayer.sourceLines || 480) - 1) * 1.6;
    const logoFilter = live ? `blur(${logoBlur.toFixed(2)}px) ${colorFilter}` : 'none';
    const programme = livePlayer.programme;
    const liveZoom = programme?.adPage
      ? chaletAdPictureZoom[programme.id]
      : programme?.isFilm
        ? chaletFilmPictureZoom[programme.id]
        : liveProgrammePicture()?.zoom;
    const scaleX = live ? (liveZoom ?? 1.04) : pictureOverscan;
    const scaleY = scaleX * (tv.widescreen ? 0.75 : 1);
    // Size the live player to the CRT so YouTube can fit the source aspect ratio.
    const inset = live || layoutSizedPicture ? `${(1 - scaleY) * 50}% ${(1 - scaleX) * 50}%` : '0';
    const transform = live || layoutSizedPicture ? 'none' : `scale(${scaleX},${scaleY})`;
    const logoAnchor =
      live && programme?.isFilm && !programme.adPage ? liveFilmLogoAnchors.get(programme.id) : undefined;
    const key = [filter, logoFilter, inset, transform, logoAnchor ? programme.id : ''].join(';');
    if (lastPictureFilter === key) return;
    lastPictureFilter = key;
    placeLiveFilmLogo(logoAnchor, scaleX, scaleY);
    broadcast.style.setProperty('--tube-logo-filter', logoFilter);
    broadcastCrop.style.inset = inset;
    broadcastCrop.style.transform = transform;
    if (layoutSizedPicture) broadcast.style.setProperty('--tube-video-filter', filter);
    else broadcastCrop.style.filter = filter;
    broadcastCover.style.transform = `scale(${pictureOverscan},${pictureOverscan})`;
  }
  const reflectionAxes = opticsContext
    ? [crtWindow, crtFill].map((direction, index) => {
        const axis = unit(direction);
        const horizontal = unit(cross([0, 1, 0], axis));
        const vertical = cross(axis, horizontal);
        return {
          axis,
          horizontal,
          vertical,
          width: index === 0 ? 0.158 : 0.11,
          height: index === 0 ? 0.49 : 0.57,
        };
      })
    : [];
  let opticsKey = '',
    opticsPixels,
    glassSurface;
  function sampleGlass(width, height) {
    const [w, h, cy, z] = scene.tv.screen;
    const surface = new Float64Array(width * height * 6);
    let sample = 0;
    for (let y = 0; y < height; y++) {
      const v = (1 - (2 * (y + 0.5)) / height) * pictureOverscan;
      for (let x = 0; x < width; x++) {
        const u = ((2 * (x + 0.5)) / width - 1) * pictureOverscan;
        surface[sample++] = (w * u) / 2;
        surface[sample++] = cy + (h * v) / 2;
        surface[sample++] = z - 0.092 * u * u - 0.073 * v * v;
        for (const component of unit([(0.368 * u) / w, (0.292 * v) / h, 1]))
          surface[sample++] = component;
      }
    }
    return surface;
  }
  function cardReflection(ray, card) {
    const dx = dot(ray, card.horizontal) / card.width;
    const dy = dot(ray, card.vertical) / card.height;
    return Math.max(0, dot(ray, card.axis)) * Math.exp(-1.5 * (dx * dx + dy * dy));
  }
  function paintStationGlass(camera) {
    if (!opticsContext) return;
    const { width, height } = opticsLayer;
    const key = [width, height, ...camera.eye.map((v) => v.toFixed(3))].join(',');
    if (opticsKey === key) return;
    opticsKey = key;
    if (opticsPixels?.width !== width || opticsPixels.height !== height) {
      opticsPixels = opticsContext.createImageData(width, height);
      // La courbure et les normales restent fixes quand la caméra tourne.
      glassSurface = sampleGlass(width, height);
      opticsLayer.style.transform = `scale(${pictureOverscan},${pictureOverscan})`;
    }
    const [windowCard, fillCard] = reflectionAxes;
    const [cx, cy, cz] = camera.eye;
    const ray = [0, 0, 0];
    const pixels = opticsPixels.data;
    for (let sample = 0, offset = 0; sample < glassSurface.length; sample += 6, offset += 4) {
      const ex = cx - glassSurface[sample];
      const ey = cy - glassSurface[sample + 1];
      const ez = cz - glassSurface[sample + 2];
      const inverseLength = 1 / Math.hypot(ex, ey, ez);
      const nx = glassSurface[sample + 3];
      const ny = glassSurface[sample + 4];
      const nz = glassSurface[sample + 5];
      const vx = ex * inverseLength;
      const vy = ey * inverseLength;
      const vz = ez * inverseLength;
      const incidence = clamp(nx * vx + ny * vy + nz * vz, 0, 1);
      const twiceIncidence = 2 * incidence;
      ray[0] = nx * twiceIncidence - vx;
      ray[1] = ny * twiceIncidence - vy;
      ray[2] = nz * twiceIncidence - vz;
      const window = cardReflection(ray, windowCard);
      const fill = cardReflection(ray, fillCard);
      const mullion = 1 - 0.24 * Math.exp(-265 * (dot(ray, windowCard.horizontal) - 0.012) ** 2);
      const gloss = window * mullion * 0.34 + fill * 0.09;
      const room = 0.017 + 0.18 * (1 - incidence) ** 5;
      const warm = gloss / (room + gloss);
      pixels[offset] = Math.round(118 + 127 * warm);
      pixels[offset + 1] = Math.round(145 + 88 * warm);
      pixels[offset + 2] = Math.round(174 + 42 * warm);
      pixels[offset + 3] = Math.round(255 * 0.85 * (room + gloss));
    }
    opticsContext.putImageData(opticsPixels, 0, 0);
  }
  return { stationPictureFilter, paintStationGlass };
}

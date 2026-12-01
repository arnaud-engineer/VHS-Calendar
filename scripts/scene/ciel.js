import { add, dot, mul, unit } from './vecteurs.js';
export function createSky({ scene, initial, stars, project }) {
  // Conservative volumes for the furniture, the sloping roof and the four trees.
  const moonOccluders = [
    [-3.15, 3.15, 0, 7.24, -1.25, 0.54],
    [-2.03, 2.03, 0, 5.79, scene.tv.screen[3] - 4.2, -1.1],
  ];
  const roofOccluders = [];
  for (let y = 6.97; y < 9.45; y += 0.31) {
    const halfWidth = (3.55 * (9.55 - y)) / (9.55 - 6.97);
    roofOccluders.push([-halfWidth, halfWidth, y, Math.min(y + 0.31, 9.45), -1.3, 0.36]);
  }
  moonOccluders.push(...roofOccluders);
  for (const [x, z, height, width] of scene.treeSpots) {
    for (let tier = 0; tier < 4; tier++) {
      const radius = width * (1.18 - 0.25 * tier);
      moonOccluders.push([
        x - radius,
        x + radius,
        (height * tier) / 4,
        (height * (tier + 1)) / 4 + (tier === 3 ? 0.68 : 0),
        z - radius,
        z + radius,
      ]);
    }
  }
  const skyFocalLength = 0.94;
  function starDirection(longitude, latitude) {
    const azimuth = initial.az - longitude;
    const horizontal = Math.cos(latitude);
    return [-Math.sin(azimuth) * horizontal, Math.sin(latitude), -Math.cos(azimuth) * horizontal];
  }
  const skyStars = Array.from(stars.querySelectorAll?.('circle') ?? [], (star) => {
    const longitude = (Number(star.getAttribute('cx')) / 1280 - 0.5) * Math.PI;
    const latitude = (1 - Number(star.getAttribute('cy')) / 650) * Math.PI * 0.49;
    return { star, direction: starDirection(longitude, latitude), position: '' };
  });
  if (document.createElementNS) {
    let seed = 0x534b59;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let band = 0; band < 8; band++) {
      for (let sector = 0; sector < 28; sector++) {
        const longitude = ((sector + random()) / 28 - 0.5) * 2 * Math.PI;
        const latitude = Math.asin((band + random()) / 8);
        const star = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        star.setAttribute('r', (2 + random() * 1.65).toFixed(2));
        star.setAttribute('opacity', (0.43 + random() * 0.33).toFixed(2));
        stars.appendChild(star);
        skyStars.push({ star, direction: starDirection(longitude, latitude), position: '' });
      }
    }
  }
  function skyRay(x, y, width, height, view) {
    const focal = height * skyFocalLength * 0.5;
    return unit(
      add(
        view.forward,
        add(mul(view.right, (x - width * 0.5) / focal), mul(view.up, (height * 0.5 - y) / focal))
      )
    );
  }
  function projectSky(direction, width, height, view) {
    const depth = dot(direction, view.forward);
    if (depth <= 0.035) return null;
    const focal = (height * skyFocalLength * 0.5) / depth;
    return [width * 0.5 + focal * dot(direction, view.right), height * 0.5 - focal * dot(direction, view.up)];
  }
  function moonShadows(width, height, view, occluders = moonOccluders) {
    const shadows = [];
    for (const [left, right, bottom, top, back, front] of occluders) {
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        behind = false;
      for (const x of [left, right])
        for (const y of [bottom, top])
          for (const z of [back, front]) {
            const [u, v, depth] = project([x, y, z], view);
            if (depth <= 0.1) {
              behind = true;
              continue;
            }
            const px = (u + 1) * width * 0.5,
              py = (1 - v) * height * 0.5;
            x0 = Math.min(x0, px);
            x1 = Math.max(x1, px);
            y0 = Math.min(y0, py);
            y1 = Math.max(y1, py);
          }
      if (x0 === Infinity) continue;
      if (behind) return [[0, 0, width, height]];
      shadows.push([x0, y0, x1, y1]);
    }
    return shadows;
  }
  return { moonOccluders, roofOccluders, skyStars, skyRay, projectSky, moonShadows };
}

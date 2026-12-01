import { cross, lerp, sub, unit } from '../scene/vecteurs.js';
export function createRemoteControls({
  smallTouchDisplay,
  remoteKeys,
  command,
  attachStopHold,
  attachSearchHold,
}) {
  // Les rangées servent à la fois au dessin des touches et aux zones de clic.
  const remoteRows = [
    [
      9,
      [
        ['≡', 'Basculer entre AV et télévision', 'av'],
        ['', 'Mode d’affichage à l’écran', 'osd'],
        ['⋈', 'Système couleur', 'standard'],
        ['⏻', 'Veille', 'power', 'STANDBY'],
      ],
    ],
    [
      14.8,
      [
        ['1', 'Chaîne 1', '1'],
        ['2', 'Chaîne 2', '2'],
        ['3', 'Chaîne 3', '3'],
        ['▣', 'Format d’image', 'format'],
      ],
    ],
    [
      20,
      [
        ['4', 'Chaîne 4', '4'],
        ['5', 'Chaîne 5', '5'],
        ['6', 'Chaîne 6', '6'],
        ['?', 'Afficher l’aide', 'help'],
      ],
    ],
    [
      26,
      [
        ['7', 'Chaîne 7', '7'],
        ['8', 'Chaîne 8', '8'],
        ['9', 'Chaîne 9', '9'],
        ['×', 'Couper ou rétablir le son', 'mute', 'MUTE'],
      ],
    ],
    [
      32,
      [
        ['P↔', 'Programme précédent', 'previous'],
        ['0', 'Chaîne 0', '0'],
        ['◷', 'Programmation TIMER', 'timer', 'TIMER'],
        ['●', 'Enregistrer', 'record', 'RECORD'],
      ],
    ],
    [38, [['', 'Menu principal', 'menu', 'MENU'], null, null, ['CL', 'Annuler', 'clear', 'CLEAR']]],
    [
      53,
      [
        ['▸▏', 'Recherche d’index', 'index', 'INDEX'],
        null,
        null,
        ['▸◂', 'Arrêt sur image', 'still', 'STILL'],
      ],
    ],
    [
      59,
      [
        ['◀◀', 'Rebobiner', 'rew'],
        ['■', 'Arrêter', 'stop', 'STOP'],
        ['▶', 'Lire', 'play', 'PLAY'],
        ['▶▶', 'Avance rapide', 'ff'],
      ],
    ],
  ];
  const remoteShell = document.querySelector('#remote-shell');
  const remoteVolume = document.querySelector('#remote-volume');
  const remotePaint = remoteVolume.getContext?.('2d');
  const remoteFacets = [];
  const remoteCorners = [
    [50, 1.72],
    [54, 1.45],
    [60, 0.62],
    [76, 1.5],
    [91, 2.6],
    [96, 4],
    [98, 8],
    [99, 13],
    [97, 21],
    [94, 31],
    [93, 38],
    [95, 54],
    [98, 70],
    [99, 82],
    [98, 90],
    [95, 93],
    [88, 95.7],
    [76, 98],
    [63, 99.4],
    [50, 100],
    [37, 99.4],
    [24, 98],
    [12, 95.7],
    [5, 93],
    [2, 90],
    [1, 82],
    [2, 70],
    [5, 54],
    [7, 38],
    [6, 31],
    [3, 21],
    [1, 13],
    [2, 8],
    [4, 4],
    [9, 2.6],
    [24, 1.5],
    [40, 0.62],
    [46, 1.45],
  ];
  // Round each junction of the traced silhouette while retaining the long sides.
  const remoteOutline = remoteCorners.flatMap((point, i, outline) => {
    const previous = outline[(i + outline.length - 1) % outline.length];
    const next = outline[(i + 1) % outline.length];
    const start = point.map((value, axis) => lerp(value, previous[axis], 0.3));
    const end = point.map((value, axis) => lerp(value, next[axis], 0.3));
    return [0, 1 / 3, 2 / 3, 1].map((t) =>
      point.map((value, axis) => lerp(lerp(start[axis], value, t), lerp(value, end[axis], t), t))
    );
  });
  const remoteShape = `polygon(${remoteOutline.map(([x, y]) => `${x}% ${y}%`).join(',')})`;
  const remoteWidth = 145;
  const remoteHeight = remoteWidth * 3.05;
  const remoteViewport = document.querySelector('#remote-orbit');
  const portraitRemote = matchMedia('(orientation: portrait)');
  // Sections from the back cap to the front cap. The short steps at the
  // midline form the case joint, followed by the bevel around the keypad.
  const remoteSections = [
    [-17, 0.92],
    [-16, 0.943],
    [-14, 0.968],
    [-11, 0.986],
    [-9, 0.994],
    [-3, 1],
    [-2.55, 0.994],
    [-1.6, 0.994],
    [-1.15, 1],
    [6, 1],
    [9, 0.994],
    [11, 0.985],
    [12.7, 0.972],
    [14, 0.955],
  ];
  const remoteRings = remoteSections.map(([z, taper]) =>
    remoteOutline.map(([x, y]) => [
      remoteWidth * (0.5 + (x / 100 - 0.5) * taper),
      remoteHeight * (0.5 + (y / 100 - 0.5) * taper),
      z,
    ])
  );
  function remoteFacet(points, color, key = false) {
    remoteFacets.push({ points, color, key });
  }
  function addRemoteSurface(rings, finish, key = false) {
    for (let ring = 0; ring < rings.length - 1; ring++) {
      const lower = rings[ring];
      const upper = rings[ring + 1];
      for (const [index, origin] of lower.entries()) {
        const next = (index + 1) % lower.length;
        const edge = sub(lower[next], origin);
        const rising = sub(upper[index], origin);
        const normal = unit(cross(edge, rising));
        remoteFacet([origin, lower[next], upper[next], upper[index]], finish(normal, ring), key);
      }
    }
  }
  let remoteFrame = 0,
    remoteUntil = 0,
    remotePaintKey,
    remoteRaster;
  function prepareRemoteRaster() {
    const vertices = [];
    const indices = new Map();
    const faces = remoteFacets.map(({ points, color, key }) => ({
      indices: points.map((point) => {
        if (!indices.has(point)) {
          indices.set(point, vertices.length);
          vertices.push(point);
        }
        return indices.get(point) * 3;
      }),
      color,
      key,
      depth: 0,
      layer: 0,
    }));
    return { vertices, faces, projected: new Float64Array(vertices.length * 3), visible: [] };
  }
  function remoteKeyLayer(matrix, offsetY) {
    // The entire keypad sits on the front plane. Its order relative to the
    // cabinet depends on which side of that plane contains the camera.
    const axisLengthSquared = matrix.m31 ** 2 + matrix.m32 ** 2 + matrix.m33 ** 2;
    return 900 * matrix.m33 - offsetY * matrix.m32 > 14 * axisLengthSquared ? 1 : -1;
  }

  function redrawRemote(time) {
    remoteFrame = 0;
    const width = remoteVolume.clientWidth,
      height = remoteVolume.clientHeight;
    if (!width || !height) return;
    const ratio = smallTouchDisplay.matches
      ? Math.min(1.75, devicePixelRatio)
      : Math.min(3, Math.max(2, devicePixelRatio));
    const pixelsWide = Math.round(width * ratio),
      pixelsHigh = Math.round(height * ratio);
    if (remoteVolume.width !== pixelsWide || remoteVolume.height !== pixelsHigh) {
      remoteVolume.width = pixelsWide;
      remoteVolume.height = pixelsHigh;
    }
    const transform = getComputedStyle(remoteShell).transform;
    const size = remoteShell.offsetWidth / remoteWidth;
    const padding = getComputedStyle(remoteViewport);
    const offsetY = (parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom)) / 2;
    const paintKey = [pixelsWide, pixelsHigh, ratio, transform, size, offsetY].join(':');
    if (remotePaintKey === paintKey) {
      if (time < remoteUntil) remoteFrame = requestAnimationFrame(redrawRemote);
      return;
    }
    remotePaintKey = paintKey;
    const matrix = new DOMMatrixReadOnly(transform);
    const { vertices, faces, projected, visible } = (remoteRaster ??= prepareRemoteRaster());
    for (let index = 0; index < vertices.length; index++) {
      const [px, py, z] = vertices[index];
      const x = (px - remoteWidth / 2) * size,
        y = (py - remoteHeight / 2) * size;
      const depth = matrix.m13 * x + matrix.m23 * y + matrix.m33 * z;
      const perspective = 900 / (900 - depth);
      const offset = index * 3;
      projected[offset] = width / 2 + (matrix.m11 * x + matrix.m21 * y + matrix.m31 * z) * perspective;
      projected[offset + 1] =
        height / 2 + (matrix.m12 * x + matrix.m22 * y + matrix.m32 * z + offsetY) * perspective;
      projected[offset + 2] = depth;
    }
    visible.length = 0;
    const keyLayer = remoteKeyLayer(matrix, offsetY);
    // Clip paths can flatten these layers in WebKit despite backface-visibility.
    const view = keyLayer > 0 ? 'front' : 'back';
    if (remoteShell.dataset.view !== view) remoteShell.dataset.view = view;
    for (const face of faces) {
      let area = 0,
        depth = 0;
      const points = face.indices;
      let previous = points[points.length - 1];
      for (const point of points) {
        area += projected[previous] * projected[point + 1] - projected[previous + 1] * projected[point];
        depth += projected[point + 2];
        previous = point;
      }
      if (area <= 0) continue;
      face.depth = depth / points.length;
      face.layer = face.key ? keyLayer : 0;
      visible.push(face);
    }
    visible.sort((a, b) => a.layer - b.layer || a.depth - b.depth);
    remotePaint.setTransform(ratio, 0, 0, ratio, 0, 0);
    remotePaint.clearRect(0, 0, width, height);
    // One raster surface keeps adjacent facets from competing in the CSS compositor.
    remotePaint.lineWidth = 0.45;
    remotePaint.lineJoin = 'round';
    for (const { indices, color } of visible) {
      remotePaint.beginPath();
      remotePaint.moveTo(projected[indices[0]], projected[indices[0] + 1]);
      for (let i = 1; i < indices.length; i++)
        remotePaint.lineTo(projected[indices[i]], projected[indices[i] + 1]);
      remotePaint.closePath();
      remotePaint.fillStyle = remotePaint.strokeStyle = color;
      remotePaint.fill();
      remotePaint.stroke();
    }
    if (time < remoteUntil) remoteFrame = requestAnimationFrame(redrawRemote);
  }
  function requestRemoteDraw(animate = false) {
    if (!remotePaint) return;
    if (animate) remoteUntil = performance.now() + 460;
    if (!remoteFrame) remoteFrame = requestAnimationFrame(redrawRemote);
  }
  if (remotePaint) new ResizeObserver(() => requestRemoteDraw()).observe(remoteViewport);

  remoteFacet(remoteRings.at(-1), '#303236');
  remoteFacet([...remoteRings[0]].reverse(), '#292b2f');
  function bodyFinish([x, y, z], ring) {
    const light = ring === 6 ? 29 : Math.round(48 + 8 * x - 7 * y + 12 * z);
    return `rgb(${light} ${light + 1} ${light + 3})`;
  }
  // À cette taille, les biseaux fins couvrent moins d’un pixel. Garder la même
  // géométrie pendant le déplacement et à l’arrêt évite un saut de relief.
  const compact = smallTouchDisplay.matches;
  const bodyRings = compact ? [0, 2, 5, 6, 8, 9, 12, -1].map((index) => remoteRings.at(index)) : remoteRings;
  addRemoteSurface(bodyRings, (normal, ring) => bodyFinish(normal, compact && ring === 3 ? 6 : ring));

  // The diode faces along the remote's length. A dark collar sits inside
  // the contour at the head and surrounds the small, smoked epoxy dome.
  const lensProfile = [
    [8.7, 6.8],
    [7.25, 6.7],
    [6.8, 5.8],
    [6.35, 5.25],
    [4.55, 4.8],
    [3.25, 3.7],
    [2.48, 2.15],
    [2.12, 0.035],
  ];
  const lensRings = lensProfile.map(([y, radius]) =>
    Array.from({ length: 32 }, (_, index) => {
      const a = (index * 2 * Math.PI) / 32;
      return [remoteWidth / 2 + radius * Math.cos(a), y, 3 + radius * 0.83 * Math.sin(a)];
    })
  );
  addRemoteSurface(lensRings, ([x, y, z], ring) => {
    if (ring < 3) {
      const light = Math.round(23 + 4 * x + 4 * z);
      return `rgb(${light} ${light} ${light + 2})`;
    }
    const highlight = Math.max(0, -0.34 * x - 0.44 * y + 0.71 * z) ** 7;
    return `rgb(${39 + 31 * highlight} ${25 + 42 * highlight} ${31 + 54 * highlight})`;
  });

  const remoteHoldCancels = new WeakMap();
  function addRemoteKey(x, y, [legend, label, action, caption], direction = false, captionY) {
    const red = action === 'power' || action === 'record';
    const halfWidth = (remoteWidth * (direction ? 0.17 : 0.135)) / 2;
    const halfHeight = (remoteHeight * (direction ? 0.056 : 0.038)) / 2;
    const turn = direction ? Math.SQRT1_2 : 0;
    const exponent = direction ? 0.37 : 1;
    // At phone size the key caps only span a few CSS pixels.
    const segments = compact ? 12 : 24;
    const keyRings = [
      [13.7, 1.07],
      [16, 1.055],
      [18, 1.023],
      [19.2, 0.998],
      [19.65, 0.97],
    ].map(([z, scale]) =>
      Array.from({ length: segments }, (_, index) => {
        const angle = (index * 2 * Math.PI) / segments;
        const c = Math.cos(angle),
          s = Math.sin(angle);
        const dx = halfWidth * Math.sign(c) * Math.abs(c) ** exponent * scale;
        const dy = halfHeight * Math.sign(s) * Math.abs(s) ** exponent * scale;
        return [
          (x * remoteWidth) / 100 + (direction ? (dx - dy) * turn : dx),
          (y * remoteHeight) / 100 + (direction ? (dx + dy) * turn : dy),
          z,
        ];
      })
    );
    remoteFacet(keyRings.at(-1), red ? '#783332' : '#494b4d', true);
    const keyFinish = ([nx, ny, nz]) => {
      const shade = 8 * nx - 9 * ny + 11 * nz;
      const pigment = red ? [108, 46, 45] : [47, 48, 50];
      return `rgb(${pigment.map((value) => Math.round(value + shade)).join(' ')})`;
    };
    addRemoteSurface(compact ? [keyRings[0], keyRings.at(-1)] : keyRings, keyFinish, true);
    const button = document.createElement('button');
    button.type = 'button';
    const captionOffset = caption ? `;--caption-offset:${(captionY - y) / 100}` : '';
    button.setAttribute('style', `--x:${x}%;--y:${y}%${captionOffset}`);
    button.setAttribute('aria-label', label);
    button.setAttribute('data-action', action);
    if (caption) button.setAttribute('data-caption', caption);
    const mark = document.createElement('span');
    mark.className = 'remote-legend';
    mark.textContent = legend;
    button.append(mark);
    if (direction) button.className = 'remote-direction';
    if (red) button.className = 'remote-red';
    button.title = label;
    if (action) button.onclick = () => command(action);
    if (action === 'stop') remoteHoldCancels.set(button, attachStopHold(button));
    if (action === 'rew' || action === 'ff') remoteHoldCancels.set(button, attachSearchHold(button, action));
    remoteKeys.append(button);
  }
  // Center the printing in each row gap. The staggered directional pad
  // and the top edge leave different gaps from the regular rows.
  const remoteCaptionRows = { power: 5.4, index: 49.9, still: 49.9, stop: 55.5, play: 55.5 };
  for (const [row, [y, keys]] of remoteRows.entries()) {
    keys.forEach((key, column) => {
      if (!key) return;
      const captionY = remoteCaptionRows[key[2]] ?? (y + (remoteRows[row - 1]?.[0] ?? y)) / 2;
      addRemoteKey(22 + column * 18.67, y, key, false, captionY);
    });
  }
  addRemoteKey(50, 38.8, ['P+', 'Programme supérieur ou haut', 'progUp'], true);
  addRemoteKey(28, 45.2, ['← −', 'Volume moins ou gauche', 'volDown'], true);
  addRemoteKey(50, 45.2, ['OK', 'Confirmer ou afficher le compteur', 'ok']);
  addRemoteKey(72, 45.2, ['+ →', 'Volume plus ou droite', 'volUp'], true);
  addRemoteKey(50, 51.2, ['P−', 'Programme inférieur ou bas', 'progDown'], true);

  function keepDrawingRemote(until) {
    remoteUntil = Math.max(remoteUntil, until + 60);
  }
  return {
    remoteHeight,
    remoteViewport,
    remoteShell,
    remoteShape,
    requestRemoteDraw,
    remoteHoldCancels,
    portraitRemote,
    keepDrawingRemote,
  };
}

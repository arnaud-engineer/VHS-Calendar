import { cameraDepth } from './shaders.js';
import { add, blendPoint, clamp, cross, dot, lerp, mul, unit } from './vecteurs.js';

// Bounds follow the main cabinet, roof and rear CRT compartment in documentation/fabrication/model.py.
const chaletCameraBounds = [
  [
    [-3.15, 0, -1.3],
    [3.15, 7.24, 0.54],
  ],
  [
    [-3.52, 6.97, -1.29],
    [3.52, 9.45, 0.36],
  ],
  [
    [-2.01, 0, -3.4],
    [2.01, 5.75, -1.1],
  ],
];
export function cameraPose({
  baseView,
  distanceScale,
  requestedZoom,
  initial,
  az,
  el,
  inspecting,
  canvas,
  room: remoteRoom,
  scene,
  chaletMinZoom,
  screenFocusZoom,
  screenCloseup,
  parallax,
  drawerCameraPose,
  chaletMinPitch,
  cassetteDemo,
  tapeHeld,
}) {
  const viewAz = baseView === 'front' ? 0 : baseView ? initial.az : az;
  const viewEl = baseView === 'front' ? 0 : baseView ? initial.el : el;
  const viewZoom = baseView ? initial.zoom : requestedZoom;
  const inspectView = !baseView && inspecting;
  const aspect = Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight);
  const room = baseView ? 0 : remoteRoom;
  const available = 1 - room;
  const chaletCenter = [0, 4.63, -0.55];
  const [screenWidth, screenHeight, screenY, screenZ] = scene.tv.screen;
  const screenFocus = clamp((viewZoom - chaletMinZoom) / (screenFocusZoom - chaletMinZoom), 0, 1);
  let target = inspectView
    ? [0, 3.61, -1.27]
    : add(mul(chaletCenter, 1 - screenFocus), mul([0, screenY, screenZ], screenFocus));
  const fitAspect = inspectView ? 0.94 : lerp(0.92, 0.76, screenFocus);
  // Keep a little snow visible below the chalet for the signature and envelope.
  const snowMargin = inspectView ? 1 : lerp(1.09, 1, screenFocus);
  let distance =
    ((inspectView ? 9.85 : 16.45) * Math.max(snowMargin / available, fitAspect / aspect)) / viewZoom;
  if (!baseView && screenCloseup) {
    const fill = 0.94;
    const closeDistance =
      3.12 * Math.max(screenWidth / aspect / fill, screenHeight / (fill * available)) * 0.54;
    target = blendPoint(target, [0, screenY, screenZ], screenCloseup);
    distance = lerp(distance, closeDistance, screenCloseup);
  }
  const [parallaxYaw, parallaxPitch] = baseView ? [0, 0] : parallax.value;
  let yaw = viewAz + parallaxYaw,
    pitch = viewEl + parallaxPitch;
  const drawerFocus = !baseView && drawerCameraPose(performance.now());
  if (drawerFocus) {
    const { point, focus } = drawerFocus;
    target = blendPoint(target, point, focus);
    distance = lerp(distance, Math.max(3.4 / available, 2.7 / aspect), focus);
    yaw = lerp(viewAz, 0, focus);
    pitch = lerp(viewEl, 0.12, focus);
  }
  if (!baseView && !inspectView) pitch = Math.max(chaletMinPitch, pitch);
  distance *= distanceScale;
  const forward = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const mag = [3.12 / aspect, 3.12];
  const requestedDistance = distance;
  if (!baseView && !drawerFocus && !cassetteDemo && !tapeHeld() && forward[2] < -0.12) {
    const horizontal = 0.96,
      vertical = 0.96 - room;
    // Enclose the curved glass in its full width, height and depth.
    for (const x of [-screenWidth / 2, screenWidth / 2])
      for (const y of [screenY - screenHeight / 2, screenY + screenHeight / 2])
        for (const z of [screenZ - 0.165, screenZ]) {
          const relative = [x - target[0], y - target[1], z - target[2]];
          const depth = dot(relative, forward);
          distance = Math.max(
            distance,
            (Math.abs(dot(relative, right)) * mag[0]) / horizontal - depth,
            Math.abs(dot(relative, up) * mag[1] - room * depth) / vertical - depth
          );
        }
  }
  const retreat = mul(add(forward, mul(up, room / 3.12)), -1);
  if (!baseView && !cassetteDemo) {
    // On recule jusqu’à dégager aussi les coins du plan de coupe, qui peuvent traverser le chalet avant la caméra.
    const clearance = cameraDepth.near * Math.hypot(1, 1 / mag[0], 1 / mag[1]);
    for (const [min, max] of chaletCameraBounds) {
      let entry = -Infinity,
        exit = Infinity;
      for (let axis = 0; axis < 3; axis++) {
        const lo = min[axis] - clearance - target[axis];
        const hi = max[axis] + clearance - target[axis];
        if (Math.abs(retreat[axis]) < 1e-8) {
          if (lo > 0 || hi < 0) {
            exit = -Infinity;
            break;
          }
          continue;
        }
        const a = lo / retreat[axis],
          b = hi / retreat[axis];
        entry = Math.max(entry, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
      }
      if (entry <= distance && distance < exit) distance = exit;
    }
  }
  const eye = add(target, mul(retreat, distance));
  return { eye, forward, right, up, distance, mag, screenLimited: distance > requestedDistance };
}

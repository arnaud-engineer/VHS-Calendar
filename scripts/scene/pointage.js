import { add, mul } from './vecteurs.js';

export function createScenePicking({
  canvas,
  scene,
  drawers,
  tv,
  cassette,
  cassettePose,
  adventEnabled,
  project,
}) {
  function pointerRay(camera, e, rect) {
    const sx = ((2 * (e.clientX - rect.left)) / rect.width - 1) / camera.mag[0];
    const sy = (1 - (2 * (e.clientY - rect.top)) / rect.height) / camera.mag[1];
    return add(add(camera.forward, mul(camera.right, sx)), mul(camera.up, sy));
  }
  function hitBox(ray, min, max, eye) {
    let entry = 0,
      exit = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(ray[i]) < 1e-8) {
        if (eye[i] < min[i] || eye[i] > max[i]) return Infinity;
      } else {
        const a = (min[i] - eye[i]) / ray[i],
          b = (max[i] - eye[i]) / ray[i];
        entry = Math.max(entry, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
      }
    }
    return entry <= exit ? entry : Infinity;
  }
  function pick({ camera, inspecting, reveal, az }, e) {
    if (inspecting || !camera || (!reveal && Math.cos(az) < 0.2)) return 0;
    const ray = pointerRay(camera, e, canvas.getBoundingClientRect());
    let hit = 0,
      near = Infinity;
    for (let n = 1; n <= 24; n++) {
      const [x, y] = scene.drawers[n],
        dz = drawers[n].distance;
      const min = [x - 0.441, y - 0.362, (dz > 0.14 ? 0.21 : -0.08) + Math.min(dz, 0)];
      const max = [x + 0.441, y + 0.362, 0.465 + dz];
      const distance = hitBox(ray, min, max, camera.eye);
      if (distance < near) {
        hit = n;
        near = distance;
      }
    }
    return hit;
  }
  function hitsCRTGlass(camera, ray) {
    if (camera.eye[2] < scene.tv.screen[3] || ray[2] >= -0.01) return false;
    const [w, h, y, z] = scene.tv.screen;
    let t = (z - camera.eye[2]) / ray[2];
    let u = 0,
      v = 0;
    for (let i = 0; i < 4; i++) {
      u = (2 * (camera.eye[0] + ray[0] * t)) / w;
      v = (2 * (camera.eye[1] + ray[1] * t - y)) / h;
      if (Math.abs(u) > 1.25 || Math.abs(v) > 1.25) return false;
      t = (z - 0.092 * u * u - 0.073 * v * v - camera.eye[2]) / ray[2];
    }
    return t > 0 && Math.abs(u) ** 7.4 + Math.abs(v) ** 7.4 <= 1;
  }
  function ejectedTapeHit(camera, ray) {
    if (tv.power === 'off' || cassette.phase !== 'out' || camera.eye[2] <= scene.tv.slot[1] || ray[2] >= 0)
      return false;
    const [y, z] = scene.tv.slot;
    const [w, h, d] = scene.tv.tapeDimensions.map((n) => n / 2);
    const tail = z + cassettePose.z + d;
    return hitBox(ray, [-w, y - h, z], [w, y + h, tail], camera.eye) < Infinity;
  }
  function pickTV(camera, az, e) {
    if (!camera) return '';
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left,
      my = e.clientY - rect.top;
    if (ejectedTapeHit(camera, pointerRay(camera, e, rect))) return adventEnabled ? 'removeTape' : 'tape';
    function projected(point) {
      const [x, y, z] = project(point);
      return [((x + 1) * rect.width) / 2, ((1 - y) * rect.height) / 2, z];
    }
    if (Math.sin(az) < -0.27) {
      const [px, py, depth] = projected(scene.tv.mains);
      if (depth > 0 && Math.hypot(px - mx, py - my) < Math.max(6, rect.height * 0.019)) return 'mains';
    }
    if (tv.power === 'off') return '';
    if (Math.cos(az) > 0.12 && hitsCRTGlass(camera, pointerRay(camera, e, rect))) return 'glass';
    if (Math.cos(az) < 0.58) return '';
    let hit = '',
      distance = Infinity;
    for (const [action, x, y, z] of scene.tv.controls) {
      const [px, py, depth] = projected([x, y, z]);
      const d = Math.hypot(px - mx, py - my);
      if (depth > 0 && d < Math.max(5, rect.height * 0.018) && d < distance) {
        hit = action;
        distance = d;
      }
    }
    if (hit) return hit;
    if (cassette.phase === 'empty' || cassette.phase === 'loaded') {
      const ray = pointerRay(camera, e, rect);
      const [height, face] = scene.tv.flap;
      const top = scene.tv.hinge[0];
      const margin = e.pointerType === 'touch' ? 0.075 : 0.035;
      const half = scene.tv.tapeDimensions[0] * 0.56;
      if (
        ray[2] < 0 &&
        camera.eye[2] > face &&
        hitBox(
          ray,
          [-half, top - height - margin, face - 0.025],
          [half, top + margin, face + 0.02],
          camera.eye
        ) < Infinity
      )
        return 'deckFlap';
    }
    return '';
  }
  return { pointerRay, hitBox, pick, pickTV, ejectedTapeHit };
}

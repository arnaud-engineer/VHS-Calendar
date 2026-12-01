import { cameraDepth } from '../scene/shaders.js';
import {
  add,
  blendPoint,
  clamp,
  dot,
  lerp,
  mul,
  segment,
  sub,
  unit,
  viewingBasis,
} from '../scene/vecteurs.js';

export function createStickerWorkspace({
  scene,
  canvas,
  advent,
  reduced,
  screenWorld,
  viewBasis,
  project,
  orientStickerSeat,
  stickerTapePose,
  requestDraw,
  identityBasis,
  readCamera,
  readTapePose,
}) {
  function stickerWorkspacePose(rect, camera = readCamera()) {
    const depth = 2.8;
    const portrait = rect.width < rect.height * 0.78;
    const stickerWidth = Math.min(rect.width * (portrait ? 0.22 : 0.155), rect.height * 0.174);
    const x = portrait
      ? rect.width * 0.5
      : Math.max(rect.width * 0.112, Math.max(44, stickerWidth + 12) * 0.5 + 38);
    return {
      center: screenWorld(rect.left + x, rect.top + rect.height * (portrait ? 0.81 : 0.48), depth),
      scale: (stickerWidth * 2 * depth) / (rect.height * camera.mag[1] * scene.stickerSize[0]),
    };
  }
  function floatingStickerPose(rect, now, pointer = null, angle = advent.placing?.angle) {
    const camera = readCamera();
    const home = stickerWorkspacePose(rect);
    const phase = reduced.matches ? 0 : now / 580;
    const lean = pointer ? clamp((pointer[0] - rect.left) / rect.width - 0.42, -0.42, 0.58) : -0.16;
    const basis = viewBasis(
      lean * 0.45 + 0.12 * Math.sin(phase * 0.74),
      0.16 + 0.12 * Math.cos(phase * 0.83)
    );
    const [x, y, z] = [basis.slice(0, 3), basis.slice(3, 6), basis.slice(6, 9)];
    const roll = -0.09 + 0.12 * Math.sin(phase * 0.66);
    const tilted = [
      ...add(mul(x, Math.cos(roll)), mul(z, Math.sin(roll))),
      ...y,
      ...add(mul(z, Math.cos(roll)), mul(x, -Math.sin(roll))),
    ];
    const lift = reduced.matches ? 0 : Math.sin(phase) * 0.025;
    return {
      ...home,
      center: add(home.center, mul(camera.up, lift)),
      basis: angle === undefined ? tilted : viewBasis(0, 0, angle),
    };
  }
  function carriedStickerPose(x, y, target = null) {
    const camera = readCamera();
    const tapeProp = readTapePose();
    const home = stickerWorkspacePose(canvas.getBoundingClientRect());
    const basis = viewBasis(0, 0, advent.placing?.angle ?? 0);
    if (target) {
      const aim = orientStickerSeat(target, { center: home.center, basis });
      const contact = stickerTapePose(tapeProp, aim);
      const towardEye = unit(sub(camera.eye, contact.center));
      const normal = contact.basis.slice(3, 6);
      const clearance = 0.065;
      // Follow the pointer ray so the preview stays over its target at oblique angles.
      const lift = Math.min(0.19, clearance / Math.max(0.01, dot(towardEye, normal)));
      return { ...contact, center: add(contact.center, mul(towardEye, lift)), aim };
    }
    const nearestTapeDepth =
      dot(sub(tapeProp.center, camera.eye), camera.forward) -
      scene.tv.tapeDimensions.reduce(
        (extent, size, axis) =>
          extent + size * 0.5 * Math.abs(dot(tapeProp.basis.slice(axis * 3, axis * 3 + 3), camera.forward)),
        0
      );
    // Preserve the on-screen size while bringing the sticker in front of the tape.
    const depth = clamp(nearestTapeDepth - 0.13, cameraDepth.near + 0.08, 2.8);
    return { center: screenWorld(x, y, depth), basis, scale: (home.scale * depth) / 2.8 };
  }
  function blendCarriedSticker(p, x, y, now, preview) {
    const face = preview.aim?.[2] ?? null;
    if (p.previewFace !== face) {
      const from = p.dragPreview ?? carriedStickerPose(x, y);
      p.previewTransition = {
        start: now,
        depth: project(from.center)[2],
        basis: from.basis,
        scale: from.scale,
      };
      p.previewFace = face;
    }
    const transition = p.previewTransition;
    if (!transition) return preview;
    const elapsed = now - transition.start;
    if (reduced.matches || elapsed >= 185) {
      p.previewTransition = null;
      return preview;
    }
    const ratio = segment(elapsed, 0, 185);
    // Tilt on the way in, and lift clear of the shell before straightening.
    const depthRatio = face ? segment(elapsed, 38, 185) : segment(elapsed, 0, 125);
    const basisRatio = face ? segment(elapsed, 0, 155) : segment(elapsed, 30, 185);
    const depth = lerp(transition.depth, project(preview.center)[2], depthRatio);
    requestDraw();
    return {
      ...preview,
      center: screenWorld(x, y, depth),
      basis: viewingBasis(transition.basis, preview.basis, basisRatio),
      scale: lerp(transition.scale, preview.scale, ratio),
    };
  }
  function stickerScreenBounds(sticker) {
    const camera = readCamera();
    const r = canvas.getBoundingClientRect();
    const [x, y] = project(sticker.center);
    const right = camera.right;
    const [edge] = project(add(sticker.center, mul(right, sticker.scale * scene.stickerSize[0] * 0.5)));
    return {
      x: r.width * (1 + x) * 0.5,
      y: r.height * (1 - y) * 0.5,
      width: Math.max(44, Math.abs(edge - x) * r.width + 12),
    };
  }
  const stickerReturnMotion = 610;
  const stickerReturnPause = 85;
  function drawerLipClearance(origin) {
    // Lift clear of the front panel and knob before travelling across the lip.
    return [origin[0], origin[1] + 0.82, origin[2] + 0.79];
  }
  function drawerStickerReturnPose(from, origin, progress) {
    const outside = drawerLipClearance(origin);
    const inside = [origin[0], outside[1], origin[2]];
    const approach = segment(progress, 0, 0.47);
    const across = segment(progress, 0.47, 0.73);
    const lower = segment(progress, 0.73, 1);
    const pass = blendPoint(outside, inside, across);
    const rising = add(blendPoint(from.center, pass, approach), [0, 0.34 * Math.sin(Math.PI * approach), 0]);
    return {
      center: blendPoint(rising, origin, lower),
      basis: viewingBasis(from.basis, identityBasis, segment(progress, 0.34, 0.73)),
      scale: lerp(from.scale, 1.65, segment(progress, 0.34, 1)),
    };
  }
  return {
    stickerWorkspacePose,
    floatingStickerPose,
    carriedStickerPose,
    blendCarriedSticker,
    stickerScreenBounds,
    stickerReturnMotion,
    stickerReturnPause,
    drawerLipClearance,
    drawerStickerReturnPose,
  };
}

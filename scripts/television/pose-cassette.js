import { clamp, lerp, segment } from '../scene/vecteurs.js';

export function createCassetteMotion({
  scene,
  cassette,
  cassettePose,
  adventEnabled,
  tapeOutside,
  tapeEjected,
  tapeInside,
  deckDrop,
  deckFlap,
  deckFlapAngle,
  pushDeckFlap,
  requestDraw,
}) {
  const loadingTime = { load: 2920, eject: 2250, remove: 620 };
  const reinsertOffset = 480;
  const tapeMoving = () => Boolean(loadingTime[cassette.phase]);
  function cassetteElapsed(now) {
    return (
      (cassette.pauseAt ?? now) -
      cassette.start +
      (cassette.phase === 'load' && cassette.fromOut ? reinsertOffset : 0)
    );
  }
  const cassetteLiftTime = () =>
    adventEnabled && !cassette.fromOut && !cassette.heldDay && !cassette.fromGrip ? 720 : 0;
  function updateCassettePose(now) {
    let y = 0,
      z = tapeEjected,
      hatch = 0,
      carriage = 0,
      thread = 0;
    const { phase, fromOut } = cassette;
    const elapsed = Math.max(0, cassetteElapsed(now));
    const lift = cassetteLiftTime();
    const t = phase === 'load' ? Math.max(0, elapsed - lift) : elapsed;
    let x = 0,
      yaw = 0;
    const visible = phase !== 'empty' && phase !== 'loaded';
    const halfDepth = scene.tv.tapeDimensions[2] / 2;
    const halfHeight = scene.tv.tapeDimensions[1] / 2;
    const [flapHeight, flapFace] = scene.tv.flap;
    const pivotDepth = scene.tv.hinge[1] - scene.tv.slot[1];
    const verticalGap = scene.tv.hinge[0] - scene.tv.slot[0] - halfHeight - 0.003;
    const frontOffset = flapFace - scene.tv.hinge[1];
    const resting = Math.acos(clamp((verticalGap - 0.01) / flapHeight, 0, 1));
    const contact = (nose) => {
      const depth = nose - pivotDepth;
      if (depth >= frontOffset) return 0;
      // The cassette's upper leading edge rides along the front of the leaf.
      return Math.min(
        resting,
        Math.atan2(-depth, verticalGap) + Math.asin(clamp(frontOffset / Math.hypot(depth, verticalGap), 0, 1))
      );
    };
    if (phase === 'load') {
      // Hand travel, latch, powered draw-in, descent, then threading.
      const touch = halfDepth + flapFace - scene.tv.slot[1];
      const trigger = tapeEjected - 0.055;
      if (!fromOut && t < 480) z = lerp(tapeOutside, touch, segment(t, 0, 480));
      else z = lerp(fromOut ? tapeEjected : touch, trigger, segment(t, 480, 940));
      z = lerp(z, tapeInside, segment(t, 1050, 1490));
      const clearDepth = pivotDepth - flapHeight * Math.sin(resting) - 0.012;
      const heldByTape =
        contact(z - halfDepth) * segment(z + halfDepth, clearDepth - 0.09, clearDepth + 0.008);
      const returnSpring = resting * segment(t, 1290, 1350);
      hatch = Math.max(heldByTape, returnSpring) * (1 - segment(t, 1480, 1750));
      carriage = segment(t, 960, 1490);
      y = -deckDrop * segment(t, 1540, 1950);
      thread = segment(t, 1980, 2730);
    } else if (phase === 'eject') {
      // Park the tape fully inside the cassette before lifting the carriage.
      thread = 1 - segment(t, 70, 710);
      y = -deckDrop * (1 - segment(t, 730, 1150));
      hatch = resting * segment(t, 1080, 1310);
      z = lerp(tapeInside, tapeEjected + 0.021, segment(t, 1330, 1905));
      z = lerp(z, tapeEjected, segment(t, 1905, 2100));
      carriage = 1 - segment(t, 1320, 1905);
    } else if (phase === 'loaded') {
      y = -deckDrop;
      z = tapeInside;
      carriage = thread = 1;
    } else if (phase === 'out') {
      hatch = resting;
    } else if (phase === 'remove') {
      z = lerp(tapeEjected, tapeOutside + 0.12, segment(t, 0, 560));
      hatch = contact(z - halfDepth);
    }
    if (phase === 'empty' || phase === 'loaded') {
      if (deckFlap.releaseAt && now >= deckFlap.releaseAt) {
        deckFlap.releaseAt = 0;
        pushDeckFlap(0, now);
      }
      hatch = Math.max(hatch, deckFlapAngle(now));
      if (deckFlap.releaseAt || now < deckFlap.start + deckFlap.duration) requestDraw();
    }
    const shelfYaw = scene.shelfYaw;
    const slotZ = scene.tv.slot[1];
    const clearDepth = scene.shelfTape[2] + 2.22 - slotZ;
    if (adventEnabled && phase === 'load' && elapsed < lift) {
      const [sx, sy, sz] = scene.shelfTape;
      const pull = segment(elapsed, 0, 240),
        raise = segment(elapsed, 240, 565),
        align = segment(elapsed, 565, lift);
      x = sx * (1 - raise);
      y = (sy - scene.tv.slot[0]) * (1 - raise);
      z = lerp(lerp(sz - slotZ, clearDepth, pull), tapeOutside, align);
      yaw = shelfYaw * (1 - raise);
    } else if (adventEnabled && phase === 'remove' && t >= 560) {
      const [sx, sy, sz] = scene.shelfTape;
      const pull = segment(t, 560, 690),
        lower = segment(t, 690, 960),
        place = segment(t, 960, 1200);
      x = sx * lower;
      y = (sy - scene.tv.slot[0]) * lower;
      z = lerp(lerp(tapeOutside + 0.12, clearDepth, pull), sz - slotZ, place);
      yaw = shelfYaw * lower;
    }
    const changed =
      yaw !== cassettePose.yaw ||
      x !== cassettePose.x ||
      y !== cassettePose.y ||
      z !== cassettePose.z ||
      hatch !== cassettePose.hatch ||
      visible !== cassettePose.visible;
    Object.assign(cassettePose, { x, y, z, yaw, hatch, visible, carriage, thread });
    return changed;
  }
  return { loadingTime, tapeMoving, cassetteElapsed, cassetteLiftTime, updateCassettePose };
}

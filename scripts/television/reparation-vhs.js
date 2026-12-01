import {
  add,
  blendPoint,
  clamp,
  lerp,
  mul,
  segment,
  sub,
  transform,
  viewingBasis,
} from '../scene/vecteurs.js';

export function createTapeRepair({
  advent,
  tv,
  tapeMoving,
  cassette,
  openTVAudio,
  command,
  tapeHeld,
  inspectTV,
  setCassetteDemo,
  layout,
  requestDraw,
  canvas,
  reduced,
  yawBasis,
  scene,
  screenWorld,
  viewBasis,
  project,
  wandSnowPlacement,
  tapeOrigin,
  cassettePose,
  tapeInspect,
  tapeLid,
  updateTVControls,
  leaveEpisode,
  restoreOriginalTape,
  sayAdvent,
  chaletMessage,
  resetTapeCounter,
  invalidateShadows,
  setTapePose,
}) {
  let tapeRepairMotion = null;
  const performanceWand = document.querySelector('#repair-performance-wand');
  const performanceStar = document.querySelector('#repair-performance-star');
  const replayTapeRepair = document.querySelector('#replay-tape-repair');
  const repairGlintLayer = document.querySelector('#repair-glints');
  const repairGlints = Array.from({ length: 12 }, () => {
    const spark = document.createElement('span');
    spark.className = 'repair-glint';
    spark.hidden = true;
    repairGlintLayer.append(spark);
    return spark;
  });
  const repairHit = 2360,
    repairHome = 3100,
    repairEnd = 4310;
  function magicArc(start, first, second, end, t) {
    const a = blendPoint(start, first, t),
      b = blendPoint(first, second, t),
      c = blendPoint(second, end, t);
    return blendPoint(blendPoint(a, b, t), blendPoint(b, c, t), t);
  }
  function showRepairGlint(spark, x, y, opacity, size) {
    spark.hidden = opacity <= 0;
    if (spark.hidden) return;
    spark.style.opacity = String(opacity);
    spark.style.transform = `translate(${x}px,${y}px) scale(${size})`;
  }
  function beginTapeRepair({ inspecting, cassetteDemo, tapeProp }, preview = false, sound = true) {
    if (
      tapeRepairMotion ||
      (!preview && !advent.snowRanges.length) ||
      (tv.power === 'off' && (tapeMoving() || cassette.phase === 'loaded'))
    )
      return;
    if (sound) openTVAudio();
    if (!preview && cassette.phase === 'loaded') command('forceEject');
    const startingPose = tapeHeld() && tapeProp ? tapeProp : null;
    tapeRepairMotion = { preview, sound, startingPose, start: null, hit: false };
    if (inspecting) inspectTV(false, true);
    if (cassetteDemo) setCassetteDemo(false);
    layout.classList.toggle('repairing-vhs', true);
    replayTapeRepair.disabled = true;
    requestDraw();
  }
  function updateTapeRepair(now, { camera, stageVisible, applianceAudio }) {
    const motion = tapeRepairMotion;
    if (!motion || (tapeMoving() && tv.power === 'off')) return;
    requestDraw();
    if (tapeMoving()) return;
    const rect = canvas.getBoundingClientRect();
    if (motion.start === null) {
      if (cassette.phase === 'loaded') {
        command('forceEject');
        return;
      }
      const shelfBasis = yawBasis(scene.shelfYaw);
      motion.start = now;
      const slot = wandSnowPlacement(rect.width, rect.height, camera);
      motion.wandRestWidth = (slot?.[1] ?? clamp(rect.width * 0.11, 112, 158)) * 0.86;
      motion.wandOrigin = slot
        ? [slot[0] + slot[1] * 0.5, rect.height - slot[2] - 28]
        : [rect.width * 0.87, rect.height * 0.9];
      const [x, y] = motion.wandOrigin;
      const ray = sub(screenWorld(rect.left + x, rect.top + y, 1), camera.eye);
      const groundDepth = -camera.eye[1] / ray[1];
      const shelfDepth = project(scene.shelfTape)[2];
      const groundDistance = groundDepth > 0 && Number.isFinite(groundDepth) ? groundDepth : shelfDepth;
      const focalLength = rect.width * 0.5 * camera.mag[0];
      // Infer the wand's apparent depth from its rest size, bounded by a plausible shaft length.
      const maxWandLength = scene.tv.tapeDimensions[0] * 0.68;
      motion.wandRestDepth = Math.min(groundDistance, (maxWandLength * focalLength) / motion.wandRestWidth);
      motion.from =
        motion.startingPose ??
        (cassette.phase === 'out'
          ? {
              center: add(tapeOrigin, [cassettePose.x || 0, cassettePose.y, cassettePose.z]),
              basis: yawBasis(cassettePose.yaw || 0),
            }
          : { center: scene.shelfTape, basis: shelfBasis });
      cassette.phase = 'empty';
      cassette.focusOnPlay = false;
      tapeInspect.state = 'magic';
      tapeInspect.turn = null;
      advent.placing = null;
      Object.assign(tapeLid, {
        angle: 0,
        target: 0,
        start: null,
        unlocked: false,
        pressStart: null,
        press: 0,
      });
      if (tv.tape) {
        leaveEpisode();
        tv.tape = false;
        tv.transport = 'stop';
        resetTapeCounter();
      }
      updateTVControls();
    }
    const time = reduced.matches ? repairEnd : Math.max(0, now - motion.start);
    const shelfBasis = yawBasis(scene.shelfYaw);
    const pull = add(scene.shelfTape, [0, 0, 2.22]);
    const width = rect.width,
      height = rect.height;
    const depth = Math.max(5.15, 4.1 / (width / Math.max(1, height)));
    const { wandRestWidth, wandRestDepth, wandOrigin: origin, from } = motion;
    const direction = origin[0] >= width * 0.5 ? 1 : -1;

    // Slide clear of the shelf before tilting the cassette into the air.
    const lift = segment(time, 470, 1690);
    const settle = segment(time, repairHome, repairEnd);
    const quiet = 1 - segment(time, 1840, 2190);
    const sway = Math.sin((time - 520) / 145) * quiet * lift;
    const hoverX = width * (0.5 - direction * 0.055);
    const hoverY = height * 0.455;
    const float = screenWorld(
      rect.left + hoverX + sway * width * 0.018,
      rect.top + hoverY + Math.sin((time - 520) / 185) * quiet * height * 0.013,
      depth
    );
    const release = Math.max(0, (time - repairHit) / 1000);
    const recoil = (time < repairHit ? 0 : Math.sin(release * 16) * Math.exp(-release * 7)) * (1 - settle);
    const floated = add(
      float,
      add(mul(camera.right, -direction * recoil * 0.13), mul(camera.up, recoil * 0.14))
    );
    const lifted = viewBasis(
      direction * (-0.17 + 0.13 * sway),
      0.17 + 0.08 * sway,
      -direction * (0.11 + 0.1 * sway + 0.12 * recoil)
    );
    const fromShelf = from.center === scene.shelfTape;
    const exit = fromShelf ? blendPoint(from.center, pull, segment(time, 90, 620)) : from.center;
    const approachShelf = magicArc(
      float,
      add(float, mul(camera.up, 0.2)),
      add(pull, [0, 0.14, 0]),
      pull,
      segment(time, repairHome, 3880)
    );
    const tapeProp = {
      center:
        time < repairHome
          ? blendPoint(exit, floated, lift)
          : time < 3880
            ? approachShelf
            : blendPoint(pull, scene.shelfTape, segment(time, 3880, repairEnd)),
      basis: viewingBasis(
        viewingBasis(from.basis, lifted, lift),
        shelfBasis,
        segment(time, repairHome, 3880)
      ),
    };
    setTapePose(tapeProp);
    if (time >= (motion.nextShadow ?? 0)) {
      invalidateShadows();
      motion.nextShadow = time + 32;
    }

    const [tapeWidth, tapeHeight] = scene.tv.tapeDimensions;
    const touch = add(
      tapeProp.center,
      transform(tapeProp.basis, [direction * tapeWidth * 0.38, tapeHeight * 0.5, 0.15])
    );
    const [u, v, contactDepth] = project(touch);
    const contact = [(u + 1) * width * 0.5, (1 - v) * height * 0.5];
    const idleAngle = (-11 * Math.PI) / 180;
    const restTip = [
      origin[0] + Math.cos(idleAngle) * wandRestWidth * 0.5,
      origin[1] + Math.sin(idleAngle) * wandRestWidth * 0.5,
    ];
    const rise = segment(time, 120, 1430);
    const ready = segment(time, 1510, 2200);
    const swing = clamp((time - 2200) / (repairHit - 2200), 0, 1) ** 2.2;
    const orbitDepth = lerp(wandRestDepth, depth * 0.92, rise);
    const wandDepth = Math.max(0.1, lerp(orbitDepth, contactDepth, swing));
    const wandWidth = (wandRestWidth * wandRestDepth) / wandDepth;
    const room = Math.min(width * 0.18, 100);
    const above = [hoverX + direction * room * 0.69, hoverY - height * 0.16];
    const cocked = [contact[0] + direction * room * 0.31, contact[1] - height * 0.085];
    const ascent = [
      restTip,
      [restTip[0] + direction * room * 0.06, restTip[1] - height * 0.13],
      [above[0] + direction * room * 0.38, above[1] - height * 0.088],
      above,
    ];
    const readyTip = blendPoint(magicArc(...ascent, rise), cocked, ready);
    const tip = magicArc(
      readyTip,
      [cocked[0] + direction * room * 0.09, cocked[1] - height * 0.02],
      [contact[0] + direction * room * 0.18, contact[1] - height * 0.047],
      contact,
      swing
    );
    const restingAngle = idleAngle + 0.19 * Math.sin(Math.PI * segment(time, 0, 250));
    const turn = direction * Math.PI * 2;
    const aim = direction > 0 ? Math.PI - 1.06 : 1.06;
    const theta =
      lerp(lerp(restingAngle, turn + aim, rise), turn + aim - direction * 0.78, ready) +
      direction * 0.93 * swing;
    performanceWand.hidden = time >= repairHit;
    if (!performanceWand.hidden) {
      performanceWand.style.width = wandWidth + 'px';
      performanceWand.style.height = 8 * clamp(wandWidth / wandRestWidth, 0.8, 1.35) + 'px';
      const shaftX = (Math.cos(theta) * wandWidth) / 2;
      const shaftY = (Math.sin(theta) * wandWidth) / 2;
      const halfWidth = Math.abs(shaftX) + 6,
        halfHeight = Math.abs(shaftY) + 6;
      performanceWand.style.left = clamp(tip[0] - shaftX, halfWidth, width - halfWidth) + 'px';
      performanceWand.style.top = clamp(tip[1] - shaftY, halfHeight, height - halfHeight) + 'px';
      performanceWand.style.transform = `translate(-50%,-50%) rotate(${theta}rad)`;
      performanceWand.style.setProperty('--wand-charge', String(0.56 * ready + 0.37 * swing));
    }
    if (time >= repairHit && !motion.hit) {
      motion.hit = true;
      motion.contact = contact;
      if (motion.sound && !reduced.matches && tv.effects !== false) applianceAudio?.repairChime?.();
      if (!motion.preview) restoreOriginalTape(false);
    }
    const flare = clamp((time - repairHit) / 530, 0, 1);
    performanceStar.hidden = !motion.hit || flare >= 1;
    if (!performanceStar.hidden) {
      performanceStar.style.left = motion.contact[0] + 'px';
      performanceStar.style.top = motion.contact[1] + 'px';
      performanceStar.style.opacity = String((1 - flare) ** 1.4);
      performanceStar.style.transform = `translate(-50%,-50%) rotate(${flare * 38}deg) scale(${0.55 + 1.25 * segment(flare, 0, 0.27)})`;
    }
    for (const [index, spark] of repairGlints.entries()) {
      if (motion.hit) {
        const age = clamp((time - repairHit - index * 17) / 720, 0, 1);
        const angle = index * 2.399;
        const distance = (16 + (index % 4) * 10) * Math.sqrt(age);
        showRepairGlint(
          spark,
          motion.contact[0] + distance * Math.cos(angle),
          motion.contact[1] + distance * Math.sin(angle) + 32 * age * age,
          age > 0 ? (1 - age) ** 1.7 : 0,
          0.95 - age * 0.45
        );
      } else {
        const laggedRise = segment(time - index * 41, 120, 1430);
        const trailing = magicArc(...ascent, laggedRise);
        const glow = laggedRise > 0 && laggedRise < 1 ? (1 - index / repairGlints.length) * 0.63 : 0;
        showRepairGlint(spark, trailing[0], trailing[1] + index * 0.71, glow, 1 - index * 0.045);
      }
    }
    if (time >= repairEnd) {
      if (!motion.preview) sayAdvent(chaletMessage('repair-complete'));
      if (motion.sound && tv.effects !== false && stageVisible && !document.hidden)
        applianceAudio?.shelfContact(true);
      invalidateShadows();
      tapeInspect.state = 'stored';
      setTapePose(null);
      tapeRepairMotion = null;
      layout.classList.toggle('repairing-vhs', false);
      replayTapeRepair.disabled = false;
    }
  }
  return {
    beginTapeRepair,
    updateTapeRepair,
    replayTapeRepair,
    get motion() {
      return tapeRepairMotion;
    },
  };
}

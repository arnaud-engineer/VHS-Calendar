import { bindScenePointer } from './scene/gestes-pointeur.js?v=26';
import { bindContextRecovery } from './scene/contexte-webgl.js';
import { createOrbitResolution } from './scene/resolution-orbite.js?v=26';
import { createStickerWorkspace } from './calendrier/pose-autocollants.js';
import { createTVCommands } from './television/commandes.js?v=35';
import { createTVSettings, tvSettingsStorageKey, twoDigits } from './television/reglages.js';
import { createCassetteMotion } from './television/pose-cassette.js';
import { createTapeRepair } from './television/reparation-vhs.js';
import { createCrtImage } from './television/image-crt.js?v=35';
import { createCalendarNotices } from './calendrier/courriers.js';
import { createHangingStars } from './scene/etoiles.js';
import { createScenePicking } from './scene/pointage.js';
import { createModelRenderer } from './scene/rendu-modele.js?v=26';
import { createBroadcastProjection } from './television/projection.js?v=26';
import { createStickerGeometry } from './calendrier/autocollants.js';
import { chaletMessage } from './calendrier/messages.js';
import { adventStorageKey, createCalendarSave } from './calendrier/sauvegarde.js';
import { cameraPose } from './scene/camera.js';
import { createSky } from './scene/ciel.js?v=26';
import { createComposition } from './scene/composition.js';
import { createCreditSheet } from './scene/courrier.js';
import { createWebGLResources } from './scene/ressources-webgl.js';
import { cameraDepth, createScenePrograms } from './scene/shaders.js';
import {
  add,
  sub,
  mul,
  dot,
  cross,
  unit,
  clamp,
  smooth,
  segment,
  lerp,
  transform,
  inverseTransform,
  blendPoint,
  viewingBasis,
} from './scene/vecteurs.js';
import { createCrtDisplay } from './television/affichage-crt.js';
import { createDeckDisplay } from './television/afficheur-vhs.js';
import { createLiveBroadcast } from './television/diffusion.js?v=35';
import { createVhsPlayback } from './television/lecture-vhs.js';
import { createBroadcastOptics } from './television/optique-crt.js?v=26';
import { paintSearchField } from './television/recherche-vhs.js';
import { createTubeSignal } from './television/signal-crt.js';
import { createTVAudio } from './television/son.js';
import { createRemoteControls } from './television/telecommande.js?v=32';

// Les sommets contiennent trois flottants de position et quatre octets de normales et d’alignement.
export const geometryStride = 16;

export function startChalet(raw, rawIndices, scene, badgePixels, recordings, onReady, displayInterval) {
  const canvas = document.querySelector('#view');
  const skyMoon = document.querySelector('.sky-moon');
  const skyMoonStyle = document.querySelector('.scene-viewport').style;
  const skyMoonAction = document.querySelector('.sky-moon-action');
  const moonMusic = document.querySelector('#moon-music');
  skyMoonAction.addEventListener('click', () => {
    if (!moonMusic.paused) return;
    moonMusic.currentTime = 0;
    moonMusic.play().catch(() => {});
  });
  const stars = document.querySelector('#star-field');
  document.querySelector('#open-sound-editor').onclick = () =>
    window.open('../documentation/ateliers/atelier-chalet.html#sons', '_blank', 'noopener');
  document.querySelector('#open-message-editor').onclick = () =>
    window.open('../documentation/ateliers/atelier-chalet.html#messages', '_blank', 'noopener');
  const tapeInsertHint = document.querySelector('#tape-insert-hint');
  const remoteGrip = document.querySelector('#remote-grip');
  remoteGrip.onclick = () => tuckRemote(!remoteTucked);
  document.querySelector('#remote-store').onclick = returnRemote;
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, stencil: true });
  if (!gl) throw Error('WebGL est indisponible dans ce navigateur.');

  const { model, depthProgram, blurProgram, groundProgram, finishProgram } = createScenePrograms(gl, scene);
  const geometry = gl.createBuffer();
  const geometryIndices = gl.createBuffer();

  gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
  gl.bufferData(gl.ARRAY_BUFFER, raw, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geometryIndices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rawIndices, gl.STATIC_DRAW);
  const webgl = createWebGLResources(
    gl,
    { model, depthProgram, blurProgram, finishProgram, groundProgram },
    scene,
    badgePixels,
    requestDraw
  );
  const {
    smallTouchDisplay,
    texture,
    depthPos,
    pos,
    normal,
    groundReady,
    lightBasis,
    depthMap,
    blurXY,
    blurU,
    groundTextures,
    u,
    badgeMap,
    fullGeometry,
    finishXY,
    finishU,
    optical,
    maxTargetSize,
    shadowReady,
    resizePost,
  } = webgl;
  let signatureLoading = false;

  const shadowAxis = unit([0.46, -0.83, -0.67]);
  const shadowRight = unit(cross([0, 1, 0], shadowAxis));
  const basis = { shadowAxis, shadowRight, shadowUp: cross(shadowAxis, shadowRight) };
  const chaletMinZoom = 1,
    screenFocusZoom = 2.75,
    chaletMaxZoom = 4.25;
  const tvInspectMinZoom = 0.62,
    tvInspectMaxZoom = 2.75;
  const chaletMinPitch = 0;
  const initial = { az: -Math.PI / 180, el: 0.055, zoom: chaletMinZoom };
  let { az, el, zoom } = initial;
  let inspecting = false,
    savedCamera = null;
  let screenCloseup = 0,
    screenApproach = null;
  const studioLevel = 0.63;
  let shadowDirty = true;
  let lastShadowDraw = -Infinity,
    shadowDrawTimer = null;
  let camera,
    frame = 0,
    previous = 0,
    pictureFrame = 0,
    rendererPaused = false,
    stageTickTimer = null,
    stageTickDue = 0;
  let snowSeed = [17, 39],
    previousSnowSeed = [71, 3];
  let snowClock = 0,
    lastSnowAt = null,
    nextRoll = Infinity,
    syncEvent = null;
  let syncRoll = [-1, 0, 1];
  let stageVisible = true,
    lastChannelLight = false,
    lastClockMinute = -1;
  let nextPictureDraw = 0,
    nextIdlePictureDraw = 0;
  let garlandPhase = -1;
  const garlandMaterials = ['garland_amber', 'garland_red', 'garland_green', 'garland_blue'];
  let garlandStrength = [1, 0.8, 0.9, 0.88];
  function tickGarland(now) {
    if (inspecting || cassetteDemo || !stageVisible || document.hidden || reduced.matches) return;
    const phase = Math.floor(now / 250);
    if (phase === garlandPhase) return;
    garlandPhase = phase;
    const next = garlandMaterials.map((_, index) =>
      Math.sin(phase * 0.44 + index * 1.9) > 0.33 ? 0.16 : 1
    );
    if (next.every((strength, index) => strength === garlandStrength[index])) return;
    garlandStrength = next;
    requestDraw();
  }
  function updateSnow(now, active, animated = active) {
    if (animated) {
      previousSnowSeed = snowSeed;
      snowSeed = [Math.floor(Math.random() * 97), Math.floor(Math.random() * 89)];
    }
    if (!active) {
      lastSnowAt = null;
      syncRoll[1] = 0;
      return;
    }
    if (lastSnowAt === null && syncEvent) {
      // Signal changes and hidden views never resume halfway through a glitch.
      syncEvent = null;
      nextRoll = snowClock + 12000 + Math.random() * 27000;
    }
    snowClock += lastSnowAt === null ? 0 : clamp(now - lastSnowAt, 0, 96);
    lastSnowAt = now;
    if (!Number.isFinite(nextRoll)) nextRoll = snowClock + 12000 + Math.random() * 27000;
    if (!syncEvent && snowClock >= nextRoll) {
      syncEvent = {
        at: snowClock,
        duration: 230 + 390 * Math.random(),
        direction: Math.random() < 0.48 ? -1 : 1,
        strength: 0.42 + 0.5 * Math.random(),
        curve: 0.7 + 0.72 * Math.random(),
      };
    }
    if (!syncEvent) return;
    const { at, duration, direction, strength, curve } = syncEvent;
    const phase = (snowClock - at) / duration;
    if (phase >= 1) {
      syncEvent = null;
      syncRoll[1] = 0;
      nextRoll = snowClock + 12000 + Math.random() * 27000;
      return;
    }
    const travel = -0.16 + 1.32 * Math.pow(phase, curve);
    const envelope = Math.min(1, phase * 9, (1 - phase) * 7);
    syncRoll = [direction > 0 ? travel : 1 - travel, strength * envelope, direction];
  }
  function crtFieldGain(videoSource, channelPicture) {
    if (reduced.matches || tv.power !== 'on' || tv.menu || tv.blue || channelPicture) return 1;
    if (videoSource === 1) return 1;
    if (videoSource > 1) return 0.985 + 0.015 * Math.sin(tv.position * Math.PI * 2 * 1.2);
    const field = (snowSeed[0] + previousSnowSeed[0]) / 96 - 1;
    const drift = 0.022 * Math.sin(snowClock * 0.0035) + 0.014 * Math.sin(snowClock * 0.0081 + 0.6);
    const unstableField = 0.052 * field + drift;
    return clamp(1 + unstableField - 0.037 * syncRoll[1], 0.91, 1.07);
  }
  function tickStage(now) {
    const changing = tickTV(now);
    const crtAnimating = crtTransition && (tv.power !== 'on' || now >= crtTransition.riseAt);
    const ledAnimating =
      !reduced.matches &&
      standbyFade.from !== standbyFade.to &&
      now < standbyFade.start + standbyFade.duration + 40;
    if (crtTransition && now >= (crtTransition.ready ?? crtTransition.start + crtReleaseTime)) {
      crtTransition = null;
      requestDraw();
    }
    syncTVAudio(now);
    if (cassetteDemo || !stageVisible || document.hidden) return;
    updateStationSearch(now);
    updateTubeReception(now);
    tickGarland(now);
    const visible = Math.cos(az) > 0.1;
    const tvVisible = visible && tv.power === 'on';
    const tapePicture = tv.tape && (['play', 'still', 'pause'].includes(tv.transport) || tv.searchPicture);
    const stationPicture = stationPictureSelected();
    const recordedSnow = adventRecordedSnow(now);
    const showingSnow =
      tvVisible &&
      (!crtTransition?.riseAt || now >= crtTransition.riseAt) &&
      !reduced.matches &&
      !tv.menu &&
      (recordedSnow ||
        (tapeStartup
          ? !tapeSwitchBlack()
          : (!tv.blue || untunedLiveTV() || adventTapeSnow()) &&
            (tv.channel !== 0 || untunedLiveTV()) &&
            !stationPicture &&
            !tapePicture));
    const transportMoving = tv.tape && tv.power === 'on' && Boolean(transportSpeed[tv.transport]);
    // The iframe presents video independently. In steady chapter playback the
    // deck counter only needs a seconds tick. Keep fast updates for transitions.
    const steadyChapter =
      adventEnabled &&
      advent.chapter &&
      tv.transport === 'play' &&
      stationPicture &&
      station.playing &&
      vhsPlayback.pictureAudioReady &&
      !broadcast.hidden &&
      !tapeStartup &&
      !vhsPlayback.nextChapterPlayer?.ending &&
      !adventIndexSearch &&
      now >= station.seekPictureUntil;
    if (ledAnimating) requestDraw();
    const frameDue =
      (showingSnow || (transportMoving && !steadyChapter) || crtAnimating) && now >= nextPictureDraw;
    if (frameDue) nextPictureDraw = now + (inspecting && showingSnow ? 19 : 39);
    updateSnow(now, showingSnow, frameDue && showingSnow);
    if (tv.power === 'standby' && tv.standbyClock && Math.floor(now / 60000) !== lastClockMinute) {
      lastClockMinute = Math.floor(now / 60000);
      requestDraw();
    }
    if (tvVisible && now >= nextIdlePictureDraw) {
      nextIdlePictureDraw = now + 1000;
      if (
        steadyChapter ||
        tv.menu === 'HORLOGE' ||
        tv.menu === 'RÉGLAGES' ||
        (stationPicture && (tv.osdMode === 3 || (tv.tape && tv.transportOSDUntil > now - 1000)))
      )
        requestDraw();
    }
    const floating =
      (advent.placing?.placed === undefined && !!advent.placing) ||
      (advent.reveal && !advent.reveal.retract && advent.reveal.returning === undefined);
    if (floating && !reduced.matches && now >= nextStickerFloat) {
      nextStickerFloat = now + 32;
      requestDraw();
    }
    if (frameDue) {
      pictureFrame = (pictureFrame + 1) % 251;
      requestDraw();
    } else if (
      (changing && !transportMoving && tapeMoving()) ||
      stationNeedsDraw() ||
      (adventEnabled && liveTVNeedsDraw(now)) ||
      !broadcast.hidden !== lastChannelLight ||
      (tvVisible &&
        [tv.expires, tv.transportOSDUntil, tv.syncUntil].some(
          (time) => time > 0 && now >= time && now - time < 60
        ))
    ) {
      requestDraw();
    }
  }
  function stageTickDelay(now) {
    const active =
      tv.transport === 'record' ||
      tapeMoving() ||
      crtTransition ||
      tv.digits ||
      advent.reveal ||
      advent.placing ||
      (!reduced.matches && now < standbyFade.start + standbyFade.duration + 40);
    if (active) return 20;
    const garlandDelay = 250 - (now % 250);
    const timerDelay = tv.timer ? Math.max(20, tv.timer - now) : 250;
    if (tv.power === 'on') {
      // Un film déjà lancé est affiché par le lecteur. Garder les transitions
      // et le retour à l’image en cadence normale.
      const steadyLivePicture =
        liveTVActive() &&
        !scrambledBroadcast() &&
        livePlayer.playing &&
        !livePlayer.failed &&
        livePlayer.programme &&
        !livePlayer.retryAt &&
        !broadcast.hidden &&
        !tv.menu &&
        tv.expires <= now &&
        tv.transportOSDUntil <= now &&
        tv.syncUntil <= now;
      if (!steadyLivePicture) return 20;
      const sleepDelay = tv.sleepUntil ? tv.sleepUntil - now : Infinity;
      return Math.max(
        20,
        Math.min(
          125,
          garlandDelay,
          timerDelay,
          sleepDelay,
          livePlayer.programme.endsAt - now,
          livePlayer.checkAt - now
        )
      );
    }
    // Au repos, une seule horloge suffit pour les guirlandes et les minuteries.
    return Math.max(20, Math.min(garlandDelay, timerDelay));
  }
  function scheduleStageTick(delay) {
    const due = performance.now() + delay;
    if (stageTickTimer !== null && due >= stageTickDue) return;
    clearTimeout(stageTickTimer);
    stageTickDue = due;
    stageTickTimer = setTimeout(() => {
      stageTickTimer = null;
      const now = Date.now();
      tickStage(now);
      scheduleStageTick(Math.max(0, stageTickDelay(now) - (Date.now() - now)));
    }, delay);
  }
  let nextStickerFloat = 0;
  const drawers = Array.from({ length: 25 }, () => ({
    open: false,
    distance: 0,
    openDistance: 0.84,
    ajar: 0,
    pullAxis: null,
  }));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mouseParallax = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const touchParallax = matchMedia('(any-pointer: coarse)');
  const parallax = {
    pointer: [0, 0],
    tilt: [0, 0],
    value: [0, 0],
    origin: null,
    angle: null,
    lastFrame: null,
  };
  function resetParallax() {
    parallax.pointer = [0, 0];
    parallax.tilt = [0, 0];
    parallax.origin = null;
    requestDraw();
  }
  function parallaxVisible() {
    return (
      !reduced.matches &&
      stageVisible &&
      !document.hidden &&
      !inspecting &&
      !cassetteDemo &&
      !tapeHeld() &&
      !advent.reveal &&
      !drawerCameraTransfer &&
      !screenCloseup &&
      !screenApproach &&
      zoom <= initial.zoom
    );
  }
  function updateParallax(now) {
    // Keep the viewpoint steady under a captured finger or mouse during a drag.
    const target = parallaxVisible()
      ? drag
        ? parallax.value
        : parallax.origin
          ? parallax.tilt
          : parallax.pointer
      : [0, 0];
    const elapsed = parallax.lastFrame === null ? 16 : clamp(now - parallax.lastFrame, 0, 40);
    const ease = reduced.matches ? 1 : 1 - Math.exp(-elapsed / 115);
    const pixelThreshold = parallax.origin ? 0.00035 : 0.00008;
    const next = parallax.value.map((value, index) => {
      const delta = target[index] - value;
      return Math.abs(delta) < pixelThreshold ? target[index] : value + delta * ease;
    });
    parallax.value = next;
    if (next.some((value, index) => value !== target[index])) {
      parallax.lastFrame = now;
      requestDraw();
    } else parallax.lastFrame = null;
  }
  function movePointerParallax(event) {
    if (
      reduced.matches ||
      !mouseParallax.matches ||
      parallax.origin ||
      event.pointerType !== 'mouse' ||
      event.buttons
    )
      return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (2 * (event.clientX - rect.left)) / rect.width - 1;
    const y = (2 * (event.clientY - rect.top)) / rect.height - 1;
    parallax.pointer = [clamp(x, -1, 1) * 0.026, -clamp(y, -1, 1) * 0.018];
    requestDraw();
  }
  function setTiltParallax(beta, gamma, angle) {
    if (reduced.matches || document.hidden || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
    if (!parallax.origin || angle !== parallax.angle) {
      parallax.origin = [beta, gamma];
      parallax.angle = angle;
      parallax.tilt = [0, 0];
    } else {
      const [baseBeta, baseGamma] = parallax.origin;
      const pitch = wrapTapeAngle(((beta - baseBeta) * Math.PI) / 180);
      const roll = ((gamma - baseGamma) * Math.PI) / 180;
      const rotation = (-angle * Math.PI) / 180,
        c = Math.cos(rotation),
        s = Math.sin(rotation);
      const x = roll * c - pitch * s,
        y = roll * s + pitch * c;
      const next = [clamp(x / 0.3, -1, 1) * 0.032, -clamp(y / 0.3, -1, 1) * 0.023];
      // Les petites variations du capteur suffisent à réveiller le GPU sans déplacer la vue de façon visible.
      if (next.every((value, index) => Math.abs(value - parallax.tilt[index]) < 0.0008)) return;
      parallax.tilt = next;
    }
    if (!drag && parallaxVisible()) requestDraw();
  }
  let offerTilt = () => {};
  if (window.isSecureContext && touchParallax.matches && window.DeviceOrientationEvent) {
    const sensor = window.DeviceOrientationEvent;
    const orientation = window.screen.orientation;
    const listenForTilt = () => {
      window.addEventListener('deviceorientation', ({ beta, gamma }) =>
        setTiltParallax(beta, gamma, orientation?.angle ?? window.orientation ?? 0)
      );
      orientation?.addEventListener('change', resetParallax);
      window.addEventListener('orientationchange', resetParallax);
    };
    if (typeof sensor.requestPermission !== 'function') listenForTilt();
    else {
      const storageKey = 'chalet-inclinaison';
      let choice;
      try {
        choice = localStorage.getItem(storageKey);
      } catch {}
      const saveChoice = (value) => {
        choice = value;
        try {
          localStorage.setItem(storageKey, value);
        } catch {}
      };
      if (choice === 'enabled') listenForTilt();
      const invitation = document.querySelector('#tilt-invitation');
      offerTilt = () => {
        if (choice || reduced.matches || sceneDemo || document.querySelector('dialog[open]')) return;
        invitation.showModal();
        saveChoice('seen');
      };
      document.querySelector('#enable-tilt').onclick = async () => {
        invitation.close();
        try {
          if ((await sensor.requestPermission()) !== 'granted') return;
          saveChoice('enabled');
          listenForTilt();
        } catch {}
      };
    }
  }
  function finishReady() {
    onReady();
    offerTilt();
  }
  document.addEventListener('visibilitychange', resetParallax);

  const status = document.querySelector('#status');
  const grid = document.querySelector('#drawers');
  const buttons = [null];
  for (let n = 1; n <= 24; n++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = n;
    b.setAttribute('aria-label', 'Tiroir ' + n);
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => toggle(n);
    grid.append(b);
    buttons.push(b);
  }
  const sceneDemo = new URLSearchParams(location.search).get('demo');
  const adventEnabled = true;
  let applianceAudio;

  // Le premier geste utilisateur débloque la sortie Web Audio.
  function openTVAudio() {
    const Context =
      typeof AudioContext === 'function'
        ? AudioContext
        : typeof webkitAudioContext === 'function'
          ? webkitAudioContext
          : null;
    if (!Context) return;
    if (!applianceAudio) {
      try {
        applianceAudio = createTVAudio(new Context(), recordings, tv.power, readTVAudioState);
      } catch {
        return;
      }
    }
    const ctx = applianceAudio.context;
    if (ctx.state !== 'running' && ctx.state !== 'closed')
      ctx.resume().then(
        () => syncTVAudio(Date.now()),
        () => {}
      );
    syncTVAudio(Date.now());
  }

  function readTVAudioState(now) {
    const visible = stageVisible && !document.hidden;
    const on = tv.power === 'on';
    const tapePicture = tv.tape && (['play', 'still', 'pause'].includes(tv.transport) || tv.searchPicture);
    const [raster] = crtEnvelope(now);
    const staticOn =
      on &&
      !tv.menu &&
      (adventRecordedSnow(now) ||
        (!adventIndexSearch &&
          !tapeBlackAtEnd() &&
          !blindDeckWind() &&
          (tapeStartup
            ? !tapeSwitchBlack()
            : (!tv.blue || untunedLiveTV() || adventTapeSnow()) &&
              (tv.channel !== 0 || untunedLiveTV()) &&
              !stationPictureSelected() &&
              !tapePicture)));
    const liftingWand = tapeRepair.motion
      ? tapeRepair.motion.sound && tapeRepair.motion.start !== null && !tapeRepair.motion.hit
      : !tapeRepairWand.hidden && tapeRepairWand.hasAttribute('data-on-snow') && wandLiftFocused;
    return {
      visible,
      tv,
      liftingWand,
      crtTransition,
      raster,
      staticOn,
      gain: tv.mute ? 0 : speakerVolume() ** 1.4,
      encrypted: visible && on && encryptedCarrierReady(now),
      cassette,
      elapsed: cassetteElapsed(now),
      moving: tapeMoving(),
      liftTime: cassette.phase === 'load' ? cassetteLiftTime() : 0,
      station,
      indexWind: adventIndexSearch,
      blindWind: blindDeckWind(),
    };
  }

  function syncTVAudio(now) {
    if (applianceAudio?.context.state === 'running') applianceAudio.update(now);
  }
  function clickTapeLatch() {
    openTVAudio();
    if (tv.effects !== false) applianceAudio?.latch();
  }
  function clickTapeLimit() {
    if (tv.effects !== false && stageVisible && !document.hidden) applianceAudio?.tapeLimit();
  }
  function tapCRT() {
    if (tv.power === 'off') return;
    openTVAudio();
    if (tv.effects !== false) applianceAudio?.tap();
  }
  if (!document.querySelector('#sound-editor')) {
    document.addEventListener?.('pointerdown', openTVAudio, { once: true, capture: true });
    document.addEventListener?.('keydown', openTVAudio, { once: true, capture: true });
    document.addEventListener?.('click', openTVAudio, { once: true, capture: true });
  }

  const tv = {
    power: adventEnabled ? 'standby' : 'on',
    channel: 1,
    previous: 1,
    liveChannel: 0,
    lastLiveChannel: 1,
    tuning: 0,
    volume: 12,
    mute: false,
    tape: false,
    transport: 'stop',
    searchPicture: false,
    position: 0,
    menu: '',
    selection: 0,
    osdMode: 0,
    timer: 0,
    timerRecording: false,
    recordUntil: 0,
    sleepUntil: 0,
    transportOSDUntil: 0,
    syncUntil: 0,
    digits: '',
    digitUntil: 0,
    message: '',
    expires: 0,
    blue: false,
    brightness: 12,
    color: 12,
    contrast: 12,
    detail: 12,
    avl: true,
    loop: false,
    speed: false,
    language: 0,
    standard: 0,
    effects: true,
    widescreen: false,
    standbyClock: false,
    clockOffset: 0,
  };
  const hasMainsPower = () => tv.power !== 'off';
  const crtReleaseTime = 240;
  let crtTransition = null,
    crtLastLit = -Infinity,
    crtLastDegauss = -Infinity;
  const standbyFade = { from: 0, to: Number(tv.power === 'standby'), start: -1000, duration: 110 };
  function standbyGlow(now) {
    return reduced.matches
      ? standbyFade.to
      : lerp(
          standbyFade.from,
          standbyFade.to,
          segment(now, standbyFade.start, standbyFade.start + standbyFade.duration)
        );
  }
  // Le tube et le transport VHS répondent séparément à la mise en veille.
  function setTVPower(power, now) {
    if (power === tv.power) return;
    const wasOn = tv.power === 'on';
    if (power === 'on') {
      const hot = now - crtLastLit < 45000;
      const degauss = now - crtLastDegauss >= 90000;
      if (degauss) crtLastDegauss = now;
      const riseAt = now + (hot ? 800 : 5500);
      tv.crtReadyAt = riseAt + (hot ? 1650 : 2500);
      crtTransition = { start: now, riseAt, ready: tv.crtReadyAt, degauss };
    } else if (wasOn) {
      const [gain] = crtEnvelope(now);
      const illuminated = tapeSwitchBlack() ? 0 : gain;
      if (tapeStartup) {
        tapeStartup = null;
        cassette.pendingPlay = false;
        cassette.heldDay = 0;
        cassette.resumeDay = 0;
      }
      if (gain > 0.15) crtLastLit = now;
      tv.crtReadyAt = 0;
      crtTransition = { start: now, extinguish: illuminated };
    }
    const standby = Number(power === 'standby');
    if (standbyFade.to !== standby)
      Object.assign(standbyFade, { from: standbyGlow(now), to: standby, start: now });
    tv.power = power;
  }
  function crtEnvelope(now) {
    if (!crtTransition) return [tv.power === 'on' ? 1 : 0, 1, 0, 0];
    const { start, riseAt, ready, extinguish } = crtTransition;
    if (tv.power === 'on' && ready) {
      const rise = segment(now, riseAt, ready) ** 1.65;
      return [rise, reduced.matches ? 1 : lerp(0.89, 1, rise), 0, 0];
    }
    if (extinguish && now < start + crtReleaseTime) {
      const t = Math.max(0, now - start);
      return [
        0,
        1,
        extinguish * Math.exp(-t / (reduced.matches ? 44 : 59)) * (1 - segment(t, 130, crtReleaseTime)),
        reduced.matches ? 0 : segment(t, 0, 132),
      ];
    }
    return [0, 1, 0, 0];
  }
  const transportLabels = {
    play: 'LECTURE',
    record: 'ENREG.',
    rew: 'REBOBINAGE',
    ff: 'BOBINAGE',
    still: 'ARRÊT IMAGE',
    pause: 'PAUSE',
  };
  const displayModes = ['MAX', 'MIN', 'N.PROG.', 'COMPT.'];
  const tvSettings = createTVSettings(tv, indicate);
  const {
    speakerVolume,
    tapeDuration,
    menuRows,
    menuFields,
    saveTVSettings,
    nav,
    setVhsTimer,
    clearVhsTimer,
    clockDate,
    timerClockEdit,
    updateClock,
    sleepChoices,
    tvLanguages,
    colorStandards,
    tr,
    enterClockDigit,
    clockDisplayValues,
    clockText,
  } = tvSettings;
  const panel = document.querySelector('#tv-remote');
  const remoteKeys = document.querySelector('#remote-keys');
  const readout = document.querySelector('#tv-readout');
  const tapeButton = document.querySelector('#demo-tape');
  const removeTapeButton = document.querySelector('#remove-tape');
  const cassette = {
    phase: 'empty',
    start: 0,
    fromOut: false,
    fromGrip: false,
    pauseAt: null,
    resumeInStandby: false,
    pendingPlay: false,
    heldDay: 0,
    resumeDay: 0,
    focusOnPlay: false,
  };
  let tapeStartup = null;
  const tapeSwitchBlack = () => tapeStartup?.black === true;
  const adventTapeSnow = () => adventEnabled && tv.tape && advent.tapeEnd;
  const cassettePose = { visible: false, y: 0, z: 0, hatch: 0, carriage: 0, thread: 0 };
  const tapeOutside = scene.tv.tapeDimensions[2] * 0.68;
  const tapeEjected = -0.16;
  const tapeInside = -scene.tv.tapeDimensions[2] / 2 - 0.31;
  const deckDrop = 0.14;
  const deckFlap = { from: 0, target: 0, start: 0, duration: 0, releaseAt: 0, pressedAt: 0 };
  function deckFlapAngle(now) {
    return deckFlap.duration
      ? lerp(deckFlap.from, deckFlap.target, segment(now, deckFlap.start, deckFlap.start + deckFlap.duration))
      : deckFlap.target;
  }
  function pushDeckFlap(pressure, now = Date.now()) {
    if (tv.power === 'off' || (cassette.phase !== 'empty' && cassette.phase !== 'loaded')) return;
    const target = clamp(pressure, 0, 1) * (cassette.phase === 'loaded' ? 0.45 : 1.02);
    if (Math.abs(target - deckFlap.target) < 0.002) return;
    Object.assign(deckFlap, {
      from: deckFlapAngle(now),
      target,
      start: now,
      duration: target > deckFlap.target ? 90 : 185,
    });
    requestDraw();
    return true;
  }
  function beginDeckFlap(now = Date.now()) {
    deckFlap.pressedAt = now;
    deckFlap.releaseAt = 0;
    if (pushDeckFlap(0.24, now) && tv.effects !== false && stageVisible && !document.hidden) {
      applianceAudio?.deckFlap();
    }
  }
  function releaseDeckFlap(now = Date.now()) {
    deckFlap.releaseAt = Math.max(now, deckFlap.pressedAt + 105);
    requestDraw();
  }
  const { loadingTime, tapeMoving, cassetteElapsed, cassetteLiftTime, updateCassettePose } =
    createCassetteMotion({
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
    });
  let stopArmed = false;
  // Le transport de la cassette suit la course du volet et du chariot.
  function startCassette(phase, now, heldDay = 0, fromGrip = false) {
    if (!hasMainsPower()) return;
    cassette.pauseAt = null;
    cassette.resumeInStandby = false;
    stopArmed = false;
    Object.assign(deckFlap, { from: 0, target: 0, duration: 0, releaseAt: 0 });
    if (phase === 'eject') {
      tapeCounterZero = 0;
      adventRecordHead = false;
    }
    const resumeFromShelf =
      adventEnabled &&
      phase === 'load' &&
      cassette.phase === 'empty' &&
      !heldDay &&
      !advent.open &&
      !advent.queued;
    cassette.resumeDay = resumeFromShelf
      ? Math.max(0, ...[...advent.marks.keys()].filter((day) => allowedDay(day)))
      : 0;
    cassette.fromOut = cassette.phase === 'out';
    cassette.fromGrip = fromGrip;
    cassette.phase = phase;
    cassette.start = now;
    cassette.heldDay = heldDay;
    cassette.pendingPlay = Boolean(heldDay || cassette.resumeDay);
    if (phase === 'load') bringOutRemoteForLoading();
    if (reduced.matches) {
      if (tv.effects !== false) applianceAudio?.deckInstant(phase);
      finishCassette(now);
    }
  }
  function finishTapePlayback(now) {
    if (adventEnabled && tv.power === 'on' && advent.marks.size === 0) {
      sayAdvent(chaletMessage('tape-needs-sticker'), 'tape-needs-sticker');
      cassette.focusOnPlay = false;
    } else if (cassette.pendingPlay && tv.power === 'on') {
      if (adventEnabled) {
        const day = cassette.resumeDay;
        if (day && advent.marks.has(day) && allowedDay(day) && !advent.open && !advent.queued)
          adventShortcut(day, now);
        else if (!day) startAdventEpisode(cassette.heldDay || advent.open, now);
      } else transport('play', now);
    } else indicateTransport(now, true);
    cassette.pendingPlay = false;
    cassette.heldDay = 0;
    cassette.resumeDay = 0;
  }
  function finishCassette(now) {
    if (tv.power === 'off') return;
    if (cassette.phase === 'load' && cassette.resumeInStandby && tv.power === 'standby') {
      Object.assign(cassette, {
        phase: 'loaded',
        resumeInStandby: false,
        pendingPlay: false,
        heldDay: 0,
        resumeDay: 0,
        focusOnPlay: false,
      });
      tv.tape = true;
      tv.transport = 'stop';
      tv.position = 0;
      if (adventEnabled) advent.tapeEnd = false;
    } else if (cassette.phase === 'load') {
      const wasOff = tv.power !== 'on';
      cassette.phase = 'loaded';
      if (adventEnabled) advent.tapeEnd = false;
      cassette.focusOnPlay = true;
      tv.tape = true;
      tv.liveChannel = 0;
      setTVPower('on', now);
      tv.transport = 'stop';
      tv.position = 0;
      if (adventEnabled && (wasOff || now < tv.crtReadyAt)) {
        const day = cassette.heldDay || advent.open;
        cassette.pendingPlay ||= Boolean(day && advent.sticker === day && advent.marks.has(day));
        beginTapeStartup(now);
      } else finishTapePlayback(now);
    } else {
      if (
        cassette.phase === 'remove' &&
        adventEnabled &&
        tv.effects !== false &&
        stageVisible &&
        !document.hidden
      )
        applianceAudio?.shelfContact(true);
      cassette.phase = cassette.phase === 'eject' ? 'out' : 'empty';
    }
    updateTVControls();
    requestDraw();
  }
  function beginTapeStartup(now) {
    tapeStartup = { black: false, at: Math.max(now, tv.crtReadyAt) + 480 };
    indicate(adventEnabled ? 'VHS' : 'P 01', now, true);
  }
  function tickTapeStartup(now) {
    if (!tapeStartup) return;
    if (tv.power !== 'on' || cassette.phase !== 'loaded') {
      tapeStartup = null;
      cassette.pendingPlay = false;
      cassette.heldDay = 0;
      cassette.resumeDay = 0;
      return;
    }
    if (now < tapeStartup.at) return;
    if (tapeStartup.black) {
      tapeStartup = null;
      finishTapePlayback(now);
    } else {
      tapeStartup = { black: true, at: now + 340 };
      indicate(cassette.pendingPlay ? 'VHS  ▶' : 'VHS', now, true);
    }
    updateTVControls();
    requestDraw();
  }
  const {
    remoteHeight,
    remoteViewport,
    remoteShell,
    remoteShape,
    requestRemoteDraw,
    remoteHoldCancels,
    portraitRemote,
    keepDrawingRemote,
  } = createRemoteControls({ smallTouchDisplay, remoteKeys, command, attachStopHold, attachSearchHold });

  const remotePresets = { front: [7, -14], profile: [7, 85], back: [7, 166] };
  const remoteViews = Object.keys(remotePresets).map((view) => [
    view,
    document.querySelector('#remote-' + view),
  ]);
  let remotePitch = 7,
    remoteYaw = -14,
    remoteDrag = null,
    remoteMagnified = false;

  function positionRemoteShadow() {
    const angle = Math.PI / 180;
    const projectedWidth = Math.abs(Math.cos(remoteYaw * angle));
    const projectedHeight = Math.cos(remotePitch * angle);
    const scale = remoteMagnified ? 1.23 : 1;
    const extraPadding = remoteMagnified ? 50 : 0;
    const baseline = 13 + extraPadding + scale * (1 - projectedHeight) * remoteHeight * 0.48;
    remoteViewport.setAttribute(
      'style',
      `--shadow-baseline:${baseline}px;--shadow-width:${scale * (39 + 97 * projectedWidth)}px`
    );
  }

  function orientRemote(pitch, yaw, preset) {
    remotePitch = Math.max(-78, Math.min(78, pitch));
    remoteYaw = yaw;
    const toRadians = Math.PI / 180;
    const facing = Math.cos(remoteYaw * toRadians) * Math.cos(remotePitch * toRadians);
    const ink = clamp((facing - 0.035) / 0.265, 0, 1);
    remoteShell.setAttribute(
      'style',
      `--outline:${remoteShape};--pitch:${remotePitch}deg;--yaw:${remoteYaw}deg;--ink-opacity:${ink}`
    );
    positionRemoteShadow();
    remoteKeys.inert = remoteTucked || facing < 0.27;
    requestRemoteDraw(!remoteDrag?.moved);
    for (const [name, control] of remoteViews) control.setAttribute('aria-pressed', String(preset === name));
  }
  function setRemoteView(view) {
    const [pitch, yaw] = remotePresets[view];
    orientRemote(pitch, yaw + 360 * Math.round((remoteYaw - yaw) / 360), view);
  }
  for (const [view, button] of remoteViews) button.onclick = () => setRemoteView(view);
  let remoteTucked = false;
  setRemoteView('front');

  const remoteZoom = document.querySelector('#remote-zoom');
  remoteZoom.onclick = () => {
    remoteMagnified = !remoteMagnified;
    remoteViewport.classList.toggle('magnified', remoteMagnified);
    remoteZoom.setAttribute('aria-pressed', String(remoteMagnified));
    remoteZoom.textContent = remoteMagnified ? 'Réduire' : 'Agrandir';
    remoteZoom.setAttribute(
      'aria-label',
      remoteMagnified ? 'Réduire la télécommande' : 'Agrandir la télécommande'
    );
    positionRemoteShadow();
    requestRemoteDraw(true);
  };

  let suppressRemoteClick = false;
  remoteViewport.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || remoteReturning) return;
    suppressRemoteClick = false;
    remoteDrag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      yaw: remoteYaw,
      moved: false,
      axis: null,
      touch: event.pointerType === 'touch',
      button: event.target?.closest?.('button'),
    };
  });
  remoteViewport.addEventListener('pointermove', (event) => {
    if (remoteDrag?.id !== event.pointerId) return;
    const dx = event.clientX - remoteDrag.x;
    const dy = event.clientY - remoteDrag.y;
    if (!remoteDrag.axis) {
      const touch = remoteDrag.touch;
      if (Math.hypot(dx, dy) < (touch ? 7 : 10)) return;
      const vertical = remoteTucked || Math.abs(dy) >= Math.abs(dx) * (touch ? 0.72 : 1.12);
      remoteDrag.axis = vertical ? 'vertical' : 'horizontal';
      remoteHoldCancels.get(remoteDrag.button)?.();
      remoteDrag.moved = true;
      suppressRemoteClick = true;
      remoteViewport.setPointerCapture(event.pointerId);
      remoteShell.setAttribute('data-dragging', '');
    }
    if (remoteDrag.axis === 'horizontal' && !remoteTucked)
      orientRemote(0, clamp(remoteDrag.yaw + dx * 0.85, -90, 90));
  });
  function stopRemoteDrag(event) {
    if (
      remoteDrag?.id !== event.pointerId ||
      (event.type === 'lostpointercapture' && event.target !== remoteViewport)
    )
      return;
    const dy = event.clientY - remoteDrag.y;
    const dx = event.clientX - remoteDrag.x;
    const { touch, axis, button } = remoteDrag;
    const vertical =
      axis === 'vertical' || (touch && !axis && (remoteTucked || Math.abs(dy) >= Math.abs(dx) * 0.72));
    remoteDrag = null;
    remoteShell.removeAttribute('data-dragging');
    if (event.type !== 'pointerup' || !vertical || Math.abs(dy) < (touch ? 16 : 28)) return;
    suppressRemoteClick = true;
    remoteHoldCancels.get(button)?.();
    if (dy > 0 && !remoteTucked) tuckRemote(true);
    else if (dy < 0 && remoteTucked) tuckRemote(false);
    else if (dy < 0) returnRemote();
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    remoteViewport.addEventListener(type, stopRemoteDrag);
  remoteViewport.addEventListener(
    'click',
    (event) => {
      if (suppressRemoteClick) {
        suppressRemoteClick = false;
      } else if (remoteTucked) {
        tuckRemote(false);
      } else return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true
  );
  remoteViewport.addEventListener('keydown', (event) => {
    if (event.target !== remoteViewport) return;
    if (remoteTucked && (event.key === 'Enter' || event.key === ' ')) tuckRemote(false);
    else if (event.key === 'ArrowUp') remoteTucked ? tuckRemote(false) : returnRemote();
    else if (event.key === 'ArrowDown') tuckRemote(true);
    else if (event.key === 'ArrowLeft') orientRemote(0, clamp(remoteYaw - 15, -90, 90));
    else if (event.key === 'ArrowRight') orientRemote(0, clamp(remoteYaw + 15, -90, 90));
    else if (event.key === 'Home') orientRemote(0, 0, 'front');
    else return;
    event.preventDefault();
  });
  tapeButton.onclick = () => command('tape');
  removeTapeButton.onclick = () => command('removeTape');
  function makeCRTLayer(width = 320, height = 240) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Affichage du téléviseur indisponible.');
    ctx.textBaseline = 'top';
    return { canvas, ctx, map: texture(width, height, gl.LINEAR) };
  }
  function uploadCRTLayer(layer, textureUnit, mipmapped = false) {
    gl.activeTexture(textureUnit);
    gl.bindTexture(gl.TEXTURE_2D, layer.map);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, layer.canvas);
    if (mipmapped) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  const osdLayer = makeCRTLayer();
  const videoLayer = makeCRTLayer();
  const display = osdLayer.ctx;
  const video = videoLayer.ctx;
  // Read a small copy of the local CRT layers rather than the full bitmap.
  const lightProbe = document.createElement('canvas');
  lightProbe.width = 16;
  lightProbe.height = 12;
  const lightProbeContext = lightProbe.getContext('2d', { willReadFrequently: true });
  let lightProbeKey = '',
    lightProbeTime = -Infinity,
    lightProbePixels = null;
  function probeCRTLight(source, now) {
    const key = source + ':' + crtImage.videoKey + ':' + crtImage.osdKey;
    if (key === lightProbeKey) return lightProbePixels;
    if (source === 1 && now - lightProbeTime < 100 && lightProbeKey.startsWith('1:')) return lightProbePixels;
    lightProbeKey = key;
    lightProbeTime = now;
    const context = lightProbeContext;
    if (!context) return null;
    context.clearRect(0, 0, 16, 12);
    const layer = source === 1 ? videoLayer : osdLayer;
    context.drawImage(layer.canvas, 0, 0, 16, 12);
    lightProbePixels = context.getImageData(0, 0, 16, 12)?.data ?? null;
    return lightProbePixels;
  }
  function crtLightColors(pixels, settings, source) {
    const zones = Array.from({ length: 4 }, () => [0, 0, 0]);
    const saturation = source === 1 ? (settings.standard === 3 ? 0 : settings.color / 12) : 1;
    const exponent = 2 / (0.55 + 0.0375 * settings.contrast);
    const weight = source === 1 && settings.widescreen ? 0.75 : 1;
    for (let row = 0; row < 12; row++) {
      for (let column = 0; column < 16; column++) {
        const at = (row * 16 + column) * 4;
        const alpha = pixels[at + 3] / 255;
        const gain = (alpha * weight) / 48;
        const rgb = [pixels[at], pixels[at + 1], pixels[at + 2]].map((value) => value / 255);
        const gray = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
        const zone = zones[(row < 6 ? 0 : 2) + (column < 8 ? 0 : 1)];
        for (let channel = 0; channel < 3; channel++) {
          const level = clamp(gray + (rgb[channel] - gray) * saturation, 0, 1);
          zone[channel] += Math.pow(level, exponent) * gain;
        }
      }
    }
    return zones;
  }
  let lastTVTick = 0,
    indexArmed = false;
  const programName = () => (tv.channel === 0 ? 'AV' : `P ${String(tv.channel).padStart(2, '0')}`);
  const pictureSourceName = () =>
    tv.liveChannel
      ? `P ${twoDigits(tv.liveChannel)}`
      : adventEnabled && tv.tape && tv.channel !== 0
        ? 'VHS'
        : programName();
  const untunedLiveTV = () => adventEnabled && tv.liveChannel > 0 && !liveChannelIds.includes(tv.liveChannel);
  function indicate(...args) {
    return tvCommands.indicate(...args);
  }
  function indicateTransport(...args) {
    return tvCommands.indicateTransport(...args);
  }
  function tuneLiveTV(channel, now) {
    return tvCommands.tuneLiveTV(channel, now);
  }
  function selectTVProgramme(number, now) {
    return tvCommands.selectTVProgramme(number, now);
  }
  function selectChannel(channel, now) {
    return tvCommands.selectChannel(channel, now);
  }
  function transport(action, now) {
    return tvCommands.transport(action, now);
  }
  function command(action, now, searchStep) {
    return tvCommands.command(action, now, searchStep);
  }
  function updateTVControls() {
    return tvCommands.updateTVControls();
  }
  function frontIndicators() {
    return tvCommands.frontIndicators();
  }
  function attachStopHold(button) {
    let timeout,
      held = false;
    function begin() {
      if (timeout || !hasMainsPower()) return;
      held = false;
      timeout = setTimeout(() => {
        timeout = 0;
        held = true;
        command('forceEject');
      }, 1600);
    }
    function end() {
      clearTimeout(timeout);
      timeout = 0;
    }
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      begin();
    });
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    button.addEventListener('lostpointercapture', end);
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) begin();
    });
    button.addEventListener('keyup', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      end();
      if (!held) command('stop');
      held = false;
    });
    button.addEventListener('blur', end);
    button.onclick = () => {
      if (!held) command('stop');
      held = false;
    };
    return end;
  }
  function attachSearchHold(button, action) {
    let timer = null,
      held = false,
      pointer = null,
      resumeDeck = false,
      virtualHold = false;
    function begin() {
      if (timer !== null) return;
      held = false;
      let tuning = tv.tuning;
      const virtual = stationPictureSelected();
      const search = () => {
        timer = null;
        if (tuning !== tv.tuning || tv.power !== 'on' || !tv.tape || document.hidden) {
          if (virtualHold) releaseStationSearch(action);
          return;
        }
        held = true;
        if (virtual) {
          if (
            !stationPictureSelected() ||
            (virtualHold && !station.seekHeld && station.boundary?.revision !== tuning)
          )
            return;
          virtualHold = true;
          command(action, Date.now(), 2);
          if (station.boundary?.revision === tv.tuning) tuning = tv.tuning;
          timer = setTimeout(search, 350);
        } else {
          resumeDeck = tv.transport === 'play';
          command(action);
        }
      };
      timer = setTimeout(search, 320);
    }
    function end() {
      clearTimeout(timer);
      timer = null;
      pointer = null;
      if (virtualHold) releaseStationSearch(action);
      virtualHold = false;
      if (resumeDeck && tv.tape && tv.transport === action) command('play');
      resumeDeck = false;
    }
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || pointer !== null) return;
      pointer = event.pointerId;
      button.setPointerCapture(pointer);
      begin();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (event) => {
        if (event.pointerId === pointer) end();
      });
    }
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) begin();
    });
    button.addEventListener('keyup', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      end();
      if (!held) command(action);
      held = false;
    });
    button.addEventListener('blur', end);
    button.onclick = () => {
      if (!held) command(action);
      held = false;
    };
    return end;
  }
  const transportSpeed = { play: 1, record: 1, rew: -12, ff: 12 };
  function blindDeckWind() {
    return !tv.liveChannel && tv.tape && !tv.searchPicture && ['rew', 'ff'].includes(tv.transport);
  }
  function tapeBlackAtEnd() {
    return (
      !tv.liveChannel &&
      tv.tape &&
      (adventEnabled && advent.chapter
        ? station.tapeLimit === 'ff' && station.revision === tv.tuning
        : tv.transport === 'stop' && tv.position >= tapeDuration())
    );
  }
  function advanceTransport(seconds, now) {
    const speed =
      tv.tape && (tv.power === 'on' || tv.transport === 'record') ? transportSpeed[tv.transport] || 0 : 0;
    if (!speed) return;
    const length = adventRecordHead ? (playlistTapePosition(24, Infinity) ?? tapeDuration()) : tapeDuration();
    const winding = Math.abs(speed) > 1;
    const windRate = winding ? (tv.speed ? 2 : 1) * (tv.searchPicture ? 1 : 5) : 1;
    const next = tv.position + speed * seconds * windRate;
    if (tv.loop && tv.transport === 'play') {
      tv.position = next % length;
    } else {
      const previous = tv.position;
      tv.position = clamp(next, 0, length);
      if (adventEnabled && tv.transport === 'record' && tv.position > previous) {
        advanceAdventRecording(previous, tv.position, now);
      }
      if (next >= length || (next <= 0 && speed < 0)) {
        transport(tv.transport === 'rew' ? 'pause' : 'stop', now);
        if (winding) clickTapeLimit();
        updateTVControls();
        requestDraw();
      }
    }
  }
  function updateTransportClock(now) {
    const until = tv.transport === 'record' && tv.recordUntil ? Math.min(now, tv.recordUntil) : now;
    const dt = lastTVTick ? Math.max(0, (until - lastTVTick) / 1000) : 0;
    lastTVTick = now;
    advanceTransport(dt, now);
  }
  function tickTV(now) {
    updateTransportClock(now);
    if (!hasMainsPower()) return false;
    tickTapeStartup(now);
    if (adventEnabled) {
      tickAdventIndex(now);
      checkpointEpisode(now);
      tickNextChapter(now);
    }
    if (
      tapeMoving() &&
      cassetteElapsed(now) >=
        loadingTime[cassette.phase] +
          (cassette.phase === 'load'
            ? cassetteLiftTime()
            : adventEnabled && cassette.phase === 'remove'
              ? 580
              : 0)
    )
      finishCassette(now);
    if (tv.digits && now >= tv.digitUntil) {
      const day = Number(tv.digits);
      if (!adventEnabled || tv.power === 'on') selectTVProgramme(day, now);
      tv.digits = '';
      updateTVControls();
    }
    if (tv.timer && now >= tv.timer) {
      const due = tv.timer;
      const programme = tvSettings.timerProgramme;
      tv.timer = 0;
      tvSettings.timerProgramme = null;
      if (tv.tape && tv.power !== 'off' && !tapeMoving() && tv.transport === 'stop') {
        if (programme && !eraseTabBroken && !adventEnabled) {
          tv.channel = programme.channel;
          tv.tuning++;
          maskStation();
        }
        if (transport('record', now)) {
          tv.timerRecording = true;
          tv.recordUntil = due + (programme?.duration ?? 30) * 60000;
          advanceTransport(Math.max(0, Math.min(now, tv.recordUntil) - due) / 1000, now);
        }
      } else if (tv.power === 'on' && !tv.tape) {
        indicate('INTRODUIRE UNE CASSETTE', now, true);
      }
      updateTVControls();
      requestDraw();
    }
    if (tv.recordUntil && now >= tv.recordUntil) {
      transport('stop', now);
      updateTVControls();
      requestDraw();
    }
    if (tv.sleepUntil && now >= tv.sleepUntil) {
      tv.sleepUntil = 0;
      tvSettings.sleepChoice = 0;
      if (tv.power === 'on') {
        setTVPower('standby', now);
        tv.menu = '';
        tv.message = '';
        tv.transportOSDUntil = 0;
        if (tv.transport !== 'record') transport('stop', now);
        updateTVControls();
        requestDraw();
      }
    }
    const changing = tv.tape && tv.power === 'on' && Boolean(transportSpeed[tv.transport]);
    return changing || tapeMoving() || Boolean(tv.digits) || Boolean(tv.timer);
  }
  const { paintOsdText, paintTransport } = createCrtDisplay(display);
  let demoSearchCanvas, demoSearchContext, demoSearchImage;
  function paintTapePicture(tape, position, searchField) {
    const colors = ['#bfbfbf', '#bab340', '#55a9a9', '#4b9f5a', '#9c4c91', '#a14647', '#414991'];
    if (!tape) {
      for (let i = 0; i < colors.length; i++) {
        video.fillStyle = colors[i];
        video.fillRect(i * 46, 0, 46, 175);
      }
      video.fillStyle = '#161727';
      video.fillRect(0, 175, 320, 65);
      return;
    }
    video.fillStyle = '#43454c';
    video.fillRect(0, 0, 320, 240);
    video.fillStyle = '#787a82';
    for (let x = 10; x < 320; x += 15) video.fillRect(x, 0, 1, 240);
    for (let y = 7; y < 240; y += 15) video.fillRect(0, y, 320, 1);
    video.save();
    video.beginPath();
    video.arc(160, 120, 100, 0, Math.PI * 2);
    video.clip();
    video.fillStyle = '#b6b6b6';
    video.fillRect(56, 17, 208, 205);
    const y = 91;
    for (let i = 0; i < colors.length; i++) {
      video.fillStyle = colors[i];
      video.fillRect(55 + i * 30, y, 30, 46);
    }
    for (let i = 0; i < 9; i++) {
      const gray = 29 + i * 24;
      video.fillStyle = `rgb(${gray},${gray},${gray})`;
      video.fillRect(52 + 24 * i, 140, 24, 24);
    }
    video.fillStyle = '#17181b';
    video.fillRect(80, 55, 160, 24);
    video.fillRect(72, 173, 176, 19);
    video.font = 'bold 15px monospace';
    video.fillStyle = '#ddd';
    video.fillText(tv.standard === 2 ? 'MIRE SECAM' : 'MIRE  PAL', tv.standard === 2 ? 111 : 120, 59);
    video.font = 'bold 10px monospace';
    video.fillText('ESSAI IMAGE', 126, 177);
    const phase = (position % 2) / 2;
    video.fillStyle = '#dedede';
    video.fillRect(101, 199, 118, 9);
    video.fillStyle = '#28282f';
    video.fillRect(103 + Math.floor(phase * 106), 200, 8, 7);
    video.restore();
    if (searchField !== null) {
      if (!demoSearchCanvas) {
        demoSearchCanvas = document.createElement('canvas');
        demoSearchCanvas.width = 320;
        demoSearchCanvas.height = 240;
        demoSearchContext = demoSearchCanvas.getContext('2d');
        demoSearchImage = demoSearchContext?.createImageData(320, 240);
      }
      if (demoSearchImage?.data) {
        paintSearchField(
          demoSearchImage.data,
          320,
          240,
          searchField,
          tv.transport === 'rew' ? -1 : 1,
          reduced.matches ? 0.52 : 0.91
        );
        demoSearchContext.putImageData(demoSearchImage, 0, 0);
        video.drawImage(demoSearchCanvas, 0, 0);
      }
    }
  }
  const broadcast = document.querySelector('#broadcast');
  const broadcastSurface = document.querySelector('#broadcast-surface');
  const broadcastOverlay = document.querySelector('#broadcast-overlay');
  const broadcastCrop = document.querySelector('#broadcast-crop');
  const broadcastCover = document.querySelector('#broadcast-cover');
  const broadcastOSD = document.querySelector('#broadcast-osd').getContext('2d');
  const searchLayer = document.querySelector('#broadcast-search');
  const searchContext = searchLayer?.getContext('2d');
  const opticsLayer = document.querySelector('#broadcast-optics');
  const opticsContext = opticsLayer?.getContext('2d');

  const vhsPlayback = createVhsPlayback({
    tv,
    broadcast,
    broadcastSurface,
    broadcastCrop,
    sceneDemo,
    adventEnabled,
    runtime: {
      get advent() {
        return advent;
      },
      get stageVisible() {
        return stageVisible;
      },
      get cassetteDemo() {
        return cassetteDemo;
      },
      get applianceAudio() {
        return applianceAudio;
      },
    },
    requestDraw,
    speakerVolume,
    liveTVActive: () => liveTVActive(),
    indicate,
    selectedMediaPosition,
    takeIndexStep() {
      const wasArmed = indexArmed;
      indexArmed = false;
      return wasArmed;
    },
    tapeCounter,
    counterString,
    clickTapeLimit,
    allowedDay,
    finishAdventEpisode,
    adventRecordedSnow,
    sayAdvent: (...args) => sayAdvent(...args),
    selectAdventTapeDay,
    saveAdvent: () => saveAdvent(),
    rememberEpisode,
  });
  const {
    station,
    stationPlayerVars,
    stationState,
    resumePictureDelay,
    startStationPlayer,
    stationPictureSelected,
    stationNeedsDraw,
    stopStationSearch,
    discardNextChapter,
    maskStation,
    releaseStationSearch,
    stationRemote,
    hasStation,
    tickNextChapter,
    withYouTubePlayer,
    disableStationCaptions,
    stationShowSearch,
    searchRunout,
    syncStation,
    syncAudioAfterPicture,
    syncStationAudio,
    chapterCanFollow,
    waitForNextChapter,
    switchToPreparedChapter,
  } = vhsPlayback;
  const liveBroadcast = createLiveBroadcast({
    tv,
    broadcast,
    adventEnabled,
    requestDraw,
    speakerVolume,
    isVisible: () => stageVisible && !document.hidden && !cassetteDemo,
    tapeIsStarting: () => Boolean(tapeStartup),
    withYouTubePlayer,
    stationPlayerVars,
    disableStationCaptions,
    stationState,
    resumePictureDelay,
  });
  const {
    liveChannelIds,
    liveLogos,
    liveFilmLogoAnchors,
    broadcastInterlude,
    livePlayer,
    liveProgrammePicture,
    setLiveAudio,
    liveTVActive,
    syncLiveTV,
    liveTVNeedsDraw,
  } = liveBroadcast;

  function scrambledBroadcast() {
    return adventEnabled && tv.liveChannel === 4 && liveTVActive();
  }

  function encryptedCarrierReady(now) {
    return (
      scrambledBroadcast() && now >= (tv.crtReadyAt || 0) && stageVisible && !document.hidden && !cassetteDemo
    );
  }

  const { prepareTubePicture, paintScrambledBroadcast, updateTubeReception } = createTubeSignal({
    reduced,
    broadcast,
    broadcastSurface,
    isVisible: () => scrambledBroadcast() && projection.visible,
  });

  // Image coordinates belong to the tube. Camera motion only changes the projection.
  const pictureOverscan = 1.08;
  const layoutSizedPicture = typeof navigator !== 'undefined' && /Firefox\/\d/.test(navigator.userAgent);
  const { stationPictureFilter, paintStationGlass } = createBroadcastOptics({
    tv,
    isScrambled: () => adventEnabled && scrambledBroadcast(),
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
  });
  const crtImage = createCrtImage({
    cassette,
    adventEnabled,
    tv,
    adventTapeSnow,
    stationPictureSelected,
    programName,
    hasStation,
    tapeCounter,
    counterString,
    selectedMediaPosition,
    adventRecordedSnow,
    reduced,
    tapeBlackAtEnd,
    blindDeckWind,
    untunedLiveTV,
    displayModes,
    tvLanguages,
    colorStandards,
    clockDisplayValues,
    twoDigits,
    tvSettings,
    tr,
    display,
    uploadCRTLayer,
    osdLayer,
    gl,
    paintTapePicture,
    videoLayer,
    paintOsdText,
    menuRows,
    paintTransport,
  });
  const projection = createBroadcastProjection({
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
  });
  const { drawStation, updateStationSearch } = projection;
  document.addEventListener?.('visibilitychange', requestDraw);

  if (typeof window !== 'undefined')
    window.addEventListener(
      'load',
      () => {
        if (tv.power === 'on' && !tv.liveChannel) startStationPlayer();
      },
      { once: true }
    );

  const { deckDisplay, paintDeckDisplay } = createDeckDisplay({
    gl,
    makeCRTLayer,
    uploadCRTLayer,
    panelContents,
  });
  let tapeCounterZero = 0;
  let lastMediaSample = -Infinity,
    mediaPosition = 0,
    mediaRevision = -1;
  function counterString(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 3600) % 100}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  function selectedMediaPosition(now, fresh = false) {
    if (station.revision !== mediaRevision) {
      mediaRevision = station.revision;
      mediaPosition = 0;
      lastMediaSample = -Infinity;
    }
    if (station.tapeLimit || station.stillFrame || station.seekDisplayUntil > now) return station.seekTarget;
    if (fresh || now - lastMediaSample >= 125) {
      lastMediaSample = now;
      const time = station.player?.getCurrentTime?.();
      if (Number.isFinite(time) && time >= 0) mediaPosition = time;
    }
    return mediaPosition;
  }
  // YouTube playlist metadata: one real duration per video ID, in playlist order.
  const playlistDurations = new Map([
    ['-vUNSidgG6Q', 195],
    ['vQjp0qoFrY4', 203],
    ['aQ3lDSpP1DM', 181],
    ['IgknSLpqfMw', 162],
    ['Zxx2BzbosvM', 172],
    ['KygcD839DTI', 161],
    ['kg60NnO1Fc4', 144],
    ['klN5P3GH4Ts', 162],
    ['huT4cOxGfhU', 194],
    ['upQwpLTx8js', 184],
    ['0pyVdgndW1g', 195],
    ['YlirOamEmQU', 169],
    ['veshE8n9idA', 129],
    ['3YpgLZq9qAA', 180],
    ['NH_oYYzPhdc', 225],
    ['AkVTxhSCBm0', 161],
    ['W-5KZ_UHOT4', 197],
    ['MwJHzd3FdK8', 167],
    ['0JmnhT4v5fg', 208],
    ['kuc1_uXDjt4', 182],
    ['SVYX-rFBFk0', 147],
    ['5IgLI2-6ug8', 146],
    ['15u587VyvKc', 137],
    ['KfVBx8Y4hE8', 170],
  ]);
  const playlistVideos = [...playlistDurations.keys()];
  function playlistTapePosition(day, seconds) {
    const ids = station.videoIds ?? playlistVideos;
    let offset = 0;
    for (let index = 0; index < day; index++) {
      const duration = playlistDurations.get(ids[index]);
      if (duration === undefined) return null;
      if (index === day - 1) return offset + clamp(seconds, 0, duration);
      offset += duration;
    }
    return null;
  }
  function absoluteTapePosition(now, fresh = false) {
    if (adventIndexSearch) return adventIndexPosition(now);
    if (!adventEnabled || adventRecordHead) return tv.position;
    if (!advent.chapter) return advent.tapePosition;
    const day = advent.chapter;
    const boundary = station.boundary?.revision === tv.tuning ? station.boundary : null;
    const ready =
      station.revision === tv.tuning &&
      station.index === day - 1 &&
      (station.shown || station.seekDisplayUntil > now) &&
      !boundary;
    const seconds =
      boundary?.action === 'ff'
        ? boundary.offset
        : ready
          ? selectedMediaPosition(now, fresh)
          : (advent.resume[day] ?? 0);
    let position = playlistTapePosition(day, station.tapeLimit === 'ff' && ready ? Infinity : seconds);
    if (position !== null && boundary?.action === 'rew')
      position = Math.max(
        playlistTapePosition(day, 0),
        playlistTapePosition(day, Infinity) - boundary.offset
      );
    return position;
  }
  function tapeCounter(now) {
    const position = absoluteTapePosition(now);
    if (position === null) return '--:--:--';
    const seconds = Math.trunc(position - tapeCounterZero);
    return (seconds < 0 ? '-' : '') + counterString(Math.abs(seconds));
  }
  function panelContents(now) {
    if (tv.power === 'off') return ['', ''];
    if (tv.power === 'standby' && tv.transport !== 'record')
      return tv.standbyClock ? [clockText(now), ''] : ['', ''];
    const motion = { load: 'INSERT', eject: 'EJECT', out: 'EJECT', remove: 'REMOVE' }[cassette.phase];
    if (motion) return [motion, 'VHS'];
    if (adventIndexSearch) return [tapeCounter(now), adventIndexSearch.direction < 0 ? 'REW' : 'FF'];
    if (tv.tape && (!adventEnabled || !advent.chapter)) {
      const tag = {
        rew: 'REW',
        ff: 'FF',
        play: 'PLAY',
        record: 'REC',
        stop: 'STOP',
        still: 'STILL',
        pause: 'PAUSE',
      }[tv.transport];
      return [tapeCounter(now), tag];
    }
    if (
      hasStation() &&
      station.index >= 0 &&
      station.revision === tv.tuning &&
      (station.shown || station.playing || station.userPaused || station.ended)
    ) {
      const tag =
        station.seekSoundUntil > now
          ? station.seekDirection < 0
            ? 'REW'
            : 'FF'
          : station.tapeLimit === 'ff'
            ? 'STOP'
            : station.stillFrame
              ? 'STILL'
              : station.userPaused
                ? 'PAUSE'
                : station.ended
                  ? 'STOP'
                  : station.playing
                    ? 'PLAY'
                    : 'WAIT';
      return [tv.tape ? tapeCounter(now) : counterString(selectedMediaPosition(now)), tag];
    }
    return ['2 TUNERS', 'RECORD & VIEW'];
  }

  const {
    tapeStickerFaces,
    overTapeLid,
    stickerTapePoint,
    stickerTapePose,
    orientStickerSeat: orientSticker,
    stickerPlacement,
    stickerPieces,
    stickerFits,
    stickerPartFits,
  } = createStickerGeometry(scene);
  function orientStickerSeat(...args) {
    return orientSticker(tapeProp, camera, project, ...args);
  }

  for (const element of document.querySelectorAll?.('[data-chalet-message]') ?? []) {
    const message = chaletMessage(element.dataset.chaletMessage);
    if (message) element.textContent = message;
  }
  const dayHintDemo = sceneDemo === 'case-du-jour';
  const calendarDate = () => (dayHintDemo ? new Date(2026, 11, 1) : new Date());
  const { advent, tapeSaves, loadAdventTape, restoreAdvent, saveAdvent } = createCalendarSave({
    scene,
    dayHintDemo,
    playlistTapePosition,
    mergeSnowRange,
    tapeStickerFaces,
    overTapeLid,
    stickerFits,
    stickerSpaceOccupied,
  });
  restoreAdvent();
  const adventMode = document.querySelector('#advent-mode');
  const stickerPreset = document.querySelector('#sticker-preset');
  const restoreTapeProgramme = document.querySelector('#restore-tape-programme');
  const tapeRepairWand = document.querySelector('#tape-repair-wand');
  let wandImpactTimer;
  tapeRepairWand.addEventListener('animationstart', (event) => {
    if (event.target !== tapeRepairWand || event.animationName !== 'wand-fall') return;
    clearTimeout(wandImpactTimer);
    wandImpactTimer = setTimeout(() => {
      if (
        !tapeRepairWand.hidden &&
        tapeRepairWand.hasAttribute('data-on-snow') &&
        tv.effects !== false &&
        stageVisible &&
        !document.hidden
      )
        applianceAudio?.wandFall();
    }, 647);
  });
  tapeRepairWand.addEventListener('animationcancel', (event) => {
    if (event.target === tapeRepairWand && event.animationName === 'wand-fall') clearTimeout(wandImpactTimer);
  });
  let wandPointerOver = false,
    wandLiftFocused = false;
  function updateWandLiftFocus() {
    const focused = wandPointerOver || tapeRepairWand.matches(':focus-visible');
    if (focused === wandLiftFocused) return;
    wandLiftFocused = focused;
    requestDraw();
  }
  tapeRepairWand.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return;
    wandPointerOver = true;
    updateWandLiftFocus();
  });
  tapeRepairWand.addEventListener('pointerleave', () => {
    wandPointerOver = false;
    updateWandLiftFocus();
  });
  tapeRepairWand.addEventListener('focus', updateWandLiftFocus);
  tapeRepairWand.addEventListener('blur', updateWandLiftFocus);
  const tapeRepairDialog = document.querySelector('#tape-repair-dialog');
  const stickerPresetLayout = [
    [0.05406, 0.05536],
    [-0.30219, 0.06388],
    [0.29129, -0.04768],
    [-0.57623, 0.05391],
    [-0.33458, -0.05194],
    [0.40033, -0.0499],
    [0.51554, 0.05468],
    [-0.57464, -0.05289],
    [-0.45384, -0.05402],
    [-0.75562, 0.0634],
    [0.19395, 0.06302],
    [-0.79615, -0.04352],
    [0.65413, 0.05746],
    [0.76162, 0.05582],
    [0.0312, -0.0495],
    [0.65678, -0.04653],
    [-0.21823, -0.04432],
    [-0.08863, 0.05287],
    [0.75716, -0.05037],
    [0.33376, 0.05958],
    [-0.09509, -0.05407],
    [0.16491, -0.05059],
    [-0.44179, 0.0541],
    [0.5242, -0.0547],
  ];
  const decemberDay = (day) => (day === 1 ? '1er décembre' : day + ' décembre');
  const { sayAdvent, dismissAdventNotice } = createCalendarNotices(document.querySelector('#advent-notice'));
  // En janvier, seules les cases déjà ouvertes restent accessibles en mode calendrier.
  function allowedDay(day, date = calendarDate()) {
    return (
      Number.isInteger(day) &&
      day >= 1 &&
      day <= 24 &&
      (advent.mode === 'free' ||
        advent.openedDays.has(day) ||
        (date.getMonth() === 11 && day <= date.getDate()))
    );
  }
  function stickerPresetState() {
    const count = advent.marks.size;
    return count === 12 && stickerPresetLayout.slice(0, 12).every((_, index) => advent.marks.has(index + 1))
      ? '01–12'
      : String(count);
  }
  function nextStickerPreset(state) {
    return state === '24' ? 0 : state === '01–12' || Number(state) > 12 ? 24 : 12;
  }
  function updateAdventUI() {
    adventMode.textContent = advent.mode === 'free' ? 'Mode libre' : 'Mode calendrier';
    adventMode.setAttribute('aria-pressed', advent.mode === 'free');
    const state = stickerPresetState();
    const next = nextStickerPreset(state);
    stickerPreset.hidden = restoreTapeProgramme.hidden = !adventEnabled;
    updateTapeRepairAvailability();
    stickerPreset.textContent = 'Stickers · ' + state;
    stickerPreset.setAttribute(
      'aria-label',
      `Autocollants collés : ${state}. Passer à ${next === 12 ? '01 à 12' : next}.`
    );
  }
  function updateTapeRepairAvailability() {
    const altered = Boolean(advent.snowRanges.length);
    tapeRepairWand.hidden = !adventEnabled || !altered;
    restoreTapeProgramme.disabled = !altered && tv.transport !== 'record';
  }
  function collectAdventSticker() {
    const day = advent.open;
    if (
      !day ||
      drawers[day].distance < drawers[day].openDistance ||
      advent.marks.has(day) ||
      advent.reveal ||
      advent.placing ||
      advent.awaitingTape ||
      performance.now() < calendarModeDeadline
    )
      return;
    startStickerReveal(day);
  }

  function windingPosition(day, position, duration) {
    return (day - 1 + (duration > 0 ? clamp(position / duration, 0, 1) : 0)) / 24;
  }
  let adventIndexSearch = null;
  let adventRecordHead = false,
    nextSnowSave = 0;
  function mergeSnowRange(start, end) {
    if (end <= start) return;
    const ranges = advent.snowRanges;
    let index = 0;
    while (index < ranges.length && ranges[index][1] < start) index++;
    let count = 0;
    while (index + count < ranges.length && ranges[index + count][0] <= end) {
      const [left, right] = ranges[index + count++];
      start = Math.min(start, left);
      end = Math.max(end, right);
    }
    ranges.splice(index, count, [start, end]);
  }
  function advanceAdventRecording(start, end, now) {
    mergeSnowRange(start, end);
    updateTapeRepairAvailability();
    advent.tapePosition = end;
    advent.tapeProgress = end / (playlistTapePosition(24, Infinity) || 1);
    if (now >= nextSnowSave) {
      nextSnowSave = now + 750;
      saveAdvent();
    }
  }
  function adventRecordedSnow(now) {
    if (!adventEnabled || !tv.tape || tv.menu || tapeStartup) return false;
    if (tv.transport === 'record') return true;
    if (
      !advent.snowRanges.length ||
      !hasStation() ||
      station.revision !== tv.tuning ||
      !station.shown ||
      (station.deckStopped && station.tapeLimit !== 'rew') ||
      station.tapeLimit === 'ff'
    )
      return false;
    const position = absoluteTapePosition(now);
    return position !== null && advent.snowRanges.some(([start, end]) => position >= start && position < end);
  }
  function playAtRecordedHead(now) {
    const position = absoluteTapePosition(now, true);
    if (position === null) return;
    for (let day = 1; day <= 24; day++) {
      const end = playlistTapePosition(day, Infinity);
      if (end === null || position >= end) continue;
      if (!allowedDay(day) || !advent.marks.has(day)) break;
      advent.resume[day] = position - playlistTapePosition(day, 0);
      selectAdventTapeDay(day, now);
      return;
    }
    sayAdvent(chaletMessage('sticker-for-position'));
  }
  function adventIndexPosition(now) {
    const { from, to, start, end } = adventIndexSearch;
    return from + (to - from) * clamp((now - start) / (end - start), 0, 1);
  }
  function tapeWindingProgress(now) {
    const indexTapeLength = adventIndexSearch && playlistTapePosition(24, Infinity);
    if (indexTapeLength) return clamp(adventIndexPosition(now) / indexTapeLength, 0, 1);
    if (!adventEnabled) return clamp(tv.position / tapeDuration(), 0, 1);
    if (
      advent.chapter &&
      station.revision === tv.tuning &&
      station.index === advent.chapter - 1 &&
      station.shown
    ) {
      return windingPosition(advent.chapter, selectedMediaPosition(now), station.player?.getDuration?.());
    }
    return advent.tapeProgress;
  }
  function rememberEpisode() {
    if (
      !advent.chapter ||
      station.revision !== tv.tuning ||
      station.index !== advent.chapter - 1 ||
      !station.shown
    )
      return;
    const time =
      station.tapeLimit || station.stillFrame || station.seekDisplayUntil > Date.now()
        ? station.seekTarget
        : station.player?.getCurrentTime?.();
    const duration = station.player?.getDuration?.();
    if (Number.isFinite(time) && time >= 0) {
      const position =
        station.ended || (Number.isFinite(duration) && duration - time < 0.6)
          ? 0
          : Math.floor(time * 10) / 10;
      const progress = station.ended ? advent.chapter / 24 : windingPosition(advent.chapter, time, duration);
      const tapePosition =
        playlistTapePosition(advent.chapter, station.ended || station.tapeLimit === 'ff' ? Infinity : time) ??
        advent.tapePosition;
      if (
        advent.resume[advent.chapter] !== position ||
        advent.tapeProgress !== progress ||
        advent.tapePosition !== tapePosition
      ) {
        advent.resume[advent.chapter] = position;
        advent.tapeProgress = progress;
        advent.tapePosition = tapePosition;
        saveAdvent();
      }
    }
  }
  function leaveEpisode() {
    if (!advent.chapter) return;
    rememberEpisode();
    advent.chapter = 0;
    tv.transport = 'stop';
    maskStation();
  }
  function openAdventDay(day, then = null) {
    if (day && !allowedDay(day)) {
      sayAdvent(chaletMessage('drawer-date', { date: decemberDay(day) }));
      return false;
    }
    retargetDrawerCamera(day);
    if (advent.reveal?.retract) {
      advent.reveal.retract.next = day === advent.open ? 0 : day;
      advent.reveal.retract.then = then;
      return true;
    }
    const unused =
      advent.reveal ?? advent.awaitingTape ?? (advent.placing?.placed === undefined ? advent.placing : null);
    if (unused && unused.day === advent.open && day !== advent.open) {
      returnStickerToDrawer(unused.day, day, then);
      return true;
    }
    for (const drawer of drawers) {
      drawer.ajar = 0;
      drawer.pullAxis = null;
    }
    if (day === advent.open) {
      advent.queued = 0;
      advent.afterOpen = day && drawers[day].distance < drawers[day].openDistance ? then : null;
      if (!advent.afterOpen) then?.();
      return true;
    }

    if (tapeInspect.state !== 'insert') tapeInspect.insertDay = 0;
    if (advent.open) {
      leaveEpisode();
      setDrawerOpen(advent.open, false);
      advent.open = 0;
    }
    advent.queued = day;
    advent.afterOpen = then;
    updateAdventUI();
    requestDraw();
    return true;
  }
  function finishDrawerChange() {
    if (!adventEnabled) return;
    if (advent.open) {
      if (advent.afterOpen && drawers[advent.open].distance >= drawers[advent.open].openDistance) {
        const then = advent.afterOpen;
        advent.afterOpen = null;
        then();
      }
      return;
    }
    if (!advent.queued || drawers.some((drawer, day) => day !== advent.queued && drawer.distance > 0)) return;
    if (!allowedDay(advent.queued)) {
      advent.queued = 0;
      advent.afterOpen = null;
      return;
    }
    const day = advent.queued;
    advent.open = day;
    advent.queued = 0;
    setDrawerOpen(day, true);
    updateAdventUI();
  }
  function startAdventEpisode(day, now, fromStart = false) {
    if (!tv.tape) {
      sayAdvent(chaletMessage('insert-required'));
      return false;
    }
    if (tv.power !== 'on' || tapeStartup || !allowedDay(day) || advent.open !== day || advent.sticker !== day)
      return false;
    if (advent.chapter === day) return true;
    leaveEpisode();
    if (fromStart) {
      advent.resume[day] = 0;
      advent.tapePosition = playlistTapePosition(day, 0) ?? advent.tapePosition;
      advent.tapeProgress = (day - 1) / 24;
      saveAdvent();
    }
    advent.chapter = day;
    adventRecordHead = false;
    selectChannel(day, now);
    if (cassette.focusOnPlay) tv.message = '';
    return true;
  }
  function selectAdventTapeDay(day, now, fromStart = false) {
    if (advent.open !== day) {
      if (advent.open) setDrawerOpen(advent.open, false);
      advent.open = day;
      setDrawerOpen(day, true);
    }
    advent.sticker = day;
    saveAdvent();
    return startAdventEpisode(day, now, fromStart);
  }
  function startAdventIndex(action, now) {
    const direction = action === 'rew' ? -1 : 1;
    const current = advent.chapter || advent.open || advent.sticker;
    const day = current + direction;
    if (!allowedDay(day) || !advent.marks.has(day)) {
      indicate('AUCUN INDEX', now, true);
      return;
    }
    if (tapeMoving() || tapeStartup) return;
    const from = advent.chapter
      ? (playlistTapePosition(current, selectedMediaPosition(now, true)) ?? advent.tapePosition)
      : advent.tapePosition;
    const to = playlistTapePosition(day, 0) ?? from;
    const end = now + 750 + Math.abs(to - from) / 0.072;
    if (advent.chapter) stationRemote('stop', now);
    adventIndexSearch = { day, direction, from, to, start: now, end, revision: tv.tuning };
    indicate('RECHERCHE INDEX', now, true);
    tv.expires = end;
  }
  function tickAdventIndex(now) {
    if (!adventIndexSearch) return;
    const { day, end, revision } = adventIndexSearch;
    if (
      !tv.tape ||
      tv.power !== 'on' ||
      revision !== tv.tuning ||
      !allowedDay(day) ||
      !advent.marks.has(day)
    ) {
      adventIndexSearch = null;
    } else if (now >= end) {
      adventIndexSearch = null;
      selectAdventTapeDay(day, now, true);
    }
    requestDraw();
  }
  function finishAdventEpisode(now, prepared = null, skipPreload = false) {
    if (!hasStation() || station.index !== advent.chapter - 1) return;
    const day = advent.chapter;
    const next = day + 1;
    if (!prepared && !skipPreload && chapterCanFollow(next) && waitForNextChapter(next, now)) return;
    leaveEpisode();
    advent.resume[day] = 0;
    advent.tapeProgress = day / 24;
    advent.tapePosition = playlistTapePosition(day, Infinity) ?? advent.tapePosition;
    const nextAvailable = allowedDay(next);
    if (nextAvailable && advent.marks.has(next)) {
      if (selectAdventTapeDay(next, now)) {
        vhsPlayback.continueChapterAt(tv.tuning);
        tv.message = '';
        tv.expires = 0;
        if (prepared) switchToPreparedChapter(prepared, now);
      }
      return;
    }
    saveAdvent();
    advent.tapeEnd = true;
    tv.message = '';
    tv.transportOSDUntil = 0;
    if (day === 24) clickTapeLimit();
    else sayAdvent(chaletMessage(nextAvailable ? 'sticker-for-position' : 'chapter-wait'));
  }
  function adventShortcut(day, now) {
    if (!allowedDay(day) || !advent.marks.has(day) || !tv.tape) {
      sayAdvent(chaletMessage('sticker-for-position'));
      return;
    }
    advent.sticker = day;
    saveAdvent();
    openAdventDay(day, () => {
      if (advent.chapter === day && (station.userPaused || station.ended)) {
        stationRemote('play', now);
      } else startAdventEpisode(day, now);
    });
  }
  function attachAdventSticker(day, keyboard = false) {
    if (
      !allowedDay(day) ||
      advent.open !== day ||
      advent.marks.has(day) ||
      advent.placing?.placed ||
      cassetteDemo
    )
      return;
    if (cassette.phase !== 'empty' && tv.power !== 'off') {
      advent.reveal = null;
      advent.awaitingTape = { day, keyboard };
      prepareStickerTape();
      requestDraw();
      return;
    }
    if (!inspectCassette(false, true)) {
      openAdventDay(0);
      sayAdvent(chaletMessage('eject-for-sticker'));
      return;
    }
    advent.reveal = null;
    faceLabels();
    tapeInspect.yaw = -0.17;
    tapeInspect.pitch = 0.1;
    if (!tapeInspect.workspace) {
      tapeInspect.zoom = Math.min(1.82, maxTapeZoom(canvas.clientWidth / Math.max(1, canvas.clientHeight)));
    }
    tapeInspect.workspace = true;
    advent.placing = { day, keyboard };
    if (keyboard) canvas.focus?.();
    else sayAdvent(chaletMessage('placement-pointer'), 'sticker-placement');
    requestDraw();
  }
  function prepareStickerTape() {
    const pending = advent.awaitingTape;
    if (!pending) return;
    if (cassette.phase === 'loaded' && tv.power !== 'off') {
      command('forceEject');
      return;
    }
    if (cassette.phase === 'out') {
      command('removeTape');
      return;
    }
    if (cassette.phase === 'empty' || (tv.power === 'off' && !tapeMoving())) {
      advent.awaitingTape = null;
      attachAdventSticker(pending.day, pending.keyboard);
    }
  }
  function finishStickerPlacement() {
    const { day, aim } = advent.placing;
    advent.placing = null;
    advent.marks.set(day, aim);
    advent.sticker = day;
    tapeInspect.insertDay = day;
    updateAdventUI();
    saveAdvent();
    dismissAdventNotice();
    requestDraw();
  }
  document.querySelector('#reset-chalet').onclick = () => {
    if (!window.confirm(chaletMessage('reset-confirm'))) return;
    try {
      for (const key of [adventStorageKey, tvSettingsStorageKey, eraseTabStorage])
        localStorage.removeItem(key);
    } catch {
      sayAdvent(chaletMessage('reset-failed'));
      return;
    }
    advent.chapter = 0;
    location.reload();
  };
  function restoreOriginalTape(announce = true) {
    const now = Date.now();
    if (tv.transport === 'record') {
      updateTransportClock(now);
      transport('stop', now);
    }
    advent.snowRanges = [];
    saveAdvent();
    updateAdventUI();
    updateTVControls();
    if (announce) sayAdvent(chaletMessage('repair-complete'));
    requestDraw();
  }
  restoreTapeProgramme.onclick = () => restoreOriginalTape();
  tapeRepairWand.onclick = () => {
    if (advent.snowRanges.length && !tapeRepair.motion && !tapeRepairDialog.open)
      tapeRepairDialog.showModal();
  };
  document.querySelector('#confirm-tape-repair').onclick = () => beginTapeRepair();
  document.querySelector('#reset-episode-progress').onclick = () => {
    leaveEpisode();
    advent.resume = Object.create(null);
    advent.tapeProgress = 0;
    advent.tapePosition = 0;
    saveAdvent();
    sayAdvent(chaletMessage('progress-reset'));
    requestDraw();
  };
  function applyStickerPreset(count) {
    adventIndexSearch = null;
    if (tv.transport === 'record') {
      const now = Date.now();
      updateTransportClock(now);
      transport('stop', now);
    }
    advent.reveal = null;
    advent.awaitingTape = null;
    advent.placing = null;
    leaveEpisode();
    openAdventDay(0);
    advent.marks.clear();
    for (let day = 1; day <= count; day++) {
      const [x, y] = stickerPresetLayout[day - 1];
      advent.marks.set(day, [x, y, 'spine', 0]);
    }
    advent.sticker = 0;
    tapeInspect.insertDay = 0;
    updateAdventUI();
    saveAdvent();
    sayAdvent(
      count === 0
        ? chaletMessage('preset-none')
        : count === 12
          ? chaletMessage('preset-half')
          : chaletMessage('preset-full')
    );
    requestDraw();
  }
  stickerPreset.onclick = () => applyStickerPreset(nextStickerPreset(stickerPresetState()));
  const calendarModeCode = [2, 4, 1, 2];
  let calendarModeStep = 0,
    calendarModeDeadline = 0,
    calendarModeTimer;
  function toggleCalendarMode() {
    clearTimeout(calendarModeTimer);
    calendarModeStep = calendarModeDeadline = 0;
    if (tapeRepair.motion) return;
    const now = Date.now();
    updateTransportClock(now);
    leaveEpisode();
    if (tv.tape && tv.transport !== 'stop') transport('stop', now);
    adventIndexSearch = null;
    advent.reveal = null;
    advent.awaitingTape = null;
    advent.placing = null;
    hoverShadow = null;
    openAdventDay(0);
    Object.assign(cassette, { pendingPlay: false, heldDay: 0, resumeDay: 0, focusOnPlay: false });
    tapeInspect.insertDay = 0;
    tapeCounterZero = 0;
    adventRecordHead = false;
    saveAdvent();
    advent.mode = advent.mode === 'free' ? 'dated' : 'free';
    loadAdventTape(tapeSaves[advent.mode]);
    advent.tapeEnd = false;
    tv.position = advent.tapePosition;
    indexArmed = false;
    saveAdvent();
    updateAdventUI();
    updateTVControls();
    requestDraw();
    sayAdvent(chaletMessage(advent.mode === 'free' ? 'mode-free' : 'mode-calendar'));
  }
  function handleCalendarModeCode(day) {
    const now = performance.now();
    calendarModeStep =
      day === calendarModeCode[calendarModeStep] ? calendarModeStep + 1 : Number(day === calendarModeCode[0]);
    if (calendarModeStep === calendarModeCode.length) {
      toggleCalendarMode();
      requestDraw();
      return true;
    }
    clearTimeout(calendarModeTimer);
    // Keep the nearby drawers in reach while the sequence is being entered.
    calendarModeDeadline = calendarModeStep ? now + 1200 : 0;
    if (calendarModeStep) calendarModeTimer = setTimeout(requestDraw, 1200);
    else requestDraw();
    return false;
  }
  adventMode.onclick = toggleCalendarMode;
  let nextEpisodeSave = 0;
  function checkpointEpisode(now) {
    if (!advent.chapter || !station.playing || now < nextEpisodeSave) return;
    nextEpisodeSave = now + 5000;
    rememberEpisode();
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      if (tv.transport === 'record') {
        updateTransportClock(Date.now());
        saveAdvent();
      } else rememberEpisode();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) rememberEpisode();
    });
  }
  updateAdventUI();

  function toggle(n, clicked = true) {
    if (inspecting) inspectTV(false);
    if (adventEnabled) {
      if (clicked && handleCalendarModeCode(n)) return;
      openAdventDay(advent.open === n ? 0 : n);
      return;
    }
    setDrawerOpen(n, !drawers[n].open);
  }
  let guideFirstDrawer = true;
  function setDrawerOpen(n, open) {
    if (open) {
      guideFirstDrawer = false;
      if (adventEnabled && advent.mode === 'dated' && !advent.openedDays.has(n)) {
        advent.openedDays.add(n);
        saveAdvent();
      }
    }
    const drawer = drawers[n];
    drawer.open = open;
    if (!open) drawer.openDistance = 0.84;
    buttons[n].setAttribute('aria-pressed', drawer.open);
    status.textContent = 'Tiroir ' + n + (drawer.open ? ' ouvert.' : ' fermé.');
    canvas.dispatchEvent(new CustomEvent('tiroirchange', { detail: { jour: n, ouvert: drawer.open } }));
    requestDraw();
  }
  function closeAll() {
    if (adventEnabled) {
      openAdventDay(0);
      return;
    }
    for (let n = 1; n <= 24; n++) if (drawers[n].open) toggle(n);
    status.textContent = 'Tous les tiroirs sont fermés.';
  }
  // All stickers are rendered with the same geometry and lighting as the chalet.
  const identityBasis = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const yawBasis = (angle) => [
    Math.cos(angle),
    0,
    -Math.sin(angle),
    0,
    1,
    0,
    Math.sin(angle),
    0,
    Math.cos(angle),
  ];
  const tapeOrigin = [0, ...scene.tv.slot];
  const tapeInspect = {
    state: 'stored',
    start: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    turn: null,
    zoom: 1.26,
    workspace: false,
    insertDay: 0,
    shelfDrop: false,
    shelfReturn: false,
  };
  let tapeProp = null,
    stickerModels = [],
    hoverShadow = null;
  const tapeLid = {
    angle: 0,
    from: 0,
    target: 0,
    start: null,
    unlocked: false,
    pressStart: null,
    press: 0,
    pressSide: 1,
  };
  let showLatchGuide = false,
    latchHovered = 0,
    guidedLatchSide = 1,
    returnAfterClose = false;
  const tapeLatchGuide = document.querySelector('#tape-latch-guide');
  function unlockTapeLid(side = guidedLatchSide) {
    if (tapeInspect.state !== 'held' || advent.placing || tapeLid.unlocked || tapeLid.start !== null) return;
    tapeLid.unlocked = true;
    tapeLid.pressSide = side;
    tapeLid.pressStart = performance.now();
    clickTapeLatch();
    showLatchGuide = false;
    latchHovered = 0;
    sayAdvent(chaletMessage('inspect-flap'));
    requestDraw();
  }
  function moveTapeLid() {
    if (tapeInspect.state !== 'held' || advent.placing || !tapeLid.unlocked) return;
    tapeLid.from = tapeLid.angle;
    tapeLid.target = tapeLid.target ? 0 : scene.tapeLidOpen;
    tapeLid.start = performance.now();
    if (tapeLid.target) {
      turnCassetteTo(-0.4, -1.18);
    } else {
      tapeLid.unlocked = false;
      openTVAudio();
    }
    requestDraw();
  }
  function showTapeRelease() {
    guidedLatchSide =
      tapeProp && dot(sub(camera.eye, tapeProp.center), tapeProp.basis.slice(0, 3)) < -0.3 ? -1 : 1;
    turnCassetteTo(-guidedLatchSide * 0.88, -0.95);
    if (!advent.placing && !tapeLid.unlocked && tapeLid.start === null) {
      showLatchGuide = true;
      sayAdvent(chaletMessage('inspect-latch'));
    }
  }
  function tapeLidBasis() {
    const c = Math.cos(tapeLid.angle),
      s = Math.sin(tapeLid.angle);
    return [1, 0, 0, 0, c, s, 0, -s, c];
  }
  const eraseTabStorage = 'chalets-vhs-erase-tab-broken';
  const restoreEraseTab = document.querySelector('#restore-erase-tab');
  let eraseTabBroken = false,
    eraseTabBreak = null,
    eraseTabPose = null;
  try {
    eraseTabBroken = localStorage.getItem(eraseTabStorage) === '1';
  } catch {}
  restoreEraseTab.disabled = !eraseTabBroken;
  function setEraseTabBroken(broken) {
    eraseTabBroken = broken;
    restoreEraseTab.disabled = !broken;
    try {
      localStorage.setItem(eraseTabStorage, broken ? '1' : '0');
    } catch {}
  }
  restoreEraseTab.onclick = () => {
    setEraseTabBroken(false);
    eraseTabBreak = eraseTabPose = null;
    requestDraw();
  };
  function tapeEraseTabHit(event) {
    if (eraseTabBroken || !camera || !tapeProp || tapeInspect.state !== 'held' || advent.placing)
      return false;
    const eye = inverseTransform(tapeProp.basis, sub(camera.eye, tapeProp.center));
    const ray = inverseTransform(tapeProp.basis, pointerRay(event, canvas.getBoundingClientRect()));
    const [x, y, z] = scene.tapeEraseTabCenter;
    const [w, h, d] = scene.tapeEraseTabSize;
    const face = z + d * 0.5;
    if (eye[2] <= face || ray[2] >= 0) return false;
    const point = add(eye, mul(ray, (face - eye[2]) / ray[2]));
    return Math.abs(point[0] - x) < w * 0.5 && Math.abs(point[1] - y) < h * 0.5;
  }
  function breakEraseTab() {
    setEraseTabBroken(true);
    if (reduced.matches) clickTapeLatch();
    else eraseTabBreak = { start: performance.now(), prop: tapeProp };
    requestDraw();
  }
  function flexEraseTab(prop, angle, roll = 0) {
    const [x, y, z] = scene.tapeEraseTabCenter;
    const pivot = [x, y + scene.tapeEraseTabSize[1] * 0.5, z];
    const c = Math.cos(angle),
      s = Math.sin(angle),
      r = Math.cos(roll),
      t = Math.sin(roll);
    const basis = [
      [r, t * c, t * s],
      [-t, r * c, r * s],
      [0, -s, c],
    ].flatMap((axis) => transform(prop.basis, axis));
    return { basis, center: add(prop.center, sub(transform(prop.basis, pivot), transform(basis, pivot))) };
  }
  function updateEraseTab(now) {
    if (!eraseTabBreak) return;
    const elapsed = now - eraseTabBreak.start;
    if (elapsed < 170) {
      if (tapeProp && tapeInspect.state === 'held') eraseTabBreak.prop = tapeProp;
      eraseTabPose = flexEraseTab(eraseTabBreak.prop, -0.3 * smooth(clamp(elapsed / 170, 0, 1)));
    } else {
      if (!eraseTabBreak.launch) {
        clickTapeLatch();
        eraseTabBreak.launch = { right: camera.right, up: camera.up };
      }
      const t = clamp((elapsed - 170) / 620, 0, 1);
      const { right, up } = eraseTabBreak.launch;
      const flight = flexEraseTab(eraseTabBreak.prop, -0.3 - 4.2 * t, 2.8 * t);
      const drop = add(mul(up, -(0.46 * t + 16 * t * t)), mul(right, -0.88 * t));
      eraseTabPose = { basis: flight.basis, center: add(flight.center, drop) };
      if (t === 1) {
        eraseTabBreak = eraseTabPose = null;
        return;
      }
    }
    requestDraw();
  }
  const reelPress = { side: 0, depth: 0, x: 0, z: 0 };
  function tapeReelPoint(event) {
    if (!camera || !tapeProp || tapeInspect.state !== 'held' || advent.placing) return null;
    const eye = inverseTransform(tapeProp.basis, sub(camera.eye, tapeProp.center));
    const ray = inverseTransform(tapeProp.basis, pointerRay(event, canvas.getBoundingClientRect()));
    const bottom = -scene.tv.tapeDimensions[1] * 0.5;
    if (eye[1] >= bottom || ray[1] <= 0) return null;
    const distance = (bottom - eye[1]) / ray[1];
    if (tapeLid.angle && heldTapeLidHit(ray, eye) < distance) return null;
    return add(eye, mul(ray, distance));
  }
  function tapeReelHit(event) {
    const point = tapeReelPoint(event);
    if (!point) return 0;
    const [x, , z] = point,
      [hubX, hubZ, radius] = scene.tapeReel;
    const side = Math.sign(x);
    return Math.hypot(x - side * hubX, z - hubZ) <= radius ? side : 0;
  }
  function updateReelPress(now) {
    if (!reelPress.side) return;
    const held = tapeInspect.state === 'held' && !advent.placing;
    const release = held ? (reelPress.release ?? Infinity) : now;
    const push = smooth(clamp((Math.min(now, release) - reelPress.start) / 70, 0, 1));
    const returnProgress = held ? clamp((now - release) / 155, 0, 1) : 1;
    reelPress.depth = reduced.matches
      ? Number(returnProgress === 0 && release === Infinity)
      : push * (1 - smooth(returnProgress));
    if (returnProgress === 1) reelPress.side = 0;
    else if ((push < 1 || release < Infinity) && !reduced.matches) requestDraw();
  }
  function pressedReelPose(prop, side) {
    const [x, z, , travel] = scene.tapeReel;
    const pivot = [side * x, 0, z];
    // Limited axial play. A rim press tips the reel towards the point of contact.
    const up = unit([-0.06 * reelPress.x * reelPress.depth, 1, -0.06 * reelPress.z * reelPress.depth]);
    const right = unit(cross(up, [0, 0, 1]));
    const forward = cross(right, up);
    const basis = [
      ...transform(prop.basis, right),
      ...transform(prop.basis, up),
      ...transform(prop.basis, forward),
    ];
    const seat = add(pivot, [0, travel * reelPress.depth, 0]);
    return { basis, center: add(prop.center, sub(transform(prop.basis, seat), transform(basis, pivot))) };
  }
  function aimReelPress(event, side, initial = false) {
    const point = tapeReelPoint(event);
    if (!point) return;
    const [x, z, radius] = scene.tapeReel;
    const dx = point[0] - side * x,
      dz = point[2] - z;
    const scale = Math.max(radius, Math.hypot(dx, dz));
    reelPress.x = dx / scale;
    reelPress.z = dz / scale;
    const strength = Math.hypot(reelPress.x, reelPress.z);
    const sector =
      strength < 0.33 ? -1 : Math.floor(((Math.atan2(reelPress.z, reelPress.x) + Math.PI) * 3) / Math.PI) % 6;
    const now = performance.now();
    if (initial) {
      Object.assign(reelPress, { sector, soundX: reelPress.x, soundZ: reelPress.z, soundAt: now });
    } else if (
      sector !== reelPress.sector &&
      now - reelPress.soundAt >= 72 &&
      Math.hypot(reelPress.x - reelPress.soundX, reelPress.z - reelPress.soundZ) >= 0.29
    ) {
      Object.assign(reelPress, { sector, soundX: reelPress.x, soundZ: reelPress.z, soundAt: now });
      if (sector >= 0 && tv.effects !== false && stageVisible && !document.hidden)
        applianceAudio?.reelShift(sector, 0.21 + strength * 0.11);
    }
  }
  function releaseReelPress() {
    if (reelPress.release !== null) return;
    reelPress.release = Math.max(performance.now(), reelPress.start + 65);
    if (tv.effects !== false && stageVisible && !document.hidden) applianceAudio?.reelReturn();
    requestDraw();
  }
  function tapeMechanismHit(event) {
    if (!camera || !tapeProp || tapeInspect.state !== 'held' || advent.placing) return;
    const ray = inverseTransform(tapeProp.basis, pointerRay(event, canvas.getBoundingClientRect()));
    const eye = inverseTransform(tapeProp.basis, sub(camera.eye, tapeProp.center));
    const [width, height, depth] = scene.tv.tapeDimensions;
    const [x, y, z] = scene.tapeReleaseCenter;
    // Keep the real-size actuator easy to press with a mouse or a finger.
    const [halfX, halfY, halfZ] = add(mul(scene.tapeReleaseSize, 0.5), [0.012, 0.024, 0.026]);
    const side = eye[0] < 0 ? -1 : 1;
    const buttonX = x * side;
    if (
      !tapeLid.unlocked &&
      tapeLid.start === null &&
      Math.abs(eye[0]) > x &&
      hitBox(
        ray,
        [buttonX - halfX - 0.008, y - halfY, z - halfZ],
        [buttonX + halfX + 0.008, y + halfY, z + halfZ],
        eye
      ) < Infinity
    )
      return side;
    if (!tapeLid.unlocked) return;
    const pivot = scene.tapeLidPivot;
    const lidHit = heldTapeLidHit(ray, eye);
    const shellHit = hitBox(
      ray,
      [-width * 0.5, -height * 0.5, pivot[2] + 0.02],
      [width * 0.5, height * 0.5, depth * 0.5],
      eye
    );
    if (lidHit < Infinity && lidHit < shellHit) return 'lid';
  }
  function heldTapeLidHit(ray, eye) {
    const [width, height, depth] = scene.tv.tapeDimensions;
    const pivot = scene.tapeLidPivot,
      basis = tapeLidBasis();
    const restEye = add(pivot, inverseTransform(basis, sub(eye, pivot)));
    const restRay = inverseTransform(basis, ray);
    return hitBox(
      restRay,
      [-width * 0.49, -height * 0.49, -depth * 0.51],
      [width * 0.49, height * 0.49, pivot[2] + 0.01],
      restEye
    );
  }
  function pointerHitsHeldTape(event) {
    if (stickerAim(event)) return true;
    if (!tapeLid.angle || !tapeProp) return false;
    const ray = inverseTransform(tapeProp.basis, pointerRay(event, canvas.getBoundingClientRect()));
    const eye = inverseTransform(tapeProp.basis, sub(camera.eye, tapeProp.center));
    return heldTapeLidHit(ray, eye) < Infinity;
  }
  function lidDragTravel() {
    const pivot = scene.tapeLidPivot;
    const [, height, depth] = scene.tv.tapeDimensions;
    const gripAt = (angle) => {
      const y = -height * 0.78,
        z = -depth * 0.035;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const grip = add(pivot, [0, y * c - z * s, y * s + z * c]);
      return project(add(tapeProp.center, transform(tapeProp.basis, grip)));
    };
    const [x0, y0] = gripAt(0),
      [x1, y1] = gripAt(scene.tapeLidOpen);
    const r = canvas.getBoundingClientRect();
    const dx = (x1 - x0) * r.width * 0.5,
      dy = (y0 - y1) * r.height * 0.5;
    const distance = Math.hypot(dx, dy);
    return distance < 8 ? [0, -65] : [dx, dy].map((value) => value * Math.max(1, 65 / distance));
  }
  function playCassetteLid(open) {
    if (tv.effects !== false && stageVisible && !document.hidden) applianceAudio?.cassetteLid(open);
  }
  function finishLidDrag() {
    if (tapeLid.angle < 0.018) {
      tapeLid.angle = tapeLid.target = 0;
      if (drag.lidOpened || drag.lidAngle > 0) {
        tapeLid.unlocked = false;
        playCassetteLid(false);
      }
    }
    setCanvasCursor('grab');
    requestDraw();
  }
  const revealButton = document.querySelector('#sticker-reveal');
  const stickerCut = document.querySelector('#sticker-cut');
  const stickerRotation = document.querySelector('#sticker-rotation');
  const stickerRotate = document.querySelector('#sticker-rotate');
  let stickerRotationDrag = null;
  revealButton.onclick = takeRevealedSticker;
  let cassetteDemo = false;
  const chaletTitle = document.title;
  function setCassetteDemo(active) {
    cassetteDemo = active;
    layout.classList.toggle('examining-vhs', active);
    document.title = active ? 'Démo VHS' : chaletTitle;
    canvas.setAttribute(
      'aria-label',
      active
        ? 'Vue 3D de la cassette VHS.'
        : 'Vue 3D du calendrier. Clique sur la vitre ou appuie sur Entrée pour la tapoter.'
    );
  }
  function tapeHeld() {
    return tapeInspect.state !== 'stored';
  }
  function faceLabels() {
    showLatchGuide = false;
    latchHovered = 0;
    tapeInspect.turn = null;
    tapeInspect.yaw = tapeInspect.pitch = tapeInspect.roll = 0;
    requestDraw();
  }
  const wrapTapeAngle = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  function orientCassette(yaw, pitch, roll = tapeInspect.roll) {
    if (tapeInspect.state !== 'held' || advent.placing?.placed) return;
    showLatchGuide = false;
    latchHovered = 0;
    tapeInspect.turn = null;
    tapeInspect.yaw = wrapTapeAngle(yaw);
    tapeInspect.pitch = wrapTapeAngle(pitch);
    tapeInspect.roll = wrapTapeAngle(roll);
    requestDraw();
  }
  function turnCassetteTo(yaw, pitch) {
    if (tapeInspect.state !== 'held' || advent.placing?.placed) return;
    if (reduced.matches) {
      orientCassette(yaw, pitch, 0);
      return;
    }
    showLatchGuide = false;
    latchHovered = 0;
    const { yaw: fromYaw, pitch: fromPitch, roll } = tapeInspect;
    tapeInspect.turn = {
      start: performance.now(),
      yaw: fromYaw,
      pitch: fromPitch,
      roll,
      toYaw: fromYaw + wrapTapeAngle(yaw - fromYaw),
      toPitch: fromPitch + wrapTapeAngle(pitch - fromPitch),
    };
    requestDraw();
  }
  function inspectCassette(demo = false, keepCamera = false) {
    if (tapeHeld()) return tapeInspect.state !== 'return';
    if (inspecting || cassette.phase !== 'empty') {
      sayAdvent(chaletMessage('inspect-unavailable'));
      return false;
    }
    if (!keepCamera) {
      az = clamp(az, -0.45, 0.45);
      el = clamp(el, -0.13, 0.22);
      zoom = Math.min(zoom, 1);
    }
    tapeInspect.zoom = 1.26;
    tapeInspect.workspace = false;
    if (demo && !advent.placing) setCassetteDemo(true);
    tapeInspect.state = cassetteDemo ? 'held' : 'lift';
    tapeInspect.start = performance.now();
    faceLabels();
    shadowDirty = true;
    requestDraw();
    return true;
  }
  function returnTapeToShelf() {
    if (tapeInspect.state !== 'held') return;
    if (advent.placing?.placed) return;
    advent.placing = null;
    tapeInspect.insertDay = 0;
    showLatchGuide = false;
    latchHovered = 0;
    returnAfterClose = false;
    tapeInspect.turn = null;
    Object.assign(tapeLid, {
      angle: 0,
      from: 0,
      target: 0,
      start: null,
      unlocked: false,
      pressStart: null,
      press: 0,
      pressSide: 1,
    });
    if (cassetteDemo) {
      setCassetteDemo(false);
      tapeInspect.state = 'stored';
      tapeProp = null;
      shadowDirty = true;
      requestDraw();
      return;
    }
    tapeInspect.from = tapeProp;
    tapeInspect.state = 'return';
    tapeInspect.start = performance.now();
    requestDraw();
  }
  function finishCassetteInspection() {
    if (tapeInspect.state !== 'held' || advent.placing?.placed) return;
    if (advent.placing) {
      openAdventDay(0);
      return;
    }
    if (tapeLid.target) {
      returnAfterClose = true;
      moveTapeLid();
    } else if (tapeLid.start !== null) {
      returnAfterClose = true;
    } else returnTapeToShelf();
  }
  function insertHeldTape() {
    if (
      tv.power === 'off' ||
      tapeInspect.state !== 'held' ||
      !tapeInspect.insertDay ||
      advent.placing ||
      cassette.phase !== 'empty'
    )
      return;
    openTVAudio();
    if (tapeLid.target) moveTapeLid();
    tapeInspect.turn = null;
    showLatchGuide = false;
    latchHovered = 0;
    tapeInspect.from = tapeProp;
    tapeInspect.state = 'insert';
    tapeInspect.start = performance.now();
    bringOutRemoteForLoading();
    requestDraw();
  }
  function insertionBasis(basis, t) {
    // Extract the rotation axis from the largest diagonal to handle half turns.
    if (t === 0) return basis;
    if (t === 1) return identityBasis;
    const trace = basis[0] + basis[4] + basis[8];
    const skew = [basis[5] - basis[7], basis[6] - basis[2], basis[1] - basis[3]];
    const diagonal = [basis[0], basis[4], basis[8]];
    const i = diagonal.indexOf(Math.max(...diagonal)),
      j = (i + 1) % 3,
      k = (i + 2) % 3;
    const axis = trace > -0.8 ? skew : [0, 0, 0];
    if (trace <= -0.8) {
      axis[i] = 1 + diagonal[i] - diagonal[j] - diagonal[k];
      axis[j] = basis[3 * i + j] + basis[3 * j + i];
      axis[k] = basis[3 * i + k] + basis[3 * k + i];
      if (dot(axis, skew) < 0) for (let n = 0; n < 3; n++) axis[n] = -axis[n];
    }
    const angle = Math.acos(clamp((trace - 1) * 0.5, -1, 1)) * (1 - t);
    if (angle < 1e-6) return yawBasis(0);
    const n = unit(axis),
      c = Math.cos(angle),
      s = Math.sin(angle);
    return [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].flatMap((v) => add(add(mul(v, c), mul(cross(n, v), s)), mul(n, dot(n, v) * (1 - c))));
  }
  function viewBasis(yaw, pitch, roll = 0) {
    const [r, u, f] = [camera.right, camera.up, camera.forward];
    const x = add(mul(r, Math.cos(yaw)), mul(f, Math.sin(yaw)));
    const normal = add(
      mul(add(mul(r, -Math.sin(yaw)), mul(f, Math.cos(yaw))), -Math.cos(pitch)),
      mul(u, Math.sin(pitch))
    );
    if (!roll) return [...x, ...normal, ...cross(x, normal)];
    const c = Math.cos(roll),
      s = Math.sin(roll);
    const rollVector = (v) => {
      const a = dot(v, r),
        b = dot(v, u),
        depth = dot(v, f);
      return add(add(mul(r, a * c - b * s), mul(u, a * s + b * c)), mul(f, depth));
    };
    return [x, normal, cross(x, normal)].flatMap(rollVector);
  }
  function screenWorld(x, y, depth) {
    const r = canvas.getBoundingClientRect();
    return add(
      camera.eye,
      add(
        mul(camera.forward, depth),
        add(
          mul(camera.right, (((2 * (x - r.left)) / r.width - 1) * depth) / camera.mag[0]),
          mul(camera.up, ((1 - (2 * (y - r.top)) / r.height) * depth) / camera.mag[1])
        )
      )
    );
  }
  function startStickerReveal(day) {
    if (inspecting || tapeHeld()) return;
    tuckRemoteForDrawer();
    const [x, y] = scene.drawers[day];
    advent.reveal = { day, start: performance.now(), origin: [x, y - 0.244, drawers[day].distance - 0.095] };
    requestDraw();
  }
  function takeRevealedSticker(event) {
    const reveal = advent.reveal;
    if (!reveal || reveal.retract || reveal.returning !== undefined) return;
    reveal.returning = performance.now();
    reveal.keyboard = event?.detail === 0;
    requestDraw();
  }
  const {
    stickerWorkspacePose,
    floatingStickerPose,
    carriedStickerPose,
    blendCarriedSticker,
    stickerScreenBounds,
    stickerReturnMotion,
    stickerReturnPause,
    drawerLipClearance,
    drawerStickerReturnPose,
  } = createStickerWorkspace({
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
    readCamera: () => camera,
    readTapePose: () => tapeProp,
  });
  function returnStickerToDrawer(day, next, then) {
    dismissAdventNotice('sticker-placement');
    const now = performance.now();
    const existing = advent.reveal;
    const [x, y] = scene.drawers[day];
    const origin = existing?.origin ?? [x, y - 0.244, drawers[day].distance - 0.095];
    const from = stickerModels.find((sticker) => sticker.day === day) ?? {
      ...stickerWorkspacePose(canvas.getBoundingClientRect()),
      basis: viewBasis(0, 0.06),
    };
    const focus = existing ? stickerRevealFocus(existing, now) : 0;
    advent.reveal = {
      day,
      origin,
      start: existing?.start ?? now,
      retract: { next, then, start: now, from, focus },
    };
    advent.placing = null;
    advent.awaitingTape = null;
    if (tapeInspect.state === 'held') finishCassetteInspection();
    requestDraw();
  }
  let drawerCameraTransfer = null;
  function drawerCameraPose(now) {
    const move = drawerCameraTransfer;
    if (move) {
      const t = reduced.matches ? 1 : segment(now - move.start, 0, 780);
      return {
        point: blendPoint(move.from.point, move.point, t),
        focus: lerp(move.from.focus, move.focus, t),
      };
    }
    const reveal = advent.reveal;
    if (!reveal) return null;
    return { point: add(reveal.origin, [0, 0.34, 0.51]), focus: stickerRevealFocus(reveal, now) };
  }
  function retargetDrawerCamera(day) {
    const move = drawerCameraTransfer;
    if (move?.day === day || (!move && (!day || day === advent.open || !advent.reveal))) return;
    const now = performance.now();
    const from = drawerCameraPose(now);
    if (!from) return;
    const [x, y] = day ? scene.drawers[day] : from.point;
    const point = day ? [x, y + 0.096, 0.84 + 0.415] : from.point;
    drawerCameraTransfer = { day, start: now, from, point, focus: day ? 1 : 0 };
    if (day) tuckRemoteForDrawer();
    requestDraw();
  }
  const drawerCameraDuration = 780;
  function updateDrawerCamera(now) {
    const move = drawerCameraTransfer;
    if (!move) return;
    if (!reduced.matches && now - move.start < drawerCameraDuration) {
      requestDraw();
      return;
    }
    if (!move.day) drawerCameraTransfer = null;
    else if (advent.reveal?.day === move.day && !advent.reveal.retract) {
      advent.reveal.cameraFocused = true;
      drawerCameraTransfer = null;
    }
  }
  function stickerRevealFocus(reveal, now) {
    if (reveal.retract) {
      return reduced.matches
        ? 0
        : reveal.retract.focus * (1 - segment(now - reveal.retract.start, 0, stickerReturnMotion));
    }
    if (reveal.returning !== undefined)
      return reduced.matches ? 0 : 1 - segment(now - reveal.returning, 0, 500);
    return reduced.matches || reveal.cameraFocused ? 1 : segment(now - reveal.start, 0, 540);
  }
  function showStickerReveal(now, rect) {
    const reveal = advent.reveal;
    revealButton.hidden = true;
    if (!reveal) return;
    if (reveal.retract) {
      const { from, next, then, start } = reveal.retract;
      const elapsed = now - start;
      if (reduced.matches || elapsed >= stickerReturnMotion + stickerReturnPause) {
        advent.reveal = null;
        openAdventDay(next, then);
      } else {
        reveal.retract.seated = elapsed >= stickerReturnMotion;
        if (!reveal.retract.seated) {
          const progress = clamp(elapsed / stickerReturnMotion, 0, 1);
          stickerModels.push({ day: reveal.day, ...drawerStickerReturnPose(from, reveal.origin, progress) });
        }
        requestDraw();
      }
      return;
    }
    const returning = reveal.returning !== undefined;
    const elapsed = reduced.matches ? 1200 : (reveal.returning ?? now) - reveal.start;
    const lift = segment(elapsed, 60, 465);
    const across = segment(elapsed, 465, 780);
    const spin = segment(elapsed, 365, 1060);
    const float = reduced.matches ? 0 : segment(elapsed, 180, 660);
    const phase = elapsed / 395;
    const lip = drawerLipClearance(reveal.origin);
    const center = add(blendPoint(reveal.origin, [lip[0], lip[1], reveal.origin[2]], lift), [
      0.027 * float * Math.sin(phase * 0.78),
      0.14 * across + 0.02 * float * Math.sin(phase),
      1.03 * across,
    ]);
    const sticker = {
      day: reveal.day,
      center,
      basis: viewingBasis(
        identityBasis,
        viewBasis(
          2 * Math.PI * spin + 0.12 * float * Math.sin(phase * 0.7),
          0.2 * (1 - spin) + 0.09 * float * Math.sin(phase * 0.91)
        ),
        segment(elapsed, 250, 415)
      ),
      scale: lerp(1.65, 2.18, across),
    };
    if (returning) {
      const progress = reduced.matches ? 1 : segment(now - reveal.returning, 0, 500);
      if (progress === 1) {
        attachAdventSticker(reveal.day, reveal.keyboard);
        return;
      }
      const home = stickerWorkspacePose(rect);
      sticker.center = blendPoint(sticker.center, home.center, progress);
      sticker.scale = lerp(sticker.scale, home.scale, progress);
      stickerModels.push(sticker);
      requestDraw();
      return;
    }
    stickerModels.push(sticker);
    const { x, y, width } = stickerScreenBounds(sticker);
    revealButton.hidden = elapsed < 1060;
    revealButton.style.left = x + 'px';
    revealButton.style.top = y + 'px';
    revealButton.style.width = revealButton.style.height = width + 'px';
    if (elapsed < 1060) requestDraw();
  }

  function updateForeground(now) {
    updateReelPress(now);
    if (tapeInspect.turn) {
      const turn = tapeInspect.turn;
      const progress = reduced.matches ? 1 : clamp((now - turn.start) / 300, 0, 1);
      const travel = smooth(progress);
      tapeInspect.yaw = lerp(turn.yaw, turn.toYaw, travel);
      tapeInspect.pitch = lerp(turn.pitch, turn.toPitch, travel);
      tapeInspect.roll = lerp(turn.roll, 0, travel);
      if (progress < 1) requestDraw();
      else tapeInspect.turn = null;
    }
    if (tapeLid.pressStart !== null) {
      const [, inward, hold, released] = scene.tapeReleaseKeyframes;
      const elapsed = reduced.matches ? released : Math.max(0, now - tapeLid.pressStart);
      tapeLid.press =
        smooth(clamp(elapsed / inward, 0, 1)) *
        (1 - smooth(clamp((elapsed - hold) / (released - hold), 0, 1)));
      if (elapsed < released) requestDraw();
      else tapeLid.pressStart = null;
    }
    if (tapeLid.start !== null) {
      const progress = reduced.matches
        ? 1
        : clamp((now - tapeLid.start) / (scene.tapeLidDuration * 1000), 0, 1);
      tapeLid.angle = lerp(tapeLid.from, tapeLid.target, progress * progress * (3 - 2 * progress));
      if (progress < 1) requestDraw();
      else {
        tapeLid.start = null;
        playCassetteLid(Boolean(tapeLid.target));
        if (!tapeLid.target && returnAfterClose) returnTapeToShelf();
      }
    }
    tapeRepair.updateTapeRepair(now, { camera, stageVisible, applianceAudio });
    const p = advent.placing;
    tapeInsertHint.hidden = tv.power === 'off' || !tapeInspect.insertDay || tapeInspect.state !== 'held';
    const pull = add(scene.shelfTape, [0, 0, 2.22]);
    const shelfBasis = yawBasis(scene.shelfYaw);
    const r = canvas.getBoundingClientRect();
    const aspect = r.width / Math.max(1, r.height);
    const focusDepth = Math.max(4.05, 3.8 / aspect) / Math.min(tapeInspect.zoom, maxTapeZoom(aspect));
    const workspace = tapeInspect.workspace;
    const workspaceDepth = Math.max(focusDepth * 1.1, (camera.mag[0] * scene.tv.tapeDimensions[0]) / 1.53);
    const portraitWorkspace = workspace && aspect < 0.78;
    const focus = screenWorld(
      r.left + r.width * (workspace && !portraitWorkspace ? 0.59 : 0.5),
      r.top + r.height * (portraitWorkspace ? 0.39 : 0.48),
      workspace ? workspaceDepth : focusDepth
    );
    const duration = tapeInspect.state === 'insert' && tapeInspect.shelfDrop ? 320 : 970;
    const t = reduced.matches ? 1 : clamp((now - tapeInspect.start) / duration, 0, 1);
    const heldBasis = viewBasis(tapeInspect.yaw, tapeInspect.pitch, tapeInspect.roll);
    if (tapeInspect.state === 'lift') {
      const travel = segment(t, 0, 0.4),
        present = segment(t, 0.4, 1);
      tapeProp = {
        center: t < 0.4 ? blendPoint(scene.shelfTape, pull, travel) : blendPoint(pull, focus, present),
        basis: viewingBasis(shelfBasis, heldBasis, present),
      };
      if (t === 1) tapeInspect.state = 'held';
    } else if (tapeInspect.state === 'insert' && tv.power === 'off') {
      tapeInspect.state = 'held';
      tapeInspect.shelfDrop = false;
      returnTapeToShelf();
    } else if (tapeInspect.state === 'insert') {
      const outside = add(tapeOrigin, [0, 0, tapeOutside]);
      const approach = add(outside, [0, 0, 0.65]);
      const align = segment(t, 0, 0.67);
      if (tapeInspect.shelfDrop) {
        const from = tapeInspect.from;
        const front = shelfCassetteFront();
        const pullClear = [from.center[0], from.center[1], front];
        const inFront = [0, scene.tv.slot[0], front];
        tapeProp = {
          center:
            t < 0.22
              ? blendPoint(from.center, pullClear, segment(t, 0, 0.22))
              : t < 0.67
                ? blendPoint(pullClear, inFront, segment(t, 0.22, 0.67))
                : blendPoint(inFront, outside, segment(t, 0.67, 1)),
          basis: insertionBasis(from.basis, segment(t, 0.22, 0.67)),
        };
      } else {
        tapeProp = {
          center:
            t < 0.67
              ? blendPoint(tapeInspect.from.center, approach, align)
              : blendPoint(approach, outside, segment(t, 0.67, 1)),
          basis: insertionBasis(tapeInspect.from.basis, align),
        };
      }
      if (t === 1 && tapeLid.start === null) {
        const day = tapeInspect.insertDay;
        const fromGrip = Boolean(tapeInspect.shelfDrop);
        tapeInspect.shelfDrop = false;
        tapeInspect.insertDay = 0;
        tapeInspect.state = 'stored';
        tapeInspect.workspace = false;
        tapeProp = null;
        shadowDirty = true;
        const clock = Date.now();
        startCassette('load', clock, day, fromGrip);
        updateCassettePose(clock);
      }
      requestDraw();
    } else if (tapeInspect.state === 'return') {
      const retract = segment(t, 0, 0.6),
        seat = segment(t, 0.6, 1);
      const clear = tapeInspect.shelfReturn
        ? [scene.shelfTape[0], scene.shelfTape[1], tapeInspect.from.center[2]]
        : pull;
      tapeProp = {
        center:
          t < 0.6
            ? blendPoint(tapeInspect.from.center, clear, retract)
            : blendPoint(clear, scene.shelfTape, seat),
        basis: viewingBasis(tapeInspect.from.basis, shelfBasis, retract),
      };
      if (t === 1) {
        tapeInspect.state = 'stored';
        tapeInspect.workspace = false;
        tapeInspect.shelfReturn = false;
        tapeProp = null;
        if (tv.effects !== false && stageVisible && !document.hidden) applianceAudio?.shelfContact(true);
        shadowDirty = true;
        requestDraw();
      }
    } else if (tapeInspect.state === 'held') tapeProp = { center: focus, basis: heldBasis };
    tapeLatchGuide.hidden =
      !(showLatchGuide || latchHovered) ||
      !tapeProp ||
      tapeInspect.state !== 'held' ||
      !!tapeInspect.turn ||
      !!p;
    tapeLatchGuide.classList.toggle('hovered', latchHovered);
    if (!tapeLatchGuide.hidden) {
      const [buttonX, buttonY, buttonZ] = scene.tapeReleaseCenter;
      const local = [buttonX * (latchHovered || guidedLatchSide), buttonY, buttonZ];
      const [x, y] = project(add(tapeProp.center, transform(tapeProp.basis, local)));
      tapeLatchGuide.style.left = 50 + 50 * x + '%';
      tapeLatchGuide.style.top = 50 - 50 * y + '%';
    }
    stickerModels = [];
    hoverShadow = null;
    showStickerReveal(now, r);
    stickerCut.hidden = true;
    let showStickerRotation = false;
    if (advent.awaitingTape)
      stickerModels.push({
        day: advent.awaitingTape.day,
        ...stickerWorkspacePose(r),
        basis: viewBasis(0, 0.06),
      });
    if (p && tapeProp) {
      const home = stickerWorkspacePose(r);
      let sticker = { day: p.day, ...floatingStickerPose(r, now, p.pointer) };
      if (p.placed !== undefined) {
        const contact = stickerTapePose(tapeProp, p.aim);
        const elapsed = reduced.matches ? 230 : now - p.placed;
        const ratio = segment(elapsed, 0, 230);
        sticker = {
          day: p.day,
          applied: true,
          center: blendPoint(p.dropFrom?.center ?? home.center, contact.center, segment(elapsed, 35, 230)),
          basis: viewingBasis(p.dropFrom?.basis ?? sticker.basis, contact.basis, segment(elapsed, 0, 155)),
          scale: lerp(p.dropFrom?.scale ?? home.scale, contact.scale, ratio),
        };
        if (ratio === 1) {
          finishStickerPlacement();
          sticker = null;
        } else requestDraw();
      } else if (p.rejected) {
        const elapsed = now - p.rejected.start;
        const travel = reduced.matches ? 1 : segment(elapsed, 230, 630);
        sticker.center = blendPoint(p.rejected.from.center, home.center, travel);
        sticker.scale = lerp(p.rejected.from.scale, home.scale, travel);
        if (!reduced.matches && elapsed < 230) {
          const cut = Math.sin(Math.PI * clamp(elapsed / 230, 0, 1));
          sticker.basis = viewBasis(0.42 * cut, 0.16, p.angle ?? 0);
          sticker.split = 0.027 * cut;
          const { x, y, width } = stickerScreenBounds(sticker);
          stickerCut.hidden = false;
          stickerCut.style.left = x + 'px';
          stickerCut.style.top = y + 'px';
          stickerCut.style.height = width * 0.65 + 'px';
        }
        if (travel === 1) p.rejected = null;
        else requestDraw();
      } else if (p.pointer) {
        const [clientX, clientY] = p.pointer;
        const target = stickerAim({ clientX, clientY });
        const preview = carriedStickerPose(clientX, clientY, target);
        p.dragPreview = blendCarriedSticker(p, clientX, clientY, now, preview);
        Object.assign(sticker, p.dragPreview);
        const aim = preview.aim;
        if (aim) {
          const offset = [aim[0] + 0.035, aim[1] + 0.055, aim[2]];
          const point = stickerTapePoint(offset);
          const radius = preview.scale * scene.stickerSize[0] * 0.78;
          hoverShadow = [...add(tapeOrigin, point), radius];
        }
      }
      if (sticker && tapeInspect.state === 'held' && !p.pointer && !p.rejected && p.placed === undefined) {
        const { x, y, width } = stickerScreenBounds(home);
        const radius = width * 0.5 + 16;
        const angle = p.angle ?? 0;
        showStickerRotation = true;
        stickerRotation.style.left = x + 'px';
        stickerRotation.style.top = y + 'px';
        stickerRotation.style.setProperty('--rotation-diameter', 2 * radius + 'px');
        // Keep the touch control clear of the remote at the bottom of the scene.
        const sideHandle = r.width < r.height * 0.78;
        stickerRotation.style.setProperty(
          '--handle-x',
          (sideHandle ? radius : radius * Math.sin(angle)) + 'px'
        );
        stickerRotation.style.setProperty('--handle-y', (sideHandle ? 0 : radius * Math.cos(angle)) + 'px');
      }
      const aim = p.placed !== undefined ? p.aim : sticker?.aim;
      const placement = aim && stickerPlacement(aim, p.day);
      const fold =
        placement?.clip && placement.parts.every(stickerPartFits) && !stickerSpaceOccupied(aim, p.day);
      if (sticker?.split) {
        stickerModels.push({ ...sticker, side: -1 }, { ...sticker, side: 1 });
      } else if (sticker && fold) {
        const progress = reduced.matches
          ? 1
          : p.placed !== undefined
            ? lerp(p.dropFold ?? 0, 1, segment(now - p.placed, 45, 210))
            : p.previewTransition
              ? segment(now - p.previewTransition.start, 55, 185)
              : 1;
        if (p.pointer) p.previewFold = progress;
        stickerModels.push(...stickerPieces(sticker, placement.clip, progress));
      } else if (sticker) {
        if (p.pointer) p.previewFold = 0;
        stickerModels.push(sticker);
      }
    }
    stickerRotation.hidden = !showStickerRotation;
    const tape =
      tapeProp ??
      (cassettePose.visible
        ? {
            center: add(tapeOrigin, [cassettePose.x || 0, cassettePose.y, cassettePose.z]),
            basis: yawBasis(cassettePose.yaw || 0),
          }
        : cassette.phase === 'empty' && !inspecting
          ? { center: scene.shelfTape, basis: shelfBasis }
          : null);
    if (tape) {
      for (const [day, seat] of advent.marks) {
        const sticker = { day, applied: true, onShell: true, ...stickerTapePose(tape, seat) };
        const clip = stickerPlacement(seat, day)?.clip;
        stickerModels.push(...(clip ? stickerPieces(sticker, clip) : [sticker]));
      }
    }
    if (['lift', 'return'].includes(tapeInspect.state)) requestDraw();
  }
  function stickerAim(event) {
    if (!tapeProp || tapeInspect.state !== 'held') return null;
    const eye = inverseTransform(tapeProp.basis, sub(camera.eye, tapeProp.center));
    const ray = inverseTransform(tapeProp.basis, pointerRay(event, canvas.getBoundingClientRect()));
    const half = scene.tv.tapeDimensions.map((n) => n * 0.5);
    let depth = Infinity,
      seat = null;
    for (const [name, face] of Object.entries(tapeStickerFaces)) {
      const { axis, sign, u, v } = face;
      if (ray[axis] * sign >= -0.001) continue;
      const t = (half[axis] * sign - eye[axis]) / ray[axis];
      if (t <= 0 || t >= depth) continue;
      const x = eye[u] + t * ray[u],
        y = eye[v] + t * ray[v];
      if (Math.abs(x) > half[u] || Math.abs(y) > half[v]) continue;
      depth = t;
      seat = name === 'top' ? [x, y] : [x, y, name];
    }
    return seat;
  }
  function focusPlaybackScreen() {
    drawerCameraTransfer = null;
    screenApproach = {
      start: performance.now(),
      az,
      el,
      zoom,
      from: screenCloseup,
      toAz: 0,
      toEl: 0,
      toZoom: zoom,
      toCloseup: 1,
      duration: 1050,
    };
    requestDraw();
  }
  function restoreCameraAfterEject() {
    if (!screenCloseup && !screenApproach && zoom <= initial.zoom) return;
    if (inspecting) inspectTV(false, true);
    screenApproach = {
      start: performance.now(),
      az,
      el,
      zoom,
      from: screenCloseup,
      toAz: initial.az,
      toEl: initial.el,
      toZoom: initial.zoom,
      toCloseup: 0,
      duration: 850,
    };
    requestDraw();
  }
  function updatePlaybackCamera(now) {
    if (!screenApproach) return;
    const move = screenApproach;
    const t = reduced.matches ? 1 : smooth(clamp((now - move.start) / move.duration, 0, 1));
    az = t === 1 ? move.toAz : move.az + wrapTapeAngle(move.toAz - move.az) * t;
    el = lerp(move.el, move.toEl, t);
    zoom = lerp(move.zoom, move.toZoom, t);
    screenCloseup = lerp(move.from, move.toCloseup, t);
    if (t === 1) screenApproach = null;
    else requestDraw();
  }
  function makeCamera(baseView = false, distanceScale = 1, requestedZoom = zoom) {
    return cameraPose({
      baseView,
      distanceScale,
      requestedZoom,
      initial,
      az,
      el,
      inspecting,
      canvas,
      room: baseView ? 0 : remoteFraming.room,
      scene,
      chaletMinZoom,
      screenFocusZoom,
      screenCloseup,
      parallax,
      drawerCameraPose,
      chaletMinPitch,
      cassetteDemo: !baseView && cassetteDemo,
      tapeHeld,
    });
  }
  function project(point, view = camera) {
    const x = point[0] - view.eye[0];
    const y = point[1] - view.eye[1];
    const z = point[2] - view.eye[2];
    const depth = x * view.forward[0] + y * view.forward[1] + z * view.forward[2];
    const horizontal = x * view.right[0] + y * view.right[1] + z * view.right[2];
    const vertical = x * view.up[0] + y * view.up[1] + z * view.up[2];
    return [(horizontal * view.mag[0]) / depth, (vertical * view.mag[1]) / depth, depth];
  }
  const screenOutlineWorld = scene.tv.screenOutline.map(([u, v]) => {
    const [width, height, y, z] = scene.tv.screen;
    return [(u * width) / 2, y + (v * height) / 2, z - 0.092 * u * u - 0.073 * v * v];
  });
  let screenOutlineView,
    screenOutlineEye,
    screenOutlineProjection;
  function projectScreenOutline() {
    // Le placement de la télécommande et la vidéo partagent le même contour.
    // Un décalage de la caméra en mode tablette invalide ce calcul.
    if (screenOutlineView !== camera || screenOutlineEye !== camera.eye) {
      screenOutlineView = camera;
      screenOutlineEye = camera.eye;
      screenOutlineProjection = screenOutlineWorld.map((point) => project(point));
    }
    return screenOutlineProjection;
  }
  const { moonOccluders, roofOccluders, skyStars, skyRay, projectSky, moonShadows } = createSky({
    scene,
    initial,
    stars,
    project,
  });
  function wandSnowPlacement(width, height, view) {
    const chalet = moonShadows(width, height, view, [...moonOccluders.slice(0, 2), ...roofOccluders]);
    const left = Math.min(width, ...chalet.map((rect) => rect[0]));
    const right = Math.max(0, ...chalet.map((rect) => rect[2]));
    // Reserve room for the tilted wand and its spark throughout the fall.
    const margin = 18,
      edge = 8;
    const sideSpaces = [left - margin - edge, width - right - margin - edge];
    const preferredWidth = clamp(width * 0.11, 112, 158);
    const side = sideSpaces[1] >= preferredWidth || sideSpaces[1] >= sideSpaces[0] ? 1 : 0;
    const size = Math.min(preferredWidth, sideSpaces[side]);
    if (size < 44) return null;
    const baseY = Math.max(0, ...chalet.map((rect) => rect[3]));
    const bottom = clamp(height - baseY - 34, 9, Math.max(9, height - 70));
    return [side === 1 ? right + margin : left - margin - size, size, bottom];
  }
  function cameraWithWandClearance(view, width, height) {
    if (inspecting || screenCloseup || drawerCameraPose(performance.now()) || zoom > initial.zoom + 0.08)
      return view;
    if (wandSnowPlacement(width, height, view)) return view;
    // Leave room for the falling wand beside the roof in portrait framing.
    return makeCamera(false, width < 360 ? 1.78 : 1.54);
  }
  function updateWandSnowPlacement(width, height) {
    if (tapeRepairWand.hidden) return;
    const placement = wandSnowPlacement(width, height, camera);
    if (!placement) {
      tapeRepairWand.removeAttribute('data-on-snow');
      return;
    }
    const [left, wandWidth, bottom] = placement;
    tapeRepairWand.style.setProperty('--wand-snow-left', left.toFixed(2) + 'px');
    tapeRepairWand.style.setProperty('--wand-fit-width', wandWidth.toFixed(2) + 'px');
    tapeRepairWand.style.setProperty('--wand-snow-bottom', bottom.toFixed(2) + 'px');
    tapeRepairWand.setAttribute('data-on-snow', '');
  }
  const snowSignature = document.querySelector('#chalet-snow-signature');
  const snowSignatureTexture = texture(1, 1, gl.LINEAR);
  const signatureImage = snowSignature.querySelector?.('img');
  let snowSignatureReady = false,
    snowSignatureHovered = false,
    snowSignatureUV;
  if (signatureImage) {
    signatureLoading = true;
    const finishSnowSignature = () => {
      if (signatureImage.naturalWidth) {
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, snowSignatureTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, signatureImage);
        gl.activeTexture(gl.TEXTURE0);
        snowSignatureReady = true;
      }
      signatureLoading = false;
      requestDraw();
    };
    if (signatureImage.complete) finishSnowSignature();
    else {
      signatureImage.addEventListener('load', finishSnowSignature, { once: true });
      signatureImage.addEventListener('error', finishSnowSignature, { once: true });
    }
  }
  for (const [type, hover] of [
    ['pointerenter', true],
    ['pointerleave', false],
  ]) {
    snowSignature.addEventListener(type, () => {
      snowSignatureHovered = hover;
      requestDraw();
    });
  }
  function placeSnowObject(element, corners, width, height, surfaceWidth, surfaceHeight) {
    const points = corners.map((point) => project(point));
    const offscreen = [0, 1].some((axis) => points.every((p) => p[axis] < -1) || points.every((p) => p[axis] > 1));
    const hidden = offscreen || points.some(([, , depth]) => depth <= 0);
    if (element.hidden !== hidden) element.hidden = hidden;
    if (hidden) return;
    const [[x0, y0, d0], [x1, y1, d1], [x2, y2, d2]] = points.map(([x, y, d]) => [
      ((1 + x) * width) / 2,
      ((1 - y) * height) / 2,
      d,
    ]);
    const horizontal = d1 / d0,
      vertical = d2 / d0;
    const projection = `matrix3d(${(x1 * horizontal - x0) / surfaceWidth},${(y1 * horizontal - y0) / surfaceWidth},0,${(horizontal - 1) / surfaceWidth},${(x2 * vertical - x0) / surfaceHeight},${(y2 * vertical - y0) / surfaceHeight},0,${(vertical - 1) / surfaceHeight},0,0,1,0,${x0},${y0},0,1)`;
    if (snowTransforms.get(element) !== projection) {
      snowTransforms.set(element, projection);
      element.style.transform = projection;
    }
  }
  const snowTransforms = new WeakMap();
  const snowPlacements = [
    [
      [-3.8302, 0.17, 2.2157],
      [-2.6861, 0.17, 2.0695],
      [-3.6239, 0.17, 3.0605],
      [-2.4798, 0.17, 2.9143],
    ],
    [
      [-6.2503, 0.035, 0.1277],
      [-4.8249, 0.035, -0.0407],
      [-6.0651, 0.035, 0.9807],
      [-4.6397, 0.035, 0.8123],
    ],
  ].map((corners) => {
    const [[x, , z], [right, , far], [left, , near]] = corners;
    const a = right - x,
      b = far - z,
      c = left - x,
      d = near - z;
    const det = a * d - b * c;
    const uv = [
      [d, -c, c * z - d * x],
      [-b, a, b * x - a * z],
    ].map((axis) => axis.map((value) => value / det));
    return { corners, uv };
  });
  function updateSnowCredits(width, height) {
    const placement = snowPlacements[width / height < 1.15 ? 0 : 1];
    snowSignatureUV = placement.uv;
    if (inspecting || cassetteDemo) snowSignature.hidden = true;
    else placeSnowObject(snowSignature, placement.corners, width, height, 180, 61);
    if (creditSheet.animating || creditDialog.open || inspecting || cassetteDemo) creditMail.hidden = true;
    else placeSnowObject(creditMail, creditCorners, width, height, 100, 64);
  }
  function findMoonPosition(width, height) {
    const front = makeCamera('front');
    const initialView = makeCamera(true);
    const views = [front, initialView].map((view) => ({
      view,
      shadows: moonShadows(width, height, view),
      roof: moonShadows(width, height, view, roofOccluders),
    }));
    const preferredSize = width <= 650 ? clamp(width * 0.13, 48, 67) : clamp(width * 0.06, 42, 94);
    const preferredY = height * 0.2;
    for (const size of [preferredSize, preferredSize * 0.8, preferredSize * 0.64, preferredSize * 0.5]) {
      const margin = size * 0.5 + 9;
      let best = null,
        score = Infinity;
      const columns = Math.max(36, Math.ceil(width / 14));
      for (let row = 0; row <= 16; row++) {
        const y = lerp(margin, height * 0.39, row / 16);
        for (let column = 0; column <= columns; column++) {
          const x = lerp(margin, width - margin, column / columns);
          const direction = skyRay(x, y, width, height, front);
          let roofDistance = 0;
          const visible = views.every(({ view, shadows, roof }) => {
            const point = projectSky(direction, width, height, view);
            if (!point) return false;
            const [px, py] = point;
            if (
              px < margin - 1e-6 ||
              px > width - margin + 1e-6 ||
              py < margin - 1e-6 ||
              py > height - margin + 1e-6 ||
              shadows.some(
                ([x0, y0, x1, y1]) =>
                  px + margin > x0 && px - margin < x1 && py + margin > y0 && py - margin < y1
              )
            )
              return false;
            const distance = Math.min(
              ...roof.map(([x0, y0, x1, y1]) =>
                Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(y0 - py, 0, py - y1))
              )
            );
            roofDistance += distance;
            return true;
          });
          if (!visible) continue;
          const sidePenalty = x > width * 0.5 ? 0.1 : 0;
          const cost =
            roofDistance / (views.length * height) + (Math.abs(y - preferredY) / height) * 0.75 + sidePenalty;
          if (cost < score) {
            best = [x, y, size];
            score = cost;
          }
        }
      }
      if (best) return best;
    }
    return null;
  }
  let moonStyle = '',
    skySize = '',
    skyView = '',
    starView = '',
    moonAnchor = null;
  function updateSky(width, height) {
    if (inspecting || cassetteDemo) return;
    const sizeKey = width + ':' + height;
    if (sizeKey !== skySize) {
      skySize = sizeKey;
      const position = findMoonPosition(width, height);
      moonAnchor = position && {
        direction: skyRay(position[0], position[1], width, height, makeCamera('front')),
        size: position[2],
      };
    }
    const attitude = [sizeKey, ...camera.forward.map((n) => n.toFixed(6))].join(':');
    if (attitude !== starView) {
      starView = attitude;
      for (const entry of skyStars) {
        const { star, direction } = entry;
        const point = projectSky(direction, width, height, camera);
        const visible = Boolean(
          point && point[0] > -12 && point[0] < width + 12 && point[1] > -12 && point[1] < height + 12
        );
        if (visible !== entry.visible) {
          entry.visible = visible;
          star.setAttribute('visibility', visible ? 'visible' : 'hidden');
        }
        if (!visible) continue;
        const x = Math.round((point[0] * 12800) / width) / 10;
        const y = Math.round((point[1] * 6500) / height) / 10;
        if (x !== entry.x) star.setAttribute('cx', (entry.x = x));
        if (y !== entry.y) star.setAttribute('cy', (entry.y = y));
      }
    }
    // La lune doit aussi tenir compte du déplacement de la caméra par rapport au chalet.
    const view = [attitude, ...camera.eye.map((n) => n.toFixed(6))].join(':');
    if (view === skyView) return;
    skyView = view;
    const point = moonAnchor && projectSky(moonAnchor.direction, width, height, camera);
    const size = moonAnchor?.size ?? 0;
    const radius = size * 0.5;
    const position =
      point &&
      point[0] > -radius &&
      point[0] < width + radius &&
      point[1] > -radius &&
      point[1] < height + radius
        ? [...point, size]
        : null;
    skyMoonAction.hidden =
      !position ||
      moonShadows(width, height, camera).some(
        ([left, top, right, bottom]) =>
          point[0] >= left && point[0] <= right && point[1] >= top && point[1] <= bottom
      );
    const style = position?.map(Math.round).join(',') ?? '';
    if (style === moonStyle) return;
    moonStyle = style;
    skyMoon.hidden = !position;
    if (position) {
      const [x, y, diameter] = position.map(Math.round);
      skyMoonStyle.setProperty('--moon-x', x + 'px');
      skyMoonStyle.setProperty('--moon-y', y + 'px');
      skyMoonStyle.setProperty('--moon-size', diameter + 'px');
    }
  }
  function requestDraw() {
    if (rendererPaused) return;
    if (!frame) frame = requestAnimationFrame(draw);
    if (stageTickTimer !== null) scheduleStageTick(20);
  }
  const finishes = {
    credit_sheet_face: [0.94, 0, 0],
    credit_sheet_back: [0.94, 0, 0],
    niche_star_brass: [0.29, 0.74, 0],
    niche_star_wood: [0.58, 0, 1],
    niche_straw: [0.72, 0, 0],
    niche_straw_light: [0.64, 0, 0],
    tree_ruby: [0.31, 0.53, 0],
    foil_ruby: [0.24, 0.66, 0],
    tree_ice: [0.31, 0.53, 0],
    foil_ice: [0.25, 0.66, 0],
    foil_gold: [0.24, 0.66, 0],
    foil_silver: [0.25, 0.68, 0],
    foil_copper: [0.29, 0.64, 0],
    tree_gold: [0.35, 0.55, 0],
    tree_silver: [0.32, 0.58, 0],
    tree_copper: [0.39, 0.48, 0],
    ball_crimson: [0.28, 0.32, 0],
    ball_ice: [0.3, 0.27, 0],
    ball_plum: [0.29, 0.28, 0],
    ball_emerald: [0.29, 0.29, 0],
    ball_ivory: [0.38, 0.12, 0],
    ivory: [0.6, 0, 1],
    cream: [0.53, 0, 1],
    red: [0.46, 0, 1],
    edge: [0.49, 0, 1],
    green: [0.57, 0, 1],
    pine: [0.64, 0, 1],
    sage: [0.61, 0, 1],
    wood: [0.61, 0, 1],
    tape_shell: [0.67, 0, 0],
    tape_lid: [0.44, 0, 0],
    tape_shutter_end: [0.48, 0, 0],
    tape_drive_rim: [0.32, 0, 0],
    tape_drive_wall: [0.43, 0, 0],
    tape_drive_well: [0.47, 0, 0],
    tape_lid_ink: [0.45, 0, 0],
    tape_screw: [0.32, 0.78, 0],
    tape_window: [0.35, 0, 0],
    tape_window_lip: [0.22, 0, 0],
    tape_label_pad: [0.51, 0, 0],
    tape_paper: [0.77, 0, 0],
    tape_scotch_face: [0.76, 0, 0],
    tape_scotch_badge: [0.6, 0, 0],
    tape_band: [0.29, 0, 0],
    tape_exposed_band: [0.25, 0.12, 0],
    tape_guide: [0.28, 0.46, 0],
    tape_under_rib: [0.49, 0, 0],
    tape_top_rib: [0.43, 0, 0],
    brass: [0.29, 0.82, 0],
    tv_case: [0.49, 0, 0],
    tv_black: [0.53, 0, 0],
    tv_bezel: [0.39, 0, 0],
    tv_fascia: [0.45, 0, 0],
    tv_panel: [0.44, 0, 0],
    tv_slot: [0.66, 0, 0],
    tv_wordmark: [0.16, 0.94, 0],
    tv_key: [0.47, 0, 0],
    tv_nickel: [0.25, 0.86, 0],
    tv_aerial: [0.29, 0.86, 0],
    rca_contact: [0.3, 0.9, 0],
    tv_trim: [0.32, 0, 0],
    tv_label: [0.57, 0, 0],
    led: [0.16, 0, 0],
    deck_steel: [0.41, 0.47, 0],
  };
  const chromeFinishes = {
    tv_wordmark: [0.93, 1],
    tv_nickel: [0.86, 1.66],
    tv_aerial: [0.73, 1.23],
    rca_contact: [0.19, 0.48],
  };
  const shelfTapeShift = sub(scene.shelfTape, tapeOrigin);
  let remoteInHand = false,
    remoteExtraction = null,
    remoteInsertion = null,
    remoteTravel = 0;
  const starMobile = createHangingStars({
    scene,
    requestDraw,
    canvas,
    pointerRay: (...args) => pointerRay(...args),
    project,
    setCanvasCursor,
  });
  const { hangingStars, hangingStarShades, updateHangingStars } = starMobile;
  function starAt(event) {
    if (!camera || inspecting || tapeHeld() || advent.reveal || Math.cos(az) < 0.35) return null;
    return starMobile.starAt(camera, event);
  }
  function grabStar(gesture) {
    if (drag === gesture) starMobile.grabStar(camera, gesture);
  }
  function moveGrabbedStar(gesture, event) {
    starMobile.moveGrabbedStar(camera, gesture, event);
  }
  function releaseStar(gesture, event) {
    starMobile.releaseStar(camera, gesture, event);
  }
  const { fullPass, composite } = createComposition({
    gl,
    fullGeometry,
    finishProgram,
    finishXY,
    finishU,
    blurProgram,
    blurXY,
    blurU,
    optical,
    project,
    canvas,
  });
  const touchDisplay = matchMedia('(pointer: coarse)');
  const orbitQuality = createOrbitResolution(displayInterval);
  document.addEventListener('visibilitychange', orbitQuality.resetTiming);
  const bulbPositions = new Float32Array(scene.bulbs.flat());
  const garlandLightPositions = new Float32Array(scene.garland.flat());
  let chaletReady = false;
  // Un même instant de la scène alimente les passes 3D et les couches du tube.
  function draw(now) {
    frame = 0;
    const { clientWidth: viewportWidth, clientHeight: viewportHeight } = canvas;
    const mobile = smallTouchDisplay.matches;
    const touch = touchDisplay.matches;
    const naturalRatio = inspecting && !touch ? Math.max(devicePixelRatio, 1.36) : devicePixelRatio;
    const ratioLimit = mobile ? (inspecting ? 1.65 : 1.5) : touch ? 1.8 : 2;
    const preferredRatio = Math.min(naturalRatio, ratioLimit);
    const pixelLimit = mobile ? 1_350_000 : touch ? 2_250_000 : 3_600_000;
    const pixelBudget = Math.sqrt(pixelLimit / Math.max(1, viewportWidth * viewportHeight));
    const fullRatio = Math.min(
      preferredRatio,
      pixelBudget,
      maxTargetSize / Math.max(1, viewportWidth, viewportHeight)
    );
    const propMotion =
      remoteExtraction !== null ||
      remoteInsertion !== null ||
      tapeInspect.state === 'lift' ||
      tapeInspect.state === 'return' ||
      tapeInspect.state === 'insert' ||
      tapeInspect.turn ||
      (tapeMoving() && cassette.pauseAt == null);
    const cameraMotion =
      screenApproach ||
      remoteFraming.moving ||
      (!reduced.matches && drawerCameraTransfer && now - drawerCameraTransfer.start < drawerCameraDuration);
    const scale = orbitQuality.orbitResolution(now, {
      animating: Boolean(previous || propMotion || cameraMotion || tapeRepair.motion),
      visible: stageVisible && !document.hidden,
    });
    const transition = touch && !reduced.matches && (propMotion || cameraMotion);
    const bloom = !mobile && !cassetteDemo && scale >= 0.72;
    const ratio = fullRatio * scale;
    const width = Math.max(1, Math.round(viewportWidth * ratio)),
      height = Math.max(1, Math.round(viewportHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    updatePlaybackCamera(now);
    updateDrawerCamera(now);
    updateHangingStars(now);
    updateParallax(now);
    updateRemoteFraming(now);
    camera = makeCamera();
    if (tapeRepair.motion || !tapeRepairWand.hidden) camera = cameraWithWandClearance(camera, viewportWidth, viewportHeight);
    updateTreeVisibility(camera);
    updateRemoteSuspension(now, camera.distance);
    updateRemoteEdgeClearance();
    updateSky(viewportWidth, viewportHeight);
    updateWandSnowPlacement(viewportWidth, viewportHeight);
    updateSnowCredits(viewportWidth, viewportHeight);
    updateCreditMeshes(now, { camera, inspecting, cassetteDemo });
    const dt = previous ? Math.min((now - previous) / 1000, 0.045) : 0.016;
    let moving = false,
      drawerSpeed = 0;
    for (const [day, state] of drawers.entries()) {
      const previousDistance = state.distance;
      const pull = drag?.drawer === day ? drag.drawerPull : null;
      const target =
        pull ?? (state.open ? state.openDistance : !advent.open && !advent.queued ? state.ajar : 0);
      if (state.distance !== target) shadowDirty = true;
      state.distance +=
        (target - state.distance) * (pull != null || reduced.matches ? 1 : 1 - Math.exp(-dt * 16));
      if (Math.abs(target - state.distance) < 0.001) state.distance = target;
      else moving = true;
      drawerSpeed = Math.max(drawerSpeed, Math.abs(state.distance - previousDistance) / Math.max(dt, 0.008));
    }
    if (drawerSpeed > 0.12 && tv.effects !== false && stageVisible && !document.hidden)
      applianceAudio?.drawerMotion(drawerSpeed);
    finishDrawerChange();
    if (adventEnabled) {
      collectAdventSticker();
      prepareStickerTape();
    }
    previous = moving ? now : 0;
    if (remoteInsertion !== null) {
      const progress = clamp((now - remoteInsertion) / 520, 0, 1);
      remoteTravel = remoteShelfTravel * (1 - smooth(progress));
      if (progress === 1) {
        remoteInsertion = null;
        if (tv.effects !== false && stageVisible && !document.hidden) applianceAudio?.shelfContact(false);
      }
      shadowDirty = true;
    }
    if (remoteExtraction !== null) {
      const progress = clamp((now - remoteExtraction) / 510, 0, 1);
      remoteTravel = remoteShelfTravel * smooth(progress);
      shadowDirty = true;
      if (progress === 1) {
        remoteExtraction = null;
        revealRemote(true);
      }
    }
    const cassetteChanged = updateCassettePose(Date.now());
    updateForeground(now);
    updateEraseTab(now);
    modelRenderer.prepareFrame({
      cassetteDemo,
      remoteInHand,
      inspecting,
      tapeProp,
      remoteTravel,
      tapeRepairMotion: tapeRepair.motion,
      allowShelfDetailReduction: touch || scale < 0.72,
      pixelsPerProjectionUnit: Math.max(camera.mag[0] * width, camera.mag[1] * height),
      zoom,
      screenCloseup,
      drawerCameraTransfer,
      camera,
      stickerModels,
      eraseTabBroken,
      eraseTabBreak,
      eraseTabPose,
      garlandStrength,
      latchHovered,
      hoverShadow,
    });
    if (cassetteChanged) shadowDirty = true;
    if (shadowReady && shadowDirty && !cassetteDemo) {
      // La dernière image du mouvement reçoit les ombres définitives.
      const shadowMotion =
        moving ||
        remoteExtraction !== null ||
        remoteInsertion !== null ||
        (orbitQuality.active && (drawerSpeed > 0 || cassetteChanged));
      // Sur les écrans tactiles, conserver la carte d’ombres le temps du déplacement.
      const deferShadow = transition || (shadowMotion && scale < 0.72);
      const shadowInterval = mobile || scale < 0.86 ? 72 : 48;
      const remaining = shadowMotion ? shadowInterval - (now - lastShadowDraw) : 0;
      if (!deferShadow && remaining <= 0) {
        clearTimeout(shadowDrawTimer);
        shadowDrawTimer = null;
        drawShadowMap();
        shadowDirty = false;
        lastShadowDraw = now;
      } else if (!deferShadow && shadowDrawTimer === null) {
        shadowDrawTimer = setTimeout(() => {
          shadowDrawTimer = null;
          requestDraw();
        }, remaining);
      }
    }
    resizePost(width, height, bloom);
    gl.bindFramebuffer(gl.FRAMEBUFFER, webgl.post?.scene.target ?? null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(model);
    gl.uniform3f(u.windingPack, 0, 0, 1);
    gl.uniform4fv(u['hangingStarShade[0]'], hangingStarShades());
    for (const name of ['eye', 'right', 'up', 'forward']) gl.uniform3fv(u[name], camera[name]);
    for (const name of lightBasis) gl.uniform3fv(u[name], basis[name]);
    gl.uniform2fv(u.magnification, camera.mag);
    gl.uniform3fv(u['bulbs[0]'], bulbPositions);
    gl.uniform4fv(u['garlandLight[0]'], garlandLightPositions);
    gl.uniform1fv(u['garlandStrength[0]'], garlandStrength);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, depthMap);
    gl.uniform1i(u.shadowMap, 0);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, groundReady ? groundTextures[2] : depthMap);
    gl.uniform1i(u.groundMap, 3);
    gl.uniform1f(u.groundReady, groundReady ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(u.shadowValid, shadowReady && !cassetteDemo ? 1 : 0);
    gl.uniform1f(u.shadowTapCount, scale < 0.72 ? 4 : mobile || scale < 0.86 ? 8 : 12);
    gl.uniform1f(u.studio, cassetteDemo ? 1 : studioLevel);
    gl.uniform1f(u.lit, !cassetteDemo ? 1 : 0);
    gl.uniform1f(u.pictureFrame, pictureFrame);
    gl.uniform3fv(u.syncRoll, syncRoll);
    gl.uniform4f(u.snowSeeds, ...snowSeed, ...previousSnowSeed);
    const clockNow = Date.now();
    const videoSource = cassetteDemo
      ? 0
      : crtImage.paintCRT(clockNow, { station, broadcast, advent, adventIndexSearch, tapeStartup });
    if (!cassetteDemo) paintDeckDisplay(clockNow);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, deckDisplay.map);
    gl.uniform1i(u.deckMap, 6);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, badgeMap);
    gl.uniform1i(u.badgeMap, 7);
    gl.uniform1f(u.standbyLED, standbyGlow(clockNow));
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, osdLayer.map);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, videoLayer.map);
    gl.uniform1i(u.videoMap, 5);
    gl.uniform1f(u.videoSource, videoSource);
    lastChannelLight = !broadcast.hidden;
    const channelPicture = stationPictureSelected() && !adventRecordedSnow(clockNow);
    const switchBlack = tapeSwitchBlack();
    gl.uniform1f(u.broadcastBlack, channelPicture || switchBlack ? 1 : 0);
    const fieldGain = crtFieldGain(videoSource, channelPicture);
    const [raster, spread, afterglow, collapse] = crtEnvelope(clockNow);
    const localPicture = videoSource
      ? 1
      : !tapeStartup &&
          (tv.menu ||
            ((tv.blue || (!tv.liveChannel && tv.channel === 0)) &&
              !untunedLiveTV() &&
              !adventTapeSnow() &&
              !channelPicture))
        ? 2
        : 0;
    const fallback = switchBlack
      ? [0.008, 0.013, 0.022]
      : channelPicture
        ? broadcast.hidden
          ? [0.008, 0.013, 0.022]
          : [0.27, 0.3, 0.37]
        : localPicture === 2
          ? [0.035, 0.08, 0.31]
          : videoSource
            ? videoSource === 1
              ? [0.012, 0.019, 0.045]
              : [0.26, 0.23, 0.28]
            : [0.56, 0.6, 0.66];
    const pixels =
      tv.power === 'on' && !cassetteDemo && !channelPicture && localPicture
        ? probeCRTLight(localPicture, clockNow)
        : null;
    const zones = pixels
      ? crtLightColors(pixels, tv, localPicture)
      : [fallback, fallback, fallback, fallback];
    const lightPower =
      tv.power === 'on' && !cassetteDemo ? (0.79 + 0.034 * tv.brightness) * fieldGain * raster : 0;
    gl.uniform3fv(
      u.tubeRadiance,
      fallback.map((_, index) => zones.reduce((sum, color) => sum + color[index], 0) * 0.25 * lightPower)
    );
    gl.uniform3fv(
      u['tubeZones[0]'],
      zones.flat().map((value) => value * lightPower)
    );
    gl.uniform1i(u.osdMap, 4);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(u.tvOn, tv.power === 'on' ? 1 : 0);
    gl.uniform3f(
      u.videoAdjust,
      tv.standard || (videoSource >= 2 ? 1 : 2),
      tv.widescreen ? 1 : 0,
      tv.speed ? 1 : 0
    );
    gl.uniform4f(
      u.pictureSettings,
      0.55 + 0.0375 * tv.brightness,
      tv.color / 12,
      0.55 + 0.0375 * tv.contrast,
      tv.detail / 24
    );
    gl.uniform1f(u.crtPower, fieldGain * raster);
    gl.uniform3f(u.crtRaster, spread, afterglow, collapse);
    gl.enableVertexAttribArray(pos);
    gl.enableVertexAttribArray(normal);
    gl.uniform1f(u.shadeMode, 0);
    if (!cassetteDemo && (!inspecting || shadowReady)) {
      gl.uniform1f(u.snowSignatureInk, snowSignatureReady ? (snowSignatureHovered ? 0.66 : 0.5) : 0);
      gl.uniform3fv(u.snowSignatureU, snowSignatureUV[0]);
      gl.uniform3fv(u.snowSignatureV, snowSignatureUV[1]);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, snowSignatureTexture);
      gl.activeTexture(gl.TEXTURE0);
      drawFloorShadow();
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, badgeMap);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
    modelRenderer.resetGeometryOffset();
    drawModel(false, false, tapeWindingProgress(clockNow));
    if (cassettePose.visible || tapeProp || canDraw(scene.storedTape)) {
      gl.enable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      drawModel(false, true);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
    }
    if (webgl.post && bloom) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, webgl.post.glowing.target);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.depthMask(false);
      gl.depthFunc(gl.LEQUAL);
      drawModel(true);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
    }
    gl.disableVertexAttribArray(pos);
    gl.disableVertexAttribArray(normal);
    if (webgl.post) composite(webgl.post, bloom, !mobile && scale >= 0.72, { cassetteDemo, inspecting });
    drawStation({ camera, osdKey: crtImage.osdKey, advent, width: viewportWidth, height: viewportHeight });
    if (!chaletReady && !signatureLoading && webgl.pendingLabels === 0) {
      chaletReady = true;
      if (reduced.matches) finishReady();
      else {
        const loading = document.querySelector('#chalet-loading');
        loading.addEventListener('animationend', finishReady, { once: true });
        loading.setAttribute('data-leaving', '');
      }
    }
    if (
      remoteExtraction !== null ||
      remoteInsertion !== null ||
      orbitQuality.active ||
      moving ||
      (cassetteChanged && tapeMoving() && stageVisible && !document.hidden)
    )
      requestDraw();
  }
  const scenePicking = createScenePicking({
    canvas,
    scene,
    drawers,
    tv,
    cassette,
    cassettePose,
    adventEnabled,
    project,
  });
  const pointerRay = (event, rect) => scenePicking.pointerRay(camera, event, rect);
  const hitBox = (ray, min, max, eye = camera.eye) => scenePicking.hitBox(ray, min, max, eye);
  const pick = (event) => scenePicking.pick({ camera, inspecting, reveal: advent.reveal, az }, event);
  const pickTV = (event) => scenePicking.pickTV(camera, az, event);
  const ejectedTapeHit = (ray) => scenePicking.ejectedTapeHit(camera, ray);
  let drag = null;
  function shelfTapeHit(ray) {
    return hitBox(ray, ...scene.shelfTapeBounds) < Infinity;
  }
  function cassetteSlotScreen() {
    const rect = canvas.getBoundingClientRect();
    const [y, z] = scene.tv.slot;
    const half = scene.tv.tapeDimensions[0] * 0.48;
    const points = [-half, half].map((x) => {
      const [u, v, depth] = project([x, y, z]);
      return [rect.left + ((u + 1) * rect.width) / 2, rect.top + ((1 - v) * rect.height) / 2, depth];
    });
    return { rect, points };
  }
  function cassetteSlotDrop(event) {
    if (!camera || tv.power === 'off' || cassette.phase !== 'empty' || Math.cos(az) < 0.35) return false;
    const {
      rect,
      points: [a, b],
    } = cassetteSlotScreen();
    if (a[2] <= 0 || b[2] <= 0) return false;
    const along = sub(b, a).slice(0, 2);
    const offset = [event.clientX - a[0], event.clientY - a[1]];
    const length = Math.hypot(...along);
    if (length < 1) return false;
    const t = clamp(dot(offset, along) / (length * length), 0, 1);
    const tolerance = clamp(rect.height * 0.043, event.pointerType === 'touch' ? 21 : 14, 37);
    return Math.hypot(offset[0] - along[0] * t, offset[1] - along[1] * t) <= tolerance;
  }
  // Keep the full cassette outside even a fully open drawer during the carry.
  function shelfCassetteFront() {
    const furthestDrawer = Math.max(...Object.values(scene.drawerBounds).map(([, max]) => max[2]));
    const [width, , depth] = scene.tv.tapeDimensions;
    return furthestDrawer + 0.84 + Math.hypot(width, depth) / 2 + 0.1;
  }
  function followShelfCassette(gesture, event) {
    const {
      rect,
      points: [a, b],
    } = cassetteSlotScreen();
    const toSlot = [(a[0] + b[0]) / 2 - gesture.x, (a[1] + b[1]) / 2 - gesture.y];
    const delta = [event.clientX - gesture.x, event.clientY - gesture.y];
    const travel = Math.hypot(...delta);
    const targetDistance = Math.hypot(...toSlot);
    if (tapeInspect.state !== 'carry') {
      if (travel < 14) return;
      if (targetDistance < 1 || dot(delta, toSlot) < travel * targetDistance * 0.65) {
        inspectCassette();
        return;
      }
      const [u, v] = project(scene.shelfTape);
      tapeInspect.state = 'carry';
      gesture.shelfGrip = {
        x: rect.left + ((u + 1) * rect.width) / 2 - gesture.x,
        y: rect.top + ((1 - v) * rect.height) / 2 - gesture.y,
        front: shelfCassetteFront(),
        pullDistance: clamp(targetDistance * 0.44, 14, 42),
      };
    }
    const { x, y, front, pullDistance } = gesture.shelfGrip;
    const [shelfX, shelfY, shelfZ] = scene.shelfTape;
    const pull = segment(travel, 0, pullDistance);
    const clear = [shelfX, shelfY, front];
    let center = [shelfX, shelfY, lerp(shelfZ, front, pull)];
    let basis = yawBasis(scene.shelfYaw);
    if (pull === 1) {
      const ray = sub(screenWorld(event.clientX + x, event.clientY + y, 1), camera.eye);
      const distance = (front - camera.eye[2]) / ray[2];
      const point = Number.isFinite(distance) && distance > 0.1 ? add(camera.eye, mul(ray, distance)) : clear;
      const lift = segment(travel, pullDistance, pullDistance + 20);
      center = blendPoint(
        clear,
        [clamp(point[0], -1.37, 1.37), clamp(point[1], shelfY, scene.tv.slot[0] + 0.63), front],
        lift
      );
      basis = insertionBasis(basis, lift * 0.82);
    }
    tapeProp = { center, basis };
    shadowDirty = true;
    setCanvasCursor('grabbing');
    requestDraw();
  }
  function cancelShelfCassette() {
    if (tapeInspect.state !== 'carry') return;
    tapeInspect.state = 'held';
    tapeInspect.shelfReturn = true;
    returnTapeToShelf();
  }
  function shelfRemoteHit(ray) {
    return (
      !inspecting &&
      !remoteInHand &&
      remoteExtraction === null &&
      remoteInsertion === null &&
      Math.cos(az) > 0.35 &&
      hitBox(ray, ...scene.shelfRemoteBounds) < Infinity
    );
  }
  function setCanvasCursor(cursor) {
    if (canvas.dataset.sceneCursor !== cursor) canvas.dataset.sceneCursor = cursor;
  }
  function drawerPullDistance(gesture, event) {
    const [ux, uy] = gesture.drawerAxis;
    const along = (event.clientX - gesture.x) * ux + (event.clientY - gesture.y) * uy;
    return clamp(gesture.drawerFrom + (along * 0.84) / 42, 0, 0.84);
  }
  function hoverScene(event) {
    if (!camera || event.pointerType === 'touch') return;
    const ray = pointerRay(event, canvas.getBoundingClientRect());
    const day = pick(event);
    const tvAction = pickTV(event);
    let cursor = 'grab';
    if (tvAction === 'mains') cursor = 'pointer';
    else if (ejectedTapeHit(ray) || shelfRemoteHit(ray)) cursor = 'grab';
    else if (day) cursor = adventEnabled && !allowedDay(day) ? 'not-allowed' : 'pointer';
    else if (starAt(event) || tvAction) cursor = 'pointer';
    setCanvasCursor(cursor);
  }
  canvas.addEventListener('pointerleave', () => {
    parallax.pointer = [0, 0];
    requestDraw();
    if (latchHovered) {
      latchHovered = 0;
      requestDraw();
    }
  });
  function rotateWorkspaceSticker(p, angle) {
    p.angle = Math.atan2(Math.sin(angle), Math.cos(angle));
    requestDraw();
  }
  stickerRotate.addEventListener('pointerdown', (e) => {
    const p = advent.placing;
    if (!p || stickerRotation.hidden || !e.isPrimary || e.button !== 0 || drag || stickerRotationDrag) return;
    const { left, top, width, height } = stickerRotation.getBoundingClientRect();
    const x = left + width * 0.5,
      y = top + height * 0.5;
    stickerRotationDrag = {
      id: e.pointerId,
      p,
      x,
      y,
      start: p.angle ?? 0,
      bearing: Math.atan2(y - e.clientY, e.clientX - x),
      moved: false,
    };
    stickerRotate.setPointerCapture(e.pointerId);
  });
  stickerRotate.addEventListener('pointermove', (e) => {
    const turn = stickerRotationDrag;
    if (!turn || turn.id !== e.pointerId || turn.p !== advent.placing || turn.p.pointer) return;
    const x = e.clientX - turn.x,
      y = turn.y - e.clientY;
    if (Math.hypot(x, y) < 12) return;
    const delta = Math.atan2(y, x) - turn.bearing;
    if (!turn.moved && Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) < 0.045) return;
    turn.moved = true;
    rotateWorkspaceSticker(turn.p, turn.start + delta);
  });
  stickerRotate.addEventListener('pointerup', (e) => {
    const turn = stickerRotationDrag;
    if (!turn || turn.id !== e.pointerId) return;
    stickerRotationDrag = null;
    if (!turn.moved && turn.p === advent.placing) rotateWorkspaceSticker(turn.p, turn.start - Math.PI / 12);
  });
  stickerRotate.addEventListener('lostpointercapture', (e) => {
    if (stickerRotationDrag?.id === e.pointerId) stickerRotationDrag = null;
  });
  stickerRotate.addEventListener('click', (e) => {
    const p = advent.placing;
    if (e.detail === 0 && p && !stickerRotation.hidden)
      rotateWorkspaceSticker(p, (p.angle ?? 0) - Math.PI / 12);
  });
  stickerRotate.addEventListener('keydown', (e) => {
    const p = advent.placing;
    if (!p || stickerRotation.hidden || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key))
      return;
    e.preventDefault();
    const direction = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 1 : -1;
    rotateWorkspaceSticker(p, (p.angle ?? 0) + (direction * Math.PI) / 12);
  });
  function workspaceStickerHit(e) {
    const p = advent.placing;
    if (!p || p.placed !== undefined || p.rejected || tapeInspect.state !== 'held') return false;
    const r = canvas.getBoundingClientRect();
    const { x, y, width } = stickerScreenBounds(stickerWorkspacePose(r));
    if (stickerRotationDrag) return false;
    return Math.abs(e.clientX - r.left - x) <= width * 0.5 && Math.abs(e.clientY - r.top - y) <= width * 0.5;
  }
  function stickerSpaceOccupied(seat, day) {
    const parts = stickerPlacement(seat, day)?.parts;
    return (
      !!parts &&
      [...advent.marks].some(([otherDay, mark]) => {
        if (otherDay === day) return false;
        const other = stickerPlacement(mark, otherDay)?.parts ?? [];
        return parts.some(({ name, bounds: [left, right, front, back] }) =>
          other.some((part) => {
            const [a, b, c, d] = part.bounds;
            return part.name === name && left < b && right > a && front < d && back > c;
          })
        );
      })
    );
  }
  function releaseWorkspaceSticker(e, cancelled = false) {
    const p = advent.placing;
    if (!p?.pointer) return;
    const lastPreview = p.dragPreview;
    const targetSeat = cancelled ? null : stickerAim(e);
    const dropFold = targetSeat && p.previewFace === (targetSeat[2] ?? 'top') ? p.previewFold : 0;
    p.pointer = null;
    p.dragPreview = p.previewTransition = null;
    p.previewFold = 0;
    p.previewFace = null;
    if (cancelled) {
      requestDraw();
      return;
    }
    const target = carriedStickerPose(e.clientX, e.clientY, targetSeat);
    const from = lastPreview ?? target;
    const aim = target.aim;
    const occupied = aim && stickerSpaceOccupied(aim, p.day);
    if (aim && stickerFits(aim, p.day) && !occupied) {
      Object.assign(p, { aim, dropFrom: from, dropFold, placed: performance.now() });
    } else {
      p.rejected = { from, start: performance.now() };
      sayAdvent(
        occupied ? chaletMessage('placement-occupied') : chaletMessage('placement-technical'),
        'sticker-placement'
      );
    }
    requestDraw();
  }
  const debugToolbar = document.querySelector('.toolbar');
  let debugTreeTaps = 0;
  function showDebugToolbar(show) {
    debugTreeTaps = 0;
    if (!show && !debugToolbar.hidden && debugToolbar.contains(document.activeElement))
      canvas.focus({ preventScroll: true });
    debugToolbar.hidden = !show;
  }
  function debugTreeTap(event) {
    if (!debugToolbar.hidden) return false;
    const z = -0.84;
    if (
      !camera ||
      inspecting ||
      tapeHeld() ||
      drag.moved ||
      camera.eye[2] <= z ||
      Math.cos(az) < 0.35 ||
      Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6
    ) {
      debugTreeTaps = 0;
      return false;
    }
    const ray = pointerRay(event, canvas.getBoundingClientRect());
    if (ray[2] >= 0) {
      debugTreeTaps = 0;
      return false;
    }
    const [x, y] = add(camera.eye, mul(ray, (z - camera.eye[2]) / ray[2]));
    const height = (y - 7.24) / 1.85;
    if (height < -0.04 || height > 1.04 || Math.abs(x) > 0.12 + 0.46 * (1 - clamp(height, 0, 1))) {
      debugTreeTaps = 0;
      return false;
    }
    if (++debugTreeTaps === 8) showDebugToolbar(true);
    return true;
  }
  document.querySelector('#close-debug-toolbar').onclick = () => showDebugToolbar(false);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !e.altKey || e.shiftKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.repeat) return;
    showDebugToolbar(debugToolbar.hidden);
  });
  canvas.addEventListener('keydown', (e) => {
    if (tapeRepair.motion) return;
    if (e.key === 'Escape' && advent.reveal) {
      e.preventDefault();
      openAdventDay(0);
      return;
    }
    if (advent.reveal && ['Enter', ' '].includes(e.key)) {
      e.preventDefault();
      takeRevealedSticker({ detail: 0 });
      return;
    }
    if (tapeHeld()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (tapeInspect.state === 'carry') cancelSceneDrag();
        else finishCassetteInspection();
        return;
      }
      if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        showTapeRelease();
        return;
      }
      if (
        advent.placing?.keyboard &&
        advent.placing.placed === undefined &&
        tapeInspect.state === 'held' &&
        e.key === 'Enter'
      ) {
        e.preventDefault();
        const p = advent.placing;
        const carried = floatingStickerPose(canvas.getBoundingClientRect(), performance.now());
        const aim = [-0.7, -0.47, -0.24, 0, 0.24, 0.47, 0.7]
          .flatMap((x) => [0.18, 0.38, -0.02].map((z) => [x, z]))
          .map((position) => (p.angle === undefined ? position : orientStickerSeat(position, carried)))
          .find((position) => stickerFits(position, p.day) && !stickerSpaceOccupied(position, p.day));
        if (aim) {
          Object.assign(advent.placing, { aim, placed: performance.now() });
          requestDraw();
        } else sayAdvent(chaletMessage('placement-occupied'), 'sticker-placement');
        return;
      }
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const turn = arrows[e.key];
      if (turn) {
        e.preventDefault();
        orientCassette(tapeInspect.yaw + turn[0] * 0.23, tapeInspect.pitch + turn[1] * 0.2);
      }
      if (['q', 'e'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        orientCassette(
          tapeInspect.yaw,
          tapeInspect.pitch,
          tapeInspect.roll + (e.key.toLowerCase() === 'q' ? -0.23 : 0.23)
        );
      }
      if (['+', '=', '-'].includes(e.key)) {
        e.preventDefault();
        magnify(e.key === '-' ? 1 / 1.15 : 1.15);
      }
      return;
    }
    if (inspecting && !e.repeat && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      tapCRT();
    }
  });
  canvas.addEventListener('pointercancel', (event) => {
    if (endSceneTouch(event) || drag?.id !== event.pointerId) return;
    debugTreeTaps = 0;
    cancelSceneDrag();
  });
  function cancelSceneDrag() {
    if (drag?.star) releaseStar(drag);
    if (canvas.dataset.sceneCursor === 'grabbing') setCanvasCursor('grab');
    if (drag?.reel) releaseReelPress();
    if (drag?.sticker) releaseWorkspaceSticker(null, true);
    if (drag?.lidTravel) finishLidDrag();
    if (drag?.tape) cancelShelfCassette();
    if (drag?.deckFlap) releaseDeckFlap();
    drag = null;
    requestDraw();
  }
  canvas.addEventListener('lostpointercapture', (event) => {
    if (event && endSceneTouch(event)) return;
    if (!event || drag?.id === event.pointerId) cancelSceneDrag();
  });
  function maxTapeZoom(aspect) {
    return clamp(aspect * 1.62, 1.35, 2.15);
  }
  let zoomLimitKey,
    zoomLimit;
  function maximumSceneZoom(min) {
    // Un pincement conserve généralement la même pose. Le cadrage limite ne
    // change que si la caméra, son espace disponible ou l’orientation change.
    const key = drawerCameraTransfer ? null : [
      inspecting,
      cassetteDemo,
      az,
      el,
      canvas.clientWidth,
      canvas.clientHeight,
      remoteFraming.room,
      ...parallax.value,
    ].join(':');
    if (key !== null && key === zoomLimitKey) return zoomLimit;
    let max = inspecting ? tvInspectMaxZoom : chaletMaxZoom;
    if (makeCamera(false, 1, max).screenLimited) {
      let lower = min;
      let upper = max;
      for (let step = 0; step < 12; step++) {
        const middle = (lower + upper) / 2;
        if (makeCamera(false, 1, middle).screenLimited) upper = middle;
        else lower = middle;
      }
      max = lower;
    }
    zoomLimitKey = key;
    zoomLimit = max;
    return max;
  }
  function magnify(f) {
    if (advent.reveal) return;
    if (tapeHeld()) {
      const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      const max = maxTapeZoom(aspect);
      const next = clamp(Math.min(tapeInspect.zoom, max) * f, 0.78, max);
      if (next === tapeInspect.zoom && !latchHovered) return;
      tapeInspect.zoom = next;
      latchHovered = 0;
    } else {
      const interrupted = Boolean(screenApproach);
      screenApproach = null;
      if (screenCloseup) {
        const next = clamp(screenCloseup + Math.log(f) * 1.5, 0, 1);
        if (next === screenCloseup && !interrupted) return;
        screenCloseup = next;
      } else {
        const min = inspecting ? tvInspectMinZoom : chaletMinZoom;
        const max = maximumSceneZoom(min);
        const next = clamp(Math.min(zoom, max) * f, min, max);
        if (next === zoom && !interrupted) return;
        zoom = next;
      }
    }
    orbitQuality.noteInput();
    requestDraw();
  }
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      magnify(Math.exp(-clamp(e.deltaY, -160, 160) * 0.0015));
    },
    { passive: false }
  );
  document.querySelector('#close').onclick = closeAll;
  const inspect = document.querySelector('#inspect');
  const side = document.querySelector('#side');
  const rear = document.querySelector('#rear');
  const tapeActions = document.querySelector('#tape-actions');
  const layout = document.querySelector('.layout');
  let remoteSafeBottom = 0;
  let remoteReturning = false,
    remoteReturnPending = false,
    remoteFlight = null,
    remotePoseFlight = null;
  const remoteSuspension = { distance: null, frame: null, position: 0, velocity: 0 };
  const remoteFraming = { room: 0, time: null, moving: false };
  function updateRemoteFraming(now) {
    let target = 0;
    if (portraitRemote.matches && remoteInHand && !tapeHeld() && !tapeRepair.motion) {
      const height = Math.max(1, canvas.clientHeight);
      const visibleHeight = remoteTucked
        ? 61
        : (remoteShell.offsetWidth || clamp(height * 0.18, 76, 136)) * 1.95 + 4;
      target = clamp((visibleHeight + remoteSafeBottom + 12) / height, 0, 0.46);
    }
    const elapsed = remoteFraming.time === null ? 16 : clamp(now - remoteFraming.time, 0, 40);
    remoteFraming.time = now;
    remoteFraming.moving = !reduced.matches && Math.abs(remoteFraming.room - target) >= 0.001;
    if (!remoteFraming.moving) remoteFraming.room = target;
    else {
      remoteFraming.room = lerp(remoteFraming.room, target, 1 - Math.exp(-elapsed / 115));
      requestDraw();
    }
  }
  const tabletRemote = matchMedia(
    '(any-pointer: coarse) and (orientation: landscape) and (min-width: 900px) and (min-height: 550px)'
  );
  let remoteEdgeShift = 0;
  function updateRemoteEdgeClearance() {
    if (remoteReturning || remoteFlight || remoteTucked) return;
    let shift = 0;
    if (remoteInHand && !portraitRemote.matches) {
      const outline = projectScreenOutline();
      if (outline.every(([, , depth]) => depth > 0)) {
        const view = canvas.getBoundingClientRect();
        const shell = remoteShell.getBoundingClientRect();
        const xs = outline.map(([x]) => view.left + ((1 + x) * view.width) / 2);
        const ys = outline.map(([, y]) => view.top + ((1 - y) * view.height) / 2);
        const left = shell.left - remoteEdgeShift;
        const right = shell.right - remoteEdgeShift;
        if (Math.min(...ys) < shell.bottom && Math.max(...ys) > shell.top && Math.min(...xs) < right) {
          shift = clamp(
            Math.ceil(Math.max(...xs) + 8 - left),
            0,
            Math.max(0, Math.floor(view.right - 8 - right))
          );
          if (tabletRemote.matches && screenCloseup) {
            // Shift the image only after using the available space to the right.
            const screenEdge = left + shift - 8;
            const unitsPerPixel = 2 / (view.width * camera.mag[0]);
            const required = Math.max(
              0,
              ...outline.map(([, , depth], index) => (xs[index] - screenEdge) * depth * unitsPerPixel)
            );
            const available = Math.max(
              0,
              Math.min(
                ...outline.map(([, , depth], index) => (xs[index] - view.left - 8) * depth * unitsPerPixel)
              )
            );
            const slide = Math.min(required, available);
            if (slide) camera.eye = add(camera.eye, mul(camera.right, slide));
          }
        }
      }
    }
    if (shift !== remoteEdgeShift) {
      remoteEdgeShift = shift;
      panel.style.setProperty('--remote-edge-shift', shift + 'px');
    }
  }
  function updateRemoteSuspension(now, distance) {
    const spring = remoteSuspension;
    const eligible =
      remoteInHand &&
      !remoteTucked &&
      !remoteFlight &&
      !remoteReturning &&
      !reduced.matches &&
      !portraitRemote.matches;
    if (!eligible || spring.distance === null) {
      if (spring.position) {
        panel.style.removeProperty('--remote-suspension-x');
        panel.style.removeProperty('--remote-suspension-y');
        panel.style.removeProperty('--remote-suspension-roll');
        panel.style.removeProperty('--remote-suspension-scale');
      }
      Object.assign(spring, { distance: eligible ? distance : null, frame: now, position: 0, velocity: 0 });
      return;
    }
    const dt = clamp((now - spring.frame) / 1000, 0, 0.032);
    const impulse = clamp(Math.log(spring.distance / distance), -0.25, 0.25);
    spring.distance = distance;
    spring.frame = now;
    spring.velocity = clamp(
      (spring.velocity + impulse * 600 - spring.position * 135 * dt) * Math.exp(-13 * dt),
      -205,
      205
    );
    const previousPosition = spring.position;
    spring.position = clamp(spring.position + spring.velocity * dt, -18, 18);
    const settling = Math.abs(spring.position) > 0.03 || Math.abs(spring.velocity) > 0.09;
    if (!settling) spring.position = spring.velocity = 0;
    if (spring.position !== previousPosition) {
      panel.style.setProperty('--remote-suspension-x', (spring.position * 0.3).toFixed(2) + 'px');
      panel.style.setProperty('--remote-suspension-y', spring.position.toFixed(2) + 'px');
      panel.style.setProperty('--remote-suspension-roll', (spring.position * 0.16).toFixed(2) + 'deg');
      panel.style.setProperty('--remote-suspension-scale', (1 - spring.position * 0.0076).toFixed(4));
    }
    if (settling) requestDraw();
  }
  function animateRemotePose(from, to, options) {
    remotePoseFlight?.cancel();
    remotePoseFlight = remoteShell.animate?.([{ transform: from }, { transform: to }], options) ?? null;
    if (!remotePoseFlight) return;
    keepDrawingRemote(performance.now() + options.duration);
    requestRemoteDraw();
  }
  function tuckRemoteForDrawer() {
    if (remoteInHand && !remoteTucked && !remoteReturning) tuckRemote(true);
  }
  function tuckRemote(tucked) {
    remoteTucked = tucked;
    panel.classList.toggle('tucked', tucked);
    remoteGrip.setAttribute('aria-label', tucked ? 'Remonter la télécommande' : 'Escamoter la télécommande');
    remoteGrip.setAttribute('aria-expanded', String(!tucked));
    document
      .querySelector('#remote-orbit')
      .setAttribute('aria-label', tucked ? 'Remonter la télécommande' : 'Orienter ou ranger la télécommande');
    remoteKeys.inert =
      tucked || Math.cos((remoteYaw * Math.PI) / 180) * Math.cos((remotePitch * Math.PI) / 180) < 0.27;
    requestDraw();
  }
  const remoteShelfTravel = 0.92;
  function remoteShelfPose(pivot, travel) {
    const rect = canvas.getBoundingClientRect();
    const [x, y, z] = scene.shelfRemote;
    const projectShelf = (dx, dz) => {
      const [u, v] = project([x + dx, y + 0.08, z + travel + dz]);
      return [rect.left + ((1 + u) * rect.width) / 2, rect.top + ((1 - v) * rect.height) / 2];
    };
    // Le modèle rangé est incliné de 24° sur l’étagère.
    const angle = (24 * Math.PI) / 180;
    const sine = Math.sin(angle), cosine = Math.cos(angle);
    const head = projectShelf(-sine * 0.6372, -cosine * 0.6372);
    const tail = projectShelf(sine * 0.6372, cosine * 0.6372);
    const left = projectShelf(-cosine * 0.20355, sine * 0.20355);
    const right = projectShelf(cosine * 0.20355, -sine * 0.20355);
    const headX = head[0] - tail[0], headY = head[1] - tail[1];
    const length = Math.hypot(headX, headY);
    const width = Math.abs((right[0] - left[0]) * headY - (right[1] - left[1]) * headX) / Math.max(length, 1);
    const scale = clamp(Math.max(width / remoteShell.offsetWidth, length / remoteShell.offsetHeight), 0.025, 0.75);
    const pitch = Math.acos(clamp(length / (scale * remoteShell.offsetHeight), 0.04, 1));
    const roll = Math.atan2(headX, -headY);
    const bounds = remoteViewport.getBoundingClientRect();
    const style = getComputedStyle(remoteViewport);
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + (bounds.height + parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / 2;
    const origin = pivot.getBoundingClientRect();
    const [shelfX, shelfY] = projectShelf(0, 0);
    const dx = shelfX - centerX + (1 - scale) * (centerX - origin.left - origin.width / 2);
    const dy = shelfY - centerY + (1 - scale) * (centerY - origin.top - origin.height / 2);
    return {
      position: `translate(${dx}px,${dy}px) scale(${scale})`,
      orientation: `rotateZ(${roll}rad) rotateX(${pitch}rad)`,
    };
  }
  function returnRemote() {
    if (remoteReturning || !remoteInHand || remoteTucked) return;
    if (remoteFlight) {
      // Ne pas interrompre le trajet sortant avec une animation qui part de la pose finale.
      remoteReturnPending = true;
      return;
    }
    if (inspecting) {
      inspectTV(false, true);
      requestAnimationFrame(returnRemote);
      return;
    }
    if (reduced.matches || !panel.animate) {
      storeRemote();
      if (tv.effects !== false && stageVisible && !document.hidden) applianceAudio?.shelfContact(false);
      return;
    }
    remoteReturning = true;
    panel.classList.toggle('returning', true);
    panel.inert = true;
    const shelf = remoteShelfPose(panel, remoteShelfTravel);
    const orientation = getComputedStyle(remoteShell).transform;
    remoteFlight?.cancel();
    const timing = { duration: 720, easing: 'cubic-bezier(.36,.06,.23,1)', fill: 'forwards' };
    const animation = panel.animate(
      [{ transform: 'translate(0,0) scale(1)' }, { transform: shelf.position }],
      timing
    );
    animateRemotePose(orientation, shelf.orientation, timing);
    remoteFlight = animation;
    animation.onfinish = () => {
      if (remoteFlight !== animation) return;
      remoteFlight = null;
      storeRemote();
      animation.cancel();
      if (reduced.matches) return;
      remoteTravel = remoteShelfTravel;
      remoteInsertion = performance.now();
      requestDraw();
    };
  }
  function bringOutRemoteForLoading() {
    if (remoteReturning) storeRemote();
    if (remoteInHand) {
      if (remoteTucked) tuckRemote(false);
      return;
    }
    if (remoteExtraction !== null) return;
    remoteInsertion = null;
    liftRemote();
  }
  function liftRemote() {
    if (reduced.matches) {
      revealRemote(false);
      requestDraw();
      return;
    }
    remoteExtraction = performance.now();
    requestDraw();
  }
  function revealRemote(fromShelf) {
    remoteInHand = true;
    tuckRemote(false);
    orientRemote(0, 0, 'front');
    panel.hidden = false;
    shadowDirty = true;
    if (fromShelf) {
      const remote = remoteViewport;
      const shelf = remoteShelfPose(remote, remoteTravel);
      const timing = { duration: 840, easing: 'cubic-bezier(.33,0,.21,1)' };
      const flight = remote.animate?.(
        [
          { transform: shelf.position },
          { transform: 'translate(0,0) scale(1)' },
        ],
        timing
      );
      if (flight) {
        remoteFlight = flight;
        animateRemotePose(shelf.orientation, getComputedStyle(remoteShell).transform, timing);
        panel.style.overflow = 'visible';
        flight.onfinish = flight.oncancel = (event) => {
          if (remoteFlight !== flight) return;
          remoteFlight = null;
          remotePoseFlight?.cancel();
          remotePoseFlight = null;
          panel.style.overflow = '';
          requestRemoteDraw();
          if (remoteReturnPending) {
            remoteReturnPending = false;
            if (event.type === 'finish') returnRemote();
          }
        };
      }
    }
    remoteTravel = 0;
  }
  function storeRemote() {
    remoteFlight?.cancel();
    remotePoseFlight?.cancel();
    remoteFlight = remotePoseFlight = null;
    panel.hidden = true;
    remoteReturning = remoteReturnPending = false;
    panel.classList.toggle('returning', false);
    panel.inert = false;
    tuckRemote(false);
    panel.style.overflow = '';
    remoteInHand = false;
    remoteExtraction = null;
    remoteTravel = 0;
    shadowDirty = true;
    requestDraw();
  }

  side.onclick = () => {
    screenApproach = null;
    screenCloseup = 0;
    az = 1.51;
    el = 0.13;
    zoom = 1;
    requestDraw();
  };
  rear.onclick = () => {
    screenApproach = null;
    screenCloseup = 0;
    az = 2.73;
    el = 0.17;
    zoom = 1;
    requestDraw();
  };
  function inspectTV(active, keepRemote = false) {
    if (active && tapeHeld()) return;
    drawerCameraTransfer = null;
    screenApproach = null;
    screenCloseup = 0;
    if (active) {
      savedCamera = { az, el, zoom };
      ({ az, el, zoom } = { az: 0.39, el: 0.086, zoom: 1 });
    } else {
      ({ az, el, zoom } = savedCamera ?? initial);
    }
    inspecting = active;
    layout.classList.toggle('inspecting', active);
    shadowDirty = true;
    side.hidden = !active;
    rear.hidden = !active;
    tapeActions.hidden = !active;
    if (active) revealRemote(false);
    else if (!keepRemote) storeRemote();
    inspect.textContent = active ? 'Revenir au chalet' : 'Examiner le téléviseur';
    inspect.setAttribute('aria-pressed', active);
    requestDraw();
  }
  inspect.onclick = () => inspectTV(!inspecting);
  const creditSheet = createCreditSheet({
    gl,
    scene,
    canvas,
    texture,
    reduced,
    requestDraw,
    screenWorld,
    viewBasis,
  });
  const {
    creditDialog,
    creditMail,
    creditCorners,
    creditPoses,
    creditTop,
    creditBottom,
    creditPrintMap,
    updateCreditMeshes,
  } = creditSheet;
  const modelRenderer = createModelRenderer({
    webgl,
    scene,
    gl,
    geometry,
    raw,
    rawIndices,
    geometryStride,
    depthProgram,
    groundProgram,
    blurProgram,
    basis,
    fullPass,
    hangingStars,
    identityBasis,
    shelfTapeShift,
    drawers,
    cassette,
    cassettePose,
    tapeHeld,
    advent,
    adventEnabled,
    frontIndicators,
    guideFirstDrawer,
    standbyGlow,
    calendarDate,
    allowedDay,
    garlandMaterials,
    tapeLid,
    reelPress,
    finishes,
    chromeFinishes,
    tapeOrigin,
    pressedReelPose,
    tapeLidBasis,
    creditPoses,
    creditTop,
    creditBottom,
    creditPrintMap,
  });
  const { canDraw, drawModel, drawShadowMap, drawFloorShadow, updateTreeVisibility } = modelRenderer;
  const tapeRepair = createTapeRepair({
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
    resetTapeCounter() {
      tapeCounterZero = 0;
    },
    invalidateShadows() {
      shadowDirty = true;
    },
    setTapePose(pose) {
      tapeProp = pose;
    },
  });
  const { replayTapeRepair } = tapeRepair;
  function beginTapeRepair(preview, sound) {
    tapeRepair.beginTapeRepair({ inspecting, cassetteDemo, tapeProp }, preview, sound);
  }
  const tvCommands = createTVCommands({
    tv,
    adventEnabled,
    advent,
    cassette,
    tapeRepair,
    vhsPlayback,
    reduced,
    station,
    liveBroadcast,
    tvSettings,
    menuRows,
    menuFields,
    nav,
    sleepChoices,
    tvLanguages,
    colorStandards,
    displayModes,
    transportLabels,
    tapeButton,
    removeTapeButton,
    readout,
    saveAdvent,
    leaveEpisode,
    stopStationSearch,
    discardNextChapter,
    maskStation,
    pictureSourceName,
    dismissAdventNotice,
    requestDraw,
    setTVPower,
    twoDigits,
    tapeMoving,
    absoluteTapePosition,
    playlistTapePosition,
    stationRemote,
    updateAdventUI,
    tapeDuration,
    hasMainsPower,
    openTVAudio,
    updateTransportClock,
    syncTVAudio,
    deckFlap,
    startCassette,
    tapeHeld,
    restoreCameraAfterEject,
    beginTapeStartup,
    rememberEpisode,
    counterString,
    selectedMediaPosition,
    startAdventEpisode,
    sayAdvent,
    chaletMessage,
    playAtRecordedHead,
    startAdventIndex,
    stage: {
      get eraseTabBroken() {
        return eraseTabBroken;
      },
      get stageVisible() {
        return stageVisible;
      },
      get applianceAudio() {
        return applianceAudio;
      },
      get tapeStartup() {
        return tapeStartup;
      },
    },
    transportState: {
      get adventIndexSearch() {
        return adventIndexSearch;
      },
      set adventIndexSearch(value) {
        adventIndexSearch = value;
      },
      get indexArmed() {
        return indexArmed;
      },
      set indexArmed(value) {
        indexArmed = value;
      },
      get adventRecordHead() {
        return adventRecordHead;
      },
      set adventRecordHead(value) {
        adventRecordHead = value;
      },
      get nextSnowSave() {
        return nextSnowSave;
      },
      set nextSnowSave(value) {
        nextSnowSave = value;
      },
      get stopArmed() {
        return stopArmed;
      },
      set stopArmed(value) {
        stopArmed = value;
      },
      get tapeCounterZero() {
        return tapeCounterZero;
      },
      set tapeCounterZero(value) {
        tapeCounterZero = value;
      },
    },
  });
  const { endSceneTouch } = bindScenePointer({
    canvas,
    scene,
    tapeRepair,
    tapeHeld,
    pickTV,
    workspaceStickerHit,
    tapeEraseTabHit,
    tapeReelHit,
    starAt,
    advent,
    pointerRay,
    adventEnabled,
    cassette,
    shelfTapeHit,
    ejectedTapeHit,
    shelfRemoteHit,
    tapeInspect,
    pointerHitsHeldTape,
    tapeMechanismHit,
    tapeLid,
    cancelSceneDrag,
    setCanvasCursor,
    requestDraw,
    reelPress,
    aimReelPress,
    grabStar,
    pick,
    beginDeckFlap,
    magnify,
    movePointerParallax,
    hoverScene,
    moveGrabbedStar,
    pushDeckFlap,
    allowedDay,
    drawerPullDistance,
    drawers,
    command,
    liftRemote,
    followShelfCassette,
    playCassetteLid,
    lidDragTravel,
    orbitQuality,
    orientCassette,
    chaletMinPitch,
    debugTreeTap,
    releaseStar,
    releaseDeckFlap,
    breakEraseTab,
    releaseReelPress,
    releaseWorkspaceSticker,
    toggle,
    finishDrawerChange,
    cassetteSlotDrop,
    cancelShelfCassette,
    inspectCassette,
    openTVAudio,
    finishLidDrag,
    stickerAim,
    unlockTapeLid,
    moveTapeLid,
    insertHeldTape,
    finishCassetteInspection,
    stickerPlacement,
    openAdventDay,
    saveAdvent,
    tapCRT,
    sceneState: {
      get camera() {
        return camera;
      },
      get az() {
        return az;
      },
      set az(value) {
        az = value;
      },
      get el() {
        return el;
      },
      set el(value) {
        el = value;
      },
      get inspecting() {
        return inspecting;
      },
      get drawerCameraTransfer() {
        return drawerCameraTransfer;
      },
      set drawerCameraTransfer(value) {
        drawerCameraTransfer = value;
      },
      get screenApproach() {
        return screenApproach;
      },
      set screenApproach(value) {
        screenApproach = value;
      },
    },
    gestureState: {
      get drag() {
        return drag;
      },
      set drag(value) {
        drag = value;
      },
      get stickerRotationDrag() {
        return stickerRotationDrag;
      },
      get latchHovered() {
        return latchHovered;
      },
      set latchHovered(value) {
        latchHovered = value;
      },
    },
    remoteState: {
      get remoteInHand() {
        return remoteInHand;
      },
      get remoteExtraction() {
        return remoteExtraction;
      },
    },
    tapeState: {
      get tapeProp() {
        return tapeProp;
      },
    },
  });
  updateTVControls();
  document.querySelector('#show-sticker-sheet').onclick = () =>
    document.querySelector('#sticker-sheet').showModal();
  new ResizeObserver(() => {
    remoteSafeBottom = Number.parseFloat(getComputedStyle(layout).getPropertyValue('--remote-safe-bottom')) || 0;
    requestDraw();
  }).observe(canvas);
  if (typeof IntersectionObserver === 'function') {
    const monitor = new IntersectionObserver(([entry]) => {
      stageVisible = entry.isIntersecting;
      requestDraw();
    });
    monitor.observe(canvas);
  }
  if (sceneDemo === 'vhs') inspectCassette(true);
  if (sceneDemo === 'reparation-vhs') {
    document.title = 'Chalet de l’Avent · Réparation de la VHS';
    replayTapeRepair.hidden = false;
    replayTapeRepair.onclick = () => beginTapeRepair(true);
    beginTapeRepair(true, false);
  }
  bindContextRecovery(canvas, {
    pause() {
      rendererPaused = true;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      onReady();
    },
  });
  scheduleStageTick(20);
  requestDraw();
}

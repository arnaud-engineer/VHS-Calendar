import { clamp } from './vecteurs.js';

// Souris, stylet et toucher utilisent les mêmes gestes. Le pincement annule le geste à un doigt.
export function bindScenePointer({
  sceneState,
  gestureState,
  remoteState,
  tapeState,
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
}) {
  const sceneTouches = new Map();
  let scenePinching = false,
    pinchDistance = 0;
  function sceneTouchDistance() {
    const [a, b] = sceneTouches.values();
    return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  }
  function endSceneTouch(event) {
    if (!sceneTouches.delete(event.pointerId)) return false;
    const wasPinching = scenePinching;
    pinchDistance = sceneTouchDistance();
    if (sceneTouches.size < 2) scenePinching = false;
    if (wasPinching && sceneTouches.size === 1 && event.type === 'pointerup' && !advent.reveal) {
      // Le doigt qui reste repart de la vue actuelle et ne peut pas déclencher un clic.
      const [[id, [x, y]]] = sceneTouches;
      gestureState.drag = {
        id,
        x,
        y,
        az: sceneState.az,
        el: sceneState.el,
        moved: true,
        holding: tapeHeld(),
        yaw: tapeInspect.yaw,
        pitch: tapeInspect.pitch,
        roll: tapeInspect.roll,
      };
    }
    return wasPinching;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (tapeRepair.motion || e.button !== 0 || gestureState.stickerRotationDrag) return;
    if (e.pointerType === 'touch') {
      sceneTouches.set(e.pointerId, [e.clientX, e.clientY]);
      if (sceneTouches.size > 1) {
        if (!scenePinching) cancelSceneDrag();
        scenePinching = true;
        pinchDistance = sceneTouchDistance();
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    if (!tapeHeld() && pickTV(e) === 'mains') {
      gestureState.drag = { id: e.pointerId, mains: true, x: e.clientX, y: e.clientY };
      return;
    }
    if (workspaceStickerHit(e)) {
      gestureState.drag = { id: e.pointerId, sticker: true, x: e.clientX, y: e.clientY };
      advent.placing.pointer = [e.clientX, e.clientY];
      setCanvasCursor('grabbing');
      requestDraw();
      return;
    }
    if (!e.shiftKey && tapeEraseTabHit(e)) {
      gestureState.drag = { id: e.pointerId, eraseTab: true, x: e.clientX, y: e.clientY };
      return;
    }
    const reel = !e.shiftKey && tapeReelHit(e);
    if (reel) {
      gestureState.drag = { id: e.pointerId, reel };
      Object.assign(reelPress, { side: reel, start: performance.now(), release: null });
      aimReelPress(e, reel, true);
      requestDraw();
      return;
    }
    const star = starAt(e);
    if (star) {
      const gesture = { id: e.pointerId, star, x: e.clientX, y: e.clientY, moved: false };
      gestureState.drag = gesture;
      gesture.timer = setTimeout(() => grabStar(gesture), 240);
      return;
    }
    const shelfRay =
      sceneState.camera && !advent.reveal && !tapeHeld()
        ? pointerRay(e, canvas.getBoundingClientRect())
        : null;
    const tape =
      shelfRay &&
      adventEnabled &&
      !sceneState.inspecting &&
      cassette.phase === 'empty' &&
      Math.cos(sceneState.az) > 0.35 &&
      shelfTapeHit(shelfRay);
    const ejectedTape = shelfRay && ejectedTapeHit(shelfRay);
    const remote = shelfRay && !ejectedTape && shelfRemoteHit(shelfRay);
    gestureState.drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      az: sceneState.az,
      el: sceneState.el,
      moved: false,
      tape,
      ejectedTape,
      remote,
      holding: tapeHeld(),
      yaw: tapeInspect.yaw,
      pitch: tapeInspect.pitch,
      roll: tapeInspect.roll,
      rollOnly: e.shiftKey,
      startedAt: performance.now(),
      insertDay: !e.shiftKey && tapeInspect.insertDay && pointerHitsHeldTape(e) ? tapeInspect.insertDay : 0,
    };
    if (!gestureState.drag.rollOnly && !gestureState.drag.holding && !tape && !ejectedTape && !remote) {
      gestureState.drag.drawer = pick(e) || null;
      if (!gestureState.drag.drawer && pickTV(e) === 'deckFlap') {
        gestureState.drag.deckFlap = true;
        beginDeckFlap();
        setCanvasCursor('pointer');
      }
    }
    if (!gestureState.drag.rollOnly && tapeMechanismHit(e) === 'lid')
      gestureState.drag.lidAngle = tapeLid.angle;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (sceneTouches.has(e.pointerId)) {
      sceneTouches.set(e.pointerId, [e.clientX, e.clientY]);
      if (scenePinching) {
        const distance = sceneTouchDistance();
        if (distance > 8 && pinchDistance > 8 && distance !== pinchDistance)
          magnify(distance / pinchDistance);
        pinchDistance = distance;
        return;
      }
    }
    if (!gestureState.drag) {
      if (e.pointerType === 'touch') return;
      movePointerParallax(e);
      if (tapeHeld()) {
        const mechanism = tapeMechanismHit(e);
        const onEraseTab = tapeEraseTabHit(e);
        const hovered = e.pointerType !== 'touch' && typeof mechanism === 'number' ? mechanism : 0;
        if (hovered !== gestureState.latchHovered) {
          gestureState.latchHovered = hovered;
          requestDraw();
        }
        const onTape = pointerHitsHeldTape(e);
        setCanvasCursor(
          mechanism || onEraseTab || tapeReelHit(e) || (onTape && tapeInspect.insertDay)
            ? 'pointer'
            : onTape || workspaceStickerHit(e)
              ? 'grab'
              : 'default'
        );
      } else hoverScene(e);
      return;
    }
    if (gestureState.drag.id !== e.pointerId || gestureState.drag.mains) return;
    if (gestureState.drag.star) {
      gestureState.drag.pointer = e;
      gestureState.drag.moved ||=
        Math.hypot(e.clientX - gestureState.drag.x, e.clientY - gestureState.drag.y) > 6;
      if (gestureState.drag.grip) moveGrabbedStar(gestureState.drag, e);
      return;
    }
    if (gestureState.drag.eraseTab) {
      gestureState.drag.moved ||=
        Math.hypot(e.clientX - gestureState.drag.x, e.clientY - gestureState.drag.y) > 5;
      return;
    }
    if (gestureState.drag.reel) {
      aimReelPress(e, gestureState.drag.reel);
      requestDraw();
      return;
    }
    if (gestureState.drag.sticker) {
      if (advent.placing) {
        orbitQuality.noteInput();
        advent.placing.pointer = [e.clientX, e.clientY];
        requestDraw();
      }
      return;
    }
    const x = e.clientX - gestureState.drag.x,
      y = e.clientY - gestureState.drag.y;
    if (gestureState.drag.deckFlap) {
      const travel = clamp(canvas.clientHeight * 0.055, 20, 55);
      pushDeckFlap(0.24 - y / travel);
      return;
    }
    const distance = Math.hypot(x, y);
    if (distance > 5) gestureState.drag.moved = true;
    if (gestureState.drag.drawer && gestureState.drag.moved) {
      if (allowedDay(gestureState.drag.drawer) && !advent.open && !advent.queued && !advent.reveal) {
        if (!gestureState.drag.drawerAxis) {
          const drawer = drawers[gestureState.drag.drawer];
          gestureState.drag.drawerFrom = drawer.distance;
          gestureState.drag.drawerAxis = drawer.pullAxis ?? [x / distance, y / distance];
          for (const other of drawers) {
            if (other !== drawer) {
              other.ajar = 0;
              other.pullAxis = null;
            }
          }
        }
        gestureState.drag.drawerPull = drawerPullDistance(gestureState.drag, e);
        orbitQuality.noteInput();
        setCanvasCursor('grabbing');
        requestDraw();
      }
      return;
    }
    if (gestureState.drag.ejectedTape) {
      if (gestureState.drag.moved && cassette.phase === 'out') {
        command('removeTape');
        setCanvasCursor('grabbing');
      }
      return;
    }
    if (gestureState.drag.remote) {
      if (gestureState.drag.moved && !remoteState.remoteInHand && remoteState.remoteExtraction === null) {
        liftRemote();
        setCanvasCursor('grabbing');
      }
      return;
    }
    if (gestureState.drag.tape) {
      if (gestureState.drag.moved && (tapeInspect.state === 'stored' || tapeInspect.state === 'carry')) {
        orbitQuality.noteInput();
        followShelfCassette(gestureState.drag, e);
      }
      return;
    }
    if (gestureState.drag.holding) {
      if (tapeInspect.state !== 'held' || advent.placing?.placed) return;
      if (gestureState.drag.moved && gestureState.drag.lidAngle !== undefined) {
        orbitQuality.noteInput();
        if (!gestureState.drag.lidTravel) {
          tapeInspect.turn = null;
          tapeLid.start = null;
          gestureState.drag.lidTravel = lidDragTravel();
          setCanvasCursor('grabbing');
        }
        const [dx, dy] = gestureState.drag.lidTravel;
        const wasFullyOpen = tapeLid.angle === scene.tapeLidOpen;
        tapeLid.angle = clamp(
          gestureState.drag.lidAngle + (scene.tapeLidOpen * (x * dx + y * dy)) / (dx * dx + dy * dy),
          0,
          scene.tapeLidOpen
        );
        if (!wasFullyOpen && tapeLid.angle === scene.tapeLidOpen) playCassetteLid(true);
        gestureState.drag.lidOpened ||= tapeLid.angle > 0;
        tapeLid.target = tapeLid.angle;
      } else if (gestureState.drag.moved) {
        orbitQuality.noteInput();
        if (gestureState.drag.rollOnly)
          orientCassette(gestureState.drag.yaw, gestureState.drag.pitch, gestureState.drag.roll + x * 0.012);
        else
          orientCassette(
            gestureState.drag.yaw + x * 0.012,
            gestureState.drag.pitch + y * 0.012,
            gestureState.drag.roll
          );
      }
      requestDraw();
      return;
    }
    if (gestureState.drag.moved && !advent.reveal) {
      sceneState.drawerCameraTransfer = null;
      sceneState.screenApproach = null;
      sceneState.az = Math.atan2(
        Math.sin(gestureState.drag.az - x * 0.008),
        Math.cos(gestureState.drag.az - x * 0.008)
      );
      sceneState.el = clamp(
        gestureState.drag.el + y * 0.007,
        sceneState.inspecting ? -0.29 : chaletMinPitch,
        1.17
      );
      orbitQuality.noteInput();
      requestDraw();
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (endSceneTouch(e) || !gestureState.drag || gestureState.drag.id !== e.pointerId) return;
    if (gestureState.drag.mains) {
      const press =
        Math.hypot(e.clientX - gestureState.drag.x, e.clientY - gestureState.drag.y) <= 9 &&
        pickTV(e) === 'mains';
      gestureState.drag = null;
      if (press) command('mains');
      return;
    }
    if (gestureState.drag.star) {
      releaseStar(gestureState.drag, e);
      gestureState.drag = null;
      return;
    }
    if (gestureState.drag.deckFlap) {
      releaseDeckFlap();
      gestureState.drag = null;
      return;
    }
    if (debugTreeTap(e)) {
      gestureState.drag = null;
      return;
    }
    if (gestureState.drag.eraseTab) {
      if (
        !gestureState.drag.moved &&
        Math.hypot(e.clientX - gestureState.drag.x, e.clientY - gestureState.drag.y) <= 5 &&
        tapeEraseTabHit(e)
      )
        breakEraseTab();
      gestureState.drag = null;
      return;
    }
    if (gestureState.drag.reel) {
      releaseReelPress();
      gestureState.drag = null;
      return;
    }
    if (gestureState.drag.sticker) {
      const moved = Math.hypot(e.clientX - gestureState.drag.x, e.clientY - gestureState.drag.y) > 5;
      gestureState.drag = null;
      releaseWorkspaceSticker(e, !moved);
      setCanvasCursor('grab');
      return;
    }
    if (gestureState.drag.ejectedTape) {
      gestureState.drag = null;
      command('removeTape');
      setCanvasCursor('grab');
      return;
    }
    if (gestureState.drag.drawer && gestureState.drag.moved) {
      const day = gestureState.drag.drawer;
      const axis = gestureState.drag.drawerAxis;
      const distance = axis ? drawerPullDistance(gestureState.drag, e) : 0;
      const movedFar = Math.hypot(e.clientX - gestureState.drag.x, e.clientY - gestureState.drag.y) >= 24;
      gestureState.drag = null;
      if (axis && distance < 0.42) {
        drawers[day].ajar = distance;
        drawers[day].pullAxis = distance ? axis : null;
      } else if ((axis || movedFar) && advent.open !== day) {
        toggle(day, false);
        finishDrawerChange();
        if (axis && advent.open === day) drawers[day].openDistance = distance;
      }
      requestDraw();
      return;
    }
    if (gestureState.drag.tape && gestureState.drag.moved) {
      if (tapeInspect.state === 'carry' && cassetteSlotDrop(e)) {
        followShelfCassette(gestureState.drag, e);
        openTVAudio();
        Object.assign(tapeInspect, {
          from: tapeState.tapeProp,
          state: 'insert',
          start: performance.now(),
          insertDay: 0,
          shelfDrop: true,
        });
        requestDraw();
      } else if (tapeInspect.state === 'carry') cancelShelfCassette();
      else if (tapeInspect.state === 'stored') inspectCassette();
      gestureState.drag = null;
      setCanvasCursor('grab');
      return;
    }
    if (advent.reveal && !gestureState.drag.moved) {
      const day = pick(e);
      if (day) toggle(day);
      gestureState.drag = null;
      return;
    }
    if (gestureState.drag.holding) {
      if (gestureState.drag.lidTravel) {
        finishLidDrag();
        gestureState.drag = null;
        return;
      }
      if (!gestureState.drag.moved) {
        const mechanism = tapeMechanismHit(e);
        if (mechanism) {
          if (typeof mechanism === 'number') unlockTapeLid(mechanism);
          else moveTapeLid();
          gestureState.drag = null;
          return;
        }
        if (
          gestureState.drag.insertDay &&
          gestureState.drag.insertDay === tapeInspect.insertDay &&
          pointerHitsHeldTape(e)
        ) {
          const distance = Math.hypot(e.clientX - gestureState.drag.x, e.clientY - gestureState.drag.y);
          if (distance <= 5 && performance.now() - gestureState.drag.startedAt < 320) insertHeldTape();
          gestureState.drag = null;
          return;
        }
        const aim = stickerAim(e);
        if (!aim && !pointerHitsHeldTape(e)) {
          finishCassetteInspection();
          gestureState.drag = null;
          return;
        }
        if (advent.placing?.keyboard && advent.placing.placed === undefined) {
          advent.placing.pointer = [e.clientX, e.clientY];
          releaseWorkspaceSticker(e);
        } else if (aim && !advent.placing) {
          for (const [day, mark] of advent.marks) {
            const parts = stickerPlacement(mark, day)?.parts ?? [];
            if (
              parts.some(
                ({ name, bounds: [left, right, front, back] }) =>
                  (aim[2] ?? 'top') === name &&
                  aim[0] >= left &&
                  aim[0] <= right &&
                  aim[1] >= front &&
                  aim[1] <= back
              )
            ) {
              if (allowedDay(day)) {
                advent.sticker = day;
                openAdventDay(day);
                saveAdvent();
              }
              break;
            }
          }
        }
      }
      gestureState.drag = null;
      return;
    }
    if (gestureState.drag.remote) {
      if (!gestureState.drag.moved && shelfRemoteHit(pointerRay(e, canvas.getBoundingClientRect())))
        liftRemote();
      gestureState.drag = null;
      setCanvasCursor('grab');
      return;
    }
    if (!gestureState.drag.moved) {
      if (gestureState.drag.tape) {
        command('tape');
        gestureState.drag = null;
        requestDraw();
        return;
      }
      const day = pick(e);
      if (day) toggle(day);
      else {
        const action = pickTV(e);
        if (action === 'glass') tapCRT();
        else if (action) command(action);
      }
    }
    gestureState.drag = null;
    requestDraw();
  });
  return { endSceneTouch };
}

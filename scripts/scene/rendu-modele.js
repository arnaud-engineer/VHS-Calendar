import { createSceneMeshes } from './maillages.js?v=26';
import { add, blendPoint, cross, dot, mul, sub, transform, unit } from './vecteurs.js';

export function createModelRenderer({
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
}) {
  const {
    depthPos,
    pos,
    normal,
    lightFramebuffer,
    mapSize,
    groundReady,
    lightBasis,
    depthU,
    groundSize,
    groundTargets,
    depthMap,
    groundXY,
    groundU,
    blurXY,
    blurU,
    groundTextures,
    u,
    floorGeometry,
    printedLabels,
    badgeMap,
  } = webgl;
  let frame;
  let floorReady = false;
  function canDraw(group) {
    const { cassetteDemo, remoteInHand, inspecting, tapeProp } = frame;
    if (scene.creditGroups.includes(group)) return creditPoses.has(group);
    if (cassetteDemo) return group === scene.tv.tape;
    return (
      (group !== scene.storedRemote || !remoteInHand) &&
      (group !== scene.storedTape || (adventEnabled && cassette.phase === 'empty' && !tapeHeld())) &&
      (!inspecting || scene.tv.groups.includes(group)) &&
      ((group !== scene.tv.carriage && group !== scene.tv.guides) || cassettePose.hatch > 0.025) &&
      (group !== scene.tv.tape || cassettePose.visible || tapeProp)
    );
  }
  function setMeshTransform(uniforms, group) {
    const { remoteTravel } = frame;
    const hatch = group === scene.tv.hatch;
    const angle = hatch ? cassettePose.hatch : 0;
    gl.uniform2f(uniforms.hatchRotation, Math.cos(angle), Math.sin(angle));
    const yaw =
      group === scene.storedTape ? scene.shelfYaw : group === scene.tv.tape ? cassettePose.yaw || 0 : 0;
    gl.uniform2f(uniforms.tapeRotation, Math.cos(yaw), Math.sin(yaw));
    const mail = creditPoses.get(group);
    if (mail) {
      const basis = mail.basis.map(
        (value, index) => value * (index >= 3 && index < 6 ? (mail.scaleY ?? mail.scale) : mail.scale)
      );
      gl.uniformMatrix3fv(uniforms.objectBasis, false, basis);
      gl.uniform3fv(uniforms.shift, mail.center);
      return;
    }
    const star = hangingStars.get(group);
    if (star) {
      const up = unit(sub(star.anchor, star.point));
      const forward = unit(cross([1, 0, 0], up));
      const right = cross(up, forward);
      const basis = [...right, ...up, ...forward];
      gl.uniformMatrix3fv(uniforms.objectBasis, false, basis);
      gl.uniform3fv(uniforms.shift, sub(star.anchor, transform(basis, star.anchor)));
      return;
    }
    gl.uniformMatrix3fv(uniforms.objectBasis, false, identityBasis);
    if (group === scene.storedRemote) gl.uniform3f(uniforms.shift, 0, 0, remoteTravel);
    else if (group === scene.storedTape) gl.uniform3fv(uniforms.shift, shelfTapeShift);
    else if (group === scene.tv.tape)
      gl.uniform3f(uniforms.shift, cassettePose.x || 0, cassettePose.y, cassettePose.z);
    else if (group === scene.tv.carriage)
      gl.uniform3f(uniforms.shift, 0, cassettePose.y, -0.49 * cassettePose.carriage);
    else if (group === scene.tv.guides)
      gl.uniform3f(uniforms.shift, 0, -0.028 * cassettePose.thread, -0.31 * cassettePose.thread);
    else gl.uniform3f(uniforms.shift, 0, 0, drawers[group]?.distance ?? 0);
  }
  let geometryOffset = -1;
  function drawGeometry(start, count, offset, shadow = false) {
    if (offset !== geometryOffset) {
      gl.vertexAttribPointer(shadow ? depthPos : pos, 3, gl.FLOAT, false, geometryStride, offset);
      if (!shadow) gl.vertexAttribPointer(normal, 3, gl.BYTE, true, geometryStride, offset + 12);
      geometryOffset = offset;
    }
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, start * 2);
  }
  const nonCasters = new Set([
    'tape_erase_tab',
    'tape_erase_fracture',
    'advent_sticker',
    'advent_number',
    'tape_sticker',
    'tape_clear',
    'tape_reel_clear',
    'tape_paper',
    'tape_label',
    'tape_print',
    'tape_rule',
    'tv_wordmark',
    'tv_label',
    'vhs_ink',
  ]);
  function drawShadowMap() {
    const { tapeProp, tapeRepairMotion } = frame;
    gl.useProgram(depthProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lightFramebuffer);
    gl.viewport(0, 0, mapSize, mapSize);
    gl.clearColor(1, 1, 1, 1);
    gl.disable(gl.BLEND);
    gl.disable(gl.DITHER);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
    gl.enableVertexAttribArray(depthPos);
    geometryOffset = -1;
    for (const name of lightBasis) gl.uniform3fv(depthU[name], basis[name]);
    let previousGroup;
    for (const [group, start, count, offset] of shadowMeshes) {
      const enchantedTape = group === scene.tv.tape && tapeProp && tapeRepairMotion;
      if ((group === scene.tv.tape && tapeProp && !enchantedTape) || !canDraw(group)) continue;
      if (group !== previousGroup) {
        if (enchantedTape) {
          gl.uniformMatrix3fv(depthU.objectBasis, false, tapeProp.basis);
          gl.uniform3fv(depthU.shift, sub(tapeProp.center, transform(tapeProp.basis, tapeOrigin)));
          gl.uniform2f(depthU.tapeRotation, 1, 0);
          gl.uniform2f(depthU.hatchRotation, 1, 0);
        } else setMeshTransform(depthU, group);
        previousGroup = group;
      }
      drawGeometry(start, count, offset, true);
    }
    gl.disableVertexAttribArray(depthPos);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DITHER);
    if (groundReady) drawGroundMaps();
  }
  function drawGroundMaps() {
    const { inspecting } = frame;
    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.viewport(0, 0, groundSize, groundSize);
    gl.bindFramebuffer(gl.FRAMEBUFFER, groundTargets[0].target);
    gl.bindTexture(gl.TEXTURE_2D, depthMap);
    fullPass(groundProgram, groundXY);
    for (const name of lightBasis) gl.uniform3fv(groundU[name], basis[name]);
    gl.uniform1i(groundU.keyDepth, 0);
    gl.uniform1f(groundU.planeY, inspecting ? 1.895 : -0.005);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(groundXY);
    fullPass(blurProgram, blurXY);
    gl.uniform1i(blurU.image, 0);
    for (let i = 0; i < 2; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, groundTargets[i + 1].target);
      gl.bindTexture(gl.TEXTURE_2D, groundTextures[i]);
      const spacing = (inspecting ? 3.4 : 2.9) / groundSize;
      gl.uniform2f(blurU.stepUV, i === 0 ? spacing : 0, i === 1 ? spacing : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disableVertexAttribArray(blurXY);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  function drawFloorShadow() {
    const { inspecting } = frame;
    if (inspecting) {
      gl.bindBuffer(gl.ARRAY_BUFFER, floorGeometry);
      if (!floorReady) {
        const corners = [
          [-13, -13],
          [13, -13],
          [-13, 13],
          [13, 13],
        ];
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array(corners.flatMap(([x, z]) => [x, 1.895, z, 0, 1, 0])),
          gl.STATIC_DRAW
        );
        floorReady = true;
      }
      gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 24, 12);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
      geometryOffset = -1;
    }
    gl.uniform3f(u.shift, 0, 0, 0);
    gl.uniform1f(u.screen, 0);
    gl.uniform1f(u.deckScreen, 0);
    gl.uniform1f(u.deckLight, 0);
    gl.uniform1f(u.floorPass, 1);
    gl.uniform1f(u.tapeWindow, 0);
    gl.uniform2f(u.hatchRotation, 1, 0);
    gl.uniform2f(u.tapeRotation, 1, 0);
    gl.uniformMatrix3fv(u.objectBasis, false, identityBasis);
    gl.uniform2f(u.stickerSplit, 0, 0);
    gl.uniform4f(u.stickerClip, 0, 0, -1, 1);
    gl.uniform1f(u.stickerAdhered, 0);
    gl.uniform1f(u.stickerFill, 0);
    gl.uniform4f(u.stickerHoverShadow, 0, 0, 0, 0);
    gl.uniform1f(u.floorLevel, inspecting ? 1 : 0);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (inspecting) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    else for (const [, , start, count, offset] of terrainMeshes) drawGeometry(start, count, offset);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  const {
    mouldedPlastic,
    terrainMeshes,
    treeHidden,
    treeCullVolumes,
    updateTreeVisibility,
    glassMeshes,
    opaqueMeshes,
    emissionMeshes,
    shadowMeshes,
    stickerMeshes,
    noHoverShadow,
    noDrawerCenter,
    windingScale,
    drawerCullVolumes,
    shelfTapeCullVolume,
    shelfRemoteCullVolume,
  } = createSceneMeshes({
    scene,
    raw,
    rawIndices,
    geometryStride,
    hangingStars,
    garlandMaterials,
    nonCasters,
  });
  const shelfTapeDetail = new Map();
  for (const [start, reducedStart, reducedCount] of scene.shelfTapeDetail ?? []) {
    if ((reducedStart + reducedCount) * Uint16Array.BYTES_PER_ELEMENT <= rawIndices.byteLength)
      shelfTapeDetail.set(start, [reducedStart, reducedCount]);
  }
  let useReducedShelfTape = false;
  const culledGroups = new Set();
  const culledTrees = treeCullVolumes.map(() => false);
  function cullSceneMeshes() {
    const { inspecting, cassetteDemo, zoom, screenCloseup, drawerCameraTransfer, camera } = frame;
    culledGroups.clear();
    useReducedShelfTape = false;
    if (inspecting || cassetteDemo) return;
    const { eye, forward, right, up, mag } = camera;
    const planes = [
      forward,
      add(forward, mul(right, mag[0])),
      sub(forward, mul(right, mag[0])),
      add(forward, mul(up, mag[1])),
      sub(forward, mul(up, mag[1])),
    ];
    const offsets = planes.map((plane) => dot(plane, eye));
    function outsideView([[x, y, z], [hx, hy, hz]], depth = 0) {
      return planes.some(
        ([nx, ny, nz], index) =>
          x * nx + y * ny + (z + depth) * nz - offsets[index] +
            Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz < 0
      );
    }
    treeCullVolumes.forEach((volume, index) => {
      culledTrees[index] = volume !== null && outsideView(volume);
    });
    if (outsideView(shelfTapeCullVolume)) culledGroups.add(scene.storedTape);
    else if (frame.allowShelfDetailReduction && shelfTapeDetail.size) {
      const [center, half] = shelfTapeCullVolume;
      const front = dot(sub(center, eye), forward) - dot(half, forward.map(Math.abs));
      // Au-delà d’environ un pixel par cellule, la cassette garde ses détails fins.
      useReducedShelfTape = front * 124 > frame.pixelsPerProjectionUnit;
    }
    if (outsideView(shelfRemoteCullVolume, frame.remoteTravel)) culledGroups.add(scene.storedRemote);
    if (zoom < 1.13 && !screenCloseup && !advent.reveal && !drawerCameraTransfer) return;
    for (const [day, volume] of drawerCullVolumes) {
      if (outsideView(volume, drawers[day].distance)) culledGroups.add(day);
    }
  }
  const defaultFinishes = [
    [0.56, 0, 0],
    [0.26, 0, 0],
    [0.22, 0, 0],
    [0.79, 0, 0],
  ];
  function drawModel(emissionOnly, glassOnly = false, windingProgress = 0) {
    const {
      cassetteDemo,
      inspecting,
      tapeProp,
      stickerModels,
      eraseTabBroken,
      eraseTabBreak,
      eraseTabPose,
      garlandStrength,
      latchHovered,
      hoverShadow,
    } = frame;
    gl.uniform1f(u.floorPass, 0);
    gl.uniform1f(u.shadeMode, emissionOnly ? 1 : 0);
    gl.uniform1f(u.creditPrint, 0);
    const indicators = frontIndicators();
    let hintedDrawer = 0;
    if (
      !emissionOnly &&
      !glassOnly &&
      adventEnabled &&
      guideFirstDrawer &&
      !advent.marks.size &&
      !tapeHeld() &&
      !inspecting
    ) {
      const today = calendarDate();
      const day = today.getMonth() === 11 ? Math.min(today.getDate(), 24) : 1;
      if (allowedDay(day, today)) hintedDrawer = day;
    }
    gl.uniform1f(u.hintedDrawer, hintedDrawer);
    if (hintedDrawer) gl.uniform2fv(u.hintedDrawerCenter, scene.drawers[hintedDrawer]);
    const redGlow = standbyGlow(Date.now());
    const stickers =
      cassetteDemo || emissionOnly || glassOnly
        ? []
        : stickerModels.flatMap((object) =>
            [
              ...(scene.stickerNames[object.day] ? [] : stickerMeshes.get(scene.stickerGroup)),
              ...stickerMeshes.get(scene.stickerGroup + object.day),
            ].map((range) => [...range, object])
          );
    const meshes = glassOnly ? glassMeshes : emissionOnly ? emissionMeshes : opaqueMeshes;
    let lastGroup,
      lastTransform,
      lastStencil,
      lastWinding = 0;
    let lastWindow,
      lastOptics,
      lastSurface,
      lastFinish,
      lastChrome,
      lastEmission,
      lastDeckLight,
      lastCreditPrint = 0;
    let lastPaperPose, lastHeldTape, lastHoverShadow, lastDrawer;
    const maskFoldedDecals =
      stickers.some(([, , , , , sticker]) => sticker.onShell && sticker.clip) &&
      (webgl.post || gl.getContextAttributes()?.stencil);
    if (maskFoldedDecals) {
      gl.enable(gl.STENCIL_TEST);
      gl.clear(gl.STENCIL_BUFFER_BIT);
    }
    const looseSticker = advent.reveal?.retract?.seated
      ? undefined
      : (advent.reveal?.day ?? advent.placing?.day ?? advent.awaitingTape?.day);
    for (const [group, material, start, count, offset, sticker, reelSide, tree] of stickers.length
      ? [...meshes, ...stickers]
      : meshes) {
      if (treeHidden[tree] || culledTrees[tree]) continue;
      const reduced = useReducedShelfTape && group === scene.storedTape && shelfTapeDetail.get(start);
      if (reduced?.[1] === 0) continue;
      if (material === 'tape_erase_fracture' && (!eraseTabBroken || (eraseTabBreak && !eraseTabBreak.launch)))
        continue;
      const eraseTab = material === 'tape_erase_tab';
      const fallingTab = eraseTab && group === scene.tv.tape && eraseTabPose;
      if (eraseTab && eraseTabBroken && !fallingTab) continue;
      if (!sticker && !fallingTab && (!canDraw(group) || culledGroups.has(group))) continue;
      const liner = material === 'sticker_art_liner';
      if (liner && sticker?.applied) continue;
      const printedSticker = material.startsWith('sticker_art_');
      if (
        (material === 'advent_sticker' || material === 'advent_number' || printedSticker) &&
        (advent.marks.has(group) || (adventEnabled && looseSticker === group))
      )
        continue;
      const indicator = indicators[material];
      const bulb = garlandMaterials.indexOf(material);
      const emitted =
        bulb >= 0
          ? (group === scene.winterGroup ? 2.1 : 1.65) * garlandStrength[bulb]
          : material === 'light'
            ? 3
            : material === 'ceiling_diffuser'
              ? 0.15
              : material === 'tv_standby'
                ? 2.7 * redGlow
                : indicator
                  ? 2.7
                  : 0;
      const isScreen = material === 'crt',
        isDeckScreen = material === 'tv_display';
      if (emissionOnly && !emitted && !isScreen && !isDeckScreen) continue;
      const badge = material === 'tape_scotch_badge';
      const frontLabel = printedLabels[material];
      if (frontLabel && !frontLabel.ready) continue;
      const windowKind = glassOnly ? (material === 'tape_clear' ? 1 : 2) : 0;
      if (windowKind !== lastWindow) {
        gl.uniform1f(u.tapeWindow, windowKind);
        lastWindow = windowKind;
      }
      const packedSide = ((material === 'tape_band' || material === 'tape_band_edge') && reelSide) || 0;
      if (packedSide !== lastWinding) {
        gl.uniform3f(
          u.windingPack,
          packedSide * scene.tapeReel[0],
          tapeOrigin[2] + scene.tapeReel[1],
          packedSide ? windingScale(packedSide, windingProgress) : 1
        );
        lastWinding = packedSide;
      }
      const winding =
        material === 'tape_band' || material === 'tape_band_edge' || material === 'tape_reel_base';
      const vhsOptics = frontLabel
        ? frontLabel.optics
        : badge
          ? 3
          : material === 'tape_exposed_band'
            ? 2
            : material === 'tape_paper'
              ? 1
              : winding
                ? 4
                : 0;
      if (vhsOptics !== lastOptics) {
        gl.uniform1f(u.vhsOptics, vhsOptics);
        lastOptics = vhsOptics;
      }
      const heldTape = group === scene.tv.tape && tapeProp;
      if (maskFoldedDecals) {
        const stencil =
          sticker?.onShell && sticker.clip
            ? 2
            : !sticker && (group === scene.tv.tape || group === scene.storedTape)
              ? 1
              : 0;
        if (stencil !== lastStencil) {
          gl.stencilFunc(stencil === 2 ? gl.EQUAL : gl.ALWAYS, 1, 0xff);
          gl.stencilOp(gl.KEEP, gl.KEEP, stencil === 1 ? gl.REPLACE : gl.KEEP);
          lastStencil = stencil;
        }
      }
      if (group !== lastGroup) {
        const paper = group === creditTop || group === creditBottom;
        const paperPose = paper ? creditPoses.get(group) : undefined;
        if (paperPose !== lastPaperPose || lastGroup === undefined) {
          gl.uniform2f(u.creditFlex, paperPose?.flex ?? 0, paperPose?.twist ?? 0);
          lastPaperPose = paperPose;
        }
        if (paper) {
          gl.activeTexture(gl.TEXTURE7);
          gl.bindTexture(gl.TEXTURE_2D, creditPrintMap);
          gl.activeTexture(gl.TEXTURE0);
        }
        if (heldTape !== lastHeldTape) {
          gl.uniform1f(u.vhsInspect, heldTape ? 1 : 0);
          lastHeldTape = heldTape;
        }
        const hover = heldTape && hoverShadow ? hoverShadow : noHoverShadow;
        if (hover !== lastHoverShadow) {
          gl.uniform4fv(u.stickerHoverShadow, hover);
          lastHoverShadow = hover;
        }
        const center = scene.drawers[group];
        const drawer = center ? group : 0;
        if (drawer !== lastDrawer) {
          gl.uniform2fv(u.drawerCenter, center ?? noDrawerCenter);
          gl.uniform1f(u.drawerFinish, drawer);
          lastDrawer = drawer;
        }
      }
      if (badge || frontLabel) {
        const placement = frontLabel || scene.badge;
        gl.uniform3fv(u.badgeOrigin, placement.tape);
        gl.uniform3f(u.badgeAxis, 1, 0, 0);
        if (frontLabel) gl.uniform2fv(u.frontLabelHalf, frontLabel.half);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, frontLabel ? frontLabel.map : badgeMap);
        gl.activeTexture(gl.TEXTURE0);
      }
      const releaseSide = material.startsWith('tape_release') ? (material.endsWith('_left') ? -1 : 1) : 0;
      const movingLid = heldTape && tapeLid.angle && material.startsWith('tape_lid');
      const movingRelease = heldTape && releaseSide && releaseSide === tapeLid.pressSide && tapeLid.press;
      const movingReel = heldTape && reelSide === reelPress.side && reelPress.depth;
      const transformKey =
        sticker ??
        (fallingTab
          ? 'eraseTab'
          : movingLid
            ? 'lid'
            : movingRelease
              ? 'release'
              : movingReel
                ? reelSide
                : null);
      if (group !== lastGroup || transformKey !== lastTransform) {
        setMeshTransform(u, group);
        const side = sticker?.side ?? 0;
        gl.uniform2f(u.stickerSplit, side, side * (sticker?.split ?? 0));
        gl.uniform1f(u.stickerAdhered, sticker?.applied ? 1 : 0);
        if (sticker?.bendNormals) gl.uniformMatrix3fv(u.stickerBendNormals, false, sticker.bendNormals);
        if (sticker?.clip) gl.uniform4fv(u.stickerClip, sticker.clip);
        else gl.uniform4f(u.stickerClip, 0, 0, -1, 1);
        gl.uniform1f(u.stickerFill, sticker && sticker.day === looseSticker ? 1 : 0);
        let prop = sticker || fallingTab || heldTape;
        if (movingLid) {
          const hinge = tapeLidBasis(),
            pivot = scene.tapeLidPivot;
          const basis = [
            ...transform(prop.basis, hinge.slice(0, 3)),
            ...transform(prop.basis, hinge.slice(3, 6)),
            ...transform(prop.basis, hinge.slice(6, 9)),
          ];
          prop = {
            basis,
            center: add(prop.center, sub(transform(prop.basis, pivot), transform(basis, pivot))),
          };
        } else if (movingRelease) {
          prop = {
            ...prop,
            center: add(
              prop.center,
              transform(prop.basis, [-releaseSide * scene.tapeReleaseTravel * tapeLid.press, 0, 0])
            ),
          };
        }
        if (movingReel) prop = pressedReelPose(prop, reelSide);
        if (prop) {
          const basis = sticker ? mul(prop.basis, prop.scale) : prop.basis;
          gl.uniformMatrix3fv(u.objectBasis, false, basis);
          gl.uniform3fv(u.shift, sticker ? prop.center : sub(prop.center, transform(basis, tapeOrigin)));
          gl.uniform2f(u.tapeRotation, 1, 0);
        }
        lastTransform = transformKey;
      }
      lastGroup = group;
      const printedCreditFace = Number(material === 'credit_sheet_face');
      if (printedCreditFace !== lastCreditPrint) {
        gl.uniform1f(u.creditPrint, printedCreditFace);
        lastCreditPrint = printedCreditFace;
      }
      const color = scene.palette[material];
      const highlighted = group === scene.tv.tape && latchHovered !== 0 && latchHovered === releaseSide;
      gl.uniform3fv(
        u.color,
        indicator === false
          ? [0.12, 0.07, 0.055]
          : highlighted
            ? blendPoint(color, [0.86, 0.7, 0.41], 0.42)
            : color
      );
      const deckLight = material === 'deck_steel' ? Math.sin(cassettePose.hatch) : 0;
      if (deckLight !== lastDeckLight) {
        gl.uniform1f(u.deckLight, deckLight);
        lastDeckLight = deckLight;
      }
      const paperBorder = material === 'sticker_art_border';
      const ink = printedSticker ? (liner ? 3 : paperBorder ? 1 : 2) : 0;
      const needle = material.startsWith('winter_needles') ? 1 : 0;
      const plastic = mouldedPlastic.has(material) ? 1 + Number(material.startsWith('tape_')) : 0;
      const vhsPrint =
        material === 'vhs_ink' ? 1 : group === scene.tv.hatch && material === 'tv_panel' ? 2 : 0;
      const surface =
        Number(isScreen) |
        (Number(isDeckScreen) << 1) |
        (ink << 2) |
        (needle << 4) |
        (plastic << 5) |
        (vhsPrint << 7);
      if (surface !== lastSurface) {
        const changed = lastSurface === undefined ? -1 : surface ^ lastSurface;
        if (changed & 1) gl.uniform1f(u.screen, Number(isScreen));
        if (changed & 2) gl.uniform1f(u.deckScreen, Number(isDeckScreen));
        if (changed & 12) gl.uniform1f(u.stickerPrint, ink);
        if (changed & 16) gl.uniform1f(u.needleSurface, needle);
        if (changed & 96) gl.uniform1f(u.moulded, plastic);
        if (changed & 384) gl.uniform1f(u.vhsFinish, vhsPrint);
        lastSurface = surface;
      }
      const materialProps = finishes[material] ?? defaultFinishes[ink];
      if (materialProps !== lastFinish) {
        gl.uniform1f(u.roughness, materialProps[0]);
        gl.uniform1f(u.metal, materialProps[1]);
        gl.uniform1f(u.wood, materialProps[2]);
        lastFinish = materialProps;
      }
      const chrome = chromeFinishes[material] ?? null;
      if (chrome !== lastChrome) {
        gl.uniform2f(u.chromeFinish, chrome?.[0] ?? 0, chrome?.[1] ?? 0);
        lastChrome = chrome;
      }
      if (emitted !== lastEmission) {
        gl.uniform1f(u.emissive, emitted);
        lastEmission = emitted;
      }
      if (reduced) drawGeometry(reduced[0], reduced[1], offset);
      else drawGeometry(start, count, offset);
    }
    if (lastWinding) gl.uniform3f(u.windingPack, 0, 0, 1);
    if (maskFoldedDecals) gl.disable(gl.STENCIL_TEST);
  }
  function prepareFrame(state) {
    frame = state;
    cullSceneMeshes();
  }

  function resetGeometryOffset() {
    geometryOffset = -1;
  }

  return {
    prepareFrame,
    canDraw,
    drawModel,
    drawShadowMap,
    drawFloorShadow,
    resetGeometryOffset,
    updateTreeVisibility,
  };
}

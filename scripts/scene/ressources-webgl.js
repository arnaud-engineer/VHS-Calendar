export function createWebGLResources(
  gl,
  { model, depthProgram, blurProgram, finishProgram, groundProgram },
  scene,
  badgePixels,
  requestDraw
) {
  const floorGeometry = gl.createBuffer();
  const uniform = (p, n) => gl.getUniformLocation(p, n);
  const lightBasis = ['shadowRight', 'shadowUp', 'shadowAxis'];
  const u = Object.fromEntries(
    [
      'shift',
      'hatchRotation',
      'tapeRotation',
      'objectBasis',
      'windingPack',
      'hangingStarShade[0]',
      'eye',
      'right',
      'up',
      'forward',
      'magnification',
      'color',
      'lit',
      'roughness',
      'metal',
      'emissive',
      'screen',
      'wood',
      'pictureFrame',
      'syncRoll',
      'snowSeeds',
      'bulbs[0]',
      'garlandLight[0]',
      'garlandStrength[0]',
      'studio',
      'crtPower',
      'crtRaster',
      'tubeRadiance',
      'tubeZones[0]',
      'floorPass',
      'floorLevel',
      'groundMap',
      'groundReady',
      'snowSignatureU',
      'snowSignatureV',
      'snowSignatureInk',
      'creditPrint',
      'creditFlex',
      'drawerCenter',
      'drawerFinish',
      'hintedDrawer',
      'hintedDrawerCenter',
      'shadeMode',
      'osdMap',
      'videoMap',
      'deckMap',
      'deckScreen',
      'standbyLED',
      'deckLight',
      'videoSource',
      'broadcastBlack',
      'tvOn',
      'tapeWindow',
      'badgeMap',
      'badgeOrigin',
      'badgeAxis',
      'frontLabelHalf',
      'vhsOptics',
      'vhsInspect',
      'stickerPrint',
      'stickerFill',
      'stickerSplit',
      'stickerClip',
      'stickerBendNormals',
      'stickerAdhered',
      'stickerHoverShadow',
      'moulded',
      'vhsFinish',
      'needleSurface',
      'chromeFinish',
      'pictureSettings',
      'videoAdjust',
      'shadowMap',
      'shadowValid',
      'shadowTapCount',
      ...lightBasis,
    ].map((n) => [n, uniform(model, n)])
  );
  const depthU = Object.fromEntries(
    ['shift', 'hatchRotation', 'tapeRotation', 'objectBasis', ...lightBasis].map((n) => [
      n,
      uniform(depthProgram, n),
    ])
  );
  const pos = gl.getAttribLocation(model, 'position');
  const normal = gl.getAttribLocation(model, 'normal');
  const depthPos = gl.getAttribLocation(depthProgram, 'position');
  const fullGeometry = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fullGeometry);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const blurU = Object.fromEntries(['image', 'stepUV'].map((n) => [n, uniform(blurProgram, n)]));
  const finishU = Object.fromEntries(
    [
      'image',
      'emission',
      'depthImage',
      'pixel',
      'hasDepth',
      'backdrop',
      'bloomGain',
      'contactGain',
      'edgeGain',
    ].map((n) => [n, uniform(finishProgram, n)])
  );
  const blurXY = gl.getAttribLocation(blurProgram, 'xy');
  const finishXY = gl.getAttribLocation(finishProgram, 'xy');
  const groundXY = gl.getAttribLocation(groundProgram, 'xy');
  const groundU = Object.fromEntries(
    ['keyDepth', 'planeY', ...lightBasis].map((n) => [n, uniform(groundProgram, n)])
  );
  const depthTexture = gl.getExtension('WEBGL_depth_texture');
  const canSampleDepth =
    !!depthTexture && !!gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision;
  let post = null;
  let postDisabled = false;
  const optical = { bloom: 0.43, contact: 0.19, edges: 0.82 };

  function texture(width, height, filter, format = gl.RGBA, type = gl.UNSIGNED_BYTE) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  const badgeMap = texture(scene.badge.size, scene.badge.size, gl.LINEAR);
  gl.texSubImage2D(
    gl.TEXTURE_2D,
    0,
    0,
    0,
    scene.badge.size,
    scene.badge.size,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    badgePixels
  );
  const printedLabels = {
    tape_scotch_face: { ...scene.frontLabel, image: scene.frontLabelImage, optics: 5 },
    tape_scotch_spine: { ...scene.spineLabel, image: scene.spineLabelImage, optics: 6 },
  };
  let pendingLabels = 0;
  for (const label of Object.values(printedLabels)) {
    label.map = texture(1, 1, gl.LINEAR);
    if (typeof Image === 'undefined') continue;
    const artwork = new Image();
    pendingLabels++;
    const finishLabel = () => {
      pendingLabels--;
      requestDraw();
    };
    artwork.onerror = finishLabel;
    artwork.onload = () => {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, label.map);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, artwork);
      gl.activeTexture(gl.TEXTURE0);
      label.ready = true;
      finishLabel();
    };
    artwork.src = label.image;
  }
  function frameTarget(color, depth, sampled) {
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    if (depth) {
      if (sampled)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      else gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    return { target, valid: gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE };
  }
  function releasePost(buffer) {
    for (const t of [buffer.color, buffer.emit, ...buffer.blur]) if (t) gl.deleteTexture(t);
    if (buffer.sampled) gl.deleteTexture(buffer.depth);
    else gl.deleteRenderbuffer(buffer.depth);
    for (const fb of [buffer.scene, buffer.glowing, ...buffer.blurred])
      if (fb) gl.deleteFramebuffer(fb.target);
  }
  function resizePost(width, height, bloom) {
    if (postDisabled || !shadowReady) return;
    if (post?.width === width && post.height === height && post.bloom === bloom) return;
    if (post) releasePost(post);
    const smallW = Math.max(1, Math.ceil(width / 4)),
      smallH = Math.max(1, Math.ceil(height / 4));
    const color = texture(width, height, gl.LINEAR);
    const emit = bloom ? texture(width, height, gl.LINEAR) : null;
    const blur = bloom ? [texture(smallW, smallH, gl.LINEAR), texture(smallW, smallH, gl.LINEAR)] : [];
    let sampled = canSampleDepth;
    let depth = sampled
      ? texture(width, height, gl.NEAREST, gl.DEPTH_STENCIL, depthTexture.UNSIGNED_INT_24_8_WEBGL)
      : null;
    let scene = sampled ? frameTarget(color, depth, true) : null;
    if (!scene?.valid) {
      if (scene) gl.deleteFramebuffer(scene.target);
      if (depth) gl.deleteTexture(depth);
      sampled = false;
      depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, width, height);
      scene = frameTarget(color, depth, false);
    }
    const glowing = bloom ? frameTarget(emit, depth, sampled) : null;
    const blurred = blur.map((t) => frameTarget(t, null, false));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    post = {
      width,
      height,
      smallW,
      smallH,
      bloom,
      color,
      emit,
      blur,
      depth,
      sampled,
      scene,
      glowing,
      blurred,
    };
    if (!scene.valid || (bloom && !glowing.valid) || blurred.some((f) => !f.valid)) {
      releasePost(post);
      post = null;
      postDisabled = true;
    }
  }

  const maxTargetSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
  const smallTouchDisplay = matchMedia(
    '(pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height: 650px)'
  );
  const mapSize = Math.min(smallTouchDisplay.matches ? 1024 : 2048, maxTargetSize);
  const depthMap = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depthMap);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mapSize, mapSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
  for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
  const shadowDepth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, shadowDepth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, mapSize, mapSize);
  const lightFramebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, lightFramebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, depthMap, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shadowDepth);
  const shadowReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const groundSize = Math.min(512, maxTargetSize);
  const groundTextures = shadowReady
    ? Array.from({ length: 3 }, () => texture(groundSize, groundSize, gl.LINEAR))
    : [];
  const groundTargets = groundTextures.map((tex) => frameTarget(tex, null, false));
  const groundReady = groundTargets.length === 3 && groundTargets.every((entry) => entry.valid);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    smallTouchDisplay,
    texture,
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
    get post() {
      return post;
    },
    printedLabels,
    badgeMap,
    fullGeometry,
    finishXY,
    finishU,
    optical,
    maxTargetSize,
    shadowReady,
    resizePost,
    get pendingLabels() {
      return pendingLabels;
    },
  };
}

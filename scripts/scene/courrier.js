import {
  add,
  blendPoint,
  clamp,
  cross,
  lerp,
  mul,
  smooth,
  sub,
  transform,
  unit,
  viewingBasis,
} from './vecteurs.js';
export function createCreditSheet({
  gl,
  scene,
  canvas,
  texture,
  reduced,
  requestDraw,
  screenWorld,
  viewBasis,
}) {
  // Mail meshes from model.py stay in the chalet's renderer for the entire sequence.
  const creditMail = document.querySelector('#open-chalet-credits');
  // Le courrier utilise la même mise en page pour le dialogue et la texture 3D.
  const creditDialog = document.querySelector('#chalet-credits');
  const creditCopy = creditDialog.querySelector?.('.credits-copy');
  // The lower edge sits in the snow, just forward of the plinth. The upper
  // right corner meets the front edge of the left cabinet upright.
  const creditCorners = [
    [-4.085, 0.589, 0.228],
    [-2.905, 0.589, 0.228],
    [-4.085, 0.024, 0.568],
    [-2.905, 0.024, 0.568],
  ];
  const [mailBody, mailFlap, creditTop, creditBottom, mailFlapFold] = scene.creditGroups;
  const creditPoses = new Map();
  const creditPrintMap = texture(1, 1, gl.LINEAR);
  const creditPrint = document.createElement('canvas');
  const creditDuration = 2790,
    bottomTurnPause = 160,
    bottomTurnDuration = 480;
  let creditFlight = null,
    creditFoldDrag = null;
  const restMailRight = unit(sub(creditCorners[1], creditCorners[0]));
  const restMailNormal = unit(cross(restMailRight, sub(creditCorners[0], creditCorners[2])));
  const restMailBasis = [...restMailRight, ...cross(restMailNormal, restMailRight), ...restMailNormal];
  const restMailCenter = mul(add(creditCorners[0], creditCorners[3]), 0.5);

  function paintCreditPrint() {
    const frame = creditCopy.getBoundingClientRect();
    creditCopy.toggleAttribute('data-scrollable', creditCopy.scrollHeight > creditCopy.clientHeight);
    const ratio = Math.min(devicePixelRatio, 2);
    creditPrint.width = Math.max(1, Math.ceil(frame.width * ratio));
    creditPrint.height = Math.max(1, Math.ceil(frame.height * ratio));
    const ink = creditPrint.getContext('2d');
    ink.scale(ratio, ratio);
    const stripeX = Math.sqrt(3) / 2,
      stripeY = 0.5;
    const stripeLength = Math.ceil((frame.width * stripeX + frame.height * stripeY) / 34) * 34;
    const stripes = ink.createLinearGradient(0, 0, stripeLength * stripeX, stripeLength * stripeY);
    const stripeStops = [
      [0, 9, '#ab3b3b'],
      [9, 17, '#f6e8d0'],
      [17, 26, '#2b6955'],
      [26, 34, '#f6e8d0'],
    ];
    for (let offset = 0; offset < stripeLength; offset += 34) {
      for (const [start, end, color] of stripeStops) {
        stripes.addColorStop((offset + start) / stripeLength, color);
        stripes.addColorStop((offset + end) / stripeLength, color);
      }
    }
    const trim = 4;
    ink.fillStyle = stripes;
    ink.beginPath();
    ink.rect(0, 0, frame.width, frame.height);
    ink.rect(trim, trim, frame.width - 2 * trim, frame.height - 2 * trim);
    ink.fill('evenodd');
    const range = document.createRange();
    const walker = document.createTreeWalker(creditCopy, NodeFilter.SHOW_TEXT);
    const underlines = new Map();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const owner = node.parentElement;
      if (!node.data.trim() || owner.closest('.credit-close-accessible')) continue;
      const style = getComputedStyle(owner);
      const link = owner.closest('a');
      let lines;
      if (link) {
        if (!underlines.has(link)) underlines.set(link, new Map());
        lines = underlines.get(link);
      }
      ink.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
      ink.fillStyle = style.color;
      const metrics = ink.measureText('Mg');
      const ascent = metrics.fontBoundingBoxAscent ?? parseFloat(style.fontSize) * 0.8;
      const descent = metrics.fontBoundingBoxDescent ?? parseFloat(style.fontSize) * 0.2;
      for (let index = 0; index < node.length; index++) {
        const character = node.data[index];
        if (/\s/.test(character)) continue;
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const box = range.getBoundingClientRect();
        const x = box.left - frame.left,
          y = box.top - frame.top + (box.height + ascent - descent) / 2;
        ink.fillText(character, x, y);
        if (lines) {
          const line = lines.get(y);
          if (line) {
            line.left = Math.min(line.left, x);
            line.right = Math.max(line.right, x + box.width);
          } else lines.set(y, { left: x, right: x + box.width });
        }
      }
    }
    for (const [link, lines] of underlines) {
      ink.fillStyle = getComputedStyle(link).color;
      for (const [baseline, { left, right }] of lines) ink.fillRect(left, baseline + 2, right - left, 1);
    }
    const logo = creditCopy.querySelector('.credits-brand img');
    if (logo?.complete && logo.naturalWidth) {
      const box = logo.getBoundingClientRect();
      ink.drawImage(logo, box.left - frame.left, box.top - frame.top, box.width, box.height);
    }
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, creditPrintMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, creditPrint);
    gl.activeTexture(gl.TEXTURE0);
  }

  creditMail.onclick = () => {
    if (creditDialog.open) return;
    creditMail.focus();
    creditDialog.showModal();
    creditCopy.scrollTop = 0;
    paintCreditPrint();
    creditFlight = { start: performance.now(), reverse: false, settled: reduced.matches };
    if (!creditFlight.settled) creditDialog.setAttribute('data-moving', '');
    requestDraw();
  };

  function releaseCreditFold() {
    if (!creditFoldDrag || creditFoldDrag.returnAt !== undefined) return;
    creditFoldDrag.returnAt = performance.now();
    requestDraw();
  }

  function closeCreditSheet(manualFold = false) {
    if (!creditFlight || creditFlight.reverse) return;
    const now = performance.now();
    const elapsed = creditFlight.settled
      ? creditDuration
      : clamp(now - creditFlight.start, 0, creditDuration);
    const turnDuration = manualFold && creditFoldDrag?.edge === -1 ? bottomTurnDuration : 0;
    creditFoldDrag = null;
    if (reduced.matches) {
      creditDialog.close();
      return;
    }
    creditFlight = {
      start: now - (creditDuration - elapsed),
      reverse: true,
      settled: false,
      manualFold,
      turnDuration,
      floatAt: creditFlight.floatAt,
      floatUntil: now,
    };
    creditDialog.setAttribute('data-moving', '');
    requestDraw();
  }

  creditDialog.addEventListener('click', (event) => {
    if (event.target === creditDialog && creditFlight?.settled) closeCreditSheet();
  });
  creditDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeCreditSheet();
  });
  creditDialog.addEventListener('close', () => {
    creditFoldDrag = null;
    creditFlight = null;
    creditDialog.removeAttribute('data-moving');
    creditCopy.style.transform = '';
    creditMail.hidden = false;
    creditMail.focus({ preventScroll: true });
    requestDraw();
  });
  creditDialog
    .querySelector?.('.credit-close-accessible')
    .addEventListener('click', () => closeCreditSheet());
  creditCopy?.addEventListener('scroll', () => {
    if (creditDialog.open) {
      paintCreditPrint();
      requestDraw();
    }
  });
  creditCopy?.addEventListener('pointerdown', (event) => {
    if (!creditFlight?.settled || event.button !== 0 || event.target.closest('a,button')) return;
    const bounds = creditCopy.getBoundingClientRect();
    const edge = event.clientY < bounds.top + bounds.height / 2 ? 1 : -1;
    event.preventDefault();
    creditCopy.setPointerCapture(event.pointerId);
    const gripX = clamp((2 * (event.clientX - bounds.left)) / bounds.width - 1, -1, 1);
    const gripHeight = clamp(edge * (1 - (2 * (event.clientY - bounds.top)) / bounds.height), 0, 1);
    creditFoldDrag = {
      id: event.pointerId,
      startY: event.clientY,
      distance: bounds.height * 0.38,
      amount: 0,
      edge,
      gripX,
      gripHeight,
    };
  });
  creditCopy?.addEventListener('pointermove', (event) => {
    const drag = creditFoldDrag;
    if (!drag || drag.id !== event.pointerId || drag.returnAt !== undefined) return;
    drag.amount = clamp((drag.edge * (event.clientY - drag.startY)) / drag.distance, 0, 1);
    if (drag.amount === 1 && drag.edge > 0) {
      creditCopy.releasePointerCapture(event.pointerId);
      closeCreditSheet(true);
    } else requestDraw();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    creditCopy?.addEventListener(type, (event) => {
      const drag = creditFoldDrag;
      if (drag?.id !== event.pointerId) return;
      if (type === 'pointerup' && drag.edge < 0 && drag.amount === 1) closeCreditSheet(true);
      else releaseCreditFold();
    });
  }
  if (typeof window !== 'undefined')
    window.addEventListener('resize', () => {
      if (creditDialog.open) {
        paintCreditPrint();
        requestDraw();
      }
    });

  function updateCreditMeshes(now, { camera, inspecting, cassetteDemo }) {
    creditPoses.clear();
    if (!creditFlight) {
      if (!inspecting && !cassetteDemo) {
        const rest = { center: restMailCenter, basis: restMailBasis, scale: 1 };
        creditPoses.set(mailBody, rest);
        positionMailFlap(rest, 0);
      }
      return;
    }
    const elapsed = now - creditFlight.start;
    const turnDuration = creditFlight.turnDuration ?? 0;
    const turnElapsed = turnDuration ? Math.max(0, elapsed - bottomTurnPause) : elapsed;
    const time = creditFlight.settled
      ? creditDuration
      : creditFlight.reverse
        ? creditDuration - Math.max(0, turnElapsed - turnDuration)
        : Math.min(elapsed, creditDuration);
    const bottomTurn = turnDuration ? smooth(clamp(turnElapsed / turnDuration, 0, 1)) : 1;
    if (creditFlight.reverse && time <= 0.001) {
      creditDialog.close();
      return;
    }
    if (time === creditDuration && !creditFlight.settled && !creditFlight.reverse) {
      creditFlight.settled = true;
      creditFlight.floatAt = now;
      creditDialog.removeAttribute('data-moving');
      document.querySelector('#chalet-credits-title').focus({ preventScroll: true });
    }
    const phase = (start, end) => smooth(clamp((time - start) / (end - start), 0, 1));
    const depth = Math.max(3, camera.distance * 0.48);
    const rect = canvas.getBoundingClientRect();
    const point = (x, y, z) => screenWorld(rect.left + rect.width * x, rect.top + rect.height * y, z);
    const withdraw = phase(0, 180),
      flight = phase(105, 650),
      turn = phase(260, 760),
      depart = phase(1750, 2470);
    const floating = creditFlight.floatAt !== undefined && !reduced.matches;
    const seconds = floating
      ? Math.max(0, (creditFlight.floatUntil ?? now) - creditFlight.floatAt) / 1000
      : 0;
    const paperSway = Math.sin(seconds * 1.1) * phase(2200, creditDuration);
    // The same translated box positions the paper mesh and its interactive links.
    creditCopy.style.transform = floating ? `translate(${1.2 * paperSway}px,${2 * paperSway}px)` : '';
    const envelopeSway = Math.sin(seconds * 1.45) * depart;
    const envelopeBob = Math.sin(seconds * 1.15) * depart;
    const parkedX = (rect.width / rect.height < 1 ? 0.19 : 0.2) + (4 * envelopeSway) / rect.width;
    const parkedY = (rect.width / rect.height < 1 ? 0.86 : 0.73) + (9 * envelopeBob) / rect.height;
    const offCabinet = add(restMailCenter, [0, 0.12 * withdraw, 0.39 * withdraw]);
    const cameraBasis = (yaw, pitch, roll) => {
      const basis = viewBasis(yaw, pitch, roll);
      return [...basis.slice(0, 3), ...mul(basis.slice(6, 9), -1), ...basis.slice(3, 6)];
    };
    const scale =
      ((depth / camera.mag[0]) * Math.min(0.56, 680 / rect.width, (0.84 * rect.height) / rect.width)) / 1.18;
    const showOpening = phase(760, 1120);
    const openYaw = 0.58,
      openPitch = -0.28,
      openRoll = 0.04;
    const lifted = {
      center: blendPoint(
        offCabinet,
        point(lerp(0.5, parkedX, depart), lerp(0.53, parkedY, depart), depth + depart * 5.1),
        flight
      ),
      basis: viewingBasis(
        restMailBasis,
        cameraBasis(
          turn * Math.PI + openYaw * showOpening,
          lerp(0.12, openPitch, showOpening),
          openRoll - depart * 0.24 + 0.045 * envelopeSway
        ),
        flight
      ),
      scale: lerp(1, scale, flight),
    };
    creditPoses.set(mailBody, lifted);
    positionMailFlap(lifted, phase(740, 1120));

    const extract = phase(1120, 1730),
      approach = phase(1780, creditDuration);
    let unfold = creditFlight.manualFold ? 0 : phase(1910, 2380);
    let gripFlex = 0,
      gripTwist = 0,
      bottomFold = 1 - bottomTurn;
    if (creditFoldDrag) {
      const drag = creditFoldDrag;
      const spring = drag.returnAt === undefined ? 0 : smooth(clamp((now - drag.returnAt) / 210, 0, 1));
      const amount = drag.amount * (1 - spring);
      unfold = 1 - Math.acos(1 - 2 * amount) / Math.PI;
      gripFlex = 0.23 * Math.sin(Math.PI * amount) * lerp(0.4, 1, drag.gripHeight);
      gripTwist = gripFlex * drag.gripX;
      if (drag.edge < 0) bottomFold = 1;
      if (spring === 1) creditFoldDrag = null;
      else if (drag.returnAt !== undefined) requestDraw();
    }
    // Slide straight up the pocket first. Once the lower edge has passed the
    // rim, move out in front of the flap before unfolding.
    const inside = extract < 1;
    const pocketBasis = inside ? lifted.basis : cameraBasis(Math.PI + openYaw, openPitch, openRoll);
    const mouth = inside ? lifted.center : point(0.5, 0.53, depth);
    const pocketScale = inside ? lifted.scale : scale;
    const clearRim = smooth(clamp((extract - 0.83) / 0.17, 0, 1));
    const hinge = add(
      mouth,
      mul(
        transform(pocketBasis, [
          0,
          lerp(0.22, 0.99, extract),
          lerp(0.001 * scene.creditDepthScale, -0.34, clearRim),
        ]),
        pocketScale
      )
    );
    const paperDepth = depth - 0.3;
    const target = creditCopy.getBoundingClientRect();
    const finalCenter = screenWorld(
      target.left + target.width / 2,
      target.top + target.height / 2,
      paperDepth
    );
    const scaleX = (((2 * target.width) / rect.width) * paperDepth) / camera.mag[0] / 1.08;
    const scaleY = (((2 * target.height) / rect.height) * paperDepth) / camera.mag[1] / 1.032;
    const frontBasis = [
      ...mul(pocketBasis.slice(0, 3), -1),
      ...pocketBasis.slice(3, 6),
      ...mul(pocketBasis.slice(6, 9), -1),
    ];
    const sheet = {
      center: blendPoint(hinge, finalCenter, approach),
      basis: viewingBasis(frontBasis, cameraBasis(0, 0, 0), approach),
      scale: lerp(pocketScale, scaleX, approach),
      scaleY: lerp(pocketScale, scaleY, approach),
      flex: approach * unfold * (0.045 + 0.055 * Math.sin(seconds * 1.45)),
    };
    const foldAngle = (1 - unfold) * Math.PI;
    const topGrip = creditFoldDrag?.edge !== -1;
    const gap = 0.012 * scene.creditDepthScale * (1 - unfold);
    const topOffset = gap * (1 - bottomFold);
    // Once folded from below, both halves turn together with their gap intact.
    const turnAngle = topGrip ? bottomTurn * Math.PI : 0;
    const bottomOffset =
      bottomFold || (turnDuration && bottomTurn < 1)
        ? [0, -gap * Math.sin(turnAngle), topOffset + gap * Math.cos(turnAngle)]
        : [0, 0, 0];
    positionCreditPart(
      creditTop,
      { ...sheet, flex: sheet.flex + (topGrip ? gripFlex : 0), twist: topGrip ? gripTwist : 0 },
      [0, 0, topOffset],
      foldAngle * (1 - bottomFold)
    );
    positionCreditPart(
      creditBottom,
      { ...sheet, flex: sheet.flex + (topGrip ? 0 : gripFlex), twist: topGrip ? 0 : gripTwist },
      bottomOffset,
      -foldAngle * bottomFold
    );
    if (!creditFlight.settled || floating) requestDraw();
  }

  function positionMailFlap(envelope, open) {
    const [y, z, length] = scene.creditFlapFold;
    const curl = ((open - 1) * Math.PI) / 2;
    positionCreditPart(mailFlapFold, envelope, [0, y, z], curl);
    const flapRoot = [0, y + length * Math.cos(curl), z + length * Math.sin(curl)];
    positionCreditPart(mailFlap, envelope, flapRoot, curl * 2);
  }

  function positionCreditPart(group, object, hinge, angle) {
    const [right, up, normal] = [0, 3, 6].map((index) => object.basis.slice(index, index + 3));
    const cosine = Math.cos(angle),
      sine = Math.sin(angle);
    creditPoses.set(group, {
      ...object,
      center: add(object.center, mul(transform(object.basis, hinge), object.scale)),
      basis: [
        ...right,
        ...add(mul(up, cosine), mul(normal, sine)),
        ...add(mul(up, -sine), mul(normal, cosine)),
      ],
    });
  }
  return {
    creditDialog,
    creditMail,
    creditCorners,
    creditPoses,
    creditTop,
    creditBottom,
    creditPrintMap,
    updateCreditMeshes,
    get animating() {
      return creditFlight !== null;
    },
  };
}

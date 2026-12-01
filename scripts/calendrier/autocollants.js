import { add, clamp, cross, dot, lerp, mul, sub, transform, unit } from '../scene/vecteurs.js';
export function createStickerGeometry(scene) {
  const tapeStickerFaces = {
    top: { axis: 1, sign: 1, u: 0, v: 2, flip: 1, scale: 0.85 },
    bottom: { axis: 1, sign: -1, u: 0, v: 2, flip: -1, scale: 0.85 },
    left: { axis: 0, sign: -1, u: 2, v: 1, flip: -1, scale: 0.8 },
    right: { axis: 0, sign: 1, u: 2, v: 1, flip: 1, scale: 0.8 },
    spine: { axis: 2, sign: 1, u: 0, v: 1, flip: -1, scale: 0.8 },
    lid: { axis: 2, sign: -1, u: 0, v: 1, flip: 1, scale: 0.8 },
  };
  function stickerSeat(x, z) {
    const [, halfWidth, front, back] = scene.tapeLabel;
    const [halfStickerX, halfStickerZ] = mul(scene.stickerSize, 0.5);
    const insideLabel =
      Math.abs(x) + halfStickerX < halfWidth - 0.01 &&
      z - halfStickerZ > front + 0.01 &&
      z + halfStickerZ < back - 0.01;
    const surface = insideLabel ? scene.tapeLabelPrintHeight : scene.tapeTop;
    return surface + scene.stickerThickness / 2 - 0.00015;
  }
  function overTapeLid([, z]) {
    return z - scene.stickerSize[1] * 0.5 < scene.tapeLidTopEdge;
  }
  function stickerTapePoint([u, v, name = 'top']) {
    const face = tapeStickerFaces[name];
    const point = [0, 0, 0];
    point[face.axis] = face.sign * (scene.tv.tapeDimensions[face.axis] * 0.5 + scene.stickerThickness * 0.5);
    if (name === 'top') point[1] = stickerSeat(u, v);
    point[face.u] = u;
    point[face.v] = v;
    return point;
  }
  function stickerTapePose(tape, seat) {
    const face = tapeStickerFaces[seat[2] ?? 'top'];
    const angle = seat[3] ?? 0;
    const x = tape.basis.slice(face.u * 3, face.u * 3 + 3);
    const y = mul(tape.basis.slice(face.axis * 3, face.axis * 3 + 3), face.sign);
    const z = mul(tape.basis.slice(face.v * 3, face.v * 3 + 3), face.flip);
    const right = add(mul(x, Math.cos(angle)), mul(z, Math.sin(angle)));
    return {
      center: add(tape.center, transform(tape.basis, stickerTapePoint(seat))),
      basis: [...right, ...y, ...cross(right, y)],
      scale: seat[4] ?? face.scale,
    };
  }
  function orientStickerSeat(tapeProp, camera, project, seat, carried) {
    const pose = stickerTapePose(tapeProp, seat);
    const [x, y] = project(carried.center);
    const [edgeX, edgeY] = project(add(carried.center, mul(carried.basis.slice(0, 3), 0.08)));
    const direction = add(
      mul(camera.right, (edgeX - x) / camera.mag[0]),
      mul(camera.up, (edgeY - y) / camera.mag[1])
    );
    const ray = sub(pose.center, camera.eye);
    const normal = pose.basis.slice(3, 6);
    const tangent = sub(direction, mul(ray, dot(direction, normal) / dot(ray, normal)));
    const angle = Math.atan2(dot(tangent, pose.basis.slice(6, 9)), dot(tangent, pose.basis.slice(0, 3)));
    return [seat[0], seat[1], seat[2] ?? 'top', angle];
  }
  function stickerOutline([u, v, name = 'top', angle = 0, storedScale], day) {
    const face = tapeStickerFaces[name];
    const [w, h] = scene.stickerSize.map((n) => n * 0.5);
    const [left, right, front, back] = scene.stickerBounds[day] ?? [-w, w, -h, h];
    const scale = storedScale ?? face.scale;
    const c = Math.cos(angle) * scale,
      s = Math.sin(angle) * scale;
    return [
      [left, front],
      [left, back],
      [right, back],
      [right, front],
    ].map(([x, z]) => [u + x * c - z * s, v + face.flip * (x * s + z * c)]);
  }
  function stickerBounds(points) {
    const us = points.map((point) => point[0]),
      vs = points.map((point) => point[1]);
    return [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  }
  function stickerEdgePolygon(points, axis, limit, sign) {
    const clipped = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      const da = (a[axis] - limit) * sign,
        db = (b[axis] - limit) * sign;
      if (da <= 0) clipped.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0))
        clipped.push(a.map((value, j) => value + ((b[j] - value) * da) / (da - db)));
    }
    return clipped;
  }
  function stickerPlacement(seat, day) {
    const name = seat[2] ?? 'top';
    const face = tapeStickerFaces[name];
    if (!face || name === 'lid') return null;
    const polygon = stickerOutline(seat, day);
    const bounds = stickerBounds(polygon);
    const half = scene.tv.tapeDimensions.map((n) => n * 0.5);
    const axes = [face.u, face.v];
    const edges = bounds
      .map((value, i) => {
        const axis = axes[i >> 1],
          sign = i % 2 ? 1 : -1;
        return { axis, sign, over: value * sign - half[axis] };
      })
      .filter((edge) => edge.over > 1e-7);
    if (!edges.length) return { parts: [{ name, bounds, seam: -1 }] };
    if (edges.length !== 1) return null;
    const { axis, sign } = edges[0];
    const [neighborName, neighbor] = Object.entries(tapeStickerFaces).find(
      ([, side]) => side.axis === axis && side.sign === sign
    );
    if (neighborName === 'lid') return null;
    const across = axes.indexOf(axis),
      limit = half[axis] * sign;
    const inside = stickerEdgePolygon(polygon, across, limit, sign);
    const outside = stickerEdgePolygon(polygon, across, limit, -sign);
    const folded = outside.map((point) => {
      const local = [];
      local[face.axis] = face.sign * (half[face.axis] - (point[across] - limit) * sign);
      local[axes[1 - across]] = point[1 - across];
      return [local[neighbor.u], local[neighbor.v]];
    });
    const neighborAcross = neighbor.u === face.axis ? 0 : 1;
    const angle = seat[3] ?? 0;
    const direction =
      across === 0
        ? [Math.cos(angle), -Math.sin(angle)]
        : [face.flip * Math.sin(angle), face.flip * Math.cos(angle)];
    const scale = seat[4] ?? face.scale;
    const edge = sign * (half[axis] + scene.stickerThickness * 0.5);
    return {
      clip: [direction[0] * sign, direction[1] * sign, ((seat[across] - edge) * sign) / scale],
      parts: [
        { name, bounds: stickerBounds(inside), seam: across * 2 + Number(sign > 0) },
        {
          name: neighborName,
          bounds: stickerBounds(folded),
          seam: neighborAcross * 2 + Number(face.sign > 0),
        },
      ],
    };
  }
  function stickerPieces(sticker, clip, progress = 1) {
    const [x, z, offset] = clip;
    const normal = sticker.basis.slice(3, 6);
    const outward = transform(sticker.basis, [x, 0, z]);
    if (progress <= 0) return [sticker];
    const angle = progress * Math.PI * 0.5,
      c = Math.cos(angle),
      s = Math.sin(angle);
    const bendWidth = 0.007;
    const clearance = (0.00028 + bendWidth * 0.25) * progress;
    const pivot = add(
      sticker.center,
      add(mul(outward, clearance - offset * sticker.scale), mul(normal, clearance))
    );
    const band = bendWidth / sticker.scale;
    const slices = 8;
    const paperAxis = add(mul(normal, Math.cos(angle * 0.5)), mul(outward, Math.sin(angle * 0.5)));
    const point = (t) => {
      const bend = (t + band) ** 2 / (4 * band);
      return add(mul(outward, t + (c - 1) * bend), mul(normal, -s * bend));
    };
    const piece = (lo, hi, origin, pointAtOrigin, direction) => {
      const basis = [0, 3, 6].flatMap((i) => {
        const v = sticker.basis.slice(i, i + 3);
        return add(
          sub(v, add(mul(outward, dot(v, outward)), mul(normal, dot(v, normal)))),
          add(mul(direction, dot(v, outward)), mul(paperAxis, dot(v, normal)))
        );
      });
      const center = add(pivot, mul(add(pointAtOrigin, mul(direction, offset - origin)), sticker.scale));
      const normalAt = (t) => {
        const slope = clamp((t + band) / (2 * band), 0, 1);
        return unit(add(mul(normal, 1 + (c - 1) * slope), mul(outward, s * slope)));
      };
      const bendNormals = [...normalAt(lo), ...normalAt(hi), ...paperAxis];
      return { ...sticker, clip: [x, z, lo - offset, hi - offset], center, basis, bendNormals };
    };
    const foldedDirection = add(mul(outward, c), mul(normal, -s));
    const pieces = [piece(-10, -band, 0, [0, 0, 0], outward), piece(band, 10, 0, [0, 0, 0], foldedDirection)];
    // Each strip shares its endpoint with the next and samples the original print.
    let start = -band,
      from = point(start);
    for (let i = 1; i <= slices; i++) {
      const end = lerp(-band, band, i / slices);
      const to = point(end);
      pieces.push(piece(start, end, start, from, mul(sub(to, from), 1 / (end - start))));
      start = end;
      from = to;
    }
    return pieces;
  }
  function stickerFits(seat, day) {
    const placement = stickerPlacement(seat, day);
    return !!placement && placement.parts.every(stickerPartFits);
  }
  function stickerPartFits({ name, bounds, seam }) {
    const face = tapeStickerFaces[name];
    const [left, right, front, back] = bounds.map((n, i) => (i === seam ? n : n + (i % 2 ? 0.003 : -0.003)));
    const half = scene.tv.tapeDimensions.map((n) => n * 0.5);
    if (left < -half[face.u] || right > half[face.u] || front < -half[face.v] || back > half[face.v])
      return false;
    if (name === 'top') return front >= scene.tapeLidTopEdge;
    if (name === 'left' || name === 'right') {
      return left > scene.tapeReleaseCenter[2] + scene.tapeReleaseSize[2] * 0.5;
    }
    if (name === 'spine') {
      return !scene.tapeStickerKeepouts.spine.some(
        ([x, y, w, h]) => left < x + w && right > x - w && front < y + h && back > y - h
      );
    }
    // The shallow front cutouts, guide holes and the brake groove occupy bands
    // across the underside. The two drive cups use circular footprints.
    const cm = scene.tv.tapeDimensions[0] / 18.7;
    if (front < -3.53 * cm || (back > 2.94 * cm && front < 3.16 * cm)) return false;
    if (left < 0.14 * cm && right > -0.14 * cm && front < -1.23 * cm && back > -2.67 * cm) return false;
    return !scene.tapeStickerKeepouts.bottom.some(
      ([x, z, radius]) =>
        Math.hypot(Math.max(0, left - x, x - right), Math.max(0, front - z, z - back)) < radius
    );
  }
  return {
    tapeStickerFaces,
    overTapeLid,
    stickerTapePoint,
    stickerTapePose,
    orientStickerSeat,
    stickerPlacement,
    stickerPieces,
    stickerFits,
    stickerPartFits,
  };
}

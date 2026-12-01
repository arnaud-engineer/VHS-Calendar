import { add, clamp, dot, mul, sub, unit } from './vecteurs.js';

export function createHangingStars({ scene, requestDraw, canvas, pointerRay, project, setCanvasCursor }) {
  const hangingStars = new Map(
    scene.hangingStars.map(([group, anchor, rest, radius]) => [
      group,
      { anchor, rest, radius, length: anchor[1] - rest[1], point: rest, velocity: [0, 0, 0], target: null },
    ])
  );
  // Convert gravity to scene units using the scale of the 18.7 cm VHS shell.
  const starGravity = (9.81 * scene.tv.tapeDimensions[0]) / 0.187;
  let starFrame = null;
  function hangingStarShades() {
    return [...hangingStars.values()].flatMap(({ point: [x, y, z], radius }) => {
      const gap = Math.max(0, z + 1.0125);
      return [x + gap * 0.19, y - gap * 0.38, radius * 0.72 + 0.13 * gap, 0.1];
    });
  }
  function constrainStar(star, point) {
    const [x, y, z] = sub(point, star.anchor);
    const reach = Math.sqrt(1 - (star.radius / star.length) ** 2) * star.length;
    const lateral = Math.hypot(x, z);
    const scale = Math.min(
      star.length / Math.max(1e-6, Math.hypot(x, Math.min(y, 0), z)),
      lateral > 0 ? reach / lateral : Infinity
    );
    const dx = clamp(x * scale, -1.54 + star.radius - star.anchor[0], 1.54 - star.radius - star.anchor[0]);
    const dz = clamp(z * scale, -1.12 + star.radius - star.anchor[2], 0.02 - star.radius - star.anchor[2]);
    if (y >= 0 && lateral < 1e-6) return star.rest;
    return add(star.anchor, [dx, -Math.sqrt(Math.max(0, star.length ** 2 - dx ** 2 - dz ** 2)), dz]);
  }
  function updateHangingStars(now) {
    if (starFrame === null) return;
    const elapsed = clamp((now - starFrame) / 1000, 0, 0.16);
    if (!elapsed) {
      requestDraw();
      return;
    }
    starFrame = now;
    const stars = [...hangingStars.values()];
    const steps = Math.ceil(elapsed / 0.006),
      dt = elapsed / steps;
    for (let step = 0; step < steps; step++) {
      const previous = stars.map((star) => star.point);
      for (const star of stars) {
        const velocity = mul(add(star.velocity, [0, -starGravity * dt, 0]), Math.exp(-dt * 2.2));
        star.point = constrainStar(star, star.target ?? add(star.point, mul(velocity, dt)));
      }
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < stars.length; i++)
          for (let j = i + 1; j < stars.length; j++) {
            const a = stars[i],
              b = stars[j],
              delta = sub(b.point, a.point);
            const distance = Math.hypot(...delta),
              overlap = (a.radius + b.radius) * 0.88 - distance;
            if (overlap <= 0 || distance < 1e-6) continue;
            const correction = mul(delta, overlap / distance);
            const share = a.target ? 0.12 : b.target ? 0.88 : 0.5;
            a.point = constrainStar(a, sub(a.point, mul(correction, share)));
            b.point = constrainStar(b, add(b.point, mul(correction, 1 - share)));
          }
      }
      stars.forEach((star, index) => {
        const velocity = mul(sub(star.point, previous[index]), 1 / dt);
        const speed = Math.hypot(...velocity);
        star.velocity = speed > 3.1 ? mul(velocity, 3.1 / speed) : velocity;
      });
    }
    if (
      stars.some(
        (star) =>
          !star.target &&
          (Math.hypot(...star.velocity) > 0.008 || Math.hypot(...sub(star.point, star.rest)) > 0.002)
      )
    ) {
      requestDraw();
    } else {
      starFrame = null;
      for (const star of stars) {
        if (!star.target) star.point = star.rest;
        star.velocity = [0, 0, 0];
      }
    }
  }
  function wakeStars() {
    starFrame ??= performance.now();
    requestDraw();
  }
  function starAt(camera, event) {
    const ray = unit(pointerRay(event, canvas.getBoundingClientRect()));
    let found = null,
      near = Infinity;
    for (const star of hangingStars.values()) {
      const delta = sub(star.point, camera.eye),
        depth = dot(delta, ray);
      const radius = star.radius + (event.pointerType === 'touch' ? 0.04 : 0.012);
      const offset = dot(delta, delta) - depth * depth;
      if (depth > 0 && depth < near && offset <= radius * radius) {
        found = star;
        near = depth;
      }
    }
    return found;
  }
  function flickStar(camera, star, event) {
    const ray = pointerRay(event, canvas.getBoundingClientRect());
    const depth = (star.point[2] - camera.eye[2]) / ray[2];
    const offset = (star.point[0] - camera.eye[0] - ray[0] * depth) / star.radius;
    star.velocity = add(star.velocity, [1.15 * clamp(offset, -1, 1), 0, -1.25]);
    wakeStars();
  }
  function moveGrabbedStar(camera, gesture, event) {
    const star = gesture.star,
      rect = canvas.getBoundingClientRect();
    const ray = unit(
      pointerRay({ clientX: event.clientX - gesture.grip[0], clientY: event.clientY - gesture.grip[1] }, rect)
    );
    const toward = sub(star.anchor, camera.eye);
    const along = dot(toward, ray);
    const miss = dot(toward, toward) - along * along;
    const distance = along + gesture.branch * Math.sqrt(Math.max(0, star.length ** 2 - miss));
    const target = constrainStar(star, add(camera.eye, mul(ray, distance)));
    const now = performance.now();
    const elapsed = clamp((now - gesture.grabAt) / 1000, 0.012, 0.12);
    const velocity = mul(sub(target, star.target), 1 / elapsed);
    const speed = Math.hypot(...velocity);
    gesture.throwVelocity = speed > 3.1 ? mul(velocity, 3.1 / speed) : velocity;
    gesture.grabAt = now;
    star.target = target;
    wakeStars();
  }
  function grabStar(camera, gesture) {
    const star = gesture.star,
      rect = canvas.getBoundingClientRect();
    const [u, v] = project(star.point);
    const x = rect.left + (u + 1) * rect.width * 0.5,
      y = rect.top + (1 - v) * rect.height * 0.5;
    gesture.grip = [gesture.x - x, gesture.y - y];
    const ray = unit(sub(star.point, camera.eye));
    gesture.branch = dot(sub(star.point, star.anchor), ray) > 0 ? 1 : -1;
    star.target = star.point;
    gesture.grabAt = performance.now();
    setCanvasCursor('grabbing');
    if (gesture.pointer) moveGrabbedStar(camera, gesture, gesture.pointer);
    wakeStars();
  }
  function releaseStar(camera, gesture, flickEvent = null) {
    clearTimeout(gesture.timer);
    const star = gesture.star;
    if (star.target) {
      star.point = star.target;
      star.target = null;
      star.velocity =
        flickEvent && performance.now() - gesture.grabAt < 110
          ? (gesture.throwVelocity ?? [0, 0, 0])
          : [0, 0, 0];
      wakeStars();
    } else if (flickEvent && !gesture.moved) flickStar(camera, star, flickEvent);
    setCanvasCursor('pointer');
  }
  return {
    hangingStars,
    hangingStarShades,
    updateHangingStars,
    starAt,
    moveGrabbedStar,
    grabStar,
    releaseStar,
  };
}

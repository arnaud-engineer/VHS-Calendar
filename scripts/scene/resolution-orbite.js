// Baisse temporairement la résolution si la rotation fait chuter la cadence.
export function createOrbitResolution() {
  const orbitScales = [0.68, 0.8, 0.9, 1];
  let orbitQuality = orbitScales.length - 1,
    orbitInput = false;
  let orbitLastInput = -Infinity,
    orbitLastFrame = null,
    orbitSamples = [],
    orbitNextChange = 0;
  function orbitResolution(now, { moving, visible, reducedMotion }) {
    if (orbitInput) {
      orbitInput = false;
      orbitLastInput = now;
    }
    if (!moving || now - orbitLastInput > 120 || !visible || reducedMotion) {
      orbitSamples.length = 0;
      orbitLastFrame = null;
      return 1;
    }
    if (orbitLastFrame !== null) {
      const interval = now - orbitLastFrame;
      if (interval > 0 && interval < 120) orbitSamples.push(interval);
      else orbitSamples.length = 0;
    }
    orbitLastFrame = now;
    if (orbitSamples.length >= 12 && now >= orbitNextChange) {
      const slow = orbitSamples.filter((interval) => interval > 26).length;
      const fast = orbitSamples.filter((interval) => interval < 19).length;
      if (slow >= 9 && orbitQuality > 0) {
        orbitQuality--;
        orbitNextChange = now + 650;
        orbitSamples.length = 0;
      } else if (orbitSamples.length >= 36) {
        if (fast >= 33 && orbitQuality < orbitScales.length - 1) {
          orbitQuality++;
          orbitNextChange = now + 1100;
        }
        orbitSamples.length = 0;
      }
    }
    if (orbitSamples.length > 36) orbitSamples.shift();
    return orbitScales[orbitQuality];
  }
  return {
    orbitResolution,
    noteInput() {
      orbitInput = true;
    },
    get active() {
      return orbitLastFrame !== null;
    },
  };
}

const renderScales = [0.44, 0.58, 0.72, 0.86, 1];
const fullQuality = renderScales.length - 1;

export function createOrbitResolution(displayInterval = 1000 / 60) {
  const slowInterval = displayInterval * 1.32;
  const fastInterval = displayInterval * 1.14;
  let quality = fullQuality;
  let lastFrame = null;
  let inputPending = false;
  let inputUntil = 0;
  let nextChange = 0;
  let slowFrames = 0;
  let fastTime = 0;
  let active = false;

  function orbitResolution(now, { animating, visible }) {
    if (inputPending) inputUntil = now + 140;
    inputPending = false;
    active = visible && (animating || now < inputUntil);
    if (visible && lastFrame !== null) {
      const interval = now - lastFrame;
      slowFrames = interval > slowInterval ? slowFrames + 1 : 0;
      fastTime = interval < fastInterval && interval > 0 ? fastTime + interval : 0;
      const step = interval >= 85 ? -2 : slowFrames >= 3 ? -1 : fastTime >= 750 ? 1 : 0;
      if (step && now >= nextChange) {
        const next = Math.min(fullQuality, Math.max(0, quality + step));
        if (next !== quality) {
          quality = next;
          nextChange = now + (step < 0 ? 240 : 900);
          slowFrames = fastTime = 0;
        }
      }
    }
    if (!active) {
      lastFrame = null;
      slowFrames = fastTime = 0;
      // Sur les appareils les plus lents, le rendu au repos reste abordable.
      return quality <= 1 ? renderScales[2] : 1;
    }

    lastFrame = now;
    return renderScales[quality];
  }

  return {
    orbitResolution,
    noteInput() {
      inputPending = true;
    },
    resetTiming() {
      inputPending = false;
      inputUntil = 0;
      lastFrame = null;
      slowFrames = fastTime = 0;
      active = false;
    },
    get active() {
      return active;
    },
  };
}

import { clamp } from '../scene/vecteurs.js';
export function createTubeSignal({ reduced, broadcast, broadcastSurface, isVisible }) {
  // All distances here are in the coordinates of the 480 × 360 broadcast surface.
  const tubeWidth = 480,
    tubeHeight = 360,
    tubeLines = 288;
  const tubeRaster = document.querySelector('#broadcast-raster');
  const scrambledRaster = document.querySelector('#broadcast-interference');
  const scrambleFrameTime = 85;
  let tubeReady = false,
    lastScrambleFrame = -1,
    lastScrambleSignal = '',
    scrambledPixels = null;
  let scrambledOffsets;
  let scrambledContext;

  function tubeRandom(seed) {
    seed ||= 1;
    return () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
  }

  function paintTubeRaster() {
    const context = tubeRaster?.getContext('2d');
    if (!context) return;
    context.scale(tubeRaster.width / tubeWidth, tubeRaster.height / tubeHeight);
    function trace(offset, width, color) {
      context.beginPath();
      for (let row = 0; row < tubeLines; row++) {
        const y = ((row + 0.5) * tubeHeight) / tubeLines + offset;
        const bend = (tubeHeight * 0.5 - y) * 0.042;
        context.moveTo(0, y + bend);
        context.quadraticCurveTo(tubeWidth * 0.5, y - bend, tubeWidth, y + bend);
      }
      context.lineWidth = width;
      context.strokeStyle = color;
      context.stroke();
    }
    trace(0.09, 0.55, 'rgba(17,25,35,.64)');
    trace(-0.43, 0.34, 'rgba(240,248,255,.19)');
  }

  function curvedRasterOffsets(width, height) {
    const offsets = new Uint32Array(width * height);
    for (let x = 0; x < width; x++) {
      const u = ((x + 0.5) * 2) / width - 1;
      const curvature = u * u * 0.042;
      for (let y = 0; y < height; y++) {
        const bowedY = Math.round(y + (height * 0.5 - y) * curvature);
        offsets[y * width + x] = (bowedY * width + x) * 4;
      }
    }
    return offsets;
  }

  function systerLineOrder(height, random) {
    // Like Syster, retain 32 scanlines, emit a selected line, and replace it
    // immediately. The final scanline lies outside the shuffled active field.
    const active = height - 1,
      capacity = 32;
    const memory = Uint16Array.from({ length: capacity }, (_, row) => row);
    const order = new Uint16Array(height);
    for (let row = 0; row < active; row++) {
      const next = row + capacity;
      const slot = next < active ? Math.floor(random() * capacity) : next - active;
      order[row] = memory[slot];
      memory[slot] = next;
    }
    order[active] = active;
    return order;
  }

  function prepareTubePicture() {
    if (tubeReady || typeof window === 'undefined') return;
    tubeReady = true;
    paintTubeRaster();
  }

  function paintScrambledBroadcast(now) {
    if (!isVisible() || broadcast.hidden || !scrambledRaster) return;
    const signal = broadcast.dataset.crtSignal;
    if (!signal) return;
    const frame = reduced.matches ? 0 : Math.floor(now / scrambleFrameTime);
    if (frame === lastScrambleFrame && signal === lastScrambleSignal) return;
    scrambledContext ??= scrambledRaster.getContext('2d');
    if (!scrambledContext) return;
    lastScrambleFrame = frame;
    lastScrambleSignal = signal;
    const width = scrambledRaster.width,
      height = scrambledRaster.height;
    scrambledPixels ??= scrambledContext.createImageData(width, height);
    scrambledOffsets ??= curvedRasterOffsets(width, height);
    const pixels = scrambledPixels.data;
    const field = tubeRandom(0x4267e5d3 ^ frame);
    const shift = reduced.matches ? 0 : (now / 18000) * Math.PI * 2;
    const order = systerLineOrder(height, field);
    const carrier = signal === 'carrier';
    const strength = carrier ? 209 : 177;
    const travel = reduced.matches ? 0 : Math.sin(shift * 4) * 1.25;
    broadcastSurface.style.setProperty('--interference-shift', travel.toFixed(2) + 'px');
    for (let y = 0; y < height; y++) {
      const source = order[y],
        grain = field(),
        phase = field();
      const sway = Math.sin(source * 0.02 + shift) * 16 + Math.sin(source * 0.058 - shift) * 11;
      const contour = Math.sin(source * 0.121 + shift * 0.6) * 11 + Math.sin(source * 0.239) * 3;
      const left = width * 0.28 + sway + contour;
      const centre = width * 0.56 - sway * 0.61 + contour * 0.65;
      const right = width * 0.78 + sway * 0.41 - contour;
      const drift = (phase - 0.5) * 9;
      const bright = 0.48 + 0.52 * Math.sin(source * 0.085 + shift * 3);
      // In SECAM the chroma carriers alternate on successive lines.
      const chromaLost = (source - y) % 2 !== 0;
      const chromaBurst = chromaLost && y > height * 0.72 && phase > 0.53;
      const streak = grain > 0.91;
      const floor = 12 + grain * 32;
      for (let x = 0; x < width; x++) {
        const index = scrambledOffsets[y * width + x];
        const entrance = clamp((x - left + drift) * 0.14, 0, 1);
        const fragment = clamp((Math.min(x - centre, right - x) + drift) * 0.19, 0, 1);
        const luma = floor + entrance * (23 + bright * 42) + fragment * (20 + bright * 47) + streak * 24;
        pixels[index] = luma + (chromaLost ? 4 : 18) * entrance + (chromaBurst ? 15 : 0);
        pixels[index + 1] = luma * 0.91 + fragment * 5;
        pixels[index + 2] = luma * 0.83 + (chromaLost ? 14 : 0) + (chromaBurst ? 63 : 0);
        // Adjacent lines of the underlying programme show through in pieces.
        pixels[index + 3] =
          strength * (0.23 + 0.31 * grain + 0.29 * entrance + (streak || chromaBurst ? 0.15 : 0));
      }
    }
    scrambledContext.putImageData(scrambledPixels, 0, 0);
  }

  function updateTubeReception(now) {
    if (!isVisible() || broadcast.hidden) return;
    paintScrambledBroadcast(now);
  }
  return { prepareTubePicture, paintScrambledBroadcast, updateTubeReception };
}

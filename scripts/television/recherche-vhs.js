import { clamp } from '../scene/vecteurs.js';

export function paintSearchField(pixels, width, height, field, direction, strength, signalLoss = false) {
  pixels.fill(0);
  const phase = field * 0.26;
  const creep = direction * (0.041 * Math.sin(phase) + 0.013 * Math.sin(phase * 2.7));
  const headOffset = (field % 2) * 0.004;
  const upper = 0.16 + creep + headOffset,
    lower = 0.81 + creep - headOffset;
  const upperWidth = (0.021 + 0.011 * (0.5 + 0.5 * Math.sin(phase * 1.3))) * Math.max(0.53, strength);
  const lowerWidth = (0.028 + 0.015 * (0.5 + 0.5 * Math.cos(phase * 0.87))) * Math.max(0.53, strength);
  let seed = Math.imul(field + 77, 0x9e3779b9) ^ (direction < 0 ? 0x145c26a7 : 0x4c298279);
  const sample = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  for (let y = 0; y < height; y++) {
    const line = (y + 0.5) / height;
    // Different tracks cut in and out over several adjacent scan lines.
    const upperLoss = 1 - Math.abs(line - upper) / upperWidth;
    const lowerLoss = 1 - Math.abs(line - lower) / lowerWidth;
    const switchLoss = (1 - Math.abs(line - (0.967 + creep * 0.13)) / 0.013) * 0.49;
    // During a genuine break in the signal, a wide dropout replaces several
    // fields until the incoming picture locks again.
    const unlock = signalLoss ? clamp((0.103 - Math.abs(line - (0.5 + creep * 0.28))) / 0.03, 0, 1) : 0;
    const loss = Math.max(upperLoss, lowerLoss, switchLoss, unlock);
    if (loss <= 0) continue;
    const lineNoise = sample();
    const cover = strength * Math.sqrt(loss) * (0.64 + 0.36 * lineNoise);
    const dropout = sample();
    const interruptedLine = loss > 0.64 && lineNoise > 0.87;
    let length = 0,
      level = 0;
    const offset = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (length-- <= 0) {
        // VHS noise resolves as short horizontal streaks, not square grains.
        length = 1 + Math.floor(sample() * (lineNoise > 0.83 ? 18 : 7));
        level = sample();
      }
      const grain = sample();
      const lossPulse = interruptedLine && level < 0.45;
      const luma = lossPulse
        ? 11 + 47 * grain
        : 21 + 213 * clamp(0.7 * level + 0.3 * grain + (lineNoise - 0.5) * 0.29, 0, 1);
      const index = offset + x * 4;
      pixels[index] = luma + (dropout > 0.88 ? 3 : 0);
      pixels[index + 1] = luma;
      pixels[index + 2] = luma + (dropout > 0.88 ? 10 : 3);
      pixels[index + 3] =
        255 * Math.max(unlock, cover * (lossPulse ? 0.92 : 0.36 + 0.64 * Math.max(grain, level)));
    }
  }
}

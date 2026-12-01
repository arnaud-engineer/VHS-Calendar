import { createAudioNodes } from './noeuds-audio.js';
import { clamp } from '../scene/vecteurs.js';

// Web Audio synthesis. The loudspeaker, CRT electronics and deck are separate.
const fastDeckPlaybackRate = 1.35;
const quickLoadGain = 0.4;
const stillTapeGain = 0.32;

export function createTVAudio(context, recordings, initialPower, readState) {
  const out = context.createGain();
  out.gain.value = 0.7;
  out.connect(context.destination);
  const monitorBus = context.createGain();
  const deckBus = context.createGain();
  monitorBus.connect(out);
  deckBus.connect(out);
  let glassTapBuffer;
  const coldStartBytes = recordings.coldStartRecording.slice(0);
  const coldStart = context.decodeAudioData(coldStartBytes).catch(() => null);
  const tapBytes = recordings.glassTapRecording.slice(0);
  context.decodeAudioData(tapBytes).then(
    (decoded) => {
      glassTapBuffer = decoded;
    },
    () => {}
  );
  const { noise, oscillator, filter, sustained } = createAudioNodes(context, monitorBus);
  const speaker = sustained(noise(true), [filter('highpass', 360), filter('lowpass', 4600)]);
  let encryptedHiss, encryptedVoice;
  let recordedSpeaker;
  const staticBytes = recordings.staticRecording.slice(0);
  context.decodeAudioData(staticBytes).then(
    (decoded) => {
      const source = context.createBufferSource();
      source.buffer = decoded;
      source.loop = true;
      recordedSpeaker = sustained(source);
    },
    () => {}
  );
  const whistle = sustained(oscillator('sine', 15625));
  const transformer = sustained(oscillator('sine', 7812.5));
  const reference = sustained(oscillator('sine', 1000));
  const hum = sustained(oscillator('triangle', 100), [filter('lowpass', 335)]);
  const tubeHumGain = 0.035;
  let recordedHum;
  const tubeHumBytes = recordings.tubeHumRecording.slice(0);
  context.decodeAudioData(tubeHumBytes).then(
    (decoded) => {
      const source = context.createBufferSource();
      source.buffer = decoded;
      source.loop = true;
      recordedHum = sustained(source);
      return recordedHum;
    },
    () => null
  );
  const motor = sustained(oscillator('triangle', 180), [filter('lowpass', 1350)], deckBus);
  const friction = sustained(noise(true), [filter('bandpass', 872, 0.9)], deckBus);
  const winding = sustained(oscillator('triangle', 354), [filter('lowpass', 1880)], deckBus);
  const deckBuffers = {};
  const deckLoops = {};
  Promise.all(
    Object.entries(recordings.deck).map(async ([id, sample]) => {
      const bytes = sample.slice(0);
      const decoded = await context.decodeAudioData(bytes).catch(() => null);
      if (!decoded || context.state === 'closed') return;
      deckBuffers[id] = decoded;
      if (['rolling', 'ff', 'rew', 'wand-lift', 'drawer'].includes(id)) {
        const source = context.createBufferSource();
        source.buffer = decoded;
        source.loop = true;
        deckLoops[id] = sustained(source, [], id === 'wand-lift' || id === 'drawer' ? out : deckBus);
      }
    })
  );
  function playDeckRecording(id, volume = 1, offset = 0, delay = 0, output = deckBus) {
    const buffer = deckBuffers[id];
    if (!buffer || offset >= buffer.duration) return false;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(output);
    source.onended = () => gain.disconnect();
    source.start(context.currentTime + delay, offset);
    return true;
  }
  let lastWind = '',
    deckUsesRecording = false;
  let lastPower = initialPower,
    lastDeck = '',
    played = new Set(),
    powerBus;
  if (lastPower === 'off') deckBus.gain.value = 0;
  function level(channel, value, slew = 0.04) {
    if (Math.abs(value - channel.target) < 0.0008 && value !== 0) return;
    if (value === channel.target) return;
    channel.target = value;
    channel.gain.setTargetAtTime(value, context.currentTime, slew);
  }
  function burst(freq, volume, duration, q = 1, delay = 0, output = out) {
    const t = context.currentTime + delay;
    const source = noise();
    const resonance = filter('bandpass', freq, q);
    const gain = context.createGain();
    source.connect(resonance);
    resonance.connect(gain);
    gain.connect(output);
    gain.gain.setValueAtTime(0.00001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.00001, t + duration);
    source.start(t, Math.random() * 0.75);
    source.stop(t + duration + 0.008);
    return source;
  }
  function ping(freq, end, volume, duration, type = 'sine', delay = 0, output = out) {
    const t = context.currentTime + delay;
    const source = oscillator(type, freq);
    const gain = context.createGain();
    source.connect(gain);
    gain.connect(output);
    source.frequency.setValueAtTime(freq, t);
    source.frequency.exponentialRampToValueAtTime(end, t + duration);
    gain.gain.setValueAtTime(0.00001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.00001, t + duration);
    source.start(t);
    source.stop(t + duration + 0.008);
    return source;
  }
  function tap() {
    if (glassTapBuffer) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = glassTapBuffer;
      gain.gain.value = 0.45;
      source.connect(gain);
      gain.connect(out);
      source.start();
      return;
    }
    burst(1080, 0.12, 0.093, 2.5);
    ping(761, 735, 0.032, 0.112);
    ping(1614, 1598, 0.027, 0.071, 'sine', 0.001);
    ping(2460, 2420, 0.013, 0.048, 'sine', 0.002);
  }
  function pitch(channel, hz, slew) {
    if (channel.pitch === hz) return;
    channel.pitch = hz;
    const parameter = channel.source.frequency ?? channel.source.playbackRate;
    parameter.setTargetAtTime(hz, context.currentTime, slew);
  }
  function degaussing(output) {
    const t = context.currentTime + 0.018;
    // On 50 Hz mains the coil and case resonate mainly at twice mains frequency.
    let tail;
    for (const [hz, peak, decay] of [
      [100, 0.14, 0.127],
      [200, 0.048, 0.075],
      [300, 0.017, 0.047],
    ]) {
      const source = oscillator('sine', hz);
      const gain = context.createGain();
      source.connect(gain);
      gain.connect(output);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.017);
      gain.gain.setTargetAtTime(0, t + 0.017, decay);
      source.start(t);
      source.stop(t + 0.98);
      tail = source;
    }
    return tail;
  }
  function power(turnedOn, degauss, cold = degauss) {
    const t = context.currentTime;
    if (powerBus) powerBus.gain.setTargetAtTime(0, t, 0.024);
    const bus = context.createGain();
    bus.connect(monitorBus);
    powerBus = bus;
    const finish = (source) => {
      source.onended = () => {
        bus.disconnect();
        if (powerBus === bus) powerBus = null;
      };
    };
    const synthesize = () => {
      let tail;
      if (turnedOn && !cold) {
        tail = burst(910, 0.16, 0.085, 1.2, 0, bus);
      } else if (turnedOn) {
        burst(910, 0.12, 0.074, 1.2, 0, bus);
        burst(240, 0.072, 0.16, 0.9, 0.009, bus);
        if (degauss) {
          tail = degaussing(bus);
          burst(330, 0.075, 0.29, 0.76, 0.018, bus);
        } else ping(104, 93, 0.04, 0.18, 'triangle', 0.014, bus);
        const sweep = ping(15390, 15625, 0.006, 0.16, 'sine', 0.048, bus);
        tail ??= sweep;
      } else {
        burst(950, 0.097, 0.063, 1.1, 0, bus);
        burst(230, 0.053, 0.115, 0.93, 0.006, bus);
        ping(148, 71, 0.034, 0.16, 'triangle', 0.006, bus);
        tail = ping(15625, 11200, 0.008, 0.17, 'sine', 0, bus);
        burst(5200, 0.016, 0.13, 1.1, 0.024, bus);
      }
      finish(tail);
    };
    if (turnedOn && cold && degauss) {
      coldStart.then((recording) => {
        if (powerBus !== bus) {
          bus.disconnect();
          return;
        }
        if (!recording) {
          synthesize();
          return;
        }
        const source = context.createBufferSource();
        source.buffer = recording;
        source.connect(bus);
        finish(source);
        source.start();
      });
    } else synthesize();
  }
  const deckSounds = {
    load: [
      [465, 780, 0.09, 0.08],
      [938, 535, 0.105, 0.11],
      [1488, 910, 0.08, 0.073],
      [1745, 690, 0.041, 0.05],
      [1948, 385, 0.095, 0.14],
      [2730, 1120, 0.069, 0.11],
    ],
    eject: [
      [70, 930, 0.058, 0.086],
      [710, 640, 0.081, 0.09],
      [1150, 400, 0.092, 0.12],
      [1309, 1210, 0.055, 0.064],
      [1900, 640, 0.082, 0.084],
      [2100, 1020, 0.053, 0.071],
    ],
    remove: [
      [75, 830, 0.057, 0.115],
      [530, 1240, 0.071, 0.11],
    ],
  };
  function update(now) {
    const {
      visible,
      tv,
      liftingWand,
      crtTransition,
      raster,
      staticOn,
      gain,
      encrypted,
      cassette,
      elapsed,
      moving,
      liftTime,
      station,
      indexWind,
      blindWind,
    } = readState(now);
    const effects = tv.effects !== false;
    const on = tv.power === 'on';
    const crt = visible && effects && on;
    if (deckLoops['wand-lift']) {
      const lifting = visible && effects && liftingWand;
      level(deckLoops['wand-lift'], lifting ? 0.48 : 0, lifting ? 0.13 : 0.22);
    }
    if (lastPower !== tv.power) {
      deckBus.gain.setTargetAtTime(tv.power === 'off' ? 0 : 1, context.currentTime, 0.009);
      if (visible && effects && (on || lastPower === 'on'))
        power(on, crtTransition?.degauss, crtTransition?.riseAt - crtTransition?.start > 1000);
      else if (powerBus) powerBus.gain.setTargetAtTime(0, context.currentTime, 0.024);
      lastPower = tv.power;
    }
    const syntheticTube = crt && !recordedHum;
    level(whistle, syntheticTube ? 0.0041 : 0, 0.095);
    level(transformer, syntheticTube ? 0.0017 : 0, 0.1);
    level(hum, syntheticTube ? 0.006 : 0, 0.09);
    if (recordedHum) level(recordedHum, crt ? tubeHumGain : 0, 0.09);
    const staticVolume = visible && staticOn ? 0.135 * gain * raster : 0;
    level(speaker, recordedSpeaker ? 0 : staticVolume, 0.04);
    if (recordedSpeaker) level(recordedSpeaker, staticVolume, 0.04);
    const signal = encrypted ? gain * raster : 0;
    if (signal > 0) {
      encryptedHiss ??= sustained(noise(true), [filter('bandpass', 2150, 0.72), filter('lowpass', 6300)]);
      // Model the lower sideband at a transposed carrier frequency, with
      // synthetic speech-like dynamics and no input from the YouTube iframe.
      const carrier = 6800;
      encryptedVoice ??= [7, 10, 14, 18, 22, 27, 32].map((harmonic) => ({
        harmonic,
        ...sustained(oscillator('sine', carrier - harmonic * 132)),
      }));
      const time = now / 1000;
      const cadence = time * 4.2 + 0.37 * Math.sin(time * 1.8) + 0.23 * Math.sin(time * 3.1);
      const syllable = Math.sin(Math.PI * (cadence - Math.floor(cadence))) ** 1.7;
      const phrase = clamp(0.52 + 0.51 * Math.sin(time * 1.43) + 0.25 * Math.sin(time * 0.91), 0.07, 1);
      level(encryptedHiss, (0.062 + 0.056 * syllable * phrase) * signal, 0.037);
      const pitch = 132 + 19 * Math.sin(time * 2.6) + 13 * Math.sin(time * 4.3);
      const formant = 2300 + 790 * Math.sin(time * 6.8) + 330 * Math.sin(time * 11);
      for (const voice of encryptedVoice) {
        const sourceFrequency = voice.harmonic * pitch;
        voice.source.frequency.setTargetAtTime(carrier - sourceFrequency, context.currentTime, 0.029);
        const emphasis = Math.exp(-(((sourceFrequency - formant) / 1250) ** 2));
        level(voice, 0.03 * emphasis * syllable * phrase * signal, 0.029);
      }
    } else if (encryptedHiss) {
      level(encryptedHiss, 0, 0.037);
      for (const voice of encryptedVoice) level(voice, 0, 0.029);
    }
    level(
      reference,
      visible &&
        on &&
        !tv.menu &&
        ((tv.tape && tv.transport === 'play' && tv.position % 16 < 3) || (tv.channel === 0 && tv.avMire))
        ? 0.023 * gain * raster
        : 0,
      0.045
    );
    const phase = cassette.phase;
    const id = phase + ':' + cassette.start;
    if (lastDeck !== id) {
      lastDeck = id;
      deckUsesRecording = Boolean(deckBuffers[phase]);
      played = new Set();
    }
    const t = elapsed;
    const sound = visible && effects && tv.power !== 'off';
    if (sound && moving && deckUsesRecording) {
      const cue = phase === 'load' ? liftTime : phase === 'remove' ? 65 : 0;
      if (t >= cue && !played.has(cue)) {
        played.add(cue);
        playDeckRecording(phase, 0.8, (t - cue) / 1000);
      }
    } else if (sound && moving) {
      for (const [at, freq, volume, duration] of deckSounds[phase]) {
        if (t < at || played.has(at)) continue;
        played.add(at);
        if (t - at < 105) burst(freq, volume, duration, 1, 0, deckBus);
      }
    }
    const heldIn =
      !deckUsesRecording && ((phase === 'load' && t > 1020 && t < 2730) || (phase === 'eject' && t < 1930));
    const sliding = !deckUsesRecording && ((phase === 'load' && t < 970) || (phase === 'remove' && t < 575));
    const virtualWind = station.seekSoundUntil > now;
    const windingNow = (tv.tape && ['rew', 'ff'].includes(tv.transport)) || virtualWind || indexWind;
    const fastWind = indexWind || (virtualWind ? station.deckStopped : blindWind);
    const rolling = tv.tape && ['play', 'record'].includes(tv.transport);
    const direction = indexWind
      ? indexWind.direction
      : virtualWind
        ? station.seekDirection
        : tv.transport === 'rew'
          ? -1
          : 1;
    const wind = sound && windingNow ? (direction < 0 ? 'rew' : 'ff') : '';
    if (lastWind && lastWind !== wind && visible && effects && tv.power !== 'off') deckStopClack();
    lastWind = wind;
    const recordedWind = wind && deckLoops[wind];
    const recordedRolling = rolling && !wind && deckLoops.rolling;
    if (deckLoops.rolling) level(deckLoops.rolling, sound && recordedRolling ? 0.25 : 0, 0.07);
    for (const kind of ['rew', 'ff']) {
      const loop = deckLoops[kind];
      if (!loop) continue;
      level(loop, wind === kind ? (fastWind ? 0.9 : 0.52) : 0, wind === kind ? 0.08 : 0.02);
      if (wind === kind) pitch(loop, fastWind ? fastDeckPlaybackRate : 1, 0.085);
    }
    const syntheticRolling = rolling && !recordedRolling && !wind;
    const syntheticWind = windingNow && !recordedWind;
    level(motor, sound ? (heldIn ? 0.027 : syntheticRolling ? 0.01 : 0) : 0, 0.05);
    level(
      friction,
      sound
        ? syntheticWind
          ? fastWind
            ? 0.039
            : 0.025
          : sliding
            ? 0.043
            : heldIn
              ? 0.025
              : syntheticRolling
                ? 0.009
                : 0
        : 0,
      0.04
    );
    level(winding, sound && syntheticWind ? (fastWind ? 0.046 : 0.029) : 0, 0.055);
    const reelFill =
      virtualWind && station.seekDuration ? clamp(station.seekTarget / station.seekDuration, 0, 1) : 0.5;
    const takeup = station.seekDirection < 0 ? 1 - reelFill : reelFill;
    const searchPitch =
      (station.seekDirection < 0 ? 518 : 590) * (1 - 0.12 * takeup) + 5 * Math.sin(now * 0.026);
    const velocity = windingNow
      ? indexWind
        ? indexWind.direction < 0
          ? 464
          : 536
        : virtualWind
          ? searchPitch
          : tv.transport === 'rew'
            ? 464
            : 536
      : 240;
    pitch(winding, velocity * (fastWind ? 1.85 : 1), fastWind ? 0.045 : 0.1);
    pitch(motor, heldIn ? (phase === 'load' ? 217 : 177) : 141, 0.085);
  }
  function silenceDeckWind() {
    lastWind = '';
    for (const kind of ['rew', 'ff']) if (deckLoops[kind]) level(deckLoops[kind], 0, 0.009);
    level(winding, 0, 0.009);
    level(friction, 0, 0.012);
  }
  function deckStopClack(delay = 0) {
    if (!playDeckRecording('stop', 0.75, 0, delay)) burst(940, 0.12, 0.07, 1.1, delay, deckBus);
  }
  const sounds = {
    context,
    update,
    tap,
    stillTape: () => playDeckRecording('deck-still', stillTapeGain),
    deckFlap: () => {
      if (!playDeckRecording('spring-shift-a', 0.3)) burst(1150, 0.038, 0.055, 1.5, 0, deckBus);
    },
    cassetteLid: (open) => playDeckRecording(open ? 'lid-open' : 'lid-close', 0.8, 0, 0, out),
    reelReturn: () => playDeckRecording('spring-return', 0.45, 0, 0, out),
    reelShift: (sector, volume) =>
      playDeckRecording(sector % 2 ? 'spring-shift-a' : 'spring-shift-b', volume, 0, 0, out),
    shelfContact: (tape) => playDeckRecording('shelf', tape ? 0.84 : 0.49, 0, 0, out),
    drawerMotion: (speed) => {
      const channel = deckLoops.drawer;
      if (!channel) return;
      const t = context.currentTime;
      channel.gain.cancelScheduledValues(t);
      channel.gain.setTargetAtTime(0.36 * Math.min(1, speed / 2.5), t, 0.022);
      channel.gain.setTargetAtTime(0, t + 0.062, 0.06);
    },
    wandFall: () => playDeckRecording('wand-fall', 0.7, 0, 0, out),
    stopDeck: () => {
      silenceDeckWind();
      deckStopClack();
    },
    latch: () => {
      if (!playDeckRecording('latch', 0.8, 0, 0, out)) burst(1450, 0.14, 0.043, 2.2);
    },
    repairChime: () => playDeckRecording('repairChime', 0.85, 0, 0, out),
    tapeLimit: () => {
      silenceDeckWind();
      if (!playDeckRecording('tapeLimit', 0.84)) {
        burst(1560, 0.34, 0.055, 1.1, 0, deckBus);
        burst(425, 0.3, 0.08, 0.8, 0.005, deckBus);
      }
    },
    deckInstant: (phase) => {
      const id = phase === 'remove' ? phase : phase + '-quick';
      if (!playDeckRecording(id, phase === 'load' ? quickLoadGain : 0.8))
        burst(phase === 'load' ? 550 : 790, 0.088, 0.105, 1.15, 0, deckBus);
    },
  };
  return sounds;
}

// Bruit déterministe et nœuds communs aux circuits du tube et du magnétoscope.
export function createAudioNodes(context, monitorBus) {
  const length = context.sampleRate * 2;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 7758;
  for (let i = 0; i < length; i++) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    data[i] = seed / 2147483648 - 1;
  }
  function noise(loop = false) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    return source;
  }
  function oscillator(type, hz) {
    const source = context.createOscillator();
    source.type = type;
    source.frequency.value = hz;
    return source;
  }
  function filter(type, hz, q = 0.64) {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    return node;
  }
  function sustained(source, filters = [], output = monitorBus) {
    const gain = context.createGain();
    gain.gain.value = 0;
    let previous = source;
    for (const node of filters) {
      previous.connect(node);
      previous = node;
    }
    previous.connect(gain);
    gain.connect(output);
    source.start();
    return { source, gain: gain.gain, target: 0 };
  }
  return { noise, oscillator, filter, sustained };
}

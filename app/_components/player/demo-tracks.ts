/**
 * Three short demo tunes, synthesised in the visitor's browser. Nothing is downloaded
 * and nobody's recording is used.
 */

const RATE = 32000;
const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Small seeded generator, so each tune is the same every time. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

type Voice = {
  at: number;
  length: number;
  midi: number;
  gain: number;
  type?: OscillatorType;
  /** Adds a soft bell on top, for an electric-piano feel. */
  bell?: number;
  cutoff?: number;
};

function play(context: OfflineAudioContext, output: AudioNode, voice: Voice) {
  const { at, length, midi, gain, type = "sine", bell = 0, cutoff = 6000 } = voice;
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, at);
  envelope.gain.linearRampToValueAtTime(gain, at + 0.012);
  envelope.gain.exponentialRampToValueAtTime(gain * 0.35, at + length * 0.45);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);

  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(cutoff, at);
  filter.frequency.exponentialRampToValueAtTime(Math.max(cutoff * 0.35, 200), at + length);
  filter.connect(envelope).connect(output);

  const main = context.createOscillator();
  main.type = type;
  main.frequency.value = note(midi);
  main.connect(filter);
  main.start(at);
  main.stop(at + length);

  if (bell) {
    const carrier = context.createOscillator();
    const level = context.createGain();
    carrier.frequency.value = note(midi) * 4;
    level.gain.setValueAtTime(bell, at);
    level.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    carrier.connect(level).connect(filter);
    carrier.start(at);
    carrier.stop(at + 0.55);
  }
}

function noise(context: OfflineAudioContext, seconds: number, random: () => number) {
  const buffer = context.createBuffer(1, Math.ceil(seconds * RATE), RATE);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  return buffer;
}

function hit(
  context: OfflineAudioContext,
  output: AudioNode,
  buffer: AudioBuffer,
  at: number,
  { length, frequency, gain, q = 1 }: { length: number; frequency: number; gain: number; q?: number },
) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = buffer;
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  filter.Q.value = q;
  envelope.gain.setValueAtTime(gain, at);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(envelope).connect(output);
  source.start(at, (at * 0.37) % 1);
  source.stop(at + length);
}

function kick(context: OfflineAudioContext, output: AudioNode, at: number, gain: number) {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.frequency.setValueAtTime(130, at);
  oscillator.frequency.exponentialRampToValueAtTime(44, at + 0.12);
  envelope.gain.setValueAtTime(gain, at);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
  oscillator.connect(envelope).connect(output);
  oscillator.start(at);
  oscillator.stop(at + 0.3);
}

type Score = (context: OfflineAudioContext, output: AudioNode, seconds: number) => void;

/** Slow chords under rain on corrugated metal. */
const tinRoofRain: Score = (context, output, seconds) => {
  const random = seeded(7);
  const hiss = noise(context, 2, random);

  const rain = context.createBufferSource();
  const rainFilter = context.createBiquadFilter();
  const rainLevel = context.createGain();
  rain.buffer = hiss;
  rain.loop = true;
  rainFilter.type = "highpass";
  rainFilter.frequency.value = 2600;
  rainLevel.gain.value = 0.02;
  rain.connect(rainFilter).connect(rainLevel).connect(output);
  rain.start();
  for (let t = 0; t < seconds; t += 0.05 + random() * 0.16) {
    hit(context, output, hiss, t, {
      length: 0.03 + random() * 0.05,
      frequency: 1800 + random() * 4200,
      gain: 0.05 + random() * 0.14,
      q: 9,
    });
  }

  const beat = 60 / 74;
  const chords = [
    [41, 57, 60, 64, 67],
    [40, 55, 59, 62, 67],
    [38, 57, 60, 65, 69],
    [36, 55, 59, 64, 67],
  ];
  const melody = [76, 74, 72, 69, 72, 74, 67, 69];
  for (let bar = 0; bar * beat * 4 < seconds - 4; bar++) {
    const start = bar * beat * 4;
    const [bass, ...upper] = chords[bar % 4];
    play(context, output, { at: start, length: beat * 3.8, midi: bass, gain: 0.26, type: "triangle", cutoff: 500 });
    upper.forEach((midi, i) =>
      play(context, output, { at: start + i * 0.045, length: beat * 3.6, midi, gain: 0.085, bell: 0.1 }),
    );
    if (bar >= 2) {
      [1.5, 2.5, 3].forEach((offset, i) => {
        if (random() > 0.25) {
          play(context, output, {
            at: start + beat * offset,
            length: beat * 2,
            midi: melody[(bar * 3 + i) % melody.length],
            gain: 0.1,
            bell: 0.18,
          });
        }
      });
    }
    if (bar >= 4) {
      kick(context, output, start, 0.4);
      kick(context, output, start + beat * 2.5, 0.28);
      [1, 3].forEach((b) => hit(context, output, hiss, start + beat * b, { length: 0.16, frequency: 1700, gain: 0.2 }));
    }
  }
};

/** A bright, quick square-wave tune. */
const lastBusHome: Score = (context, output, seconds) => {
  const random = seeded(21);
  const hiss = noise(context, 1, random);
  const step = 60 / 124 / 2;
  const roots = [45, 41, 48, 43];
  const shapes = [
    [0, 7, 12, 15, 19, 15, 12, 7],
    [0, 7, 12, 16, 19, 16, 12, 7],
    [0, 7, 12, 16, 19, 24, 19, 16],
    [0, 7, 12, 16, 19, 16, 14, 12],
  ];
  const lead = [76, 0, 79, 81, 0, 79, 76, 0, 74, 0, 76, 72, 0, 74, 0, 0];
  for (let i = 0; i * step < seconds - 1.5; i++) {
    const at = i * step;
    const bar = Math.floor(i / 8);
    const root = roots[bar % 4];
    play(context, output, {
      at, length: step * 1.6, midi: root + 12 + shapes[bar % 4][i % 8], gain: 0.05, type: "square", cutoff: 2600,
    });
    if (i % 2 === 0) {
      play(context, output, { at, length: step * 1.5, midi: root, gain: 0.2, type: "triangle", cutoff: 900 });
    }
    const melody = lead[i % 16];
    if (bar >= 4 && melody) {
      play(context, output, { at, length: step * 2.2, midi: melody, gain: 0.06, type: "square", cutoff: 3400 });
    }
    if (bar >= 2) {
      if (i % 4 === 0) kick(context, output, at, 0.42);
      if (i % 4 === 2) hit(context, output, hiss, at, { length: 0.13, frequency: 2100, gain: 0.24 });
      hit(context, output, hiss, at, { length: 0.035, frequency: 8200, gain: 0.09 });
    }
  }
};

/** Wide pads with a slow arpeggio over them. */
const harbourLights: Score = (context, output, seconds) => {
  const beat = 60 / 88;
  const chords = [
    [38, 62, 66, 69, 73],
    [43, 62, 66, 71, 74],
    [35, 62, 66, 69, 74],
    [45, 61, 64, 69, 73],
  ];
  for (let bar = 0; bar * beat * 4 < seconds - 5; bar++) {
    const start = bar * beat * 4;
    const [bass, ...upper] = chords[Math.floor(bar / 2) % 4];
    play(context, output, { at: start, length: beat * 4.4, midi: bass, gain: 0.22, type: "triangle", cutoff: 420 });
    upper.forEach((midi) =>
      play(context, output, { at: start, length: beat * 5, midi: midi - 12, gain: 0.03, type: "sawtooth", cutoff: 900 }),
    );
    for (let i = 0; i < 8; i++) {
      const midi = upper[(i * 3 + bar) % upper.length] + (i % 4 === 3 ? 12 : 0);
      play(context, output, { at: start + (i * beat) / 2, length: beat * 1.7, midi, gain: 0.08, bell: 0.08 });
    }
  }
};

const SCORES = { tinRoofRain, lastBusHome, harbourLights };
export type DemoId = keyof typeof SCORES;

/** Renders a tune to a WAV file held in memory. */
export async function renderDemo(id: DemoId, seconds = 56): Promise<Blob> {
  const context = new OfflineAudioContext(1, seconds * RATE, RATE);

  const master = context.createGain();
  master.gain.setValueAtTime(0.9, 0);
  master.gain.setValueAtTime(0.9, seconds - 4);
  master.gain.linearRampToValueAtTime(0, seconds);
  const echo = context.createDelay(1);
  const feedback = context.createGain();
  echo.delayTime.value = 0.31;
  feedback.gain.value = 0.28;
  const limiter = context.createDynamicsCompressor();
  master.connect(limiter);
  master.connect(echo).connect(feedback).connect(echo);
  feedback.connect(limiter);
  limiter.connect(context.destination);

  SCORES[id](context, master, seconds);
  const samples = (await context.startRendering()).getChannelData(0);

  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

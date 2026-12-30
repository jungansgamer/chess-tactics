/** A resonance of the wood: frequency in Hz, loudness, and seconds until it has mostly died away. */
type Mode = [frequency: number, gain: number, decay: number];

interface Hit {
  /** Seconds from the start of the sound. */
  at: number;
  gain: number;
  modes: Mode[];
  /** The contact itself: noise below `cutoff` Hz. */
  contact: { cutoff: number; gain: number; decay: number };
}

const LENGTH = 0.3;

/** Renders the hits as samples between -1 and 1, with the loudest one at `peak`. */
export function render(hits: Hit[], sampleRate: number, peak: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.ceil(LENGTH * sampleRate));
  for (const { at, gain, modes, contact } of hits) {
    const smoothing = 1 - Math.exp((-2 * Math.PI * contact.cutoff) / sampleRate);
    let first = 0;
    let second = 0;
    for (let i = Math.round(at * sampleRate); i < out.length; i++) {
      const t = i / sampleRate - at;
      let sample = 0;
      for (const [frequency, loudness, decay] of modes) sample += loudness * Math.sin(2 * Math.PI * frequency * t) * Math.exp((-5 * t) / decay);
      // Two low-pass steps take the hiss out of the noise.
      first += smoothing * (Math.random() * 2 - 1 - first);
      second += smoothing * (first - second);
      sample += contact.gain * second * Math.exp((-5 * t) / contact.decay);
      // A 1 ms fade-in avoids a digital click.
      out[i] += gain * sample * Math.min(1, t / 0.001);
    }
  }
  const loudest = out.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
  const fade = Math.round(0.02 * sampleRate);
  return out.map((s, i) => (s / loudest) * peak * Math.min(1, (out.length - 1 - i) / fade));
}

/** A solid wooden board. */
const modes: Mode[] = [
  [245, 1, 0.1],
  [575, 0.7, 0.06],
  [1080, 0.4, 0.035],
  [1730, 0.18, 0.02],
];
const contact = { cutoff: 1800, gain: 1.5, decay: 0.015 };

/** The piece touches the board and settles a moment later. */
const place = (at: number): Hit[] => [
  { at, gain: 1, modes, contact },
  { at: at + 0.02, gain: 0.35, modes: modes.map(([f, g, d]) => [f * 1.06, g, d * 0.7]), contact },
];

export const MOVE = place(0);
/** First knocks the other piece, which is smaller and so sounds higher. */
export const CAPTURE: Hit[] = [
  { at: 0, gain: 0.7, modes: modes.map(([f, g, d]) => [f * 2.1, g, d * 0.5]), contact: { ...contact, cutoff: 2880 } },
  ...place(0.06),
];

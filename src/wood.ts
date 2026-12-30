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

export interface Wood {
  move: Hit[];
  capture: Hit[];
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

/** The piece touches the board and settles a moment later. A capture first knocks the other piece. */
function wood(modes: Mode[], contact: Hit['contact'], settle: number): Wood {
  const place = (at: number, gain: number): Hit[] => [
    { at, gain, modes, contact },
    { at: at + settle, gain: gain * 0.35, modes: modes.map(([f, g, d]) => [f * 1.06, g, d * 0.7]), contact },
  ];
  const clack: Hit = {
    at: 0,
    gain: 0.7,
    modes: modes.map(([f, g, d]) => [f * 2.1, g, d * 0.5]),
    contact: { ...contact, cutoff: contact.cutoff * 1.6 },
  };
  return { move: place(0, 1), capture: [clack, ...place(0.06, 1)] };
}

export const WOODS: Record<string, Wood> = {
  'A. Felted piece, soft': wood([[190, 1, 0.09], [430, 0.55, 0.05], [790, 0.2, 0.03]], { cutoff: 900, gain: 1.2, decay: 0.02 }, 0.022),
  'B. Solid wooden board': wood([[245, 1, 0.1], [575, 0.7, 0.06], [1080, 0.4, 0.035], [1730, 0.18, 0.02]], { cutoff: 1800, gain: 1.5, decay: 0.015 }, 0.02),
  'C. Hollow box board': wood([[330, 1, 0.16], [870, 0.45, 0.08], [1490, 0.25, 0.04]], { cutoff: 1500, gain: 1, decay: 0.012 }, 0.025),
  'D. Light, crisp tap': wood([[430, 0.8, 0.06], [1130, 0.8, 0.035], [2050, 0.45, 0.02], [3150, 0.2, 0.012]], { cutoff: 3500, gain: 1.4, decay: 0.008 }, 0.016),
  'E. Heavy piece, deep': wood([[125, 1, 0.14], [295, 0.8, 0.08], [560, 0.4, 0.045], [980, 0.15, 0.025]], { cutoff: 700, gain: 1.6, decay: 0.03 }, 0.028),
};

const MUTED_KEY = 'muted';

let context: AudioContext | undefined;

export const isMuted = () => localStorage.getItem(MUTED_KEY) === '1';
export const setMuted = (muted: boolean) => localStorage.setItem(MUTED_KEY, muted ? '1' : '0');

/** Browsers only allow audio after a tap or click, so call this directly from one. */
export function unlockSound(): void {
  context ??= new AudioContext();
  if (context.state !== 'running') void context.resume();
}

/** A short wooden knock: a burst of filtered noise for the contact and a falling low tone for the body. */
function knock(ctx: AudioContext, at: number, pitch: number, volume: number) {
  const length = 0.09;
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp((-i / samples.length) * 12);
  const contact = new AudioBufferSourceNode(ctx, { buffer: noise });
  const filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: pitch * 6, Q: 1.2 });
  contact.connect(filter).connect(new GainNode(ctx, { gain: volume })).connect(ctx.destination);
  contact.start(at);

  const body = new OscillatorNode(ctx, { frequency: pitch });
  const envelope = new GainNode(ctx, { gain: 0 });
  envelope.gain.setValueAtTime(volume * 0.6, at);
  envelope.gain.exponentialRampToValueAtTime(0.001, at + length);
  body.frequency.exponentialRampToValueAtTime(pitch * 0.6, at + length);
  body.connect(envelope).connect(ctx.destination);
  body.start(at);
  body.stop(at + length);
}

export function playMove(capture: boolean): void {
  if (isMuted() || context?.state !== 'running') return;
  const now = context.currentTime;
  if (capture) {
    knock(context, now, 330, 0.7);
    knock(context, now + 0.05, 210, 0.6);
  } else {
    knock(context, now, 220, 0.5);
  }
}

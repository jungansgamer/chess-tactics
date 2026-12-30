import { render, WOODS } from './wood';

const MUTED_KEY = 'muted';

const WOOD = WOODS['B. Solid wooden board'];

let context: AudioContext | undefined;
const buffers = new Map<boolean, AudioBuffer>();

export const isMuted = () => localStorage.getItem(MUTED_KEY) === '1';
export const setMuted = (muted: boolean) => localStorage.setItem(MUTED_KEY, muted ? '1' : '0');

/** Browsers only allow audio after a tap or click, so call this directly from one. */
export function unlockSound(): void {
  context ??= new AudioContext();
  if (context.state !== 'running') void context.resume();
}

function buffer(ctx: AudioContext, capture: boolean): AudioBuffer {
  let made = buffers.get(capture);
  if (!made) {
    const samples = render(capture ? WOOD.capture : WOOD.move, ctx.sampleRate, capture ? 0.7 : 0.5);
    made = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    made.copyToChannel(samples, 0);
    buffers.set(capture, made);
  }
  return made;
}

export function playMove(capture: boolean): void {
  if (isMuted() || context?.state !== 'running') return;
  // No two knocks on a real board sound exactly the same.
  const source = new AudioBufferSourceNode(context, { buffer: buffer(context, capture), playbackRate: 0.96 + Math.random() * 0.08 });
  source.connect(context.destination);
  source.start();
}

import { CAPTURE, MOVE, render } from './wood';

const MUTED_KEY = 'muted';

/** Running audio uses battery even in silence. Longer than any wait between a tap and the moves the app then plays. */
const IDLE_MS = 30_000;

let context: AudioContext | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
const buffers = new Map<boolean, AudioBuffer>();

export const isMuted = () => localStorage.getItem(MUTED_KEY) === '1';
export const setMuted = (muted: boolean) => localStorage.setItem(MUTED_KEY, muted ? '1' : '0');

/** Browsers only allow audio after a tap or click, so call this directly from one. */
export function unlockSound(): void {
  if (isMuted()) return;
  context ??= new AudioContext();
  // Also when it is running, because a pause may be on its way.
  context.resume().catch(() => {});
  pauseWhenIdle();
}

function pauseWhenIdle(): void {
  clearTimeout(idle);
  idle = setTimeout(() => context?.suspend().catch(() => {}), IDLE_MS);
}

/**
 * The audio stops when idle, and phones stop it when the app goes to the background or a call comes in. Any tap restarts it.
 * Touching the board gives no click event, hence touchend.
 */
export function keepSoundUnlocked(): void {
  for (const type of ['touchend', 'pointerup', 'click', 'keydown']) document.addEventListener(type, unlockSound, { capture: true, passive: true });
}

function buffer(ctx: AudioContext, capture: boolean): AudioBuffer {
  let made = buffers.get(capture);
  if (!made) {
    const samples = render(capture ? CAPTURE : MOVE, ctx.sampleRate, capture ? 0.7 : 0.5);
    made = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    made.copyToChannel(samples, 0);
    buffers.set(capture, made);
  }
  return made;
}

/** A sound that could only start later than this would no longer match its move. */
const MAX_DELAY = 500;

export function playMove(capture: boolean): void {
  if (isMuted() || !context) return;
  const ctx = context;
  pauseWhenIdle();
  if (ctx.state === 'running') {
    start(ctx, capture);
    return;
  }
  // The tap that plays a move may also be the one restarting the audio, which takes a moment.
  const asked = performance.now();
  ctx
    .resume()
    .then(() => {
      if (performance.now() - asked < MAX_DELAY) start(ctx, capture);
    })
    .catch(() => {});
}

function start(ctx: AudioContext, capture: boolean): void {
  // No two knocks on a real board sound exactly the same.
  const source = new AudioBufferSourceNode(ctx, { buffer: buffer(ctx, capture), playbackRate: 0.96 + Math.random() * 0.08 });
  source.connect(ctx.destination);
  source.start();
}

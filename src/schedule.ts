import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';

export type Outcome = 'failed' | 'solved';

/** Scheduling state of one puzzle in one set. */
export interface Progress {
  card: Card;
  firstSeen: Date | null;
  /** Set while a failed puzzle is waiting to be solved again, normally in the same session. */
  retryAt: Date | null;
}

export const RETRY_MINUTES = 10;

const scheduler = fsrs({ enable_short_term: false, enable_fuzz: false });

/** Solve times that make up the user's usual pace: the latest ones, once there are enough to compare with. */
const RECENT_SOLVES = 50;
const MIN_SOLVES = 10;

/** How long a solve took compared with the user's usual (median) time: 2 is twice as long. 1 until that is known. */
export function relativeTime(ms: number, earlier: number[]): number {
  if (earlier.length < MIN_SOLVES) return 1;
  const sorted = earlier.slice(-RECENT_SOLVES).sort((a, b) => a - b);
  const middle = sorted.length / 2;
  const median = (sorted[Math.ceil(middle) - 1] + sorted[Math.floor(middle)]) / 2;
  return median > 0 ? ms / median : 1;
}

/** Slow solves come back sooner and quick ones later. */
function rate(outcome: Outcome, relative: number) {
  if (outcome === 'failed') return Rating.Again;
  if (relative >= 2) return Rating.Hard;
  return relative <= 0.5 ? Rating.Easy : Rating.Good;
}

export function newProgress(now: Date): Progress {
  return { card: createEmptyCard(now), firstSeen: null, retryAt: null };
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Reviews are due for the whole day they fall on, not from an exact time. */
function reviewIsDue(p: Progress, now: Date): boolean {
  return p.firstSeen !== null && startOfDay(p.card.due) <= now;
}

/** Whether the puzzle was already tried today. The answer is still fresh, so solving it again is no evidence of learning. */
export function seenToday(p: Progress, now: Date): boolean {
  return p.card.last_review !== undefined && p.card.last_review >= startOfDay(now);
}

/**
 * Records an attempt. A failure returns in minutes and then again the next day.
 * `relative` is the solve time from `relativeTime`; it only affects when a solved puzzle returns.
 * Solving a puzzle again on the same day, or repeating a failed one, leaves its next review where it was.
 */
export function record(p: Progress, outcome: Outcome, now: Date, relative = 1): Progress {
  const failed = outcome === 'failed';
  const retryAt = failed ? new Date(now.getTime() + RETRY_MINUTES * 60_000) : null;
  if (!reviewIsDue(p, now) && (p.retryAt || (!failed && seenToday(p, now)))) {
    return { ...p, card: { ...p.card, last_review: now }, retryAt };
  }
  const { card } = scheduler.next(p.card, now, rate(outcome, relative));
  return { card, firstSeen: p.firstSeen ?? now, retryAt };
}

/** Every puzzle of a set, by the reason to show it. There is always a next one, so training never has to stop. */
export interface Queue<T> {
  /** Failed retries whose time has come, then due reviews (oldest first). */
  reviews: T[];
  /** Never shown yet. */
  fresh: T[];
  /** Not due yet, for extra practice: the ones not seen for longest first. */
  ahead: T[];
  /** Failed puzzles whose retry time has not come yet. */
  waiting: T[];
  /** The puzzle to show now, looking through the groups above in that order. */
  next: T | undefined;
}

export function buildQueue<T extends { progress: Progress }>(items: T[], now: Date): Queue<T> {
  const retries: T[] = [];
  const waiting: T[] = [];
  const due: T[] = [];
  const fresh: T[] = [];
  const ahead: T[] = [];

  for (const item of items) {
    const p = item.progress;
    if (!p.firstSeen) fresh.push(item);
    else if (p.retryAt) (p.retryAt <= now || reviewIsDue(p, now) ? retries : waiting).push(item);
    else if (reviewIsDue(p, now)) due.push(item);
    else ahead.push(item);
  }

  const byRetry = (a: T, b: T) => a.progress.retryAt!.getTime() - b.progress.retryAt!.getTime();
  retries.sort(byRetry);
  waiting.sort(byRetry);
  due.sort((a, b) => a.progress.card.due.getTime() - b.progress.card.due.getTime());
  ahead.sort((a, b) => a.progress.card.last_review!.getTime() - b.progress.card.last_review!.getTime());
  const reviews = [...retries, ...due];
  return { reviews, fresh, ahead, waiting, next: reviews[0] ?? fresh[0] ?? ahead[0] ?? waiting[0] };
}

import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';

export type Outcome = 'failed' | 'slow' | 'solved';

/** Scheduling state of one puzzle in one set. */
export interface Progress {
  card: Card;
  firstSeen: Date | null;
  /** Set while a failed puzzle is waiting to be solved again, normally in the same session. */
  retryAt: Date | null;
}

export const RETRY_MINUTES = 10;

const scheduler = fsrs({ enable_short_term: false, enable_fuzz: false });
const RATINGS = { failed: Rating.Again, slow: Rating.Hard, solved: Rating.Good } as const;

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
 * Solving a puzzle again on the same day, or repeating a failed one, leaves its next review where it was.
 */
export function record(p: Progress, outcome: Outcome, now: Date): Progress {
  const failed = outcome === 'failed';
  const retryAt = failed ? new Date(now.getTime() + RETRY_MINUTES * 60_000) : null;
  if (!reviewIsDue(p, now) && (p.retryAt || (!failed && seenToday(p, now)))) {
    return { ...p, card: { ...p.card, last_review: now }, retryAt };
  }
  const { card } = scheduler.next(p.card, now, RATINGS[outcome]);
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

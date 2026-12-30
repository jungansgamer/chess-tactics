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

/**
 * Records an attempt. A failure returns in minutes and then again the next day.
 * Solving that quick retry only clears it: the answer is still fresh, so it is no evidence of learning.
 */
export function record(p: Progress, outcome: Outcome, now: Date): Progress {
  const retryAt = outcome === 'failed' ? new Date(now.getTime() + RETRY_MINUTES * 60_000) : null;
  if (p.retryAt && !reviewIsDue(p, now)) return { ...p, retryAt };
  const { card } = scheduler.next(p.card, now, RATINGS[outcome]);
  return { card, firstSeen: p.firstSeen ?? now, retryAt };
}

export interface Queue<T> {
  /** Ready now, in the order to present them. */
  ready: T[];
  /** Failed puzzles whose retry time has not come yet. */
  waiting: T[];
  /** Counts of what is in `ready`. */
  reviews: number;
  fresh: number;
}

/** Failed retries first, then due reviews (oldest first), then today's remaining new puzzles. */
export function buildQueue<T extends { progress: Progress }>(items: T[], newPerDay: number, now: Date): Queue<T> {
  const today = startOfDay(now);
  const retries: T[] = [];
  const waiting: T[] = [];
  const due: T[] = [];
  const unseen: T[] = [];
  let introducedToday = 0;

  for (const item of items) {
    const p = item.progress;
    if (p.firstSeen && p.firstSeen >= today) introducedToday++;
    if (!p.firstSeen) unseen.push(item);
    else if (p.retryAt) (p.retryAt <= now || reviewIsDue(p, now) ? retries : waiting).push(item);
    else if (reviewIsDue(p, now)) due.push(item);
  }

  const byRetry = (a: T, b: T) => a.progress.retryAt!.getTime() - b.progress.retryAt!.getTime();
  retries.sort(byRetry);
  waiting.sort(byRetry);
  due.sort((a, b) => a.progress.card.due.getTime() - b.progress.card.due.getTime());
  const fresh = unseen.slice(0, Math.max(0, newPerDay - introducedToday));
  return {
    ready: [...retries, ...due, ...fresh],
    waiting,
    reviews: retries.length + due.length,
    fresh: fresh.length,
  };
}

import { expect, test } from 'vitest';
import { buildQueue, newProgress, record, relativeTime, type Outcome, type Progress } from '../src/schedule';

const start = new Date(2026, 0, 5, 12, 0);
const plus = (minutes: number, from = start) => new Date(from.getTime() + minutes * 60_000);
const DAY = 24 * 60;
const attempt = (outcome: Outcome, p = newProgress(start), at = start) => record(p, outcome, at);
const item = (id: string, progress: Progress) => ({ id, progress });
const ids = (list: { id: string }[]) => list.map((i) => i.id);

test('failed comes back first, then slow, usual and quick solves', () => {
  const solved = (relative: number) => record(newProgress(start), 'solved', start, relative).card.due.getTime();
  expect(attempt('failed').card.due.getTime()).toBeLessThan(solved(2));
  expect(solved(2)).toBeLessThan(solved(1));
  expect(solved(1)).toBeLessThan(solved(0.5));
});

test('the time of a failed attempt does not matter', () => {
  expect(record(newProgress(start), 'failed', start, 0.1)).toEqual(record(newProgress(start), 'failed', start, 9));
});

test('solve time is relative to the median of recent solves, once there are enough', () => {
  expect(relativeTime(90, Array(9).fill(10))).toBe(1);
  expect(relativeTime(90, Array(10).fill(10))).toBe(9);
  expect(relativeTime(30, [...Array(5).fill(10), ...Array(5).fill(20)])).toBe(2);
  expect(relativeTime(30, [10, 10, 10, 10, 10, 15, 900, 900, 900, 900, 900])).toBe(2);
  expect(relativeTime(20, [...Array(100).fill(900), ...Array(50).fill(10)])).toBe(2);
});

test('a failed puzzle returns after 10 minutes and again the next day', () => {
  const failed = attempt('failed');
  expect(buildQueue([item('a', failed)], plus(9)).reviews).toEqual([]);
  expect(ids(buildQueue([item('a', failed)], plus(9)).waiting)).toEqual(['a']);
  expect(ids(buildQueue([item('a', failed)], plus(10)).reviews)).toEqual(['a']);

  const retried = record(failed, 'solved', plus(10));
  expect(retried.retryAt).toBeNull();
  expect(retried.card).toEqual({ ...failed.card, last_review: plus(10) });
  // Solving it once more as extra practice does not postpone tomorrow's review either.
  const again = record(retried, 'solved', plus(20));
  expect(buildQueue([item('a', again)], plus(30)).reviews).toEqual([]);
  expect(ids(buildQueue([item('a', again)], plus(DAY)).reviews)).toEqual(['a']);
});

test('failing the retry schedules another retry', () => {
  expect(record(attempt('failed'), 'failed', plus(10)).retryAt).toEqual(plus(20));
});

test('a retry left for days counts as a real review', () => {
  const failed = attempt('failed');
  const later = record(failed, 'solved', plus(3 * DAY));
  expect(later.card.reps).toBe(2);
  expect(later.retryAt).toBeNull();
});

test('intervals grow with successes and shrink after a failure', () => {
  let p = attempt('solved');
  const gaps: number[] = [];
  for (let i = 0; i < 3; i++) {
    const at = p.card.due;
    p = record(p, 'solved', at);
    gaps.push(p.card.due.getTime() - at.getTime());
  }
  expect(gaps[1]).toBeGreaterThan(gaps[0]);
  expect(gaps[2]).toBeGreaterThan(gaps[1]);
  const at = p.card.due;
  expect(record(p, 'failed', at).card.due.getTime() - at.getTime()).toBeLessThan(gaps[0]);
});

test('reviews come before new puzzles, which have no daily limit', () => {
  const review = attempt('solved', newProgress(plus(-10 * DAY)), plus(-10 * DAY));
  const items = [...Array(50).keys()].map((n) => item(`n${n}`, newProgress(start)));
  const queue = buildQueue([...items, item('r', review)], start);
  expect(queue.next?.id).toBe('r');
  expect(queue.fresh).toHaveLength(50);
});

test('training never runs out, and goes round the whole set before repeating a puzzle', () => {
  const items = ['a', 'b', 'c'].map((id) => item(id, newProgress(start)));
  const shown: string[] = [];
  for (let i = 0; i < 9; i++) {
    const next = buildQueue(items, plus(i)).next!;
    shown.push(next.id);
    next.progress = attempt('solved', next.progress, plus(i));
  }
  expect(shown.join('')).toBe('abcabcabc');
});

test('a waiting retry is shown early only when nothing else is left', () => {
  const failed = item('f', attempt('failed'));
  expect(buildQueue([failed, item('s', attempt('solved'))], plus(1)).next?.id).toBe('s');
  expect(buildQueue([failed], plus(1)).next?.id).toBe('f');
});

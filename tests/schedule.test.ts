import { expect, test } from 'vitest';
import { buildQueue, newProgress, record, type Outcome, type Progress } from '../src/schedule';

const start = new Date(2026, 0, 5, 12, 0);
const plus = (minutes: number, from = start) => new Date(from.getTime() + minutes * 60_000);
const DAY = 24 * 60;
const attempt = (outcome: Outcome, p = newProgress(start), at = start) => record(p, outcome, at);
const item = (id: string, progress: Progress) => ({ id, progress });
const ids = (list: { id: string }[]) => list.map((i) => i.id);

test('failed comes back before slow, and slow before solved', () => {
  const [failed, slow, solved] = (['failed', 'slow', 'solved'] as const).map((o) => attempt(o).card.due.getTime());
  expect(failed).toBeLessThan(slow);
  expect(slow).toBeLessThan(solved);
});

test('a failed puzzle returns after 10 minutes and again the next day', () => {
  const failed = attempt('failed');
  expect(buildQueue([item('a', failed)], 10, plus(9)).ready).toEqual([]);
  expect(ids(buildQueue([item('a', failed)], 10, plus(9)).waiting)).toEqual(['a']);
  expect(ids(buildQueue([item('a', failed)], 10, plus(10)).ready)).toEqual(['a']);

  const retried = record(failed, 'solved', plus(10));
  expect(retried.retryAt).toBeNull();
  expect(retried.card).toEqual(failed.card);
  expect(buildQueue([item('a', retried)], 10, plus(20)).ready).toEqual([]);
  expect(ids(buildQueue([item('a', retried)], 10, plus(DAY)).ready)).toEqual(['a']);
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

test('reviews come before new puzzles, which are capped per day', () => {
  const review = attempt('solved', newProgress(plus(-10 * DAY)), plus(-10 * DAY));
  const items = [item('n1', newProgress(start)), item('n2', newProgress(start)), item('n3', newProgress(start)), item('r', review)];
  expect(ids(buildQueue(items, 2, start).ready)).toEqual(['r', 'n1', 'n2']);
  items[0].progress = attempt('solved');
  expect(ids(buildQueue(items, 2, plus(1)).ready)).toEqual(['r', 'n2']);
});

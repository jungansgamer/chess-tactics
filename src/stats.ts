import { h } from './dom';
import { buildQueue } from './schedule';
import type { Attempt, Item } from './store';

const MATURE_DAYS = 21;

/** Progress of a set, as shown on the home screen and while training. */
export function statistics(items: Item[], allAttempts: Attempt[]): HTMLElement {
  const queue = buildQueue(items, new Date());
  const seen = items.filter((i) => i.progress.firstSeen).length;
  const mature = items.filter((i) => i.progress.firstSeen && i.progress.card.stability >= MATURE_DAYS).length;
  const attempts = allAttempts.filter((a) => !a.retry);
  const correct = attempts.filter((a) => a.outcome !== 'failed').length;
  const accuracy = attempts.length ? `${Math.round((100 * correct) / attempts.length)}%` : '–';
  const stat = (value: string | number, label: string) => h('div', {}, h('strong', {}, String(value)), h('span', {}, label));
  return h(
    'div',
    { className: 'stats' },
    stat(queue.reviews.length, 'to review'),
    stat(`${seen}/${items.length}`, 'seen'),
    stat(mature, 'mastered'),
    stat(accuracy, 'solved'),
  );
}

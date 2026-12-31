import { loadBands, pickPuzzles } from './catalog';
import { app, h } from './dom';
import { buildQueue } from './schedule';
import { LINE_SECONDS, leadMovesOf, MAX_LEAD_MOVES } from './settings';
import * as store from './store';
import { train } from './train';
import { reloadIfUpdated } from './update';

const MATURE_DAYS = 21;

export async function showHome(message = ''): Promise<void> {
  reloadIfUpdated();
  const sets = await store.listSets();
  const cards = await Promise.all(sets.map(setCard));
  app().className = 'home';
  app().replaceChildren(
    h('h1', {}, 'Chess Tactics'),
    h('p', { className: 'message', role: 'status' }, message),
    ...cards,
    await createForm(sets.length === 0),
    backup(sets.length > 0),
    h(
      'footer',
      {},
      'Puzzles from the ',
      h('a', { href: 'https://database.lichess.org/#puzzles', target: '_blank', rel: 'noopener' }, 'Lichess database'),
      ' (CC0).',
    ),
  );
}

async function setCard(set: store.PuzzleSet): Promise<HTMLElement> {
  const [items, allAttempts] = await Promise.all([store.listItems(set.id), store.listAttempts(set.id)]);
  const queue = buildQueue(items, new Date());
  const seen = items.filter((i) => i.progress.firstSeen).length;
  const mature = items.filter((i) => i.progress.firstSeen && i.progress.card.stability >= MATURE_DAYS).length;
  const attempts = allAttempts.filter((a) => !a.retry);
  const correct = attempts.filter((a) => a.outcome !== 'failed').length;
  const accuracy = attempts.length ? `${Math.round((100 * correct) / attempts.length)}%` : '–';
  const lead = leadMovesOf(set);
  const start = lead ? ` · starts ${lead} ${lead === 1 ? 'move' : 'moves'} earlier` : '';
  const stat = (value: string | number, label: string) => h('div', {}, h('strong', {}, String(value)), h('span', {}, label));

  return h(
    'section',
    { className: 'card' },
    h('h2', {}, set.name),
    h('p', { className: 'muted' }, `Rated ${set.min}–${set.max} · ${items.length} puzzles${start}`),
    h(
      'div',
      { className: 'stats' },
      stat(queue.reviews.length, 'to review'),
      stat(`${seen}/${items.length}`, 'seen'),
      stat(mature, 'mastered'),
      stat(accuracy, 'solved'),
    ),
    h(
      'div',
      { className: 'row' },
      h('button', { className: 'primary', onclick: () => train(set, showHome) }, 'Train'),
      h(
        'button',
        {
          className: 'quiet',
          onclick: async () => {
            if (!confirm(`Delete "${set.name}" and all its progress? This cannot be undone.`)) return;
            await store.deleteSet(set.id);
            await showHome('Set deleted.');
          },
        },
        'Delete',
      ),
    ),
  );
}

async function createForm(open: boolean): Promise<HTMLElement> {
  const bands = await loadBands();
  const low = bands[0].band;
  const high = bands[bands.length - 1].band + 100;
  const number = (name: string, value: number, min: number, max: number, step = 1) =>
    h('input', { type: 'number', name, value: String(value), min: String(min), max: String(max), step: String(step), required: true });
  const field = (label: string, input: HTMLElement) => h('label', {}, label, input);

  const min = number('min', 1400, low, high - 100, 100);
  const max = number('max', 1600, low + 100, high, 100);
  const size = number('size', 200, 10, 1000);
  const lead = number('lead', 0, 0, MAX_LEAD_MOVES);
  const name = h('input', { name: 'name', placeholder: 'Optional', maxLength: 60 });
  const error = h('p', { className: 'error', role: 'alert' });
  const submit = h('button', { className: 'primary', type: 'submit' }, 'Create set');

  const form = h(
    'form',
    {
      onsubmit: async (event: Event) => {
        event.preventDefault();
        error.textContent = '';
        const [from, to] = [min.valueAsNumber, max.valueAsNumber];
        if (from >= to) {
          error.textContent = 'The highest rating must be above the lowest.';
          return;
        }
        submit.disabled = true;
        try {
          const puzzles = await pickPuzzles(from, to, size.valueAsNumber);
          await store.createSet(
            {
              id: crypto.randomUUID(),
              name: name.value.trim() || `Tactics ${from}–${to}`,
              min: from,
              max: to,
              leadMoves: lead.valueAsNumber,
              createdAt: new Date(),
            },
            puzzles,
          );
          // Asks the browser not to evict progress when space runs low.
          void navigator.storage?.persist?.();
          await showHome(`Set created with ${puzzles.length} puzzles.`);
        } catch (e) {
          error.textContent = `${(e as Error).message} Check your connection and try again.`;
          submit.disabled = false;
        }
      },
    },
    h('div', { className: 'fields' }, field('Lowest rating', min), field('Highest rating', max)),
    h('div', { className: 'fields' }, field('Puzzles in set', size), field('Start moves earlier', lead)),
    field('Name', name),
    h('p', { className: 'muted' }, 'Starting earlier shows a previous position and the moves to follow in your head. It cannot be changed later.'),
    h('p', { className: 'muted' }, `Work out the whole line first: after your first good move you have ${LINE_SECONDS} seconds to finish it.`),
    h('p', { className: 'muted' }, 'Failed puzzles return after 10 minutes and the next day.'),
    error,
    submit,
  );
  return h('details', { className: 'card', open }, h('summary', {}, 'New set'), form);
}

function backup(hasData: boolean): HTMLElement {
  const file = h('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
    onchange: async () => {
      const chosen = file.files?.[0];
      if (!chosen) return;
      if (hasData && !confirm('Importing replaces all sets and progress on this device. Continue?')) {
        file.value = '';
        return;
      }
      try {
        await store.importAll(await chosen.text());
        await showHome('Backup imported.');
      } catch (e) {
        await showHome((e as Error).message);
      }
    },
  });
  const save = async () => {
    const url = URL.createObjectURL(new Blob([await store.exportAll()], { type: 'application/json' }));
    h('a', { href: url, download: `chess-tactics-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return h(
    'details',
    { className: 'card' },
    h('summary', {}, 'Backup'),
    h('p', { className: 'muted' }, 'Progress is stored only on this device.'),
    h(
      'div',
      { className: 'row' },
      h('button', { onclick: save, disabled: !hasData }, 'Export'),
      h('button', { onclick: () => file.click() }, 'Import'),
      file,
    ),
  );
}

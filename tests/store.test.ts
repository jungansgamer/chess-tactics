import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { record } from '../src/schedule';
import * as store from '../src/store';

const now = new Date(2026, 0, 5, 12);
const set = (id: string) => ({ id, name: id, min: 1400, max: 1600, newPerDay: 10, slowSeconds: 60, createdAt: now });
const puzzle = (id: string) => ({ id, fen: 'f', moves: 'm', rating: 1500, themes: 't' });

test('progress survives export, delete and import', async () => {
  await store.createSet(set('a'), [puzzle('2'), puzzle('1')]);
  await store.createSet(set('b'), [puzzle('1')]);
  const [first] = await store.listItems('a');
  expect(first.puzzleId).toBe('2');
  first.progress = record(first.progress, 'failed', now);
  await store.saveAttempt(first, { setId: 'a', puzzleId: '2', at: now, outcome: 'failed', ms: 5, retry: false });
  const backup = await store.exportAll();

  await store.deleteSet('a');
  expect(await store.listItems('a')).toEqual([]);
  expect(await store.listAttempts('a')).toEqual([]);
  expect(await store.listItems('b')).toHaveLength(1);

  await store.importAll(backup);
  expect((await store.listItems('a'))[0]).toEqual(first);
  expect(await store.listAttempts('a')).toHaveLength(1);
});

test('a bad backup is rejected and changes nothing', async () => {
  const before = await store.exportAll();
  for (const bad of ['nope', '{}', '{"format":"chess-tactics-backup","version":1,"sets":[{}],"items":[],"attempts":[]}']) {
    await expect(store.importAll(bad)).rejects.toThrow('This file is not');
  }
  expect(await store.exportAll()).toBe(before);
});

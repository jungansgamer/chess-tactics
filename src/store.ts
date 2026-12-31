import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Puzzle } from './puzzle';
import { newProgress, type Outcome, type Progress } from './schedule';

export interface PuzzleSet {
  id: string;
  name: string;
  min: number;
  max: number;
  /** How many full moves before the tactic its puzzles start. Missing in older sets: read it with `leadMovesOf`. */
  leadMoves?: number;
  createdAt: Date;
}

export interface Item {
  setId: string;
  puzzleId: string;
  /** Position in the set: the order new puzzles are introduced. */
  order: number;
  puzzle: Puzzle;
  progress: Progress;
}

export interface Attempt {
  setId: string;
  puzzleId: string;
  at: Date;
  /** Older versions also stored 'slow', for a slow solve. */
  outcome: Outcome | 'slow';
  ms: number;
  /** A retry after a failure, or a repeat on the same day; left out of the success rate. */
  retry: boolean;
}

interface Schema extends DBSchema {
  sets: { key: string; value: PuzzleSet };
  items: { key: [string, string]; value: Item; indexes: { set: string } };
  attempts: { key: number; value: Attempt; indexes: { set: string } };
}

let db: Promise<IDBPDatabase<Schema>> | undefined;
function open() {
  return (db ??= openDB<Schema>('chess-tactics', 1, {
    upgrade(d) {
      d.createObjectStore('sets', { keyPath: 'id' });
      d.createObjectStore('items', { keyPath: ['setId', 'puzzleId'] }).createIndex('set', 'setId');
      d.createObjectStore('attempts', { autoIncrement: true }).createIndex('set', 'setId');
    },
  }));
}

export async function listSets(): Promise<PuzzleSet[]> {
  const sets = await (await open()).getAll('sets');
  return sets.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export async function getSet(id: string): Promise<PuzzleSet | undefined> {
  return (await open()).get('sets', id);
}

export async function listItems(setId: string): Promise<Item[]> {
  const items = await (await open()).getAllFromIndex('items', 'set', setId);
  return items.sort((a, b) => a.order - b.order);
}

export async function listAttempts(setId: string): Promise<Attempt[]> {
  return (await open()).getAllFromIndex('attempts', 'set', setId);
}

export async function createSet(set: PuzzleSet, puzzles: Puzzle[]): Promise<void> {
  const tx = (await open()).transaction(['sets', 'items'], 'readwrite');
  const progress = newProgress(set.createdAt);
  tx.objectStore('sets').put(set);
  puzzles.forEach((puzzle, order) =>
    tx.objectStore('items').put({ setId: set.id, puzzleId: puzzle.id, order, puzzle, progress }),
  );
  await tx.done;
}

export async function deleteSet(setId: string): Promise<void> {
  const tx = (await open()).transaction(['sets', 'items', 'attempts'], 'readwrite');
  tx.objectStore('sets').delete(setId);
  for (const name of ['items', 'attempts'] as const) {
    let cursor = await tx.objectStore(name).index('set').openCursor(setId);
    while (cursor) {
      cursor.delete();
      cursor = await cursor.continue();
    }
  }
  await tx.done;
}

export async function saveItems(items: Item[]): Promise<void> {
  const tx = (await open()).transaction('items', 'readwrite');
  items.forEach((item) => tx.store.put(item));
  await tx.done;
}

export async function saveAttempt(item: Item, attempt: Attempt): Promise<void> {
  const tx = (await open()).transaction(['items', 'attempts'], 'readwrite');
  tx.objectStore('items').put(item);
  tx.objectStore('attempts').add(attempt);
  await tx.done;
}

const FORMAT = 'chess-tactics-backup';

export async function exportAll(): Promise<string> {
  const d = await open();
  const [sets, items, attempts] = await Promise.all([d.getAll('sets'), d.getAll('items'), d.getAll('attempts')]);
  return JSON.stringify({ format: FORMAT, version: 1, sets, items, attempts });
}

const DATE_FIELDS = new Set(['createdAt', 'at', 'firstSeen', 'retryAt', 'due', 'last_review']);

function reviveDate(key: string, value: unknown) {
  if (!DATE_FIELDS.has(key) || typeof value !== 'string') return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date in backup: ${value}`);
  return date;
}

/** Replaces everything stored. The backup is checked first, and a failed import changes nothing. */
export async function importAll(text: string): Promise<void> {
  let data;
  try {
    data = JSON.parse(text, reviveDate);
  } catch {
    throw new Error('This file is not a valid backup.');
  }
  const { sets, items, attempts } = data ?? {};
  const valid =
    data?.format === FORMAT &&
    data.version === 1 &&
    [sets, items, attempts].every(Array.isArray) &&
    sets.every((s: PuzzleSet) => s?.id && typeof s.name === 'string' && s.createdAt instanceof Date) &&
    items.every((i: Item) => i?.setId && i.puzzle?.fen && i.puzzle.moves && i.progress?.card?.due instanceof Date) &&
    attempts.every((a: Attempt) => a?.setId && a.at instanceof Date);
  if (!valid) throw new Error('This file is not a Chess Tactics backup.');

  const tx = (await open()).transaction(['sets', 'items', 'attempts'], 'readwrite');
  for (const name of ['sets', 'items', 'attempts'] as const) tx.objectStore(name).clear();
  sets.forEach((s: PuzzleSet) => tx.objectStore('sets').put(s));
  items.forEach((i: Item) => tx.objectStore('items').put(i));
  attempts.forEach((a: Attempt) => tx.objectStore('attempts').add(a));
  await tx.done;
}

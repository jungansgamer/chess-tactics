import type { WinningPosition } from './conversion';
import type { Puzzle } from './puzzle';

export interface Band {
  band: number;
  count: number;
}

async function getJson<T>(file: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}puzzles/${file}`);
  if (!response.ok) throw new Error(`Could not load puzzles (${response.status}).`);
  return response.json();
}

export const loadBands = () => getJson<Band[]>('index.json');

/** Fills in the previous moves of puzzles saved before the catalog had them. */
export async function addMissingLeads(puzzles: Puzzle[]): Promise<void> {
  const missing = new Map(puzzles.map((p) => [p.id, p]));
  const bands = new Set([...missing.values()].map((p) => Math.floor(p.rating / 100) * 100));
  await Promise.all(
    [...bands].map(async (band) => {
      for (const { id, lead } of await getJson<Puzzle[]>(`${band}.json`)) {
        const puzzle = missing.get(id);
        if (puzzle && lead) puzzle.lead = lead;
      }
    }),
  );
}

/** Picks `size` random puzzles rated from `min` up to, not including, `max`. */
export async function pickPuzzles(min: number, max: number, size: number): Promise<Puzzle[]> {
  const bands = (await loadBands()).filter((b) => b.band >= min && b.band < max);
  const pool = (await Promise.all(bands.map((b) => getJson<Puzzle[]>(`${b.band}.json`)))).flat();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}

export const loadPositions = (tierId: string) => getJson<WinningPosition[]>(`../positions/${tierId}.json`);

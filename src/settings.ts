export const MAX_LEAD_MOVES = 8;

/** Time to finish a puzzle, counting from "I'm ready", or from the first good move when starting 0 moves back. */
export const LINE_SECONDS = 10;

/**
 * How many full moves before the tactic the puzzles of a set start; 0 is right at the tactic.
 * Sets made before this was part of the set keep the last value chosen on this device.
 */
export function leadMovesOf(set: { leadMoves?: number }): number {
  if (set.leadMoves !== undefined) return set.leadMoves;
  const stored = Number.parseInt(localStorage.getItem('leadMoves') ?? '', 10);
  return stored >= 0 ? Math.min(stored, MAX_LEAD_MOVES) : 0;
}

export function describeSet(set: { min: number; max: number; leadMoves?: number }, puzzles: number): string {
  const lead = leadMovesOf(set);
  const start = lead ? ` · starts ${lead} ${lead === 1 ? 'move' : 'moves'} earlier` : '';
  return `Rated ${set.min}–${set.max} · ${puzzles} puzzles${start}`;
}

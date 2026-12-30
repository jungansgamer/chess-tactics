export const MAX_LEAD_MOVES = 8;

/** Time to finish a puzzle, counting from the first good move. */
export const LINE_SECONDS = 10;

const LEAD_KEY = 'leadMoves';

/** How many full moves before the tactic each puzzle starts. 0, the default, starts right at the tactic. */
export function leadMoves(): number {
  const stored = Number.parseInt(localStorage.getItem(LEAD_KEY) ?? '', 10);
  return stored >= 0 ? Math.min(stored, MAX_LEAD_MOVES) : 0;
}

export const setLeadMoves = (moves: number) => localStorage.setItem(LEAD_KEY, String(moves));

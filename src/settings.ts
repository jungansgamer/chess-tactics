export const MAX_LEAD_MOVES = 10;

const LEAD_KEY = 'leadMoves';

/** How many full moves before the tactic each puzzle starts. 0 starts right at the tactic. */
export function leadMoves(): number {
  const stored = Number.parseInt(localStorage.getItem(LEAD_KEY) ?? '', 10);
  return stored >= 0 && stored <= MAX_LEAD_MOVES ? stored : 3;
}

export const setLeadMoves = (moves: number) => localStorage.setItem(LEAD_KEY, String(moves));

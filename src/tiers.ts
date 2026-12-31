export interface Tier {
  id: string;
  name: string;
  /** The advantage in centipawns: from `min` up to, not including, `max`. */
  min: number;
  max: number;
}

/**
 * How far ahead the player starts. Stockfish counts +100 as an even chance to win between engines, so from +200 its
 * side practically always wins with good play. Used by the app and by scripts/build-positions.mjs.
 */
export const TIERS: Tier[] = [
  { id: 'trivial', name: 'Trivial', min: 900, max: Infinity },
  { id: 'easy', name: 'Easy', min: 500, max: 900 },
  { id: 'medium', name: 'Not so easy', min: 300, max: 500 },
  { id: 'hard', name: 'Hard', min: 200, max: 300 },
];

export const tierOf = (cp: number) => TIERS.find((t) => cp >= t.min && cp < t.max);

/** "+5 to +9", in pawns. */
export function describeTier({ min, max }: Tier): string {
  return max === Infinity ? `+${min / 100} or more` : `+${min / 100} to +${max / 100}`;
}

import type { Chess, Square } from 'chess.js';

export const playUci = (chess: Chess, uci: string) => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

export const isPromotion = (chess: Chess, from: string, to: string): boolean =>
  chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to && m.promotion);

export const lastMoveWasCapture = (chess: Chess): boolean => chess.history({ verbose: true }).at(-1)?.captured !== undefined;

/** The legal moves, as the board wants them. */
export function destinations(chess: Chess): Map<string, string[]> {
  const dests = new Map<string, string[]>();
  for (const m of chess.moves({ verbose: true })) {
    dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
  }
  return dests;
}

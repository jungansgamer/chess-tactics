import { Chess, type Square } from 'chess.js';

export interface Puzzle {
  id: string;
  fen: string;
  /** UCI moves separated by spaces. The first one is the opponent's. */
  moves: string;
  rating: number;
  themes: string;
}

export type MoveResult = 'wrong' | 'correct' | 'solved';

/** One attempt at a puzzle: knows the position and the expected line, nothing about UI or scheduling. */
export class PuzzleRun {
  readonly chess: Chess;
  private readonly line: string[];
  private index = 0;
  private done = false;

  constructor(puzzle: Puzzle) {
    this.chess = new Chess(puzzle.fen);
    this.line = puzzle.moves.split(' ');
  }

  get solved(): boolean {
    return this.done;
  }

  /** The next move of the solution line, for whichever side is to play. */
  get expected(): string | undefined {
    return this.done ? undefined : this.line[this.index];
  }

  /** Plays the next move of the line (opponent replies, or the solution being shown). */
  advance(): string {
    const uci = this.expected;
    if (!uci) throw new Error('The puzzle is already over');
    this.apply(uci);
    this.step();
    return uci;
  }

  /** Tries the player's move. A wrong move leaves the position unchanged. */
  play(uci: string): MoveResult {
    const expected = this.expected;
    if (!expected) throw new Error('The puzzle is already over');
    this.apply(uci);
    // Any mate solves the puzzle, even when the line lists another one.
    if (this.chess.isCheckmate()) {
      this.done = true;
      return 'solved';
    }
    if (uci !== expected) {
      this.chess.undo();
      return 'wrong';
    }
    this.step();
    return this.done ? 'solved' : 'correct';
  }

  isPromotion(from: string, to: string): boolean {
    return this.chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to && m.promotion);
  }

  lastMoveWasCapture(): boolean {
    return this.chess.history({ verbose: true }).at(-1)?.captured !== undefined;
  }

  destinations(): Map<string, string[]> {
    const dests = new Map<string, string[]>();
    for (const m of this.chess.moves({ verbose: true })) {
      dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
    }
    return dests;
  }

  private step() {
    this.index++;
    if (this.index >= this.line.length) this.done = true;
  }

  private apply(uci: string) {
    this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  }
}

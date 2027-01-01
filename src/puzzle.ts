import { Chess } from 'chess.js';
import type { StartPosition } from './conversion';
import { destinations, isPromotion, lastMoveWasCapture, playUci } from './moves';

export interface Puzzle {
  id: string;
  fen: string;
  /** UCI moves separated by spaces. The first one is the opponent's. */
  moves: string;
  rating: number;
  /** The game's last moves before `fen` (UCI, separated by spaces) and the position they start from. */
  lead?: { fen: string; moves: string };
}

export interface LeadIn {
  /** The earlier position to show. */
  fen: string;
  /** Moves from there up to the tactic, one entry per move number: "12. Nf3 Nc6" or "12... Nc6". */
  notation: string[];
}

/** Goes back `fullMoves` moves from the tactic, or as many as the game had. The last one is the opponent's. */
export function leadIn(puzzle: Puzzle, fullMoves: number): LeadIn | null {
  if (!puzzle.lead || fullMoves < 1) return null;
  const chess = new Chess(puzzle.lead.fen);
  const moves = [...puzzle.lead.moves.split(' '), puzzle.moves.split(' ')[0]];
  const start = Math.max(0, moves.length - fullMoves * 2);
  let fen = chess.fen();
  const notation: string[] = [];
  moves.forEach((uci, i) => {
    if (i === start) fen = chess.fen();
    const number = chess.moveNumber();
    const white = chess.turn() === 'w';
    const { san } = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    if (i < start) return;
    if (white) notation.push(`${number}. ${san}`);
    else if (i === start) notation.push(`${number}... ${san}`);
    else notation[notation.length - 1] += ` ${san}`;
  });
  return { fen, notation };
}

/** Where the player's first move is due, to play the puzzle as a normal game. */
export function tacticPosition(puzzle: Puzzle): StartPosition {
  const run = new PuzzleRun(puzzle);
  run.advance();
  return { id: puzzle.id, fen: run.chess.fen() };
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

  /** Takes back the opponent's first move, so it can be played again. Only before the player has moved. */
  takeBackFirst() {
    if (this.index !== 1) throw new Error('Not right after the first move');
    this.chess.undo();
    this.index = 0;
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
    return isPromotion(this.chess, from, to);
  }

  lastMoveWasCapture(): boolean {
    return lastMoveWasCapture(this.chess);
  }

  destinations(): Map<string, string[]> {
    return destinations(this.chess);
  }

  private step() {
    this.index++;
    if (this.index >= this.line.length) this.done = true;
  }

  private apply(uci: string) {
    playUci(this.chess, uci);
  }
}

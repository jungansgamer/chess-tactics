import { Chess } from 'chess.js';
import { playUci } from './moves';

/** The player has the side to move. */
export interface StartPosition {
  id: string;
  fen: string;
}

/** The side to move is the one winning. The id is the Lichess game it comes from. */
export interface WinningPosition extends StartPosition {
  /** Stockfish's evaluation for the side to move, in centipawns. */
  cp: number;
}

export interface Result {
  won: boolean;
  heading: string;
  text: string;
}

export interface Turn {
  number: number;
  white?: string;
  black?: string;
}

/** One game from a winning position or a puzzle: knows the rules and how it ended, nothing about UI or Stockfish. */
export class Conversion {
  readonly chess: Chess;
  readonly player: 'white' | 'black';
  /** UCI moves played so far. */
  readonly moves: string[] = [];

  constructor(readonly position: StartPosition, moves: string[] = []) {
    this.chess = new Chess(position.fen);
    this.player = this.chess.turn() === 'w' ? 'white' : 'black';
    moves.forEach((uci) => this.play(uci));
  }

  get playersTurn(): boolean {
    return this.chess.turn() === this.player[0];
  }

  play(uci: string): void {
    playUci(this.chess, uci);
    this.moves.push(uci);
  }

  /** The position after the first `count` moves. */
  positionAfter(count: number): { fen: string; check: boolean } {
    const move = this.chess.history({ verbose: true })[count - 1];
    return { fen: move?.after ?? this.position.fen, check: /[+#]$/.test(move?.san ?? '') };
  }

  /** The moves so far, one entry per move number. The first has no white move when black starts. */
  get turns(): Turn[] {
    const turns: Turn[] = [];
    let number = Number(this.position.fen.split(' ')[5]);
    for (const { san, color } of this.chess.history({ verbose: true })) {
      if (color === 'w') turns.push({ number: number++, white: san });
      else if (turns.length) turns[turns.length - 1].black = san;
      else turns.push({ number: number++, black: san });
    }
    return turns;
  }

  /** Undefined while the game goes on. Draws by repetition and the fifty-move rule need no claim. */
  get result(): Result | undefined {
    const { chess } = this;
    if (chess.isCheckmate()) {
      if (this.playersTurn) return { won: false, heading: 'Checkmated', text: 'Stockfish turned it around.' };
      const count = Math.ceil(this.moves.length / 2);
      return { won: true, heading: 'Converted!', text: `Checkmate in ${count} ${count === 1 ? 'move' : 'moves'}.` };
    }
    const draw = chess.isStalemate()
      ? 'Stalemate.'
      : chess.isInsufficientMaterial()
        ? 'Not enough pieces left to checkmate.'
        : chess.isThreefoldRepetition()
          ? 'The same position came up three times.'
          : chess.isDrawByFiftyMoves()
            ? 'Fifty moves without a capture or pawn move.'
            : undefined;
    return draw === undefined ? undefined : { won: false, heading: 'Draw', text: draw };
  }
}

/** A random position not in `seen`, or any of them once all have been seen. */
export function choosePosition(positions: WinningPosition[], seen: Set<string>, last?: string): WinningPosition {
  const fresh = positions.filter((p) => !seen.has(p.id));
  const pool = fresh.length ? fresh : positions.filter((p) => p.id !== last);
  return pool[Math.floor(Math.random() * pool.length)];
}

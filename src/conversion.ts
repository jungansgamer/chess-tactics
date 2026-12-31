import { Chess } from 'chess.js';
import { playUci } from './moves';

/** The side to move is the one winning. */
export interface WinningPosition {
  /** The Lichess game it comes from. */
  id: string;
  fen: string;
  /** Stockfish's evaluation for the side to move, in centipawns. */
  cp: number;
}

export interface Result {
  won: boolean;
  heading: string;
  text: string;
}

/** One game from a winning position: knows the rules and how it ended, nothing about UI or Stockfish. */
export class Conversion {
  readonly chess: Chess;
  readonly player: 'white' | 'black';
  /** UCI moves played so far. */
  readonly moves: string[] = [];
  resigned = false;

  constructor(readonly position: WinningPosition, moves: string[] = []) {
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

  /** The moves so far as text: "12. Nf3", "Nc6", or "12... Nc6" when black starts. */
  get notation(): string[] {
    let number = Number(this.position.fen.split(' ')[5]);
    return this.chess.history({ verbose: true }).map(({ san, color }, i) => {
      if (color === 'w') return `${number}. ${san}`;
      return i === 0 ? `${number++}... ${san}` : (number++, san);
    });
  }

  /** Undefined while the game goes on. Draws by repetition and the fifty-move rule need no claim. */
  get result(): Result | undefined {
    const { chess } = this;
    if (this.resigned) return { won: false, heading: 'You resigned', text: '' };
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

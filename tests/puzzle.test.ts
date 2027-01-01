import { expect, test } from 'vitest';
import { Conversion } from '../src/conversion';
import { leadIn, PuzzleRun, tacticPosition } from '../src/puzzle';

const base = { id: 'x', rating: 1500 };
// Black pushes a pawn, then both Ra8 and Rb8 are back-rank mates; only Ra8 is listed.
const twoMates = { ...base, fen: '6k1/5ppp/8/7p/8/8/8/RR4K1 b - - 0 1', moves: 'h5h4 a1a8' };
const longLine = { ...base, fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', moves: 'e7e5 g1f3 b8c6 f1b5' };

test('plays the opponent move first, then follows the line', () => {
  const run = new PuzzleRun(longLine);
  expect(run.advance()).toBe('e7e5');
  expect(run.play('g1f3')).toBe('correct');
  expect(run.advance()).toBe('b8c6');
  expect(run.play('f1b5')).toBe('solved');
  expect(run.solved).toBe(true);
});

test('the first move can be taken back and played again, until the player moves', () => {
  const run = new PuzzleRun(longLine);
  run.advance();
  run.takeBackFirst();
  expect(run.chess.fen()).toBe(new PuzzleRun(longLine).chess.fen());
  expect(run.advance()).toBe('e7e5');
  expect(run.play('g1f3')).toBe('correct');
  expect(() => run.takeBackFirst()).toThrow();
});

test('a wrong move leaves the position unchanged, so the solution can be shown from there', () => {
  const run = new PuzzleRun(longLine);
  run.advance();
  const fen = run.chess.fen();
  expect(run.play('a2a3')).toBe('wrong');
  expect(run.chess.fen()).toBe(fen);
  expect(run.advance()).toBe('g1f3');
});

test('any checkmate solves the puzzle', () => {
  const run = new PuzzleRun(twoMates);
  run.advance();
  expect(run.play('b1b8')).toBe('solved');
});

test('underpromotion is told apart from queening', () => {
  const run = new PuzzleRun({ ...base, fen: '7k/P7/8/8/8/8/7r/K7 b - - 0 1', moves: 'h8h7 a7a8n' });
  run.advance();
  expect(run.isPromotion('a7', 'a8')).toBe(true);
  expect(run.play('a7a8q')).toBe('wrong');
  expect(run.play('a7a8n')).toBe('solved');
});

test('captures are reported for the last move only', () => {
  const run = new PuzzleRun({ ...base, fen: longLine.fen, moves: 'd7d5 e4d5 g8f6 b1c3' });
  run.advance();
  expect(run.lastMoveWasCapture()).toBe(false);
  run.play('e4d5');
  expect(run.lastMoveWasCapture()).toBe(true);
  run.advance();
  expect(run.lastMoveWasCapture()).toBe(false);
});

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6, then the opponent plays 4. Ba4 and Black is to solve.
const withLead = {
  ...base,
  fen: 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4',
  moves: 'b5a4 g8f6',
  lead: { fen: START, moves: 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6' },
};

test('the lead-in goes back the given moves and ends with the opponent move', () => {
  const lead = leadIn(withLead, 2)!;
  expect(lead.notation).toEqual(['2... Nc6', '3. Bb5 a6', '4. Ba4']);
  expect(lead.fen).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
});

test('the lead-in stops at the start of the game', () => {
  const lead = leadIn(withLead, 10)!;
  expect(lead.fen).toBe(START);
  expect(lead.notation).toEqual(['1. e4 e5', '2. Nf3 Nc6', '3. Bb5 a6', '4. Ba4']);
});

test('there is no lead-in when it is off or the moves are unknown', () => {
  expect(leadIn(withLead, 0)).toBeNull();
  expect(leadIn(longLine, 3)).toBeNull();
});

test('a puzzle can be played as a game, starting with the player', () => {
  const game = new Conversion(tacticPosition(twoMates));
  expect(game.player).toBe('white');
  game.play('b1b8');
  expect(game.result).toMatchObject({ won: true });
});

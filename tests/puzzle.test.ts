import { expect, test } from 'vitest';
import { PuzzleRun } from '../src/puzzle';

const base = { id: 'x', rating: 1500, themes: '' };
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

test('a wrong move leaves the position unchanged and can be retried', () => {
  const run = new PuzzleRun(longLine);
  run.advance();
  const fen = run.chess.fen();
  expect(run.play('a2a3')).toBe('wrong');
  expect(run.chess.fen()).toBe(fen);
  expect(run.play('g1f3')).toBe('correct');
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

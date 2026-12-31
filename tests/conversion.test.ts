import { Chess } from 'chess.js';
import { expect, test } from 'vitest';
import { choosePosition, Conversion, type WinningPosition } from '../src/conversion';
import { TIERS, tierOf } from '../src/tiers';

const at = (fen: string) => ({ id: 'x', fen, cp: 500 });

test('checkmate by the player converts the win', () => {
  const game = new Conversion(at('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'));
  expect(game.player).toBe('white');
  expect(game.result).toBeUndefined();
  game.play('a1a8');
  expect(game.result).toMatchObject({ won: true, text: 'Checkmate in 1 move.' });
});

test('being checkmated does not', () => {
  expect(new Conversion(at('r5k1/5ppp/8/8/8/8/1R3PPP/6K1 w - - 0 1'), ['b2c2', 'a8a1', 'c2c1', 'a1c1']).result).toMatchObject({ won: false, heading: 'Checkmated' });
});

test('draws do not convert the win', () => {
  const stalemate = new Conversion(at('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'), ['f1f7']);
  expect(stalemate.result).toMatchObject({ won: false, heading: 'Draw', text: 'Stalemate.' });
  const shuffle = ['a1a2', 'g8h8', 'a2a1', 'h8g8'];
  const rook = at('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  expect(new Conversion(rook, shuffle).result).toBeUndefined();
  expect(new Conversion(rook, [...shuffle, ...shuffle]).result?.text).toContain('three times');
});

test('the moves can be listed and looked back at', () => {
  const white = new Conversion(at('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 30'), ['a1a7', 'h7h6', 'a7a8']);
  expect(white.turns).toEqual([{ number: 30, white: 'Ra7', black: 'h6' }, { number: 31, white: 'Ra8+' }]);
  expect(white.positionAfter(0)).toEqual({ fen: white.position.fen, check: false });
  expect(white.positionAfter(2).fen).toContain('6k1/R4pp1/7p/8/8/8/5PPP/6K1 w');
  expect(white.positionAfter(3)).toEqual({ fen: white.chess.fen(), check: true });
  const black = new Conversion(at('r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 30'), ['a8a2', 'h2h3']);
  expect(black.turns).toEqual([{ number: 30, black: 'Ra2' }, { number: 31, white: 'h3' }]);
});

test('resigning ends the game', () => {
  const game = new Conversion(at('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'));
  game.resigned = true;
  expect(game.result?.won).toBe(false);
});

test('positions do not come back until all have been seen, and then not twice in a row', () => {
  const positions = ['a', 'b', 'c'].map((id) => ({ ...at(''), id }));
  expect(choosePosition(positions, new Set(['a', 'c'])).id).toBe('b');
  for (let i = 0; i < 20; i++) expect(choosePosition(positions, new Set(['a', 'b', 'c']), 'b').id).not.toBe('b');
});

const files = import.meta.glob<WinningPosition[]>('../public/positions/*.json', { eager: true, import: 'default' });

test.each(TIERS)('the $name positions are playable and in their tier', (tier) => {
  const positions = files[`../public/positions/${tier.id}.json`];
  expect(positions.length).toBeGreaterThanOrEqual(100);
  expect(new Set(positions.map((p) => p.id)).size).toBe(positions.length);
  for (const { fen, cp } of positions) {
    expect(tierOf(cp)).toBe(tier);
    expect(new Chess(fen).isGameOver()).toBe(false);
  }
});

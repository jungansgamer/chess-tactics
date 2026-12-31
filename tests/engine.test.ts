import { afterEach, expect, test, vi } from 'vitest';
import { searchCommand } from '../src/engine';

afterEach(() => vi.unstubAllGlobals());

const SHORT = 'go nodes 20000 movetime 1000';

test.each([
  ['plugged in', { getBattery: async () => ({ charging: true }) }, 'go movetime 1000'],
  ['on battery', { getBattery: async () => ({ charging: false }) }, SHORT],
  ['unknown', {}, SHORT],
  ['refused', { getBattery: () => Promise.reject(new Error()) }, SHORT],
])('Stockfish only thinks longer when plugged in: %s', async (_, navigator, command) => {
  vi.stubGlobal('navigator', navigator);
  expect(await searchCommand()).toBe(command);
});

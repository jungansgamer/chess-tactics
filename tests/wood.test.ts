import { expect, test } from 'vitest';
import { render, WOODS } from '../src/wood';

test.each(Object.entries(WOODS))('%s starts at once, does not clip and dies away', (_, wood) => {
  for (const hits of [wood.move, wood.capture]) {
    const samples = render(hits, 44100, 0.7);
    const loudest = (from: number, to: number) => samples.slice(from * 44100, to * 44100).reduce((m, s) => Math.max(m, Math.abs(s)), 0);
    expect(loudest(0, 0.3)).toBeCloseTo(0.7);
    expect(loudest(0, 0.01)).toBeGreaterThan(0.1);
    expect(loudest(0.25, 0.3)).toBeLessThan(0.02);
    expect(samples.at(-1)).toBeCloseTo(0);
  }
});

// Finds clearly winning positions in the games fetched by add-lead.mjs and grades them with Stockfish.
// Keeps the positions already there and adds what is missing: delete them first to start again, which takes a while.
// Usage: npm run positions   (expects data-raw/games.txt; an optional argument gives another path)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';
import { TIERS, tierOf } from '../src/tiers.ts';

const OUT = 'public/positions';
const PER_TIER = 200;
const FIRST_PLY = 24;
// A quick look discards most positions. The rest are graded with a longer one.
const QUICK_NODES = 10_000;
const FULL_NODES = 600_000;
/** The second-best move must keep this much of the advantage, so the win does not hang on finding one tactic. */
const SECOND_BEST = 0.7;

const enginePath = createRequire(import.meta.url)('stockfish').findEngine('lite-single');

function startEngine() {
  const child = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (command) => child.stdin.write(`${command}\n`);
  send('setoption name MultiPV value 2');
  return {
    /** The advantage of the side to move, or undefined when it is not a clear, lasting one. */
    async advantage(fen, nodes) {
      send('ucinewgame');
      send(`position fen ${fen}`);
      send(`go nodes ${nodes}`);
      const scores = [];
      for (;;) {
        const { value: line, done } = await lines.next();
        if (done) throw new Error('Stockfish stopped');
        if (line.startsWith('bestmove')) break;
        const match = line.match(/ multipv (\d) score (cp|mate) (-?\d+)(?! \w+bound)/);
        if (match) scores[match[1] - 1] = match[2] === 'cp' ? +match[3] : NaN;
      }
      const [best, second] = scores;
      return second >= best * SECOND_BEST ? best : undefined;
    },
    stop: () => child.kill(),
  };
}

const found = new Map(
  TIERS.map((tier) => {
    const file = `${OUT}/${tier.id}.json`;
    return [tier, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []];
  }),
);
const isFull = (tier) => found.get(tier).length >= PER_TIER;
const count = () => [...found.values()].flat().length;
const used = new Set([...found.values()].flat().map((p) => p.id));

// Depends on what is there, so that adding more looks at other moments of the games.
let seed = 20261231 + count();
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** Whether the side to move has at least as much material. Skips many positions that cannot be winning. */
function notBehind(chess) {
  const sign = (piece) => (piece.color === chess.turn() ? 1 : -1);
  return chess.board().flat().reduce((sum, piece) => sum + (piece ? sign(piece) * VALUE[piece.type] : 0), 0) >= 0;
}

/** One quiet position from a game, or undefined. */
function pick(moves) {
  if (moves.length <= FIRST_PLY) return undefined;
  const ply = FIRST_PLY + Math.floor(random() * (moves.length - FIRST_PLY));
  const chess = new Chess();
  let last;
  for (const san of moves.slice(0, ply)) last = chess.move(san);
  // Right after a capture, material may be about to be won back.
  if (last.captured || chess.inCheck() || chess.isGameOver() || !notBehind(chess)) return undefined;
  return chess.fen();
}

const games = readFileSync(process.argv[2] ?? 'data-raw/games.txt', 'utf8').trim().split('\n').map((line) => line.split('\t'));
for (let i = games.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [games[i], games[j]] = [games[j], games[i]];
}

/** Each pass looks at another random moment of every game. */
const MAX_PASSES = 10;
let turn = 0;
let looked = 0;

async function work() {
  const engine = startEngine();
  while (turn < games.length * MAX_PASSES && !TIERS.every(isFull)) {
    const [id, moves] = games[turn++ % games.length];
    if (used.has(id)) continue;
    const fen = pick((moves ?? '').split(' '));
    if (!fen) continue;
    looked++;
    const quick = tierOf(await engine.advantage(fen, QUICK_NODES));
    if (!quick || isFull(quick)) continue;
    const cp = await engine.advantage(fen, FULL_NODES);
    const tier = tierOf(cp);
    if (!tier || isFull(tier) || used.has(id)) continue;
    used.add(id);
    found.get(tier).push({ id, fen, cp });
    if (count() % 25 === 0) console.log(`${count()} positions`);
  }
  engine.stop();
}
await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, work));

mkdirSync(OUT, { recursive: true });
for (const [tier, positions] of found) {
  writeFileSync(`${OUT}/${tier.id}.json`, JSON.stringify(positions));
  console.log(tier.name, positions.length);
}
console.log(`${looked} positions looked at`);

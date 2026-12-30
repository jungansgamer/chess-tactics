// Turns the Lichess puzzle dump into one small JSON file per 100-point rating band.
// Usage: npm run puzzles   (expects data-raw/lichess_db_puzzle.csv.zst)
import { mkdirSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { readLines, SOURCE } from './dump.mjs';

const OUT = 'public/puzzles';
const PER_BAND = 1000;
const MIN_BAND = 400;
const MAX_BAND = 2900;
const HEADER = 'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes';

// Fixed seed: the same dump always gives the same puzzles.
let seed = 20261230;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const reservoir = () => ({ seen: 0, items: [] });
function offer(r, item) {
  r.seen++;
  if (r.items.length < PER_BAND) r.items.push(item);
  else {
    const i = Math.floor(random() * r.seen);
    if (i < PER_BAND) r.items[i] = item;
  }
}

function isPlayable({ fen, moves }) {
  try {
    const chess = new Chess(fen);
    for (const m of moves.split(' ')) {
      chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    }
    return moves.split(' ').length % 2 === 0;
  } catch {
    return false;
  }
}

const bands = new Map();
for (let b = MIN_BAND; b <= MAX_BAND; b += 100) bands.set(b, { good: reservoir(), fallback: reservoir() });

let rows = 0;
for (const line of readLines(SOURCE)) {
  if (rows++ === 0) {
    if (!line.startsWith(HEADER)) throw new Error(`Unexpected CSV header: ${line}`);
    continue;
  }
  const [id, fen, moves, ratingText, deviation, popularity, plays, themes] = line.split(',');
  const rating = +ratingText;
  const band = bands.get(Math.floor(rating / 100) * 100);
  if (!band || +deviation > 100) continue;
  const item = { id, fen, moves, rating, themes };
  if (+popularity >= 90 && +plays >= 1000) offer(band.good, item);
  else if (+popularity >= 75 && +plays >= 50) offer(band.fallback, item);
}

mkdirSync(OUT, { recursive: true });
const index = [];
for (const [band, { good, fallback }] of bands) {
  const picked = [...good.items, ...fallback.items].slice(0, PER_BAND).filter(isPlayable);
  if (!picked.length) continue;
  writeFileSync(`${OUT}/${band}.json`, JSON.stringify(picked));
  index.push({ band, count: picked.length });
  console.log(band, picked.length, `(from ${good.seen} good, ${fallback.seen} fallback)`);
}
writeFileSync(`${OUT}/index.json`, JSON.stringify(index));
console.log(`${rows - 1} rows read`);

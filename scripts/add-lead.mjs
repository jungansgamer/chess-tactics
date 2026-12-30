// Adds to every puzzle the moves played before it, taken from its source game through the Lichess API.
// Run after build-puzzles. Fetched games are cached, so an interrupted run picks up where it stopped.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { readLines, SOURCE } from './dump.mjs';

const DIR = 'public/puzzles';
const LINKS = 'data-raw/links.json';
const GAMES = 'data-raw/games.txt';
// With the opponent's move that starts the puzzle, this makes 8 full moves (MAX_LEAD_MOVES in the app).
const PLIES = 15;
const BATCH = 300;

const files = readdirSync(DIR).filter((f) => /^\d+\.json$/.test(f));
const bands = files.map((file) => ({ file, puzzles: JSON.parse(readFileSync(`${DIR}/${file}`, 'utf8')) }));
const wanted = new Set(bands.flatMap((b) => b.puzzles.map((p) => p.id)));

/** Puzzle id -> [game id, ply]. The dump links to e.g. https://lichess.org/game/787zsVup/black#48 */
let links = existsSync(LINKS) ? JSON.parse(readFileSync(LINKS, 'utf8')) : {};
if ([...wanted].some((id) => !links[id])) {
  links = {};
  for (const line of readLines(SOURCE)) {
    const id = line.slice(0, line.indexOf(','));
    if (!wanted.has(id)) continue;
    const match = line.match(/lichess\.org\/(?:game\/)?(\w{8})(?:\/black)?#(\d+)/);
    if (match) links[id] = [match[1], +match[2]];
  }
  if (Object.keys(links).length !== wanted.size) throw new Error('Some game links could not be read');
  writeFileSync(LINKS, JSON.stringify(links));
}

const games = new Map();
if (existsSync(GAMES)) {
  for (const line of readFileSync(GAMES, 'utf8').split('\n')) {
    const [id, moves] = line.split('\t');
    if (moves !== undefined) games.set(id, moves);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const missing = [...new Set(Object.values(links).map(([game]) => game))].filter((id) => !games.has(id));
for (let i = 0; i < missing.length; ) {
  const ids = missing.slice(i, i + BATCH);
  const response = await fetch(
    'https://lichess.org/api/games/export/_ids?moves=true&tags=false&clocks=false&evals=false&opening=false',
    { method: 'POST', body: ids.join(','), headers: { 'Content-Type': 'text/plain', Accept: 'application/x-ndjson' } },
  );
  if (response.status === 429) {
    console.log('Rate limited, waiting a minute');
    await sleep(61_000);
    continue;
  }
  if (!response.ok) throw new Error(`Lichess answered ${response.status}`);
  const batch = (await response.text()).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const { id, moves } of batch) games.set(id, moves ?? '');
  // Only the moves are kept, no player data.
  appendFileSync(GAMES, batch.map(({ id, moves }) => `${id}\t${moves ?? ''}\n`).join(''));
  i += BATCH;
  console.log(`${Math.min(i, missing.length)}/${missing.length} games`);
}

const position = (fen) => fen.split(' ').slice(0, 3).join(' ');

/** Replays the game up to the puzzle and returns the last moves before it, or null if they do not match. */
function leadOf(puzzle) {
  const [game, ply] = links[puzzle.id] ?? [];
  const moves = games.get(game)?.split(' ');
  if (!moves) return null;
  const chess = new Chess();
  const target = position(puzzle.fen);
  const played = [];
  const fens = [chess.fen()];
  try {
    for (const san of moves.slice(0, ply + 1)) {
      played.push(chess.move(san).lan);
      fens.push(chess.fen());
    }
  } catch {
    return null;
  }
  const end = fens.findLastIndex((fen) => position(fen) === target);
  if (end < 1) return null;
  const start = Math.max(0, end - PLIES);
  return { fen: fens[start], moves: played.slice(start, end).join(' ') };
}

for (const { file, puzzles } of bands) {
  let found = 0;
  for (const puzzle of puzzles) {
    const lead = leadOf(puzzle);
    if (lead) {
      puzzle.lead = lead;
      found++;
    }
  }
  writeFileSync(`${DIR}/${file}`, JSON.stringify(puzzles));
  console.log(file, `${found}/${puzzles.length} with previous moves`);
}

import { closeSync, openSync, readSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';

export const SOURCE = 'data-raw/lichess_db_puzzle.csv.zst';

// The dump is made with pzstd: before every compressed frame, a 12-byte skippable frame gives its size.
// Node's stream decoder rejects those, so frames are read and decoded one at a time.
const PZSTD_MAGIC = 0x184d2a50;
export function* readLines(path) {
  const file = openSync(path, 'r');
  const header = Buffer.alloc(12);
  const decoder = new TextDecoder();
  let rest = '';
  let bytes;
  while ((bytes = readSync(file, header, 0, 12, null)) > 0) {
    if (bytes < 12 || header.readUInt32LE(0) !== PZSTD_MAGIC) throw new Error('Unexpected frame in the dump');
    const frame = Buffer.alloc(header.readUInt32LE(8));
    if (readSync(file, frame, 0, frame.length, null) !== frame.length) throw new Error('The dump is truncated');
    const lines = (rest + decoder.decode(zstdDecompressSync(frame), { stream: true })).split('\n');
    rest = lines.pop();
    yield* lines;
  }
  closeSync(file);
  if (rest) yield rest;
}

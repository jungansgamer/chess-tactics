# Chess Tactics

An installable, offline-capable web app for chess puzzles in a rating range, scheduled with spaced repetition.
**[Open the app](https://jungansgamer.github.io/chess-tactics/)**

All progress stays in the browser (IndexedDB). There is no backend.

```
npm install
npm run dev      # development server
npm run live     # the built app on localhost:4173, rebuilt and reloaded on every change
npm test
npm run build    # static site in dist/, host it on any HTTPS server
```

Every push to `main` is tested and published to GitHub Pages.

## Scheduling

- Failed (any wrong move, solution shown, or not finished within 10 seconds): again after 10 minutes, then the next day.
  A wrong move ends the attempt. You can then see the solution, retry or go on to the next puzzle.
- The 10 seconds count from the first good move or, in a set that starts earlier, from pressing "I'm ready".
- Solved: intervals grow from days to months, using FSRS.
- Solve time is recorded and compared with your median over the set's last 50 first-try solves (once there are 10): taking
  at least twice as long shortens the interval, at most half as long extends it. The app only shows solved or failed.
- No daily limit: due reviews come first, then new puzzles. Once all have been seen, they come back early as extra
  practice, and solving one again on the same day does not change its schedule.
- Replay move button: shows the opponent's first move again, until you make yours. It does not stop the 10 seconds.
- Retry button after a puzzle: practice only, it does not change the schedule.
- Play Stockfish button after a puzzle: plays it as a normal game from your first move, with Stockfish answering whatever
  you play, until checkmate or a draw. It does not change the schedule either.

## Starting earlier

A set can start its puzzles up to 8 moves before the tactic, showing the moves to follow mentally. This is chosen when
creating the set and stays fixed.

## Convert the win

Play a winning position from a real game against Stockfish, as the winning side and moving first. Only checkmate counts:
a draw does not. The buttons below the board, or the arrow keys, look back through the moves. You can restart
the same position, or move on to a new one, at any time.

| Tier        | Advantage    |
| ----------- | ------------ |
| Trivial     | +9 or more   |
| Easy        | +5 to +9     |
| Not so easy | +3 to +5     |
| Hard        | +2 to +3     |

Stockfish counts +1 as an even chance to win between engines, so even the hard ones are won with good play. Positions
where only one move keeps the advantage are left out. A position does not come back until you have seen its whole tier.

Stockfish runs on your device and also works offline. It is the lite,
single-threaded build of [Stockfish.js](https://github.com/nmrugg/stockfish.js).

`public/positions` holds the positions, taken from the games of the puzzles below. To refresh them, run
`npm run positions` after `npm run puzzles`. It adds what is missing, so delete the files first to start again.

To save battery, Stockfish looks at no more than 20,000 positions per move, a small fraction of a second of work. Only when
the browser reports that the device is plugged in (Chrome and Edge can, Safari and Firefox cannot) does it think for a second.

## Puzzles

`public/puzzles` holds up to 1000 puzzles per 100 rating points, taken from the
[Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0). To refresh them, download
`lichess_db_puzzle.csv.zst` into `data-raw/` and run `npm run puzzles`. Existing sets keep their own copy.

The moves before each puzzle come from its source game, through the Lichess API. That step takes a while the
first time and can be interrupted; run `node scripts/add-lead.mjs` to continue it.

## License

GPL-3.0-or-later, because the board is [chessground](https://github.com/lichess-org/chessground) and the engine is
[Stockfish](https://github.com/official-stockfish/Stockfish).

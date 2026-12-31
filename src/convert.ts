import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Key } from '@lichess-org/chessground/types';
import { loadPositions } from './catalog';
import { BOARD_OPTIONS, choosePromotion, flipButton, kingOf, soundButton } from './controls';
import { choosePosition, Conversion, type WinningPosition } from './conversion';
import { app, h } from './dom';
import { Engine } from './engine';
import { destinations, isPromotion, lastMoveWasCapture } from './moves';
import { openHome, savedGame, saveGame, type SavedGame } from './router';
import { playMove } from './sound';
import type { Tier } from './tiers';

const SEEN_KEY = 'convertSeen';
const MIN_REPLY_MS = 450;

function seenPositions(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

/** Plays winning positions against Stockfish until `signal` is aborted, when another screen is opened. */
export async function convert(tier: Tier, signal: AbortSignal): Promise<void> {
  let ground: Api | undefined;
  // Loads while the player looks at the first position.
  let engine = new Engine();
  /** Makes a Stockfish move that is on its way be ignored. */
  let leave = () => {};
  signal.addEventListener('abort', () => {
    leave();
    ground?.destroy();
    engine.close();
  });

  // Also gives this screen the layout of training, and keeps an update from reloading the page during a game.
  app().className = 'train';
  const header = (...tools: HTMLElement[]) =>
    h('header', {}, h('button', { className: 'quiet', onclick: openHome }, '← Home'), h('div', { className: 'tools' }, ...tools, soundButton()));

  async function next(last?: string) {
    try {
      const positions = await loadPositions(tier.id);
      if (signal.aborted) return;
      const seen = seenPositions();
      const position = choosePosition(positions, seen, last);
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen.add(position.id)]));
      start(position);
    } catch (e) {
      if (signal.aborted) return;
      leave();
      ground?.destroy();
      ground = undefined;
      app().replaceChildren(
        header(),
        h('p', { className: 'error', role: 'alert' }, `${(e as Error).message} Check your connection and try again.`),
        h('div', { className: 'row' }, h('button', { className: 'primary', onclick: () => next(last) }, 'Try again')),
      );
    }
  }

  function start(position: WinningPosition, saved?: SavedGame) {
    leave();
    ground?.destroy();
    const game = new Conversion(position, saved?.moves);
    game.resigned = saved?.resigned ?? false;
    const { chess, player } = game;
    let active = true;
    leave = () => (active = false);

    const save = () => saveGame({ position, moves: game.moves, resigned: game.resigned, side: board.state.orientation });
    const flip = () => {
      board.toggleOrientation();
      save();
    };

    const boardEl = h('div', { className: 'board' });
    const boardWrap = h('div', { className: 'board-wrap' }, boardEl);
    const title = h('strong');
    const detail = h('span');
    const feedback = h('div', { className: 'feedback' }, kingOf(player), h('p', { role: 'status' }, title, ' ', detail));
    const actions = h('div', { className: 'row' });
    app().replaceChildren(header(flipButton(flip)), boardWrap, h('div', { className: 'panel' }, feedback, actions));

    ground = Chessground(boardEl, {
      fen: chess.fen(),
      orientation: saved?.side ?? player,
      movable: { free: false, color: undefined, showDests: true, events: { after: onMove } },
      ...BOARD_OPTIONS,
    });
    const board = ground;

    function say(heading: string, text: string, kind = '') {
      title.textContent = heading;
      detail.textContent = text;
      feedback.className = `feedback ${kind}`;
    }

    /** Shows the current position. While Stockfish thinks, the player can already enter a premove. */
    function sync() {
      const over = game.result !== undefined;
      const last = game.moves.at(-1);
      board.set({
        fen: chess.fen(),
        turnColor: chess.turn() === 'w' ? 'white' : 'black',
        check: chess.inCheck(),
        lastMove: last ? ([last.slice(0, 2), last.slice(2, 4)] as Key[]) : [],
        movable: { color: over ? undefined : player, dests: over || !game.playersTurn ? new Map() : (destinations(chess) as Map<Key, Key[]>) },
      });
    }

    function onMove(from: Key, to: Key) {
      if (!active || game.result || !game.playersTurn) return;
      if (isPromotion(chess, from, to)) choosePromotion(boardWrap, player, (letter) => play(from + to + letter), sync);
      else play(from + to);
    }

    function play(uci: string) {
      game.play(uci);
      playMove(lastMoveWasCapture(chess));
      save();
      proceed();
    }

    /** Goes on from the current position, whoever is to move. */
    function proceed() {
      sync();
      if (game.result) return finish();
      if (game.playersTurn) say('Your turn', '');
      else void reply();
    }

    async function reply() {
      say('Stockfish is thinking', '');
      try {
        // On battery the answer is almost instant, too soon to follow on the board.
        const pause = new Promise((resolve) => setTimeout(resolve, MIN_REPLY_MS));
        const [uci] = await Promise.all([engine.bestMove(position.fen, game.moves), pause]);
        if (!active || game.result) return;
        play(uci);
        // Goes through onMove like any other move. One that is no longer legal is dropped.
        if (!game.result) board.playPremove();
      } catch {
        if (!active || game.result) return;
        board.cancelPremove();
        say('Stockfish did not answer', 'Check your connection and try again.', 'bad');
        const again = () => {
          engine.close();
          engine = new Engine();
          showResign();
          proceed();
        };
        actions.replaceChildren(h('button', { className: 'primary', onclick: again }, 'Try again'), resignButton);
      }
    }

    function finish() {
      const { won, heading, text } = game.result!;
      board.cancelMove();
      board.cancelPremove();
      say(heading, text, won ? 'good' : 'bad');
      const retry = h('button', { onclick: () => start(position, { position, moves: [], resigned: false, side: board.state.orientation }) }, 'Retry');
      const another = h('button', { onclick: () => next(position.id) }, 'New position');
      const buttons = won ? [another, retry] : [retry, another];
      buttons[0].className = 'primary';
      actions.replaceChildren(...buttons);
      buttons[0].focus({ preventScroll: true });
    }

    function resign() {
      boardWrap.querySelector('.promotion')?.remove();
      game.resigned = true;
      save();
      sync();
      finish();
    }

    /** Asks first: a slip of the finger must not end a long game. Resigning is not where the first button was. */
    function confirmResign() {
      const keep = h('button', { onclick: showResign }, 'Keep playing');
      actions.replaceChildren(keep, h('button', { onclick: resign }, 'Yes, resign'));
      keep.focus({ preventScroll: true });
    }
    const resignButton = h('button', { onclick: confirmResign }, 'Resign');
    const showResign = () => actions.replaceChildren(resignButton);

    showResign();
    save();
    proceed();
    if (!game.moves.length && !game.result) say(`You play ${player}`, `${tier.name}: you are at +${(position.cp / 100).toFixed(1)}. Win it.`);
  }

  const saved = savedGame();
  if (saved) start(saved.position, saved);
  else await next();
}

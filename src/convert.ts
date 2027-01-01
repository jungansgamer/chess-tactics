import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Key } from '@lichess-org/chessground/types';
import { loadPositions } from './catalog';
import { BOARD_OPTIONS, choosePromotion, flipButton, kingOf, moveButtons, soundButton } from './controls';
import { choosePosition, Conversion, type StartPosition, type WinningPosition } from './conversion';
import { app, h } from './dom';
import { Engine } from './engine';
import { destinations, isPromotion, lastMoveWasCapture } from './moves';
import { goBack, savedGame, saveGame, type SavedGame } from './router';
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

/**
 * Plays against Stockfish until `signal` is aborted, when another screen is opened: winning positions of `tier` or,
 * without one, the saved game of a puzzle.
 */
export async function convert(tier: Tier | undefined, signal: AbortSignal): Promise<void> {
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
    h('header', {}, h('button', { className: 'quiet', onclick: goBack }, tier ? '← Home' : '← Puzzles'), h('div', { className: 'tools' }, ...tools, soundButton()));

  async function next(last?: string) {
    if (!tier) return goBack();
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

  function start(position: StartPosition | WinningPosition, saved?: SavedGame) {
    leave();
    ground?.destroy();
    const game = new Conversion(position, saved?.moves);
    const { chess, player } = game;
    let active = true;
    leave = () => {
      active = false;
      document.removeEventListener('keydown', onKey);
    };
    /** How many moves are played on the board. Fewer than in the game while looking back. */
    let shown = game.moves.length;

    const save = () => saveGame({ position, moves: game.moves, side: board.state.orientation });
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
    const buttons = moveButtons(
      () => show(0),
      () => show(shown - 1),
      () => show(shown + 1),
      () => show(game.moves.length),
    );
    const browse = h('div', { className: 'row browse', role: 'group', 'aria-label': 'Moves played' }, ...buttons);
    const list = h('div', { className: 'moves' });
    app().replaceChildren(header(flipButton(flip)), boardWrap, h('div', { className: 'panel' }, feedback, actions, browse, list));

    ground = Chessground(boardEl, {
      fen: chess.fen(),
      orientation: saved?.side ?? player,
      movable: { free: false, color: undefined, showDests: true, events: { after: onMove } },
      ...BOARD_OPTIONS,
    });
    const board = ground;

    let message: [string, string, string] = ['', '', ''];
    function say(heading: string, text: string, kind = '') {
      message = [heading, text, kind];
      showMessage();
    }

    function showMessage() {
      const lookingBack = shown < game.moves.length && !game.result;
      const [heading, text, kind] = lookingBack ? ['Looking back', 'Go to the last move to play on.', ''] : message;
      title.textContent = heading;
      detail.textContent = text;
      feedback.className = `feedback ${kind}`;
    }

    /** Looks back, or forward again, to the position after `count` moves. */
    function show(count: number) {
      const target = Math.max(0, Math.min(count, game.moves.length));
      if (target === shown) return;
      boardWrap.querySelector('.promotion')?.remove();
      board.cancelMove();
      board.cancelPremove();
      shown = target;
      sync();
      showMessage();
    }

    const KEYS: Record<string, () => number> = {
      ArrowLeft: () => shown - 1,
      ArrowRight: () => shown + 1,
      Home: () => 0,
      End: () => game.moves.length,
    };
    function onKey(event: KeyboardEvent) {
      const target = KEYS[event.key];
      if (!target || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      show(target());
    }
    document.addEventListener('keydown', onKey);

    function showMoves() {
      const [first, back, forward, last] = buttons;
      first.disabled = back.disabled = shown === 0;
      forward.disabled = last.disabled = shown === game.moves.length;
      browse.hidden = list.hidden = !game.moves.length;
      const moves: HTMLElement[] = [];
      const cell = (san?: string) => {
        if (!san) return h('span', {}, '…');
        const count = moves.length + 1;
        const button = h('button', { onclick: () => show(count) }, san);
        if (count === shown) button.setAttribute('aria-current', 'true');
        moves.push(button);
        return button;
      };
      list.replaceChildren(
        ...game.turns.map(({ number, white, black }) => h('div', {}, h('span', {}, `${number}.`), cell(white), black ? cell(black) : null)),
      );
      // Scrolls the list only, never the page.
      const current = moves[shown - 1];
      list.scrollTop = current ? current.offsetTop - (list.clientHeight - current.offsetHeight) / 2 : 0;
    }

    /** Shows the position being looked at, normally the current one. While Stockfish thinks, the player can already enter a premove. */
    function sync() {
      const locked = game.result !== undefined || shown < game.moves.length;
      const last = game.moves[shown - 1];
      const { fen, check } = game.positionAfter(shown);
      board.set({
        fen,
        turnColor: fen.split(' ')[1] === 'w' ? 'white' : 'black',
        check,
        lastMove: last ? ([last.slice(0, 2), last.slice(2, 4)] as Key[]) : [],
        movable: { color: locked ? undefined : player, dests: locked || !game.playersTurn ? new Map() : (destinations(chess) as Map<Key, Key[]>) },
      });
      showMoves();
      restartButton.disabled = !game.moves.length;
    }

    function onMove(from: Key, to: Key) {
      if (!active || game.result || !game.playersTurn) return;
      if (isPromotion(chess, from, to)) choosePromotion(boardWrap, player, (letter) => play(from + to + letter), sync);
      else play(from + to);
    }

    function play(uci: string) {
      game.play(uci);
      shown = game.moves.length;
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
        if (!active) return;
        play(uci);
        // Goes through onMove like any other move. One that is no longer legal is dropped.
        if (!game.result) board.playPremove();
      } catch {
        if (!active) return;
        board.cancelPremove();
        say('Stockfish did not answer', 'Check your connection and try again.', 'bad');
        const again = () => {
          engine.close();
          engine = new Engine();
          showActions();
          proceed();
        };
        actions.replaceChildren(h('button', { className: 'primary', onclick: again }, 'Try again'), restartButton, newButton);
      }
    }

    function finish() {
      const { won, heading, text } = game.result!;
      board.cancelMove();
      board.cancelPremove();
      say(heading, text, won ? 'good' : 'bad');
      const choices = won ? [newButton, restartButton] : [restartButton, newButton];
      choices[0].className = 'primary';
      actions.replaceChildren(...choices);
      choices[0].focus({ preventScroll: true });
    }

    const restart = () => start(position, { position, moves: [], side: board.state.orientation });
    const another = () => next(position.id);

    /** Leaves the game. Asks first if it is under way: a slip of the finger must not end a long one. */
    function leaveGame(question: string, action: () => void) {
      if (!game.moves.length || game.result) return action();
      const keep = h('button', { onclick: showActions }, 'Keep playing');
      // Not where the first button was, so a double tap does not confirm.
      actions.replaceChildren(keep, h('button', { onclick: action }, question));
      keep.focus({ preventScroll: true });
    }
    const restartButton = h('button', { onclick: () => leaveGame('Yes, restart', restart) }, 'Restart');
    const newButton = h('button', { onclick: () => leaveGame(tier ? 'Yes, new position' : 'Yes, next puzzle', another) }, tier ? 'New position' : 'Next puzzle');
    const showActions = () => actions.replaceChildren(restartButton, newButton);

    showActions();
    save();
    proceed();
    const goal = tier && 'cp' in position ? `${tier.name}: you are at +${(position.cp / 100).toFixed(1)}. Win it.` : 'Find the tactic, then play on to the end.';
    if (!game.moves.length && !game.result) say(`You play ${player}`, goal);
  }

  const saved = savedGame();
  if (saved) start(saved.position, saved);
  else await next();
}

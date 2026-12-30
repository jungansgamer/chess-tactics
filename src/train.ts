import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Key } from '@lichess-org/chessground/types';
import { addMissingLeads } from './catalog';
import { app, h } from './dom';
import { leadIn, PuzzleRun } from './puzzle';
import { buildQueue, record, type Outcome } from './schedule';
import { leadMoves, MAX_LEAD_MOVES, setLeadMoves } from './settings';
import { isMuted, playMove, setMuted, unlockSound } from './sound';
import * as store from './store';

const REPLY_DELAY = 450;
const PROMOTIONS = [
  ['q', 'queen'],
  ['r', 'rook'],
  ['b', 'bishop'],
  ['n', 'knight'],
] as const;

const SPEAKER = 'M4 9v6h4l5 4V5L8 9z';
const WAVES = 'M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11';
const CROSS = 'M17 9.5l5 5M22 9.5l-5 5';

const BACK = 'M15 5l-7 7 7 7';
const FORWARD = 'M9 5l7 7-7 7';
const FLIP = 'M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4';

function iconButton(path: string, label: string, onclick: () => void, className = 'icon') {
  const button = h('button', { className, 'aria-label': label, title: label, onclick });
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  return button;
}

function soundButton(): HTMLElement {
  const button = h('button', { className: 'quiet icon', 'aria-label': 'Sound' });
  const show = () => {
    const muted = isMuted();
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SPEAKER}" fill="currentColor"/><path d="${muted ? CROSS : WAVES}"/></svg>`;
    button.setAttribute('aria-pressed', String(!muted));
    button.title = muted ? 'Turn sound on' : 'Turn sound off';
  };
  button.onclick = () => {
    setMuted(!isMuted());
    show();
    unlockSound();
    playMove(false);
  };
  show();
  return button;
}

export async function train(set: store.PuzzleSet, goHome: () => Promise<void>): Promise<void> {
  unlockSound();
  const items = await store.listItems(set.id);
  // Without a connection those puzzles simply start at the tactic.
  const incomplete = items.filter((i) => !i.puzzle.lead);
  if (incomplete.length) {
    await addMissingLeads(incomplete.map((i) => i.puzzle))
      .then(() => store.saveItems(incomplete))
      .catch(() => {});
  }
  let ground: Api | undefined;
  /** Stops the timers and key handler of the puzzle being left. */
  let leave = () => {};

  const exit = () => {
    leave();
    ground?.destroy();
    void goHome();
  };
  const header = (status: string, ...tools: HTMLElement[]) =>
    h('header', {}, h('button', { className: 'quiet', onclick: exit }, '← Sets'), h('span', { className: 'muted' }, status), h('div', { className: 'tools' }, ...tools, soundButton()));

  function next(early = false) {
    leave();
    ground?.destroy();
    ground = undefined;
    const queue = buildQueue(items, set.newPerDay, new Date());
    const item = queue.ready[0] ?? (early ? queue.waiting[0] : undefined);
    if (item) present(item, queue.ready.length, queue.waiting.length, early);
    else finished(queue.waiting);
  }

  function finished(waiting: store.Item[]) {
    app().className = 'done';
    const time = waiting[0]?.progress.retryAt!.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    app().replaceChildren(
      header(set.name),
      h('h1', {}, waiting.length ? 'Almost done' : 'Done for today'),
      h(
        'p',
        {},
        waiting.length
          ? `${waiting.length} failed ${waiting.length === 1 ? 'puzzle comes' : 'puzzles come'} back from ${time}.`
          : 'No more puzzles are due in this set. Come back tomorrow.',
      ),
      waiting.length ? h('button', { className: 'primary', onclick: () => next(true) }, 'Retry now') : h('button', { className: 'primary', onclick: exit }, 'Back to sets'),
    );
    if (waiting.length) {
      const timer = setTimeout(next, Math.max(0, waiting[0].progress.retryAt!.getTime() - Date.now()) + 500);
      leave = () => clearTimeout(timer);
    }
  }

  /** With `replay`, shows a puzzle again, from the given side, without recording the result. */
  function present(item: store.Item, ready: number, waiting: number, early: boolean, replay?: 'white' | 'black') {
    const { puzzle } = item;
    let run = new PuzzleRun(puzzle);
    let lead = leadIn(puzzle, leadMoves());
    const player = run.chess.turn() === 'w' ? 'black' : 'white';
    let recorded = replay !== undefined;
    let active = true;
    let busy = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms = REPLY_DELAY) => {
      const t = setTimeout(() => (timers.delete(t), fn()), ms);
      timers.add(t);
    };

    // Thinking time only counts while the app is visible.
    let elapsed = 0;
    let since = performance.now();
    const onVisibility = () => {
      if (document.hidden) elapsed += performance.now() - since;
      since = performance.now();
    };
    const thinkingTime = () => elapsed + (document.hidden ? 0 : performance.now() - since);
    document.addEventListener('visibilitychange', onVisibility);

    const boardEl = h('div', { className: 'board' });
    const boardWrap = h('div', { className: 'board-wrap' }, boardEl);
    const feedback = h('p', { className: 'feedback', role: 'status' }, '');
    const actions = h('div', { className: 'row' });
    const saveError = h('p', { className: 'error', role: 'alert' });
    app().className = 'train';
    app().replaceChildren(
      header(`${ready || waiting} left${waiting && ready ? ` · ${waiting} to retry` : ''}`, iconButton(FLIP, 'Flip board', () => ground?.toggleOrientation(), 'quiet icon')),
      boardWrap,
      h('div', { className: 'panel' }, feedback, actions, saveError),
    );

    ground = Chessground(boardEl, {
      fen: lead?.fen ?? puzzle.fen,
      // Random, so tactics are learned from both sides of the board.
      orientation: replay ?? (Math.random() < 0.5 ? 'white' : 'black'),
      movable: { free: false, color: undefined, showDests: true, events: { after: onMove } },
      premovable: { enabled: false },
      drawable: { enabled: true },
      animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200 },
    });
    const board = ground;

    function say(text: string, kind = '') {
      feedback.textContent = text;
      feedback.className = `feedback ${kind}`;
    }

    let lastMove: Key[] = [];
    /** Shows the current position. After a rejected move this also restores the previous highlight. */
    function sync(played?: string) {
      if (played) {
        lastMove = [played.slice(0, 2), played.slice(2, 4)] as Key[];
        playMove(run.lastMoveWasCapture());
      }
      const turn = run.chess.turn() === 'w' ? 'white' : 'black';
      const canMove = !busy && !run.solved;
      board.set({
        fen: run.chess.fen(),
        turnColor: turn,
        check: run.chess.inCheck(),
        lastMove,
        movable: { color: canMove ? player : undefined, dests: canMove ? (run.destinations() as Map<Key, Key[]>) : new Map() },
      });
    }

    async function save(outcome: Outcome) {
      if (recorded) return;
      recorded = true;
      const now = new Date();
      const retry = item.progress.retryAt !== null;
      item.progress = record(item.progress, outcome, now);
      try {
        await store.saveAttempt(item, { setId: set.id, puzzleId: puzzle.id, at: now, outcome, ms: Math.round(thinkingTime()), retry });
      } catch {
        saveError.textContent = 'This result could not be saved. The device may be out of storage.';
      }
    }

    function opponentMove(prompt: string) {
      busy = true;
      sync();
      later(() => {
        const move = run.advance();
        busy = false;
        sync(move);
        say(prompt);
      });
    }

    function onMove(from: Key, to: Key) {
      if (run.isPromotion(from, to)) choosePromotion(from, to);
      else attempt(from + to);
    }

    function choosePromotion(from: Key, to: Key) {
      const close = (action: () => void) => () => {
        overlay.remove();
        action();
      };
      const overlay = h(
        'div',
        { className: 'promotion cg-wrap', role: 'dialog', 'aria-label': 'Promote to' },
        ...PROMOTIONS.map(([letter, role]) => {
          const piece = document.createElement('piece');
          piece.className = `${role} ${player}`;
          return h('button', { 'aria-label': role, onclick: close(() => attempt(from + to + letter)) }, piece);
        }),
        h('button', { className: 'quiet', onclick: close(() => sync()) }, 'Cancel'),
      );
      boardWrap.append(overlay);
      overlay.querySelector('button')!.focus();
    }

    function attempt(uci: string) {
      // The start can no longer be changed once a move is tried.
      actions.replaceChildren(solutionButton);
      const result = run.play(uci);
      if (result === 'wrong') {
        void save('failed');
        sync();
        say('Not the best move. Try again.', 'bad');
      } else if (result === 'correct') {
        say('Good move.', 'good');
        sync(uci);
        opponentMove('Keep going.');
      } else {
        sync(uci);
        finish();
      }
    }

    function finish() {
      const slow = thinkingTime() > set.slowSeconds * 1000;
      const failed = recorded;
      void save(slow ? 'slow' : 'solved');
      if (replay) say('Solved! Only your first attempt counts.', 'good');
      else if (failed) say('Solved, but not on the first try. It will come back soon.', 'bad');
      else if (slow) say('Solved, slowly. It will come back a bit sooner.', 'slow');
      else say('Solved!', 'good');
      showResult();
    }

    function showSolution() {
      boardWrap.querySelector('.promotion')?.remove();
      void save('failed');
      busy = true;
      sync();
      actions.replaceChildren();
      say('Here is the solution.', 'bad');
      const step = () => {
        const move = run.advance();
        sync(move);
        if (run.solved) showResult();
        else later(step, 900);
      };
      later(step);
    }

    function showResult() {
      const button = h('button', { className: 'primary', onclick: () => next(early) }, 'Next puzzle');
      const retry = () => {
        leave();
        const side = board.state.orientation;
        board.destroy();
        present(item, ready, waiting, early, side);
      };
      actions.replaceChildren(button, h('button', { onclick: retry }, 'Retry'));
      button.focus({ preventScroll: true });
    }

    const prompt = `Find the best move for ${player}.`;
    const solutionButton = h('button', { onclick: () => active && !busy && showSolution() }, 'Show solution');

    const back = iconButton(BACK, 'Start one move earlier', () => goTo((lead?.moves ?? 0) + 1));
    const forward = iconButton(FORWARD, 'Start one move later', () => goTo((lead?.moves ?? 0) - 1));
    const readyButton = h('button', { className: 'primary', onclick: startTactic }, "I'm ready");
    const list = h('p', { className: 'notation' });
    // Below the buttons, so they stay in place as the list grows.
    actions.after(list);

    /** Also changes the setting, so the next puzzles start as far back. */
    function goTo(moves: number) {
      setLeadMoves(moves);
      lead = leadIn(puzzle, moves);
      showStart();
    }

    /**
     * Shows the earlier position and the moves to follow mentally, or the tactic itself when starting 0 moves back.
     * All of it counts as thinking time: the tactic can be solved from here.
     */
    function showStart() {
      timers.forEach(clearTimeout);
      timers.clear();
      boardWrap.querySelector('.promotion')?.remove();
      run = new PuzzleRun(puzzle);
      busy = true;
      lastMove = [];
      board.selectSquare(null);
      board.set({ fen: lead?.fen ?? puzzle.fen, lastMove, check: false, movable: { color: undefined, dests: new Map() } });
      back.disabled = lead ? !lead.hasEarlier || lead.moves >= MAX_LEAD_MOVES : !puzzle.lead;
      forward.disabled = !lead;
      list.replaceChildren(...(lead?.notation ?? []).flatMap((move) => [h('span', {}, move), ' ']));
      // Replaces only the last button, so the one just pressed keeps the focus.
      if (!back.isConnected) actions.append(back, forward);
      readyButton.remove();
      solutionButton.remove();
      actions.append(lead ? readyButton : solutionButton);
      if (lead) say(`Follow these moves in your head. You play ${player}.`);
      else {
        say(`You play ${player}.`);
        opponentMove(prompt);
      }
    }

    function startTactic() {
      list.replaceChildren();
      actions.replaceChildren(solutionButton);
      busy = false;
      sync(run.advance());
      say(prompt);
    }

    leave = () => {
      active = false;
      timers.forEach(clearTimeout);
      document.removeEventListener('visibilitychange', onVisibility);
      leave = () => {};
    };
    showStart();
    if (lead) readyButton.focus({ preventScroll: true });
  }

  next();
}

import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Key } from '@lichess-org/chessground/types';
import { addMissingLeads } from './catalog';
import { app, h } from './dom';
import { leadIn, PuzzleRun } from './puzzle';
import { buildQueue, record, relativeTime, seenToday, type Outcome } from './schedule';
import { LINE_SECONDS, leadMoves, MAX_LEAD_MOVES, setLeadMoves } from './settings';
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
  /** How long each first-try solve took, oldest first. */
  const solveTimes = (await store.listAttempts(set.id)).filter((a) => !a.retry && a.outcome !== 'failed').map((a) => a.ms);
  let ground: Api | undefined;
  /** Stops the timers and key handler of the puzzle being left. */
  let leave = () => {};

  const exit = () => {
    leave();
    ground?.destroy();
    void goHome();
  };
  const header = (...tools: HTMLElement[]) =>
    h('header', {}, h('button', { className: 'quiet', onclick: exit }, '← Sets'), h('div', { className: 'tools' }, ...tools, soundButton()));

  /** Goes on for as long as the user wants: once nothing is due or new, puzzles come back early. */
  function next() {
    leave();
    ground?.destroy();
    ground = undefined;
    const item = buildQueue(items, new Date()).next;
    // The screen does not tell whether the puzzle was seen before: that would be a hint.
    if (item) present(item);
    else exit();
  }

  /** With `replay`, shows a puzzle again, from the given side, without recording the result. */
  function present(item: store.Item, replay?: 'white' | 'black') {
    const { puzzle } = item;
    let run = new PuzzleRun(puzzle);
    let lead = leadIn(puzzle, leadMoves());
    const player = run.chess.turn() === 'w' ? 'black' : 'white';
    let recorded = replay !== undefined;
    let active = true;
    let busy = true;
    /** The opponent's reply is on its way, so the player can already enter a premove. */
    let replying = false;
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
    const clock = h('div', { className: 'clock', 'aria-hidden': 'true' });
    const title = h('strong');
    const detail = h('span');
    const king = document.createElement('piece');
    king.className = `king ${player}`;
    const feedback = h('div', { className: 'feedback' }, h('div', { className: 'side cg-wrap', 'aria-hidden': 'true' }, king), h('p', { role: 'status' }, title, ' ', detail));
    const actions = h('div', { className: 'row' });
    const saveError = h('p', { className: 'error', role: 'alert' });
    app().className = 'train';
    app().replaceChildren(
      header(iconButton(FLIP, 'Flip board', () => ground?.toggleOrientation(), 'quiet icon')),
      boardWrap,
      h('div', { className: 'panel' }, clock, feedback, actions, saveError),
    );

    ground = Chessground(boardEl, {
      fen: lead?.fen ?? puzzle.fen,
      // Random, so tactics are learned from both sides of the board.
      orientation: replay ?? (Math.random() < 0.5 ? 'white' : 'black'),
      movable: { free: false, color: undefined, showDests: true, events: { after: onMove } },
      // Castling is played by moving the king two squares, so do not offer the rook's square.
      premovable: { additionalPremoveRequirements: ({ role, orig, dest }) => role !== 'king' || Math.abs(orig.pos[0] - dest.pos[0]) <= 2 },
      drawable: { enabled: true },
      animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200 },
    });
    const board = ground;

    function say(heading: string, text: string, kind = '') {
      title.textContent = heading;
      detail.textContent = text;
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
        movable: { color: canMove || replying ? player : undefined, dests: canMove ? (run.destinations() as Map<Key, Key[]>) : new Map() },
      });
    }

    async function save(outcome: Outcome) {
      if (recorded) return;
      recorded = true;
      const now = new Date();
      const ms = Math.round(thinkingTime());
      const retry = item.progress.retryAt !== null || seenToday(item.progress, now);
      item.progress = record(item.progress, outcome, now, relativeTime(ms, solveTimes));
      if (outcome === 'solved' && !retry) solveTimes.push(ms);
      try {
        await store.saveAttempt(item, { setId: set.id, puzzleId: puzzle.id, at: now, outcome, ms, retry });
      } catch {
        saveError.textContent = 'This result could not be saved. The device may be out of storage.';
      }
    }

    function opponentMove(text: string) {
      busy = replying = true;
      sync();
      later(() => {
        const move = run.advance();
        busy = replying = false;
        sync(move);
        say('Your turn', text);
        // Goes through onMove like any other move. One that is no longer legal is dropped, without counting as a try.
        board.playPremove();
      });
    }

    /** From the first good move, the rest has to follow quickly: the whole line should be worked out before playing it. */
    function startClock() {
      if (clock.classList.contains('running')) return;
      clock.style.animationDuration = `${LINE_SECONDS}s`;
      clock.classList.add('running');
      later(() => showSolution("Time's up", 'Work out the whole line before your first move.'), LINE_SECONDS * 1000);
    }

    /** Also stops an opponent move that is on its way. */
    function stopTimers() {
      timers.forEach(clearTimeout);
      timers.clear();
      clock.classList.remove('running');
      replying = false;
    }

    function onMove(from: Key, to: Key) {
      // The board reports moves with a small delay, so time may have just run out.
      if (busy) return;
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
        say('Not the best move', 'Try again.', 'bad');
      } else if (result === 'correct') {
        startClock();
        say('Good move', '', 'good');
        sync(uci);
        opponentMove('Keep going.');
      } else {
        sync(uci);
        finish();
      }
    }

    function finish() {
      stopTimers();
      const failed = recorded;
      void save('solved');
      if (replay) say('Solved!', 'Only your first attempt counts.', 'good');
      else if (failed) say('Solved', 'Not on the first try, so it will come back soon.', 'bad');
      else say('Solved!', '', 'good');
      showResult();
    }

    function showSolution(heading = 'Here is the solution', text = '') {
      stopTimers();
      board.cancelMove();
      boardWrap.querySelector('.promotion')?.remove();
      void save('failed');
      busy = true;
      sync();
      actions.replaceChildren();
      list.replaceChildren();
      say(heading, text, 'bad');
      const step = () => {
        const move = run.advance();
        sync(move);
        if (run.solved) showResult();
        else later(step, 900);
      };
      later(step);
    }

    function showResult() {
      const button = h('button', { className: 'primary', onclick: next }, 'Next puzzle');
      const retry = () => {
        leave();
        const side = board.state.orientation;
        board.destroy();
        present(item, side);
      };
      actions.replaceChildren(button, h('button', { onclick: retry }, 'Retry'));
      button.focus({ preventScroll: true });
    }

    const prompt = `Find the best move for ${player}.`;
    const solutionButton = h('button', { onclick: () => active && showSolution() }, 'Show solution');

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
      stopTimers();
      boardWrap.querySelector('.promotion')?.remove();
      run = new PuzzleRun(puzzle);
      busy = true;
      lastMove = [];
      board.cancelMove();
      board.set({ fen: lead?.fen ?? puzzle.fen, lastMove, check: false, movable: { color: undefined, dests: new Map() } });
      back.disabled = lead ? !lead.hasEarlier || lead.moves >= MAX_LEAD_MOVES : !puzzle.lead;
      forward.disabled = !lead;
      list.replaceChildren(...(lead?.notation ?? []).flatMap((move) => [h('span', {}, move), ' ']));
      // Keeps the arrows in place, so the one just pressed keeps the focus.
      if (!back.isConnected) actions.append(back, forward, solutionButton);
      readyButton.remove();
      if (lead) solutionButton.before(readyButton);
      if (lead) say(`You play ${player}`, 'Follow these moves in your head.');
      else {
        say(`You play ${player}`, '');
        opponentMove(prompt);
      }
    }

    function startTactic() {
      list.replaceChildren();
      actions.replaceChildren(solutionButton);
      busy = false;
      sync(run.advance());
      say('Your turn', prompt);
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

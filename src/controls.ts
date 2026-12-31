import type { Config } from '@lichess-org/chessground/config';
import { h } from './dom';
import { isMuted, playMove, setMuted, unlockSound } from './sound';

const PROMOTIONS = [
  ['q', 'queen'],
  ['r', 'rook'],
  ['b', 'bishop'],
  ['n', 'knight'],
] as const;

const SPEAKER = 'M4 9v6h4l5 4V5L8 9z';
const WAVES = 'M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11';
const CROSS = 'M17 9.5l5 5M22 9.5l-5 5';

const FLIP = 'M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4';

export function iconButton(path: string, label: string, onclick: () => void, className = 'icon') {
  const button = h('button', { className, 'aria-label': label, title: label, onclick });
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  return button;
}

export const flipButton = (onclick: () => void) => iconButton(FLIP, 'Flip board', onclick, 'quiet icon');

const FIRST = 'M6 5v14M18 5l-8 7 8 7';
const BACK = 'M15 5l-8 7 8 7';
const FORWARD = 'M9 5l8 7-8 7';
const LAST = 'M18 5v14M6 5l8 7-8 7';

/** Buttons to look through the moves of a game: first, previous, next and last. */
export const moveButtons = (onFirst: () => void, onBack: () => void, onForward: () => void, onLast: () => void) => [
  iconButton(FIRST, 'First position', onFirst),
  iconButton(BACK, 'Previous move', onBack),
  iconButton(FORWARD, 'Next move', onForward),
  iconButton(LAST, 'Last move', onLast),
];

export function soundButton(): HTMLElement {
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

/** The player's king, shown beside the message. */
export function kingOf(player: 'white' | 'black'): HTMLElement {
  const king = document.createElement('piece');
  king.className = `king ${player}`;
  return h('div', { className: 'side cg-wrap', 'aria-hidden': 'true' }, king);
}

/** Board settings shared by every screen. */
export const BOARD_OPTIONS: Config = {
  // Castling is played by moving the king two squares, so do not offer the rook's square.
  premovable: { additionalPremoveRequirements: ({ role, orig, dest }) => role !== 'king' || Math.abs(orig.pos[0] - dest.pos[0]) <= 2 },
  drawable: { enabled: true },
  animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200 },
};

/** Asks for the piece over the board and passes on its letter. */
export function choosePromotion(boardWrap: HTMLElement, player: 'white' | 'black', onChoice: (letter: string) => void, onCancel: () => void): void {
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
      return h('button', { 'aria-label': role, onclick: close(() => onChoice(letter)) }, piece);
    }),
    h('button', { className: 'quiet', onclick: close(onCancel) }, 'Cancel'),
  );
  boardWrap.append(overlay);
  overlay.querySelector('button')!.focus();
}

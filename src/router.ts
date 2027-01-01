import type { StartPosition, WinningPosition } from './conversion';

/**
 * The address tells which screen is shown, so a refresh stays on it and the back button works.
 * It is kept after the `#` because GitHub Pages only serves real files.
 */
const TRAIN = '#/train/';
const CONVERT = '#/convert/';
const PLAY = '#/play/';

let render = () => {};
let closing = false;

/** `show` draws the screen of the current address. It runs now and on every change. */
export function startRouter(show: () => void): void {
  render = show;
  window.addEventListener('popstate', () => {
    closing = false;
    render();
  });
  render();
}

function after(prefix: string): string | undefined {
  if (!location.hash.startsWith(prefix)) return undefined;
  try {
    return decodeURIComponent(location.hash.slice(prefix.length));
  } catch {
    return undefined;
  }
}

/** The set being trained, or undefined on another screen. */
export const trainingSetId = () => after(TRAIN);

/** The tier of the win being converted, or undefined on another screen. */
export const convertingTierId = () => after(CONVERT);

/** The puzzle being played against Stockfish, or undefined on another screen. */
export const playingPuzzleId = () => after(PLAY);

export const isHome = () => trainingSetId() === undefined && convertingTierId() === undefined && playingPuzzleId() === undefined;

function open(address: string, state = {}): void {
  history.pushState({ canGoBack: true, ...state }, '', address);
  render();
}

export const openTraining = (setId: string) => open(TRAIN + encodeURIComponent(setId));
export const openConverting = (tierId: string) => open(CONVERT + encodeURIComponent(tierId));
export const openPlaying = (game: SavedGame) => open(PLAY + encodeURIComponent(game.position.id), { game });

/** Returns to the screen this one was opened from: home, or training when playing a puzzle. */
export function goBack(): void {
  // Going back, when possible, keeps the history from growing. A second tap meanwhile must not leave the app.
  if (closing) return;
  if (history.state?.canGoBack) {
    closing = true;
    history.back();
  } else {
    history.replaceState(null, '', location.pathname + location.search);
    render();
  }
}

/** The side of the board a puzzle is seen from. */
export interface View {
  puzzleId: string;
  side: 'white' | 'black';
}

/** Kept with the address, so it survives a refresh but not opening the set again. */
export const savedView = (): View | undefined => history.state?.view;
export const saveView = (view: View) => history.replaceState({ ...history.state, view }, '');

/** A game against Stockfish, with everything needed to go on after a refresh. */
export interface SavedGame {
  position: StartPosition | WinningPosition;
  /** UCI moves played from there. */
  moves: string[];
  side: 'white' | 'black';
}

export const savedGame = (): SavedGame | undefined => history.state?.game;
export const saveGame = (game: SavedGame) => history.replaceState({ ...history.state, game }, '');

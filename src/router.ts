/**
 * The address tells which screen is shown, so a refresh stays on it and the back button works.
 * It is kept after the `#` because GitHub Pages only serves real files.
 */
const TRAIN = '#/train/';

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

/** The set being trained, or undefined on the home screen. */
export function trainingSetId(): string | undefined {
  if (!location.hash.startsWith(TRAIN)) return undefined;
  try {
    return decodeURIComponent(location.hash.slice(TRAIN.length));
  } catch {
    return undefined;
  }
}

export function openTraining(setId: string): void {
  history.pushState({ fromHome: true }, '', TRAIN + encodeURIComponent(setId));
  render();
}

export function openHome(): void {
  // Going back, when possible, keeps the history from growing. A second tap meanwhile must not leave the app.
  if (closing) return;
  if (history.state?.fromHome) {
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

import { registerSW } from 'virtual:pwa-register';
import { app } from './dom';

let pending = false;

/**
 * The offline cache serves the version it already has and fetches a new one in the background.
 * This reloads the page once the new one is in place, but never in the middle of a puzzle.
 */
export function keepUpdated(): void {
  // `npm run live` has no offline cache.
  if (import.meta.env.MODE === 'live') return reloadOnRebuild();
  registerSW({
    immediate: true,
    onNeedReload() {
      pending = true;
      if (app().className !== 'train') location.reload();
    },
  });
}

/** Loads the new version if one arrived during training. */
export function reloadIfUpdated(): void {
  if (pending) location.reload();
}

/** Every build names its files by their content, so a change anywhere also changes the page. */
function reloadOnRebuild(): void {
  let current: string | undefined;
  setInterval(async () => {
    const response = await fetch('./index.html', { cache: 'no-store' }).catch(() => undefined);
    // Missing for a moment while a build is being written.
    if (!response?.ok) return;
    const page = await response.text();
    if (current !== undefined && page !== current) location.reload();
    current = page;
  }, 1000);
}

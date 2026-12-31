import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './style.css';
import { showHome } from './home';
import { openHome, startRouter, trainingSetId } from './router';
import { keepSoundUnlocked } from './sound';
import { getSet } from './store';
import { train } from './train';
import { keepUpdated } from './update';

keepUpdated();
keepSoundUnlocked();

let current = new AbortController();

async function showScreen(): Promise<void> {
  current.abort();
  current = new AbortController();
  const { signal } = current;
  const setId = trainingSetId();
  if (setId === undefined) return showHome();
  const set = await getSet(setId);
  if (signal.aborted) return;
  if (set) await train(set, signal);
  // The set was deleted, or belongs to another device.
  else openHome();
}

startRouter(() => void showScreen());

import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './style.css';
import { convert } from './convert';
import { showHome } from './home';
import { convertingTierId, goBack, isHome, playingPuzzleId, savedGame, startRouter, trainingSetId } from './router';
import { keepSoundUnlocked } from './sound';
import { getSet } from './store';
import { TIERS } from './tiers';
import { train } from './train';
import { keepUpdated } from './update';

keepUpdated();
keepSoundUnlocked();

let current = new AbortController();

async function showScreen(): Promise<void> {
  current.abort();
  current = new AbortController();
  const { signal } = current;
  if (isHome()) return showHome();
  const tier = TIERS.find((t) => t.id === convertingTierId());
  if (tier) return convert(tier, signal);
  if (playingPuzzleId() !== undefined && savedGame()) return convert(undefined, signal);
  const set = await getSet(trainingSetId() ?? '');
  if (signal.aborted) return;
  if (set) await train(set, signal);
  // The set was deleted, or the address comes from another device.
  else goBack();
}

startRouter(() => void showScreen());

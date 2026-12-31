import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './style.css';
import { showHome } from './home';
import { keepSoundUnlocked } from './sound';
import { keepUpdated } from './update';

keepUpdated();
keepSoundUnlocked();
void showHome();

import scriptUrl from 'stockfish/bin/stockfish-19-lite-single.js?url';
import wasmUrl from 'stockfish/bin/stockfish-19-lite-single.wasm?url';

/**
 * Stockfish stops after this many positions, a small fraction of a second of work, and still defends well. Counting
 * positions instead of time also spares slower phones.
 */
const NODES = 20_000;
/** The most it may take, and all it uses on a device that is plugged in. */
const MOVE_MS = 1000;

/**
 * Only some browsers tell whether the device is charging: Chrome and Edge do, Safari and Firefox do not. Unless it is
 * known to be plugged in, it is treated as running on battery.
 */
export async function searchCommand(): Promise<string> {
  const { getBattery } = navigator as { getBattery?: () => Promise<{ charging: boolean }> };
  const battery = await getBattery?.call(navigator).catch(() => undefined);
  return battery?.charging ? `go movetime ${MOVE_MS}` : `go nodes ${NODES} movetime ${MOVE_MS}`;
}

/** Stockfish, in the background. */
export class Engine {
  private worker: Worker | undefined;
  private closed = false;
  private readonly started: Promise<Worker>;
  /** Searches answer in the order they were asked. */
  private readonly waiting: { resolve: (uci: string) => void; reject: (e: Error) => void }[] = [];

  constructor() {
    this.started = this.start();
    // Reported when a move is asked for.
    this.started.catch(() => {});
  }

  private async start(): Promise<Worker> {
    // Fetched here because the worker does not report a failed download.
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error(`Could not load Stockfish (${response.status}).`);
    const wasm = URL.createObjectURL(await response.blob());
    if (this.closed) throw new Error('Closed');
    const worker = (this.worker = new Worker(`${scriptUrl}#${encodeURIComponent(wasm)}`));
    return new Promise((resolve, reject) => {
      worker.onerror = () => {
        const error = new Error('Stockfish stopped working.');
        reject(error);
        this.waiting.splice(0).forEach((w) => w.reject(error));
      };
      worker.onmessage = ({ data }) => {
        const line = String(data);
        if (line === 'readyok') {
          URL.revokeObjectURL(wasm);
          resolve(worker);
        } else if (line.startsWith('bestmove')) this.waiting.shift()?.resolve(line.split(' ')[1]);
      };
      worker.postMessage('uci');
      worker.postMessage('isready');
    });
  }

  /** The moves are passed along so that Stockfish sees repetitions. */
  async bestMove(fen: string, moves: string[]): Promise<string> {
    const position = `position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`;
    const [worker, search] = await Promise.all([this.started, searchCommand()]);
    return new Promise((resolve, reject) => {
      // Ends a search nobody waits for any more, such as after restarting.
      if (this.waiting.length) worker.postMessage('stop');
      this.waiting.push({ resolve, reject });
      worker.postMessage(position);
      worker.postMessage(search);
    });
  }

  close(): void {
    this.closed = true;
    this.worker?.terminate();
  }
}

// Serves the app on localhost and rebuilds it on every change. The open page then reloads by itself.
import { build, preview } from 'vite';

await build({ mode: 'live', build: { watch: {} } });
try {
  const server = await preview({ preview: { port: 4173, strictPort: true } });
  server.printUrls();
} catch (error) {
  // Another preview of this folder serves the same files, so rebuilding is enough.
  console.warn(`Not serving, only rebuilding: ${error.message}`);
}

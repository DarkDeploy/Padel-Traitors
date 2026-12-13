import { preview } from 'vite';
import { PORT } from './helpers';

/** Serves the built app (dist/) for the browser tests. */
export default async function setup() {
  const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
  return () => new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
}

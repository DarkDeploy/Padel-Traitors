import { defineConfig } from 'vitest/config';

// Real-browser tests: they drive the production build in Chromium at phone
// sizes. Run with `npm run test:e2e` (builds first). Kept separate from the
// unit tests so `npm test` stays fast and needs no browser.
export default defineConfig({
  test: {
    include: ['e2e/**/*.e2e.ts'],
    environment: 'node',
    globals: true,
    testTimeout: 90_000,
    hookTimeout: 60_000,
    globalSetup: ['./e2e/global-setup.ts'],
  },
});

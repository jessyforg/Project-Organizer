import { defineConfig } from '@playwright/test';

// The app's window stays hidden, also when Playwright is started directly (npx playwright test).
// `npm run test:e2e:watch` shows it.
process.env['E2E'] ??= '1';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
});

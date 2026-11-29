import { defineConfig } from '@playwright/test';

// Uses the installed Google Chrome (channel: 'chrome'), the target browser.
export default defineConfig({
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  },
  projects: [
    { name: 'e2e', testDir: 'tests/e2e' },
    { name: 'perf', testDir: 'tests/perf' },
    // Pictures for the "What's new" popup: `npm run shots`.
    { name: 'shots', testDir: 'tests/shots' },
  ],
  // Tests get their own dev server (port 5174) so a reload in the server you
  // are working with never interrupts a test. Vite normally allows one dev
  // server per project, hence --bypass-lock.
  webServer: {
    command: 'npx vite --port 5174 --strictPort --bypass-lock',
    url: 'http://localhost:5174',
    reuseExistingServer: false,
  },
});

import { defineConfig } from '@playwright/test';

// Runs against the production build (expo export, then e2e/serve.mjs), with a fake webcam.
// Uses the Chrome installed on the machine; on CI set PW_CHANNEL= (empty) to use Playwright's own Chromium.
const channel = process.env.PW_CHANNEL ?? 'chrome';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:8081',
    channel: channel || undefined,
    permissions: ['camera'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npx expo export -p web && node e2e/serve.mjs',
    url: 'http://localhost:8081',
    reuseExistingServer: true,
    timeout: 240_000,
    // the test build signs in a fake user and skips the cloud (see src/lib/supabase.ts)
    env: { EXPO_PUBLIC_E2E: '1' },
  },
});

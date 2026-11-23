import { defineConfig, devices } from '@playwright/test';
import { onboardedState } from './e2e/onboarded';
import { launchOptions } from './playwright.config';

/** /dev/gallery only exists outside production builds, so it runs on `next dev`. */
const PORT = 3101;

export default defineConfig({
  testDir: './e2e',
  testMatch: /(gallery|replay|seal|m8-gate)\.spec\.ts/,
  reporter: 'list',
  timeout: 90_000,
  // Dark is the reference look (the theme setting defaults to 'auto'; Playwright's device is light).
  use: { baseURL: `http://localhost:${PORT}`, storageState: onboardedState(`http://localhost:${PORT}`), colorScheme: 'dark' },
  projects: [
    {
      name: 'gallery',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 1400 }, launchOptions },
    },
  ],
  webServer: {
    command: `pnpm dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});

import { defineConfig, devices } from '@playwright/test';
import { onboardedState } from './e2e/onboarded';
const PORT = 3117;
export default defineConfig({
  testDir: './e2e',
  testMatch: /(replay|zz-c-replay-tmp)\.spec\.ts/,
  reporter: 'list',
  timeout: 120_000,
  use: { baseURL: `http://localhost:${PORT}`, storageState: onboardedState(`http://localhost:${PORT}`), colorScheme: 'dark' },
  projects: [{ name: 'gallery', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 1400 } } }],
});

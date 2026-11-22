import { defineConfig, devices } from '@playwright/test';

/** PW_DEV=1 runs against `next dev` (React Strict Mode double-mounts effects). */
const DEV = !!process.env.PW_DEV;
const PORT = DEV ? 3101 : 3100;

// On macOS, match desktop Chrome's GPU backend; headless defaults to ANGLE-on-OpenGL,
// which logs "GPU stall due to ReadPixels" driver warnings that real users never see.
export const launchOptions = { args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] };

export default defineConfig({
  testDir: './e2e',
  // gallery + replay specs need `next dev` (their pages 404 in production): see playwright.gallery.config.ts.
  testIgnore: /(gallery|replay|seal|m8-gate|m8-chain)\.spec\.ts/,
  fullyParallel: false,
  reporter: 'list',
  // The theme setting defaults to 'auto' and Playwright's emulated device is light by default.
  // Pin dark (the reference look, and what docs/shots shows); theme.spec.ts and the a11y spec
  // set colorScheme per test to cover light.
  use: { baseURL: `http://localhost:${PORT}`, colorScheme: 'dark' },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, launchOptions },
    },
  ],
  webServer: {
    command: DEV ? `pnpm dev -p ${PORT}` : `pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});

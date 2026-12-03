import { defineConfig, devices } from '@playwright/test';
import { onboardedState } from './e2e/onboarded';
import { launchOptions } from './playwright.config';

/**
 * M8: the game on a local FHEVM chain, end to end in a real browser.
 * Needs a running node: `pnpm --filter @squeakeasy/contracts node`. The web server step deploys a
 * fresh SqueakeasyGameV2 (and its library), then builds and serves the app in chain mode on :3300 (production build, so
 * it never touches a dev server's `.next-dev`).
 *   npx playwright test -c playwright.chain.config.ts
 */
const PORT = 3300;

export default defineConfig({
  testDir: './e2e',
  testMatch: /m8-chain\.spec\.ts/,
  reporter: 'list',
  timeout: 240_000,
  use: { baseURL: `http://localhost:${PORT}`, storageState: onboardedState(`http://localhost:${PORT}`) },
  projects: [{ name: 'chain', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, launchOptions } }],
  webServer: {
    command: `pnpm --filter @squeakeasy/contracts deploy:local && NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm build && NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 300_000,
    // Beat a Sepolia .env.local (Next keeps a variable already set, even empty): the local chain and its fresh deployment.
    env: { NEXT_PUBLIC_CHAIN_ID: '31337', NEXT_PUBLIC_RPC_URL: '', NEXT_PUBLIC_GAME_ADDRESS: '', NEXT_PUBLIC_GAME_DEPLOY_BLOCK: '', NEXT_PUBLIC_RELAYER_URL: '' },
  },
});

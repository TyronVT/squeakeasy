import type { ConsoleMessage } from '@playwright/test';

/** True for console errors and warnings the specs must fail on. */
export function isConsoleProblem(m: ConsoleMessage): boolean {
  if (m.type() !== 'error' && m.type() !== 'warning') return false;
  // Linux headless Chromium's default GL driver logs this on pixel readbacks; real users never see it.
  if (m.text().includes('GPU stall due to ReadPixels')) return false;
  return true;
}

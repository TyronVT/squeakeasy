// First-run flag for the tutorial. Bump ONBOARDED_VERSION to send everyone through a new tutorial ('2':
// the rules v2 Heist school, so v1-tutorial finishers see it once).
// Storage can be blocked (private mode, site data off): reads then count as "onboarded" so the
// redirect can never loop, and writes fail silently.

export const ONBOARDED_KEY = 'squeakeasy.onboarded';
export const ONBOARDED_VERSION = '2';
export const TUTORIAL_PATH = '/tutorial';

export function isOnboarded(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDED_KEY) === ONBOARDED_VERSION;
  } catch {
    return true;
  }
}

export function markOnboarded(): void {
  try {
    window.localStorage.setItem(ONBOARDED_KEY, ONBOARDED_VERSION);
  } catch {
    // Nothing to do: without storage the gate never redirects anyway.
  }
}

/** Only same-app paths are followed after the tutorial (no `//host` or `https:` open redirects). */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  if (raw === TUTORIAL_PATH || raw.startsWith(`${TUTORIAL_PATH}/`) || raw.startsWith(`${TUTORIAL_PATH}?`)) return '/';
  return raw;
}

/**
 * Inline <head> script: before first paint, send a first-time player on any game screen to the
 * tutorial (keeping where they were headed). Dev pages and the tutorial itself are exempt.
 */
export const ONBOARDING_GATE_SCRIPT = `(function(){try{var p=location.pathname;if(/^\\/(tutorial|dev)(\\/|$)/.test(p))return;if(localStorage.getItem(${JSON.stringify(
  ONBOARDED_KEY,
)})===${JSON.stringify(ONBOARDED_VERSION)})return;var n=p+location.search+location.hash;location.replace(${JSON.stringify(
  TUTORIAL_PATH,
)}+(n&&n!=="/"?"?next="+encodeURIComponent(n):""));}catch(e){}})();`;

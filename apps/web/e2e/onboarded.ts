// First-time players are sent to /tutorial (src/tutorial/onboarded.ts). Every spec except the
// onboarding one starts as a returning player: the configs seed this flag through `storageState`,
// and specs that wipe localStorage put it back (see ONBOARDED_KEY / ONBOARDED_VERSION).
export const ONBOARDED = { name: 'squeakeasy.onboarded', value: '1' } as const;

export function onboardedState(baseURL: string) {
  return { cookies: [], origins: [{ origin: baseURL, localStorage: [{ ...ONBOARDED }] }] };
}

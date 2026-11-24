// SPEC §10: the short CC0 sounds, one file pair each in public/sfx (`<name>.ogg` + `<name>.mp3`).
// Runtime-pure: no howler import, so tests and the asset generator can use the list.

export const SFX_NAMES = [
  'step',
  'hmm',
  'trapClick',
  'snap',
  'poof',
  'eep',
  'bonk',
  'coin',
  'padlockPop',
  'fogWhoosh',
  'lockRattle',
  'drumRoll',
  'fanfare',
  'sadSting',
  'uiClick',
  // P3 pack F (Crews & Kinds): see SFX_V2_NAMES / SFX_CUE in art/v2/contracts.ts.
  'sizzle',
  'freeze',
  'clang',
  'guardSqueak',
  'sniff',
  'scoutPatter',
  'revengeSting',
] as const;

export type SfxName = (typeof SFX_NAMES)[number];

/** What each sound is for and roughly how long it should be (seconds). The generator follows this. */
export const SFX_BRIEF: Record<SfxName, { use: string; seconds: number }> = {
  step: { use: 'one soft mouse hop landing on packed soil', seconds: 0.08 },
  hmm: { use: 'leader thinking at a fork, a tiny rising "hmm?"', seconds: 0.35 },
  trapClick: { use: 'trap mechanism catches, a dry metal click', seconds: 0.12 },
  snap: { use: 'trap fires: spike strip / trapdoor / boulder rope snaps', seconds: 0.25 },
  poof: { use: 'soft dust puff (pit fall, fog clearing)', seconds: 0.3 },
  eep: { use: 'mouse squeak of pain, short and cute', seconds: 0.18 },
  bonk: { use: 'hollow cartoon bonk (boulder or frying pan)', seconds: 0.22 },
  coin: { use: 'one bright coin ting (pitch-shifted per consecutive coin)', seconds: 0.25 },
  padlockPop: { use: 'small padlock springs open', seconds: 0.15 },
  fogWhoosh: { use: 'soft airy whoosh as fog rolls in or clears', seconds: 0.5 },
  lockRattle: { use: 'heavy vault lock rattles once (played 3x, growing)', seconds: 0.3 },
  drumRoll: { use: 'snare drum roll building up, ends open', seconds: 1.2 },
  fanfare: { use: 'short happy fanfare for the vault opening', seconds: 1.4 },
  sadSting: { use: 'short sad descending "wah-wah" sting for an empty chamber', seconds: 1.1 },
  uiClick: { use: 'soft UI button tick', seconds: 0.05 },
  sizzle: { use: 'ember melts frost: a hiss with a little crackle', seconds: 0.45 },
  freeze: { use: 'frost locks iron: a crackle and a glassy ping', seconds: 0.5 },
  clang: { use: 'iron shrugs off ember: a bright metal hit that rings out', seconds: 0.35 },
  guardSqueak: { use: 'guard spots the crew: a gruff, low alert squeak', seconds: 0.25 },
  sniff: { use: 'two quick nose sniffs (sniff puff)', seconds: 0.3 },
  scoutPatter: { use: 'scout runs ahead: a fast patter of tiny footfalls', seconds: 0.6 },
  revengeSting: { use: 'revenge stamp: a short, cheeky "got you back" brass sting', seconds: 0.9 },
};

export const SFX_DIR = '/sfx';

/** Default master volume (SPEC §10). */
export const DEFAULT_VOLUME = 0.6;

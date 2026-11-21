// Art tokens (SPEC §7.2). Hex numbers for Pixi; use `css()` for DOM/SVG.
export const C = {
  outline: 0x2b1a14,
  sky: 0xf6e7c8, grass: 0x7fbf5f, grassDark: 0x5c9a46,
  soil1: 0x9a6644, soil2: 0x7d5038, soil3: 0x5f3b2b, bedrock: 0x3f2820,
  laneFloor: 0xb9875f, laneWall: 0x6e4632, root: 0x8f5b3c, pebble: 0xa48a74,
  lantern: 0xffd27a,
  mouseFur: 0xe9dccb, mouseFurShade: 0xcbb9a4, mouseEar: 0xf3a5aa, mouseNose: 0xf07c8a,
  eyeWhite: 0xffffff, pupil: 0x1e1410,
  trapRed: 0xff5a4e, trapOrange: 0xff9a3c, trapMetal: 0x9aa3ad,
  vaultGold: 0xffc83d, vaultLight: 0xfff1b0, vaultDeep: 0xd18f12,
  cipher: 0x43d6c5, fog: 0xe8f6f3,
  moleFur: 0x5b4a6b, moleSnout: 0xf4a6b8,
  bandit: 0x3f6fd8, // bandit camp accent
  uiPaper: 0xfbf4e6, uiInk: 0x2b1a14, good: 0x3bb38f, bad: 0xe0453c,
} as const;

export type ColorToken = keyof typeof C;

/** Outline width at 64 px character height; scale proportionally. */
export const OUTLINE_PX = 3;
/** Nominal character height in px at scale 1. */
export const UNIT = 64;

export function css(token: ColorToken): string {
  return `#${C[token].toString(16).padStart(6, '0')}`;
}

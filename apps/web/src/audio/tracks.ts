// The soundtrack: one file pair per track in public/music (`<name>.webm` Opus + `<name>.m4a` AAC),
// encoded by scripts/music/encode.sh. Runtime-pure: no howler import, so tests can use it.

export const TRACKS = {
  menu: { file: 'main_menu', loop: true },
  workshop: { file: 'burrow_workshop', loop: true },
  casing: { file: 'casing_the_joint', loop: true },
  chase: { file: 'raid_chase', loop: true },
  /** One-shots: play once, then the screen's base track comes back. */
  victory: { file: 'victory_fanfare', loop: false },
  empty: { file: 'empty_chamber', loop: false },
} as const satisfies Record<string, { file: string; loop: boolean }>;

export type TrackName = keyof typeof TRACKS;

export const MUSIC_DIR = '/music';

export function trackSources(name: TrackName): string[] {
  const f = TRACKS[name].file;
  return [`${MUSIC_DIR}/${f}.webm`, `${MUSIC_DIR}/${f}.m4a`];
}

/** The base track for a route. Screens can override it while mounted (useMusic). Dev pages are silent. */
export function trackForPath(pathname: string): TrackName | null {
  const seg = pathname.split('/')[1] ?? '';
  switch (seg) {
    case '':
    case 'log':
      return 'menu';
    case 'burrow':
    case 'upgrades':
      return 'workshop';
    case 'raid':
    case 'tutorial':
      return 'casing';
    default:
      return null;
  }
}

/** Track for the end of a replay: did this side come out ahead? */
export function resultTrack(won: boolean): TrackName {
  return won ? 'victory' : 'empty';
}

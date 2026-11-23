import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TRACKS, resultTrack, trackForPath, trackSources, type TrackName } from './tracks';

const PUBLIC = fileURLToPath(new URL('../../public', import.meta.url));

describe('soundtrack', () => {
  it('ships both encodings of every track', () => {
    for (const name of Object.keys(TRACKS) as TrackName[]) {
      for (const src of trackSources(name)) {
        const path = `${PUBLIC}${src}`;
        expect(existsSync(path), src).toBe(true);
        expect(statSync(path).size, src).toBeGreaterThan(50_000);
      }
    }
  });

  it('gives each screen its base track', () => {
    expect(trackForPath('/')).toBe('menu');
    expect(trackForPath('/log')).toBe('menu');
    expect(trackForPath('/burrow')).toBe('workshop');
    expect(trackForPath('/upgrades')).toBe('workshop');
    expect(trackForPath('/raid')).toBe('casing');
    expect(trackForPath('/tutorial')).toBe('casing');
    expect(trackForPath('/dev/replay')).toBeNull();
  });

  it('loops screen tracks and plays result stings once', () => {
    expect(resultTrack(true)).toBe('victory');
    expect(resultTrack(false)).toBe('empty');
    expect(TRACKS.victory.loop).toBe(false);
    expect(TRACKS.empty.loop).toBe(false);
    expect(TRACKS.chase.loop).toBe(true);
  });
});

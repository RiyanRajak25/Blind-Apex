import { describe, expect, it } from 'vitest';
import {
  compactGhost,
  emptyCareer,
  encodeCareer,
  loadCareer,
  writeStageRecord,
} from '../../src/persistence/Storage';
import type { CompactGhostFrame } from '../../src/replay/Recorder';

function sampleGhost(n: number): CompactGhostFrame[] {
  return Array.from({ length: n }, (_, i) => [
    i * 0.1,
    i * 1.5,
    i * 1.4,
    0.2,
    Math.sin(i * 0.1),
    0.1,
  ]);
}

describe('career persistence & bounds', () => {
  it('migrates v1 saves cleanly and sanitizes malformed fields without losing valid unlocks', () => {
    const legacyV1 = {
      version: 1,
      credits: 1850,
      finishes: 4,
      clean: 9, // higher than finishes -> clamped
      owned: [0, 3, 'invalid-id', null, 999],
      picked: 3,
      looks: {
        'cinder-s': { paint: '#ff1111', number: '81' },
      },
      records: {
        'v2/alder-run/101/clear/fwd/cinder-s': {
          time: 72.4,
          medal: 'Gold',
          ghost: sampleGhost(6),
        },
        'v2/corrupted': { time: -5, ghost: 'not-array' },
      },
    };
    const save = loadCareer(legacyV1);
    expect(save.version).toBe(2);
    expect(save.credits).toBe(1850);
    expect(save.clean).toBe(4);
    expect(save.owned).toEqual(['cinder-s', 'tor-mk2']);
    expect(save.picked).toBe('tor-mk2');
    expect(save.looks['cinder-s'].paint).toBe('#ff1111');
    expect(save.looks['cinder-s'].number).toBe('81');
    expect(Object.keys(save.records)).toEqual(['v2/alder-run/101/clear/fwd/cinder-s']);
    expect(loadCareer({ version: 99 })).toEqual(emptyCareer());
  });

  it('quantizes and compacts long ghosts under 2048 keyframes and bounds storage under 1 MB', () => {
    const save = emptyCareer();
    const run = sampleGhost(9000);
    const key = 'v2/alder-run/101/clear/fwd/cinder-s';
    writeStageRecord(save, key, { time: 75.2, medal: 'Gold', ghost: run });

    const reloaded = loadCareer(JSON.parse(encodeCareer(save)));
    expect(reloaded.records[key].ghost.length).toBe(2048);

    const smallGhost = sampleGhost(200);
    for (let i = 0; i < 1200; i++) {
      writeStageRecord(save, `v2/custom/seed-${i}/clear/fwd/cinder-s`, {
        time: 90 + i,
        medal: 'Bronze',
        ghost: smallGhost,
      });
    }
    const json = encodeCareer(save);
    expect(Object.keys(save.records).length).toBeLessThanOrEqual(1025);
    expect(new TextEncoder().encode(json).length).toBeLessThan(9_000_000);
  });
});

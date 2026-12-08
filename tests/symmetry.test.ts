import { describe, expect, it } from 'vitest';
import { allUpDirs, symmetryGroup, upDirFor } from '../src/render/dice';
import { DICE } from '../src/core/data';

describe('physics face relabelling', () => {
  it('has the right number of shape symmetries', () => {
    expect(symmetryGroup(0).length).toBe(2);
    expect(symmetryGroup(1).length).toBe(12);
    expect(symmetryGroup(2).length).toBe(24);
  });

  it('can show any decided face on whichever side lands up', () => {
    for (let tier = 0; tier <= 2; tier++) {
      for (const face of DICE[tier].faces) {
        const want = upDirFor(tier, face);
        for (const landed of allUpDirs(tier)) {
          const best = Math.max(...symmetryGroup(tier).map((g) => want.clone().applyQuaternion(g).dot(landed)));
          expect(best).toBeGreaterThan(0.999);
        }
      }
    }
  });
});

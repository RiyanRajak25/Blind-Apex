import type { RoadData } from './roadQuery';
import type { Pacenote } from '../pacenotes/generator';

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateGeneratedStage(road: RoadData, notes: Pacenote[]): ValidationResult {
  if (road.N < 20) return { valid: false, reason: 'Too few centerline stations' };
  let minPairDist = Infinity;

  for (let i = 0; i < road.N; i++) {
    const x = road.xs[i];
    const y = road.ys[i];
    const z = road.zs[i];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return { valid: false, reason: `Non-finite coordinate at station ${i}` };
    }
    if (Math.abs(road.sl[i]) > 0.16) {
      return { valid: false, reason: `Slope exceeds bound at station ${i}: ${road.sl[i]}` };
    }
    if (i > 0) {
      const dsStep = Math.hypot(x - road.xs[i - 1], z - road.zs[i - 1]);
      if (dsStep < road.ds * 0.9 || dsStep > road.ds * 1.1) {
        return { valid: false, reason: `Arc step irregularity at station ${i}: ${dsStep}` };
      }
    }
  }

  // Verify no segments separated by >= 155 m cross or overlap (< 16 m allows clean mountain switchbacks)
  for (let i = 0; i < road.N; i += 3) {
    for (let j = i + 80; j < road.N; j += 3) {
      const d = Math.hypot(road.xs[i] - road.xs[j], road.zs[i] - road.zs[j]);
      if (d < minPairDist) minPairDist = d;
      if (d < 16) {
        return { valid: false, reason: `Road self-proximity violation (${d.toFixed(1)} m) between ${i * road.ds}m and ${j * road.ds}m` };
      }
    }
  }

  // Verify corner note directions agree with centerline signed curvature
  for (const n of notes) {
    if (n.kind !== 'corner') continue;
    const midIdx = Math.min(road.N - 1, Math.max(0, Math.round(((n.s + n.e) * 0.5) / road.ds)));
    const k = road.ks[midIdx];
    const expectDir = k > 0 ? 1 : -1;
    if (Math.abs(k) > 0.002 && n.dir !== expectDir) {
      return { valid: false, reason: `Note direction mismatch at s=${n.s}m` };
    }
  }

  if (!notes.length || notes[notes.length - 1].kind !== 'finish') {
    return { valid: false, reason: 'Finish note missing' };
  }

  return { valid: true };
}

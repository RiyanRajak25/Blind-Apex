import { clamp } from '../core/math';

export interface DamageProfile {
  /** Fraction of peak power remaining (0.58..1.0) */
  powerScale: number;
  /** Slight alignment pull (-0.06..0.06 rad) when damaged */
  steerPull: number;
  /** Grip penalty scale (0.82..1.0) */
  gripScale: number;
}

export function evaluateDamageEffects(damageFrac: number): DamageProfile {
  const d = clamp(damageFrac, 0, 1);
  return {
    powerScale: 1 - d * 0.36,
    steerPull: d > 0.35 ? (d - 0.35) * 0.065 : 0,
    gripScale: 1 - d * 0.14,
  };
}

export function applyCollisionDamage(current: number, delta: number): number {
  return clamp(current + Math.max(0, delta), 0, 1);
}

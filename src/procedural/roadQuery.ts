import { clamp, cubicHermite, HALF_ROAD, lerp, wrapAngle } from '../core/math';
import type { Surface } from '../core/state';
import type { RoadLookData } from './surfaceMap';

export interface RoadSample {
  /** Station float index */
  f: number;
  /** Arc distance s in meters */
  s: number;
  /** Centerline X */
  x: number;
  /** Centerline Y */
  y: number;
  /** Centerline Z */
  z: number;
  /** Unit forward X */
  fx: number;
  /** Unit forward Z */
  fz: number;
  /** Heading in radians (atan2(fz, fx)) */
  heading: number;
  /** Signed lateral offset from centerline (left -, right +) */
  d: number;
  /** Euclidean distance to nearest centerline segment */
  dist: number;
  /** Local gravel half-width on car's side */
  e: number;
  /** Left half-width */
  eL: number;
  /** Right half-width */
  eR: number;
  /** Longitudinal grade dy/ds */
  slope: number;
  /** Superelevation bank slope dy/d_lat */
  bank: number;
  /** Exact surface Y at (s, d) including road bank */
  surfaceY: number;
  /** Curvature kappa (1/R, positive right turn) */
  curvature: number;
  /** Surface type */
  surface: Surface;
  /** Roughness 0..1 */
  rough: number;
  /** Nearest station index hint */
  hint: number;
}

export interface RoadData {
  ds: number;
  N: number;
  startS: number;
  finishS: number;
  length: number;
  meanY: number;
  baseSurface: Surface;
  banked: boolean;
  xs: Float32Array;
  ys: Float32Array;
  zs: Float32Array;
  sl: Float32Array;
  ks: Float32Array;
  hs: Float32Array;
  eL: Float32Array;
  eR: Float32Array;
  bk: Float32Array;
  nar: Float32Array | null;
  look: RoadLookData;
  jumps: { s: number; e: number }[];
  crests: { s: number; e: number }[];
  puddles: { s: number; lat: number; radius: number; el: number; a1: number; a2: number }[];
}

export function bankAt(road: RoadData, i: number, t: number): number {
  const b0 = road.bk[i];
  const b1 = road.bk[Math.min(road.N - 1, i + 1)];
  return lerp(b0, b1, t);
}

export function roadCenterAt(road: RoadData, s: number): {
  x: number;
  y: number;
  z: number;
  h: number;
  fx: number;
  fz: number;
  k: number;
  slope: number;
  bank: number;
  eL: number;
  eR: number;
} {
  const maxS = (road.N - 1) * road.ds;
  const sc = clamp(s, 0, maxS - 0.001);
  const f = sc / road.ds;
  const i = clamp(Math.floor(f), 0, road.N - 2);
  const t = f - i;
  const x = lerp(road.xs[i], road.xs[i + 1], t);
  const z = lerp(road.zs[i], road.zs[i + 1], t);
  const y = cubicHermite(road.ys[i], road.sl[i], road.ys[i + 1], road.sl[i + 1], t, road.ds);
  const fx0 = road.xs[i + 1] - road.xs[i];
  const fz0 = road.zs[i + 1] - road.zs[i];
  const l0 = Math.hypot(fx0, fz0) || 1;
  const i1 = Math.min(road.N - 2, i + 1);
  const fx1 = road.xs[i1 + 1] - road.xs[i1];
  const fz1 = road.zs[i1 + 1] - road.zs[i1];
  const l1 = Math.hypot(fx1, fz1) || 1;
  let fx = lerp(fx0 / l0, fx1 / l1, t);
  let fz = lerp(fz0 / l0, fz1 / l1, t);
  const fl = Math.hypot(fx, fz) || 1;
  fx /= fl;
  fz /= fl;
  const h = Math.atan2(fz, fx);
  const k = lerp(road.ks[i], road.ks[i + 1], t);
  const slope = lerp(road.sl[i], road.sl[i + 1], t);
  const bank = bankAt(road, i, t);
  const eL = road.eL[i] + (road.eL[i + 1] - road.eL[i]) * t;
  const eR = road.eR[i] + (road.eR[i + 1] - road.eR[i]) * t;
  return { x, y, z, h, fx, fz, k, slope, bank, eL, eR };
}

export class RoadQuery {
  private readonly cellSize = 32;
  private readonly buckets = new Map<number, number[]>();

  constructor(readonly road: RoadData) {
    for (let i = 0; i < road.N - 1; i++) {
      const mx = (road.xs[i] + road.xs[i + 1]) * 0.5;
      const mz = (road.zs[i] + road.zs[i + 1]) * 0.5;
      const key = this.key(Math.floor(mx / this.cellSize), Math.floor(mz / this.cellSize));
      let arr = this.buckets.get(key);
      if (!arr) {
        arr = [];
        this.buckets.set(key, arr);
      }
      arr.push(i);
    }
  }

  private key(cx: number, cz: number): number {
    return (cx + 8192) * 16384 + (cz + 8192);
  }

  /** Project point onto segment [i -> i+1] */
  private projectSeg(x: number, z: number, i: number): { d2: number; t: number; d: number } {
    const ax = this.road.xs[i];
    const az = this.road.zs[i];
    const vx = this.road.xs[i + 1] - ax;
    const vz = this.road.zs[i + 1] - az;
    const len2 = vx * vx + vz * vz || 1;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / len2, 0, 1);
    const px = ax + vx * t;
    const pz = az + vz * t;
    const dx = x - px;
    const dz = z - pz;
    const l = Math.sqrt(len2);
    // Right-hand side perpendicular = (-fz, +fx)
    const d = (dx * (-vz / l)) + (dz * (vx / l));
    return { d2: dx * dx + dz * dz, t, d };
  }

  global(x: number, z: number, cellRadius = 2): RoadSample | null {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    let bestD2 = Infinity;
    let bestI = -1;
    let bestT = 0;
    let bestD = 0;
    for (let a = -cellRadius; a <= cellRadius; a++) {
      for (let b = -cellRadius; b <= cellRadius; b++) {
        const list = this.buckets.get(this.key(cx + a, cz + b));
        if (!list) continue;
        for (const i of list) {
          const r = this.projectSeg(x, z, i);
          if (r.d2 < bestD2) {
            bestD2 = r.d2;
            bestI = i;
            bestT = r.t;
            bestD = r.d;
          }
        }
      }
    }
    if (bestI < 0) return null;
    return this.buildSample(bestI, bestT, bestD, Math.sqrt(bestD2));
  }

  refine(x: number, z: number, hint: number, span = 18): RoadSample {
    const lo = Math.max(0, hint - span);
    const hi = Math.min(this.road.N - 2, hint + span);
    let bestD2 = Infinity;
    let bestI = clamp(hint, 0, this.road.N - 2);
    let bestT = 0;
    let bestD = 0;
    for (let i = lo; i <= hi; i++) {
      const r = this.projectSeg(x, z, i);
      if (r.d2 < bestD2) {
        bestD2 = r.d2;
        bestI = i;
        bestT = r.t;
        bestD = r.d;
      }
    }
    // Fallback global if player flew way off segment window
    if (bestD2 > 45 * 45) {
      const g = this.global(x, z, 3);
      if (g && g.dist * g.dist < bestD2) return g;
    }
    return this.buildSample(bestI, bestT, bestD, Math.sqrt(bestD2));
  }

  private buildSample(i: number, t: number, d: number, dist: number): RoadSample {
    const rd = this.road;
    const f = i + t;
    const s = f * rd.ds;
    const c = roadCenterAt(rd, s);
    const eL = HALF_ROAD * c.eL;
    const eR = HALF_ROAD * c.eR;
    const e = d < 0 ? eL : eR;
    const bankY = rd.banked ? c.bank * clamp(d, -eL - 0.5, eR + 0.5) : 0;
    const rough = lerp(rd.look.rough[i], rd.look.rough[Math.min(rd.N - 1, i + 1)], t);
    return {
      f,
      s,
      x: c.x,
      y: c.y,
      z: c.z,
      fx: c.fx,
      fz: c.fz,
      heading: wrapAngle(c.h),
      d,
      dist,
      e,
      eL,
      eR,
      slope: c.slope,
      bank: rd.banked ? c.bank : 0,
      surfaceY: c.y + bankY,
      curvature: c.k,
      surface: rd.baseSurface,
      rough,
      hint: i,
    };
  }
}

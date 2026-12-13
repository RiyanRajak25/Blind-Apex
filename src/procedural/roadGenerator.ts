import {
  clamp,
  fbm2,
  HALF_ROAD,
  hashSeed,
  lerp,
  makeNoise2,
  mulberry32,
  smoothstep,
  TAU,
} from '../core/math';
import type { StageConfig } from '../config/stages';
import { buildRoadLook, type RoadLookData } from './surfaceMap';
import type { RoadData } from './roadQuery';

export const DS = 2; // 2 meters per centerline station
export const GRADE_RADII = [10, 16, 24, 36, 54, 82, 125] as const;

const SWEEP_MIN = [120, 82, 62, 44, 30, 20, 14];
const SWEEP_MAX = [175, 132, 108, 86, 66, 50, 38];

export function generateRoadData(stage: StageConfig, seedOverride?: string): RoadData {
  const seed = hashSeed(seedOverride ?? stage.seed);
  const rand = mulberry32(seed);
  const elevNoise = makeNoise2(seed ^ 0x9e3779b9);

  const startS = 54;
  const finishS = startS + stage.length;
  const totalLen = finishS + 110;
  const N = Math.ceil(totalLen / DS) + 1;

  const xs = new Float32Array(N);
  const zs = new Float32Array(N);
  const ks = new Float32Array(N);
  const hs = new Float32Array(N);

  // Build spatial hash for 34 m self-intersection guard
  const CELL = 36;
  const spatial = new Map<number, number[]>();
  const sKey = (x: number, z: number) =>
    (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(z / CELL) + 4096);
  const pushCell = (idx: number, x: number, z: number) => {
    const k = sKey(x, z);
    let arr = spatial.get(k);
    if (!arr) {
      arr = [];
      spatial.set(k, arr);
    }
    arr.push(idx);
  };
  const checkClearance = (idx: number, x: number, z: number): boolean => {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const list = spatial.get((cx + a + 4096) * 8192 + (cz + b + 4096));
        if (!list) continue;
        for (const other of list) {
          if (Math.abs(idx - other) * DS < 155) continue;
          const d = Math.hypot(x - xs[other], z - zs[other]);
          if (d < 34) return false;
        }
      }
    }
    return true;
  };

  // Curvature plan along stations: 0 at start, smooth clothoids & compound corners
  let pos = Math.round((startS + 45) / DS);
  let lastDir = rand() < 0.5 ? 1 : -1;

  const mixWeights: Record<StageConfig['mix'], number[]> = {
    flowing: [0.02, 0.06, 0.14, 0.24, 0.28, 0.18, 0.08],
    mixed: [0.08, 0.12, 0.18, 0.24, 0.20, 0.12, 0.06],
    technical: [0.16, 0.22, 0.24, 0.20, 0.11, 0.05, 0.02],
    hairpins: [0.30, 0.24, 0.20, 0.14, 0.08, 0.03, 0.01],
  };
  const weights = mixWeights[stage.mix] ?? mixWeights.mixed;
  const pickGrade = (): number => {
    let r = rand();
    for (let g = 0; g < weights.length; g++) {
      r -= weights[g];
      if (r <= 0) return g;
    }
    return 3;
  };

  // Simulate forward while generating corner plan & dynamically flipping if approaching self-intersection
  let x = 0;
  let z = 0;
  let h = 0; // Starts heading +X (east)

  const stepIntegrate = (startIdx: number, endIdx: number, curvatureFn: (idx: number) => number, dryRun: boolean) => {
    let lx = x;
    let lz = z;
    let lh = h;
    for (let i = startIdx; i < endIdx && i < N; i++) {
      const k = curvatureFn(i);
      if (!dryRun) {
        xs[i] = lx;
        zs[i] = lz;
        hs[i] = lh;
        ks[i] = k;
        pushCell(i, lx, lz);
      }
      const nextH = lh + k * DS;
      const midH = lh + k * DS * 0.5;
      lx += Math.cos(midH) * DS;
      lz += Math.sin(midH) * DS;
      lh = nextH;
      if (dryRun && !checkClearance(i, lx, lz)) return false;
    }
    if (!dryRun) {
      x = lx;
      z = lz;
      h = lh;
    }
    return true;
  };

  // Straight lead-in
  stepIntegrate(0, pos, () => 0, false);

  const finishIdx = Math.round((finishS - 35) / DS);
  while (pos < finishIdx) {
    const grade = pickGrade();
    const radius = GRADE_RADII[grade] * (0.93 + rand() * 0.14);
    const maxAllowedH = 1.24; // keeps road sweeping +/-71 deg max so switchbacks zig-zag without looping back

    // Choose turn direction leaning toward opposite side when near heading envelope
    const hWrap = Math.atan2(Math.sin(h), Math.cos(h));
    let dir: number;
    if (hWrap > 0.35) dir = -1;
    else if (hWrap < -0.35) dir = 1;
    else dir = rand() < 0.5 ? -1 : 1;

    const rawSweepRad = (lerp(SWEEP_MIN[grade], SWEEP_MAX[grade], rand()) * Math.PI) / 180;
    const headroom = dir > 0 ? maxAllowedH - hWrap : hWrap + maxAllowedH;
    const sweepRad = Math.max(0.22, Math.min(rawSweepRad, headroom));
    const arcLen = sweepRad * radius;
    const rampMeters = clamp(lerp(10, 22, grade / 6), 8, arcLen * 0.35);
    const rampSt = Math.max(3, Math.round(rampMeters / DS));
    const coreSt = Math.max(3, Math.round((arcLen - rampMeters) / DS));
    const totalSt = rampSt * 2 + coreSt;

    // Optional compound tighten/open inside turn
    const hasSecond = rand() < (stage.mix === 'technical' ? 0.3 : 0.18) && pos + totalSt + 24 < finishIdx;
    const grade2 = hasSecond
      ? clamp(grade + (rand() < 0.55 ? -1 : 1), 0, 6)
      : grade;
    const r2 = GRADE_RADII[grade2];
    const k1 = 1 / radius;
    const k2 = hasSecond ? 1 / r2 : k1;
    const cornerEnd = Math.min(finishIdx, pos + totalSt);

    const makeFn = (d: number) => (i: number): number => {
      const local = i - pos;
      const len = cornerEnd - pos;
      if (local < rampSt) return d * k1 * (local / rampSt);
      if (local > len - rampSt) {
        const out = (len - local) / rampSt;
        return d * k2 * clamp(out, 0, 1);
      }
      if (!hasSecond) return d * k1;
      const midT = smoothstep(rampSt + coreSt * 0.35, rampSt + coreSt * 0.72, local);
      return d * lerp(k1, k2, midT);
    };

    // Check clearance & exact integral envelope
    const probeEnd = Math.min(N - 1, cornerEnd + 40);
    let chosenFn = makeFn(dir);
    if (!stepIntegrate(pos, probeEnd, (i) => (i < cornerEnd ? chosenFn(i) : 0), true)) {
      chosenFn = () => 0;
    }

    stepIntegrate(pos, cornerEnd, chosenFn, false);
    pos = cornerEnd;

    // Straight following corner
    const straightMin = stage.mix === 'hairpins' ? 28 : stage.mix === 'technical' ? 32 : 44;
    const straightMax = stage.mix === 'flowing' ? 145 : stage.mix === 'hairpins' ? 78 : 110;
    const straightLen = lerp(straightMin, straightMax, Math.pow(rand(), 1.35));
    const straightSt = Math.max(10, Math.round(straightLen / DS));
    const straightEnd = Math.min(finishIdx, pos + straightSt);
    stepIntegrate(pos, straightEnd, () => 0, false);
    pos = straightEnd;
  }

  // Final run-out beyond finish
  if (pos < N) {
    stepIntegrate(pos, N, () => 0, false);
  }
  void lastDir;
  void checkClearance;

  // Elevation profile: terrain hills + summit mountain pass climb + smooth Hermite slopes
  const ys = new Float32Array(N);
  const sl = new Float32Array(N);
  const eL = new Float32Array(N);
  const eR = new Float32Array(N);
  const bk = new Float32Array(N);
  const nar = stage.narrowFactor > 0 ? new Float32Array(N) : null;

  const summitHeight = stage.summit ? 115 : stage.banked ? 88 : 0;
  const ampY = 22 * stage.elevation;

  for (let i = 0; i < N; i++) {
    const s = i * DS;
    const prog = clamp((s - startS) / stage.length, 0, 1);
    const startRamp = smoothstep(startS - 20, startS + 140, s);
    let baseH =
      startRamp *
      ampY *
      (fbm2(elevNoise, xs[i] * 0.0038 + 3.1, zs[i] * 0.0038 + 7.4, 3) + 0.15);

    if (summitHeight > 0) {
      // Smooth climb peaking near 55% of stage and descending
      const summitCurve = Math.sin(clamp(prog, 0, 1) * Math.PI);
      const ridgeProfile = Math.pow(Math.max(0, summitCurve), 1.15) * summitHeight;
      baseH += ridgeProfile;
    }
    ys[i] = baseH;
  }

  // Smooth elevation slightly to eliminate high-frequency harshness, then inject smooth Gaussian jump ramps
  const ysSmooth = ys.slice();
  for (let pass = 0; pass < 3; pass++) {
    const src = ysSmooth.slice();
    for (let i = 2; i < N - 2; i++) {
      ysSmooth[i] = src[i - 2] * 0.1 + src[i - 1] * 0.22 + src[i] * 0.36 + src[i + 1] * 0.22 + src[i + 2] * 0.1;
    }
  }
  ys.set(ysSmooth);

  // Sculpt Gaussian jump ramps on straight sections
  const jumps: { s: number; e: number }[] = [];
  for (let s = startS + 260; s < finishS - 240; s += 380 + rand() * 340) {
    const ci = Math.round(s / DS);
    let maxK = 0;
    for (let j = Math.max(0, ci - 18); j <= Math.min(N - 1, ci + 18); j++) {
      maxK = Math.max(maxK, Math.abs(ks[j]));
    }
    if (maxK > 0.014) continue;
    const amp = 0.85 + rand() * 0.55;
    const sigma = 8.5 + rand() * 2.5;
    for (let j = Math.max(0, ci - 22); j <= Math.min(N - 1, ci + 22); j++) {
      const dist = (j - ci) * DS;
      ys[j] += amp * Math.exp(-(dist * dist) / (2 * sigma * sigma));
    }
    jumps.push({ s: s - 12, e: s + 8 });
  }

  // Compute longitudinal slopes (capped to <= 0.15 for realistic drivability)
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(N - 1, i + 1);
    sl[i] = clamp((ys[b] - ys[a]) / ((b - a) * DS || DS), -0.15, 0.15);
  }

  // Detect sharp local crests where second derivative d²y/ds² < -0.0034
  const crests: { s: number; e: number }[] = [];
  for (let i = 8; i < N - 12; i++) {
    const s = i * DS;
    if (s < startS + 40 || s > finishS - 40) continue;
    const nearJump = jumps.some((jmp) => Math.abs(s - (jmp.s + jmp.e) * 0.5) < 28);
    if (nearJump) continue;
    const d2 = (sl[Math.min(N - 1, i + 4)] - sl[Math.max(0, i - 4)]) / (8 * DS);
    if (d2 < -0.0034 && (!crests.length || s - crests[crests.length - 1].e > 45)) {
      crests.push({ s: s - 10, e: s + 10 });
    }
  }

  // Road widths, edge wander, narrowing stretches, and smooth banking
  const nEdge = makeNoise2(seed ^ 0x51a9);
  for (let i = 0; i < N; i++) {
    const s = i * DS;
    const narrow = stage.narrowFactor > 0
      ? stage.narrowFactor * smoothstep(0.15, 0.7, nEdge(s * 0.008, 2.5)) * 0.24
      : 0;
    if (nar) nar[i] = narrow;
    const baseScale = stage.widthScale * (1 - narrow);
    eL[i] = clamp(baseScale + 0.09 * nEdge(s * 0.055, 11.1), 0.72, 1.35);
    eR[i] = clamp(baseScale + 0.09 * nEdge(s * 0.055, 29.7), 0.72, 1.35);

    if (stage.banked) {
      // Outside corner goes higher on curves: if turning right (ks > 0), left edge (-d) gets +height -> bank = dy/d < 0
      const targetBank = clamp(-ks[i] * 2.1, -0.135, 0.135);
      bk[i] = targetBank;
    }
  }

  if (stage.banked) {
    const bkS = bk.slice();
    for (let pass = 0; pass < 4; pass++) {
      const src = bkS.slice();
      for (let i = 2; i < N - 2; i++) {
        bkS[i] = (src[i - 2] + src[i - 1] * 2 + src[i] * 4 + src[i + 1] * 2 + src[i + 2]) / 10;
      }
    }
    bk.set(bkS);
  }

  // Mean Y
  let sumY = 0;
  for (let i = 0; i < N; i++) sumY += ys[i];
  const meanY = sumY / N;

  // Handle Reverse stage orientation cleanly along exact mirrored centerline!
  if (stage.reverse) {
    const rXs = new Float32Array(N);
    const rZs = new Float32Array(N);
    const rYs = new Float32Array(N);
    const rSl = new Float32Array(N);
    const rKs = new Float32Array(N);
    const rHs = new Float32Array(N);
    const rEL = new Float32Array(N);
    const rER = new Float32Array(N);
    const rBk = new Float32Array(N);
    const rNar = nar ? new Float32Array(N) : null;

    for (let i = 0; i < N; i++) {
      const j = N - 1 - i;
      rXs[i] = xs[j];
      rZs[i] = zs[j];
      rYs[i] = ys[j];
      rSl[i] = -sl[j];
      rKs[i] = -ks[j];
      rHs[i] = hs[j] + Math.PI;
      // Swapping forward direction swaps left <-> right edges and bank polarity
      rEL[i] = eR[j];
      rER[i] = eL[j];
      rBk[i] = -bk[j];
      if (rNar && nar) rNar[i] = nar[j];
    }
    xs.set(rXs);
    zs.set(rZs);
    ys.set(rYs);
    sl.set(rSl);
    ks.set(rKs);
    hs.set(rHs);
    eL.set(rEL);
    eR.set(rER);
    bk.set(rBk);
    if (nar && rNar) nar.set(rNar);

    const revStartS = totalLen - finishS;
    const revFinishS = totalLen - startS;
    const revJumps = jumps
      .map((jmp) => ({ s: totalLen - jmp.e, e: totalLen - jmp.s }))
      .reverse();
    const revCrests = crests
      .map((cr) => ({ s: totalLen - cr.e, e: totalLen - cr.s }))
      .reverse();
    const look = buildRoadLook(N, DS, seed ^ 0xf00d, ks, eL, eR, stage);
    const puddles = seedPuddles(seed, revStartS, revFinishS, eL, eR, look, stage);
    return {
      ds: DS,
      N,
      startS: revStartS,
      finishS: revFinishS,
      length: stage.length,
      meanY,
      baseSurface: stage.surface,
      banked: !!stage.banked,
      xs,
      ys,
      zs,
      sl,
      ks,
      hs,
      eL,
      eR,
      bk,
      nar,
      look,
      jumps: revJumps,
      crests: revCrests,
      puddles,
    };
  }

  const look = buildRoadLook(N, DS, seed, ks, eL, eR, stage);
  const puddles = seedPuddles(seed, startS, finishS, eL, eR, look, stage);

  return {
    ds: DS,
    N,
    startS,
    finishS,
    length: stage.length,
    meanY,
    baseSurface: stage.surface,
    banked: !!stage.banked,
    xs,
    ys,
    zs,
    sl,
    ks,
    hs,
    eL,
    eR,
    bk,
    nar,
    look,
    jumps,
    crests,
    puddles,
  };
}

function seedPuddles(
  seed: number,
  startS: number,
  finishS: number,
  eL: Float32Array,
  eR: Float32Array,
  look: RoadLookData,
  stage: StageConfig,
) {
  const pr = mulberry32(seed ^ 0x3d17);
  const isWet = stage.weather === 'rain' || stage.weather === 'heavy rain';
  const puddles: RoadData['puddles'] = [];
  for (let s = startS - 20; s < finishS + 20; s += 16 + pr() * 38) {
    if (pr() > (isWet ? 0.78 : 0.42)) continue;
    const f = clamp(Math.round(s / DS), 0, look.w.length - 1);
    const w = look.w[f];
    const minE = Math.min(eL[f], eR[f]) * HALF_ROAD;
    const lat = pr() < 0.72
      ? w + (pr() < 0.5 ? -1 : 1) * (0.9 + (pr() - 0.5) * 0.28)
      : (pr() - 0.5) * 2 * (minE - 1.0);
    puddles.push({
      s,
      lat,
      radius: 0.48 + pr() * 0.85,
      el: 0.55 + pr() * 0.35,
      a1: pr() * TAU,
      a2: pr() * TAU,
    });
  }
  return puddles;
}

import { clamp, HALF_ROAD, lerp, makeNoise2, smoothstep } from '../core/math';
import type { StageConfig } from '../config/stages';

export interface RoadLookData {
  /** Racing line lateral offset w(s) in meters */
  w: Float32Array;
  /** Wheel rut depth factor 0..1 */
  wear: Float32Array;
  /** Left shoulder ridge factor 0..1 */
  crL: Float32Array;
  /** Right shoulder ridge factor 0..1 */
  crR: Float32Array;
  /** Braking washboard intensity 0..1 */
  brk: Float32Array;
  /** Corner-cut mud streak 0..1 */
  cut: Float32Array;
  /** Surface roughness modulation 0..1 */
  rough: Float32Array;
  /** Midline center ridge factor 0..1 */
  mid: Float32Array;
  /** Dirt/gravel blend patch factor 0..1 */
  sf: Float32Array | null;
}

export function buildRoadLook(
  N: number,
  ds: number,
  seed: number,
  ks: Float32Array,
  eL: Float32Array,
  eR: Float32Array,
  cfg: StageConfig,
): RoadLookData {
  const n = makeNoise2(seed * 17 + 11);
  const w = new Float32Array(N);
  const wear = new Float32Array(N);
  const crL = new Float32Array(N);
  const crR = new Float32Array(N);
  const brk = new Float32Array(N);
  const cut = new Float32Array(N);
  const rough = new Float32Array(N);
  const mid = new Float32Array(N);
  const hasPatch = cfg.grove || cfg.summit || cfg.surface === 'dirt';
  const sf = hasPatch ? new Float32Array(N) : null;

  // Smooth curvature window to derive racing line apex drift & braking ripples
  const smoothK = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let acc = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - 6); j <= Math.min(N - 1, i + 6); j++) {
      acc += ks[j];
      cnt++;
    }
    smoothK[i] = acc / cnt;
  }

  for (let i = 0; i < N; i++) {
    const s = i * ds;
    const k = smoothK[i];
    // Toward inside of corner: if k > 0 (turning right toward +d), inside is +d
    const maxW = Math.min(eL[i], eR[i]) * HALF_ROAD * 0.48;
    const rawW = clamp(k * 52, -1, 1) * maxW;
    w[i] = lerp(rawW, 0, cfg.hedged ? 0.25 : 0.05) + 0.14 * n(s * 0.03, 1.7);
    wear[i] = cfg.surface === 'tarmac'
      ? 0.2 + 0.2 * smoothstep(-0.3, 0.5, n(s * 0.02, 5.2))
      : clamp(0.45 + 0.45 * smoothstep(-0.4, 0.5, n(s * 0.025, 4.1)) + Math.abs(k) * 8, 0.2, 1.0);
    crL[i] = cfg.surface === 'tarmac' ? 0.05 : clamp(0.4 + 0.55 * n(s * 0.05, 8.3), 0, 1);
    crR[i] = cfg.surface === 'tarmac' ? 0.05 : clamp(0.4 + 0.55 * n(s * 0.05, 13.7), 0, 1);

    // Check braking zone: approaching high curvature within next 16..42 m
    let futureMaxK = 0;
    for (let f = i + 4; f <= Math.min(N - 1, i + 20); f++) {
      futureMaxK = Math.max(futureMaxK, Math.abs(ks[f]));
    }
    brk[i] = cfg.surface === 'tarmac'
      ? smoothstep(0.03, 0.08, futureMaxK) * 0.45
      : smoothstep(0.022, 0.075, futureMaxK);

    cut[i] = clamp((Math.abs(k) - 0.025) * 18, 0, 1);
    rough[i] = clamp(0.35 + 0.5 * smoothstep(-0.2, 0.6, n(s * 0.04, 21.3)), 0.1, 1.0);
    mid[i] = cfg.surface === 'tarmac' ? 0 : clamp(0.3 + 0.5 * wear[i], 0, 1);
    if (sf) {
      sf[i] = smoothstep(-0.15, 0.45, n(s * 0.015, 33.1));
    }
  }

  return { w, wear, crL, crR, brk, cut, rough, mid, sf };
}

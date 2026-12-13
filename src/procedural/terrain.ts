import { clamp, fbm2, HALF_ROAD, hashSeed, lerp, makeNoise2, smoothstep } from '../core/math';
import type { StageConfig } from '../config/stages';
import { roadCenterAt, RoadQuery, type RoadData } from './roadQuery';
import { DS } from './roadGenerator';

export interface TerrainField {
  heightAt: (x: number, z: number) => number;
  slopeAt: (x: number, z: number) => number;
  cellHeightAt: (x: number, z: number) => number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cellSize: number;
  nx: number;
  nz: number;
  heights: Float32Array;
  edgeDist: Float32Array;
}

export function createTerrainField(
  road: RoadData,
  roadQuery: RoadQuery,
  stage: StageConfig,
): TerrainField {
  const seed = hashSeed(stage.seed);
  const n = makeNoise2(seed * 31 + 7);
  const nRidge = makeNoise2(seed * 53 + 19);

  // Bounding box around road with generous landscape margin
  const MARGIN = 150;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < road.N; i++) {
    if (road.xs[i] < minX) minX = road.xs[i];
    if (road.xs[i] > maxX) maxX = road.xs[i];
    if (road.zs[i] < minZ) minZ = road.zs[i];
    if (road.zs[i] > maxZ) maxZ = road.zs[i];
  }
  minX -= MARGIN;
  maxX += MARGIN;
  minZ -= MARGIN;
  maxZ += MARGIN;

  const cellSize = 6;
  const nx = Math.ceil((maxX - minX) / cellSize) + 1;
  const nz = Math.ceil((maxZ - minZ) / cellSize) + 1;
  const heights = new Float32Array(nx * nz);
  const edgeDist = new Float32Array(nx * nz);

  const valley = !!stage.banked && stage.surface === 'tarmac';
  const mtn = stage.biome === 'mountain' || stage.biome === 'alpine' || !!stage.summit;

  for (let j = 0; j < nz; j++) {
    const z = minZ + j * cellSize;
    for (let i = 0; i < nx; i++) {
      const x = minX + i * cellSize;
      const idx = j * nx + i;
      const q = roadQuery.global(x, z, 3);
      if (q) {
        const roadE = q.e;
        const distOut = Math.max(0, Math.abs(q.d) - roadE);
        edgeDist[idx] = distOut;

        // Terrain undulating relief outside the road corridor
        const rolling = fbm2(n, x * 0.008, z * 0.008, 3);
        const ridge = Math.abs(nRidge(x * 0.005, z * 0.005));
        let offDelta = rolling * (mtn ? 28 : 11) + (mtn ? (1 - ridge) * 18 : 0);

        if (valley) {
          // Crown Pass: carved mountain shelf dropping sharply off outer side, towering cliff inside
          offDelta = q.d > 0 ? -clamp(distOut * 0.45, 0, 22) + rolling * 4 : clamp(distOut * 0.55, 0, 32) + ridge * 10;
        } else if (stage.summit) {
          offDelta = rolling * 18 + ridge * 14 - smoothstep(0, 60, distOut) * 3;
        }

        const kFade = smoothstep(0.6, 18, distOut);
        const target = q.surfaceY - 0.05 + offDelta * kFade;
        heights[idx] = target;
      } else {
        edgeDist[idx] = 140;
        heights[idx] = road.meanY + fbm2(n, x * 0.006, z * 0.006, 3) * (mtn ? 38 : 15);
      }
    }
  }

  const cellHeightAt = (x: number, z: number): number => {
    const fx = clamp((x - minX) / cellSize, 0, nx - 1.001);
    const fz = clamp((z - minZ) / cellSize, 0, nz - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const h00 = heights[j * nx + i];
    const h10 = heights[j * nx + i + 1];
    const h01 = heights[(j + 1) * nx + i];
    const h11 = heights[(j + 1) * nx + i + 1];
    return lerp(lerp(h00, h10, u), lerp(h01, h11, u), v);
  };

  // Exact ground height blending road ribbon surface & grid terrain cleanly
  const heightAt = (x: number, z: number): number => {
    const g = cellHeightAt(x, z);
    const q = roadQuery.global(x, z, 1);
    if (!q) return g;
    const dOut = Math.abs(q.d) - (q.e + 0.4);
    if (dOut <= 0) return q.surfaceY;
    if (dOut >= 2.2) return g;
    return lerp(q.surfaceY, g, smoothstep(0, 2.2, dOut));
  };

  const slopeAt = (x: number, z: number): number => {
    const dx = heightAt(x + 2, z) - heightAt(x - 2, z);
    const dz = heightAt(x, z + 2) - heightAt(x, z - 2);
    return Math.hypot(dx, dz) / 4;
  };

  // Suppress Unused warning on roadCenterAt import by asserting it's clean helper
  void DS;
  void HALF_ROAD;
  void roadCenterAt;

  return {
    heightAt,
    slopeAt,
    cellHeightAt,
    minX,
    maxX,
    minZ,
    maxZ,
    cellSize,
    nx,
    nz,
    heights,
    edgeDist,
  };
}

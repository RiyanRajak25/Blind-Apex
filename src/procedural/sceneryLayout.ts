import { HALF_ROAD, hashSeed, mulberry32, smoothstep, TAU } from '../core/math';
import type { StageConfig } from '../config/stages';
import type { Pacenote } from '../pacenotes/generator';
import { ObstacleHash } from '../physics/collision';
import { DS } from './roadGenerator';
import { roadCenterAt, RoadQuery, type RoadData } from './roadQuery';
import type { TerrainField } from './terrain';

export interface SceneryChunk {
  cx: number;
  cz: number;
  pine: [number, number, number, number, number, number][]; // x,y,z,scale,rotY,shade
  birch: [number, number, number, number, number, number][];
  larch: [number, number, number, number, number, number, number][]; // +autumnTint
  bush: [number, number, number, number, number, number][];
  rock: [number, number, number, number, number, number][];
  giant: [number, number, number, number, number, number][];
  fallen: [number, number, number, number, number, number][];
}

export interface RailRun {
  points: [number, number, number][];
}

export interface StreetLamp {
  x: number;
  y: number;
  z: number;
  rotY: number;
  headX: number;
  headY: number;
  headZ: number;
}

export interface RoadSignPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  kind: 'speed' | 'up' | 'down' | 'bendL' | 'bendR' | 'summit';
  text: string;
  width: number;
  height: number;
}

export interface ChevronPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  flip: boolean;
}

export interface SceneryLayout {
  chunks: SceneryChunk[];
  logs: [number, number, number, number][];
  rails: RailRun[];
  lamps: StreetLamp[];
  signs: RoadSignPlacement[];
  chevrons: ChevronPlacement[];
  hedges: { x: number; y: number; z: number; h: number }[][];
  obsHash: ObstacleHash;
}

export function buildSceneryLayout(
  road: RoadData,
  roadQuery: RoadQuery,
  terrain: TerrainField,
  notes: Pacenote[],
  stage: StageConfig,
): SceneryLayout {
  const seed = hashSeed(stage.seed) ^ 0x51ed;
  const tr = mulberry32(seed);
  const obsHash = new ObstacleHash();

  const CH = 140;
  const chunkMap = new Map<number, SceneryChunk>();
  const getChunk = (i: number): SceneryChunk => {
    const ci = Math.floor((i * DS) / CH);
    let c = chunkMap.get(ci);
    if (!c) {
      c = { cx: 0, cz: 0, pine: [], birch: [], larch: [], bush: [], rock: [], giant: [], fallen: [] };
      chunkMap.set(ci, c);
    }
    return c;
  };

  const N = road.N;
  const dirAt = (i: number): [number, number] => {
    const a = Math.max(0, i - 1);
    const b = Math.min(N - 1, i + 1);
    const fx = road.xs[b] - road.xs[a];
    const fz = road.zs[b] - road.zs[a];
    const l = Math.hypot(fx, fz) || 1;
    return [fx / l, fz / l];
  };

  const spotAt = (i: number, side: number, d: number, along: number): [number, number] => {
    const [fx, fz] = dirAt(i);
    return [road.xs[i] - fz * side * d + fx * along, road.zs[i] + fx * side * d + fz * along];
  };

  const clearAt = (s: number) =>
    Math.abs(s - road.startS) < 14 || Math.abs(s - road.finishS) < 14;

  const isValleyTarmac = !!stage.banked && stage.surface === 'tarmac';
  const isGrove = !!stage.grove;
  const isHedge = !!stage.hedged;
  const isSummit = !!stage.summit;
  const isMtn = stage.biome === 'mountain' || stage.biome === 'alpine' || isSummit;

  // Giant Redwoods (Titan Grove)
  if (isGrove) {
    for (let s = road.startS + 320; s < road.finishS - 140; s += 460 + tr() * 240) {
      const i = Math.round(s / DS);
      const nearCorner = notes.some((n) => n.kind === 'corner' && s > n.s - 28 && s < n.e + 28);
      if (nearCorner) continue;
      for (const side of [-1, 1]) {
        const sc = 0.92 + tr() * 0.2;
        const r = 1.15 * sc;
        const [px, pz] = spotAt(i, side, HALF_ROAD + 1.3 + r, (tr() - 0.5) * 3);
        const q = roadQuery.global(px, pz, 1);
        if (q && q.dist < q.e + 1.1) continue;
        const y = terrain.heightAt(px, pz) - 0.3;
        getChunk(i).giant.push([px, y, pz, sc, tr() * TAU, 0.85 + tr() * 0.3]);
        obsHash.add({ x: px, z: pz, r: r + 0.08, kind: 'giant' });
      }
    }
    for (let s = road.startS + 220; s < road.finishS - 120; s += 420 + tr() * 260) {
      const i = Math.round(s / DS);
      const side = tr() < 0.5 ? -1 : 1;
      const sc = 0.65 + tr() * 0.25;
      const [px, pz] = spotAt(i, side, HALF_ROAD + 6.5 + tr() * 7, 0);
      if (terrain.slopeAt(px, pz) > 0.45) continue;
      const [fx, fz] = dirAt(i);
      const h = Math.atan2(fz, fx) + (tr() - 0.5) * 0.45;
      getChunk(i).fallen.push([px, terrain.heightAt(px, pz) + 0.55 * sc, pz, sc, -h, 0.9]);
      obsHash.add({ x: px, z: pz, r: 0.9 * sc, kind: 'rock' });
    }
  }

  // Main Forest, Hedged Corridors, Mountain Larches, Bushes & Boulders
  const maxAlt = (() => {
    let hi = -1e9;
    for (let i = 0; i < N; i++) hi = Math.max(hi, road.ys[i]);
    return Math.max(20, hi - road.ys[0]);
  })();

  for (let i = 0; i < N; i += 2) {
    const chk = getChunk(i);
    const s = i * DS;
    const clear = clearAt(s);
    const nar = road.nar ? road.nar[i] * 1.4 : 0;

    for (const side of [-1, 1]) {
      const count = isHedge ? (tr() < 0.05 ? 1 : 0) : isValleyTarmac ? 4 : isGrove ? 2 : 3;
      for (let k = 0; k < count; k++) {
        const d = isHedge
          ? HALF_ROAD + 12 + tr() * 48
          : isValleyTarmac
            ? HALF_ROAD + 3.4 + Math.pow(tr(), 1.8) * 44
            : HALF_ROAD + (isGrove ? 5.2 : 2.6) + Math.pow(tr(), 1.65) * 48 - nar;
        if (clear && d < HALF_ROAD + 7) continue;
        const [px, pz] = spotAt(i, side, d, (tr() - 0.5) * 4.5);
        const q = roadQuery.global(px, pz, 1);
        if (q && q.dist < q.e + (isValleyTarmac ? 2.8 : 2.1)) continue;
        const slp = terrain.slopeAt(px, pz);
        if (slp > 0.92 || (isMtn && !isSummit && slp > 0.65 && tr() < 0.7)) continue;

        const y = terrain.heightAt(px, pz) - 0.25;
        const altFrac = (y - road.ys[0]) / maxAlt;
        if (isSummit && (altFrac > 0.86 || (altFrac > 0.58 && tr() < smoothstep(0.58, 0.86, altFrac)))) {
          continue;
        }

        const sc = 0.78 + tr() * 0.68;
        const shade = 0.82 + tr() * 0.34;
        const birch = !isMtn && !isGrove && tr() < (isHedge ? 0.55 : 0.16);
        if (isSummit && tr() < 0.12 + 0.8 * smoothstep(0.25, 0.72, altFrac)) {
          chk.larch.push([px, y, pz, sc, tr() * TAU, shade, 0.5 + 0.5 * tr()]);
        } else if (birch) {
          chk.birch.push([px, y, pz, sc, tr() * TAU, shade]);
        } else {
          chk.pine.push([px, y, pz, sc, tr() * TAU, shade]);
        }
        obsHash.add({ x: px, z: pz, r: 0.28 * sc, kind: 'tree' });
      }

      if (!isHedge && i % 4 === 0 && tr() < 0.72 && !clear) {
        const d = HALF_ROAD + 2.1 + Math.pow(tr(), 1.3) * 16 - nar;
        const [px, pz] = spotAt(i, side, d, (tr() - 0.5) * 5);
        const q = roadQuery.global(px, pz, 1);
        if (!(q && q.dist < q.e + 1.5)) {
          chk.bush.push([px, terrain.heightAt(px, pz) - 0.1, pz, 0.5 + tr() * 0.75, tr() * TAU, 0.8 + tr() * 0.35]);
        }
      }

      if (i % 6 === 0 && tr() < (isSummit ? 0.55 : 0.32)) {
        const d = HALF_ROAD + 2.8 + tr() * 14;
        const [px, pz] = spotAt(i, side, d, (tr() - 0.5) * 5);
        const q = roadQuery.global(px, pz, 1);
        if (!(q && q.dist < q.e + 1.6)) {
          const sc = isSummit ? 0.4 + Math.pow(tr(), 2) * 1.4 : 0.2 + tr() * 0.45;
          chk.rock.push([px, terrain.heightAt(px, pz) - 0.08 * sc, pz, sc, tr() * TAU, 0.8 + tr() * 0.35]);
          if (sc > 0.45 && q && q.dist < q.e + 6) {
            obsHash.add({ x: px, z: pz, r: 0.7 * sc, kind: 'rock' });
          }
        }
      }
    }
  }

  // Timber log stacks
  const logs: [number, number, number, number][] = [];
  for (let s = road.startS + 200; !isMtn && !isHedge && s < road.finishS - 80; s += 380 + tr() * 140) {
    const i = Math.round(s / DS);
    const side = tr() < 0.5 ? -1 : 1;
    const [fx, fz] = dirAt(i);
    const [px, pz] = spotAt(i, side, HALF_ROAD + 3.2, 0);
    const q = roadQuery.global(px, pz, 1);
    if (q && q.dist < q.e + 2.5) continue;
    const y = terrain.heightAt(px, pz);
    const h = Math.atan2(fz, fx);
    for (const [o, yy] of [[-0.43, 0.21], [0, 0.21], [0.43, 0.21], [-0.215, 0.57], [0.215, 0.57], [0, 0.93]]) {
      logs.push([px - fz * o, y + yy, pz + fx * o, h]);
    }
    obsHash.add({ x: px, z: pz, r: 1.0, kind: 'rock' });
  }

  // Hedgerows along Hawthorn / Needle country lanes
  const hedges: { x: number; y: number; z: number; h: number }[][] = [];
  if (isHedge) {
    for (const side of [-1, 1]) {
      let run: { x: number; y: number; z: number; h: number }[] = [];
      const flush = () => {
        if (run.length >= 4) hedges.push(run);
        run = [];
      };
      for (let i = 4; i < N - 4; i++) {
        const s = i * DS;
        if (clearAt(s)) {
          flush();
          continue;
        }
        const [fx, fz] = dirAt(i);
        const d = HALF_ROAD + 1.85;
        const px = road.xs[i] - fz * side * d;
        const pz = road.zs[i] + fx * side * d;
        const q = roadQuery.global(px, pz, 1);
        if (q && q.dist < q.e + 0.9) {
          flush();
          continue;
        }
        const hy = terrain.heightAt(px, pz);
        run.push({ x: px, y: hy, z: pz, h: 2.8 + 0.35 * Math.sin(s * 0.13 + side) });
        obsHash.add({ x: px, z: pz, r: 0.65, kind: 'hedge' });
      }
      flush();
    }
  }

  // Guard rails & Street lamps on mountain / tarmac passes
  const rails: RailRun[] = [];
  const lamps: StreetLamp[] = [];
  if (isMtn && !isSummit) {
    const RD = HALF_ROAD + 1.45;
    for (const side of [-1, 1]) {
      let run: [number, number, number][] = [];
      const flush = () => {
        if (run.length >= 5) rails.push({ points: run });
        run = [];
      };
      for (let i = 4; i < N - 4; i++) {
        const s = i * DS;
        if (s < road.startS + 25 || s > road.finishS - 12) {
          flush();
          continue;
        }
        const [fx, fz] = dirAt(i);
        const ox = road.xs[i] - fz * side * (HALF_ROAD + 6.5);
        const oz = road.zs[i] + fx * side * (HALF_ROAD + 6.5);
        const drop = road.ys[i] - terrain.heightAt(ox, oz) > 1.3;
        const inSharp = notes.some((n) => n.kind === 'corner' && n.grade <= 4 && s >= n.s - 20 && s <= n.e + 15 && Math.sign(-n.dir) === side);
        if (drop || (isValleyTarmac && inSharp)) {
          const rx = road.xs[i] - fz * side * RD;
          const rz = road.zs[i] + fx * side * RD;
          const bankOff = road.banked ? road.bk[i] * side * RD : 0;
          const ry = road.ys[i] + bankOff;
          run.push([rx, ry, rz]);
          obsHash.add({ x: rx, z: rz, r: 0.25, kind: 'rail' });
        } else {
          flush();
        }
      }
      flush();
    }
  }

  if (isValleyTarmac) {
    let side = 1;
    let nextFlip = road.startS + 320;
    for (let s = road.startS + 30; s < road.finishS - 20; s += 38) {
      if (s > nextFlip) {
        side = -side;
        nextFlip = s + 420;
      }
      const i = clampIdx(Math.round(s / DS), N);
      const [fx, fz] = dirAt(i);
      const d = HALF_ROAD + 1.85;
      const px = road.xs[i] - fz * side * d;
      const pz = road.zs[i] + fx * side * d;
      const rotY = Math.atan2(fx * side, fz * side);
      const bankOff = road.banked ? road.bk[i] * side * d : 0;
      const py = road.ys[i] - 0.1 + bankOff;
      const c = Math.cos(rotY);
      const sn = Math.sin(rotY);
      lamps.push({
        x: px,
        y: py,
        z: pz,
        rotY,
        headX: px + c * 1.35,
        headY: py + 6.75,
        headZ: pz - sn * 1.35,
      });
      obsHash.add({ x: px, z: pz, r: 0.18, kind: 'post' });
    }
  }

  // Hairpin chevron boards & Roadside warning signs
  const chevrons: ChevronPlacement[] = [];
  for (const n of notes) {
    if (n.kind !== 'corner' || n.grade > 1) continue;
    const mid = (n.s + n.e) * 0.5;
    const mc = roadCenterAt(road, mid);
    const ec = roadCenterAt(road, n.s);
    const d = -n.dir * (isHedge ? HALF_ROAD + 1.1 : HALF_ROAD + 2.4);
    const x = mc.x - Math.sin(mc.h) * d;
    const z = mc.z + Math.cos(mc.h) * d;
    chevrons.push({
      x,
      y: terrain.heightAt(x, z),
      z,
      rotY: Math.atan2(-Math.cos(ec.h), -Math.sin(ec.h)),
      flip: n.dir < 0,
    });
  }

  const signs: RoadSignPlacement[] = [];
  if (isSummit || isValleyTarmac) {
    const summitIdx = (() => {
      let best = 0;
      let hi = -1e9;
      for (let i = 0; i < N; i++) {
        if (road.ys[i] > hi) {
          hi = road.ys[i];
          best = i;
        }
      }
      return best;
    })();
    const topS = summitIdx * DS;
    const alt = Math.round(1350 + (road.ys[summitIdx] - road.ys[0]));
    const placeSign = (sg: number, kind: RoadSignPlacement['kind'], text: string, w: number, h: number) => {
      if (sg < road.startS + 20 || sg > road.finishS - 20) return;
      const i = clampIdx(Math.round(sg / DS), N);
      const [fx, fz] = dirAt(i);
      const d = HALF_ROAD + 1.65;
      const px = road.xs[i] - fz * d;
      const pz = road.zs[i] + fx * d;
      const bankOff = road.banked ? road.bk[i] * d : 0;
      signs.push({
        x: px,
        y: road.ys[i] - 0.1 + bankOff,
        z: pz,
        rotY: Math.atan2(-fx, -fz) - 0.12,
        kind,
        text,
        width: w,
        height: h,
      });
      obsHash.add({ x: px, z: pz, r: 0.16, kind: 'post' });
    };

    placeSign(road.startS + 45, 'speed', '60', 0.8, 0.8);
    placeSign(road.startS + 95, 'up', '9%', 0.95, 0.95);
    placeSign(topS - 25, 'summit', `${stage.name.toUpperCase()}\n${alt} m`, 1.75, 0.9);
    placeSign(topS + 65, 'down', '9%', 0.95, 0.95);
  }

  // Finalize chunk bounding centroids & drop empties
  const chunks: SceneryChunk[] = [];
  for (const ch of chunkMap.values()) {
    const all = [...ch.pine, ...ch.birch, ...ch.larch, ...ch.bush, ...ch.rock, ...ch.giant, ...ch.fallen];
    if (!all.length) continue;
    let sx = 0;
    let sz = 0;
    for (const p of all) {
      sx += p[0];
      sz += p[2];
    }
    ch.cx = sx / all.length;
    ch.cz = sz / all.length;
    chunks.push(ch);
  }

  return { chunks, logs, rails, lamps, signs, chevrons, hedges, obsHash };
}

function clampIdx(i: number, N: number): number {
  return i < 0 ? 0 : i >= N ? N - 1 : i;
}

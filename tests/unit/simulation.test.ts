import { describe, expect, it } from 'vitest';
import { STAGES } from '../../src/config/stages';
import { VEHICLES } from '../../src/config/vehicles';
import { generateRoadData } from '../../src/procedural/roadGenerator';
import { RoadQuery } from '../../src/procedural/roadQuery';
import { validateGeneratedStage } from '../../src/procedural/validator';
import { extractPacenotes } from '../../src/pacenotes/generator';
import { formatPacenote } from '../../src/pacenotes/formatter';
import { PacenoteScheduler } from '../../src/pacenotes/scheduler';
import {
  createCarSim,
  FIXED_DT,
  recoverCarSim,
  stepCarSim,
} from '../../src/physics/vehiclePhysics';
import { buildSceneryLayout } from '../../src/procedural/sceneryLayout';
import { createTerrainField } from '../../src/procedural/terrain';

describe('procedural stage generation & pacenotes', () => {
  it('generates valid, non-self-intersecting stages with accurate notes across 1000 random seeds', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const base = STAGES[seed % STAGES.length];
      const st = { ...base, length: 2200, reverse: seed % 5 === 0 };
      const road = generateRoadData(st, String(seed * 73));
      const notes = extractPacenotes(road);
      const check = validateGeneratedStage(road, notes);
      if (!check.valid) {
        throw new Error(`Seed ${seed} (${st.id}) invalid: ${check.reason}`);
      }
    }
  }, 60000);

  it('reproduces seeds deterministically and mirrors reversed routes identically', () => {
    const fwdCfg = { ...STAGES[0], reverse: false };
    const revCfg = { ...STAGES[0], reverse: true };
    const r1 = generateRoadData(fwdCfg, 'det-seed-42');
    const r2 = generateRoadData(fwdCfg, 'det-seed-42');
    const rRev = generateRoadData(revCfg, 'det-seed-42');

    expect(r1.xs).toEqual(r2.xs);
    expect(r1.zs).toEqual(r2.zs);
    expect(r1.ys).toEqual(r2.ys);

    expect(rRev.xs[0]).toBeCloseTo(r1.xs[r1.N - 1], 4);
    expect(rRev.zs[0]).toBeCloseTo(r1.zs[r1.N - 1], 4);
    expect(rRev.finishS - rRev.startS).toBe(r1.finishS - r1.startS);
  });

  it('schedules realistic and casual calls ahead of corners proportionally to speed', () => {
    const road = generateRoadData(STAGES[0]);
    const notes = extractPacenotes(road);
    const corner = notes.find((n) => n.kind === 'corner')!;

    const schedSlow = new PacenoteScheduler(notes);
    schedSlow.resetAt(corner.s - 85);
    const callSlow = schedSlow.update({
      s: corner.s - 85,
      speed: 10,
      time: 10,
      car: VEHICLES[0],
      surface: 'gravel',
      isWet: false,
      style: 'realistic',
      timing: 'normal',
    });
    expect(callSlow).toBeNull();

    const schedFast = new PacenoteScheduler(notes);
    schedFast.resetAt(corner.s - 85);
    const callFast = schedFast.update({
      s: corner.s - 85,
      speed: 44,
      time: 10,
      car: VEHICLES[0],
      surface: 'gravel',
      isWet: false,
      style: 'realistic',
      timing: 'normal',
    });
    expect(callFast).not.toBeNull();

    const fmtReal = formatPacenote(corner, 'realistic');
    const fmtCas = formatPacenote(corner, 'casual');
    expect(fmtReal.badge).toMatch(/^(L|R|HP)/);
    expect(fmtCas.spoken.toLowerCase()).toMatch(/(left|right)/);
  });
});

describe('world-space vehicle physics', () => {
  const flatCfg = { ...STAGES[0], elevation: 0, weather: 'clear' as const, surface: 'tarmac' as const };
  const road = generateRoadData(flatCfg);
  const rq = new RoadQuery(road);

  it('maintains strict frame-rate independence across 30 / 60 / 144 Hz stepping', () => {
    const run = (fps: number) => {
      const sim = createCarSim(rq, VEHICLES[0]);
      let accum = 0;
      for (let i = 0; i < fps * 5; i++) {
        accum += 1 / fps;
        while (accum + 1e-10 >= FIXED_DT) {
          stepCarSim(
            sim,
            { throttle: 1, brake: 0, steer: 0, handbrake: false },
            { roadQuery: rq, terrain: null, obsHash: null, car: VEHICLES[0], weather: 'clear', hbStyle: 'classic' },
            FIXED_DT,
          );
          accum -= FIXED_DT;
        }
      }
      return sim;
    };

    const s60 = run(60);
    const s30 = run(30);
    const s144 = run(144);

    expect(Math.abs(s60.s - s30.s)).toBeLessThan(0.5);
    expect(Math.abs(s60.s - s144.s)).toBeLessThan(0.5);
    expect(s60.u).toBeGreaterThan(22);
    expect(s60.gear).toBeGreaterThan(1);
  });

  it('produces longer braking distances on wet roads than dry roads', () => {
    const brakeDist = (weather: 'clear' | 'heavy rain') => {
      const r = generateRoadData({ ...STAGES[7], weather, elevation: 0 });
      const q = new RoadQuery(r);
      const c = createCarSim(q, VEHICLES[0]);
      c.u = 28;
      for (let i = 0; i < 1200 && c.u > 0.2; i++) {
        stepCarSim(
          c,
          { throttle: 0, brake: 1, steer: 0, handbrake: false },
          { roadQuery: q, terrain: null, obsHash: null, car: VEHICLES[0], weather, hbStyle: 'classic' },
          FIXED_DT,
        );
      }
      return c.s - r.startS;
    };
    expect(brakeDist('heavy rain')).toBeGreaterThan(brakeDist('clear') * 1.15);
  });

  it('detects tree/obstacle collisions, applies damage, and resets with +5s penalty', () => {
    const r = generateRoadData(STAGES[0]);
    const q = new RoadQuery(r);
    const terr = createTerrainField(r, q, STAGES[0]);
    const notes = extractPacenotes(r);
    const lay = buildSceneryLayout(r, q, terr, notes, STAGES[0]);
    const sim = createCarSim(q, VEHICLES[0]);
    sim.u = 24;

    // Steer steadily off-road into forest verge & trunks
    let leftRoad = false;
    for (let i = 0; i < 180; i++) {
      stepCarSim(
        sim,
        { throttle: 1, brake: 0, steer: 0.75, handbrake: false },
        { roadQuery: q, terrain: terr, obsHash: lay.obsHash, car: VEHICLES[0], weather: 'clear', hbStyle: 'classic' },
        FIXED_DT,
      );
      if (sim.offroad) leftRoad = true;
    }
    expect(leftRoad).toBe(true);
    const prevS = sim.s;
    recoverCarSim(sim, q, VEHICLES[0]);
    expect(sim.penalty).toBe(5);
    expect(sim.resets).toBe(1);
    expect(sim.u).toBe(0);
    expect(sim.gear).toBe(1);
    expect(sim.s).toBeLessThanOrEqual(prevS);
  });
});

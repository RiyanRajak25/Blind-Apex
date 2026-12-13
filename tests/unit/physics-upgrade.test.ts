import { describe, expect, it } from 'vitest';
import { STAGES } from '../../src/config/stages';
import { VEHICLES } from '../../src/config/vehicles';
import { computeOffroadBlend, computeSurfaceGrip } from '../../src/physics/tires';
import { runPhysicsScenario } from '../helpers/physicsScenarioRunner';

const flatTarmac = { ...STAGES[0], elevation: 0, weather: 'clear' as const, surface: 'tarmac' as const };
const steadyCornerInput = () => ({ throttle: 0.25, brake: 0, steer: 0.3, handbrake: false });

describe('physics telemetry and surface response', () => {
  it('records deterministic telemetry with the fixed step, terrain, and obstacle context', () => {
    const options = {
      stage: flatTarmac,
      car: VEHICLES[0],
      seed: 'physics-baseline-01',
      steps: 24,
      sampleEvery: 6,
      initialState: { u: 16, v: 1.5, r: 0.12 },
      input: steadyCornerInput,
    };
    const first = runPhysicsScenario(options);
    const repeated = runPhysicsScenario(options);

    expect(first).toEqual(repeated);
    expect(first.metadata).toMatchObject({
      fixedDt: 1 / 120,
      includesTerrain: true,
      includesObstacles: true,
      sampleEvery: 6,
    });
    expect(first.samples).toHaveLength(4);
    expect(first.samples[0]).toHaveProperty('combinedTireUse');
    expect(first.samples[0]).toHaveProperty('suspensionCompression');
    expect(first.samples[0]).toHaveProperty('roadRoughness');
  });

  it('blends road-edge grip smoothly and monotonically into off-road grip', () => {
    const offsets = Array.from({ length: 24 }, (_, index) => index * 0.1);
    const blends = offsets.map((offset) => computeOffroadBlend(offset, 0.75));
    const grips = blends.map((blend) => computeSurfaceGrip('gravel', 'clear', blend, false).grip);

    expect(blends[0]).toBe(0);
    expect(blends[blends.length - 1]).toBe(1);
    for (let i = 1; i < blends.length; i++) {
      expect(blends[i]).toBeGreaterThanOrEqual(blends[i - 1]);
      expect(grips[i]).toBeLessThanOrEqual(grips[i - 1]);
      expect(Math.abs(blends[i] - blends[i - 1])).toBeLessThan(0.25);
    }
  });

  it('consumes road roughness and suspension travel in grip and wheel-travel output', () => {
    const run = (roadRoughness: number, suspensionTravel: number) =>
      runPhysicsScenario({
        stage: flatTarmac,
        car: { ...VEHICLES[0], suspensionTravel },
        seed: 'roughness-suspension-01',
        steps: 72,
        roadRoughness,
        initialState: { u: 18, v: 1.2, r: 0.1 },
        input: steadyCornerInput,
      }).samples.at(-1)!;

    const smoothShortTravel = run(0.05, 0.14);
    const roughShortTravel = run(1, 0.14);
    const roughLongTravel = run(1, 0.32);

    expect(roughShortTravel.roadRoughness).toBeGreaterThan(smoothShortTravel.roadRoughness);
    expect(roughShortTravel.surfaceGrip).toBeLessThan(smoothShortTravel.surfaceGrip);
    expect(roughShortTravel.suspensionCompression).toBeGreaterThan(smoothShortTravel.suspensionCompression);
    expect(roughLongTravel.surfaceGrip).toBeGreaterThan(roughShortTravel.surfaceGrip);
    expect(roughLongTravel.suspensionCompression).toBeGreaterThan(roughShortTravel.suspensionCompression);
  });

  it('shares tire capacity between steering and braking while recording lateral load transfer', () => {
    const run = (brake: number) =>
      runPhysicsScenario({
        stage: flatTarmac,
        car: VEHICLES[0],
        seed: 'combined-grip-01',
        steps: 1,
        initialState: { u: 18, v: 2.5, r: 0.35 },
        input: () => ({ throttle: 0, brake, steer: 0.35, handbrake: false }),
      }).samples[0];

    const steeringOnly = run(0);
    const brakingAndSteering = run(1);

    expect(steeringOnly.lateralLoadTransfer).toBeGreaterThan(0);
    expect(brakingAndSteering.combinedTireUse).toBeLessThanOrEqual(1.001);
    expect(brakingAndSteering.tireLateralForce).toBeLessThan(steeringOnly.tireLateralForce);
  });
});

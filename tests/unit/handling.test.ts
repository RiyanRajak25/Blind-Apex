import { describe, expect, it } from 'vitest';
import { STAGES } from '../../src/config/stages';
import { VEHICLES } from '../../src/config/vehicles';
import { generateRoadData } from '../../src/procedural/roadGenerator';
import { RoadQuery, roadCenterAt } from '../../src/procedural/roadQuery';
import { createCarSim, FIXED_DT, stepCarSim } from '../../src/physics/vehiclePhysics';
import { wrapAngle } from '../../src/core/math';

describe('autonomous handling completion across all 16 curated stages', () => {
  it('navigates all 16 stages cleanly to flying finish under closed-loop lookahead control', () => {
    for (const stage of STAGES) {
      const road = generateRoadData(stage);
      const rq = new RoadQuery(road);
      const car = createCarSim(rq, VEHICLES[0]);

      const maxSteps = 120 * (stage.length / 8 + 45);
      for (let i = 0; i < maxSteps && !car.finished; i++) {
        const ahead = roadCenterAt(road, car.s + 9 + Math.max(0, car.u) * 0.45);
        const headingErr = wrapAngle(ahead.h - car.h);
        const pNow = rq.refine(car.x, car.z, car.hint);
        // Right offset (+d) needs left steer (-1) toward centerline
        const steer = Math.max(-1, Math.min(1, headingErr * 2.5 - pNow.d * 0.16 - car.r * 0.18));

        const bend = Math.max(0.012, Math.abs(ahead.k), Math.abs(pNow.curvature));
        const mu = stage.surface === 'dirt' || stage.weather === 'rain' || stage.weather === 'heavy rain' ? 5.0 : 6.2;
        const safeSpeed = Math.min(23, Math.sqrt(mu / bend));
        const throttle = Math.max(0, Math.min(1, (safeSpeed - car.u) * 0.45));
        const brake = Math.max(0, Math.min(1, (car.u - safeSpeed) * 0.68));

        stepCarSim(
          car,
          { throttle, brake, steer, handbrake: false, analogSteer: true },
          { roadQuery: rq, terrain: null, obsHash: null, car: VEHICLES[0], weather: stage.weather, hbStyle: 'classic' },
          FIXED_DT,
        );
      }
      expect(car.finished, `Failed to reach finish on ${stage.name}`).toBe(true);
      expect(car.damage, `Excessive damage on ${stage.name}`).toBeLessThan(0.5);
    }
  }, 60000);
});

import type { Weather } from '../../src/core/state';
import type { StageConfig } from '../../src/config/stages';
import type { VehicleConfig } from '../../src/config/vehicles';
import {
  createCarSim,
  createPhysicsTelemetry,
  FIXED_DT,
  stepCarSim,
  type CarSimState,
  type DriverInput,
  type PhysicsTelemetry,
} from '../../src/physics/vehiclePhysics';
import { buildSceneryLayout } from '../../src/procedural/sceneryLayout';
import { extractPacenotes } from '../../src/pacenotes/generator';
import { generateRoadData } from '../../src/procedural/roadGenerator';
import { RoadQuery } from '../../src/procedural/roadQuery';
import { createTerrainField } from '../../src/procedural/terrain';

export interface PhysicsScenarioOptions {
  stage: StageConfig;
  car: VehicleConfig;
  seed: string;
  steps: number;
  sampleEvery?: number;
  weather?: Weather;
  roadRoughness?: number;
  initialState?: Partial<CarSimState>;
  input: (step: number, state: Readonly<CarSimState>) => DriverInput;
}

export interface PhysicsScenarioReport {
  metadata: {
    stageId: string;
    seed: string;
    carId: string;
    weather: Weather;
    surface: string;
    fixedDt: number;
    steps: number;
    sampleEvery: number;
    roadRoughnessOverride: number | null;
    includesTerrain: true;
    includesObstacles: true;
  };
  samples: Array<{ step: number; time: number } & PhysicsTelemetry>;
  finalState: CarSimState;
}

export function runPhysicsScenario(options: PhysicsScenarioOptions): PhysicsScenarioReport {
  const road = generateRoadData(options.stage, options.seed);
  if (options.roadRoughness !== undefined) road.look.rough.fill(options.roadRoughness);
  const roadQuery = new RoadQuery(road);
  const terrain = createTerrainField(road, roadQuery, options.stage);
  const layout = buildSceneryLayout(
    road,
    roadQuery,
    terrain,
    extractPacenotes(road),
    options.stage,
  );
  const weather = options.weather ?? options.stage.weather;
  const state = Object.assign(createCarSim(roadQuery, options.car), options.initialState);
  const telemetry = createPhysicsTelemetry();
  const sampleEvery = Math.max(1, Math.floor(options.sampleEvery ?? 1));
  const samples: PhysicsScenarioReport['samples'] = [];

  for (let step = 0; step < options.steps; step++) {
    stepCarSim(
      state,
      options.input(step, state),
      {
        roadQuery,
        terrain,
        obsHash: layout.obsHash,
        car: options.car,
        weather,
        hbStyle: 'classic',
      },
      FIXED_DT,
      telemetry,
    );
    if (step % sampleEvery === 0) samples.push({ step, time: state.time, ...telemetry });
  }

  return {
    metadata: {
      stageId: options.stage.id,
      seed: options.seed,
      carId: options.car.id,
      weather,
      surface: options.stage.surface,
      fixedDt: FIXED_DT,
      steps: options.steps,
      sampleEvery,
      roadRoughnessOverride: options.roadRoughness ?? null,
      includesTerrain: true,
      includesObstacles: true,
    },
    samples,
    finalState: state,
  };
}

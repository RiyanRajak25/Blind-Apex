import { clamp, lerp, wrapAngle } from '../core/math';
import type { HandbrakeStyle, Weather } from '../core/state';
import type { VehicleConfig } from '../config/vehicles';
import { roadCenterAt, RoadQuery, type RoadSample } from '../procedural/roadQuery';
import type { TerrainField } from '../procedural/terrain';
import { computeOffroadBlend, computeSurfaceGrip, pacejkaNormalized } from './tires';
import { ObstacleHash, resolveObstacleCollisions } from './collision';
import { applyCollisionDamage, evaluateDamageEffects } from './damage';

export const FIXED_DT = 1 / 120;

export interface DriverInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1 (negative = left, positive = right)
  handbrake: boolean;
  gearShift?: -1 | 0 | 1; // manual shift impulse
  steerSpeedScale?: number;
  analogSteer?: boolean;
}

export interface PhysicsTuning {
  gripMul: number;
  powerMul: number;
  brakeMul: number;
  driftGripMul: number;
  downforceMul: number;
}

export const DEFAULT_TUNING: PhysicsTuning = {
  gripMul: 1,
  powerMul: 1,
  brakeMul: 1,
  driftGripMul: 1,
  downforceMul: 1,
};

export interface CarSimState {
  x: number;
  y: number;
  z: number;
  /** World yaw heading radians: +X=0, +Z=PI/2 */
  h: number;
  /** Forward body-frame velocity m/s */
  u: number;
  /** Lateral body-frame velocity m/s (positive right) */
  v: number;
  /** Vertical world velocity m/s */
  vy: number;
  /** Yaw rate rad/s */
  r: number;
  /** Front wheel steer angle (rad) */
  steer: number;
  /** Visual steer input smoothing (-1..1) */
  steerNorm: number;
  /** Active gear: 1..6 or -1 reverse */
  gear: number;
  /** Engine RPM */
  rpm: number;
  /** Remaining gear shift cut time s */
  shiftT: number;
  /** Total lateral slip magnitude */
  slip: number;
  /** Progress along centerline m */
  s: number;
  /** Signed lateral road offset m */
  offset: number;
  /** Road query station index hint */
  hint: number;
  /** Height above surface m (>0.06 means airborne) */
  air: number;
  /** Body chassis pitch rad (nose up positive) */
  pitch: number;
  /** Body chassis roll rad (right down positive) */
  roll: number;
  /** Wheel spin angles [FL, FR, RL, RR] rad */
  wheelSpin: [number, number, number, number];
  /** Suspension compression in metres [FL, FR, RL, RR] */
  suspensionCompression: [number, number, number, number];
  /** Road-authored roughness at the current position, 0..1 */
  roadRoughness: number;
  /** Structural damage 0..1 */
  damage: number;
  /** Recent impact intensity 0..1 decaying quickly */
  impact: number;
  /** Cooldown preventing repeated per-substep damage cascades along barriers/rails */
  hitCooldown: number;
  /** Last impact added % integer for toast display */
  lastImpactPct: number;
  /** Elapsed driving stage time s */
  time: number;
  /** Penalty seconds added (resets etc) */
  penalty: number;
  resets: number;
  offroad: boolean;
  inPuddle: boolean;
  finished: boolean;
  dnf: boolean;
  /** Peak lateral G for cockpit feel / shift arm pose */
  shiftingAnim: number;
  hbAnim: number;
}

export function createCarSim(roadQuery: RoadQuery, car: VehicleConfig): CarSimState {
  const start = roadCenterAt(roadQuery.road, roadQuery.road.startS);
  const sIdx = Math.max(0, Math.round(roadQuery.road.startS / roadQuery.road.ds));
  return {
    x: start.x,
    y: start.y,
    z: start.z,
    h: start.h,
    u: 0,
    v: 0,
    vy: 0,
    r: 0,
    steer: 0,
    steerNorm: 0,
    gear: 1,
    rpm: car.audio.idleRpm,
    shiftT: 0,
    slip: 0,
    s: roadQuery.road.startS,
    offset: 0,
    hint: sIdx,
    air: 0,
    pitch: start.slope,
    roll: 0,
    wheelSpin: [0, 0, 0, 0],
    suspensionCompression: [0, 0, 0, 0],
    roadRoughness: 0,
    damage: 0,
    impact: 0,
    hitCooldown: 0,
    lastImpactPct: 0,
    time: 0,
    penalty: 0,
    resets: 0,
    offroad: false,
    inPuddle: false,
    finished: false,
    dnf: false,
    shiftingAnim: 0,
    hbAnim: 0,
  };
}

export function cloneCarSim(s: CarSimState): CarSimState {
  return {
    ...s,
    wheelSpin: [...s.wheelSpin] as [number, number, number, number],
    suspensionCompression: [...s.suspensionCompression] as [number, number, number, number],
  };
}

export function interpolateCarSim(a: CarSimState, b: CarSimState, alpha: number): CarSimState {
  const t = clamp(alpha, 0, 1);
  const dh = wrapAngle(b.h - a.h);
  return {
    ...b,
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    h: a.h + dh * t,
    u: lerp(a.u, b.u, t),
    v: lerp(a.v, b.v, t),
    pitch: lerp(a.pitch, b.pitch, t),
    roll: lerp(a.roll, b.roll, t),
    steer: lerp(a.steer, b.steer, t),
    steerNorm: lerp(a.steerNorm, b.steerNorm, t),
    rpm: lerp(a.rpm, b.rpm, t),
    slip: lerp(a.slip, b.slip, t),
    wheelSpin: [
      lerp(a.wheelSpin[0], b.wheelSpin[0], t),
      lerp(a.wheelSpin[1], b.wheelSpin[1], t),
      lerp(a.wheelSpin[2], b.wheelSpin[2], t),
      lerp(a.wheelSpin[3], b.wheelSpin[3], t),
    ],
    suspensionCompression: [
      lerp(a.suspensionCompression[0], b.suspensionCompression[0], t),
      lerp(a.suspensionCompression[1], b.suspensionCompression[1], t),
      lerp(a.suspensionCompression[2], b.suspensionCompression[2], t),
      lerp(a.suspensionCompression[3], b.suspensionCompression[3], t),
    ],
    roadRoughness: lerp(a.roadRoughness, b.roadRoughness, t),
  };
}

export function recoverCarSim(
  state: CarSimState,
  roadQuery: RoadQuery,
  car: VehicleConfig,
): void {
  const safeS = clamp(state.s - 4, roadQuery.road.startS, roadQuery.road.finishS - 5);
  const pt = roadCenterAt(roadQuery.road, safeS);
  state.x = pt.x;
  state.y = pt.y + 0.05;
  state.z = pt.z;
  state.h = pt.h;
  state.u = 0;
  state.v = 0;
  state.vy = 0;
  state.r = 0;
  state.steer = 0;
  state.steerNorm = 0;
  state.gear = 1;
  state.rpm = car.audio.idleRpm;
  state.air = 0;
  state.pitch = pt.slope;
  state.roll = 0;
  state.suspensionCompression = [0, 0, 0, 0];
  state.roadRoughness = roadQuery.refine(pt.x, pt.z, Math.round(safeS / roadQuery.road.ds)).rough;
  state.s = safeS;
  state.offset = 0;
  state.hint = Math.round(safeS / roadQuery.road.ds);
  state.offroad = false;
  state.penalty += 5;
  state.resets += 1;
}

export interface StepContext {
  roadQuery: RoadQuery;
  terrain: TerrainField | null;
  obsHash: ObstacleHash | null;
  car: VehicleConfig;
  weather: Weather;
  hbStyle: HandbrakeStyle;
  manualGears?: boolean;
  holdAtStart?: boolean;
  tuning?: PhysicsTuning;
}

export interface PhysicsTelemetry {
  speedMps: number;
  longitudinalAccelerationG: number;
  lateralAccelerationG: number;
  yawRate: number;
  slipAngle: number;
  steeringAngle: number;
  gear: number;
  rpm: number;
  tireLongitudinalForce: number;
  tireLateralForce: number;
  combinedTireUse: number;
  normalLoad: number;
  lateralLoadTransfer: number;
  suspensionCompression: number;
  roadOffset: number;
  roadRoughness: number;
  surfaceRoughness: number;
  surfaceGrip: number;
  offroadBlend: number;
  surface: StepContext['roadQuery']['road']['baseSurface'];
  weather: StepContext['weather'];
  airborne: boolean;
  collisionImpulse: number;
  damage: number;
}

export function createPhysicsTelemetry(): PhysicsTelemetry {
  return {
    speedMps: 0,
    longitudinalAccelerationG: 0,
    lateralAccelerationG: 0,
    yawRate: 0,
    slipAngle: 0,
    steeringAngle: 0,
    gear: 1,
    rpm: 0,
    tireLongitudinalForce: 0,
    tireLateralForce: 0,
    combinedTireUse: 0,
    normalLoad: 0,
    lateralLoadTransfer: 0,
    suspensionCompression: 0,
    roadOffset: 0,
    roadRoughness: 0,
    surfaceRoughness: 0,
    surfaceGrip: 0,
    offroadBlend: 0,
    surface: 'gravel',
    weather: 'clear',
    airborne: false,
    collisionImpulse: 0,
    damage: 0,
  };
}

export function stepCarSim(
  state: CarSimState,
  inp: DriverInput,
  ctx: StepContext,
  dt = FIXED_DT,
  telemetry?: PhysicsTelemetry,
): void {
  const { car, roadQuery } = ctx;
  const tune = ctx.tuning ?? DEFAULT_TUNING;
  const rd = roadQuery.road;
  if (telemetry) {
    telemetry.speedMps = Math.hypot(state.u, state.v);
    telemetry.longitudinalAccelerationG = 0;
    telemetry.lateralAccelerationG = 0;
    telemetry.yawRate = state.r;
    telemetry.slipAngle = Math.atan2(state.v, Math.max(0.1, Math.abs(state.u)));
    telemetry.steeringAngle = state.steer;
    telemetry.gear = state.gear;
    telemetry.rpm = state.rpm;
    telemetry.tireLongitudinalForce = 0;
    telemetry.tireLateralForce = 0;
    telemetry.combinedTireUse = 0;
    telemetry.normalLoad = 0;
    telemetry.lateralLoadTransfer = 0;
    telemetry.suspensionCompression =
      state.suspensionCompression.reduce((sum, value) => sum + value, 0) / 4;
    telemetry.roadOffset = state.offset;
    telemetry.roadRoughness = state.roadRoughness;
    telemetry.surfaceRoughness = state.roadRoughness;
    telemetry.surfaceGrip = 0;
    telemetry.offroadBlend = 0;
    telemetry.surface = rd.baseSurface;
    telemetry.weather = ctx.weather;
    telemetry.airborne = state.air > 0.06;
    telemetry.collisionImpulse = state.impact;
    telemetry.damage = state.damage;
  }

  state.impact = Math.max(0, state.impact - dt * 2.4);
  state.hitCooldown = Math.max(0, state.hitCooldown - dt);
  state.shiftingAnim = Math.max(0, state.shiftingAnim - dt * 2.8);
  state.hbAnim = lerp(state.hbAnim, inp.handbrake ? 1 : 0, Math.min(1, dt * 14));
  state.lastImpactPct = 0;

  if (state.finished || state.dnf) {
    // Coast smoothly after crossing finish or retiring
    state.u *= Math.max(0, 1 - dt * 2.5);
    state.v *= Math.max(0, 1 - dt * 4);
    state.rpm = lerp(state.rpm, car.audio.idleRpm, Math.min(1, dt * 5));
    return;
  }

  // Countdown launch hold: free revving at the start line!
  if (ctx.holdAtStart) {
    const targetRpm = lerp(car.audio.idleRpm, car.audio.redlineRpm * 0.92, inp.throttle);
    state.rpm = lerp(state.rpm, targetRpm, Math.min(1, dt * 9));
    state.steerNorm = lerp(state.steerNorm, inp.steer, Math.min(1, dt * 10));
    state.steer = state.steerNorm * 0.56;
    return;
  }

  state.time += dt;

  // Query nearest road segment and terrain surface height at car's (x, z)
  const rq: RoadSample = roadQuery.refine(state.x, state.z, state.hint);
  state.hint = rq.hint;
  state.s = rq.s;
  state.offset = rq.d;

  const absD = Math.abs(rq.d);
  const offroad = absD > rq.e + 0.38;
  state.offroad = offroad;
  state.roadRoughness = rq.rough;
  const offroadBlend = computeOffroadBlend(absD, rq.e);

  // Determine exact ground height under tires (road + bank transitioning smoothly to terrain)
  let groundY = rq.surfaceY;
  if (absD > rq.e + 0.35 && ctx.terrain) {
    const tGround = ctx.terrain.heightAt(state.x, state.z);
    const kBlend = clamp((absD - (rq.e + 0.35)) / 1.4, 0, 1);
    groundY = lerp(rq.surfaceY, tGround, kBlend * kBlend * (3 - 2 * kBlend));
  }

  // Check puddles
  let inPuddle = false;
  if (!offroad) {
    for (const p of rd.puddles) {
      if (Math.abs(rq.s - p.s) < p.radius && Math.abs(rq.d - p.lat) < p.radius) {
        inPuddle = true;
        break;
      }
    }
  }
  state.inPuddle = inPuddle;

  // Surface + Damage parameters
  const dmgFx = evaluateDamageEffects(state.damage);
  const surf = computeSurfaceGrip(rq.surface, ctx.weather, offroadBlend, inPuddle);
  const roughness = clamp(rq.rough * 0.65 + surf.looseRough * 0.35, 0, 1);
  if (telemetry) {
    telemetry.roadOffset = rq.d;
    telemetry.roadRoughness = rq.rough;
    telemetry.surfaceRoughness = roughness;
    telemetry.offroadBlend = offroadBlend;
    telemetry.surface = rq.surface;
    telemetry.weather = ctx.weather;
  }

  // Speed-sensitive steering lock + input smoothing (progressive high-speed calm)
  const speedAbs = Math.abs(state.u);
  const steerSens = inp.steerSpeedScale ?? 1.0;
  const steerRate = (inp.analogSteer ? 14 : 5.4) * steerSens * (car.steering ?? 1.0);
  state.steerNorm += clamp(inp.steer - state.steerNorm, -steerRate * dt, steerRate * dt);
  const maxSteerAngle = 0.62 / (1 + speedAbs * 0.028);
  state.steer = clamp(state.steerNorm + dmgFx.steerPull, -1, 1) * maxSteerAngle;

  // Transmission (automatic + manual support)
  if (state.shiftT > 0) state.shiftT = Math.max(0, state.shiftT - dt);
  const wheelRad = 0.34 * car.wheelScale;
  const topSpeedMs = car.topSpeedKmh / 3.6;

  // Determine reverse when stopped & holding brake
  if (state.gear !== -1 && state.u < 0.8 && inp.brake > 0.25 && inp.throttle < 0.05) {
    state.gear = -1;
    state.shiftT = 0.14;
    state.shiftingAnim = 1;
  } else if (state.gear === -1 && (inp.throttle > 0.1 || (ctx.manualGears && inp.gearShift === 1))) {
    state.gear = 1;
    state.shiftT = 0.14;
    state.shiftingAnim = 1;
  }

  const gearRatio =
    state.gear === -1
      ? -3.4
      : car.gearRatios[clamp(state.gear - 1, 0, car.gearRatios.length - 1)];
  const totalRatio = Math.abs(gearRatio) * car.finalDrive;
  const wheelRpm = (speedAbs / (2 * Math.PI * wheelRad)) * 60;
  const coupledRpm = wheelRpm * totalRatio;

  if (!ctx.manualGears && state.gear >= 1) {
    if (coupledRpm > car.audio.redlineRpm * 0.93 && state.gear < car.gearRatios.length && state.u > 2) {
      state.gear++;
      state.shiftT = 0.11;
      state.shiftingAnim = 1;
    } else if (
      coupledRpm < car.audio.redlineRpm * 0.42 &&
      state.gear > 1 &&
      (inp.throttle > 0.4 || state.u < 12)
    ) {
      state.gear--;
      state.shiftT = 0.09;
      state.shiftingAnim = 1;
    }
  } else if (ctx.manualGears && inp.gearShift) {
    const nextG = clamp(state.gear + inp.gearShift, 1, car.gearRatios.length);
    if (nextG !== state.gear) {
      state.gear = nextG;
      state.shiftT = 0.11;
      state.shiftingAnim = 1;
    }
  }

  const activeRatio =
    (state.gear === -1 ? 3.4 : car.gearRatios[clamp(state.gear - 1, 0, 5)]) * car.finalDrive;
  const targetWheelRpm = Math.max(
    car.audio.idleRpm + inp.throttle * 1800,
    (speedAbs / (2 * Math.PI * wheelRad)) * 60 * activeRatio + inp.throttle * 350,
  );
  state.rpm = lerp(state.rpm, clamp(targetWheelRpm, car.audio.idleRpm, car.audio.redlineRpm), Math.min(1, dt * 15));

  // Aerodynamic downforce & crest vertical load factor
  const aeroDown = 0.0018 * car.downforce * tune.downforceMul * speedAbs * speedAbs;
  const onGround = state.y <= groundY + 0.06;
  state.air = Math.max(0, state.y - groundY);

  // Crest vertical curvature load modulation
  const cosH = Math.cos(state.h);
  const sinH = Math.sin(state.h);
  const alignedHeadingDot = cosH * rq.fx + sinH * rq.fz;
  const tangentSlope = rq.slope * alignedHeadingDot;

  if (!onGround) {
    // Airborne physics: strictly no magic tire forces or air steering!
    state.vy -= 9.81 * dt;
    state.y += state.vy * dt;
    // Slight aero drag + nose-heavy pitch drift
    state.u *= Math.max(0, 1 - 0.06 * dt);
    state.r *= Math.max(0, 1 - 0.8 * dt);
    state.pitch = lerp(state.pitch, clamp(state.vy * 0.025, -0.35, 0.35), dt * 3);

    if (state.y <= groundY) {
      const slam = Math.max(0, -state.vy - 3.6);
      state.y = groundY;
      state.vy = 0;
      state.air = 0;
      if (slam > 1.4) {
        const dmg = clamp(((slam - 1.4) * 0.018) / Math.max(0.7, car.toughness), 0, 0.14);
        state.damage = applyCollisionDamage(state.damage, dmg);
        state.impact = clamp((slam - 1.4) * 0.12, 0.1, 0.75);
      }
    }
  } else {
    state.y = groundY;
    // Check launch off crest/jump ramp when downward surface velocity exceeds gravity
    const roadVertVel = state.u * tangentSlope;
    if (roadVertVel < -1.2 && state.u > 22 && state.vy > roadVertVel + 1.8) {
      // Airborne launch!
      state.vy = Math.max(0.3, roadVertVel * 0.35);
    } else {
      state.vy = roadVertVel;
    }

    // Tire & drivetrain forces on ground
    const normalLoad = clamp(1.0 + aeroDown / 12, 0.35, 1.85);
    const suspensionTravel = clamp(car.suspensionTravel, 0.12, 0.5);
    const roughGripScale = clamp(
      1 - roughness * (0.04 + (0.035 * 0.22) / suspensionTravel),
      0.88,
      1,
    );
    const totalGrip =
      surf.grip *
      (lerp(car.grip, car.highSpeedGrip, clamp(speedAbs / 55, 0, 1))) *
      dmgFx.gripScale *
      tune.gripMul *
      roughGripScale;

    // Torque curve across RPM band
    const rpmFrac = clamp(state.rpm / car.audio.redlineRpm, 0, 1);
    const torqueShape = 0.68 + 0.42 * Math.sin(rpmFrac * Math.PI * 0.92);
    const shiftMul = state.shiftT > 0 ? 0.15 : 1.0;

    let driveForce = 0;
    if (state.gear === -1) {
      driveForce = -inp.brake * car.torqueNm * 4.2 * shiftMul;
    } else {
      const powerLimitForce = (car.powerKw * 1000 * dmgFx.powerScale * tune.powerMul) / Math.max(6.5, speedAbs);
      const rawGearForce =
        ((car.torqueNm * torqueShape * activeRatio) / wheelRad) * 0.62 * dmgFx.powerScale * tune.powerMul;
      driveForce = inp.throttle * Math.min(powerLimitForce, rawGearForce) * shiftMul;
      if (speedAbs > topSpeedMs) driveForce *= clamp(1 - (speedAbs - topSpeedMs) * 0.25, 0, 1);
    }

    // Longitudinal braking + rolling + aero drag
    const brakeForce = state.gear !== -1 && state.u > 0.2 ? inp.brake * car.massKg * 11.4 * car.brakes * totalGrip * tune.brakeMul : 0;
    const engineBrake = inp.throttle < 0.05 && state.u > 1 ? car.massKg * 0.85 : 0;
    const aeroDrag = 0.44 * speedAbs * speedAbs;
    const slopeGravity = -car.massKg * 9.81 * tangentSlope;
    const rollResist = car.massKg * 9.81 * surf.rollDrag * Math.sign(state.u);

    const maxLongTireForce = car.massKg * 9.81 * totalGrip * normalLoad * 1.15;
    let fx = clamp(driveForce - brakeForce - engineBrake, -maxLongTireForce, maxLongTireForce);
    const totalFx = fx + slopeGravity - aeroDrag * Math.sign(state.u) - rollResist;

    // Lateral weight transfer reduces axle capacity through tire load sensitivity.
    const lateralAccelEstimateG = clamp((state.u * state.r) / 9.81, -2, 2);
    const lateralLoadTransfer = clamp(
      (Math.abs(lateralAccelEstimateG) * 0.18) / Math.max(0.6, car.trackWidth),
      0,
      0.38,
    );
    const lateralLoadScale = 1 - lateralLoadTransfer * 0.18;

    // Longitudinal and lateral tire forces share one bounded friction circle.
    const tractionUsage = clamp(Math.abs(fx) / Math.max(1, maxLongTireForce), 0, 1);
    const latCircle = Math.sqrt(Math.max(0, 1 - tractionUsage * tractionUsage));

    // Slip angles & bicycle lateral forces (front & rear axle)
    const lf = 1.28;
    const lr = 1.32;
    const vEff = Math.max(2.5, speedAbs);
    const signU = state.u >= 0 ? 1 : -1;

    // Rolling velocity lateral damping blends cleanly at crawling speed
    const alphaFront =
      speedAbs < 1.2
        ? -state.steer * (speedAbs / 1.2)
        : Math.atan2(state.v + state.r * lf, vEff) - state.steer * signU;
    const alphaRear =
      speedAbs < 1.2
        ? 0
        : Math.atan2(state.v - state.r * lr, vEff);

    // Weight transfer shifts grip under braking/throttle smoothly without abrupt snap
    const longAccelG = clamp((totalFx / car.massKg) / 9.81, -1.0, 1.0);
    const wFront = clamp(0.5 - longAccelG * 0.09, 0.4, 0.6);
    const wRear = 1 - wFront;

    // Drivetrain bias affects rear oversteer / front understeer
    const rearDriveBias = car.drive === 'RWD' ? 0.12 * inp.throttle : car.drive === 'FWD' ? -0.05 : 0.03 * inp.throttle;
    const frontLatMax =
      car.massKg * 9.81 * totalGrip * wFront * normalLoad * latCircle * lateralLoadScale * 1.25;
    const hbGrip = inp.handbrake ? (ctx.hbStyle === 'fullspin' ? 0.24 : 0.36) : 1.0;
    const driftMul = (1.0 / Math.sqrt(Math.max(0.75, car.driftFactor))) * tune.driftGripMul * (1 - rearDriveBias);
    const rearLatMax =
      car.massKg *
      9.81 *
      totalGrip *
      wRear *
      normalLoad *
      latCircle *
      lateralLoadScale *
      hbGrip *
      driftMul *
      1.08;

    const stiffnessF = 6.2 * car.steering;
    const stiffnessR = 4.6 * car.stability;
    const rawFyF = -pacejkaNormalized(alphaFront, stiffnessF) * frontLatMax;
    const rawFyR = -pacejkaNormalized(alphaRear, stiffnessR) * rearLatMax;
    const rawLateralDemand = Math.abs(rawFyF) + Math.abs(rawFyR);
    const lateralCapacity = maxLongTireForce * latCircle;
    const lateralForceScale = Math.min(1, lateralCapacity / Math.max(1, rawLateralDemand));
    const fyF = rawFyF * lateralForceScale;
    const fyR = rawFyR * lateralForceScale;
    const tireLateralDemand = Math.abs(fyF) + Math.abs(fyR);

    if (telemetry) {
      telemetry.longitudinalAccelerationG = totalFx / car.massKg / 9.81;
      telemetry.tireLongitudinalForce = fx;
      telemetry.tireLateralForce = tireLateralDemand;
      telemetry.combinedTireUse =
        Math.hypot(Math.abs(fx), tireLateralDemand) / Math.max(1, maxLongTireForce);
      telemetry.normalLoad = car.massKg * 9.81 * normalLoad;
      telemetry.lateralLoadTransfer = lateralLoadTransfer;
      telemetry.roadOffset = rq.d;
      telemetry.roadRoughness = rq.rough;
      telemetry.surfaceRoughness = roughness;
      telemetry.surfaceGrip = totalGrip;
      telemetry.offroadBlend = offroadBlend;
      telemetry.surface = rq.surface;
      telemetry.weather = ctx.weather;
    }

    // Road banking lateral gravity + normal traction
    const sideDot = -sinH * rq.fx + cosH * rq.fz;
    const bankLateralForce = car.massKg * 9.81 * rq.bank * sideDot * -1;

    // Classic Drift caps tail slip around ~85° with steering carve assist; Full Spin lets 180° happen!
    const yawDamp = -state.r * car.massKg * 0.25 * car.stability;
    let torqueYaw = fyF * lf * Math.cos(state.steer) - fyR * lr + yawDamp;
    if (inp.handbrake && ctx.hbStyle === 'classic') {
      const slipDeg = Math.abs(Math.atan2(state.v, Math.max(2, state.u)));
      if (slipDeg > 1.38) {
        torqueYaw -= Math.sign(state.r) * car.massKg * 140;
      }
    }

    // World-space force integration (eliminates double-Coriolis frame error cleanly)
    const fyBody = fyF * Math.cos(state.steer) + fyR + bankLateralForce;
    if (telemetry) telemetry.lateralAccelerationG = fyBody / car.massKg / 9.81;
    const izz = car.massKg * 1.9;
    const alphaYaw = torqueYaw / izz;

    const prevVxW = cosH * state.u - sinH * state.v;
    const prevVzW = sinH * state.u + cosH * state.v;
    const fxW = cosH * totalFx - sinH * fyBody;
    const fzW = sinH * totalFx + cosH * fyBody;

    let vxW = prevVxW + (fxW / car.massKg) * dt;
    let vzW = prevVzW + (fzW / car.massKg) * dt;
    state.r += alphaYaw * dt;

    // Natural damping at creeping stops
    if (speedAbs < 0.35 && inp.throttle < 0.05 && inp.brake < 0.05) {
      vxW *= 0.85;
      vzW *= 0.85;
      state.r *= 0.7;
    }

    // Countersteer self-aligning stabilizing pull during drifts
    if (Math.abs(state.v) > 2.5 && Math.sign(state.steer) === Math.sign(state.v)) {
      state.r = lerp(state.r, (state.v / Math.max(8, speedAbs)) * -1.4 + state.steer * 1.5, dt * 1.5);
    }

    const nextX = state.x + vxW * dt;
    const nextZ = state.z + vzW * dt;

    // Resolve obstacles (trees, rocks, rails, hedges, signs)
    const hitRes = resolveObstacleCollisions({
      x: nextX,
      z: nextZ,
      vx: vxW,
      vz: vzW,
      rYaw: state.r,
      carRadius: car.body === 'truck' ? 1.05 : 0.92,
      toughness: car.toughness,
      heading: state.h,
      obsHash: ctx.obsHash,
    });

    state.x = hitRes.x;
    state.z = hitRes.z;
    state.h = wrapAngle(state.h + hitRes.rYaw * dt);
    const nCos = Math.cos(state.h);
    const nSin = Math.sin(state.h);
    state.u = nCos * hitRes.vx + nSin * hitRes.vz;
    state.v = -nSin * hitRes.vx + nCos * hitRes.vz;
    if (inp.handbrake && state.u > 2) {
      state.u *= Math.max(0, 1 - dt * 1.45);
    }
    state.r = clamp(hitRes.rYaw, -6, 6);
    state.slip = Math.hypot(state.v, state.r * 1.2) + (inp.handbrake && speedAbs > 3 ? 3.5 : 0);

    const ay = fyBody / car.massKg;

    if (hitRes.hit && state.hitCooldown <= 0) {
      state.hitCooldown = 0.45;
      state.damage = applyCollisionDamage(state.damage, hitRes.hit.damageAdded);
      state.impact = clamp(hitRes.hit.impactSpeed * 0.08, 0.2, 1.0);
      state.lastImpactPct = Math.round(hitRes.hit.damageAdded * 100);
      if (state.damage >= 1) {
        state.damage = 1;
        state.dnf = true;
      }
    }

    // Chassis pitch & roll suspension spring visuals
    const targetPitch = tangentSlope + clamp(-longAccelG * 0.055, -0.09, 0.09);
    const targetRoll = clamp((ay / 9.81) * 0.068 - rq.bank * 0.85, -0.14, 0.14);
    state.pitch = lerp(state.pitch, targetPitch, Math.min(1, dt * 11));
    state.roll = lerp(state.roll, targetRoll, Math.min(1, dt * 12));

    const roughBump = roughness * clamp(speedAbs / 28, 0, 1) * suspensionTravel * 0.28;
    const frontTransfer = clamp(-longAccelG, -1, 1) * suspensionTravel * 0.08;
    const sideTransfer = clamp(lateralAccelEstimateG, -1, 1) * car.trackWidth * 0.035;
    const suspensionTargets = [
      roughBump + frontTransfer + sideTransfer,
      roughBump + frontTransfer - sideTransfer,
      roughBump - frontTransfer + sideTransfer,
      roughBump - frontTransfer - sideTransfer,
    ];
    const suspensionResponse = Math.min(
      1,
      dt * clamp(10 * Math.sqrt(0.22 / suspensionTravel), 7, 18),
    );
    for (let i = 0; i < state.suspensionCompression.length; i++) {
      const target = clamp(suspensionTargets[i], 0, suspensionTravel);
      state.suspensionCompression[i] = lerp(
        state.suspensionCompression[i],
        target,
        suspensionResponse,
      );
    }
  }

  // Advance wheel spins visually
  const spinDelta = (state.u / Math.max(0.2, wheelRad)) * dt;
  const slipBoost = inp.throttle > 0.3 && state.slip > 2 ? 1.35 : 1.0;
  state.wheelSpin[0] += spinDelta * (car.drive !== 'RWD' ? slipBoost : 1);
  state.wheelSpin[1] += spinDelta * (car.drive !== 'RWD' ? slipBoost : 1);
  const rearSpin = inp.handbrake ? 0 : spinDelta * (car.drive !== 'FWD' ? slipBoost : 1);
  state.wheelSpin[2] += rearSpin;
  state.wheelSpin[3] += rearSpin;

  // Check flying finish crossing (only when traveling forward past finishS)
  if (!state.finished && !state.dnf && state.s >= rd.finishS - 0.5 && Math.abs(rq.d) <= rq.e + 6) {
    state.finished = true;
  }
  if (telemetry) {
    telemetry.speedMps = Math.hypot(state.u, state.v);
    telemetry.yawRate = state.r;
    telemetry.slipAngle = Math.atan2(state.v, Math.max(0.1, Math.abs(state.u)));
    telemetry.steeringAngle = state.steer;
    telemetry.gear = state.gear;
    telemetry.rpm = state.rpm;
    telemetry.suspensionCompression =
      state.suspensionCompression.reduce((sum, value) => sum + value, 0) / 4;
    telemetry.airborne = state.air > 0.06;
    telemetry.collisionImpulse = state.impact;
    telemetry.damage = state.damage;
  }
}

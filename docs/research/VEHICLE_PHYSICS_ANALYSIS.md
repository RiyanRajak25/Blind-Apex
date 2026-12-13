# Vehicle Physics Analysis

## 1. Directly Observed Handling & Vehicle Lineup
- **Garage Roster (10 Vehicles)** (local captures `ref-02-garage-ext.jpg`, `ref-03-garage-int.jpg`):
  - Starter **Kestrel R4** (`AWD`, `165 kW`, `1250 kg`, `209 km/h`, `4.3 s` 0–100 km/h) plus 9 unlockable tiers spanning retro 80s RWD coupe (`Marten 16V`), mid-tier classic (`Vandal RS`), AWD rally saloon (`Cyclone S4`), modern rally hatch (`Shrike GT`), heavy offroad pickup (`Tundra Raid`), rear-engine desert raid (`Fennec`), Group B monster, WRC car, and hyper-spec flagship (`ref-02`, `ref-03`, `garage.txt`).
- **Observed Kinematics**:
  - Standing start launches smoothly through automatic upshifts (`1 -> 2` ~42 km/h, `2 -> 3` ~60+ km/h -> `92 km/h` in `ref-08`, shifting animation triggers right-hand reach to sequential shifter in `ref-14`).
  - Steering input turns the 3D steering wheel and IK forearms proportionally (`ref-09`).
  - Off-road gravel exit increases suspension bounce/shake and leads to obstacle collisions (`IMPACT / Damage 12%` in `ref-09`).
  - Selectable **Handbrake Style** (`ref-17`): `CLASSIC DRIFT` (caps rear swing around ~90° so recovering slides stays intuitive) vs `FULL SPIN` (allows full 180° rotation while held).
  - Steering sensitivity slider adapts digital hold-ramp speed separately from analog gamepad/touch-slide curve.

## 2. Inferred Vehicle Simulation Model
From inspecting the public simulation structure (`sec_physics.txt`), the reference intentionally avoids brittle full rigid-body hinge constraints in favor of a tight planar + terrain-following bicycle/four-corner hybrid model:
1. **Local Body Frame (`u` forward, `v` lateral, `r` yaw rate)**:
   - Aerodynamic downforce scales with `u^2` (`down = k * u^2`) plus crest unloading (`gH`: high speed over a convex hill crest reduces effective vertical load `lam` -> floaty crests & jumps).
   - Lateral tire force follows a Pacejka-like curve (`sin(1.35 * atan(B * alpha))`) clamped by remaining traction inside a **friction circle** `sqrt(max(0, 1 - (Fx / maxF)^2))`, naturally coupling braking/throttle saturation with steering bite!
   - Drivetrain torque curves follow realistic RPM bands across 6 sequential ratios with engine braking on lift-off, turbo/power differentiation across AWD/RWD/mid/rear-engine layouts, and shift cutout pauses (`shiftT`).
   - Countersteering & slide control: steering into the skid applies progressive front bite (`carve` + `hbGrip` post-handbrake catch) so players can hold clean four-wheel rally drifts through gravel hairpins without snapping unpredictably.
2. **Terrain & Banking Projection**:
   - World `(x, z)` queries `RoadQuery` (nearest road centerline point `s`, signed lateral offset `d`, local edge half-width `e`, road elevation `y`, slope `sl`, banking gradient `bk`, surface roughness, off-road factor).
   - Road camber/banking injects lateral gravitational weight and rotates surface normal; airborne state suspends tire forces cleanly (no mid-air steering magic!) and triggers landing suspension compression + landing damage/camera jolt if slamming hard.
3. **Obstacles & Damage**:
   - Spatial grid lookup (`eachObstacle`) checks tree trunks, boulders, redwood giants, guard rails, logs, and signs against vehicle capsule radius, resolving positional push-out, tangential scrape, normal restitution bounce, rotational impulse, camera shock, and damage percentage (`0..1`). Damage progressively degrades peak engine power and steering precision (`100%` -> DNF).

## 3. Independently Proposed Implementation (`BLIND APEX — Rally`)
In `src/physics/` (`vehiclePhysics.ts`, `tires.ts`, `collision.ts`, `damage.ts`):
- Strict fixed timestep `FIXED_DT = 1 / 120` s (`accumulator` loop capped against tab-switch spirals, render state linearly/slerp interpolated cleanly between `prevState` and `currState`).
- All 10 original vehicles parameterized via expressive physics descriptors (`mass`, `powerKw`, `peakTorqueNm`, `redlineRpm`, `driveBias` FWD/RWD/AWD, `aeroDownforce`, `frontStiffness`, `rearStiffness`, `handbrakeBias`, `suspensionTravel`, `toughness`, `gearRatios`, `finalDrive`) calibrated so each successor gains real handling character and ~3–4% stage pace progression.
- Surface multipliers (`tarmac`, `compacted gravel`, `loose gravel`, `dirt`, `mud/wet`) combined with weather (`clear`, `overcast`, `fog`, `rain`, `heavy rain`, `sunset`, `night`) and puddle aquaplaning dips.
- Development-only `F8` Physics & Handling Tuning Drawer for live iterative calibration + deterministic unit tests verifying 30/60/144 Hz frame-rate invariance, dry-vs-wet braking distance, AWD vs RWD oversteer response, no mid-air steering, and recovery penalties.

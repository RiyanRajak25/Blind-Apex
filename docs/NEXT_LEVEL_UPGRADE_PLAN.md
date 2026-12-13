# Blind Apex Rally — Visual Upgrade & Rally Physics Plan

## Executive direction

Blind Apex already has a broad playable foundation: deterministic stages, 10 configurable cars, a Three.js renderer, a detailed cockpit, four live cameras, replay, solo and same-screen co-op, weather, procedural audio, and a 120 Hz fixed-step vehicle model. The next step should not be adding more features. It should be making the existing experience feel cohesive, grounded, and authored, while replacing physics approximations that currently prevent vehicle setup and road conditions from expressing their intended character.

**Recommended visual direction:** premium, cinematic rally realism with a restrained authored style. Keep the project's original procedural identity, but improve material response, asset silhouettes, lighting, composition, and motion so it reads as intentional rally art rather than placeholder geometry. Do not mix high-fidelity assets with the current low-detail vegetation without a common art pass.

**Execution order:** establish reliable visual/physics measurements; fix rendering and simulation foundations; upgrade the road and environment; upgrade vehicles and camera; then tune, profile, and validate both Solo Rally and Local Same-Screen Co-op.

## Audit basis and current state

The audit compared source in `src/` with the project state, research, QA report, unit tests, and current captures under `docs/qa/`. The captured menu, garage, cockpit, chase, and night/rain scenes show a recognizable visual identity and working feature breadth. They also show a large quality gap between that breadth and a "visually stunning" finish: tree silhouettes and ground forms repeat, the terrain and cars read as simple procedural geometry, the day sky is sparse, and the night/rain windscreen effects can dominate the forward view.

| Area | Verified foundation | Important limitation to address |
|---|---|---|
| Rendering | Three.js/WebGL2, ACES tone mapping, procedural textures, PBR materials, instanced scenery, environment lighting, optional bloom, auto-resolution, weather and stage-scoped disposal. | The visual pipeline currently has one directional shadow map and a small bloom stack; no AO, deliberate color-grade pass, or true near/mid/far tree LOD. The adaptive quality level mostly gates bloom and shadows rather than scaling the expensive scene features. |
| World | Seeded road, terrain, biome layouts, puddles, roadside props, signs, lamps and vegetation. | Repeated branch-card trees and sparse roadside grass dominate the captured look. Ground detail, vegetation variation, distant landmarks, and weather interaction need a coordinated art pass. |
| Vehicles/cockpit | Parametric vehicle shells, live customization, cockpit instruments, crew, wipers, IK hands and camera-specific scene layers. | Most body panels and several cockpit/crew forms remain visibly block-like. Exterior materials, wheel detail, windshield readability, and the cockpit's large frame elements need polish without losing required visibility. |
| Physics | `FIXED_DT = 1/120`, world-space integration, axle-level lateral forces, a Pacejka-inspired curve, surface grip, handbrake styles, collision damage, and a deterministic tuning panel. | The model is a simplified bicycle/axle model, not suspension/tire simulation. In `tires.ts`, `looseRough` is calculated but not consumed. `VehicleConfig.suspensionTravel` is not used by the physics. Main-loop camera roughness is fixed at `0.45` instead of using the road sample. Lateral load transfer, wheel-level traction, and per-car yaw inertia are absent. |
| Validation | Current-worktree typecheck, lint, 12 unit tests, build, and release packaging pass. Existing QA docs describe browser and visual checks. | Current physics tests mainly check a straight-line frame-rate invariant, wet-vs-dry braking, reset/collision basics, and an autopilot finishing stages with terrain and obstacles disabled. That is not sufficient evidence of player-facing handling quality across cars, inputs, surfaces, and jumps. Hardware and sustained mobile performance remain unverified. |

### Rendering foundation item to fix first

`WorldRenderer.resize()` gives the composer dimensions that have already been multiplied by DPR and resolution scale. The Three.js `EffectComposer` also tracks a pixel ratio and multiplies its supplied dimensions. Because the composer is recreated after the renderer may already have a non-1 pixel ratio (for example, on a later stage load), Enhanced mode can allocate render targets at a multiplied resolution. Verify this with `renderer.getPixelRatio()` and composer target dimensions on DPR 1 and 2, then use one consistent convention: pass logical CSS dimensions and explicitly synchronize composer pixel ratio, or pass physical dimensions with composer pixel ratio fixed at 1. Add a regression test/manual check for stage reloads and adaptive-resolution changes. This is both a correctness and GPU-memory/frame-time priority.

## Visual implementation roadmap

### V0 — Establish the quality bar and protect the foundations

1. Capture a reproducible baseline at fixed viewport, camera, quality preset, DPR, stage seed, and gameplay time for: menu/garage; dry daylight; sunset; fog; night; heavy rain; Cockpit and Chase; Solo and Co-op.
2. Record frame-time percentiles, draw calls, triangles, texture memory, shader compile stalls, and stage-load/restart memory. Keep the existing short headless sample labelled as such; do not treat it as a device certification.
3. Fix and test the EffectComposer sizing issue above. Add one renderer diagnostics view for effective resolution, active quality tier, shadow state, draw calls, and GPU resource counts.
4. Define a shared art direction sheet: palette by biome/weather, material roughness ranges, vegetation scale, fog distance, light temperature, camera exposure, HUD safe areas, and reference screenshots generated from this game.

**Exit gate:** identical capture conditions produce comparable screenshots and metrics; no DPR-dependent resolution multiplication; no rendering or resource growth across 10 stage reloads.

### V1 — Lighting, color, and composition

1. Replace per-weather isolated color choices with a coherent daylight model: sky/horizon gradient, sun position, ambient fill, exposure, fog color/density, and shadow softness should agree. Give clear, overcast, sunset, fog, rain, and night distinct but controlled palettes.
2. Add a restrained enhanced post stack in order: color grading/contrast, optional ambient occlusion, subtle bloom, and optional vignette. Keep bloom limited to lamps, headlamps, and gauge highlights; protect road markings and HUD legibility. Keep a clean Performance path.
3. Improve headlight and streetlamp falloff and their response to fog/rain; use selective, distance-limited dynamic lights rather than adding many full-scene lights.
4. Tune windshield opacity, droplets, streak density, wiper-cleared arcs, and rain streak brightness together. Preserve a clear driving corridor in front of the car, especially at night.

**Exit gate:** no clipped highlights or crushed road detail in reference scenes; cockpit road remains readable in heavy rain/night; Performance tier retains the same exposure and a coherent image without post-processing.

### V2 — Road, terrain, and environment art

1. Upgrade gravel, dirt, tarmac, mud, grass, bark, and rock materials with authored procedural albedo/normal/roughness detail at multiple scales. Remove visible repetition and prevent road/terrain seams. Keep texture creation deterministic and owned by the project.
2. Replace the single repeated tree-card look with a small set of species-specific silhouettes and branching profiles. Add wind response, controlled color/scale variation, and near/mid/far LOD (full model, cheaper cluster, distant impostor). Use alpha-tested foliage and measured shadow casting to limit overdraw.
3. Enrich route dressing with local landmarks, cut banks, rocks, ruts, gravel shoulders, tire spray/dust interaction, and biome-specific vegetation. Keep the racing line and signs readable; use seeded placement so captures and replays remain reproducible.
4. Give each stage a composed horizon and silhouette: layered distant terrain, controlled atmospheric depth, and a few recognizable landmarks instead of an undifferentiated forest wall.
5. Improve wet surfaces with restrained puddle reflections, wet/dry transitions and wheel spray that follows surface and speed. Avoid broad mirror-like surfaces that look metallic.

**Exit gate:** every curated biome has a distinct road-side silhouette and material response; no visible tiling at normal driving distance; stage seeds stay deterministic; vegetation/particles meet the performance budget.

### V3 — Car and cockpit presentation

1. Refine the parametric car shell topology and normals, windshield/glass, wheel arches, lights, trim, underbody, tires, rims, brake discs, mudflaps, and suspension-visible wheel wells. Make body style and scale immediately distinguishable across the 10 cars.
2. Improve paint response by finish type (gloss, metallic, matte, pearl) and align liveries/decals to body UVs. Keep customization live without shader recompilation or leaking generated textures.
3. Replace blocky cockpit shapes with more believable material transitions, instrument labels, seat/harness shapes, glove/arm proportions, mirror reflections, and windscreen framing. Preserve clear forward sightlines in Cockpit camera.
4. Add restrained, physically motivated animation: wheel travel, chassis pitch/roll, wipers, steering, shifter/handbrake, crew motion, brake lights, and dust/water response. Effects must follow simulated state, not independent random motion.
5. Improve Garage composition: neutral studio/trackside lighting, a readable floor/contact shadow, controlled orbit framing, and a dedicated vehicle showcase rather than relying on the gameplay scene as a showroom.

**Exit gate:** all 10 silhouettes and finishes are legible in Garage and gameplay; cockpit HUD/instruments remain readable; all cameras and customization states are checked for clipping.

### V4 — Camera, HUD, and moment-to-moment feedback

1. Tune Cockpit as the default: road-first framing, restrained head-look and speed FOV, correctly driven acceleration/braking surge, filtered chassis motion, and configurable shake. Derive camera roughness from the actual road/surface state rather than a constant.
2. Smoothly improve Chase framing and obstacle/terrain clearance; give replay Roadside and Helicopter cameras deliberate placements and cuts that keep the car on screen.
3. Tighten HUD hierarchy: timer/distance, pacenote, speed/gear, damage and inputs. Use consistent type scale, spacing, contrast, safe-area placement, and optional reduced-motion/readability settings. Keep the same information usable in Co-op when the live map is present.
4. Add polished feedback for launch, shifts, grip loss, collision, landing, finish, and replay. Use light, sound, camera, particles, and HUD as one feedback event rather than stacking unrelated effects.

**Exit gate:** both Solo and Co-op remain readable at desktop and mobile landscape sizes; no HUD overlaps camera-critical road or each other; replay exports preserve framing and legibility.

### V5 — Performance tiers and visual QA

Implement an actual quality ladder rather than only disabling bloom/shadows: render scale, shadow distance/map quality, foliage LOD/density, grass count, particle count, reflection/AO/bloom features, and per-frame update costs should have explicit tiers. Add hysteresis and only raise quality after sustained headroom. Keep shader prewarm before countdown.

Proposed targets at 1280×720 (measure on named hardware and report percentiles):

| Preset | Target |
|---|---|
| Performance | 55–60 FPS on the reference desktop/iGPU set; no long stalls during stage driving. |
| Enhanced | 45–60 FPS on the same set, with expensive effects stepping down before input or frame pacing degrades. |
| Both | Initial payload remains below the current 20 MB platform threshold; 10 warm stage reloads do not show upward GPU-resource or heap trends. |

Use the browser QA tooling for consistent screenshots and add a visual matrix for all weather, four live cameras, Garage inside/outside, Solo, and Co-op. Run physical-device/mobile checks before making platform-performance claims. Keep reference research captures out of runtime assets and preserve source/license provenance for every new asset.

## Dedicated rally-physics correction plan

### P0 — Instrument and characterize before tuning

1. Add a deterministic scenario runner and telemetry export for speed, longitudinal/lateral acceleration, yaw rate, slip angle, steering angle, gear/RPM, tire-force demand, normal loads, suspension travel, road offset, surface/weather, airborne state, collision impulses, and damage.
2. Define baseline scripts for launch/0–100, braking from fixed speeds, constant-radius circles, slalom, lift-off, power-on oversteer, handbrake turn, off-road transition, crest/jump/landing, and barrier scrape.
3. Test the same scenarios on gravel, dirt, tarmac, rain, heavy rain, and puddles for representative FWD/RWD/AWD cars plus light/heavy vehicles.
4. Preserve a fixed 120 Hz simulation step and input/state replay so tuning changes are comparable. Separate visual smoothing from physics state.

**Exit gate:** each run is reproducible and reports both numerical metrics and a short player-facing interpretation; existing good behavior is recorded before changing force equations.

### P1 — Make tire capacity, road surface, and load coherent

1. Refactor tire calculations into an explicit per-axle (then per-wheel if needed) model with normal load, longitudinal force, lateral force, slip, and a combined traction limit. Apply the combined limit to *all* longitudinal forces, including braking, engine braking, slope, and drag, rather than only the current drive/brake intermediate.
2. Use a smooth, measured slip-force curve with a controllable peak and post-peak falloff. Keep the current Pacejka-inspired curve if it proves controllable; the goal is calibrated response, not a named formula.
3. Add lateral load transfer and load sensitivity so tire capacity changes with lateral acceleration. Derive yaw inertia from mass and vehicle dimensions/weight distribution rather than the same fixed `mass * 1.9` multiplier for every car.
4. Use `RoadSample.rough`, surface-map wear/ruts, and the currently unused roughness output to drive bounded grip variation, vibration, and suspension excitation. Blend between road and off-road grip over a small distance instead of switching abruptly at the road edge.
5. Apply wetness and puddle grip loss as speed-sensitive tire behavior with bounded aquaplaning; validate wet braking and cornering separately.

**Exit gate:** combined braking/steering consumes shared grip; dry/wet and surface differences are monotonic and stable; transitions do not cause discontinuous yaw or steering response.

### P2 — Add suspension and terrain response using existing car data

1. Introduce a simplified four-corner suspension/contact model aggregated into front/rear axle forces. It need not become a general rigid-body engine. Use each car's `suspensionTravel`, mass, ride height, and tuning to determine compression, damping, bump-stop behavior, and contact loss.
2. Couple pitch and roll to suspension displacement and actual acceleration. Keep visual state derived from the simulated chassis; remove the current camera's fixed roughness proxy.
3. Model road curvature/grade and crest load changes through normal load, then let tires lose contact naturally. Airborne steering should affect orientation only as justified by angular inertia/aero, not create tire grip.
4. Make landing impulse depend on wheel contact, vertical speed, suspension travel, and chassis toughness; distinguish a soft landing from bottoming-out.

**Exit gate:** small bumps are absorbed, large landings are costly, crests unload grip predictably, and cars with longer travel visibly and measurably tolerate rough terrain better.

### P3 — Give each drivetrain and input style a real handling identity

1. Apply torque through drivetrain-specific front/rear axle shares and traction limits. Add wheel-speed/slip behavior sufficient to distinguish wheelspin and lockup; keep the engine/RPM/gear model consistent with vehicle power and gearing.
2. Calibrate steering angle, response rate, self-aligning force, yaw damping, and stability by speed and vehicle setup. Remove or replace the current unconditional countersteer assist only after scenario tests show the desired behavior.
3. Implement handbrake as a rear-axle force/lock event with yaw response. Preserve Classic Drift and Full Spin as player-facing presets, but avoid hard yaw impulses as the primary control mechanism.
4. Verify keyboard digital ramping, gamepad analog steering/triggers, touch steering, manual gears, reverse, and steering-assist behavior independently.

**Exit gate:** FWD tends toward power understeer, RWD can rotate on throttle, AWD has useful traction without being universally dominant; all remain recoverable with countersteer and consistent across supported inputs.

### P4 — Collisions, damage, and recovery

1. Replace a single generic circle response where needed with oriented vehicle bounds or a small set of contact points; retain a spatial hash for broad phase. Give rails, hedges, signs, rocks, and trees different restitution/friction/damage behavior.
2. Prevent repeated barrier contacts from producing unstable velocity or damage cascades. Track impact events per contact and make cooldown/state transitions explicit.
3. Keep damage effects understandable and recoverable; define repair/restart behavior, retirement threshold, and the time-vs-damage tradeoff.
4. Keep recovery at `+5 s` unless playtests show otherwise; verify it resets suspension, yaw, gear, steering, and accumulated impact state without silently erasing intended damage.

**Exit gate:** scrapes differ from frontal impacts; damage is repeatable for the same impact; reset cannot launch, trap, or leave stale input/suspension state.

### P5 — Tune the fleet and release only from evidence

1. Tune a starter car first, then calibrate every vehicle against the same surface/weather scenarios. Preserve meaningful FWD/RWD/AWD, mass, power, wheelbase, suspension, and drift differences; do not make unlock tiers faster solely by inflating grip.
2. Add tests for 30/60/120/144 Hz render schedules using the same fixed-step input trace; deterministic replay; braking and cornering order across surfaces; steering/slalom stability; handbrake styles; jump/landing; collisions; recovery; and all 10 cars.
3. Extend stage navigation tests to include terrain and obstacles, multiple cars, reverse routes, and varied seeds. Keep autopilot tests but do not use them as a substitute for human handling evaluation.
4. Run playtests with keyboard, gamepad, and touch. Record the scenario, car, settings, input device, build, and observed issue for every tuning change.

**Exit gate:** no regression in fixed-step determinism; all cars pass the scenario suite; all curated stages are finishable in Solo and Co-op; real players can intentionally rotate, catch, brake, and recover the starter car without unpredictable snap behavior.

## Release gates and sequencing rules

1. Do not begin detailed vehicle polish before the renderer sizing and frame-capture baselines are stable.
2. Do not tune car values against a test that omits road roughness, terrain, or obstacles; do not change multiple physics subsystems in one unmeasured pass.
3. For any camera, input, or physics change, exercise both Solo Rally and Local Same-Screen Co-op. For visual changes, capture the same camera/stage/weather matrix before and after.
4. Preserve deterministic generation, offline play, bounded local storage, the existing platform payload budget, and original-source/license provenance.
5. After meaningful implementation milestones, update `docs/PROJECT_STATE.md`, `docs/BUG_TRACKER.md`, `docs/QA_REPORT.md`, and the relevant research/asset provenance records with measured—not aspirational—results.

## First implementation batch

1. Fix and regression-test Enhanced render-target sizing at DPR 1/2, including stage reloads.
2. Add baseline screenshot/performance capture metadata and a reproducible physics telemetry scenario runner.
3. Add regression tests demonstrating that `suspensionTravel`, road roughness, lateral load, and shared tire capacity affect simulation outputs.
4. Implement smooth road-edge grip, actual roughness consumption, and a calibrated combined tire-force limit before any global grip retuning.
5. Re-capture the same visual and handling scenarios; only then set targets for the larger environment and vehicle art passes.

### First-batch implementation status

Implemented and verified in the current worktree:

- `WorldRenderer` now synchronizes the composer's pixel ratio and logical CSS size. Unit coverage exercises DPR 1/2, recreated composers, and adaptive resolution scales without multiplying physical target dimensions twice. Physical-device GPU validation remains open.
- Visual QA writes `docs/qa/visual-baseline.json` with browser, viewport, DPR, capture names, page/console errors, and a headless frame-time sample. The latest 1280×720 cockpit sample measured median 33.2 ms / p95 50.4 ms; do not interpret this as hardware certification.
- `tests/helpers/physicsScenarioRunner.ts` produces deterministic telemetry samples with generated terrain and obstacle context. New regression tests cover road-edge blending, roughness and suspension-travel response, lateral load sensitivity, and the combined tire-force bound.
- Road roughness now informs surface grip, wheel suspension offsets, and cockpit camera shake; lateral load transfer reduces available lateral capacity; steering and longitudinal tire forces share a bounded friction circle. No fleet-wide grip retuning was applied.
- The latest browser chain passed for Solo and Co-op paths. The two co-op career runs finished but recorded 56% and 78% damage; safer controller behavior and human handling review remain open.

The broader environment/vehicle art roadmap, full four-corner contact loads, device profiling, and night/rain visibility work are still future phases.

### V1 visual implementation update

The first lighting/readability slice is implemented: Enhanced mode now applies a weather-aware color grade and restrained vignette before bloom; bloom strength steps down at night and in rain. The windscreen shader uses fewer, dimmer droplets/streaks and softens them through the central view, while world-rain brightness is reduced outside the headlight cone. The latest 1280×720 headless sample recorded median 33.2 ms / p95 50.4 ms with no page or console errors. Headless frame-time variance reinforces that these figures are not device certification.

The existing sky gradient and per-weather environment palettes remain the lighting base. Ambient occlusion, a wider daylight/biome art pass, more detailed lamp falloff, physical-device profiling, and the complete night/rain visual matrix are not yet implemented.

# Engineering Implementation Plan — BLIND APEX — Rally

## Target Modular Architecture (`src/`)
To deliver genuine commercial polish matching or exceeding `pacenoterally.com` with clean maintainability and strict separation of concerns, refactor `src/` into cohesive single-responsibility modules:

```text
src/
├── main.ts                 # Bootstrapping, orchestration loop, fixed-step physics + interpolated render
├── style.css               # Cohesive motorsport UI styling (dark slate, crisp display type, safety orange)
├── config/
│   ├── stages.ts           # 16 curated curated stage definitions + biomes + weather profiles
│   ├── vehicles.ts         # 10 distinct vehicles: chassis proportions, kits, trims, physics & gearboxes
│   ├── customization.ts    # Swatches, finishes (gloss/metallic/matte/pearl), liveries, rims, lamp pods, seats
│   └── progression.ts      # Fair earnable economy, medal targets, unlock criteria, achievements & daily/stage challenges
├── core/
│   ├── math.ts             # Deterministic PRNG (Mulberry32), smoothstep, lerp, clamp, 2D noise, spline math
│   ├── events.ts           # Lightweight typed event bus
│   └── state.ts            # Application & stage state machine
├── procedural/
│   ├── roadGenerator.ts    # Radius-grade + clothoid spline road, 32 m spatial intersection guard, banking, Hermite hills
│   ├── roadQuery.ts        # Fast hierarchical O(1) centerline query (s, lateral d, edge half-width e, y, slope, bank)
│   ├── surfaceMap.ts       # Racing line wear, ruts, braking ripples, corner-cut mud, narrowing & puddle seeds
│   ├── sceneryLayout.ts    # Chunked conifers, birches, larches, redwood giants, hedgerows, boulders, rails, lamps, signs
│   └── validator.ts        # Automated 1,000-seed invariant verification (no crossings, finite bounds, note alignment)
├── physics/
│   ├── tires.ts            # Pacejka-like lateral grip, friction circle coupling, surface & wetness multipliers
│   ├── vehiclePhysics.ts   # 120 Hz fixed-step world-space (x, z) chassis, aero downforce, crest unload, weight transfer, AWD/RWD/FWD
│   ├── collision.ts        # Spatial-hash circle collision vs trees, boulders, redwoods, hedges, rails & posts
│   └── damage.ts           # Structural impact & landing damage, progressive power/steering degradation, DNF check
├── vehicles/
│   ├── VehicleMesh.ts      # Multi-profile lofted shell + shader paint/finish/livery/door-number/mud + flares/wings/kits/lamps
│   ├── CockpitBuilder.ts   # Layered 3D cabin: sculpted dash, switches, Halda tripmeter, roll cage, FIA seats, harnesses, mirrors, wipers
│   ├── DashboardCanvas.ts  # High-contrast backlit analog/TFT gauge cluster & passenger tripmeter CanvasTexture renderers
│   └── DriverIK.ts         # Two-bone IK arms + articulated gloves (wheel grip, steering wrap, shift-knob reach, handbrake pull, co-driver head + tablet)
├── rendering/
│   ├── Textures.ts         # Procedural high-res PBR albedo/normal/roughness maps (gravel, tarmac, grass, bark, needle cards, carbon, road signs)
│   ├── Shaders.ts          # onBeforeCompile injections: stochastic rotated tile-free ground/road blending, rut wear, standing reflective puddles, rain glass refraction
│   ├── SkyDome.ts          # Procedural gradient sky, sun disc, dusk haze, fog scattering & volumetric cone/glow
│   ├── SceneryRenderer.ts  # Distance-chunked 3D branch-card trees + billboard impostors, 3-ring GPU parted grass, hedges, fences, distant peaks
│   ├── Particles.ts        # Gravel dust roostertails, water spray, velocity-slanted rain streaks (spotlight-lit at night) & puddle splashes
│   └── WorldRenderer.ts    # Tiered Three.js WebGL2 pipeline (Performance + Enhanced), ACES Filmic, CSM/directional shadows, bloom, adaptive quality + dynamic resolution + warm disposal
├── pacenotes/
│   ├── generator.ts        # Geometry-derived clothoid corner/crest/jump extraction, chaining & reverse flipping
│   ├── formatter.ts        # Realistic (hairpin, 1..6 + distances) & Casual (words, then) formatters + color grades
│   └── scheduler.ts        # Car-capability callCap speed caps & 85% braking distance lookahead (Earlier/Normal/Later) + urgent warnings
├── codriver/
│   ├── TabletMap.ts        # Live scrolling co-driver tablet CanvasRenderer (100/200 m ticks, bend coloring, speed, heading cursor)
│   └── CoDriverController.ts # Local same-screen co-op interactive controls (J/K call/repeat, quick prompts) & AI timing coordination
├── camera/
│   └── CameraRig.ts        # 4 live cameras (Cockpit default w/ Q/E look + corner look + pitch/surge/shake + FOV speed widen, Hood, Bumper, Chase) + Replay angles & Garage orbit
├── input/
│   └── InputManager.ts     # Keyboard, Gamepad API (analog triggers/sticks + UI navigation), Pointer multi-touch (analog slider + dual pedal/handbrake zones)
├── audio/
│   ├── EngineDSP.ts        # Web Audio AudioWorklet synthesis (cylinder firing order, unequal headers, exhaust combs, straight-cut gear whine, turbo spool/BOV/overrun pops) + fallback
│   ├── FoleyAudio.ts       # Gravel/tarmac skid, wind rush, rain in-cabin roof vs outside downpour, tire spray, wiper motor/swish/knock, impacts, beeps, Rev It demo
│   └── VoiceController.ts  # Expanded local CC0 co-driver voice atlas (calls.wav) + compressor/sidechain ducking + Web Speech fallback
├── replay/
│   ├── Recorder.ts         # Fixed-interval trajectory + input/event ring recorder (ghosts + full replay)
│   ├── GhostCar.ts         # Translucent ghost car playback from local personal bests
│   └── VideoExporter.ts    # Optional MediaRecorder WebM/MP4 1080p local replay export
├── persistence/
│   └── Storage.ts          # Schema-versioned, quantized & bounded JSON save state + v1/v2 migration + corruption recovery
├── platform/
│   └── CrazyGamesAdapter.ts # Guarded CrazyGames SDK v3 integration (loading/gameplay/data/ad/muteAudio/happytime, offline fallback)
├── ui/
│   └── Screens.ts          # Main menu, Mode picker, Stage lobby + preview map, 3D Garage + Customize, Results, Pause, How To Play, Settings, HUD
└── dev/
    └── TuningPanel.ts      # Dev-only F8 physics/suspension/grip live tuning drawer (stripped in production build)
```

## Phased Execution Roadmap
1. **Phase 1 (Complete)**: Deep REA inspection, live CDP screenshots (`ref-01`..`ref-18`), CrazyGames SDK v3 verification, and 12 `docs/research/*.md` documents.
2. **Phase 2 — Playable Core Vertical Slice**: Modular scaffold + true `(x, z)` clothoid/spatial-grid/banked road generator + 120 Hz Pacejka/friction-circle world-space physics + full 3D Kestrel R4 + layered 3D cockpit with IK arms, live gauges, wipers, 4 camera views, realistic procedural PBR gravel/trees/grass, AI pacenotes, `F8` tuning panel, and core unit tests.
3. **Phase 3 — Stages, Weather, Collisions & Local Co-op**: All 16 curated stages + Custom Seed builder, all 7 weather/time conditions (fog, dusk, night dipped + high-beam spotlights, slanted rain + puddles + windshield droplets/wipers), obstacle collisions + power-degrading damage + `R` reset (`+5 s`), and interactive Same-Screen Co-op tablet + `J/K` controls.
4. **Phase 4 — Vehicles, 3D Garage, Audio & Progression**: All 10 distinct vehicles + body/cockpit variants, 3D Orbit Garage (Outside/Inside/Rev It + full live customization swatches), `EngineDSP` AudioWorklet + expanded `calls.wav` + Foley buses, local credit economy + medals + challenges + Replay/Ghost/Video export.
5. **Phase 5 — Visual & Atmospheric Polish**: Enhanced vs Performance tiers, rotated stochastic PBR shaders, multi-card 3D conifers/redwoods/birches/larches + billboard LODs, 3-ring GPU parted grass, hedgerows, rocks, rails, street lamps, CSM/directional shadows, bloom, tone mapping.
6. **Phase 6 — Performance & Memory Engineering**: Pre-warm pipeline, geometry merging (`<= 120` draw calls target), adaptive resolution & auto-quality ladder, strict disposal verified over 10 consecutive stage restarts, `< 10–20 MB` initial bundle budget.
7. **Phase 7 — CrazyGames SDK v3 Integration**: Script tag + resilient async init, loading/gameplay lifecycle transitions, `muteAudio` priority override, cloud-synced `data` storage, Basic Launch (`VITE_ENABLE_ADS=false`) & Full Launch (`VITE_ENABLE_ADS=true`) ad handling, zero custom fullscreen button.
8. **Phase 8 — Automated QA, Submission Media & Release**: Typecheck, ESLint, Vitest (physics, 1,000-seed topology, progression/save bounds, CrazyGames SDK), Playwright E2E (solo, same-screen co-op, camera verification, touch, gamepad, offline/nested-path iframe, memory checks), submission art (`1920x1080`, `800x1200`, `800x800` + clips), validated `release/blind-apex-crazygames.zip`.

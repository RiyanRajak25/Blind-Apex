<p align="center">
  <img src="./assets/readme/hero.png" width="100%" alt="Blind Apex Rally — WebGL2 client-side rally simulator featuring 120 Hz Pacejka physics, 3D IK cockpit, and same-screen 2-player co-op">
</p>

<p align="center">
  <img src="./assets/readme/typing-tagline.gif" width="900" alt="120 Hz Pacejka Physics · 16 Procedural Stages · Offline Voice · 2P Co-op">
</p>

<p align="center">
  <img src="./assets/readme/wave-header.gif" width="100%" alt="Animated rally orange wave telemetry divider">
</p>

<p align="center">
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-6.0_Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 6.0 Strict badge"></a>
  <a href="https://threejs.org/"><img src="https://img.shields.io/badge/Three.js-WebGL2_%2B_Composer-0C110F?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js WebGL2 badge"></a>
  <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-8.4_ESM_Bundle-9135FF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8.4 badge"></a>
  <a href="https://vitest.dev/"><img src="https://img.shields.io/badge/Vitest-19%2F19_Passed-22C55E?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest 19 passed badge"></a>
  <a href="#04--quickstart--controls"><img src="https://img.shields.io/badge/Physics-120_Hz_Fixed_Step-FF6B1A?style=for-the-badge" alt="120 Hz Fixed Step Physics badge"></a>
</p>

<p align="center">
  <a href="#01--showroom--modes"><b>Showroom &amp; Modes</b></a> ·
  <a href="#02--engine--architecture"><b>Engine &amp; Physics</b></a> ·
  <a href="#03--fleet--stages"><b>10 Cars &amp; 16 Stages</b></a> ·
  <a href="#04--quickstart--controls"><b>Quickstart &amp; Controls</b></a>
</p>

---

**Blind Apex — Rally** is a standalone, zero-backend **WebGL2 + TypeScript** rally simulator featuring a full **Layer-2 3D cockpit** with articulated 2-bone IK crew arms, offline **AudioWorklet engine synthesis &amp; eSpeak NG co-driver speech** (`calls.wav`), **16 curated + seeded clothoid stages**, **10 tunable vehicles**, and **same-screen 2-player co-op** with a live passenger roadbook (`J` / `K`).

> Run with a static web server (`npm.cmd run dev` or `vite preview`) — modern browsers block ES module imports over `file://`. Full provenance and licenses live in [`ASSET_MANIFEST.json`](ASSET_MANIFEST.json), [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), and [`LICENSES/`](LICENSES/).

---

<a id="01--showroom--modes"></a>
<p align="center">
  <img src="./assets/readme/section-01.svg" width="100%" alt="01 · Showroom and Modes — Cockpit, Garage and 4-Camera Showcase">
</p>

<p align="center">
  <img src="./assets/readme/showcase-wall.png" width="100%" alt="Live WebGL2 captures of Blind Apex Rally showing 3D Garage exterior, Layer-2 Cockpit interior with IK crew, Stage Selector with 2D Spline Preview, and Solo Cockpit HUD">
</p>

<p align="center">
  <img src="./assets/readme/bento-capabilities.svg" width="100%" alt="Four-pillar simulation and gameplay architecture Bento grid">
</p>

### Camera Systems, 2P Co-op & 3D Showroom Customization

| Surface / System | Modes &amp; Interactive Features | Source Module |
| :--- | :--- | :--- |
| **Live Cameras (`C`)** | Defaults to full 3D **Cockpit** (`Q/E/B` head look, corner anticipation, speed-widened FOV, brake/accel surge); cycles `Cockpit → Hood → Bumper → Chase` | `src/camera/CameraRig.ts` |
| **Layer-2 Cockpit** | Roll cage, FIA seats &amp; 5-point belts, four LCD/LED/analog gauge styles, Halda/TFT tripmeter, sequential shifter, animated IK driver &amp; passenger arms, windscreen rain droplets &amp; 2-speed wipers | `src/vehicles/CockpitBuilder.ts`, `DriverIK.ts`, `DashboardCanvas.ts` |
| **Same-Screen 2P Co-op** | Rotating heading-up `LIVE MAP` canvas (`50 m` / `100 m` ticks, corner severity colors) synced with passenger `J` (call next) and `K` (repeat last) speech triggers | `src/codriver/TabletMap.ts` |
| **3D Garage &amp; Customizer** | Orbit (`Outside` / `Inside` / `Rev It` engine demo), `22` paint swatches, `4` finishes (`Gloss`, `Metallic`, `Matte`, `Satin Pearl`), `8` liveries, race numbers, rims, white/yellow light pods &amp; interior colors | `src/config/customization.ts`, `VehicleMesh.ts` |
| **Replay &amp; Video Clip** | `60 Hz` `RunRecorder` binary-search scrubbing across `Chase`, `Roadside`, `Elevated`, and `Cockpit` angles plus local WebM export (`MediaRecorder`) and quantized `≤ 2,048`-frame ghost saves | `src/replay/Recorder.ts`, `VideoExporter.ts`, `GhostCar.ts` |

---

<a id="02--engine--architecture"></a>
<p align="center">
  <img src="./assets/readme/section-02.svg" width="100%" alt="02 · Engine Architecture — 120 Hz Physics, AudioWorklet and Pacenotes">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/arch-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/arch-light.svg">
    <img src="./assets/readme/arch-light.svg" width="100%" alt="Blind Apex client-side system architecture linking UI screens, 120 Hz game loop, procedural tracks, Pacejka physics, WebGL2 renderer and offline audio">
  </picture>
</p>

### Procedural Clothoids, Pacejka Physics & Co-Driver Scheduling

1. **Non-Self-Intersecting Procedural Stages (`roadGenerator.ts`):** Integrates `2 m` clothoid-radius stations using a `36 m` spatial-hash self-intersection guard (`1,000 / 1,000` random seeds verified), layered with Hermite elevation, banking, Gaussian jumps, blind crests, puddles, stone rails, hedges, redwood trunks, and signage.
2. **Physics-Aware Pacenote Scheduler (`generator.ts`, `scheduler.ts`):** Classifies continuous curvature into `0 (Hairpin)` – `6 (Slight)` corners with `long`, `tightens`, `opens`, `over crest`, and `-> into` chaining, triggering vocal calls based on live speed vs. corner friction cap `callCapSpeed()` (`BRAKE!` alarm if approaching above `1.42×` corner limit).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/pacenote-pipeline-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/pacenote-pipeline-light.svg">
    <img src="./assets/readme/pacenote-pipeline-light.svg" width="100%" alt="Procedural stage generation, pacenote extraction, and AI versus 2-player same-screen dispatch flowchart">
  </picture>
</p>

3. **Tire Grip, Damage & Audio DSP (`tires.ts`, `vehiclePhysics.ts`, `EngineDSP.ts`):** Simulates `120 Hz` combined longitudinal/lateral Pacejka grip (`peakShapeC = 1.38`), wheel suspension displacement, obstacle impacts (`36%` power / `14%` grip degradation at max damage), and real-time `EngineDSP` AudioWorklet synthesis alongside `calls.wav` (offline mono eSpeak NG phrase atlas with compressor ducking).

<p align="center">
  <img src="./assets/readme/tires-code.png" width="780" alt="TypeScript source of computeOffroadBlend, computeSurfaceGrip, and pacejkaNormalized from src/physics/tires.ts">
</p>

<p align="center">
  <img src="./assets/readme/tech-stack.svg" width="100%" alt="Blind Apex client-side TypeScript, Three.js WebGL2, Vite, Vitest, Playwright, ESLint and Canvas stack cards">
</p>

---

<a id="03--fleet--stages"></a>
<p align="center">
  <img src="./assets/readme/section-03.svg" width="100%" alt="03 · Fleet and Stages — 10 Rally Cars, 16 Curated Stages and Telemetry">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/roster-grades-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/roster-grades-light.svg">
    <img src="./assets/readme/roster-grades-light.svg" width="100%" alt="Comparison charts of all 10 rally cars by engine power and 0-100 time alongside clothoid turn radii for pacenote grades 0 through 6">
  </picture>
</p>

### Complete 10-Car Rally Garage (`src/config/vehicles.ts`)

| Vehicle | Class &amp; Drive | Output · Mass | Top Speed · `0–100` | Audio / Hardware Character | Price |
| :--- | :---: | :---: | :---: | :--- | :---: |
| **Cinder S** | Hatch · `AWD` | `165 kW` · `260 Nm` · `1,240 kg` | `209 km/h` · `4.3 s` | `4`-cyl turbo, `0.35` dogbox whine | `0 CR` |
| **Marten 16V** | Saloon · `RWD` | `178 kW` · `248 Nm` · `1,090 kg` | `214 km/h` · `4.6 s` | Naturally aspirated `8,100` RPM twin-cam | `1,200 CR` |
| **Tern GT** | Coupe · `RWD` | `214 kW` · `295 Nm` · `985 kg` | `222 km/h` · `4.1 s` | `6`-cyl `8,200` RPM widebody, `4` rally pods | `5,500 CR` |
| **Tor Mk II** | Saloon · `AWD` | `248 kW` · `410 Nm` · `1,320 kg` | `229 km/h` · `3.7 s` | Boxer rumble (`0.0055` header spread) + antilag | `9,000 CR` |
| **Vale R2** | Hatch · `FWD` | `215 kW` · `280 Nm` · `1,015 kg` | `224 km/h` · `4.0 s` | `8,800` RPM tarmac pocket-rocket, TFT dash | `12,500 CR` |
| **Karst Raid** | Truck · `AWD` | `315 kW` · `590 Nm` · `1,740 kg` | `226 km/h` · `3.9 s` | `8`-cyl rally raid, `0.32 m` suspension travel | `17,500 CR` |
| **Fennec Raid** | Raid · `RWD` | `298 kW` · `390 Nm` · `1,180 kg` | `236 km/h` · `3.6 s` | `6`-cyl `0.52` boost + antilag, `1.22` drift factor | `24,000 CR` |
| **Rook B4** | Retro · `AWD` | `390 kW` · `540 Nm` · `1,140 kg` | `246 km/h` · `3.0 s` | `5`-cyl Group B (`0.98` boost + antilag bangs) | `32,000 CR` |
| **Finch WRC** | Rally · `AWD` | `375 kW` · `510 Nm` · `1,190 kg` | `248 km/h` · `2.9 s` | High-aero (`1.35` downforce), `0.88` dogbox whine | `42,000 CR` |
| **Mica X-Rally** | Supercar · `AWD` | `455 kW` · `560 Nm` · `1,145 kg` | `266 km/h` · `2.7 s` | `9,000` RPM `8`-cyl hyper-rally (`1.55` downforce) | `56,000 CR` |

<details>
<summary><b>All 16 Curated Stages, Custom Seed Mode &amp; Career Progression (<code>stages.ts</code> &amp; <code>progression.ts</code>)</b></summary>

- **Curated Stages (`16` across `6` biomes — `forest`, `country`, `woodland`, `mountain`, `redwood`, `alpine`):**
  - *Unlocked immediately:* **Alder Run** (`2.6 km`, Gravel/Clear, Gold `78s`), **Hawthorn Lanes** (`2.9 km`, Hedged Gravel, Gold `86s`), **Black Pines** (`3.3 km`, Fog Technical, Gold `108s`), **Lantern Hollow** (`3.0 km`, Night, Gold `98s`), **Ember Switchbacks** (`3.6 km`, Sunset Hairpins, Gold `122s`), **Spruce Sprint** (`1.9 km`, Clear Jumps, Gold `54s`).
  - *Career unlocks (`1–6` finishes):* **Titan Grove** (`3.1 km` Redwood, `1` finish), **Alder Return** (`2.6 km` Reverse Sunset, `1`), **Larch Summit** (`4.1 km` Alpine Overcast, `2`), **Crown Pass** (`4.4 km` Banked Tarmac, `2`), **Crestwood** (`3.6 km` Overcast, `3`), **Ember Reverse** (`3.6 km` Downhill Dusk, `3`), **Needle Lane** (`3.0 km` Rain Dirt, `4`), **Longwood Enduro** (`5.4 km` Heavy Rain, `5`), **Crown Wet Night** (`4.4 km` Storm Tarmac, `6`), **Flint Gorge** (`3.2 km` Canyon Rain Dirt, `6`).
- **Custom Seed Mode:** Configure any string seed, length, corner mix (`flowing`, `mixed`, `technical`, `hairpins`), surface (`gravel`, `dirt`, `tarmac`), reverse toggle, biome, weather override, and heavy rain wipers.
- **Career Economy &amp; Achievements:** Stage rewards combine distance + Medal (`Gold +550` / `Silver +300` / `Bronze +140`) + Personal Best (`+350`) minus penalties/damage; `6` local achievements (**Crossed the Flying Finish** `+350`, **Not a Scratch** `+600`, **Works Pace** `+900`, **Blind into the Dark** `+650`, **Two in the Cabin** `+700`, **Privateer Paddock** `+1,200`) persist cleanly via `v1 -> v2` save migration in `Storage.ts`.

</details>

---

<a id="04--quickstart--controls"></a>
<p align="center">
  <img src="./assets/readme/section-04.svg" width="100%" alt="04 · Verify and Deploy — Quickstart, Automated Checks and Controls">
</p>

### 1. Verified Typecheck, Lint & Simulation Test Suite (`19 / 19 Passed`)

Recorded running `tsc --noEmit`, `eslint src tests`, and `vitest run` (`1,000`-seed procedural non-self-intersection validation, closed-loop driving across all `16` stages, `120 Hz` Pacejka load/roughness tests, `2,048`-frame ghost compaction, composer DPR sizing, weather grading, and platform gating):

<p align="center">
  <img src="./assets/readme/smoke-demo.gif" width="100%" alt="PowerShell VHS capture showing zero TypeScript or ESLint errors and 7 test files (19 tests) passing in Vitest">
</p>

### 2. Local Quickstart, Controls & Packaging

```bash
git clone https://github.com/RiyanRajak25/Blind-Apex.git
cd Blind-Apex

npm.cmd ci                    # Install pinned Vite 8 / Three.js / TypeScript / Playwright dependencies
npm.cmd run dev               # Start Vite dev server at http://127.0.0.1:5173 (press F8 for tuning panel)
```

| Input / Binding | Action | Context |
| :--- | :--- | :--- |
| **`W` / `Up` · `S` / `Down`** | Throttle · Brake / Reverse | Live Stage (or `RT` / `LT` on Gamepad, Touch Buttons) |
| **`A` / `D` or `Left` / `Right`** | Steer | Live Stage (Left Stick / Touch Steer Slider) |
| **`Space`** | Handbrake Slide | Hairpin initiation (`A` / `Cross` on Gamepad) |
| **`Q` / `E` / `B`** | Driver Head Look (Left / Right / Back) | Seated 3D Cockpit Camera |
| **`C`** | Cycle Live Camera (`Cockpit → Hood → Bumper → Chase`) | Live Stage (`X` / `Square` on Gamepad) |
| **`J` / `K`** | Call Next / Repeat Pacenote | Same-Screen 2P Co-op Passenger Controls |
| **`Shift` or `X` / `Z`** | Manual Gearbox Upshift / Downshift | Manual Gearbox Setting Enabled |
| **`F` · `M` · `R` · `Esc`/`P`** | High-Beam Pods · Mute · Reset (`+5s`) · Pause | Stage Gameplay (`F8` opens Dev Tuning in `dev` server) |

```powershell
npm.cmd run typecheck         # Zero TypeScript errors (tsc --noEmit)
npm.cmd run lint              # Zero ESLint warnings/errors across src/ and tests/
npm.cmd test                  # 7 test files, 19 tests (physics, procedural generation, career)
npm.cmd run build             # Builds production static bundle into dist/
npm.cmd run test:e2e          # 4 Chromium Playwright specs (nested iframe/offline, touch/gamepad, career, restarts)
npm.cmd run release           # Packages verified archive into release/
```

<details>
<summary><b>Measured Performance &amp; Repository File Map (<code>docs/QA_REPORT.md</code> &amp; <code>release/PERFORMANCE_REPORT.md</code>)</b></summary>

- **Production Footprint:** `vite build` bundles `dist/index.html` (`17.95 kB`), `dist/assets/index-*.js` (`821.90 kB`), `dist/assets/index-*.css` (`15.82 kB`), and the offline mono eSpeak NG phrase atlas `calls-*.wav` (`2,010.63 kB`).
- **Platform Mode (`CrazyGamesAdapter.ts`):** Standalone offline storage &amp; basic launch by default (`VITE_ENABLE_ADS=false`); optional portal `data`, `muteAudio`, lifecycle (`loadingStart/Stop`, `gameplayStart/Stop`), and results-screen ads activate only inside `CrazyGames` builds with `VITE_ENABLE_ADS=true`.
- **QA Scope Notes:** Headless Windows Chrome (`1280×720`, DPR `1`) recorded `90` Solo Cockpit frames at `33.2 ms` median / `50.4 ms` p95 (`docs/qa/visual-baseline.json`), and a `45`-frame `1000×640` nested `/frame` sample measured `16.7 ms` median / `16.9 ms` p95 with zero page errors; physical mobile/Safari/real-hardware gamepad runs remain open gates.

```text
Blind-Apex/
├── index.html & src/style.css        # Fullscreen WebGL2 shell, screens, HUD & co-op overlay styles
├── ASSET_MANIFEST.json               # Original asset & third-party license provenance
├── THIRD_PARTY_NOTICES.md & LICENSES # Three.js MIT & offline eSpeak NG attribution
├── src/
│   ├── main.ts                       # BlindApexGame coordinator & 120 Hz fixed-step accumulator
│   ├── config/                       # stages.ts (16 stages), vehicles.ts (10 cars), customization.ts, progression.ts
│   ├── procedural/                   # roadGenerator.ts (clothoids + 34m clearance), terrain.ts, surfaceMap.ts, sceneryLayout.ts
│   ├── physics/                      # vehiclePhysics.ts, tires.ts (Pacejka), collision.ts (ObstacleHash), damage.ts
│   ├── pacenotes/                    # generator.ts, formatter.ts (Grade 0..6), scheduler.ts (braking lead)
│   ├── vehicles/                     # VehicleMesh.ts, CockpitBuilder.ts, DashboardCanvas.ts, DriverIK.ts
│   ├── rendering/                    # WorldRenderer.ts, SkyDome.ts, Shaders.ts, colorGrade.ts, Particles.ts, Textures.ts
│   ├── audio/                        # EngineDSP.ts (AudioWorklet), FoleyAudio.ts, VoiceController.ts + voice-assets/calls.wav
│   ├── codriver/                     # TabletMap.ts (2P LIVE MAP spline roadbook)
│   ├── camera/ & input/              # CameraRig.ts (Cockpit/Hood/Bumper/Chase + Replay), InputManager.ts
│   ├── replay/ & persistence/        # Recorder.ts, GhostCar.ts, VideoExporter.ts, Storage.ts (v1->v2), CrazyGamesAdapter.ts
│   └── ui/ & dev/                    # Screens.ts, TuningPanel.ts (F8)
├── tests/                            # 7 Vitest suites (19 unit tests + closed-loop 16-stage runner)
├── scripts/                          # browser.mjs, e2e/input/career/session-e2e.mjs, visual-qa.mjs, package_release.py
└── docs/ & release/                  # PROJECT_STATE.md, QA_REPORT.md, ARCHITECTURE docs & store metadata
```

</details>

---

<p align="center">
  <sub><b>Blind Apex — Rally</b> · Original WebGL2 Three.js Simulation · 120 Hz Pacejka Physics · Offline AudioWorklet &amp; eSpeak NG Co-Driver.</sub>
</p>

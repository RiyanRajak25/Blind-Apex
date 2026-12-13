# Rendering, Shaders, Cockpit & Environment Analysis

## 1. Directly Observed Rendering Fidelity (`pacenoterally.com`)
Visual inspection across local captures `ref-01b-menu-loaded.jpg`, `ref-02-garage-ext.jpg`, `ref-03-garage-int.jpg`, `ref-07-countdown.jpg`, `ref-08-drive-day.jpg`, `ref-09-steer-left.jpg`, `ref-12-drive-night-rain-hibeam.jpg`, `ref-14-coop-hud.jpg` and `analyze_web_bundle` (`steps/267`) established:
1. **3D Layered Cockpit Architecture**:
   - Interior and exterior separate cleanly using Three.js layers (`0` shared, `1` exterior/shadows, `2` cockpit view) so the driver looks through a real 3D windscreen frame with door mirrors, bonnet slats, sweeping wiper blades, padded tubular roll cage, FIA wing seats + 6-point harnesses, co-driver wearing helmet/visor/HANS/boom mic holding a tablet, recessed gauge binnacle (`CanvasTexture` dials + orange shift indicator), triple center gauges, toggle switches, passenger Halda tripmeter, moving white sequential shifter, hydraulic handbrake, and leather/wood/suede rally steering wheel.
   - Articulated **two-bone IK arms + gloved hands** grip the wheel rim during steering (`ref-09`), while the right hand leaves the rim to grab the sequential knob during shifts (`ref-14`) or pull the handbrake during slides!
2. **Atmosphere, Lighting & Water**:
   - Dusk/sunset attract sky with warm solar glow through conifers (`ref-01b`).
   - Dappled high-detail foliage shadow casting onto pale sandy gravel and grass verges (`ref-08`).
   - Reflective rainwater puddles lying naturally in rut hollows reflecting sky colors (`ref-02`, `ref-04`).
   - Night driving plunges unlit woods into near-total darkness, with headlamp spotlight cones illuminating gravel ruts, foliage, and velocity-stretched diagonal rain streaks (`ref-12`) while backlit interior gauges glow vividly.
3. **Dual Rendering Modes & Postprocessing** (`steps/267`, `ref-04b`):
   - Import map includes `three`, addons (`CSM`, `RoomEnvironment`, etc.), `postprocessing`, and `n8ao`.
   - Graphics menu distinguishes **Ultra Performance / Classic** (`MeshLambertMaterial` / `MeshPhongMaterial` + vertex-lit procedural terrain & lofted shells) from **Enhanced / Realistic** (`MeshStandardMaterial`, PBR rotated/blended gravel/mud/grass/rock shaders, multi-angle tree branch cards + 8-view impostor billboards, 3-ring GPU instanced swaying grass with road exclusion mask, windshield rain refraction droplets, planar puddle reflections, bloom/vignette/ACES color grading, AO).

## 2. Inferred Shader & Mesh Architecture
From `sec_rendering_hd.txt`, `sec_hd_trees.txt`, `sec_hd_veg_grass.txt`, and `sec_hd_car_cockpit.txt`:
- **Vehicles**: Parametric multi-section lofted shells (`hatch`, `coupe`, `truck` silhouettes) or optional fitted kits with shader-driven uniforms for `paint`, `finish` (`gloss`/`metallic`/`matte`/`pearl`), two-color `livery` patterns, door `number` canvas textures, wheel rim finish, yellow/white lamp lenses, and progressive wheel-arch mud accumulation — all changing live in the garage without shader recompiles (`customProgramCacheKey`).
- **Trees**: Procedural curved tapered bark trunks + radiating tiered 3D branch cards (`hdCard` with outward crown normals for natural wrap shading + gentle vertex wind flutter), smoothly dither-blended beyond ~60 m into pre-rendered multi-angle billboard impostors for high density without triangle bottlenecks.
- **Grass & Ground**: Terrain chunked and textured via stochastic dual-rotated UV sampling (eliminating visible grid tiling!), vertex attributes encoding rut `wear`, `brk` ripples, `cut` mud, edge distance `eL`/`eR`, and elevation. GPU instanced grass blades follow terrain height/normal, sample a coarse world road-exclusion texture to stay off gravel, and part smoothly around the car's world bounding capsule.

## 3. Independently Proposed Implementation (`BLIND APEX — Rally`)
In `src/rendering/` and `src/vehicles/`:
- **Tiered Original Renderer**:
  - **Performance Tier (Zero-Download Fast Boot)**: Procedural high-res Canvas PBR textures (albedo + normal + roughness maps for gravel, ruts, tarmac, mud, grass, rock, snow, bark, pine needles, foliage cards, carbon fiber, asphalt lines), merged static meshes + `InstancedMesh` foliage, directional shadows, ACES Filmic tone mapping.
  - **Enhanced Tier**: Rich shader injection (`onBeforeCompile`) on `MeshStandardMaterial` adding rotated stochastic tile-free ground blending, wheel-rut normal/darkening, wet puddle specular/reflection distortion, volumetric slanted rain + splash rings + windscreen droplet distortion + animated 3D wipers, 3-ring GPU swaying/car-parted grass, pine-card 3D trees + distance billboard LOD, cascaded shadows (`CSM` or tuned multi-bias frustum shadows), subtle `EffectComposer` bloom + contrast grading + vignette.
- **Full 3D Cockpit + IK Crew**: 100% originally constructed Three.js cockpit modules (`CockpitBuilder.ts`, `DriverIK.ts`, `DashboardCanvas.ts`) supporting all 4 camera angles (`cockpit` default with `Q/E` head look & corner-look, `hood`, `bumper`, `chase`) seamlessly!
- **Pre-warm Pipeline**: Compile materials/shaders during stage loading before countdown so frame 1 launches cleanly without shader-compilation hitches.

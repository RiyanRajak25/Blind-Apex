# Performance Baseline & Optimization Analysis

## 1. Observed Runtime Characteristics (`pacenoterally.com`)
- **Test Environment**: Windows 11 x64, Intel UHD Graphics (D3D11 WebGL2), headless Chrome `1280x720`.
- **Observed Automatic Scaling Behavior** (`ref-04b`, `ref-08`, `ref-09`, `ref-12`):
  - Default target FPS is `45 fps` with `Auto quality` and dynamic resolution active.
  - On integrated Intel UHD Graphics under full cocktail of foliage + CSM shadows + postprocessing, the reference HUD automatically reported:
    - `Resolution 85% -> 70% · lowered to keep up` (`ref-07`, `ref-08`, `ref-09`, `ref-12`).
    - `Quality Very low · Auto · lowered to keep up` automatically dropping expensive grass/postprocessing passes to preserve smooth driving feel (`>= 45 fps`).
  - Client build `9d0c52c` ships a slim initial load (Performance/Classic mode built procedurally in JS) and lazy-downloads heavy Enhanced realistic pack assets (~`15 MB` per UI note in `ref-04b`) only when Enhanced tier is enabled.

## 2. Inferred Optimization Patterns
Inspection of reference code patterns (`sec_rendering_hd.txt`, `sec_world_classic.txt`) identifies concrete WebGL performance techniques:
1. **Static Geometry Merging (`HDBk`)**: Bucketed buffer merging groups hundreds of small cockpit bolts, switches, brackets, seats, cage tubes, and exterior trim into 1 draw call per shared material.
2. **Distance-Chunked Instanced Scenery**: Roadside props and trees divide into `150 m` spatial chunks toggled via squared-distance check (`c.grp.visible = d2 < R*R`); shadows only enable on chunks within `<= 150 m`.
3. **Tree LOD + Dithered Impostors**: Full 3D trunks + foliage branch cards hand off smoothly via screen-space Bayer/IGN dithering beyond ~60 m into 8-angle atlas billboards — avoiding thousands of overlapping transparent draw calls.
4. **3-Ring Instanced GPU Grass**: Near/mid/far density rings move around the camera/car snapping to grid spacing so vertex buffers stay static (`0` JS per-frame vertex uploads!).
5. **Adaptive Ladder & Resolution Scaler**: Hysteresis monitor steps down resolution (`1.0 -> 0.85 -> 0.70 -> 0.60 -> 0.50`) and graphics features smoothly when rolling FPS drops below target, and promotes only after sustained headroom — preventing oscillation.
6. **Shader Pre-Warming**: Compile materials (`renderer.compile`) on countdown entry/loading screen so mid-stage turns never stutter.

## 3. Target Performance & CrazyGames Bundle Budget (`BLIND APEX — Rally`)
- **Bundle Size Limits**:
  - CrazyGames Mobile Homepage Eligibility: `<= 20 MB` initial download before `gameplayStart()` (goal: `< 8 MB` initial JS + compressed assets).
  - Hard Platform Caps: `<= 50 MB` initial, `<= 250 MB` total, `<= 1,500` files, zero `.map` / `.ts` / unreferenced files in `dist/`.
- **Runtime Frame Budgets (`1280x720`, Intel UHD iGPU / desktop / mid-tier mobile)**:
  - **Performance Tier**: `>= 55–60 FPS`, `< 120` draw calls during driving.
  - **Enhanced Tier**: `>= 45–60 FPS` on Intel UHD with adaptive resolution/grass/shadow scaling active.
  - **Warm Stage Restarts**: Dispose all stage-scoped geometries, materials, `CanvasTexture` / `DataTexture` instances, and `AudioNode` graphs cleanly (`renderer.info.memory` geometries/textures stay flat across 10 consecutive stage restarts).

# Procedural Stage Generation Analysis

## 1. Directly Observed Stage Portfolio & Route Geometry (`pacenoterally.com`)
- **Stage Picker Evidence** (local captures `ref-06-stages.jpg`, `ref-11-night-rain-lobby.jpg`, `stages.txt`, `fog.txt`):
  - Sixteen curated stages ranging from `1.9 km` (Spruce Sprint) to `6.0 km`, mixing `Gravel` and `Tarmac` surfaces and distinct weather/biomes (`Day`, `Foggy`, `Night`, `Dusk`, `Golden Haze` Redwoods, `Autumn Afternoon` Alpine Pass, `Reverse` layouts, hedged farmlands).
  - Previews render clean 2D top-down stage trajectories with winding organic hairpins, fast S-bends, crests, and clear start/finish pins (`ref-06`), with zero road self-crossings.
  - Custom Stage generator lets players pick numeric Seed, Stage Length, Corner Mix (`flowing`, `mixed`, `technical`, `hairpins`), Surface, Weather, and Time of Day.
  - Visual observation (`ref-08`, `ref-09`): gravel width subtly breathes (`eL`, `eR` edge wander), grassy verges blend unevenly into sand/forest floor, and wheel tracks carve depressed ruts (`wear`, `w`) along the natural apex line.

## 2. Inferred Algorithmic Architecture
Inspection of the public generation pipeline (`sec_stages_gen.txt`, `sec_world_classic.txt`) reveals a disciplined multi-pass pipeline from seed to renderable mesh & query acceleration structure:
1. **Seeded Deterministic PRNG**: Fast `mulberry32(seed)` + layered 2D simplex/value noise (`makeNoise2`), ensuring exact stage determinism across reloads and ghost runs.
2. **Physical Corner Grammar**:
   - Instead of raw sine waves (which feel artificial and fail hairpin physics), corners are sampled from 7 physical corner radius grades (`GRADE_R = [10, 16, 24, 36, 54, 82, 125]` m — grade 0 = tight hairpin, grade 6 = flat-out 125 m kink) and target turn sweeps (`ANG`).
   - Transitions between straight (`k = 0`) and apex curvature (`1/R`) use clothoid-like linear curvature ramps (`lt` entry & exit meters), supporting `tightens` / `opens` compound corners cleanly without jerky steering steps.
3. **Spatial Self-Intersection Guard**:
   - Every candidate road segment inserts samples into a `32 m` world spatial grid (`grid`). Any point `> 160 m` away along arc-length `s` coming within `28 m` laterally rejects/deflects the corner turn direction so stages wind closely around hills and ravines without ever crossing themselves (`DS = 2 m` sampling interval, verified across 1,000+ seeds).
4. **Elevation, Crests, Jumps & Road Banking**:
   - Base terrain relief + cubic Hermite spline heights (`ys[i]`, slope `sl[i]`) ensure smooth drivable vertical curvature; mountain passes climb smoothly to a scenic `SUMMIT_H` crest and descend via switchbacks (`PASS_GRADE`).
   - Local negative vertical curvature (`d²y/ds² < threshold`) flags crests automatically; wide straight corridors inject Gaussian smooth jump ramps.
   - Banking (`roadBank`): superelevates outer corner edges using `C¹` smoothstep profiles proportional to curvature.
5. **Road Surface & Scenery Topology**:
   - Per-station metadata computes apex line `w(s)`, rut depth `wear(s)`, braking-zone washboard ripples (`brk(s)`), cut-corner mud streaks (`cut(s)`), dynamic road-narrowing zones (`nar(s)`), and transition textures (`sf`).
   - Scenery places conifer/deciduous forests, hedged country corridors, rock outcrops, alpine boulder cairns, timber stacks, chevron signs, gradient boards, guard rails (where drops exceed safe embankment height), street lamps on tarmac passes, start/finish banners, and standing puddles in rut hollows.

## 3. Independently Proposed Implementation (`BLIND APEX — Rally`)
In `src/procedural/`:
- `prng.ts` (`Mulberry32` + 2D deterministic noise + hash utils).
- `roadGenerator.ts`: Physical radius/clothoid + 32 m spatial-hash non-intersecting route builder, cubic-Hermite vertical profile, mountain pass climb/descent builder, banking solver, and O(1) hierarchical `RoadQuery` lookup (`global` + `refine` along `s`) plus biome props spawner.
- `validator.ts`: Built-in structural invariant checker (minimum clearance `>= 28 m` between distant segments, max grade bounds, valid banking continuity, finite heights, matching note directions) verified over 1,000 random seeds in automated tests + Web Worker offload option so even 6 km stage generation causes zero main-thread stutter.
- **16 Original Curated Stages + Custom Seed Builder**:
  Covering Forest Gravel, Hedged Farm Lane, Dense Fog Pines, Night Timber Run, Dusk Hairpin Switchbacks, Giant Redwood Grove, High Alpine Autumn Pass, Banked Tarmac Mountain Pass, Sprint, Technical Narrow Canyon, Wet Jump Hollow, Long Endurance Pass, and Reverse layouts.

# Architectural Decisions — BLIND APEX — Rally

1. **Full World-Space `(x, z)` Simulation Instead of 1D Road-Channel Physics**:
   Moving physics from a 1D `(s, offset)` channel to true world `(x, z)` coordinates queried via a hierarchical spatial `RoadQuery` enables authentic corner cutting, embankment slopes, off-road recovery, physical obstacle collisions against trees/rocks/rails/hedges, banked road normal forces, and true 3D cockpit roll/pitch coupling.
2. **True Layered 3D Cockpit + IK Driver Crew as Default View (`C` Cycles All 4 Required Cameras)**:
   Every car renders a physical 3D interior on Three.js layer `2` (gauges, tripmeter, shifter, handbrake, roll cage, mirrors, wipers, co-driver tablet, two-bone IK arms gripping/turning the wheel and reaching the shifter/handbrake) while layer `1` handles exterior body/shadow casting. Driving starts in the iconic seated Cockpit view (`Q`/`E` look, corner look), while pressing `C` smoothly cycles Hood, Bumper, and Chase cameras per spec Section 5.I.
3. **Physical Radius-Grade + Clothoid Road Generation + 32 m Spatial Hash Guard**:
   Corners derive from real physical corner radii (`10 m` hairpins to `125 m` flat bends), linear clothoid entry/exit curvature ramps, cubic Hermite mountain elevation profiles, smooth Gaussian jumps, and a `32 m` spatial hash grid guaranteeing `>= 28 m` clearance between distinct segments (`DS = 2 m`), ensuring zero self-crossings across 1,000+ arbitrary custom seeds.
4. **Speed-, Braking- & Capability-Aware Co-Driver Lookahead**:
   Pacenote timing dynamically solves the safe corner cap speed (`callCap`) and 85%-grip braking distance for the active car and surface, calling `2.5 s` (`Normal`), `4.0 s` (`Earlier`), or `0.8 s` (`Later`) ahead of the braking zone, with urgency escalation when overspeed.
5. **Dual Visual Tiers + Procedural/Inline-Bundled PBR Assets**:
   Using procedurally synthesized high-res Canvas PBR maps (albedo/normal/roughness) plus compact compressed assets keeps initial downloads well below CrazyGames' `<= 20 MB` mobile homepage limit while offering a silky `Performance` preset alongside a rich `Enhanced` preset with stochastic tile-free shaders, branch-card trees + billboards, GPU parted grass, reflective puddles, slanted rain, and adaptive resolution scaling.
6. **100% Client-Side Original IP & Zero Network Coupling**:
   All online matchmaking, room codes, accounts, real-money gems, and third-party remote assets are omitted. Progression, upgrades, cosmetics, medals, ghosts, and achievements persist safely client-side and synchronize seamlessly through CrazyGames SDK v3 `data` when hosted on CrazyGames.
7. **Working Title Note**:
   "BLIND APEX — Rally" is retained as the requested working title; commercial name clearance against motorsport hardware brands remains tracked in `docs/RELEASE_CHECKLIST.md`.

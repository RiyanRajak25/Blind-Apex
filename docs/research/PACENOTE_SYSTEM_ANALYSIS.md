# Pacenote & Co-Driver System Analysis

## 1. Directly Observed Pacenote & Co-Driver Interface (`pacenoterally.com`)
- **Dual Vocabulary Modes** (local capture `ref-15-settings-codriver.jpg`, `casual.txt`, `realistic.txt`):
  - **Realistic**: Numerical rally corner grades (`hairpin` / `0`, then `1` tightest up to `6` flat-out slight bend), explicit left/right direction, linking phrasing (`into` / tight gap chaining), modifiers (`tightens`, `opens`, `long`, `over crest`, `jump`, `caution`), plus rounded metric distances (`20`–`500+ m` to next event, or `to finish`).
  - **Casual** (enabled by default in Practice!): Plain descriptive terms (`hairpin`, `sharp`, `tight`, `medium`, `fast`, `easy`, `slight` + direction, e.g., `"medium left, gets tighter"`, `"then sharp right"`), omitting distance callouts to stay approachable for newcomers.
- **Timing Controls** (`ref-15`):
  - `Earlier`: ~4.0 seconds before the braking point (or corner entry if flat-out).
  - `Normal`: ~2.5 seconds before braking point / corner entry.
  - `Later`: ~0.8 seconds + light braking horizon, reading each corner right before entry without distance chaining.
- **Display & Aid Options**:
  - `Spoken callouts` toggle, optional `Callout slips` (visual cards above windshield when enabled), optional `Practice map` on driver HUD.
- **Same-Screen Co-op Tablet** (local captures `ref-13-coop-lobby.jpg`, `ref-14-coop-hud.jpg`):
  - Displays a held dark tablet (`LIVE MAP`) bottom-right showing live speed (`km/h`), scrolling centerline path with upcoming bends, `100` / `200` meter distance tick marks along the road spline, and car position/heading cursor so Player 2 can call pacenotes verbally or via local call controls.

## 2. Inferred Timing, Pacing & Speech Sequencing
Inspection of `sec_pacenotes.txt` and `sec_aidriver.txt` explains why pacenotes feel uncanny and natural rather than robotic fixed-distance triggers:
1. **Physics-Linked Corner Caps & Braking Distance (`callCap`, `callBrake`)**:
   - Each corner's safe speed cap depends on its grade radius, current road banking/grade, surface friction, aero downforce, and **actual car capability**!
   - When `carSpeed > callCap`, the AI co-driver computes physical braking distance `(v^2 - v_cap^2) / (2 * 0.85 * a_brake)` so a fast rally car approaching a tight hairpin gets its call *much earlier* in meters than a slow climb up a hill!
2. **Urgency Mood Selection**:
   - Approaching an unbraked hairpin or sharp turn far above `callCap` escalates call delivery from `calm` -> `urgent` -> `alarmed` (`brake, brake!`, `slow down`, `caution!`) and drops stale distant calls if falling behind.
   - Reaching finish triggers `"Stop, stop. Good job."`; terminal crash (`100%` damage) triggers `"We are out. Car is finished."`.
3. **Resynchronization After Recovery & Reverse**:
   - Resetting via `R` advances `aiIdx` safely to the next ahead call index so the co-driver never repeats already-passed corners. Reversing a stage rebuilds directional handedness (`left <-> right`) and modifier polarity (`opens <-> tightens`).

## 3. Independently Proposed Design (`BLIND APEX — Rally`)
In `src/pacenotes/` and `src/codriver/`:
- Derive corners directly from centerline curvature extrema & clothoid segment spans (`GRADE_R`), merging compound turns (`tightens`/`opens`) and crest/jump hazards cleanly.
- Expose full dual-style formatting (`Realistic` & `Casual`), 3 timing presets (`Earlier`, `Normal`, `Later`), optional visual slips + practice minimap, urgent warnings (`brake!`, `caution!`, `slow down`), and complete reverse-stage inversion.
- **Same-Screen Co-op Controls**: Held `LIVE MAP` tablet with upcoming grade badges, `50 m` / `100 m` / `200 m` ticks, corner severity color coding, plus optional `J` (call next note manually) and `K` (repeat current note) keybinds alongside clickable tablet controls.
- Generate an original, crisp co-driver voice sprite (`src/voice-assets/calls.wav` + `cues.ts`) using `@echogarden/espeak-ng-emscripten` with high-pass/compressor EQ so calls slice clearly through engine DSP, backed by Web Speech API fallback.

# Gameplay Behavior & State Flow Analysis

## 1. Directly Observed Flow (`pacenoterally.com`)
1. **Entry & Main Menu Hub** (local captures `ref-01-menu.jpg`, `ref-01b-menu-loaded.jpg`):
   - First boot opens an optional account modal (`Continue as guest` / `Sign up`) over a rendered attract-mode dusk conifer forest stage.
   - Dismissing reveals the main hub: title lockup (`PACENOTE RALLY`), tagline, currently selected car summary, and navigation (`PLAY`, `GARAGE`, `STORE`, `LEADERBOARD`, `HOW TO PLAY`, `SETTINGS`).
2. **Mode & Stage Lobby** (local captures `ref-05-mode.jpg`, `ref-06-stages.jpg`, `ref-11-night-rain-lobby.jpg`, `ref-13-coop-lobby.jpg`):
   - `PLAY` opens `WHO'S IN THE CAR?` (`PRACTICE`, `SAME SCREEN`, `ONLINE`).
   - Selecting `PRACTICE` or `SAME SCREEN` opens the stage picker modal with 16 curated routes (locked routes display unlock badges), a Custom seed tab, top-down 2D spline minimap, distance/notes/hairpin/surface/condition metrics, condition overrides (`Default`, `Day`, `Foggy`, `Dusk`, `Night`, `Clear`, `Heavy rain`), quick vehicle `CHANGE` link, and `START STAGE` CTA.
3. **Loading -> Countdown (`GET READY`)** (local capture `ref-07-countdown.jpg`):
   - Shows loading message while preparing geometry/shaders/assets, then places the car behind the `STAGE START` gantry.
   - Displays a 5-light start gantry inside the cockpit (`ref-07`: sequential red bulbs lighting up while `0:00.0 / GET READY` displays above); the co-driver turns toward the driver before looking down at the pace tablet. Throttle revving is audible during countdown while brakes hold the car at the line.
4. **Active Stage Run** (local captures `ref-08-drive-day.jpg`, `ref-09-steer-left.jpg`, `ref-12-drive-night-rain-hibeam.jpg`, `ref-14-coop-hud.jpg`):
   - Lights go out -> timer counts `m:ss.t`; top displays remaining distance (`2.6 KM TO GO`).
   - Bottom-right shows current gear (orange), digital speed (`KM/H`), and horizontal white-to-orange RPM bar.
   - Bottom-left shows `DAMAGE` bar + subtle keybinds (`Q E look`, `R reset (+5 s)`, `Esc pause`). Auto-resolution/quality notices appear unobtrusively when downscaling.
   - Off-road tree impacts trigger `IMPACT / Damage 12%` centered flash (`ref-09`) and increment damage.
   - Pressing `R` places the car safely back onto the road facing forward with zero velocity in gear 1 and adds `+5 s` penalty (`Back on the road / +5 s penalty`, verified earlier in `drive-retry.json` / `reference-drive.jpg`).
   - Pressing `Esc` opens the Pause overlay (local capture `ref-10-pause.jpg`) freezing physics, timer, and voice calls.
5. **Same-Screen Co-op HUD** (local capture `ref-14-coop-hud.jpg`):
   - Bottom-right speed block hides/shifts cleanly under the interactive passenger `LIVE MAP` tablet showing scrolling corner curvature ahead, `100` / `200` meter markers, live speed (`69 km/h`), and car heading chevron.

## 2. Behavior Inferred from Client Inspection
- **Pre-Finish & DNF Retirement**: Crossing `finishS` transitions to `done` (`"Stop, stop. Good job."`), awarding base stage credits + distance multiplier minus penalty/damage deductions + Personal Best bonus. Reaching `100%` damage triggers DNF (`"We are out. Car is finished."`) with modest consolation credits.
- **Test Drive Loop**: Players can test drive unowned garage cars without earning credits or saving records, and are offered to purchase the car immediately upon finishing (`sec_replay_results.txt`).
- **Auto-Recovery Guard**: Getting stuck off-road / sideways triggers stuck recovery hints; highbeams (`F`) toggle between dipped beams and wide long-range roof/hood pod spotlights at night/fog/dusk.

## 3. Independently Proposed State Architecture (`BLIND APEX — Rally`)
Clean finite-state controller inside `src/gameplay/stateMachine.ts`:
- States: `BOOT -> MENU -> (GARAGE | HOW_TO_PLAY | SETTINGS | MODE_SELECT -> STAGE_LOBBY) -> LOADING -> COUNTDOWN -> RACING <-> PAUSED -> RESULTS -> REPLAY`.
- Dedicated wall-clock isolation: `STAGE_TIME` advances strictly inside fixed physics ticks (`FIXED_DT = 1/120`), pausing cleanly on `PAUSED`, visibility loss, or CrazyGames ad breaks.
- One-time credit payout guard per finish (`run.awarded = true`) to prevent duplicate rewards or timer manipulation.

## 4. Unverified / Excluded Behavior
- Server-validated run timing, anti-cheat telemetry, Starter Pack timed gem offers, and online co-driver socket messages were intentionally not tested or reproduced.

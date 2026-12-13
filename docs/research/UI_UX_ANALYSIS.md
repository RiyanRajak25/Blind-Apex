# UI / UX Architecture & Visual Design Analysis

## 1. Directly Observed UI Grammar (`pacenoterally.com`)
Across local captures `ref-01-menu.jpg`–`ref-18-settings-camera.jpg`:
- **Palette & Typography**:
  - High-contrast rally slate (`#0c110f` / `rgba(12, 17, 15, 0.90)` panels), clean crisp white condensed display headers (`Oswald` / `Barlow Condensed` style), off-white body copy, and rally safety orange (`#ff6b1a` / `#ff7a28`) reserved strictly for primary actions, active selections, hazard diagonal header bars, and key telemetry highlights.
  - Zero clutter over the 3D scene: main menu docks left over live forest attract camera; Garage docks a translucent compact left spec sheet (`POWER`, `WEIGHT`, `TOP SPEED`, `0-100 KM/H` + 7 stat bars + `OUTSIDE/INSIDE/REV IT`) plus horizontal scrollable car strip across the bottom while keeping >65% of viewport open for live 3D car inspection.
- **Key Screens**:
  1. **Main Menu**: Brand lockup + tagline + `PLAY` / `GARAGE` / `HOW TO PLAY` / `SETTINGS` (excluding reference `STORE`, `LEADERBOARD`, `Sign up`, and currency gems).
  2. **Mode Selector (`WHO'S IN THE CAR?`)**: Clear hierarchy highlighting 1-Player (`SOLO RALLY` / Practice) and 2-Player 1-Screen (`SAME SCREEN CO-OP`).
  3. **Stage Lobby (`PICK A STAGE`)**: Split layout — scrollable route cards (2D mini-map thumbnail + km/surface/weather/unlock state) on left; large high-contrast route preview + telemetry stats + Local Best/Medals + Condition selector (`Default`, `Day`, `Foggy`, `Dusk`, `Night`, `Clear`, `Heavy rain`) + `CHANGE CAR` + prominent `START STAGE` CTA on right.
  4. **In-Race HUD (`ref-08`, `ref-12`, `ref-14`)**:
     - Top center: bold timer + remaining distance (`2.6 KM TO GO`).
     - Optional visual pacenote slip card with color-coded severity badge (`#d62839` hairpin red -> `#3c78b5` fast blue) and modifier tags.
     - Bottom-left: `DAMAGE` bar + subtle key hints (auto-faded/collapsed cleanly on mobile touch).
     - Bottom-right: oversized bold gear + `KM/H` + slim horizontal white/orange RPM shift bar (smoothly shifted or nested cleanly alongside the `LIVE MAP` tablet in Same-Screen Co-op!).
  5. **Garage & Customize (`ref-02`, `ref-03`, `ref-04`)**: Interactive 3D Orbit (`pointer drag` + `scroll zoom` + smooth `Outside`/`Inside` camera transition), tabbed customization (`Paint`, `Finish`, `Livery`, `Number`, `Rims`, `Lamps`, `Kit`/`Trim`) with instant live preview before spending local credits.
  6. **Settings**: Sidebar tabs (`CAMERA`, `CONTROLS`, `GRAPHICS`, `OPTIMIZATION`, `AUDIO`, `CO-DRIVER`) with plain-English helper copy below every control.

## 2. Accessibility, Mobile & Gamepad Considerations
- Responsive layout across `1920x1080`, `1280x720`, phone landscape (`844x390`), and phone portrait (`390x844`): touch devices surface crisp translucent multi-touch controls (analog slider/buttons left, brake/handbrake/gas/reset right) without obscuring the road ahead.
- Gamepad API polling navigates menus seamlessly (D-pad/stick + A/B confirm/back) and reads analog triggers/sticks + deadzone + user sensitivity curves while driving.
- CrazyGames compliance: NO custom fullscreen button inside UI; clear keyboard/controller/touch legend; crisp readable fonts (`>= 12px` minimum body).

## 3. Independently Proposed UX Improvements for `BLIND APEX — Rally`
- Add Stage Medal targets (Gold / Silver / Bronze) & personal Ghost toggle directly inside the Stage Briefing so solo progression feels deeply rewarding offline.
- Add selectable live Camera button / `C` key cycle (`Cockpit`, `Hood`, `Bumper`, `Chase`) with Cockpits as the authentic default — explicitly fulfilling Section 5.I camera requirements while honoring head-look (`Q/E`) inside the cabin.
- Add rich Results breakdown (Stage time, Penalty breakdown, Damage rating, Medal earned, PB badge, Credits earned, Next Unlock progress, `Watch / Export Replay`, `Next Stage`, `Retry`).

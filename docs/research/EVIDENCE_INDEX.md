# Evidence Index — Pacenote Rally Reference Investigation

All observations were collected strictly from publicly accessible client behavior on `https://pacenoterally.com/` (client build `9d0c52c`, Nov 29, 2026) using the configured REA MCP tools and an isolated headless Chrome CDP session with D3D11 hardware WebGL2 (`ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)`). Zero authentication bypasses, credentials, private user records, or third-party proprietary code copying were performed. Third-party screenshots are retained locally for research but are not included in the public source commit; evidence IDs below identify those local captures.

## 1. REA MCP Tool Captures

| Artifact / Record | Tool / Method | Evidence ID / Path | Scope & What It Established |
|---|---|---|---|
| Browser target discovery | REA MCP `list_browser_targets` | `ev_8763d5a0e911a459ca8ed10c37d86afbd57fcf7340d1b1f95e7fe4c9fedb5601` (target `E68F0487D1E597D15F3FBEEA1D75C80C`) | Confirmed live reference tab `Pacenote Rally`, attached origin `https://pacenoterally.com/`. |
| Entry screenshot capture | REA MCP `capture_web_screenshot` | `ev_962d4e8c060cf3f9ee190ff264f2ab9f7904315df36a21b36f6e02653417f3fe` -> local capture `rea-entry-shot.png` | Captured entry modal over live dusk forest WebGL backdrop. |
| Live DOM & WebGL inspection | REA MCP `inspect_web_page` | `C:\Users\RIYAN\.gemini\antigravity\brain\c7bc8cdd-00a1-41a2-ba05-87e6a77a4abe\.system_generated\steps\266\output.txt` | Enumerated DOM structure, main menu hub, canvas dimensions, WebGL2 context, runtime resource list. |
| Bundle & import map inventory | REA MCP `analyze_web_bundle` | `C:\Users\RIYAN\.gemini\antigravity\brain\c7bc8cdd-00a1-41a2-ba05-87e6a77a4abe\.system_generated\steps\267\output.txt` | Recorded public ES module import map (`three`, addons, `postprocessing`, `n8ao`, build `9d0c52c`). |
| Prior CLI & initial UI captures | REA CLI (`rea-targets.json`, `rea-page.json`, `*.txt`) | [rea-targets.json](evidence/rea-targets.json), [rea-page.json](evidence/rea-page.json), [drive-retry.json](evidence/drive-retry.json), [reference-drive.jpg](evidence/reference-drive.jpg) | Early DOM snapshots and text dumps (`entry.txt`, `mode.txt`, `stages.txt`, `fog.txt`, `garage.txt`, etc.). |

## 2. Live Visual & Gameplay CDP Captures

| Evidence File | Screen / State | Key Visual & Behavioral Observations |
|---|---|---|
| Local captures `ref-01-menu.jpg` / `ref-01b-menu-loaded.jpg` | Entry dialog & main hub | Guest sign-up dialog followed by left-aligned hub (`PLAY`, `GARAGE`, `STORE`, `LEADERBOARD`, `HOW TO PLAY`, `SETTINGS`) over dusk conifer attract scene with god-rays and moving sky lighting. |
| Local capture `ref-02-garage-ext.jpg` | Garage — Exterior view | Kestrel R4 hatchback on wet gravel with mirror sky-puddle reflection, fender flares, roof wing, rally lamps, door race number `21`, car filmstrip across bottom showing all 10 car thumbnails + unlock pricing. |
| Local capture `ref-03-garage-int.jpg` | Garage — Inside view | Left-hand-drive 3D interior showing charcoal sculpted dashboard, twin analog dials + gear readout, triple aux gauges, toggle switches, Halda passenger tripmeter, padded roll cage, FIA seat, co-driver tablet, and driver arms. |
| Local capture `ref-04-garage-cust.jpg` | Garage — Customize panel | Live uniform-based customization tabs: `Paint` (24 swatches), `Finish`, `Livery`, `Number`, `Rims`, `Lamps`. |
| Local capture `ref-04b-settings-gfx.jpg` | Settings — Graphics | `Auto quality` checkbox, `Target frame rate` slider (45 fps default), `Graphics quality` slider, `ULTRA PERFORMANCE` (Classic) preset, `Enhance colors`, `Always full resolution`, `Show frame rate`. |
| Local capture `ref-05-mode.jpg` | Play — Mode selector | `1 PLAYER PRACTICE`, `2 PLAYERS · 1 SCREEN SAME SCREEN`, `2 SCREENS ONLINE` (excluded in Blind Apex). |
| Local capture `ref-06-stages.jpg` | Stage picker (Day) | Top-down 2D spline map preview (green start dot to orange finish dot), stage stats cards (`2.7 km`, `21 NOTES`, `0 HAIRPINS`, `Gravel`, `Day`, `YOUR BEST`), stage list (`Kettle Ridge`, `Hawthorn Lanes`, `Black Pines`, `Lantern Hollow`, `Ember Switchbacks`, `Titan Grove`...). |
| Local capture `ref-07-countdown.jpg` | Stage start countdown | 5-red-light F1/rally gantry hanging inside cockpit, animated co-driver turning helmeted head with boom mic toward driver while holding a live interactive road-spline tablet. |
| Local capture `ref-08-drive-day.jpg` | Driving — Cockpit day | 92 km/h in gear 3; realistic dappled pine-needle shadow projections over gravel road & ruts; 3D arms/gloves gripping chrome 3-spoke rally wheel; sequential shifter & hydraulic handbrake; minimal HUD (`0:04.7 / 2.6 KM TO GO`, bottom-right gear/speed/RPM bar, bottom-left damage bar + `Q/E`, `R`, `Esc` legend). |
| Local capture `ref-09-steer-left.jpg` | Steering & obstacle impact | Wheel turned left with IK hands following rim rotation; off-road gravel verge & grass tufts; tree trunk collision triggering `IMPACT / Damage 12%` toast and orange fill in damage gauge. |
| Local capture `ref-10-pause.jpg` | Pause overlay | `PAUSED` card with hazard stripe header, `RESUME`, `RESTART STAGE`, `SETTINGS`, `HOW TO PLAY`, `LEAVE STAGE`, and controller status footer. |
| Local capture `ref-11-night-rain-lobby.jpg` | Lobby — Night + Heavy Rain | Condition chips (`Default`, `Day`, `Foggy`, `Dusk`, `Night`, `Clear`) + `Heavy rain` checkbox updating live background sky/lighting immediately. |
| Local capture `ref-12-drive-night-rain-hibeam.jpg` | Driving — Night + Rain | Pitch black canopy lit solely by headlight spotlight cone, velocity-slanted rain streaks inside light cone, luminous backlit gauges & Halda tripmeter, mid-sweep dual wipers clearing windshield. |
| Local captures `ref-13-coop-lobby.jpg` & `ref-14-coop-hud.jpg` | Same-screen Co-op | Live handheld tablet map overlay bottom-right (`LIVE MAP`, speed readout, `100` / `200` m markers, direction cursor, animated thumb silhouettes); visible right hand releasing wheel to grab white sequential shifter during shift! |
| Local captures `ref-15-settings-codriver.jpg`..`ref-18-settings-camera.jpg` | Settings tabs | Complete exposed parameters for Co-driver, Audio, Controls, and Camera. |

## 3. Evidence Boundaries
- **Directly Observed**: All DOM layouts, UI flows, visual quality tiers (Classic vs Enhanced), 3D cockpit meshes, articulated IK arms/hands, shift hand animation, gauge/tripmeter canvases, co-op tablet map, weather/night/rain/puddle shaders, adaptive resolution/quality HUD messages, impact damage trigger, gear upshifts, and public asset inventories.
- **Inferred from Client Behavior**: Mathematical structure of terrain heightfields, spatial-hash road separation, friction-circle/Pacejka slip formulation, cylinder-firing AudioWorklet DSP synthesis, and dynamic lead-time pacenote scheduling observed in the public client code structure.
- **Could Not Verify**: Server-side leaderboard validation, cloud save database internals, Stripe payment flows, WebSocket relay internals, and remote 2-screen co-op networking — all explicitly excluded from **BLIND APEX — Rally** per scope requirements.

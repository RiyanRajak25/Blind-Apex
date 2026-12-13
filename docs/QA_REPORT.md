# QA report

| Check | Observed Result |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | Passed with zero errors under strict TypeScript configuration. |
| `npm run lint` (`eslint src tests`) | Passed with zero errors or warnings across `src/` and `tests/`. |
| `npm test` (`vitest run`) | **7 test files, 19 tests passed**. Includes 1,000 seeded stage checks, all 16 curated-stage handling runs, career/platform persistence checks, composer sizing at DPR 1/2, physics telemetry coverage, and weather-aware grading behavior. |
| `npm run test:e2e` | **All four scripts passed**: nested iframe/offline, touch/gamepad, co-op career/garage, and settings/restarts. Chrome `158.0.8127.109`; no page errors. Career results were both `FINISHED`, stored finishes incremented to 2, and the captured runs had 56% and 78% damage. |
| `e2e.mjs` (Nested iframe & offline) | Loaded `/frame`, started `#quick`, verified Cockpit and all four live cameras, accelerated, paused/resumed, recovered offline, and reloaded. 45-frame sample: median `16.7 ms`, p95 `16.9 ms`. |
| `input-e2e.mjs` (Touch & Gamepad) | Covered emulated phone landscape, simultaneous touch throttle + steering, analog Gamepad throttle, disconnect handling, and pause. `hardwareTested: false`. |
| `session-e2e.mjs` (Settings & restarts) | Enhanced/Performance, FOV persistence, camera cycling, hidden-tab pause/resume, and five restarts passed. Post-GC V8 heap samples ranged from `10.67M` to `11.76M` bytes; no page errors. |
| Live Visual QA (`visual-qa.mjs` & submission art) | Refreshed nine WebGL2 captures across menu, Garage, Solo Cockpit/Chase, and Co-op night/heavy rain. `visual-baseline.json` records 1280×720/DPR 1, 90 headless cockpit frames at median `33.2 ms` / p95 `50.4 ms`, and zero page/console errors. Windshield/world-rain brightness is reduced and the central road corridor is more readable; headless timings vary and are not device certification. Submission covers and previews were regenerated from the tested build. |
| Release Package (`npm run release`) | Five runtime files. JS `821.90 kB`, CSS `15.82 kB`, audio `2,010.63 kB`. Uncompressed payload `2,867,398 bytes`; archive `1,681,545 bytes`, CRC verified. The Vite >500 kB chunk warning remains. |

Compact QA JSON summaries are retained under `docs/qa/`. Generated screenshots, footage, and release cover/video media were removed from this local checkout to reclaim disk space; recreate them with `node scripts/visual-qa.mjs`, `node scripts/capture-submission.mjs`, and `python scripts/submission_art.py`. Physical devices, Safari/iOS/Android browsers, prolonged session thermal/GPU profiling, and live CrazyGames Developer Preview QA remain open before external launch.

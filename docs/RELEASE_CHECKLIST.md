# Release checklist

The release archive and submission assets are generated locally in `release/`. Always inspect `release/BUILD_REPORT.md` after every code or asset change.

- [x] Verify Solo Rally and Same-Screen Co-op modes in browser, confirming default Cockpit start and clean `C` cycle (`Cockpit -> Hood -> Bumper -> Chase -> Cockpit`) plus Replay camera cycling (`Chase -> Roadside -> Elevated -> Cockpit`).
- [x] Verify pause, `document.hidden` auto-pause, `+5 s` road recovery, stage finish, personal record ghost, garage vehicle unlocks/customization, save reload persistence, and malformed save fallback.
- [x] Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, and `npm run release` after final changes cleanly.
- [x] Visually verify menu/lobby/garage/cockpit/chase/night-rain WebGL2 captures, `cover-*.png`, and `gameplay-preview*.mp4`. Keep `docs/research/` and dev tools (`render-voice.mjs`, etc.) outside `dist/`.
- [ ] Complete hardware, CrazyGames Developer Preview, and working-title clearance checks listed in `release/RELEASE_CHECKLIST.md` before public portal publishing.

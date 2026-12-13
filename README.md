# Blind Apex — Rally

An original, client-side rally game with a driver-seat camera, offline co-driver speech, a same-screen passenger roadbook and local career records. Play the production build with a static web server. Opening the HTML directly from the filesystem will prevent browsers from loading its ES modules.

## Run locally

From this directory in PowerShell, run `npm.cmd run dev` and open the local URL it prints. Select **Drive stage** to race Alder Run in the Cinder S. For two players, open **Stages**, choose **Same-screen co-op**, and start the stage. The passenger uses the map and calls the approaching corners with J. K repeats the last call.

Use W/S or the arrow keys for throttle and brake, A/D to steer, Space to slide and R to recover with a time penalty. Q/E let the driver look left or right from the seat. Use F for headlights, M to mute and Escape to pause. A completed stage unlocks replay with cockpit, chase, roadside and elevated cameras.

## Development and packaging

The lockfile pins the toolchain. Restore packages with `npm.cmd ci --cache ..\.npm-cache`. Run `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd test`, `npm.cmd run build` and `npm.cmd run test:e2e`. The browser checks use a locally installed Chromium browser; see scripts/browser.mjs. In the Vite development server, F8 opens the tuning panel.

The static distribution is in dist. Run `npm.cmd run release` after building to validate and package it. Release documentation and submission art are in release. For measured results, see docs/QA_REPORT.md and release/PERFORMANCE_REPORT.md. Reference observations and their limits are in docs/research.

The default build uses Basic Launch settings. The platform adapter enables optional results-screen ads only in Full Launch builds configured with `VITE_ENABLE_ADS=true`. Progression and all stages work standalone.


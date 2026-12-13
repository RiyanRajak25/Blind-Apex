# Platform release checks

- [x] Relative nested-path iframe (`/frame`) loaded cleanly and accepted driving input in Chrome (`158.0.8127.37`), recording zero uncaught errors and blocking unauthorized external network calls (allowing only `crazygames-sdk-v3.js`).
- [x] Local Vite production build (`2,862,542` bytes across 5 files, `1,680,151` bytes zipped) passed root `index.html`, file count (`<= 1,500`), initial size (`<= 20 MB`), and CRC archive integrity validation.
- [x] Automated end-to-end verification completed for Solo Quick Drive, 4-camera cycling, Same-Screen Co-op (`LIVE MAP`, `J/K` notes), 2 complete curved stages, Replay camera switching, garage vehicle unlock + customization, reload persistence, malformed JSON fallback, and 5-restart memory checks.
- [x] Automated mobile portrait/landscape touch multi-touch controls (`gas + steer` without HUD button occlusion) and synthetic standard Gamepad analog driving verified.
- [x] CrazyGames SDK v3 adapter initialization, duplicate lifecycle suppression, portal `muteAudio` listener, local/data persistence fallback, and interrupted/disabled ad guards verified via unit tests (`platform.test.ts`).
- [ ] Upload and test `release/blind-apex-crazygames.zip` inside a live CrazyGames Developer Preview container (guest & account `SDK.data`, portal loading events, mute sync, and Full Launch ad flow if/when `VITE_ENABLE_ADS=true`).
- [ ] Exercise physical Android/iOS touch phones/tablets, physical USB/Bluetooth controllers, macOS/iOS Safari, Edge, and a low-memory (4 GB) Chromebook.
- [ ] Obtain publisher/legal sign-off on final release title (`BLIND APEX — Rally` provisionally selected; verify trademark clearance).
- [ ] Complete human playtesting calibration of late-game vehicle balance, stage par medal times, and speaker clarity.

No external upload or CrazyGames portal review has been performed from this environment.

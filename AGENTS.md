# Blind Apex — Rally Development Guidelines

Keep all work and downloads inside the surrounding REA workspace. Keep reference research captures (`docs/research/`) separate from runtime assets and `dist/`. Preserve full source provenance in `ASSET_MANIFEST.json`, `THIRD_PARTY_NOTICES.md`, and `LICENSES/`.

Live driving starts by default in the full 3D **Cockpit** camera (`Q`/`E` rotate driver head while seated; `C` cycles `Cockpit -> Hood -> Bumper -> Chase`). Replay supports multi-angle switching (`Chase`, `Cockpit`, `Roadside`, `Helicopter`), and Garage supports 3D orbit (`Outside`, `Inside`, `Rev It`). Exercise both Solo Rally and Local Same-Screen Co-op after input or camera changes.

Run all checks (`npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, `npm run build`, `npm run release`) and regenerate submission art from the tested game. Treat claims about handling, frame rate, and platform certification as evidence-dependent. Update `docs/PROJECT_STATE.md` and `docs/BUG_TRACKER.md` after meaningful changes.

# Third-party notices

The bundled 3D renderer, RoomEnvironment PMREM utility, and post-processing passes are from **Three.js**, licensed under the MIT License by the Three.js authors. The full notice is included in the runtime archive at `licenses/three.txt`. [Three.js](https://github.com/mrdoob/three.js)

**CrazyGames HTML5 SDK v3** (`https://sdk.crazygames.com/crazygames-sdk-v3.js`) is referenced via `<script async>` in `index.html` per CrazyGames HTML5 integration requirements and loaded externally when hosted on CrazyGames or online browsers; clean offline fallback runs automatically when unavailable. No CrazyGames SDK source code is bundled inside the distributable archive. [CrazyGames HTML5 SDK v3 docs](https://docs.crazygames.com/sdk/intro/)

All game logic, procedural road/terrain generators, custom GLSL weather/ground shaders, 10 multi-part 3D rally car rigs, 3D cockpits + IK crew, EngineDSP AudioWorklet synthesizer, foley effects, and UI assets are original works created for **BLIND APEX — Rally**. Reference research captures (`docs/research/`) and dev scripts (`scripts/`) are excluded from the runtime build.

The bundled English co-driver phrase atlas (`src/voice-assets/calls.wav`) consists of original rally pacenote recordings rendered offline using `@echogarden/espeak-ng-emscripten` (eSpeak NG) formant synthesis. Only the generated PCM waveform is distributed inside the runtime archive; the development-time synthesizer tool and language datasets remain excluded from `dist/`.

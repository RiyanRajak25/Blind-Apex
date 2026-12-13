# Audio & Acoustic Engineering Analysis

## 1. Directly Observed Audio Controls & Behavior
- **Settings UI** (local captures `ref-15-settings-codriver.jpg`, `ref-16-settings-audio.jpg`, `guide.txt`):
  - Master Sound toggle (`M` shortcut while driving), `Master volume` slider (`0–100%`), `Engine volume` slider (`100%` default with headroom above), independent `Spoken callouts` toggle on Co-driver tab.
  - Garage exposes a `REV IT` button (local capture `ref-02-garage-ext.jpg`) allowing players to audition engine note differences outside and inside the cabin before buying!
- **Co-Driver Speech** (`sec_audio.txt` + `audio.txt`):
  - Spoken alerts scale across calm pacenotes, urgent corner calls, and alarmed hazard warnings (`brake, brake!`, `caution!`, `slow down`, `flat out`), backed by browser `speechSynthesis` if sprite clips are unavailable.

## 2. Inferred Web Audio Synthesis Architecture
Inspection of the public audio architecture (`sec_audio.txt`) reveals why generic oscillator-only car sounds fail and how `pacenoterally.com` achieves visceral rally realism:
1. **Per-Cylinder Firing `AudioWorklet` (`EngineDSP`)**:
   - Models firing intervals per engine architecture (inline-4, flat-4 unequal-length boxer rumble, inline-5, inline-6, V8 crossplane, group-B turbo, high-revving V8/V10) rather than a single sawtooth oscillator.
   - Asymmetric unequal-length header delays sum cylinder pulses into distinct warble characteristics.
   - Dual feedback comb resonators model exhaust manifold & muffler tailpipe resonance; low-pass & bandpass intake + valvetrain tick layers add mechanical bite under throttle.
   - Transmission **straight-cut dogbox gear whine** scales dynamically with wheel speed/load (stronger inside cabin!).
   - Turbocharger modeling adds compressor spool whine tied to boost pressure, blow-off valve (`BOV`) flutter on throttle lift, and antilag/overrun **exhaust crackles & pops** on deceleration!
   - Cabin vs exterior filter split: switching camera outside vs inside changes low-pass muffling, exhaust-to-intake balance, and stereo spatiality.
2. **Environmental & Tactile Foley Buses**:
   - **Gravel / Dirt spray**: Bandpass filtered noise bursts modulated by tire slip and speed (heavier off-road and on loose gravel).
   - **Tire Squeal / Skid**: High-Q resonant tire chirp scales on tarmac/hardpack as lateral slip exceeds grip threshold.
   - **Rain & Windshield Wipers**: Outside downpour ambience vs muffled metallic roof drum/glass patter inside cockpit (`ck`), tire hydroplane water spray scaled with `v^2`, wiper servo motor hum + blade rubber swish + end-of-stroke mechanical knock!
   - **Impacts, Start Beeps & UI Clicks**: Sub-bass thump scaled with impact impulse magnitude, clean countdown start tones, mechanical starter crank on stage entry/rev demo, and soft Co-driver compression/high-pass bus (`> 110 Hz`) keeping callouts intelligible above loud exhaust.

## 3. Independently Proposed Audio Engine (`BLIND APEX — Rally`)
In `src/audio/`:
- `EngineWorklet.ts` + inline Blob-loaded `AudioWorkletProcessor` (with automatic `ScriptProcessorNode` / layered Web Audio fallback if strict CSP blocks worklet blobs) synthesizing authentic firing-order pulses, unequal headers, exhaust resonator combs, straight-cut gearbox whine, turbo spool/flutter/overrun pops for all 10 distinct cars!
- `FoleyBus.ts`: Procedurally synthesized (100% zero-copyright) rain patter + roof drum loop, tarmac tire squeal, loose-gravel pebble scatter loop, wind rush, water splash/spray, wiper swish/knock, impact crash transients, start countdown tones, and `REV IT` garage sequence.
- `VoicePlayer.ts` & `scripts/render-voice.mjs`: Expand our local CC0 `@echogarden/espeak-ng-emscripten` co-driver voice atlas (`calls.wav`) with clean dynamic compression + intelligent engine ducking (`sidechain gain`) while speaking, plus Web Speech fallback if audio context is suspended. Respect CrazyGames `muteAudio` / `Mute` priority strictly over user toggles.

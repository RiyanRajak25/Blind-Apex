# Performance report

Windows Chrome 158.0.8127.37, headless at 1000 × 640 CSS pixels. The test launched the production bundle in a same-origin iframe at a nested path, entered the first stage, accelerated, paused, resumed and recovered with networking disabled. With the cockpit displayed it measured 45 consecutive requestAnimationFrame intervals. The median was 16.7 ms and the 95th percentile was 16.8 ms. This is a short single-machine sample; hardware GPU identity, sustained thermals and frame rates on other devices remain unmeasured.

Five local request URLs were observed by the nested-path check. The complete distribution is about 2.05 MB uncompressed, including a 1.44 MB offline radio atlas. The initial bundle did not issue external requests in standalone mode. The licensed platform SDK is requested only in the platform context or explicit local SDK test mode. [Build measurements](BUILD_REPORT.md) · [Browser sample](../docs/qa/browser.json)

The touch fixture used a 780 × 390 emulated viewport with simultaneous contacts in the same Chrome runtime. Physical phone, Chromebook and gamepad performance remains unverified. [Input fixture](../docs/qa/inputs.json)

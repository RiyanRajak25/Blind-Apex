import { describe, expect, it } from 'vitest';
import { resolveColorGrade } from '../../src/rendering/colorGrade';
import { resolveEnvLighting } from '../../src/rendering/SkyDome';

describe('weather-aware post-processing grade', () => {
  it('keeps clear, sunset, fog, rain, and night palettes distinct but restrained', () => {
    const clear = resolveColorGrade(resolveEnvLighting('clear', 'forest'));
    const sunset = resolveColorGrade(resolveEnvLighting('sunset', 'forest'));
    const fog = resolveColorGrade(resolveEnvLighting('fog', 'forest'));
    const rain = resolveColorGrade(resolveEnvLighting('heavy rain', 'forest'));
    const night = resolveColorGrade(resolveEnvLighting('night', 'forest'));

    expect(sunset.warmth).toBeGreaterThan(clear.warmth);
    expect(fog.contrast).toBeLessThan(clear.contrast);
    expect(rain.saturation).toBeLessThan(clear.saturation);
    expect(night.saturation).toBeLessThan(rain.saturation);
    expect(night.vignette).toBeGreaterThan(clear.vignette);
    expect(rain.vignette).toBeLessThan(clear.vignette);
  });
});

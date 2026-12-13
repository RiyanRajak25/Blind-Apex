import type { EnvLighting } from './SkyDome';

export interface ColorGrade {
  saturation: number;
  contrast: number;
  warmth: number;
  vignette: number;
}

export function resolveColorGrade(
  env: Pick<EnvLighting, 'nightLights' | 'rainAmount' | 'fogDensity' | 'sunIntensity'>,
): ColorGrade {
  const isNight = env.nightLights > 0.7;
  const isRain = env.rainAmount > 0.2;
  const isSunset = env.nightLights > 0.3 && !isNight && env.sunIntensity > 1.4;

  return {
    saturation: isNight ? 0.88 : isRain ? 0.94 : isSunset ? 1.06 : 1.02,
    contrast: isRain ? 0.97 : env.fogDensity > 0.015 ? 0.96 : 1.035,
    warmth: isSunset ? 0.055 : isNight ? -0.02 : 0,
    vignette: isNight ? 0.13 : isRain ? 0.045 : 0.075,
  };
}

export const COLOR_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uWarmth: { value: 0 },
    uVignette: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luminance), color, uSaturation);
      color = max(vec3(0.0), (color - 0.5) * uContrast + 0.5);
      color *= vec3(1.0 + uWarmth, 1.0, 1.0 - uWarmth * 0.45);
      vec2 frame = (vUv - 0.5) * vec2(1.0, 0.86);
      float edge = smoothstep(0.35, 0.82, length(frame));
      color *= 1.0 - uVignette * edge;
      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

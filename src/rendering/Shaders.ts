import * as THREE from 'three';

/**
 * Inject rotated stochastic multi-tap sampling on PBR MeshStandardMaterial
 * so gravel / forest grass never shows repetitive UV tiling grids.
 */
export function applyStochasticGroundShader(
  mat: THREE.MeshStandardMaterial,
  opts: { wetFactor: number },
): void {
  mat.userData.uWet = { value: opts.wetFactor };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = mat.userData.uWet;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWet;
varying vec3 vWorldP;
vec4 sampleRot(sampler2D t, vec2 p, float ang) {
  float c = cos(ang), s = sin(ang);
  return texture2D(t, mat2(c, -s, s, c) * p);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec2 wp = vWorldP.xz * 0.14;
  float mixK = 0.5 + 0.5 * sin(vWorldP.x * 0.08 + vWorldP.z * 0.07);
  vec4 c1 = sampleRot(map, wp, 0.37);
  vec4 c2 = sampleRot(map, wp * 0.87 + vec2(3.7, 1.9), 1.94);
  vec4 texCol = mix(c1, c2, mixK);
  texCol.rgb *= mix(1.0, 0.62, uWet * 0.75);
  diffuseColor *= texCol;
#endif`,
      );
  };
  mat.customProgramCacheKey = () => 'baStochasticGround';
}

/**
 * Cockpit windscreen glass shader: draws delicate wiper-cleared fan arcs,
 * diagonal water streaks, and raindrop beads refracting exterior light when raining.
 */
export function createWindshieldMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: {
    uRain: { value: number };
    uSpeed: { value: number };
    uTime: { value: number };
    uWipeA: { value: number };
    uWipeB: { value: number };
    uDust: { value: number };
  };
} {
  const uniforms = {
    uRain: { value: 0 },
    uSpeed: { value: 0 },
    uTime: { value: 0 },
    uWipeA: { value: -0.35 },
    uWipeB: { value: -0.35 },
    uDust: { value: 0.12 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uRain;
      uniform float uSpeed;
      uniform float uTime;
      uniform float uWipeA;
      uniform float uWipeB;
      uniform float uDust;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float wiperArc(vec2 p, vec2 piv, float ang, float r0, float r1) {
        vec2 d = p - piv;
        float dist = length(d);
        if (dist < r0 || dist > r1) return 0.0;
        float a = atan(d.y, d.x);
        // Swept sector near bottom-to-top
        float inArc = smoothstep(0.08, 2.75, a) * (1.0 - smoothstep(2.75, 3.05, a));
        float bladeDist = abs(sin(a - ang));
        return inArc * smoothstep(0.04, 0.35, bladeDist);
      }

      void main() {
        // Subtle cabin glass reflection & corner dust
        float edgeDust = smoothstep(0.32, 0.55, length(vUv - vec2(0.5, 0.48))) * uDust;
        vec3 dustCol = vec3(0.52, 0.48, 0.40);
        float alpha = edgeDust * 0.45 + 0.04;

        if (uRain > 0.01) {
          vec2 uvFlow = vUv * vec2(20.0, 10.0);
          uvFlow.y += uTime * (1.5 + uSpeed * 0.12);
          vec2 id = floor(uvFlow);
          vec2 gv = fract(uvFlow) - 0.5;
          float n = hash21(id);
          vec2 offs = vec2(sin(n * 31.0) * 0.25, cos(n * 19.0) * 0.25);
          float drop = smoothstep(0.24, 0.05, length(gv - offs)) * step(0.62, n);
          float streak = smoothstep(0.11, 0.0, abs(gv.x - offs.x)) * smoothstep(0.4, -0.4, gv.y) * step(0.78, n);

          float clearA = wiperArc(vUv, vec2(0.32, 0.02), uWipeA, 0.14, 0.78);
          float clearB = wiperArc(vUv, vec2(0.70, 0.02), uWipeB, 0.14, 0.78);
          float wetMask = mix(1.0, 0.22, clamp(clearA + clearB, 0.0, 1.0));
          float centerView = smoothstep(0.18, 0.42, abs(vUv.x - 0.5));
          wetMask *= mix(0.55, 1.0, centerView);

          float rVal = (drop * 0.58 + streak * 0.28) * uRain * wetMask;
          alpha += rVal * 0.34;
          vec3 waterCol = vec3(0.62, 0.72, 0.82);
          gl_FragColor = vec4(mix(dustCol, waterCol, clamp(rVal * 1.6, 0.0, 1.0)), clamp(alpha, 0.0, 0.42));
          return;
        }
        gl_FragColor = vec4(dustCol, alpha);
      }
    `,
  });
  return { material, uniforms };
}

import * as THREE from 'three';
import type { Biome, Weather } from '../core/state';

export interface EnvLighting {
  skyHex: number;
  zenithHex: number;
  horizonHex: number;
  fogHex: number;
  fogDensity: number;
  sunHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  sunDir: [number, number, number];
  exposure: number;
  rainAmount: number;
  nightLights: number; // 0 = day, 0.65 = dusk, 1.0 = pitch night
  shadowsEnabled: boolean;
}

export function resolveEnvLighting(
  weather: Weather,
  biome: Biome,
  enhanceColors = true,
  forceRain = false,
): EnvLighting {
  const boost = enhanceColors ? 1.08 : 0.96;
  const isRedwood = biome === 'redwood';
  const isAlpine = biome === 'alpine';

  switch (weather) {
    case 'night':
      return {
        skyHex: 0x03060b,
        zenithHex: 0x010205,
        horizonHex: 0x080e16,
        fogHex: 0x04070e,
        fogDensity: forceRain ? 0.0145 : 0.011,
        sunHex: 0x526b92,
        sunIntensity: 0.08,
        hemiSkyHex: 0x121d2e,
        hemiGroundHex: 0x05070a,
        hemiIntensity: 0.07,
        sunDir: [-0.45, 0.35, -0.6],
        exposure: 0.9,
        rainAmount: forceRain ? 1.0 : 0,
        nightLights: 1.0,
        shadowsEnabled: false,
      };
    case 'sunset':
      return {
        skyHex: isRedwood ? 0xc27f4e : 0xb8704a,
        zenithHex: 0x383e66,
        horizonHex: isRedwood ? 0xf2a55e : 0xea8652,
        fogHex: isRedwood ? 0x9c6e4b : 0x8e604b,
        fogDensity: isRedwood ? 0.0085 : 0.0068,
        sunHex: 0xffb36b,
        sunIntensity: 1.95 * boost,
        hemiSkyHex: 0xffbfa0,
        hemiGroundHex: 0x3b2c22,
        hemiIntensity: 0.58,
        sunDir: [0.85, 0.22, -0.45],
        exposure: 1.08,
        rainAmount: 0,
        nightLights: 0.45,
        shadowsEnabled: true,
      };
    case 'fog':
      return {
        skyHex: 0x9fa9ac,
        zenithHex: 0x8d999e,
        horizonHex: 0xbac3c4,
        fogHex: 0xaab4b6,
        fogDensity: 0.022,
        sunHex: 0xdfe4e6,
        sunIntensity: 0.85,
        hemiSkyHex: 0xd0d8da,
        hemiGroundHex: 0x484d46,
        hemiIntensity: 0.72,
        sunDir: [0.35, 0.65, -0.5],
        exposure: 0.98,
        rainAmount: 0,
        nightLights: 0.3,
        shadowsEnabled: false,
      };
    case 'overcast':
      return {
        skyHex: isAlpine ? 0x9aa9b8 : 0x9ca6a8,
        zenithHex: 0x768694,
        horizonHex: 0xbcc4c6,
        fogHex: 0x9da7aa,
        fogDensity: 0.0065,
        sunHex: 0xe8edf2,
        sunIntensity: 1.15 * boost,
        hemiSkyHex: 0xcfd8de,
        hemiGroundHex: 0x474f3b,
        hemiIntensity: 0.72,
        sunDir: [0.4, 0.72, -0.42],
        exposure: 1.0,
        rainAmount: 0,
        nightLights: 0,
        shadowsEnabled: true,
      };
    case 'rain':
      return {
        skyHex: 0x5c6872,
        zenithHex: 0x3c4752,
        horizonHex: 0x79848c,
        fogHex: 0x626d75,
        fogDensity: 0.0115,
        sunHex: 0xc2d0dc,
        sunIntensity: 0.82,
        hemiSkyHex: 0x8e9da8,
        hemiGroundHex: 0x2d332c,
        hemiIntensity: 0.56,
        sunDir: [0.35, 0.6, -0.55],
        exposure: 0.96,
        rainAmount: 0.65,
        nightLights: 0.35,
        shadowsEnabled: false,
      };
    case 'heavy rain':
      return {
        skyHex: 0x36404a,
        zenithHex: 0x1e262e,
        horizonHex: 0x4e5964,
        fogHex: 0x3d4752,
        fogDensity: 0.0175,
        sunHex: 0x9cb0c2,
        sunIntensity: 0.55,
        hemiSkyHex: 0x6c7c8a,
        hemiGroundHex: 0x202621,
        hemiIntensity: 0.45,
        sunDir: [0.25, 0.55, -0.6],
        exposure: 0.92,
        rainAmount: 1.0,
        nightLights: 0.65,
        shadowsEnabled: false,
      };
    case 'clear':
    default:
      return {
        skyHex: 0x8ab8de,
        zenithHex: 0x3c76b8,
        horizonHex: 0xcde0ee,
        fogHex: 0xb7cfe0,
        fogDensity: 0.0044,
        sunHex: 0xfff3d8,
        sunIntensity: 2.35 * boost,
        hemiSkyHex: 0xc7e0f5,
        hemiGroundHex: 0x4d5634,
        hemiIntensity: 0.66,
        sunDir: [0.62, 0.72, -0.42],
        exposure: 1.05,
        rainAmount: 0,
        nightLights: 0,
        shadowsEnabled: true,
      };
  }
}

export class SkyDome {
  readonly group = new THREE.Group();
  private readonly mat: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;

  constructor(env: EnvLighting) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(env.zenithHex) },
        uHorizon: { value: new THREE.Color(env.horizonHex) },
        uSunCol: { value: new THREE.Color(env.sunHex) },
        uSunDir: { value: new THREE.Vector3(...env.sunDir).normalize() },
        uSunDisc: { value: env.nightLights > 0.7 ? 0.0 : env.rainAmount > 0.2 ? 0.15 : 1.0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith, uHorizon, uSunCol, uSunDir;
        uniform float uSunDisc;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = pow(clamp(d.y, 0.0, 1.0), 0.55);
          vec3 col = mix(uHorizon, uZenith, h);
          float sunDot = max(0.0, dot(d, normalize(uSunDir)));
          float halo = pow(sunDot, 12.0) * 0.42 + pow(sunDot, 220.0) * 1.4;
          col += uSunCol * halo * uSunDisc;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const geo = new THREE.SphereGeometry(950, 24, 16);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2;
    this.group.add(this.mesh);
  }

  updateLighting(env: EnvLighting): void {
    this.mat.uniforms.uZenith.value.setHex(env.zenithHex);
    this.mat.uniforms.uHorizon.value.setHex(env.horizonHex);
    this.mat.uniforms.uSunCol.value.setHex(env.sunHex);
    this.mat.uniforms.uSunDir.value.set(...env.sunDir).normalize();
    this.mat.uniforms.uSunDisc.value = env.nightLights > 0.7 ? 0.0 : env.rainAmount > 0.2 ? 0.15 : 1.0;
  }

  follow(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

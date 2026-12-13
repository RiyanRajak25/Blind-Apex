import * as THREE from 'three';
import { clamp } from '../core/math';
import type { GaugeStyle, TripStyle } from '../config/vehicles';

export class DashboardCanvas {
  readonly dashCanvas = document.createElement('canvas');
  readonly dashTex: THREE.CanvasTexture;
  readonly tripCanvas = document.createElement('canvas');
  readonly tripTex: THREE.CanvasTexture;
  private readonly dg: CanvasRenderingContext2D;
  private readonly tg: CanvasRenderingContext2D;
  private lastDraw = -1;

  constructor(
    private gaugeStyle: GaugeStyle,
    private tripStyle: TripStyle,
    private redlineRpm: number,
  ) {
    this.dashCanvas.width = 512;
    this.dashCanvas.height = 220;
    this.dg = this.dashCanvas.getContext('2d')!;
    this.dashTex = new THREE.CanvasTexture(this.dashCanvas);
    this.dashTex.colorSpace = THREE.SRGBColorSpace;
    this.dashTex.anisotropy = 4;

    this.tripCanvas.width = 360;
    this.tripCanvas.height = 132;
    this.tg = this.tripCanvas.getContext('2d')!;
    this.tripTex = new THREE.CanvasTexture(this.tripCanvas);
    this.tripTex.colorSpace = THREE.SRGBColorSpace;
    this.tripTex.anisotropy = 4;

    this.update(0, 1200, 1, 0, 0, true);
  }

  configure(gaugeStyle: GaugeStyle, tripStyle: TripStyle, redlineRpm: number): void {
    this.gaugeStyle = gaugeStyle;
    this.tripStyle = tripStyle;
    this.redlineRpm = redlineRpm;
    this.lastDraw = -1;
  }

  update(
    speedKmh: number,
    rpm: number,
    gear: number,
    distKm: number,
    timeSec: number,
    force = false,
  ): void {
    const now = performance.now();
    if (!force && now - this.lastDraw < 33) return;
    this.lastDraw = now;

    this.drawDash(speedKmh, rpm, gear);
    this.drawTrip(distKm, timeSec);
    this.dashTex.needsUpdate = true;
    this.tripTex.needsUpdate = true;
  }

  private drawDash(speedKmh: number, rpm: number, gear: number): void {
    const g = this.dg;
    const W = 512;
    const H = 220;

    g.fillStyle = '#0c0e11';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#d62839';
    g.lineWidth = 4;
    g.strokeRect(4, 4, W - 8, H - 8);

    const gearStr = gear === -1 ? 'R' : String(gear);
    const rpmFrac = clamp(rpm / Math.max(4000, this.redlineRpm), 0, 1);

    if (this.gaugeStyle === 'tft' || this.gaugeStyle === 'hex') {
      // Shift LED bar across top
      const nLed = 12;
      for (let i = 0; i < nLed; i++) {
        const active = rpmFrac >= 0.45 + (i / nLed) * 0.52;
        g.fillStyle = !active
          ? '#1e2228'
          : i >= 9
            ? '#ff2d2d'
            : i >= 5
              ? '#ff9f1a'
              : '#2be066';
        g.fillRect(28 + i * 38, 16, 30, 12);
      }
      // Large gear box center-left
      g.fillStyle = '#ff6b1a';
      g.font = '900 108px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(gearStr, 108, 128);
      // Digital speed & bar
      g.fillStyle = '#f2f5f7';
      g.font = '900 84px monospace';
      g.textAlign = 'right';
      g.fillText(String(Math.round(speedKmh)), 474, 106);
      g.fillStyle = '#9aa3ad';
      g.font = 'bold 20px sans-serif';
      g.fillText('KM/H', 474, 152);
      // RPM bar bottom
      g.fillStyle = '#1c2026';
      g.fillRect(190, 174, 290, 22);
      g.fillStyle = rpmFrac > 0.88 ? '#ff2d2d' : '#ff6b1a';
      g.fillRect(190, 174, 290 * rpmFrac, 22);
      return;
    }

    // Twin Analog Dials (authentic Kestrel/Marten look in ref-08!)
    this.drawDial(g, 134, 114, 82, speedKmh / 260, String(Math.round(speedKmh)), 'KM/H', false);
    this.drawDial(g, 378, 114, 82, rpmFrac, String(Math.round(rpm / 100) / 10), 'RPM x1k', true);

    // Center glowing amber 7-segment style gear readout + small boost/water gauge
    g.fillStyle = '#14171c';
    g.fillRect(228, 36, 56, 48);
    g.strokeStyle = '#333942';
    g.lineWidth = 2;
    g.strokeRect(228, 36, 56, 48);
    g.fillStyle = '#ff7b24';
    g.font = 'bold 34px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(gearStr, 256, 156);
    g.fillStyle = '#e52b2b';
    g.beginPath();
    g.arc(256, 60, 6, 0, Math.PI * 2);
    g.fill();
  }

  private drawDial(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    frac: number,
    centerLabel: string,
    subLabel: string,
    hasRedline: boolean,
  ): void {
    g.fillStyle = '#111317';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#737982';
    g.lineWidth = 3;
    g.stroke();

    const a0 = Math.PI * 0.78;
    const a1 = Math.PI * 2.22;
    const span = a1 - a0;

    if (hasRedline) {
      g.strokeStyle = '#d62839';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(cx, cy, r - 10, a0 + span * 0.84, a1);
      g.stroke();
    }

    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * span;
      const inRed = hasRedline && i >= 7;
      g.strokeStyle = inRed ? '#ff4a4a' : '#e6eaef';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16));
      g.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      g.stroke();
    }

    g.fillStyle = '#e8ecef';
    g.font = 'bold 20px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(centerLabel, cx, cy + 32);
    g.fillStyle = '#8b939d';
    g.font = 'bold 12px sans-serif';
    g.fillText(subLabel, cx, cy + 52);

    // Glowing red needle
    const na = a0 + clamp(frac, 0, 1) * span;
    g.strokeStyle = '#ff3b28';
    g.lineWidth = 4.5;
    g.beginPath();
    g.moveTo(cx - Math.cos(na) * 12, cy - Math.sin(na) * 12);
    g.lineTo(cx + Math.cos(na) * (r - 12), cy + Math.sin(na) * (r - 12));
    g.stroke();

    g.fillStyle = '#333';
    g.beginPath();
    g.arc(cx, cy, 8, 0, Math.PI * 2);
    g.fill();
  }

  private drawTrip(distKm: number, timeSec: number): void {
    const g = this.tg;
    const W = 360;
    const H = 132;
    if (this.tripStyle === 'halda') {
      // Classic Halda metallic white/silver faceplate with black mechanical roller drums!
      g.fillStyle = '#dde0e3';
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#2c3035';
      g.lineWidth = 6;
      g.strokeRect(3, 3, W - 6, H - 6);

      const totalTenths = Math.floor(Math.max(0, distKm) * 100);
      const digits = String(totalTenths % 100000).padStart(5, '0');
      for (let i = 0; i < 5; i++) {
        const bx = 26 + i * 48;
        g.fillStyle = i >= 3 ? '#c82020' : '#181a1d';
        g.fillRect(bx, 22, 40, 48);
        g.fillStyle = '#f5f6f7';
        g.font = 'bold 34px monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(digits[i], bx + 20, 47);
      }

      const secStr = String(Math.floor(timeSec) % 10000).padStart(4, '0');
      for (let i = 0; i < 4; i++) {
        const bx = 50 + i * 44;
        g.fillStyle = i >= 2 ? '#c82020' : '#181a1d';
        g.fillRect(bx, 82, 34, 34);
        g.fillStyle = '#f5f6f7';
        g.font = 'bold 22px monospace';
        g.fillText(secStr[i], bx + 17, 100);
      }
      // Control knobs right
      g.fillStyle = '#181a1d';
      g.beginPath();
      g.arc(308, 46, 12, 0, Math.PI * 2);
      g.arc(308, 92, 12, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = '#121519';
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#ff6b1a';
      g.lineWidth = 4;
      g.strokeRect(4, 4, W - 8, H - 8);
      g.fillStyle = '#ff8c28';
      g.font = 'bold 42px monospace';
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(distKm.toFixed(2) + ' KM', W - 26, 46);
      g.fillStyle = '#e5e9ee';
      g.font = 'bold 28px monospace';
      g.fillText(timeSec.toFixed(1) + ' S', W - 26, 96);
    }
  }

  dispose(): void {
    this.dashTex.dispose();
    this.tripTex.dispose();
  }
}

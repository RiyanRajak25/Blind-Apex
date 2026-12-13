import { clamp } from '../core/math';
import type { GameSettings } from '../core/state';
import type { DriverInput } from '../physics/vehiclePhysics';

export interface EdgeActions {
  pause: boolean;
  recover: boolean;
  camNext: boolean;
  highBeam: boolean;
  muteToggle: boolean;
  coCall: boolean;
  coRepeat: boolean;
  lookLeft: boolean;
  lookRight: boolean;
  lookBack: boolean;
  shiftDir: -1 | 0 | 1;
}

export class InputManager {
  private readonly keysDown = new Set<string>();
  private readonly touchKeys = new Set<string>();
  private touchSteerSlider = 0;
  private prevPadButtons: boolean[] = [];
  connectedControllerName = '';

  private pendingEdges: EdgeActions = this.emptyEdges();

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('gamepadconnected', this.refreshGamepadMeta);
    window.addEventListener('gamepaddisconnected', this.refreshGamepadMeta);
    this.refreshGamepadMeta();
  }

  private emptyEdges(): EdgeActions {
    return {
      pause: false,
      recover: false,
      camNext: false,
      highBeam: false,
      muteToggle: false,
      coCall: false,
      coRepeat: false,
      lookLeft: false,
      lookRight: false,
      lookBack: false,
      shiftDir: 0,
    };
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') return;
    if (tag === 'SELECT' || tag === 'TEXTAREA') return;

    const k = e.key.toLowerCase();
    const code = e.code;
    const isFresh = !this.keysDown.has(k) && !this.keysDown.has(code);
    this.keysDown.add(k);
    this.keysDown.add(code);

    if (k === ' ' || k.startsWith('arrow')) {
      e.preventDefault();
    }

    if (!isFresh) return;
    if (k === 'escape' || k === 'p') this.pendingEdges.pause = true;
    if (k === 'r') this.pendingEdges.recover = true;
    if (k === 'c') this.pendingEdges.camNext = true;
    if (k === 'f') this.pendingEdges.highBeam = true;
    if (k === 'm') this.pendingEdges.muteToggle = true;
    if (k === 'j') this.pendingEdges.coCall = true;
    if (k === 'k') this.pendingEdges.coRepeat = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight' || k === 'x') this.pendingEdges.shiftDir = 1;
    if (k === 'z') this.pendingEdges.shiftDir = -1;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.key.toLowerCase());
    this.keysDown.delete(e.code);
  };

  private onBlur = (): void => {
    this.keysDown.clear();
    this.touchKeys.clear();
    this.touchSteerSlider = 0;
  };

  private refreshGamepadMeta = (): void => {
    const pads = navigator.getGamepads?.() ?? [];
    const found = Array.from(pads).find((p) => p && p.connected);
    this.connectedControllerName = found ? found.id : '';
  };

  bindTouchContainer(container: HTMLElement): void {
    const slider = container.querySelector('#steering') as HTMLInputElement | null;
    if (slider) {
      slider.addEventListener('input', () => {
        this.touchSteerSlider = clamp(Number(slider.value) / 100, -1, 1);
      });
      const resetSlider = () => {
        slider.value = '0';
        this.touchSteerSlider = 0;
      };
      slider.addEventListener('pointerup', resetSlider);
      slider.addEventListener('pointercancel', resetSlider);
    }

    container.querySelectorAll<HTMLElement>('[data-key]').forEach((btn) => {
      const k = btn.dataset.key!;
      const down = (e: PointerEvent) => {
        e.preventDefault();
        btn.classList.add('active');
        this.touchKeys.add(k);
        if (k === 'r') this.pendingEdges.recover = true;
      };
      const up = () => {
        btn.classList.remove('active');
        this.touchKeys.delete(k);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    });
  }

  private has(k: string): boolean {
    return this.keysDown.has(k) || this.touchKeys.has(k);
  }

  sample(settings: GameSettings): { driver: DriverInput; edges: EdgeActions } {
    const edges = { ...this.pendingEdges };
    this.pendingEdges = this.emptyEdges();

    let throttle = this.has('w') || this.has('arrowup') ? 1 : 0;
    let brake = this.has('s') || this.has('arrowdown') ? 1 : 0;
    let steer = 0;
    let analogSteer = false;
    if (this.has('a') || this.has('arrowleft')) steer -= 1;
    if (this.has('d') || this.has('arrowright')) steer += 1;
    if (Math.abs(this.touchSteerSlider) > 0.04) {
      steer = this.touchSteerSlider;
      analogSteer = true;
    }

    let handbrake = this.has(' ') || this.has('space');
    edges.lookLeft = this.has('q');
    edges.lookRight = this.has('e');
    edges.lookBack = this.has('b');

    // Poll standard gamepad
    const pads = navigator.getGamepads?.() ?? [];
    const pad = Array.from(pads).find((p) => p && p.connected);
    if (pad) {
      this.connectedControllerName = pad.id;
      const rawX = pad.axes[0] ?? 0;
      const dead = 0.06;
      if (Math.abs(rawX) > dead) {
        const s = (Math.abs(rawX) - dead) / (1 - dead);
        const shaped = Math.pow(clamp(s, 0, 1), 1.15 / Math.max(0.4, settings.steerSensitivity));
        steer = Math.sign(rawX) * shaped;
        analogSteer = true;
      }
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (rt > 0.05) throttle = Math.max(throttle, rt);
      if (lt > 0.05) brake = Math.max(brake, lt);
      if (pad.buttons[0]?.pressed || pad.buttons[1]?.pressed) handbrake = true; // A or B
      if (pad.buttons[4]?.pressed) edges.lookLeft = true; // LB
      if (pad.buttons[5]?.pressed) edges.lookRight = true; // RB

      const edgeBtn = (idx: number): boolean => {
        const now = !!pad.buttons[idx]?.pressed;
        const was = !!this.prevPadButtons[idx];
        this.prevPadButtons[idx] = now;
        return now && !was;
      };
      if (edgeBtn(9)) edges.pause = true; // Start
      if (edgeBtn(3)) edges.recover = true; // Y
      if (edgeBtn(2)) edges.camNext = true; // X
    } else if (this.connectedControllerName) {
      this.connectedControllerName = '';
      this.prevPadButtons.length = 0;
    }

    return {
      driver: {
        throttle,
        brake,
        steer,
        handbrake,
        steerSpeedScale: settings.steerSensitivity,
        analogSteer,
        gearShift: edges.shiftDir,
      },
      edges,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('gamepadconnected', this.refreshGamepadMeta);
    window.removeEventListener('gamepaddisconnected', this.refreshGamepadMeta);
  }
}

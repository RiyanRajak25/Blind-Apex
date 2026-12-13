import { describe, expect, it } from 'vitest';
import { syncComposerSize } from '../../src/rendering/composerSizing';

class FakeComposer {
  pixelRatio = 1;
  width = 0;
  height = 0;
  targetWidth = 0;
  targetHeight = 0;

  setPixelRatio(pixelRatio: number): void {
    this.pixelRatio = pixelRatio;
    this.setSize(this.width, this.height);
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.targetWidth = Math.round(width * this.pixelRatio);
    this.targetHeight = Math.round(height * this.pixelRatio);
  }
}

describe('EffectComposer sizing', () => {
  it.each([1, 2])('keeps physical targets at the expected DPR %i size over reloads and scale changes', (dpr) => {
    const composer = new FakeComposer();
    const logicalWidth = 1280;
    const logicalHeight = 720;

    for (const scale of [1, 0.7, 0.5, 1]) {
      syncComposerSize(composer, logicalWidth, logicalHeight, dpr * scale);
      expect(composer.targetWidth).toBe(Math.round(logicalWidth * dpr * scale));
      expect(composer.targetHeight).toBe(Math.round(logicalHeight * dpr * scale));
    }

    // A rebuilt composer can inherit the renderer's already-scaled pixel ratio.
    const rebuiltComposer = new FakeComposer();
    rebuiltComposer.pixelRatio = dpr;
    syncComposerSize(rebuiltComposer, logicalWidth, logicalHeight, dpr);
    expect(rebuiltComposer.targetWidth).toBe(logicalWidth * dpr);
    expect(rebuiltComposer.targetHeight).toBe(logicalHeight * dpr);
  });
});

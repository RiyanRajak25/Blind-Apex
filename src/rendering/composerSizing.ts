export interface ComposerSizingTarget {
  setPixelRatio(pixelRatio: number): void;
  setSize(width: number, height: number): void;
}

export function syncComposerSize(
  composer: ComposerSizingTarget,
  width: number,
  height: number,
  pixelRatio: number,
): void {
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);
}

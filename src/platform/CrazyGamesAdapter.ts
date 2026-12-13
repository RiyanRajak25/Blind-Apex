interface CGSDKv3 {
  init: () => Promise<void>;
  environment?: string;
  game?: {
    settings?: { muteAudio?: boolean; disableChat?: boolean };
    addSettingsChangeListener?: (cb: (s: { muteAudio?: boolean }) => void) => void;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    loadingStart?: () => void;
    loadingStop?: () => void;
    happytime?: () => void;
  };
  data?: {
    getItem?: (k: string) => string | null;
    setItem?: (k: string, v: string) => void;
    removeItem?: (k: string) => void;
  };
  ad?: {
    hasAdblock?: () => Promise<boolean>;
    requestAd?: (
      kind: 'midgame' | 'rewarded',
      cb: { adStarted: () => void; adFinished: () => void; adError: (err?: unknown) => void },
    ) => void;
  };
}

export class CrazyGamesAdapter {
  private initPromise: Promise<void> | null = null;
  private sdk: CGSDKv3 | null = null;
  private isLoading = false;
  private isPlaying = false;
  private platformMuted = false;
  private adMuted = false;
  private adBlocked = false;
  private adsEnabledByBuild = import.meta.env.VITE_ENABLE_ADS === 'true';

  onMuteChange?: (muted: boolean) => void;

  get muted(): boolean {
    return this.platformMuted || this.adMuted;
  }

  get adsAvailable(): boolean {
    return this.adsEnabledByBuild && !this.adBlocked && !!this.sdk?.ad?.requestAd;
  }

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const g = (typeof window !== 'undefined'
        ? (window as unknown as { CrazyGames?: { SDK?: CGSDKv3 } }).CrazyGames?.SDK
        : undefined) ?? null;
      if (!g) return;
      try {
        await g.init();
        this.sdk = g;
        this.platformMuted = !!g.game?.settings?.muteAudio;
        g.game?.addSettingsChangeListener?.((s) => {
          this.platformMuted = !!s.muteAudio;
          this.onMuteChange?.(this.muted);
        });
        if (this.adsEnabledByBuild && g.ad?.hasAdblock) {
          try {
            this.adBlocked = await g.ad.hasAdblock();
          } catch {
            this.adBlocked = true;
          }
        }
      } catch {
        this.sdk = null;
      }
    })();
    return this.initPromise;
  }

  loading(active: boolean): void {
    if (this.isLoading === active) return;
    this.isLoading = active;
    try {
      if (active) this.sdk?.game?.loadingStart?.();
      else this.sdk?.game?.loadingStop?.();
    } catch {
      // Safe offline ignore
    }
  }

  playing(active: boolean): void {
    if (this.isPlaying === active) return;
    this.isPlaying = active;
    try {
      if (active) this.sdk?.game?.gameplayStart?.();
      else this.sdk?.game?.gameplayStop?.();
    } catch {
      // Safe offline ignore
    }
  }

  happy(): void {
    try {
      this.sdk?.game?.happytime?.();
    } catch {
      // Safe ignore
    }
  }

  read(key: string): string | null {
    try {
      const cgVal = this.sdk?.data?.getItem?.(key);
      if (cgVal !== undefined && cgVal !== null) return cgVal;
    } catch {
      // Fallback
    }
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  write(key: string, value: string): void {
    try {
      this.sdk?.data?.setItem?.(key, value);
    } catch {
      // Ignore
    }
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore quota errors cleanly
    }
  }

  requestAd(kind: 'midgame' | 'rewarded', suspend: () => void, restore: () => void): Promise<boolean> {
    if (!this.adsAvailable || !this.sdk?.ad?.requestAd) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        this.adMuted = false;
        this.onMuteChange?.(this.muted);
        restore();
        resolve(ok);
      };
      this.sdk!.ad!.requestAd!(kind, {
        adStarted: () => {
          this.adMuted = true;
          this.onMuteChange?.(this.muted);
          suspend();
        },
        adFinished: () => done(true),
        adError: () => {
          this.adBlocked = true;
          done(false);
        },
      });
    });
  }
}

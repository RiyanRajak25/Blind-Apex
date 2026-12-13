import { afterEach, expect, it, vi } from 'vitest';
import { CrazyGamesAdapter } from '../../src/platform/CrazyGamesAdapter';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function mockSdkHost() {
  let settingsCb: ((s: { muteAudio?: boolean }) => void) | undefined;
  const store = new Map<string, string>();
  const sdk = {
    init: vi.fn(async () => {}),
    game: {
      settings: { muteAudio: false },
      addSettingsChangeListener: vi.fn((cb) => {
        settingsCb = cb;
      }),
      gameplayStart: vi.fn(),
      gameplayStop: vi.fn(),
      loadingStart: vi.fn(),
      loadingStop: vi.fn(),
      happytime: vi.fn(),
    },
    data: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
    ad: {
      hasAdblock: vi.fn(async () => false),
      requestAd: vi.fn(),
    },
  };
  vi.stubGlobal('window', { CrazyGames: { SDK: sdk } });
  return { sdk, triggerMute: () => settingsCb?.({ muteAudio: true }) };
}

it('initializes once, deduplicates lifecycle events, and honors platform mute override', async () => {
  const { sdk, triggerMute } = mockSdkHost();
  const p = new CrazyGamesAdapter();
  await Promise.all([p.init(), p.init()]);
  p.loading(true);
  p.loading(true);
  p.loading(false);
  p.playing(true);
  p.playing(true);
  p.playing(false);
  expect(sdk.init).toHaveBeenCalledTimes(1);
  expect(sdk.game.loadingStart).toHaveBeenCalledTimes(1);
  expect(sdk.game.loadingStop).toHaveBeenCalledTimes(1);
  expect(sdk.game.gameplayStart).toHaveBeenCalledTimes(1);
  expect(sdk.game.gameplayStop).toHaveBeenCalledTimes(1);

  triggerMute();
  expect(p.muted).toBe(true);
  p.write('career', 'ok');
  expect(p.read('career')).toBe('ok');
});

it('disables ads cleanly when VITE_ENABLE_ADS is false (Basic Launch)', async () => {
  mockSdkHost();
  vi.stubEnv('VITE_ENABLE_ADS', 'false');
  const p = new CrazyGamesAdapter();
  await p.init();
  expect(p.adsAvailable).toBe(false);
});

it('restores audio and gameplay safely if ad errors out in Full Launch', async () => {
  const { sdk } = mockSdkHost();
  vi.stubEnv('VITE_ENABLE_ADS', 'true');
  const p = new CrazyGamesAdapter();
  await p.init();
  sdk.ad.requestAd.mockImplementation((_kind, cb) => {
    cb.adStarted();
    expect(p.muted).toBe(true);
    cb.adError({ code: 'adblock' });
    cb.adFinished();
  });
  const suspend = vi.fn();
  const restore = vi.fn();
  expect(await p.requestAd('rewarded', suspend, restore)).toBe(false);
  expect(suspend).toHaveBeenCalledOnce();
  expect(restore).toHaveBeenCalledOnce();
  expect(p.adsAvailable).toBe(false);
  expect(p.muted).toBe(false);
});

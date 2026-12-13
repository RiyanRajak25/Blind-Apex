import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { openBuild, root } from './browser.mjs';

const out = path.join(root, 'docs', 'qa');
await mkdir(out, { recursive: true });
const run = await openBuild();

try {
  const viewport = { width: 1280, height: 720 };
  const page = await run.browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errs = [];
  const captures = [];
  const capture = async (name, filename) => {
    await page.screenshot({ path: path.join(out, filename), type: 'jpeg', quality: 86 });
    captures.push({ name, file: filename });
  };
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const location = message.location();
      errs.push(`${message.text()} (${location.url})`);
    }
  });

  await page.goto(run.origin + '/embedded/rally/');
  await page.locator('body[data-state="menu"]').waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  await capture('Menu', 'ba-01-menu.jpg');

  await page.locator('#menuGarage').click();
  await page.locator('body[data-state="garage"]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
  await capture('Garage exterior', 'ba-02-garage-ext.jpg');
  await page.locator('#garInBtn').click();
  await page.waitForTimeout(700);
  await capture('Garage interior', 'ba-03-garage-int.jpg');
  await page.locator('#garageScreen [data-act="home"]').click();

  await page.locator('#menuPlay').click();
  await page.locator('[data-act="mode-solo"]').click();
  await page.waitForTimeout(600);
  await capture('Solo lobby', 'ba-04-lobby.jpg');
  await page.locator('#startStageBtn').click();
  await page.locator('body[data-state="countdown"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(900);
  await capture('Countdown', 'ba-05-countdown.jpg');

  await page.locator('body[data-state="racing"]').waitFor({ timeout: 20000 });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2600);
  await capture('Solo cockpit driving', 'ba-06-drive-cockpit.jpg');
  const frameTimes = await page.evaluate(async () => {
    const samples = [];
    let previous = performance.now();
    for (let i = 0; i < 90; i++) {
      const current = await new Promise((resolve) => requestAnimationFrame(resolve));
      samples.push(current - previous);
      previous = current;
    }
    samples.sort((a, b) => a - b);
    return {
      frames: samples.length,
      medianFrameMs: Number(samples[Math.floor(samples.length * 0.5)].toFixed(2)),
      p95FrameMs: Number(samples[Math.floor(samples.length * 0.95)].toFixed(2)),
    };
  });

  // Steer left + check wheel/arms
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(450);
  await capture('Cockpit steering left', 'ba-06b-steer-left.jpg');
  await page.keyboard.up('KeyA');

  // Cycle -> hood -> bumper -> chase
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(250);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(250);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(450);
  await capture('Solo chase driving', 'ba-07-drive-chase.jpg');
  await page.keyboard.up('KeyW');

  // Night + Heavy Rain Co-op
  await page.keyboard.press('Escape');
  await page.locator('#pQuit').click();
  await page.locator('[data-act="back-mode"]').click();
  await page.locator('[data-act="mode-coop"]').click();
  await page.locator('#condChips button', { hasText: /^Night$/i }).click();
  await page.locator('#heavyRainChk').check();
  await page.locator('#startStageBtn').click();
  await page.locator('body[data-state="racing"]').waitFor({ timeout: 20000 });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2200);
  await capture('Co-op night heavy rain', 'ba-08-coop-night-rain.jpg');
  await page.keyboard.up('KeyW');

  await writeFile(
    path.join(out, 'visual-baseline.json'),
    JSON.stringify(
      {
        browser: run.browser.version(),
        environment: 'Headless Chrome; performance timings are not physical-device certification',
        viewport,
        deviceScaleFactor: await page.evaluate(() => window.devicePixelRatio),
        capturedAt: new Date().toISOString(),
        captureFilesRetained: true,
        frameTimesDuringSoloCockpit: frameTimes,
        captures,
        pageErrors: errs,
      },
      null,
      2,
    ),
  );
  console.log('VISUAL_QA_OK errors=' + JSON.stringify(errs));
} finally {
  await run.close();
}

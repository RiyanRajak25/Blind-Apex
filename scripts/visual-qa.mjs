import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openBuild, root } from './browser.mjs';

const out = path.join(root, 'docs', 'qa');
await mkdir(out, { recursive: true });
const run = await openBuild();

try {
  const page = await run.browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));

  await page.goto(run.origin + '/embedded/rally/');
  await page.locator('body[data-state="menu"]').waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, 'ba-01-menu.jpg'), type: 'jpeg', quality: 86 });

  await page.locator('#menuGarage').click();
  await page.locator('body[data-state="garage"]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(out, 'ba-02-garage-ext.jpg'), type: 'jpeg', quality: 86 });
  await page.locator('#garInBtn').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(out, 'ba-03-garage-int.jpg'), type: 'jpeg', quality: 86 });
  await page.locator('#garageScreen [data-act="home"]').click();

  await page.locator('#menuPlay').click();
  await page.locator('[data-act="mode-solo"]').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, 'ba-04-lobby.jpg'), type: 'jpeg', quality: 86 });
  await page.locator('#startStageBtn').click();
  await page.locator('body[data-state="countdown"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(out, 'ba-05-countdown.jpg'), type: 'jpeg', quality: 86 });

  await page.locator('body[data-state="racing"]').waitFor({ timeout: 20000 });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2600);
  await page.screenshot({ path: path.join(out, 'ba-06-drive-cockpit.jpg'), type: 'jpeg', quality: 86 });

  // Steer left + check wheel/arms
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(out, 'ba-06b-steer-left.jpg'), type: 'jpeg', quality: 86 });
  await page.keyboard.up('KeyA');

  // Cycle -> hood -> bumper -> chase
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(250);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(250);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(out, 'ba-07-drive-chase.jpg'), type: 'jpeg', quality: 86 });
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
  await page.screenshot({ path: path.join(out, 'ba-08-coop-night-rain.jpg'), type: 'jpeg', quality: 86 });
  await page.keyboard.up('KeyW');

  console.log('VISUAL_QA_OK errors=' + JSON.stringify(errs));
} finally {
  await run.close();
}

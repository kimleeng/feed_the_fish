import { test, expect, type Page } from '@playwright/test';
import type { PondScene } from '../../src/game.ts';
import type { PixelScene } from '../../src/pixel-game.ts';

declare global {
  interface Window { pondTest: PondScene | PixelScene }
}

test.use({ hasTouch: true, launchOptions: { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] } });

async function draw(page: Page, frames: number) {
  await page.evaluate(count => {
    const scene = window.pondTest;
    for (let i = 1; i < count; i++) scene.update(performance.now(), 1000 / 60);
    scene.game.step(performance.now(), count ? 1000 / 60 : 0);
  }, frames);
}

for (const [mode, phone] of [['3d', false], ['3d', true], ['classic', true]] as const) {
  test('full screen preserves the visit, machine and throw coordinates in ' + mode + (phone ? ' on a phone' : ' on desktop'), async ({ page }, info) => {
    test.setTimeout(80000);
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewportSize(phone ? { width: 360, height: 800 } : { width: 1440, height: 900 });
    await page.addInitScript(fallback => {
      if (fallback) Object.defineProperty(document, 'fullscreenEnabled', { value: false });
      document.addEventListener('pond:ready', e => {
        window.pondTest = (e as CustomEvent<PondScene | PixelScene>).detail;
        window.pondTest.game.loop.stop();
      });
    }, phone);
    await page.goto('/?pond=' + mode);
    await expect(page.locator('#loading')).toBeHidden({timeout: 30000});
    const pond = page.locator('#pond');
    const before = (await pond.boundingBox())!;
    if (phone) expect(before.height / before.width).toBeCloseTo(1.5, 2);
    const expand = page.getByRole('button', { name: 'Enter full screen' });
    const restore = page.getByRole('button', { name: 'Exit full screen' });
    await draw(page, 8);
    await page.screenshot({path: info.outputPath('opening.jpg')});
    if (phone) await expand.tap();
    else await expand.click();
    await expect(restore).toBeVisible();
    expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(!phone);
    await expect(page.locator('#refill-button')).toBeHidden();
    await draw(page, 1);
    const full = (await pond.boundingBox())!;
    expect(full.height).toBeGreaterThan(before.height);
    expect(full.width).toBeGreaterThan(before.width);
    const canvas = (await page.locator('#pond canvas:not(.painted-garden)').boundingBox())!;
    const click = (x: number, y: number) => {
      const px = canvas.x + (phone ? 1 - y / 800 : x / 1200) * canvas.width;
      const py = canvas.y + (phone ? x / 1200 : y / 800) * canvas.height;
      return phone ? page.touchscreen.tap(px, py) : page.mouse.click(px, py);
    };
    await click(mode === 'classic' ? 410 : 365, 670);
    await expect(page.locator('#machine-dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Insert 5 kr coin' }).click();
    await draw(page, 190);
    await expect(page.locator('#machine-dialog')).toBeHidden();
    await expect(page.locator('#food-count')).toHaveText('10');
    await page.evaluate(() => { window.pondTest.world.nextThrow = { animation: 'toss', lucky: true }; });
    await draw(page, 38);
    await page.screenshot({path: info.outputPath('full.jpg')});
    await click(525, 378);
    await draw(page, 24);
    await expect(page.locator('#food-count')).toHaveText('9');
    const target = await page.evaluate(() => window.pondTest.world.food.find(f => f.lucky)!.target);
    expect(Math.abs(target.x - 525)).toBeLessThan(20);
    expect(Math.abs(target.y - 378)).toBeLessThan(14);
    await page.evaluate(() => {
      const w = window.pondTest.world;
      for (const [x, bonus] of [[455, 0], [655, 50]]) {
        w.bites.push({ x, y: 370, kind: 'fish', animal: 1, amount: .25, phase: 'water', bonus });
      }
    });
    await draw(page, 1);
    expect(await page.evaluate(() => ['fish-heart', 'lucky-celebration'].every(name =>
      !!window.pondTest.children.getByName(name)))).toBe(true);
    await page.screenshot({path: info.outputPath('marks.jpg')});
    if (phone) await restore.tap();
    else await restore.click();
    await expect(expand).toBeVisible();
    await expect(page.locator('#food-count')).toHaveText('9');
    expect((await pond.boundingBox())!.width).toBeCloseTo(before.width);
    await page.keyboard.press('f');
    await expect(restore).toBeVisible();
    if (phone) await page.keyboard.press('Escape');
    else await page.evaluate(() => document.exitFullscreen());
    await expect(expand).toBeVisible();
    await page.locator('#restart-button').click();
    expect(await page.evaluate(() => ['fish-heart', 'lucky-celebration'].every(name =>
      !window.pondTest.children.getByName(name)))).toBe(true);
    expect(errors).toEqual([]);
  });
}

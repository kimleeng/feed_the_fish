import { test, expect } from '@playwright/test';
import type { PondScene } from '../../src/game.ts';

declare global {
  interface Window { paintedGarden: PondScene }
}

test.use({ launchOptions: { executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'] } });

test.describe('Painted pond',()=>{
  for (const width of [1440,390]) {
    test('WebGL landing, time controls and a playable throw at '+width+'px', async ({page},info)=>{
      test.setTimeout(80000);
      const errors: string[] = [];
      page.on('pageerror', e=>errors.push(e.message));
      page.on('console',e=>{ if(e.type()==='error') errors.push(e.text()); });
      await page.setViewportSize({width,height:width>600 ? 1000 : 844});
      await page.addInitScript(()=>document.addEventListener('pond:ready',e=>{
        window.paintedGarden = (e as CustomEvent<PondScene>).detail;
        // The game still uses its real renderer, input events and HUD. Own
        // the clock so software WebGL can be tested at exact flight poses.
        window.paintedGarden.game.loop.stop();
      }));
      await page.goto('/?pond=3d');
      await expect(page.locator('#loading')).toBeHidden({timeout:20000});
      const run = (frames: number) => page.evaluate(count=>{
        const scene = window.paintedGarden;
        for(let i=1;i<count;i++) scene.update(performance.now(),1000/60);
        scene.game.step(performance.now(),count ? 1000/60 : 0);
        const ctx = document.createElement('canvas').getContext('2d')!;
        ctx.canvas.width = scene.game.canvas.width;
        ctx.canvas.height = scene.game.canvas.height;
        ctx.drawImage(scene.renderer2d.volume!.canvas,0,0);
        ctx.drawImage(scene.game.canvas,0,0);
        const scale = ctx.canvas.width/1200;
        const pixel = ctx.getImageData(600*scale,395*scale,1,1).data;
        const world = scene.world;
        return { t:world.elapsed, paused:world.paused, swan:world.swan.phase,
          enabled:!!scene.renderer2d.volume, food:world.food.length, throws:world.handfuls,
          rgb:pixel[0]+pixel[1]+pixel[2], fed:world.eatenFood };
      },frames);
      const air = await run(97);
      expect(air.enabled).toBe(true);
      expect(air.rgb).toBeGreaterThan(110);
      expect(air.swan).toBe('arriving');
      await page.keyboard.press('p');
      expect((await run(30)).t).toBe(air.t);
      await page.locator('#step-button').click();
      const step = await run(1);
      expect(step.paused).toBe(true);
      expect(step.t-air.t).toBeCloseTo(1/60);
      await page.keyboard.press('s');
      await page.keyboard.press('p');
      const slow = await run(60);
      expect(slow.t-step.t).toBeCloseTo(.25);
      await page.keyboard.press('s');
      expect((await run(60)).swan).toBe('visiting');
      await page.screenshot({path:info.outputPath('landing.png'),fullPage:true});
      await page.locator('#refill-button').click();
      await page.locator('#insert-coin').click();
      expect((await run(190)).throws).toBe(10);
      await page.locator('#scatter-button').click();
      const tossed = await run(35);
      expect(tossed.throws).toBe(9);
      expect(tossed.food).toBe(4);
      expect((await run(600)).fed).toBeGreaterThan(0);
      const bounds = (await page.locator('#pond').boundingBox())!;
      await page.mouse.click(bounds.x+bounds.width*.46,bounds.y+bounds.height*.51);
      const aimed = await run(2);
      expect(aimed.throws).toBe(8);
      const target = await page.evaluate(()=>window.paintedGarden.world.food.at(-1)!.target);
      expect(target.x).toBeCloseTo(600-.04*Math.min(1200,width<=540 ? 800 : 1200),-2);
      expect(Math.abs(target.y-408)).toBeLessThan(42);
      await page.locator('#restart-button').click();
      expect((await run(30)).swan).toBe('arriving');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  }

  test('a browser without WebGL can still play the classic game',async ({page})=>{
    await page.addInitScript(()=>{
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement,type: string,...args: unknown[]) {
        return type==='webgl2' ? null : Reflect.apply(original,this,[type,...args]);
      } as typeof original;
    });
    await page.goto('/?pond=3d');
    await expect(page.locator('#mode-note')).toBeVisible({timeout:15000});
    await page.locator('#refill-button').click();
    await expect(page.locator('#machine-dialog')).toBeVisible();
  });
});

test('Play in 2D restores the pixel swan pond and original pellet machine',async ({page})=>{
  test.setTimeout(80000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(()=>document.addEventListener('pond:ready',e=>{
    window.paintedGarden = (e as CustomEvent<PondScene>).detail;
    window.paintedGarden.game.loop.stop();
  }));
  await page.goto('/?pond=3d');
  await page.getByRole('link',{name:'Play in 2D'}).click({timeout:20000});
  await expect(page.locator('#loading')).toBeHidden({timeout:25000});
  const result = await page.evaluate(()=>{
    const sc = window.paintedGarden;
    const sheets = ['pond-art','swan','dock-thrower','people-walking','scene-machine-empty','pellet-stock'];
    sc.world.swan.invite(0);
    for(let i=1;i<=360;i++) sc.update(i*1000/60,1000/60);
    sc.game.step(6017,1000/60);
    return { art: sheets.every(name=>sc.textures.exists(name)), mode: sc.game.config.pixelArt,
      width:sc.game.canvas.width, swan:sc.world.swan.phase, painted:sc.textures.exists('summer-pond') };
  });
  expect(result).toEqual({art:true,mode:true,width:1200,swan:'visiting',painted:false});
  await page.locator('#refill-button').click();
  await expect(page.locator('.machine-picture')).toHaveAttribute('src','/art/machine-empty.png');
  await page.locator('#insert-coin').click();
  await page.evaluate(()=>{
    const sc = window.paintedGarden;
    for(let i=1;i<=240;i++) sc.update(6017+i*1000/60,1000/60);
  });
  await expect(page.locator('#food-count')).toHaveText('10');
  await page.locator('#scatter-button').click();
  await expect(page.locator('#food-count')).toHaveText('9');
  await page.locator('#restart-button').click();
  await expect(page.locator('#food-count')).toHaveText('0');
  await page.getByRole('link',{name:'Play in 3D'}).click();
  await expect(page.locator('#pond .painted-garden')).toBeAttached({timeout:20000});
  expect(errors).toEqual([]);
});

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
      expect((await run(21)).swan).toBe('away');
      await page.locator('#debug-button').click();
      const call = page.getByRole('button', {name:'Call swan'});
      await call.click();
      await expect(call).toBeDisabled();
      await page.locator('#debug-button').click();
      const air = await run(76);
      expect(air.enabled).toBe(true);
      expect(air.rgb).toBeGreaterThan(110);
      expect(air.swan).toBe('arriving');
      await page.keyboard.press('p');
      expect((await run(30)).t).toBe(air.t);
      const study = page.getByRole('button',{name:'Paint study'});
      await expect(study).toHaveAttribute('aria-pressed','true');
      const paused = await page.locator('#pond').screenshot();
      await study.click();
      await expect(study).toHaveAttribute('aria-pressed','false');
      expect((await run(1)).t).toBe(air.t);
      expect((await page.locator('#pond').screenshot()).equals(paused)).toBe(false);
      await study.click();
      expect((await run(1)).t).toBe(air.t);
      expect((await page.locator('#pond').screenshot()).equals(paused)).toBe(true);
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
      expect((await run(120)).swan).toBe('away');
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
    await page.goto('/');
    await expect(page.locator('#mode-note')).toBeVisible({timeout:15000});
    await page.locator('#refill-button').click();
    await expect(page.locator('#machine-dialog')).toBeVisible();
  });
});

test('the default 3D pond switches to the pixel swan pond and back',async ({page})=>{
  test.setTimeout(80000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(()=>document.addEventListener('pond:ready',e=>{
    window.paintedGarden = (e as CustomEvent<PondScene>).detail;
    window.paintedGarden.game.loop.stop();
  }));
  await page.goto('/');
  await expect(page.locator('#pond .painted-garden')).toBeAttached({timeout:20000});
  await page.getByRole('link',{name:'Play in 2D'}).click({timeout:20000});
  await expect(page.locator('#loading')).toBeHidden({timeout:25000});
  const result = await page.evaluate(()=>{
    const sc = window.paintedGarden;
    const sheets = ['pond-art','swan','dock-thrower','people-walking','scene-machine-empty','pellet-stock'];
    if (sc.world.swan.phase !== 'away') throw new Error('Already invited at startup');
    document.getElementById('debug-button')!.click();
    document.getElementById('call-swan')!.click();
    document.getElementById('debug-button')!.click();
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

test('the guide discovers each visitor separately and turns the models on its own clock', async ({page},info) => {
  test.setTimeout(80000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width:1440,height:1000});
  await page.addInitScript(()=>document.addEventListener('pond:ready',e=>{
    window.paintedGarden = (e as CustomEvent<PondScene>).detail;
    window.paintedGarden.game.loop.stop();
  }));
  await page.goto('/?pond=3d');
  await expect(page.locator('#loading')).toBeHidden({timeout:20000});
  const guide = page.locator('#guide-button');
  const close = page.locator('#close-guide');
  const cards = page.locator('canvas.species-art');
  const world = () => page.evaluate(() => {
    const {elapsed,paused,swan} = window.paintedGarden.world;
    return {elapsed,paused,phase:swan.phase};
  });
  const silhouettes = () => cards.evaluateAll((items: HTMLCanvasElement[]) => items.map(c => {
    const data = c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;
    // Taking a screenshot can round RGB by one on translucent pixels.
    // Hash the full alpha mask to detect pose changes across readbacks.
    let hash = 0;
    for (let i=3;i<data.length;i+=4) hash = Math.imul(hash, 31) + data[i] | 0;
    return hash;
  }));
  await page.locator('#assist-button').click();
  await page.locator('#debug-button').click();
  await guide.click();
  await expect(cards).toHaveCount(6);
  await close.click();
  await expect.poll(async () => (await world()).paused).toBe(false);

  // The actual hidden turtle eats, putting the swan on its normal delay.
  await page.evaluate(()=>{
    const sc = window.paintedGarden;
    const a = sc.world.animals.find(a => a.profile.kind === 'turtle')!;
    const point = {x:a.x,y:a.y};
    sc.world.food = [{...point,origin:point,target:point,id:100,throwId:100,amount:.2,age:2,
      phase:'water',flightTime:1,flightDuration:1,height:0,launchHeight:0,releaseAt:0,
      arcScale:1,lucky:false,bonusClaimed:false}];
    sc.update(100,50);
  });
  expect((await world()).phase).toBe('waiting');
  await guide.click();
  await expect(cards).toHaveCount(7);
  await expect(page.locator('[data-species="musk-turtle"]')).toBeVisible();
  await expect(page.locator('[data-species="swan"]')).toHaveCount(0);
  await close.click();
  await expect.poll(async () => (await world()).paused).toBe(false);
  await page.locator('#call-swan').click();
  await page.evaluate(()=>{
    const sc = window.paintedGarden;
    for(let i=1;i<=100;i++) sc.update(100+i*50,50);
    sc.game.step(5150,50);
  });
  await expect(page.locator('#call-swan')).toBeDisabled();
  await guide.click();
  await expect(cards).toHaveCount(8);
  const frozen = await world();
  expect(frozen).toMatchObject({paused:true,phase:'visiting'});
  const before = await silhouettes();
  expect(before.every(Boolean)).toBe(true);
  await expect.poll(async () => (await silhouettes()).every((v,i)=>v!==before[i])).toBe(true);
  expect(await world()).toEqual(frozen);
  await page.locator('#guide-rotation').click();
  const stopped = await silhouettes();
  await page.locator('#guide-dialog').screenshot({path:info.outputPath('guide.png')});
  expect(await silhouettes()).toEqual(stopped);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await world()).paused).toBe(false);

  await page.locator('#restart-button').click();
  await expect(page.locator('#call-swan')).toBeEnabled();
  await page.locator('#pause-button').click();
  await guide.click();
  await expect(cards).toHaveCount(8);
  await close.click();
  await expect(page.locator('#guide-dialog')).toBeHidden();
  expect(await world()).toMatchObject({paused:true,phase:'away'});

  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#pond-mode').click();
  await expect(page.locator('#loading')).toBeHidden({timeout:25000});
  await guide.click();
  await expect(cards).toHaveCount(8);
  await expect(page.locator('#guide-rotation')).toHaveText('Rotate animals');
  const pixels = await silhouettes();
  expect(pixels.every(Boolean)).toBe(true);
  await page.locator('#guide-dialog').screenshot({path:info.outputPath('pixel-guide.png')});
  expect(await silhouettes()).toEqual(pixels);
  await page.locator('#guide-rotation').click();
  await expect.poll(async () => (await silhouettes()).every((v,i)=>v!==pixels[i])).toBe(true);
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-species="swan"]').scrollIntoViewIfNeeded();
  await expect(page.locator('#close-guide')).toBeInViewport();
  expect(await page.locator('#species-grid').evaluate(el=>el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
});

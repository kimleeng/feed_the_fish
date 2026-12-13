import { chromium } from 'playwright';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';

// Capture the shipped offline game on a deterministic clock. On machines
// without GPU acceleration, encoding may run slower than the game clock.
const output = resolve(process.argv[2] ?? 'test-results/painted-pond');
const movie = process.argv.includes('--movie');
const folder = join(output, 'frames');
const paintings = (await readdir(resolve('src/art'))).filter(name=>name.endsWith('.png')).map(name=>name.slice(0,-4));
const html = await readFile(resolve('dist/Feed-the-Fish-3D.html'));
await mkdir(folder,{recursive:true});
const browser = await chromium.launch({
  executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],
});
const errors = [];
// Stream the one file directly to Chromium. Sending three copies of a
// large HTML file through the DevTools transport can stall a navigation.
const server = createServer((_req,res)=>{
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':html.length});
  res.end(html);
});
try {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const path = `http://127.0.0.1:${server.address().port}/Feed-the-Fish-3D.html`;
  const page = await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:movie ? 1 : 2});
  const report = e=>{ errors.push(e.slice(0,800)); console.error(errors.at(-1)); };
  page.on('pageerror', e=>report(e.stack || e.message));
  page.on('console', e=>{ if(e.type()==='error') report(e.text()); });
  page.setDefaultTimeout(60000);
  await page.addInitScript(()=>document.addEventListener('pond:ready',e=>{
    window.scene = e.detail;
    window.scene.game.loop.stop();
  }));
  // Serve just the portable file in memory. Any dependent script, style
  // or image request is a broken offline export and must fail the check.
  await page.route('**/*',route=>{
    const url = new URL(route.request().url());
    if(url.origin + url.pathname === path && route.request().isNavigationRequest()) {
      return route.continue();
    }
    report('Unexpected request '+route.request().url());
    return route.abort();
  });
  await page.goto(path);
  await page.waitForFunction(()=>window.scene?.ready);
  if (!movie) await page.evaluate(()=>{
    // At a fractional position MSAA can cover part of a pixel whose centre
    // falls outside the atlas. Both directions must keep the margin clear.
    const {renderer,camera,people} = scene.renderer2d.volume;
    renderer.setSize(1200,800,false);
    renderer.setClearColor(0,0);
    people.reset();
    people.use('sunflower-step',1536,1024,undefined,'cel');
    for (const direction of [1,-1]) {
      people.place(600-direction*499.3,640,1,0);
      people.surface(1,1,(t,s)=>people.point(direction*t*326,480*(1-s),0,t*326,s*480));
    }
    people.commit();
    renderer.clear();
    renderer.render(people.scene,camera);
    const gl = renderer.getContext();
    const pixels = new Uint8Array(1200*4);
    gl.readPixels(0,400,1200,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    const alpha = x=>pixels[x*4+3];
    if (!alpha(268) || !alpha(931)) throw new Error('Missing painted figures in edge check');
    if (alpha(100) || alpha(1099)) throw new Error('Visible line along the transparent edge of a painted figure');
  });
  await page.evaluate(names=>{
    const missing = names.filter(key=>!scene.textures.exists(key) || scene.textures.get(key).getSourceImage().naturalWidth<100);
    if (missing.length) throw new Error('Missing 3D paintings: '+missing.join(', '));
    if (!window.scene.renderer2d.volume) throw new Error('Chromium needs WebGL 2 for the 3D review.');
    if (scene.world.swan.phase !== 'away') throw new Error('A new visit should start without a swan');
    // Stage the review flight explicitly. Normal visits wait for a turtle bite.
    scene.world.swan.invite(.35);
    const canvas = document.createElement('canvas');
    canvas.width = scene.game.canvas.width;
    canvas.height = scene.game.canvas.height;
    window.frame = canvas.getContext('2d');
    window.scene.buyPellets();
  },paintings);
  const frames = new Map([[73,'flight'],[179,'landing'],[234,'release'],[271,'wings'],[415,'feeding'],[653,'departure']]);
  let last = 0;
  for(let i=1;i<=754;i++) {
    if (!movie && !frames.has(i) && i!==754) continue;
    const jpeg = await page.evaluate(({start,end,render})=>{
      const sc = window.scene;
      for(let f=start;f<=end;f++) {
        const a = sc.world.animals.find(b=>b.profile.id==='swan');
        if(f===219) sc.scatter({x:650,y:421});
        if((f===326||f===431) && a) sc.scatter({x:a.x-24,y:a.y});
        if(render || f===end) sc.game.step(f*1000/60,1000/60);
        else sc.update(f*1000/60,1000/60);
      }
      frame.drawImage(sc.renderer2d.volume.canvas,0,0);
      frame.drawImage(sc.game.canvas,0,0);
      if (end===179) {
        // A missing background texture can still give us a valid game state
        // and a successful WebGL draw. Check the actual daylight in the pond.
        const pixels = frame.getImageData(0,0,frame.canvas.width,frame.canvas.height).data;
        let light = 0;
        for (let k=0;k<pixels.length;k+=4) light += pixels[k]+pixels[k+1]+pixels[k+2];
        if (light/(pixels.length*.75)<70) throw new Error('The rendered pond is unexpectedly dark');
      }
      return frame.canvas.toDataURL('image/jpeg',.965).split(',')[1];
    },{start:last+1,end:i,render:movie});
    last=i;
    const bytes=Buffer.from(jpeg,'base64');
    if(movie) await writeFile(join(folder,String(i).padStart(4,'0')+'.jpg'),bytes);
    if(frames.has(i)) await writeFile(join(output,frames.get(i)+'.jpg'),bytes);
    if(i%60===0) console.log('Rendered '+(i/60)+' seconds');
  }
  console.log(await page.evaluate(()=>({
    swan:scene.world.swan.phase, score:scene.world.score,
    throws:scene.world.handfuls, fishFood:scene.world.fishFood, birdFood:scene.world.birdFood,
  })));
  if (!movie) {
    // The movie stages a swan visit without feeding the turtle. Place a
    // sunken pellet under its nose to check the second discovery as well.
    await page.evaluate(()=>{
      const {world} = scene;
      const {x,y} = world.animals.find(a=>a.profile.kind==='turtle');
      world.food.push({ x,y,origin:{x,y},target:{x,y},id:100,throwId:100,amount:.2,age:2,
        phase:'water',flightTime:1,flightDuration:1,height:0,launchHeight:0,releaseAt:0,
        arcScale:1,lucky:false,bonusClaimed:false });
      scene.game.step(13000,50);
      if (!world.turtleFood) throw new Error('The turtle missed its meal');
    });
    await page.locator('#assist-button').click();
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('#guide-button').click();
    const captureGuide = async name => {
      const visible = await page.locator('canvas.species-art').evaluateAll(cards => cards.length===8 &&
        cards.every(card=>{
          const bytes = card.getContext('2d').getImageData(0,0,card.width,card.height).data;
          return !bytes[3] && bytes.some((b,i)=>i%4===3 && b>127);
        }));
      if (!visible) throw new Error('Expected eight visible guide animals on a transparent ground');
      await page.locator('#guide-dialog').screenshot({path:join(output,name+'.jpg'),quality:96});
      await page.locator('#close-guide').click();
    };
    await captureGuide('field-guide');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.locator('#pond-mode').click();
    await page.waitForURL(path+'?pond=classic');
    await page.waitForFunction(()=>window.scene?.ready);
    await page.locator('#debug-button').click();
    await page.locator('#call-swan').click();
    await page.locator('#debug-button').click();
    const classic = await page.evaluate(()=>{
      if (!scene.textures.exists('pond-art') || !scene.textures.exists('swan') || scene.renderer2d || !scene.game.config.pixelArt) {
        throw new Error('Play in 2D did not open the sprite game');
      }
      scene.buyPellets();
      for (let i=1;i<=360;i++) {
        if (i===250) scene.scatter({x:390,y:405});
        if (i===360) scene.game.step(i*1000/60,1000/60);
        else scene.update(i*1000/60,1000/60);
      }
      if (scene.world.swan.phase!=='visiting' || scene.world.handfuls!==9) throw new Error('Pixel visit failed');
      return scene.game.canvas.toDataURL('image/jpeg',.98).split(',')[1];
    });
    await writeFile(join(output,'pixel-pond.jpg'),Buffer.from(classic,'base64'));
    await page.locator('#guide-button').click();
    await captureGuide('pixel-guide');
    await page.locator('#pond-mode').click();
    await page.waitForURL(path+'?pond=3d');
    await page.waitForFunction(()=>window.scene?.renderer2d?.volume);
    console.log('Offline visit passed in both directions');
  }
} finally {
  await browser.close();
  server.close();
}
if (errors.length) throw new Error(errors.join('\n'));
if(movie) {
  function encode(name,input) {
    const job=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...input,
      '-c:v','libx264','-preset','fast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',join(output,name+'.mp4')],{stdio:'inherit'});
    if (job.status!==0) throw new Error('FFmpeg failed to encode '+name);
  }
  encode('pond',['-framerate','60','-i',join(folder,'%04d.jpg')]);
  encode('slow-motion',['-framerate','24','-start_number','59','-i',join(folder,'%04d.jpg'),
    '-frames:v','112','-vf','crop=720:480:480:96,scale=1200:800:flags=lanczos']);
  encode('walkers',['-framerate','60','-i',join(folder,'%04d.jpg'),
    '-frames:v','390','-vf',"crop=448:288:'max(0,52*t-76)':512,scale=1120:720:flags=lanczos"]);
}

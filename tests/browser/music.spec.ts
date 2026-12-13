import { test, expect, type Page } from '@playwright/test';
import type { PondScene } from '../../src/game.ts';
import { instruments } from '../../src/music.ts';

test.use({ launchOptions: { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] } });

type AudioAudit = {
  contexts: number;
  outputs: number;
  sources: { node: AudioBufferSourceNode; active: boolean; offset: number; time: number }[];
  analyser?: AnalyserNode;
  throws: string[];
};
type AudioWindow = Window & { audioAudit: AudioAudit; scene: PondScene };

async function listen(page: Page) {
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    const audit: AudioAudit = { contexts: 0, outputs: 0, sources: [], throws: [] };
    (window as AudioWindow).audioAudit = audit;
    document.addEventListener('pond:toss', event => audit.throws.push((event as CustomEvent).detail.animation));
    window.AudioContext = class extends Original {
      constructor() {
        super(); audit.contexts++;
        audit.analyser = this.createAnalyser();
        audit.analyser.fftSize = 2048;
        audit.analyser.connect(this.destination);
      }
      createGain() {
        const node = super.createGain(), connect = node.connect.bind(node), destination = this.destination;
        const disconnect = node.disconnect.bind(node);
        let output = false;
        node.connect = ((target: AudioNode) => {
          if (target === destination) { output = true; audit.outputs++; return connect(audit.analyser!); }
          return connect(target);
        }) as typeof node.connect;
        node.disconnect = () => {
          if (output) { output = false; audit.outputs--; }
          disconnect();
        };
        return node;
      }
      createBufferSource() {
        const node = super.createBufferSource(), start = node.start.bind(node);
        const entry = { node, active: false, offset: 0, time: 0 };
        audit.sources.push(entry);
        node.start = (when = 0, offset = 0, duration?: number) => {
          entry.active = true; entry.time = when; entry.offset = offset; start(when, offset, duration);
        };
        node.addEventListener('ended', () => { entry.active = false; });
        return node;
      }
    };
  });
  const active = () => page.evaluate(() => (window as AudioWindow).audioAudit.sources.filter(source => source.active).length);
  const energy = () => page.evaluate(() => {
    const analyser = (window as AudioWindow).audioAudit.analyser!;
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    return Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
  });
  const mix = () => page.evaluate(() => {
    const { contexts, outputs, sources } = (window as AudioWindow).audioAudit;
    return { contexts, outputs, banks: new Set(sources.map(s => s.node.buffer)).size };
  });
  return { active, energy, mix };
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`pixel music waits for consent, plays one mix and resumes at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const { active, energy, mix } = await listen(page);
    const requests: string[] = [];
    page.on('request', request => { if (request.resourceType() === 'fetch' && request.url().includes('.wav')) requests.push(request.url()); });
    await page.goto('/?pond=classic');
    await expect(page.locator('#loading')).toBeHidden();
    expect((await mix()).contexts).toBe(0);
    await page.getByRole('button', { name: 'Turn sound on', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Turn sound off', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const playing = async () => {
      await expect.poll(active).toBeGreaterThan(0);
      await expect.poll(energy).toBeGreaterThan(.001);
      await expect.poll(mix).toEqual({ contexts: 1, banks: 1, outputs: 1 });
    };
    const silent = async () => {
      await expect.poll(active).toBe(0);
      await expect.poll(energy).toBeLessThan(.0001);
      await expect.poll(mix).toEqual({ contexts: 1, banks: 1, outputs: 0 });
    };
    await playing();
    await page.getByRole('button', { name: 'Assist mode', exact: true }).click();
    await page.getByRole('button', { name: 'Field guide', exact: true }).click();
    await silent();
    await page.locator('#close-guide').click();
    await playing();
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await silent();
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
    await playing();
    await page.evaluate(() => { for (let i = 0; i < 4; i++) document.getElementById('sound-button')!.click(); });
    await playing();
    await page.getByRole('button', { name: 'Turn sound off', exact: true }).click();
    await silent();
    await expect(page.getByRole('button', { name: 'Turn sound on', exact: true })).toHaveAttribute('aria-pressed', 'false');
    expect(requests).toEqual([]);
  });
}

test.describe('pavilion waltz', () => {
  test('the beat follows real releases across all throw animations and ignores the waiting queue', async ({ page }) => {
    test.setTimeout(50000);
    const { active, energy, mix } = await listen(page);
    const requests: string[] = [];
    page.on('request', request => { if (request.resourceType() === 'fetch' && request.url().includes('.wav')) requests.push(request.url()); });
    await page.addInitScript(() => document.addEventListener('pond:ready', event => {
      const scene = (event as CustomEvent<PondScene>).detail;
      (window as AudioWindow).scene = scene;
      scene.game.loop.stop();
    }));
    await page.goto('/?pond=3d');
    await expect(page.locator('#loading')).toBeHidden({ timeout: 20000 });
    expect((await mix()).contexts).toBe(0);
    expect(requests).toEqual([]);
    await page.locator('#sound-button').click();
    await expect.poll(energy).toBeGreaterThan(.001);
    const celloStart = instruments.slice(0, -1).reduce((sum, [, seconds,, roots]) => sum + seconds*roots.length, 0);
    const beats = () => page.evaluate(start => (window as AudioWindow).audioAudit.sources
      .filter(s => s.offset >= start).map(s => s.time), celloStart);
    const animations = ['toss', 'overhand', 'spread', 'toss', 'spread', 'toss'] as const;
    await page.evaluate(list => {
      const scene = (window as AudioWindow).scene;
      scene.world.handfuls = list.length;
      for (const animation of list) {
        scene.world.nextThrow = { animation, lucky: false };
        scene.scatter({ x: 600, y: 380 });
      }
    }, animations);
    await expect.poll(async () => (await beats()).length).toBeGreaterThanOrEqual(2);
    const idle = await beats();
    expect(idle[1] - idle[0]).toBeCloseTo(180/112, 2);
    expect(await page.evaluate(() => (window as AudioWindow).audioAudit.throws)).toEqual([]);
    // Drive the simulation at normal speed while leaving the browser's audio clock in charge.
    const throws = await page.evaluate(async () => {
      const { scene, audioAudit } = window as AudioWindow;
      const start = performance.now();
      let elapsed = 0;
      while (elapsed < 6000) {
        await new Promise(resolve => setTimeout(resolve, 40));
        const now = performance.now() - start;
        while (now - elapsed >= 20) {
          scene.update(elapsed, 20);
          elapsed += 20;
        }
      }
      return audioAudit.throws;
    });
    expect(throws).toEqual(animations);
    const times = await beats();
    expect(times.at(-1)! - times.at(-2)!).toBeLessThan(1.34);
    await page.locator('#sound-button').click();
    await expect.poll(active).toBe(0);
    await expect.poll(energy).toBeLessThan(.0001);
    await page.locator('#sound-button').click();
    await expect.poll(energy).toBeGreaterThan(.001);
    await expect.poll(mix).toEqual({ contexts: 1, banks: 1, outputs: 1 });
    expect(requests.length).toBe(1);
  });
});

test('unavailable audio leaves sound off and the pond usable', async ({ page }) => {
  await page.addInitScript(() => { window.AudioContext = class { constructor() { throw new Error('Audio unavailable'); } } as unknown as typeof AudioContext; });
  await page.goto('/?pond=classic'); await expect(page.locator('#loading')).toBeHidden();
  await page.getByRole('button', { name: 'Turn sound on', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Turn sound on', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Pellet machine' }).click();
  await expect(page.locator('#machine-dialog')).toBeVisible();
});

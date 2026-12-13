import './styles.css';
import { createPond, type PondScene, type PondState } from './game.ts';
import { spatialCanvas } from './pond3d/scene.ts';
import { createPixelPond, PixelScene } from './pixel-game.ts';
import { pixelControls, pixelFill } from './pixel-art.ts';
import { animalAtlas, animalFrame } from './appearance.ts';
import { FieldGuide } from './field-guide.ts';
import { portrait as paintPortrait } from './garden.ts';
import { COIN_PRICE, THROWS_PER_COIN, type VendingPhase } from './vending.ts';
import { LUCKY_BONUS_POINTS } from './throws.ts';
import { pelletStockLevel } from './pellet-stock-art.ts';
import { HandIconDeck, EMPTY_HAND_ICON } from './hand-icon.ts';
import { paintHand, paintMachineCloseup } from './dispenser.ts';
import { PondMusic } from './music.ts';
import pavilion from './audio/pavilion.wav?url';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const guide = element<HTMLDialogElement>('guide-dialog');
const fieldGuide = new FieldGuide();
const callSwan = element<HTMLButtonElement>('call-swan');
const machine = element<HTMLDialogElement>('machine-dialog');
const params = new URLSearchParams(location.search);
const mode = params.get('pond') ?? document.body.dataset.pond;
const surface = mode === '3d' ? spatialCanvas() : null;
// Keep the intermediate canvas paintings accessible for artwork reviews.
const paintedReview = mode === 'painted' || (!mode && ['walkReview', 'walkCompare'].some(k => params.get(k) === '1'));
const pixel = !surface && !paintedReview;
if (pixel) pixelControls();
let pond: PondScene | PixelScene;
let pausedForGuide = false;
let pausedForVisibility = false;
let assistMode = false;
let debugMode = false;
const debugRows = new Map<number, HTMLTableRowElement>();
let best = 0;
let soundOn = false;
let audio: AudioContext | undefined;
let music: PondMusic | undefined;
let loadingMusic: Promise<PondMusic> | undefined;
let soundRequest = 0;
let lastPhase: VendingPhase = 'ready';
let lastMachineFillLevel = -1;
const handIcons = new HandIconDeck();

try { assistMode = localStorage.getItem('feed-the-fish-assist') === 'on'; } catch { /* Storage is optional. */ }
function updateAssistMode(): void {
  document.body.dataset.assist = assistMode ? 'on' : 'off';
  element('assist-button').setAttribute('aria-pressed', String(assistMode));
  // Revealing the introduction moves the canvas without resizing the window.
  if (pond?.ready) pond.scale.updateBounds();
}
updateAssistMode();
element('assist-button').addEventListener('click', () => {
  assistMode = !assistMode;
  updateAssistMode();
  try { localStorage.setItem('feed-the-fish-assist', assistMode ? 'on' : 'off'); } catch { /* Storage is optional. */ }
});

try { debugMode = localStorage.getItem('feed-the-fish-debug') === 'on'; } catch { /* Storage is optional. */ }
function updateDebugMode(): void {
  const button = element('debug-button');
  button.setAttribute('aria-pressed', String(debugMode));
  button.setAttribute('aria-expanded', String(debugMode));
  element('debug-panel').hidden = !debugMode;
  if (pond?.ready) { pond.setDebugMode(debugMode); pond.scale.updateBounds(); }
}
updateDebugMode();
element('debug-button').addEventListener('click', () => {
  debugMode = !debugMode;
  updateDebugMode();
  try { localStorage.setItem('feed-the-fish-debug', debugMode ? 'on' : 'off'); } catch { /* Storage is optional. */ }
});

function updateSwanControl() {
  const { swan, elapsed, paused } = pond.world;
  const called = swan.arrivesAt !== null && swan.arrivesAt <= elapsed;
  callSwan.disabled = swan.phase !== 'away' && (swan.phase !== 'waiting' || called);
  const message = {
    away: 'Away',
    waiting: called ? (paused ? 'Called · resume to see the arrival' : 'Called') : 'On the way · call to skip the wait',
    arriving: 'Flying in',
    visiting: 'On the pond',
    departing: 'Flying away',
  }[swan.phase];
  const status = element('swan-status');
  if (status.textContent !== message) status.textContent = message;
}
callSwan.addEventListener('click', () => {
  if (!debugMode || !pond?.ready) return;
  pond.world.swan.invite(pond.world.elapsed);
  updateSwanControl();
});

function updateDebugMetrics(state: PondState): void {
  const metrics = state.debug;
  if (!debugMode || !metrics) return;
  updateSwanControl();
  const amount = (value: number) => Number(value.toFixed(2)).toString();
  element('debug-clock').textContent = `${state.paused ? 'Paused' : 'Live'} · ${metrics.elapsed.toFixed(1)}s`;
  element('debug-fps').textContent = `${Math.round(metrics.fps)} FPS`;
  element('debug-energy').textContent = `${metrics.hungry} hungry · ${metrics.recentlyFed} fed · ${metrics.boosting} boosting`;
  element('debug-flights').textContent = String(metrics.airborneBirds);
  const pellets = metrics.pellets;
  element('debug-pellets').textContent = `${pellets.queued} queued · ${pellets.air} air · ${pellets.floating} floating · ${pellets.underwater} underwater`;
  element('debug-eaten').textContent = `${amount(state.fishFood)} fish · ${amount(state.birdFood)} bird · ${amount(state.turtleFood)} turtle`;
  const degrees = (Math.round(state.wind.direction * 180 / Math.PI) % 360 + 360) % 360;
  element('debug-wind').textContent = `${degrees}° · ${Math.round(state.wind.strength * 100)}% strength`;
  element('debug-machine').textContent = `${state.machineStock} servings · employee ${state.employeePhase}`;
  const ids = new Set(metrics.animals.map(animal => animal.id));
  for (const [id, row] of debugRows) if (!ids.has(id)) { row.remove(); debugRows.delete(id); }
  for (const animal of metrics.animals) {
    let row = debugRows.get(animal.id);
    if (!row) {
      row = document.createElement('tr');
      row.dataset.animal = String(animal.id);
      for (let column = 0; column < 7; column++) row.insertCell();
      debugRows.set(animal.id, row);
      element('debug-animals').append(row);
    }
    const values = [`${animal.name} #${animal.id + 1}`, animal.state.replaceAll('-', ' '),
      animal.hungry ? 'Hungry' : 'Recently fed', animal.boostCharge === null ? '—'
        : `${Math.round(animal.boostCharge * 100)}%${animal.boosting ? ' · active' : ''}`,
      animal.secondsSinceMeal === null ? 'Never' : `${animal.secondsSinceMeal.toFixed(1)}s ago`,
      amount(animal.totalEaten), `${animal.basePace} px/s`];
    values.forEach((value, column) => { if (row.cells[column].textContent !== value) row.cells[column].textContent = value; });
  }
}

function updateMachineFill(fillFraction: number): void {
  const level = pelletStockLevel(fillFraction);
  if (lastMachineFillLevel === level) return;
  const canvas = element<HTMLCanvasElement>('machine-fill');
  canvas.hidden = level === 0;
  canvas.dataset.level = String(level);
  if (pixel) {
    pixelFill(pond, canvas, level);
  } else {
    element('machine-empty').hidden = level !== 0;
    const brush = canvas.getContext('2d')!;
    if (level > 0) paintMachineCloseup(brush, level);
    else brush.clearRect(0, 0, canvas.width, canvas.height);
  }
  lastMachineFillLevel = level;
}
try { best = Number(localStorage.getItem('feed-the-fish-best-score')) || 0; } catch { /* Storage is optional. */ }
const money = (amount: number) => amount + ' kr';
function updateBest(): void { element('best-score').textContent = best > 0 ? 'Most kindness: ' + best + ' points' : 'A lovely place to begin'; }
updateBest();

function openMachine(): void {
  if (!pond?.ready || machine.open) return;
  if (guide.open) guide.close();
  machine.showModal();
  element('insert-coin').focus({ preventScroll: true });
}
function closeMachine(): void {
  if (pond.world.machine.busy) return;
  machine.close();
}
for (const id of ['refill-button', 'machine-watch']) {
  element(id).addEventListener('click', id === 'refill-button' ? openMachine : closeMachine);
}
element('close-machine').addEventListener('click', closeMachine);
element('insert-coin').addEventListener('click', () => { pond.buyPellets(); });
machine.addEventListener('cancel', event => { if (pond.world.machine.busy) event.preventDefault(); });
document.addEventListener('pond:ready', event => {
  const scene = (event as CustomEvent<PondScene | PixelScene>).detail;
  const link = element<HTMLAnchorElement>('pond-mode');
  if (!(scene instanceof PixelScene) && scene.renderer2d.volume) {
    link.href = '?pond=classic';
    link.textContent = 'Play in 2D';
    const controls = document.createElement('div');
    const template = element<HTMLTemplateElement>('time-controls');
    controls.id = template.id;
    controls.append(template.content);
    template.replaceWith(controls);
    const garden = scene.renderer2d.volume;
    const study = element('paint-study');
    study.addEventListener('click', () => {
      garden.paintStudy = !garden.paintStudy;
      study.setAttribute('aria-pressed',String(garden.paintStudy));
    });
    element('pause-button').addEventListener('click', () => scene.togglePause());
    element('step-button').addEventListener('click', () => scene.nextFrame());
    element('slow-button').addEventListener('click', () => {
      scene.timeScale = scene.timeScale === 1 ? .25 : 1;
      element('slow-button').setAttribute('aria-pressed',String(scene.timeScale !== 1));
    });
  } else if (mode === '3d') {
    link.hidden = true;
    element('mode-note').hidden = false;
  }
  if (!pixel) {
    paintMachineCloseup(element<HTMLCanvasElement>('machine-empty').getContext('2d')!, 0);
    paintHand(element<HTMLCanvasElement>('collection-palm').getContext('2d')!, EMPTY_HAND_ICON, true);
  }
  scene.setDebugMode(debugMode);
  updateMachineFill(scene.world.machine.fillFraction);
  const carp = scene.world.animals.find(a => a.profile.id === 'koi')!;
  const carpPortrait = pixel ? scene.textures.getBase64(animalAtlas(carp.profile.kind), animalFrame(carp.profile.texture, 'e'))
    : paintPortrait(carp);
  for (const icon of document.querySelectorAll<HTMLElement>('.brand-fish')) {
    icon.style.backgroundImage = `url(${carpPortrait})`;
    icon.style.backgroundSize = 'contain';
    icon.style.backgroundPosition = 'center';
    icon.style.backgroundRepeat = 'no-repeat';
  }
});
document.addEventListener('pond:machine', openMachine);
document.addEventListener('pond:needs-food', openMachine);
document.addEventListener('pond:dispensed', () => {
  machine.close();
  element('instruction-text').textContent = 'Click the water or press Space to throw.';
  element('pond').focus({ preventScroll: true });
  tone(660, 0.2);
});

element('guide-button').addEventListener('click', () => {
  if (!pond?.ready || guide.open) return;
  pausedForGuide = !pond.world.paused;
  if (pausedForGuide) pond.togglePause();
  guide.showModal();
  fieldGuide.open(pond);
});
element('close-guide').addEventListener('click', () => guide.close());
guide.addEventListener('close', () => {
  fieldGuide.close();
  if (pausedForGuide && pond.world.paused) pond.togglePause();
  pausedForGuide = false;
});
element('scatter-button').addEventListener('click', () => pond.scatter({ x: 600, y: 389 }));
element('restart-button').addEventListener('click', () => {
  music?.newVisit();
  pond.restart();
});

const fullscreen = element('fullscreen-button');
const root = document.documentElement;
function setFullScreen(active: boolean) {
  root.classList.toggle('pond-fullscreen', active);
  const label = active ? 'Exit full screen' : 'Enter full screen';
  fullscreen.setAttribute('aria-label', label);
  fullscreen.title = label + ' (F)';
  element('pond').focus({ preventScroll: true });
}
async function toggleFullScreen() {
  if (document.fullscreenElement === root) {
    await document.exitFullscreen();
  } else if (root.classList.contains('pond-fullscreen')) {
    setFullScreen(false);
  } else {
    // Keep the refill dialog in the same fullscreen document as the pond.
    // Embedded browsers and some phones only allow filling the viewport.
    if (document.fullscreenEnabled) {
      try { await root.requestFullscreen(); return; }
      catch { /* Use the in-page layout below. */ }
    }
    setFullScreen(true);
  }
}
fullscreen.addEventListener('click', toggleFullScreen);
document.addEventListener('fullscreenchange', () => setFullScreen(document.fullscreenElement === root));

document.addEventListener('keydown', event => {
  if (guide.open || machine.open || (event.target instanceof HTMLElement && event.target.closest('input,textarea,#debug-panel'))) return;
  if (!event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey &&
      (event.code === 'KeyF' || (event.key === 'Escape' && root.classList.contains('pond-fullscreen')))) {
    event.preventDefault();
    void toggleFullScreen();
    return;
  }
  const control = event.target instanceof HTMLElement && event.target.closest('button,a');
  if (surface && !(pond instanceof PixelScene) && !event.altKey && !event.ctrlKey && !event.metaKey) {
    if (event.code === 'KeyP' && !event.repeat) pond.togglePause();
    if (event.code === 'KeyS' && !event.repeat) element('slow-button').click();
    if (event.code === 'Period') pond.nextFrame();
  }
  if (event.code === 'Space' && !control) { event.preventDefault(); pond.scatter(); }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) music?.setPlaying(false);
  if (!pond?.ready) return;
  if (document.hidden) {
    pausedForVisibility = !pond.world.paused;
    if (pausedForVisibility) pond.togglePause();
  } else if (pausedForVisibility) {
    if (pond.world.paused) pond.togglePause();
    pausedForVisibility = false;
  }
  syncMusic();
});

async function prepareMusic(context: AudioContext) {
  if (pixel) return new PondMusic(context);
  const response = await fetch(pavilion);
  if (!response.ok) throw new Error('Unable to load the pavilion instruments');
  return new PondMusic(context, await context.decodeAudioData(await response.arrayBuffer()));
}

element('sound-button').addEventListener('click', async () => {
  soundOn = !soundOn;
  const request = ++soundRequest;
  updateSoundButton();
  if (!soundOn) { music?.setPlaying(false); return; }
  try {
    audio ??= new AudioContext();
    await audio.resume();
    if (request !== soundRequest || !soundOn) return;
    loadingMusic ??= prepareMusic(audio);
    music = await loadingMusic;
    if (request === soundRequest && soundOn) syncMusic();
  } catch {
    if (!music) loadingMusic = undefined;
    if (request === soundRequest) { soundOn = false; updateSoundButton(); }
  }
});
function syncMusic(): void { music?.setPlaying(soundOn && !document.hidden && !pond?.world.paused); }
window.addEventListener('pagehide', () => music?.setPlaying(false));
window.addEventListener('pageshow', syncMusic);
function updateSoundButton(): void {
  const button = element('sound-button');
  button.setAttribute('aria-pressed', String(soundOn));
  button.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
  button.querySelector('span')!.textContent = soundOn ? 'Sound on' : 'Sound off';
  button.querySelector('path')!.setAttribute('d', soundOn ? 'M11 4 6 8H3v8h3l5 4zM16 8c3 2 3 6 0 8M19 5c5 4 5 10 0 14' : 'M11 4 6 8H3v8h3l5 4zM16 9l5 6m0-6-5 6');
}
function tone(frequency: number, duration = 0.12): void {
  if (!soundOn || !audio || document.hidden) return;
  const oscillator = audio.createOscillator();
  const volume = audio.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.8, audio.currentTime + duration);
  volume.gain.setValueAtTime(0.01, audio.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
  oscillator.connect(volume); volume.connect(audio.destination);
  oscillator.onended = () => { oscillator.disconnect(); volume.disconnect(); };
  oscillator.start(); oscillator.stop(audio.currentTime + duration);
}
document.addEventListener('pond:toss', () => {
  music?.release();
  tone(480, 0.16);
});
document.addEventListener('pond:coin', () => tone(1000, 0.08));
document.addEventListener('pond:bite', event => tone((event as CustomEvent).detail === 'bird' ? 320 : 750, 0.08));
document.addEventListener('pond:lucky', () => tone(1046, 0.22));

const phaseText: Record<VendingPhase, string> = {
  ready: 'Insert a coin.',
  inserting: 'Inserting coin…',
  turning: 'Turning handle…',
  dispensing: 'Dispensing pellets…',
  collecting: 'Collecting pellets…',
};
document.addEventListener('pond:state', event => {
  const state = (event as CustomEvent<PondState>).detail;
  fieldGuide.observe(pond.world);
  updateDebugMetrics(state);
  music?.setPlaying(soundOn && !state.paused && !document.hidden);
  element('food-count').textContent = String(state.handfuls);
  const hand = element<HTMLCanvasElement>('hand-icon');
  const handFrame = handIcons.update(state.handPreviewId, state.handfuls > 0, state.nextHandLucky);
  if (hand.dataset.frame !== String(handFrame)) {
    hand.dataset.frame = String(handFrame);
    if (pixel) {
      hand.style.backgroundPosition = `${handFrame % 4 / 3 * 100}% ${Math.floor(handFrame / 4) / 3 * 100}%`;
    } else {
      const brush = hand.getContext('2d')!;
      brush.clearRect(0, 0, hand.width, hand.height);
      paintHand(brush, handFrame);
    }
  }
  hand.classList.toggle('is-lucky', state.handfuls > 0 && state.nextHandLucky);
  element('food-bar').style.width = Math.min(100, state.handfuls / THROWS_PER_COIN * 100) + '%';
  element('fish-count').textContent = String(state.fish);
  element('score').textContent = String(state.score);
  element('lucky-bonus').hidden = state.luckyBonus === 0;
  element('lucky-bonus').textContent = 'Lucky kindness +' + state.luckyBonus;
  element('money-used').textContent = money(state.moneyUsed);
  element('machine-total').textContent = money(state.moneyUsed);
  element('machine-coins').textContent = String(state.coinsUsed);
  const hasMeals = state.fishFood + state.birdFood + state.turtleFood > 0;
  element('share-value').textContent = hasMeals ? Math.round(state.share * 100) + '%' : '—';
  element('share-fill').style.width = hasMeals ? state.share * 100 + '%' : '0%';
  element<HTMLButtonElement>('scatter-button').disabled = state.paused || state.machinePhase !== 'ready' || state.handfuls === 0;
  const busy = state.machinePhase !== 'ready';
  if (document.getElementById('pause-button')) {
    const pause = element('pause-button');
    const label = state.paused ? 'Resume' : 'Pause';
    if (pause.textContent !== label) pause.textContent = label;
    element<HTMLButtonElement>('step-button').disabled = !state.paused || busy;
  }
  element<HTMLButtonElement>('insert-coin').disabled = busy || state.machineRestocking || state.machineStock === 0;
  for (const id of ['close-machine', 'machine-watch']) element<HTMLButtonElement>(id).disabled = busy;
  updateMachineFill(state.machineFill);
  const status = busy ? phaseText[state.machinePhase] : state.machineRestocking
    ? 'Refilling…' : state.machineStock === 0
    ? 'Sold out. More pellets are on the way.'
    : state.employeePhase === 'arriving' || state.employeePhase === 'waiting'
    ? 'More pellets are on the way.' : phaseText.ready;
  if (element('machine-status').textContent !== status) element('machine-status').textContent = status;
  element('vending-stage').setAttribute('aria-busy', String(busy || state.machineRestocking));
  if (lastPhase !== state.machinePhase) {
    element('vending-stage').dataset.phase = state.machinePhase;
    if (state.machinePhase === 'turning') tone(230, 0.2);
    lastPhase = state.machinePhase;
  }
  const visitNote = state.luckyInHand
    ? 'A golden pellet in your hand. A fish’s nibble brings +' + LUCKY_BONUS_POINTS + ' points.' : state.handfuls === 0
    ? 'Use the red pellet machine to fill your hand.'
    : 'Click the water or press Space to throw from the dock.';
  if (element('visit-note').textContent !== visitNote) element('visit-note').textContent = visitNote;
  if (state.score > best) {
    best = state.score;
    try { localStorage.setItem('feed-the-fish-best-score', String(best)); } catch { /* Storage is optional. */ }
    updateBest();
  }
});
element('coin-price').textContent = money(COIN_PRICE);
element('serving-count').textContent = String(THROWS_PER_COIN);
element('insert-coin').setAttribute('aria-label', 'Insert ' + money(COIN_PRICE) + ' coin');
pond = pixel ? createPixelPond() : createPond(surface);

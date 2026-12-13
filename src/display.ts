import Phaser from 'phaser';

// The simulation, sprite anchors and hit targets always use pond coordinates.
const rotated = matchMedia('(pointer: coarse) and (max-width: 540px) and (orientation: portrait)');
export function configureDisplay(scene: Phaser.Scene): void {
  const parent = scene.game.canvas.parentElement!;
  // Phaser expects page axes to match canvas axes. Undo the portrait
  // quarter-turn before Phaser hit-tests sprites or projects into the pond.
  const input = scene.game.input;
  const transform = input.transformPointer;
  input.transformPointer = function(pointer, x, y, move) {
    if (!rotated.matches) return transform.call(this, pointer, x, y, move);
    const rect = scene.game.canvas.getBoundingClientRect();
    pointer.prevPosition.copy(pointer.position);
    pointer.position.set((y - window.scrollY - rect.top) * scene.scale.width / rect.height,
      (rect.right - x + window.scrollX) * scene.scale.height / rect.width);
  };
  const resize = () => {
    const density = Math.max(parent.clientWidth / 1200, parent.clientHeight / 800) * window.devicePixelRatio;
    // Quarter steps avoid reallocating the canvas on every resize event.
    // The pixel renderer reads pointer positions directly at 1200 × 800.
    const zoom = scene.game.config.pixelArt ? 1 : Phaser.Math.Clamp(Math.ceil(density * 4) / 4, 1, 2);
    // ENVELOP reads cached parent bounds before committing the new canvas size.
    const changed = scene.scale.getParentBounds();
    if (scene.scale.width !== 1200 * zoom) scene.scale.setGameSize(1200 * zoom, 800 * zoom);
    else if (changed) scene.scale.refresh();
    scene.cameras.main.setZoom(zoom).centerOn(600, 400);
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(parent);
  window.addEventListener('resize', resize);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    input.transformPointer = transform;
    observer.disconnect();
    window.removeEventListener('resize', resize);
  });
}

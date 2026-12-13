import Phaser from 'phaser';

// The simulation, sprite anchors and hit targets always use pond coordinates.
// ENVELOP can crop the sides on phones, so account for both viewport dimensions.
export function configureDisplay(scene: Phaser.Scene): void {
  const parent = scene.game.canvas.parentElement!;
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
    observer.disconnect();
    window.removeEventListener('resize', resize);
  });
}

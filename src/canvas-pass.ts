import Phaser from 'phaser';

// Phaser supplies camera transforms, input, and clipping. Each pass paints
// the projected models in one coordinate system with no sprite atlas uploads.
export class CanvasPass extends Phaser.GameObjects.Graphics {
  constructor(scene: Phaser.Scene, private paint: (ctx: CanvasRenderingContext2D) => void) { super(scene); }

  renderCanvas(renderer: Phaser.Renderer.Canvas.CanvasRenderer, src: CanvasPass,
    camera: Phaser.Cameras.Scene2D.Camera, parent?: Phaser.GameObjects.Components.TransformMatrix): void {
    const ctx = renderer.currentContext;
    if (!Phaser.Renderer.Canvas.SetTransform(renderer, ctx, src, camera, parent)) return;
    this.paint(ctx);
    ctx.restore();
  }
}

export class UnavailableSpatialViewport {
  constructor(canvas, source, reason) {
    this.available = false; this.reason = reason; this.renderer = null;
    this.backend = 'Unavailable / no WebGL context';
    this.cameraPose = structuredClone(source.cameraConventions.presets.overview);
    this.time = 0; this.paused = true;
    this.metrics = { renderCount: 0, intervals: [], renders: [], raycasts: [], inputs: [], transitions: [],
      listeners: 0, rendererDisposed: false, geometryDisposed: 0, materialDisposed: 0, rafActive: false };
    canvas.hidden = true;
    this.message = document.createElement('div'); this.message.className = 'spatial-unavailable'; this.message.setAttribute('role', 'alert');
    const heading = document.createElement('h2'); heading.textContent = '3D atlas unavailable';
    const details = document.createElement('p'); details.textContent = `${reason} No 3D scene was created. Financial, document, evidence and declaration workspaces remain available.`;
    const button = document.createElement('button'); button.dataset.workspace = 'Finance'; button.textContent = 'Open Finance';
    this.message.append(heading, details, button); canvas.parentElement.append(this.message);
  }
  pose() { return structuredClone(this.cameraPose); }
  setPose(pose) { this.cameraPose = structuredClone(pose); }
  setContext({ time, paused }) { this.time = time; this.paused = paused; }
  setVisible(visible) { this.message.hidden = !visible; }
  setSelection() {}
  resize() {}
  pause() { this.paused = true; }
  project() { throw new Error(`No spatial projection is available: ${this.reason}`); }
  portAnchor() { throw new Error(`No spatial anchor is renderable: ${this.reason}`); }
  dispose() { this.message.remove(); }
}

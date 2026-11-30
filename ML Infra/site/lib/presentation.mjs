// Fullscreen contains the iframe AND our toolbar. iPhone's unsupported element
// fullscreen falls back to a viewport-sized player; it cannot force screen rotation.
export class PlayerPresentation {
  constructor({ host, document, orientation, onChange = () => {} }) {
    this.host = host;
    this.document = document;
    this.orientation = orientation;
    this.onChange = onChange;
    this.open = false;
    this.mode = null;
    this.pending = false;
    this.locked = false;
    this.generation = 0;
    this.onFullscreenChange = () => {
      if (!this.open) return;
      if (this.isNative()) {
        this.mode = 'native';
        this.changed();
      } else if (this.mode === 'native') this.close();
    };
    this.onKeydown = event => {
      if (event.key === 'Escape' && this.open) {
        event.preventDefault();
        void this.exit();
      }
    };
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.onFullscreenChange);
    document.addEventListener('keydown', this.onKeydown);
  }

  changed() { this.onChange({ open: this.open, mode: this.mode, pending: this.pending }); }
  isNative() { return (this.document.fullscreenElement || this.document.webkitFullscreenElement) === this.host; }
  unlock() {
    if (!this.locked) return;
    this.locked = false;
    try { this.orientation?.unlock?.(); } catch { /* The browser may already have released it. */ }
  }
  close() {
    this.generation++;
    this.open = false;
    this.mode = null;
    this.unlock();
    this.changed();
  }

  async enter() {
    if (this.open || this.pending) return;
    this.open = true;
    this.mode = 'expanded';
    this.pending = true;
    const generation = ++this.generation;
    this.changed();
    const request = this.host.requestFullscreen || this.host.webkitRequestFullscreen;
    try {
      if (!request) return;
      try { await request.call(this.host); }
      catch { return; } // Expansion remains usable if native fullscreen is denied.
      if (!this.open || generation !== this.generation) {
        if (this.isNative()) await this.leaveNative();
        return;
      }
      if (!this.isNative()) return;
      this.mode = 'native';
      this.changed();
      if (typeof this.orientation?.lock !== 'function') return;
      try {
        await this.orientation.lock('landscape');
        this.locked = true;
        if (!this.open || generation !== this.generation) this.unlock();
      } catch { /* Rotation is optional; never block playback on device policy. */ }
    } finally {
      this.pending = false;
      this.changed();
    }
  }

  async leaveNative() {
    const exit = this.document.exitFullscreen || this.document.webkitExitFullscreen;
    if (this.isNative() && exit) {
      try { await exit.call(this.document); } catch { /* Keep the on-screen exit control. */ }
    }
  }
  async exit() {
    this.generation++;
    await this.leaveNative();
    if (this.isNative()) return;
    this.close();
  }
  toggle() { return this.open ? this.exit() : this.enter(); }
}

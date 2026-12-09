/*
 * renderer.js — copies decoded video frames onto a <canvas>.
 *
 * Preferred loop: HTMLVideoElement.requestVideoFrameCallback (rVFC) fires once
 * per new camera frame, so we draw each frame exactly once.
 * Fallback loop: requestAnimationFrame fires once per display refresh.
 * A watchdog switches to the fallback if rVFC stops firing.
 */
(function (global) {
  'use strict';

  class Renderer {
    constructor(video, canvas, onStats) {
      this.video = video;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.onStats = onStats || function () {};
      this.mirror = true;
      this.running = false;
      this.loopId = 0;           // generation token: stale callbacks are ignored
      this.watchdog = null;
    }

    get hasRVFC() {
      return 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    }

    start() {
      this.stop();
      this.running = true;
      this.useRVFC = this.hasRVFC;
      this.frames = 0;
      this.windowFrames = 0;
      this.windowStart = performance.now();
      this.lastDrawAt = performance.now();
      this.loopId++;
      this._schedule(this.loopId);

      // Watchdog: if rVFC goes silent while the video has data, fall back to rAF.
      this.watchdog = setInterval(() => {
        const stalled = performance.now() - this.lastDrawAt > 1500;
        if (this.running && this.useRVFC && stalled && this.video.readyState >= 2) {
          this.useRVFC = false;
          this.loopId++;
          this._schedule(this.loopId);
        }
      }, 1000);
    }

    stop() {
      this.running = false;
      this.loopId++;
      if (this.watchdog) clearInterval(this.watchdog);
      this.watchdog = null;
    }

    _schedule(id) {
      if (!this.running || id !== this.loopId) return;
      if (this.useRVFC) {
        this.video.requestVideoFrameCallback((now, meta) => this._tick(id, now, meta));
      } else {
        requestAnimationFrame((now) => this._tick(id, now, null));
      }
    }

    _tick(id, now, meta) {
      if (!this.running || id !== this.loopId) return;
      const v = this.video;
      const w = v.videoWidth;
      const h = v.videoHeight;

      if (w && h) {
        // Match the canvas backing store to the real frame size (1:1 pixels).
        if (this.canvas.width !== w || this.canvas.height !== h) {
          this.canvas.width = w;
          this.canvas.height = h;
        }
        const ctx = this.ctx;
        ctx.save();
        if (this.mirror) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(v, 0, 0, w, h);
        ctx.restore();

        this.frames++;
        this.windowFrames++;
        this.lastDrawAt = performance.now();
      }

      const elapsed = now - this.windowStart;
      if (elapsed >= 500) {
        this.onStats({
          fps: (this.windowFrames * 1000) / elapsed,
          frames: this.frames,
          loop: this.useRVFC ? 'requestVideoFrameCallback' : 'requestAnimationFrame',
          width: w,
          height: h
        });
        this.windowFrames = 0;
        this.windowStart = now;
      }
      this._schedule(id);
    }

    /** Save the current canvas content as a PNG file. */
    snapshot(filename) {
      this.canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
    }
  }

  global.WCV = global.WCV || {};
  global.WCV.Renderer = Renderer;
})(window);

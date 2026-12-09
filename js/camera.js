/*
 * camera.js — thin wrapper around the Media Capture and Streams API.
 *
 * Responsibilities:
 *   - open / stop a camera MediaStream (getUserMedia)
 *   - list video input devices (enumerateDevices)
 *   - build width/height/frameRate constraints
 *   - probe which candidate resolutions the live track really supports
 */
(function (global) {
  'use strict';

  function inRange(value, range) {
    if (!range) return true;
    const min = typeof range.min === 'number' ? range.min : 0;
    const max = typeof range.max === 'number' ? range.max : Infinity;
    return value >= min && value <= max;
  }

  const Camera = {
    isSupported() {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    },

    /** Open a camera. deviceId may be null (browser picks the default camera). */
    async open(deviceId, videoConstraints) {
      const video = Object.assign({}, videoConstraints || {});
      if (deviceId) video.deviceId = { exact: deviceId };
      return navigator.mediaDevices.getUserMedia({ video, audio: false });
    },

    /** Stop every track: releases the camera and turns its LED off. */
    stop(stream) {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    },

    async listVideoInputs() {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === 'videoinput');
    },

    capabilities(track) {
      return track && typeof track.getCapabilities === 'function' ? track.getCapabilities() : null;
    },

    /** True when the browser can be told "no software crop/scale" (Chromium). */
    supportsNativeOnly(caps) {
      return !!(caps && Array.isArray(caps.resizeMode) && caps.resizeMode.includes('none'));
    },

    /**
     * Constraints for one resolution.
     * exact width/height => the browser must deliver exactly this size or fail.
     * resizeMode 'none' => it may not crop/scale in software to get there.
     */
    buildConstraints(w, h, fps, nativeOnly, caps) {
      const c = { width: { exact: w }, height: { exact: h } };
      if (fps) c.frameRate = { ideal: fps };
      if (nativeOnly && this.supportsNativeOnly(caps)) c.resizeMode = { exact: 'none' };
      return c;
    },

    /**
     * Probe candidate sizes on a live track with applyConstraints().
     * A size counts as supported when applyConstraints resolves AND
     * getSettings() reports exactly that width and height.
     */
    async probe(track, candidates, opts) {
      opts = opts || {};
      const caps = this.capabilities(track);
      const list = candidates.filter((c) => !caps || (inRange(c.w, caps.width) && inRange(c.h, caps.height)));
      const supported = [];
      const canApply = typeof track.applyConstraints === 'function';

      for (let i = 0; i < list.length && canApply; i++) {
        const c = list[i];
        if (opts.onProgress) opts.onProgress(i + 1, list.length, c);
        try {
          await track.applyConstraints(this.buildConstraints(c.w, c.h, null, opts.nativeOnly, caps));
          const s = track.getSettings();
          if (s.width === c.w && s.height === c.h) supported.push(c);
        } catch (err) {
          // OverconstrainedError => this size is not available. Keep going.
        }
      }
      return { supported, tested: list.length, caps };
    }
  };

  global.WCV = global.WCV || {};
  global.WCV.Camera = Camera;
})(window);

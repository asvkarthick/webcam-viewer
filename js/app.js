/*
 * app.js — UI controller. Wires the controls to Camera and Renderer and
 * keeps the application state.
 *
 * State machine:  idle -> starting -> probing -> streaming
 *                 streaming -> (switching device | changing resolution) -> streaming
 *                 any -> stopped | error
 */
(function () {
  'use strict';

  const { Camera, Renderer, RESOLUTIONS } = window.WCV;
  const $ = (id) => document.getElementById(id);

  const ui = {
    start: $('startBtn'), stop: $('stopBtn'), rescan: $('rescanBtn'), snap: $('snapBtn'),
    device: $('deviceSelect'), res: $('resSelect'), fps: $('fpsSelect'),
    nativeOnly: $('nativeOnly'), mirror: $('mirror'),
    status: $('status'), badge: $('secureBadge'),
    video: $('video'), canvas: $('canvas'),
    stReq: $('stReq'), stTrack: $('stTrack'), stVideo: $('stVideo'), stFps: $('stFps'),
    stFrames: $('stFrames'), stLoop: $('stLoop'), stDev: $('stDev'), caps: $('caps')
  };

  const state = {
    stream: null,
    track: null,
    deviceId: null,
    caps: null,
    verified: false,
    busy: false,
    phase: 'idle'
  };

  const renderer = new Renderer(ui.video, ui.canvas, (s) => {
    ui.stFps.textContent = s.fps.toFixed(1);
    ui.stFrames.textContent = s.frames.toLocaleString();
    ui.stLoop.textContent = s.loop;
  });

  // ---------- helpers ----------
  const fmt = (w, h) => `${w} × ${h}`;

  function setStatus(msg, kind) {
    ui.status.textContent = msg;
    ui.status.className = 'status' + (kind ? ' ' + kind : '');
  }

  function setBusy(busy) {
    state.busy = busy;
    const live = !!state.stream;
    ui.start.disabled = busy || live;
    ui.stop.disabled = busy || !live;
    ui.rescan.disabled = busy || !live;
    ui.snap.disabled = busy || !live;
    ui.device.disabled = busy || !live;
    ui.res.disabled = busy || !live;
    ui.fps.disabled = busy || !live;
    ui.nativeOnly.disabled = busy;
  }

  function explain(err) {
    switch (err && err.name) {
      case 'NotAllowedError': return 'Camera permission was denied. Allow it from the address-bar camera icon and try again.';
      case 'NotFoundError': return 'No camera was found on this device.';
      case 'NotReadableError': return 'The camera is in use by another application, or the OS blocked it.';
      case 'OverconstrainedError': return `The camera cannot satisfy the "${err.constraint || 'requested'}" constraint.`;
      case 'SecurityError': return 'Camera access needs a secure context: open the page via https:// or http://localhost.';
      case 'AbortError': return 'The camera could not be started (hardware/driver error).';
      default: return (err && err.message) || String(err);
    }
  }

  function showCapabilities() {
    const caps = state.caps;
    const settings = state.track ? state.track.getSettings() : {};
    const pick = (o, keys) => keys.reduce((acc, k) => (o && o[k] !== undefined ? (acc[k] = o[k], acc) : acc), {});
    const keys = ['width', 'height', 'frameRate', 'aspectRatio', 'resizeMode', 'facingMode'];
    ui.caps.textContent = JSON.stringify({
      capabilities: caps ? pick(caps, keys) : 'getCapabilities() not supported by this browser',
      settings: pick(settings, keys)
    }, null, 2);
  }

  function updateTrackStats() {
    if (!state.track) return;
    const s = state.track.getSettings();
    const fps = s.frameRate ? ` @ ${Math.round(s.frameRate)} fps` : '';
    ui.stTrack.textContent = s.width ? fmt(s.width, s.height) + fps : '–';
    ui.stDev.textContent = state.track.label || '–';
    showCapabilities();
  }

  ui.video.addEventListener('resize', () => {
    ui.stVideo.textContent = ui.video.videoWidth ? fmt(ui.video.videoWidth, ui.video.videoHeight) : '–';
  });

  // ---------- stream lifecycle ----------
  async function attach(stream) {
    state.stream = stream;
    state.track = stream.getVideoTracks()[0];
    state.deviceId = state.track.getSettings().deviceId || null;
    state.track.addEventListener('ended', () => {
      if (state.track && state.track.readyState === 'ended' && state.phase !== 'stopped') {
        setStatus('The camera stopped (unplugged, or revoked by the OS/browser).', 'warn');
      }
    });
    ui.video.srcObject = stream;
    await ui.video.play().catch(() => { /* autoplay+muted normally succeeds */ });
    renderer.mirror = ui.mirror.checked;
    renderer.start();
  }

  function detach() {
    renderer.stop();
    Camera.stop(state.stream);
    ui.video.srcObject = null;
    state.stream = null;
    state.track = null;
  }

  async function populateDevices() {
    const cams = await Camera.listVideoInputs();
    ui.device.innerHTML = '';
    cams.forEach((d, i) => {
      const o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = d.label || `Camera ${i + 1}`;
      ui.device.appendChild(o);
    });
    if (state.deviceId) ui.device.value = state.deviceId;
  }

  function fillResolutionSelect(list, verified) {
    ui.res.innerHTML = '';
    list.forEach((r) => {
      const o = document.createElement('option');
      o.value = `${r.w}x${r.h}`;
      o.textContent = `${fmt(r.w, r.h)}${r.label ? '  (' + r.label + ')' : ''}${verified ? '' : '  ?'}`;
      ui.res.appendChild(o);
    });
  }

  function chooseDefault(list, preferred) {
    const has = (v) => list.some((r) => `${r.w}x${r.h}` === v);
    if (preferred && has(preferred)) return preferred;
    if (has('1280x720')) return '1280x720';
    const fit = list.filter((r) => r.w * r.h <= 1920 * 1080);
    const r = (fit.length ? fit : list)[(fit.length ? fit : list).length - 1];
    return r ? `${r.w}x${r.h}` : '';
  }

  async function scanAndApply(preferred) {
    state.phase = 'probing';
    const onProgress = (i, n, c) => setStatus(`Probing resolutions… ${i}/${n} (${fmt(c.w, c.h)})`);
    let result = await Camera.probe(state.track, RESOLUTIONS, { nativeOnly: ui.nativeOnly.checked, onProgress });

    // Some cameras expose no native mode in our list: retry allowing browser scaling.
    if (!result.supported.length && ui.nativeOnly.checked) {
      result = await Camera.probe(state.track, RESOLUTIONS, { nativeOnly: false, onProgress });
    }

    state.caps = result.caps;
    state.verified = result.supported.length > 0;
    const list = state.verified ? result.supported : RESOLUTIONS;
    fillResolutionSelect(list, state.verified);
    ui.res.value = chooseDefault(list, preferred);
    await applyResolution();

    if (!state.verified) {
      setStatus('This browser cannot verify camera modes. All sizes are listed (marked “?”); the camera picks the nearest one.', 'warn');
    }
  }

  async function applyResolution() {
    if (!state.track || !ui.res.value) return;
    const [w, h] = ui.res.value.split('x').map(Number);
    const fps = Number(ui.fps.value) || null;
    ui.stReq.textContent = fmt(w, h) + (fps ? ` @ ${fps} fps` : '');

    try {
      if (state.verified) {
        await state.track.applyConstraints(Camera.buildConstraints(w, h, fps, ui.nativeOnly.checked, state.caps));
      } else {
        throw new Error('unverified mode: reopen');
      }
    } catch (err) {
      // Fallback: reopen the camera with "ideal" constraints (best effort).
      const deviceId = state.deviceId;
      detach();
      const video = { width: { ideal: w }, height: { ideal: h } };
      if (fps) video.frameRate = { ideal: fps };
      await attach(await Camera.open(deviceId, video));
    }

    state.phase = 'streaming';
    updateTrackStats();
    const s = state.track.getSettings();
    if (s.width === w && s.height === h) {
      setStatus(`Streaming ${fmt(w, h)}${s.frameRate ? ' @ ' + Math.round(s.frameRate) + ' fps' : ''}.`, 'ok');
    } else if (s.width) {
      setStatus(`Requested ${fmt(w, h)}, camera delivered ${fmt(s.width, s.height)}.`, 'warn');
    }
  }

  // ---------- actions ----------
  async function run(task) {
    if (state.busy) return;
    setBusy(true);
    try {
      await task();
    } catch (err) {
      state.phase = 'error';
      console.error(err);
      setStatus(explain(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  ui.start.addEventListener('click', () => run(async () => {
    if (!Camera.isSupported()) {
      throw Object.assign(new Error('navigator.mediaDevices.getUserMedia is not available in this browser/context.'),
        { name: window.isSecureContext ? 'Error' : 'SecurityError' });
    }
    state.phase = 'starting';
    setStatus('Requesting camera permission…');
    await attach(await Camera.open(null, {}));
    await populateDevices();           // labels are only visible after permission
    await scanAndApply();
  }));

  ui.device.addEventListener('change', () => run(async () => {
    const keep = ui.res.value;
    state.phase = 'switching';
    setStatus('Switching camera…');
    detach();
    await attach(await Camera.open(ui.device.value, {}));
    await scanAndApply(keep);
  }));

  ui.res.addEventListener('change', () => run(applyResolution));
  ui.fps.addEventListener('change', () => run(applyResolution));
  ui.rescan.addEventListener('click', () => run(() => scanAndApply(ui.res.value)));
  ui.nativeOnly.addEventListener('change', () => { if (state.stream) run(() => scanAndApply(ui.res.value)); });
  ui.mirror.addEventListener('change', () => { renderer.mirror = ui.mirror.checked; });

  ui.snap.addEventListener('click', () => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    renderer.snapshot(`webcam-${ui.canvas.width}x${ui.canvas.height}-${stamp}.png`);
  });

  ui.stop.addEventListener('click', () => {
    state.phase = 'stopped';
    detach();
    ['stReq', 'stTrack', 'stVideo', 'stFps', 'stFrames', 'stLoop'].forEach((k) => { ui[k].textContent = '–'; });
    setStatus('Camera stopped.');
    setBusy(false);
  });

  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', () => { if (state.stream) populateDevices(); });
  }

  // ---------- boot ----------
  const secure = window.isSecureContext;
  ui.badge.textContent = secure ? `secure context (${location.protocol.replace(':', '')})` : 'NOT a secure context';
  ui.badge.className = 'badge ' + (secure ? 'ok' : 'err');
  if (!Camera.isSupported()) {
    setStatus(secure ? 'This browser does not support getUserMedia.' :
      'Camera API blocked: open this page via https:// or http://localhost (see README).', 'error');
  }
  setBusy(false);
  window.addEventListener('beforeunload', detach);
})();

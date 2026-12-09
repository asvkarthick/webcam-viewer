/*
 * resolutions.js — candidate capture resolutions.
 *
 * Browsers do not expose a list of a camera's discrete modes. They only report
 * min/max ranges (MediaStreamTrack.getCapabilities). The app therefore probes
 * this list of common sizes against the live track and keeps the ones the
 * camera actually delivers.
 */
(function (global) {
  'use strict';

  const RESOLUTIONS = [
    { w: 160,  h: 120,  label: 'QQVGA' },
    { w: 176,  h: 144,  label: 'QCIF' },
    { w: 320,  h: 180,  label: '' },
    { w: 320,  h: 240,  label: 'QVGA' },
    { w: 352,  h: 288,  label: 'CIF' },
    { w: 424,  h: 240,  label: '' },
    { w: 640,  h: 360,  label: 'nHD' },
    { w: 640,  h: 480,  label: 'VGA' },
    { w: 800,  h: 448,  label: '' },
    { w: 800,  h: 600,  label: 'SVGA' },
    { w: 848,  h: 480,  label: '' },
    { w: 960,  h: 540,  label: 'qHD' },
    { w: 1024, h: 576,  label: '' },
    { w: 1024, h: 768,  label: 'XGA' },
    { w: 1280, h: 720,  label: 'HD 720p' },
    { w: 1280, h: 960,  label: 'SXGA-' },
    { w: 1600, h: 900,  label: 'HD+' },
    { w: 1600, h: 1200, label: 'UXGA' },
    { w: 1920, h: 1080, label: 'Full HD 1080p' },
    { w: 2560, h: 1440, label: 'QHD 1440p' },
    { w: 2592, h: 1944, label: '5 MP' },
    { w: 3840, h: 2160, label: '4K UHD' },
    { w: 4096, h: 2160, label: 'DCI 4K' }
  ];

  global.WCV = global.WCV || {};
  global.WCV.RESOLUTIONS = RESOLUTIONS;
})(window);

/**
 * FaciliMap 2D / 3D View Switcher Module (T51)
 * Manages switching between the 2D Leaflet campus map (backup) and SY's 3D Three.js floorplan.
 */

export const MAP_MODES = Object.freeze({
  TWO_D: '2d',
  THREE_D: '3d',
});

/**
 * Normalize raw mode inputs into supported FaciliMap map modes ('2d' | '3d').
 * @param {string | null | undefined} mode
 * @returns {'2d' | '3d'}
 */
export function normalizeMapMode(mode) {
  return String(mode ?? '').trim().toLowerCase() === MAP_MODES.THREE_D
    ? MAP_MODES.THREE_D
    : MAP_MODES.TWO_D;
}

/**
 * Detect whether WebGL is available in the current browser context.
 * @param {Document | undefined} doc
 * @returns {boolean}
 */
export function detectWebGLSupport(doc = globalThis.document) {
  if (!doc || typeof doc.createElement !== 'function') {
    return false;
  }

  try {
    const canvas = doc.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') {
      return false;
    }

    return Boolean(
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')
    );
  } catch {
    return false;
  }
}

/**
 * Build a 2D/3D switcher controller around the 2D Leaflet stage and lazy 3D iframe.
 * @param {object} options
 * @returns {object}
 */
export function createMapViewSwitcher({
  modeButtons = [],
  stage2d = null,
  stage3d = null,
  iframeEl = null,
  loadingEl = null,
  fallbackEl = null,
  fallbackReasonEl = null,
  reloadBtn = null,
  back2dBtn = null,
  fallbackBack2dBtn = null,
  floorplanUrl = './3d-floorplan.html',
  hasWebGL = detectWebGLSupport(),
  loadTimeoutMs = 15000,
  onModeChange = null,
  onFallback = null,
  on3dLoaded = null,
} = {}) {
  const buttons = Array.from(modeButtons || []);
  let currentMode = MAP_MODES.TWO_D;
  let loaded3d = false;
  let loading3d = false;
  let has3dError = false;
  let loadTimer = null;

  const webglAvailable = Boolean(hasWebGL);

  function clearLoadTimer() {
    if (loadTimer !== null && typeof globalThis.clearTimeout === 'function') {
      globalThis.clearTimeout(loadTimer);
    }
    loadTimer = null;
  }

  function syncButtons(mode) {
    buttons.forEach((btn) => {
      const btnMode = normalizeMapMode(btn.dataset?.mapMode);
      const active = btnMode === mode;
      btn.classList?.toggle('is-active', active);
      btn.setAttribute?.('aria-pressed', active ? 'true' : 'false');
    });
  }

  function syncStages(mode) {
    const is3d = mode === MAP_MODES.THREE_D;
    if (stage2d) {
      stage2d.hidden = is3d;
    }
    if (stage3d) {
      stage3d.hidden = !is3d;
    }
  }

  function show3dLoading() {
    if (loadingEl) loadingEl.hidden = false;
    if (fallbackEl) fallbackEl.hidden = true;
  }

  function show3dReady() {
    if (loadingEl) loadingEl.hidden = true;
    if (fallbackEl) fallbackEl.hidden = true;
  }

  function show3dFallback(reasonCode, message) {
    clearLoadTimer();
    loading3d = false;
    loaded3d = false;
    has3dError = true;

    if (loadingEl) loadingEl.hidden = true;
    if (fallbackReasonEl && message) {
      fallbackReasonEl.textContent = message;
    }
    if (fallbackEl) fallbackEl.hidden = false;

    onFallback?.(reasonCode, message);
  }

  function ensure3dLoaded({ forceReload = false } = {}) {
    if (!webglAvailable) {
      show3dFallback(
        'webgl-unavailable',
        'WebGL is unavailable in this browser or device. Switch back to the 2D Leaflet Map backup below.'
      );
      return false;
    }

    if (!iframeEl) {
      show3dFallback(
        'missing-iframe',
        'The 3D Floorplan frame is unavailable. Use the 2D Leaflet Map backup instead.'
      );
      return false;
    }

    if (!forceReload && (loaded3d || loading3d) && !has3dError) {
      return true;
    }

    clearLoadTimer();
    has3dError = false;
    loaded3d = false;
    loading3d = true;
    show3dLoading();

    if (loadTimeoutMs > 0 && typeof globalThis.setTimeout === 'function') {
      loadTimer = globalThis.setTimeout(() => {
        if (loading3d) {
          show3dFallback(
            '3d-timeout',
            'The 3D Floorplan took too long to load. You can retry or switch back to the 2D Leaflet Map.'
          );
        }
      }, loadTimeoutMs);
    }

    if (forceReload) {
      const target = `${floorplanUrl}${floorplanUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
      iframeEl.src = target;
    } else if (iframeEl.getAttribute?.('src') !== floorplanUrl && iframeEl.src !== floorplanUrl) {
      iframeEl.src = floorplanUrl;
    }

    return true;
  }

  function handleIframeLoad() {
    if (!loading3d) return;
    clearLoadTimer();
    loading3d = false;
    loaded3d = true;
    has3dError = false;
    show3dReady();
    on3dLoaded?.();
  }

  function handleIframeError() {
    show3dFallback(
      '3d-load-error',
      'Unable to load the 3D Floorplan view. Please switch back to the 2D Leaflet Map backup.'
    );
  }

  function setMode(mode, meta = {}) {
    const nextMode = normalizeMapMode(mode);
    currentMode = nextMode;
    syncButtons(nextMode);
    syncStages(nextMode);

    if (nextMode === MAP_MODES.THREE_D) {
      ensure3dLoaded();
    }

    onModeChange?.(nextMode, {
      ...meta,
      webglSupported: webglAvailable,
      is3dLoaded: loaded3d,
    });

    return nextMode;
  }

  function reload3d() {
    if (currentMode !== MAP_MODES.THREE_D) {
      return setMode(MAP_MODES.THREE_D, { source: 'reload' });
    }
    return ensure3dLoaded({ forceReload: true });
  }

  function postTo3D(payload) {
    if (currentMode !== MAP_MODES.THREE_D || !loaded3d) {
      return false;
    }

    const targetWin = iframeEl?.contentWindow;
    if (!targetWin || typeof targetWin.postMessage !== 'function') {
      return false;
    }

    try {
      targetWin.postMessage(
        {
          source: 'facilimap-shell',
          ...payload,
        },
        '*'
      );
      return true;
    } catch {
      return false;
    }
  }

  const cleanups = [];

  function listen(el, eventName, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    el.addEventListener(eventName, handler);
    cleanups.push(() => el.removeEventListener?.(eventName, handler));
  }

  buttons.forEach((btn) => {
    listen(btn, 'click', () => {
      setMode(btn.dataset?.mapMode, { source: 'switcher-button' });
    });
  });

  listen(reloadBtn, 'click', () => reload3d());
  listen(back2dBtn, 'click', () => setMode(MAP_MODES.TWO_D, { source: '3d-toolbar' }));
  listen(fallbackBack2dBtn, 'click', () => setMode(MAP_MODES.TWO_D, { source: '3d-fallback' }));
  listen(iframeEl, 'load', handleIframeLoad);
  listen(iframeEl, 'error', handleIframeError);

  syncButtons(currentMode);
  syncStages(currentMode);

  return {
    getMode: () => currentMode,
    setMode,
    reload3d,
    is3dLoaded: () => loaded3d,
    hasWebGL: () => webglAvailable,
    postTo3D,
    destroy() {
      clearLoadTimer();
      cleanups.forEach((off) => off());
      cleanups.length = 0;
    },
  };
}

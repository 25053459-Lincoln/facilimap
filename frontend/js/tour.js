/**
 * Interactive 25-Step Tap-and-Swipe Guided Tour for FaciliMap.
 * Zero typing required: every text field, dropdown, and demo credential
 * is automatically filled when entering the step so users only tap and drag.
 */

const STORAGE_KEY = 'facilimap_tour_done';
const DEMO_EMAIL = 'admin@facilimap.local';
const DEMO_PASS = 'FaciliMapDemo2026!';
const DEMO_DESC = 'Low water pressure at Block A L1 dispenser (demo report).';

function postTo3D(action, extra = {}) {
  const iframe = document.getElementById('floorplan-3d-frame');
  if (!iframe?.contentWindow) return;
  iframe.contentWindow.postMessage(
    { source: 'facilimap-shell', type: 'tour-3d-action', action, ...extra },
    '*'
  );
}

function setInputValue(el, value) {
  if (!el) return;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export const TOUR_STEPS = [
  // Phase 1: Find Facilities (1-5)
  {
    id: 'welcome-guide',
    phase: 'Phase 1',
    selector: '#tour-start-btn',
    title: 'Welcome to FaciliMap',
    body: 'This hands-on guide walks through every feature. Tap Guide anytime to replay.',
    mode: 'next',
  },
  {
    id: 'search-water',
    phase: 'Phase 1',
    selector: '#search-input',
    title: 'Live Keyword Search',
    body: 'We typed "Water" for you — press Enter to see the filtered results and continue.',
    mode: 'enter-search',
    onEnter: () => {
      const input = document.getElementById('search-input');
      setInputValue(input, 'Water');
      setTimeout(() => input?.focus?.(), 120);
    },
  },
  {
    id: 'filter-water',
    phase: 'Phase 1',
    selector: '#category-chips [data-category="water_dispenser"]',
    title: 'Filter by Category',
    body: 'Tap Water Dispenser to view only drinking water points on the map.',
    mode: 'click',
    prepare: 'ensure-map-panel',
    onEnter: () => setInputValue(document.getElementById('search-input'), ''),
  },
  {
    id: 'open-facility-card',
    phase: 'Phase 1',
    selector: '#facility-list .facility-card',
    fallbackSelector: '#facility-list',
    title: 'Inspect Facility Details',
    body: 'Tap the first facility card to see its hours, status, and last verified date.',
    mode: 'click',
  },

  // Phase 2: 3D Floorplan & 2D Fallback (6-12)
  {
    id: 'orbit-3d',
    phase: 'Phase 2',
    view: 'map',
    mapMode: '3d',
    selector: '#map-3d-stage',
    title: 'Orbit the 3D Campus',
    body: 'Drag or swipe on the 3D canvas to rotate the 1:1 FCSIT model — advances automatically once you orbit.',
    mode: '3d-event',
    expectedEvent: 'orbited',
    onEnter: () => {
      window.FaciliMapApp?.closeFacilityDetails?.();
      window.FaciliMapApp?.setMapMode?.('3d');
      const toggle = document.getElementById('sheet-toggle-btn');
      if (window.innerWidth <= 768 && toggle && toggle.getAttribute('aria-expanded') === 'true') {
        toggle.click();
      }
      postTo3D('highlight-control', { control: 'none' });
    },
  },
  {
    id: 'open-3d-controls',
    phase: 'Phase 2',
    view: 'map',
    mapMode: '3d',
    selector: '#map-3d-stage',
    title: 'Open 3D Controls',
    body: 'Tap the pulsing "3D Controls" button in the top-left of the 3D map to expand floor filters and routing.',
    mode: '3d-event',
    expectedEvent: 'opened-controls',
    onEnter: () => postTo3D('highlight-control', { control: 'panelToggleBtn' }),
  },
  {
    id: 'select-b1',
    phase: 'Phase 2',
    view: 'map',
    mapMode: '3d',
    selector: '#map-3d-stage',
    title: 'Single-Floor View (B1)',
    body: 'Tap the pulsing B1 floor button in 3D Controls to inspect Block B Level 1.',
    mode: '3d-event',
    expectedEvent: 'selected-b1',
    onEnter: () => postTo3D('highlight-control', { control: 'floor-B1' }),
  },
  {
    id: 'select-all',
    phase: 'Phase 2',
    view: 'map',
    mapMode: '3d',
    selector: '#map-3d-stage',
    title: 'All 6 Split-Level Floors',
    body: 'Tap the pulsing All button to return to the full 6-floor split-level overview.',
    mode: '3d-event',
    expectedEvent: 'selected-all',
    onEnter: () => postTo3D('highlight-control', { control: 'floor-ALL' }),
  },
  {
    id: 'show-3d-route',
    phase: 'Phase 2',
    view: 'map',
    mapMode: '3d',
    selector: '#map-3d-stage',
    title: '3D Wayfinding Route',
    body: 'A preset route is ready in 3D Controls — tap the pulsing green "Show Route" button to draw the path!',
    mode: '3d-event',
    expectedEvent: 'showed-route',
    onEnter: () => {
      postTo3D('prepare-route');
      postTo3D('highlight-control', { control: 'showRouteBtn' });
    },
  },
  {
    id: 'inspect-3d-route',
    phase: 'Phase 2',
    view: 'map',
    mapMode: '3d',
    selector: '#map-3d-stage',
    title: 'Inspect 3D Route Summary',
    body: 'Notice the glowing 3D path across corridors and stairs, plus the estimated route distance and floor steps inside 3D Controls.',
    mode: 'next',
    onEnter: () => postTo3D('highlight-control', { control: 'none' }),
  },
  {
    id: 'clear-3d-route',
    phase: 'Phase 2',
    view: 'map',
    mapMode: '3d',
    selector: '#map-3d-stage',
    title: 'Clear Active Route',
    body: 'We cleared the route so the 3D campus stays clean for browsing. Tap Next to see the 2D fallback.',
    mode: 'next',
    onEnter: () => {
      postTo3D('clear-route');
      postTo3D('close-controls');
    },
  },
  {
    id: 'switch-2d',
    phase: 'Phase 2',
    selector: '.mode-switch-btn[data-map-mode="2d"]',
    title: '2D Map Fallback',
    body: 'Tap 2D Map to inspect the Leaflet/OpenStreetMap view used for GPS & WebGL fallback.',
    mode: 'click',
    onEnter: () => {
      postTo3D('highlight-control', { control: 'none' });
      postTo3D('clear-route');
      const menu = document.getElementById('map-mode-menu');
      const fab = document.getElementById('map-mode-fab');
      if (menu) menu.hidden = false;
      if (fab) fab.setAttribute('aria-expanded', 'true');
    },
  },
  {
    id: 'switch-back-3d',
    phase: 'Phase 2',
    selector: '.mode-switch-btn[data-map-mode="3d"]',
    title: 'Return to 3D View',
    body: 'Tap 3D Floorplan to switch back to the primary 3D campus map.',
    mode: 'click',
    onEnter: () => {
      const menu = document.getElementById('map-mode-menu');
      const fab = document.getElementById('map-mode-fab');
      if (menu) menu.hidden = false;
      if (fab) fab.setAttribute('aria-expanded', 'true');
    },
  },

  // Phase 3: Anonymous Reporting & PDPA (13-19)
  {
    id: 'open-report',
    phase: 'Phase 3',
    selector: '.desktop-nav [data-view-target="report"]',
    fallbackSelector: '[data-view-target="report"]',
    title: 'Open Report Issue',
    body: 'Tap Report Issue to file a fault ticket without creating an account.',
    mode: 'click',
  },
  {
    id: 'auto-facility',
    phase: 'Phase 3',
    selector: '#report-facility-select',
    title: 'Facility Auto-Selected',
    body: 'We linked Block A Water Dispenser so the exact block and floor are recorded.',
    mode: 'next',
    onEnter: () => {
      const sel = document.getElementById('report-facility-select');
      if (sel && sel.options.length > 1) {
        const idx = Array.from(sel.options).findIndex((o) => o.value && !o.disabled && o.value !== 'general');
        if (idx > 0) {
          sel.selectedIndex = idx;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    },
  },
  {
    id: 'auto-description',
    phase: 'Phase 3',
    selector: '#report-description',
    title: 'Description Auto-Filled',
    body: 'A realistic fault description is already filled in — no typing needed.',
    mode: 'next',
    onEnter: () => setInputValue(document.getElementById('report-description'), DEMO_DESC),
  },
  {
    id: 'photo-upload-info',
    phase: 'Phase 3',
    selector: '#report-photo-input',
    title: 'Optional Photo (EXIF-Stripped)',
    body: 'Uploading a photo is optional. Our backend strips EXIF location metadata for privacy.',
    mode: 'next',
  },
  {
    id: 'check-pdpa',
    phase: 'Phase 3',
    selector: '#report-pdpa-consent',
    title: 'PDPA 2010 Consent',
    body: 'Tap to check the PDPA 2010 Privacy Notice box (mandatory before submitting).',
    mode: 'click',
  },
  {
    id: 'submit-report',
    phase: 'Phase 3',
    selector: '#btn-submit-report',
    title: 'Submit Issue Report',
    body: 'Tap Submit Issue Report to send your anonymous ticket (saved in preview mode online).',
    mode: 'click',
  },

  // Phase 4: Anonymous Tracking (20-21)
  {
    id: 'open-my-reports',
    phase: 'Phase 4',
    selector: '.desktop-nav [data-view-target="my-reports"]',
    fallbackSelector: '[data-view-target="my-reports"]',
    title: 'Open My Reports',
    body: 'Tap My Reports to track your ticket status without logging in.',
    mode: 'click',
  },
  {
    id: 'view-my-reports',
    phase: 'Phase 4',
    selector: '#my-reports-list',
    fallbackSelector: '#view-my-reports',
    title: 'Anonymous Ticket Tracker',
    body: 'Your report appears here as Submitted, linked via a hashed token (reporter_token_hash).',
    mode: 'next',
  },

  // Phase 5: Admin Review & Resolution (22-25)
  {
    id: 'open-admin',
    phase: 'Phase 5',
    selector: '.desktop-nav [data-view-target="admin"]',
    fallbackSelector: '[data-view-target="admin"]',
    title: 'Open Admin Dashboard',
    body: 'Tap Admin Dashboard to see how staff verify and resolve reports.',
    mode: 'click',
  },
  {
    id: 'admin-sign-in',
    phase: 'Phase 5',
    selector: '#admin-login-submit-btn',
    fallbackSelector: '#admin-login-form',
    title: 'One-Tap Demo Sign-In',
    body: `Demo credentials (${DEMO_EMAIL}) are pre-filled. Tap Sign In to enter.`,
    mode: 'click',
    onEnter: () => {
      setInputValue(document.getElementById('admin-login-email'), DEMO_EMAIL);
      setInputValue(document.getElementById('admin-login-password'), DEMO_PASS);
    },
  },
  {
    id: 'admin-facilities',
    phase: 'Phase 5',
    selector: '#admin-facilities-tbody',
    fallbackSelector: '#view-admin',
    title: 'Manage Facilities',
    body: 'Admins can create, edit, deactivate, or stamp live Verify Now dates on any facility.',
    mode: 'next',
  },
  {
    id: 'admin-resolve',
    phase: 'Phase 5',
    selector: '[data-admin-tab="queue"]',
    fallbackSelector: '#view-admin',
    title: 'Review & Resolve Reports',
    body: 'Open the Review Queue to inspect incoming tickets and mark them Resolved.',
    mode: 'finish-queue',
    onEnter: () => {
      const tab = document.querySelector('[data-admin-tab="queue"]');
      if (tab) tab.click();
    },
  },
];

function isVisible(el) {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function resolveTarget(step) {
  const candidates = [];
  if (step.selector) candidates.push(...document.querySelectorAll(step.selector));
  if (step.fallbackSelector) candidates.push(...document.querySelectorAll(step.fallbackSelector));
  return candidates.find(isVisible) || candidates[0] || null;
}

function readDone() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markDone() {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function initGuidedTour({ adminDashboard = null, switchView = null } = {}) {
  if (typeof document === 'undefined') return null;

  let activeIndex = -1;
  let activeCleanup = null;
  let rafId = null;

  const root = document.createElement('div');
  root.className = 'tour-root';
  root.hidden = true;
  root.setAttribute('aria-live', 'polite');

  const blockers = ['top', 'right', 'bottom', 'left'].map((side) => {
    const div = document.createElement('div');
    div.className = `tour-blocker tour-blocker-${side}`;
    root.appendChild(div);
    return div;
  });

  const ring = document.createElement('div');
  ring.className = 'tour-ring';
  root.appendChild(ring);

  const card = document.createElement('div');
  card.className = 'tour-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'false');
  card.innerHTML = `
    <div class="tour-card-top">
      <span class="tour-step-badge"></span>
      <button type="button" class="tour-skip-btn" aria-label="Skip guided tour">Skip</button>
    </div>
    <div class="tour-progress-track"><div class="tour-progress-fill"></div></div>
    <h3 class="tour-title"></h3>
    <p class="tour-body"></p>
    <div class="tour-actions"></div>
  `;
  root.appendChild(card);
  document.body.appendChild(root);

  const badgeEl = card.querySelector('.tour-step-badge');
  const progressFill = card.querySelector('.tour-progress-fill');
  const titleEl = card.querySelector('.tour-title');
  const bodyEl = card.querySelector('.tour-body');
  const actionsEl = card.querySelector('.tour-actions');
  const skipBtn = card.querySelector('.tour-skip-btn');

  function clearStepListener() {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
  }

  function finish() {
    clearStepListener();
    postTo3D('highlight-control', { control: 'none' });
    activeIndex = -1;
    root.hidden = true;
    markDone();
  }

  function positionSpotlight(target) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 6;

    if (!target || !isVisible(target)) {
      blockers[0].style.cssText = `top:0;left:0;width:${vw}px;height:${vh}px;`;
      blockers[1].style.cssText = 'width:0;height:0;';
      blockers[2].style.cssText = 'width:0;height:0;';
      blockers[3].style.cssText = 'width:0;height:0;';
      ring.style.display = 'none';
      card.style.top = `${Math.max(16, (vh - 210) / 2)}px`;
      card.style.left = `${Math.max(12, Math.min(vw - 340, (vw - 320) / 2))}px`;
      return;
    }

    const r = target.getBoundingClientRect();
    const top = Math.max(0, r.top - pad);
    const left = Math.max(0, r.left - pad);
    const right = Math.min(vw, r.right + pad);
    const bottom = Math.min(vh, r.bottom + pad);

    blockers[0].style.cssText = `top:0;left:0;width:${vw}px;height:${top}px;`;
    blockers[1].style.cssText = `top:${top}px;left:${right}px;width:${Math.max(0, vw - right)}px;height:${Math.max(0, bottom - top)}px;`;
    blockers[2].style.cssText = `top:${bottom}px;left:0;width:${vw}px;height:${Math.max(0, vh - bottom)}px;`;
    blockers[3].style.cssText = `top:${top}px;left:0;width:${left}px;height:${Math.max(0, bottom - top)}px;`;

    ring.style.display = 'block';
    ring.style.top = `${top}px`;
    ring.style.left = `${left}px`;
    ring.style.width = `${Math.max(0, right - left)}px`;
    ring.style.height = `${Math.max(0, bottom - top)}px`;

    if (vw <= 640) {
      card.style.height = 'auto';
      card.style.left = '12px';
      card.style.right = '12px';
      const stepId = TOUR_STEPS[activeIndex]?.id;
      if (stepId === 'open-3d-controls' || stepId === 'select-b1' || stepId === 'select-all' || stepId === 'show-3d-route') {
        card.style.top = '72px';
        card.style.bottom = 'auto';
      } else {
        card.style.top = 'auto';
        card.style.bottom = '16px';
      }
      return;
    }

    card.style.height = 'auto';

    if (target.id === 'map-3d-stage' || (bottom - top) > vh * 0.6) {
      card.style.top = 'auto';
      card.style.left = 'auto';
      card.style.bottom = '18px';
      card.style.right = '18px';
      return;
    }

    card.style.bottom = 'auto';
    card.style.right = 'auto';
    const cardW = Math.min(348, vw - 24);
    const cardH = card.offsetHeight || 184;
    let cardTop = bottom + 14;
    if (cardTop + cardH > vh - 16) {
      cardTop = Math.max(16, top - cardH - 14);
    }
    let cardLeft = left;
    if (cardLeft + cardW > vw - 16) {
      cardLeft = Math.max(16, vw - cardW - 16);
    }
    card.style.top = `${cardTop}px`;
    card.style.left = `${cardLeft}px`;
  }

  function scheduleReposition() {
    if (activeIndex < 0) return;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      const step = TOUR_STEPS[activeIndex];
      if (!step) return;
      positionSpotlight(resolveTarget(step));
    });
  }

  function addRestartButton(index) {
    if (index <= 0) return;
    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'tour-secondary-btn';
    restartBtn.textContent = 'Restart';
    restartBtn.addEventListener('click', () => start());
    actionsEl.appendChild(restartBtn);
  }

  function showStep(index) {
    clearStepListener();
    if (index < 0) index = 0;
    if (index >= TOUR_STEPS.length) {
      finish();
      return;
    }

    activeIndex = index;
    const step = TOUR_STEPS[index];

    if (step.view) {
      switchView?.(step.view);
    }
    if (step.mapMode && window.FaciliMapApp?.setMapMode) {
      window.FaciliMapApp.setMapMode(step.mapMode);
    }

    if (step.prepare === 'ensure-map-panel' && window.innerWidth <= 768) {
      const toggle = document.getElementById('sheet-toggle-btn');
      if (toggle && toggle.getAttribute('aria-expanded') === 'false') {
        toggle.click();
      }
    }

    try {
      step.onEnter?.();
    } catch {
      // Never block tour flow on optional helper error
    }

    root.hidden = false;
    badgeEl.textContent = `${step.phase} · ${index + 1} / ${TOUR_STEPS.length}`;
    progressFill.style.width = `${((index + 1) / TOUR_STEPS.length) * 100}%`;
    titleEl.textContent = step.title;
    bodyEl.textContent = step.body;
    actionsEl.innerHTML = '';

    const target = resolveTarget(step);
    if (target && step.id !== 'orbit-3d') {
      target.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    }
    positionSpotlight(target);
    setTimeout(scheduleReposition, 180);

    addRestartButton(index);

    if (step.mode === 'click' && target) {
      const onTargetClick = () => {
        setTimeout(() => showStep(index + 1), 280);
      };
      target.addEventListener('click', onTargetClick, { once: true });
      activeCleanup = () => target.removeEventListener('click', onTargetClick);
    } else if (step.mode === 'enter-search') {
      const advance = () => showStep(index + 1);
      const onKeyDown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          advance();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      activeCleanup = () => window.removeEventListener('keydown', onKeyDown);
      const enterBtn = document.createElement('button');
      enterBtn.type = 'button';
      enterBtn.className = 'tour-primary-btn';
      enterBtn.textContent = 'Press Enter';
      enterBtn.addEventListener('click', advance);
      actionsEl.appendChild(enterBtn);
    } else if (step.mode === '3d-event') {
      const onMessage = (e) => {
        const d = e?.data;
        if (d?.source === 'facilimap-3d' && d?.type === 'tour-3d-event' && d?.event === step.expectedEvent) {
          setTimeout(() => showStep(index + 1), 320);
        }
      };
      window.addEventListener('message', onMessage);
      activeCleanup = () => window.removeEventListener('message', onMessage);
    } else if (step.mode === 'pin-interact' || step.mode === 'swipe' || step.mode === 'next') {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'tour-primary-btn';
      nextBtn.textContent = 'Next';
      nextBtn.addEventListener('click', () => showStep(index + 1));
      actionsEl.appendChild(nextBtn);
    } else if (step.mode === 'finish-queue') {
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'tour-primary-btn';
      doneBtn.textContent = 'Finish Tour';
      doneBtn.addEventListener('click', () => {
        finish();
        switchView?.('map');
      });
      actionsEl.appendChild(doneBtn);
    }
  }

  function start() {
    postTo3D('highlight-control', { control: 'none' });
    switchView?.('map');
    setTimeout(() => showStep(0), 200);
  }

  skipBtn.addEventListener('click', finish);
  window.addEventListener('resize', scheduleReposition);
  window.addEventListener('scroll', scheduleReposition, true);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeIndex >= 0) {
      finish();
    }
  });

  const startBtn = document.getElementById('tour-start-btn');
  if (startBtn) {
    startBtn.addEventListener('click', start);
  }

  const params = new URLSearchParams(window.location.search);
  const forceTour = params.get('tour') === '1';
  if (forceTour || !readDone()) {
    setTimeout(start, 650);
  }

  return { start, finish, showStep, isActive: () => activeIndex >= 0 };
}

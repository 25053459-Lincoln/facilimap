/**
 * Interactive Action-Gated Spotlight Guided Tour for FaciliMap.
 * Uses 4 screen-blocking overlays around the active target so only
 * the highlighted control is clickable during action-gated steps.
 */

const STORAGE_KEY = 'facilimap_tour_done';
const DEMO_EMAIL = 'admin@facilimap.local';
const DEMO_PASS = 'FaciliMapDemo2026!';

export const TOUR_STEPS = [
  {
    id: 'filter-water',
    selector: '#category-chips [data-category="water_dispenser"]',
    title: '1. Filter Facilities',
    body: 'Tap Water Dispenser to filter drinking water spots across FCSIT.',
    mode: 'click',
    prepare: 'ensure-map-panel',
  },
  {
    id: 'switch-3d',
    selector: '.mode-switch-btn[data-map-mode="3d"]',
    title: '2. Switch to 3D Floorplan',
    body: 'Click 3D Floorplan to explore all 6 split-level floors of Blocks A & B.',
    mode: 'click',
  },
  {
    id: 'explore-3d',
    selector: '#map-3d-stage',
    title: '3. Explore the 3D Campus',
    body: 'Drag to orbit the 1:1 FCSIT model, or open 3D Controls to switch floors & routes.',
    mode: 'next',
  },
  {
    id: 'open-report',
    selector: '.desktop-nav [data-view-target="report"]',
    fallbackSelector: '[data-view-target="report"]',
    title: '4. Report an Issue',
    body: 'Click Report Issue to try anonymous pin-based reporting with PDPA 2010 consent.',
    mode: 'click',
  },
  {
    id: 'open-my-reports',
    selector: '.desktop-nav [data-view-target="my-reports"]',
    fallbackSelector: '[data-view-target="my-reports"]',
    title: '5. Track Your Reports',
    body: 'Click My Reports to track submitted tickets anonymously without logging in.',
    mode: 'click',
  },
  {
    id: 'open-admin',
    selector: '.desktop-nav [data-view-target="admin"]',
    fallbackSelector: '[data-view-target="admin"]',
    title: '6. Admin Dashboard',
    body: 'Click Admin Dashboard to preview the administrator verification workflow.',
    mode: 'click',
  },
  {
    id: 'admin-demo',
    selector: '#admin-login-form',
    fallbackSelector: '#view-admin',
    title: '7. Prototype Admin Sign-In',
    body: `Use demo credentials (${DEMO_EMAIL} / ${DEMO_PASS}) or tap Demo Login & Preview to inspect the dashboard.`,
    mode: 'admin-demo',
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
    // Ignore storage errors in restricted contexts
  }
}

export function initGuidedTour({ adminDashboard = null, switchView = null } = {}) {
  if (typeof document === 'undefined') return null;

  let activeIndex = -1;
  let activeCleanup = null;
  let rafId = null;

  // Build 4-quadrant blocker overlay + highlight ring + card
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
    <h3 class="tour-title"></h3>
    <p class="tour-body"></p>
    <div class="tour-actions"></div>
  `;
  root.appendChild(card);
  document.body.appendChild(root);

  const badgeEl = card.querySelector('.tour-step-badge');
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
    activeIndex = -1;
    root.hidden = true;
    markDone();
  }

  function positionSpotlight(target) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 6;

    if (!target || !isVisible(target)) {
      // Dim whole screen softly if target isn't visible
      blockers[0].style.cssText = `top:0;left:0;width:${vw}px;height:${vh}px;`;
      blockers[1].style.cssText = 'width:0;height:0;';
      blockers[2].style.cssText = 'width:0;height:0;';
      blockers[3].style.cssText = 'width:0;height:0;';
      ring.style.display = 'none';
      card.style.top = `${Math.max(16, (vh - 200) / 2)}px`;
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

    // Position card cleanly without clipping viewport
    if (vw <= 640) {
      card.style.top = 'auto';
      card.style.bottom = '16px';
      card.style.left = '12px';
      card.style.right = '12px';
      return;
    }

    card.style.bottom = 'auto';
    card.style.right = 'auto';
    const cardW = Math.min(340, vw - 24);
    const cardH = card.offsetHeight || 168;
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

  function showStep(index) {
    clearStepListener();
    if (index >= TOUR_STEPS.length) {
      finish();
      return;
    }

    activeIndex = index;
    const step = TOUR_STEPS[index];

    if (step.prepare === 'ensure-map-panel' && window.innerWidth <= 768) {
      const panel = document.getElementById('facility-panel');
      const toggle = document.getElementById('sheet-toggle-btn');
      if (panel && toggle && toggle.getAttribute('aria-expanded') === 'false') {
        toggle.click();
      }
    }

    root.hidden = false;
    badgeEl.textContent = `${index + 1} / ${TOUR_STEPS.length}`;
    titleEl.textContent = step.title;
    bodyEl.textContent = step.body;
    actionsEl.innerHTML = '';

    const target = resolveTarget(step);
    positionSpotlight(target);
    setTimeout(scheduleReposition, 180);

    if (step.mode === 'click' && target) {
      const onTargetClick = () => {
        setTimeout(() => showStep(index + 1), 260);
      };
      target.addEventListener('click', onTargetClick, { once: true });
      activeCleanup = () => target.removeEventListener('click', onTargetClick);
    } else if (step.mode === 'next') {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'tour-primary-btn';
      nextBtn.textContent = 'Next';
      nextBtn.addEventListener('click', () => showStep(index + 1));
      actionsEl.appendChild(nextBtn);
    } else if (step.mode === 'admin-demo') {
      const demoBtn = document.createElement('button');
      demoBtn.type = 'button';
      demoBtn.className = 'tour-primary-btn';
      demoBtn.textContent = 'Demo Login & Preview';
      demoBtn.addEventListener('click', async () => {
        const emailInput = document.getElementById('admin-login-email');
        const passInput = document.getElementById('admin-login-password');
        if (emailInput) emailInput.value = DEMO_EMAIL;
        if (passInput) passInput.value = DEMO_PASS;
        if (adminDashboard?.enterDemoPreview) {
          await adminDashboard.enterDemoPreview();
        }
        badgeEl.textContent = 'Done';
        titleEl.textContent = 'Prototype Tour Complete';
        bodyEl.textContent = 'You are viewing the Admin Dashboard in prototype preview mode (no live backend needed).';
        actionsEl.innerHTML = '';
        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'tour-primary-btn';
        doneBtn.textContent = 'Finish Tour';
        doneBtn.addEventListener('click', () => {
          finish();
          switchView?.('map');
        });
        actionsEl.appendChild(doneBtn);
        positionSpotlight(document.getElementById('view-admin'));
      });
      actionsEl.appendChild(demoBtn);
    }
  }

  function start() {
    switchView?.('map');
    setTimeout(() => showStep(0), 180);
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
    setTimeout(start, 600);
  }

  return { start, finish, showStep, isActive: () => activeIndex >= 0 };
}

/**
 * Interactive Action-Gated Spotlight Guided Tour for FaciliMap.
 * Uses 4 screen-blocking overlays around the active target so only
 * the highlighted control is clickable during action-gated steps.
 */

const STORAGE_KEY = 'facilimap_tour_done';
const DEMO_EMAIL = 'admin@facilimap.local';
const DEMO_PASS = 'FaciliMapDemo2026!';
const DEMO_REPORT_DESC = 'Low water pressure at Block A L1 dispenser';

export const TOUR_STEPS = [
  {
    id: 'inspect-facility',
    selector: '#facility-list .facility-card .card-details-link',
    fallbackSelector: '#facility-list .facility-card',
    title: '1. Inspect a Facility',
    body: 'Tap View Details on the first facility card to inspect its hours, status, and verification info.',
    mode: 'click',
    prepare: 'ensure-map-panel',
  },
  {
    id: 'orbit-3d',
    selector: '#map-3d-stage',
    title: '2. Orbit the 3D Campus',
    body: 'Drag or swipe inside the 3D viewport to orbit all 6 split-level floors of FCSIT Blocks A & B.',
    mode: 'orbit',
  },
  {
    id: 'route-3d',
    selector: '#map-3d-stage',
    title: '3. Show a 3D Wayfinding Route',
    body: 'Tap Show Sample Route to highlight a glowing 3D path from the entrance to a facility pin.',
    mode: 'route',
  },
  {
    id: 'report-issue',
    selector: '.desktop-nav [data-view-target="report"]',
    fallbackSelector: '[data-view-target="report"]',
    title: '4. Report an Issue (Auto-Filled)',
    body: 'Click Report Issue — we will pre-fill a demo report with PDPA 2010 consent so you can submit in one tap.',
    mode: 'report-flow',
  },
  {
    id: 'open-my-reports',
    selector: '.desktop-nav [data-view-target="my-reports"]',
    fallbackSelector: '[data-view-target="my-reports"]',
    title: '5. Track in My Reports',
    body: 'Click My Reports to see your newly submitted ticket tracked anonymously as Submitted.',
    mode: 'click',
  },
  {
    id: 'open-admin',
    selector: '.desktop-nav [data-view-target="admin"]',
    fallbackSelector: '[data-view-target="admin"]',
    title: '6. Admin Sign-In (Pre-Filled)',
    body: 'Click Admin Dashboard — demo credentials are already pre-filled so you can sign in with one click.',
    mode: 'admin-signin',
  },
  {
    id: 'resolve-report',
    selector: '[data-admin-tab="queue"]',
    fallbackSelector: '.queue-transition-group .btn',
    title: '7. Solve the Report in Review Queue',
    body: 'Open Review Queue and click Verify or Resolve to watch the report status update live.',
    mode: 'resolve-report',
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

function prefillDemoReport() {
  const select = document.getElementById('report-facility-select');
  if (select && select.options && select.options.length > 1) {
    const waterOpt = Array.from(select.options).find((o) =>
      /water|dispenser/i.test(o.textContent || '')
    );
    select.value = waterOpt ? waterOpt.value : select.options[1].value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const desc = document.getElementById('report-description');
  if (desc) {
    desc.value = DEMO_REPORT_DESC;
    desc.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const pdpa = document.getElementById('report-pdpa-consent');
  if (pdpa) {
    pdpa.checked = true;
    pdpa.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function postShowRouteTo3D() {
  const frame = document.getElementById('floorplan-3d-frame');
  const win = frame?.contentWindow;
  if (!win || typeof win.postMessage !== 'function') return false;
  try {
    win.postMessage({ source: 'facilimap-shell', type: 'show-route' }, '*');
    return true;
  } catch {
    return false;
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

  function showFinishCard() {
    clearStepListener();
    badgeEl.textContent = 'Done';
    titleEl.textContent = 'Prototype Tour Complete';
    bodyEl.textContent = 'You inspected a facility, explored 3D wayfinding, submitted a report, tracked it, and resolved it as an admin.';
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

  function addButton(label, onClick, className = 'tour-primary-btn') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    actionsEl.appendChild(btn);
    return btn;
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
      const onTargetClick = () => setTimeout(() => showStep(index + 1), 260);
      target.addEventListener('click', onTargetClick, { once: true });
      activeCleanup = () => target.removeEventListener('click', onTargetClick);
    } else if (step.mode === 'orbit') {
      const advance = () => showStep(index + 1);
      addButton('Next', advance);
      if (target) {
        const onInteract = () => setTimeout(advance, 500);
        target.addEventListener('pointerdown', onInteract, { once: true });
        target.addEventListener('touchstart', onInteract, { once: true });
        activeCleanup = () => {
          target.removeEventListener('pointerdown', onInteract);
          target.removeEventListener('touchstart', onInteract);
        };
      }
    } else if (step.mode === 'route') {
      addButton('Show Sample Route', () => {
        postShowRouteTo3D();
        bodyEl.textContent = 'Glowing 3D route rendered! Tap Next when ready to report an issue.';
      });
      addButton('Next', () => showStep(index + 1));
    } else if (step.mode === 'report-flow' && target) {
      const onNavClick = () => {
        setTimeout(() => {
          prefillDemoReport();
          const submitBtn = document.getElementById('btn-submit-report');
          bodyEl.textContent = 'Demo report pre-filled with PDPA 2010 consent. Click Submit Issue Report to save it.';
          positionSpotlight(submitBtn);
          if (submitBtn) {
            const onSubmit = () => setTimeout(() => showStep(index + 1), 400);
            submitBtn.addEventListener('click', onSubmit, { once: true });
            activeCleanup = () => submitBtn.removeEventListener('click', onSubmit);
          }
          addButton('Next', () => showStep(index + 1));
        }, 280);
      };
      target.addEventListener('click', onNavClick, { once: true });
      activeCleanup = () => target.removeEventListener('click', onNavClick);
    } else if (step.mode === 'admin-signin' && target) {
      const onAdminClick = () => {
        setTimeout(() => {
          const emailInput = document.getElementById('admin-login-email');
          const passInput = document.getElementById('admin-login-password');
          if (emailInput) emailInput.value = DEMO_EMAIL;
          if (passInput) passInput.value = DEMO_PASS;
          const submitBtn = document.getElementById('admin-login-submit-btn');
          bodyEl.textContent = `Demo credentials (${DEMO_EMAIL}) are pre-filled. Click Sign In to open the dashboard.`;
          positionSpotlight(submitBtn || document.getElementById('admin-login-form'));
          if (submitBtn) {
            const onSignIn = () => setTimeout(() => showStep(index + 1), 450);
            submitBtn.addEventListener('click', onSignIn, { once: true });
            activeCleanup = () => submitBtn.removeEventListener('click', onSignIn);
          }
        }, 280);
      };
      target.addEventListener('click', onAdminClick, { once: true });
      activeCleanup = () => target.removeEventListener('click', onAdminClick);
    } else if (step.mode === 'resolve-report') {
      adminDashboard?.setActiveTab?.('queue');
      setTimeout(() => {
        const queueTab = document.querySelector('[data-admin-tab="queue"]');
        const actionBtn = document.querySelector('.queue-transition-group .btn:not([disabled])');
        const highlight = actionBtn || queueTab;
        if (actionBtn) {
          bodyEl.textContent = 'Click Verify or Resolve on a report to update its status live in the Review Queue.';
          const onAction = () => setTimeout(showFinishCard, 450);
          actionBtn.addEventListener('click', onAction, { once: true });
          activeCleanup = () => actionBtn.removeEventListener('click', onAction);
        }
        positionSpotlight(highlight);
      }, 320);
      addButton('Finish Tour', showFinishCard);
    } else {
      addButton('Next', () => showStep(index + 1));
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

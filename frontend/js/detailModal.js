/**
 * Facility Detail Modal / Mobile Sheet Controller (T26)
 * Displays full T08 FACILITY metadata, T21 report_count summary,
 * T28 last_verified_at badge, coordinate copy, directions, and Report Issue handoff (T36).
 */
import {
  escapeHtml,
  formatStatusLabel,
  getCategoryPinMeta,
  getMarkerAccessibleName,
  getStatusBadgeClass,
} from './pins.js';

export function formatVerificationTimestamp(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) {
    return { text: 'Not yet verified', isVerified: false };
  }
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    const isoLike = new Date(parsed).toISOString().slice(0, 16).replace('T', ' ');
    return { text: `${isoLike} UTC`, isVerified: true };
  }
  return { text: raw, isVerified: true };
}

export function buildDirectionsUrl(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return '';
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function buildReportCountSummary(reportCount) {
  const parsed = Number(reportCount);
  const count = Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
  if (count === 0) {
    return {
      count: 0,
      badgeText: '0 Reports',
      summaryText: 'No issues reported for this facility yet.',
    };
  }
  const noun = count === 1 ? 'report' : 'reports';
  return {
    count,
    badgeText: `${count} ${count === 1 ? 'Report' : 'Reports'}`,
    summaryText: `${count} issue ${noun} recorded in system history.`,
  };
}

async function copyCoordinates(coordText, buttonEl) {
  if (!coordText) return;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(coordText);
      copied = true;
    }
  } catch {
    copied = false;
  }

  if (!copied) {
    try {
      const temp = document.createElement('textarea');
      temp.value = coordText;
      temp.setAttribute('readonly', '');
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      copied = document.execCommand('copy');
      temp.remove();
    } catch {
      copied = false;
    }
  }

  if (buttonEl) {
    const original = buttonEl.textContent;
    buttonEl.textContent = copied ? 'Copied!' : 'Failed';
    window.setTimeout(() => {
      buttonEl.textContent = original;
    }, 1500);
  }
}

export function createFacilityDetailModal({
  modalEl,
  titleEl,
  headerMetaEl,
  bodyEl,
  footerEl,
  closeBtnEl,
  onCenterMap,
  onReportIssue,
  onClose,
}) {
  let currentFacility = null;
  let lastFocusedEl = null;

  function close() {
    if (!modalEl || modalEl.hidden) return;
    modalEl.hidden = true;
    currentFacility = null;
    if (typeof onClose === 'function') {
      onClose();
    }
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
      lastFocusedEl = null;
    }
  }

  function ensureOpen() {
    if (!modalEl) return;
    if (modalEl.hidden) {
      lastFocusedEl = document.activeElement;
      modalEl.hidden = false;
      closeBtnEl?.focus();
    }
  }

  function renderHeaderMeta(facility) {
    if (!headerMetaEl) return;
    if (!facility) {
      headerMetaEl.innerHTML = '';
      return;
    }
    const meta = getCategoryPinMeta(facility.icon_key);
    const statusText = formatStatusLabel(facility.status);
    const statusClass = getStatusBadgeClass(facility.status);
    headerMetaEl.innerHTML = `
      <span class="detail-icon-badge" style="background:${meta.color};" aria-hidden="true">${meta.svg}</span>
      <span class="detail-id-pill">#${escapeHtml(facility.facility_id)}</span>
      <span class="cat-pill" style="background:${meta.bgTint};border-color:${meta.borderTint};color:${meta.textColor};">
        ${escapeHtml(facility.category_name || meta.label)} &middot; ${escapeHtml(meta.icon_key)}
      </span>
      <span class="state-pill ${statusClass}">${escapeHtml(statusText)}</span>
    `;
  }

  function renderFooter(facility, { directionsUrl = '' } = {}) {
    if (!footerEl) return;
    if (!facility) {
      footerEl.innerHTML = `
        <button type="button" class="btn btn-secondary modal-back-btn">&larr; Back to Map</button>
      `;
      footerEl.querySelector('.modal-back-btn')?.addEventListener('click', close);
      return;
    }

    footerEl.innerHTML = `
      <div class="modal-footer-secondary">
        <button type="button" class="btn btn-secondary modal-back-btn">&larr; Back to Map</button>
        <button type="button" class="btn btn-secondary modal-center-btn">&odot; Center Map</button>
        ${
          directionsUrl
            ? `<a class="btn btn-secondary modal-directions-link" href="${escapeHtml(directionsUrl)}" target="_blank" rel="noopener noreferrer">Directions &#8599;</a>`
            : ''
        }
      </div>
      <button type="button" class="btn btn-primary modal-report-btn">&#9873; Report an Issue with this Facility</button>
    `;

    footerEl.querySelector('.modal-back-btn')?.addEventListener('click', close);
    footerEl.querySelector('.modal-center-btn')?.addEventListener('click', () => {
      const target = currentFacility;
      close();
      if (target && typeof onCenterMap === 'function') {
        onCenterMap(target);
      }
    });
    footerEl.querySelector('.modal-report-btn')?.addEventListener('click', () => {
      const target = currentFacility;
      close();
      if (target && typeof onReportIssue === 'function') {
        onReportIssue(target);
      }
    });
  }

  function openLoading(previewFacility = null, facilityId = '') {
    currentFacility = previewFacility;
    ensureOpen();

    if (titleEl) {
      titleEl.textContent = previewFacility
        ? getMarkerAccessibleName(previewFacility)
        : `Loading Facility #${facilityId}...`;
    }
    renderHeaderMeta(previewFacility);

    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="detail-loading-banner" role="status" aria-live="polite">
          <span class="spinner-ring" aria-hidden="true"></span>
          <span>Fetching latest facility details &amp; verification status...</span>
        </div>
      `;
    }
    renderFooter(previewFacility, {
      directionsUrl: previewFacility
        ? buildDirectionsUrl(previewFacility.latitude, previewFacility.longitude)
        : '',
    });
  }

  function render(facility, { notice = '' } = {}) {
    currentFacility = facility;
    ensureOpen();

    const name = getMarkerAccessibleName(facility);
    const hasCoords =
      Number.isFinite(Number(facility.latitude)) && Number.isFinite(Number(facility.longitude));
    const coordText = hasCoords
      ? `${Number(facility.latitude).toFixed(5)}, ${Number(facility.longitude).toFixed(5)}`
      : 'Unavailable';
    const directionsUrl = buildDirectionsUrl(facility.latitude, facility.longitude);
    const verification = formatVerificationTimestamp(facility.last_verified_at);
    const reportSummary = buildReportCountSummary(facility.report_count);

    if (titleEl) {
      titleEl.textContent = name;
    }
    renderHeaderMeta(facility);

    if (bodyEl) {
      bodyEl.innerHTML = `
        ${notice ? `<div class="detail-notice-banner">${escapeHtml(notice)}</div>` : ''}
        <div class="detail-grid">
          <section class="detail-card" aria-label="Location and Access">
            <h3 class="detail-section-title">Location &amp; Access</h3>
            <dl class="detail-dl">
              <div class="detail-row">
                <dt>Building</dt>
                <dd>${escapeHtml(facility.building || 'FCSIT Campus')}</dd>
              </div>
              <div class="detail-row">
                <dt>Floor</dt>
                <dd>${escapeHtml(facility.floor || 'Ground')}</dd>
              </div>
              <div class="detail-row">
                <dt>Opening Hours</dt>
                <dd>${escapeHtml(facility.opening_hours || '07:00 – 22:00')}</dd>
              </div>
              <div class="detail-row">
                <dt>Coordinates</dt>
                <dd class="detail-coords-dd">
                  <code>${escapeHtml(coordText)}</code>
                  ${
                    hasCoords
                      ? `<button type="button" class="btn btn-secondary btn-xs detail-copy-btn">Copy</button>`
                      : ''
                  }
                </dd>
              </div>
            </dl>
          </section>

          <section class="detail-side-stack">
            <div class="verification-card ${verification.isVerified ? 'is-verified' : 'is-unverified'}">
              <div class="verification-heading">
                <span aria-hidden="true">${verification.isVerified ? '&#10003;' : '&#9675;'}</span>
                <span>${verification.isVerified ? 'Verified Facility Record' : 'Verification Pending'}</span>
              </div>
              <div class="verification-time">Last Verified: ${escapeHtml(verification.text)}</div>
              <div class="verification-hint">Timestamp synced with database field <code>last_verified_at</code>.</div>
            </div>

            <div class="report-summary-card">
              <div class="report-summary-head">
                <span class="detail-section-title" style="margin:0;">Issue Reports</span>
                <span class="report-count-pill">${escapeHtml(reportSummary.badgeText)}</span>
              </div>
              <p class="report-summary-text">${escapeHtml(reportSummary.summaryText)}</p>
            </div>
          </section>
        </div>
      `;

      const copyBtn = bodyEl.querySelector('.detail-copy-btn');
      if (copyBtn && hasCoords) {
        copyBtn.addEventListener('click', () => copyCoordinates(coordText, copyBtn));
      }
    }

    renderFooter(facility, { directionsUrl });
  }

  function renderError(message) {
    currentFacility = null;
    ensureOpen();
    if (titleEl) {
      titleEl.textContent = 'Facility Unavailable';
    }
    renderHeaderMeta(null);
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="detail-error-card" role="alert">
          <p class="detail-error-title">${escapeHtml(message || 'Could not load facility details.')}</p>
          <p class="detail-error-desc">Return to the FCSIT map to select an available facility marker.</p>
        </div>
      `;
    }
    renderFooter(null);
  }

  if (closeBtnEl) {
    closeBtnEl.addEventListener('click', close);
  }
  if (modalEl) {
    modalEl.addEventListener('click', (event) => {
      if (event.target === modalEl) {
        close();
      }
    });
  }

  return {
    openLoading,
    render,
    renderError,
    close,
    getCurrentFacility: () => currentFacility,
  };
}

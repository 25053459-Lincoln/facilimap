/**
 * FaciliMap Admin Review Queue UI Controller (T39)
 * Implements XSS-safe report cards, JWT authenticated Blob photo preview (+ revokeObjectURL),
 * and server-aligned Verify / Resolve / Reject transitions (`ISSUE_REPORT` & `ADMIN_REVIEW_LOG`).
 */
import {
  fetchAdminReportPhotoBlob,
  fetchAdminReports,
  isAllowedReportTransition,
  updateAdminReportStatus,
} from './api.js';
import { formatVerificationTimestamp } from './detailModal.js';
import { escapeHtml } from './pins.js';
import { isNetworkError, loadDemoReports, updateDemoReportStatus } from './demoStore.js';

export function normalizeReportStatus(status) {
  const clean = String(status ?? '').trim().toLowerCase();
  if (clean === 'in_review') return 'in_review';
  if (clean === 'resolved') return 'resolved';
  if (clean === 'rejected') return 'rejected';
  return 'pending';
}

export function formatReportStatusLabel(status) {
  const normalized = normalizeReportStatus(status);
  if (normalized === 'in_review') return 'In Review';
  if (normalized === 'resolved') return 'Resolved';
  if (normalized === 'rejected') return 'Rejected';
  return 'Pending';
}

export function getReportStatusBadgeClass(status) {
  const normalized = normalizeReportStatus(status);
  if (normalized === 'in_review') return 'report-status-in-review';
  if (normalized === 'resolved') return 'report-status-resolved';
  if (normalized === 'rejected') return 'report-status-rejected';
  return 'report-status-pending';
}

export function getAllowedReportActions(status) {
  const normalized = normalizeReportStatus(status);
  const actions = [];

  if (isAllowedReportTransition(normalized, 'in_review')) {
    actions.push({ nextStatus: 'in_review', label: 'Verify', tone: 'secondary' });
  }
  if (isAllowedReportTransition(normalized, 'resolved')) {
    actions.push({ nextStatus: 'resolved', label: 'Resolve', tone: 'primary' });
  }
  if (isAllowedReportTransition(normalized, 'rejected')) {
    actions.push({ nextStatus: 'rejected', label: 'Reject', tone: 'danger' });
  }

  return actions;
}

export function computeQueueCounts(reports = []) {
  const counts = {
    total: 0,
    pending: 0,
    in_review: 0,
    resolved: 0,
    rejected: 0,
  };

  if (!Array.isArray(reports)) return counts;

  reports.forEach((item) => {
    counts.total += 1;
    const status = normalizeReportStatus(item?.status);
    counts[status] += 1;
  });

  return counts;
}

export function filterReviewQueueReports(reports = [], { q = '', status = 'all' } = {}) {
  if (!Array.isArray(reports)) return [];

  const cleanQ = String(q ?? '').trim().toLowerCase();
  const cleanStatus = String(status ?? 'all').trim().toLowerCase();

  return reports.filter((item) => {
    if (cleanStatus && cleanStatus !== 'all') {
      if (normalizeReportStatus(item?.status) !== normalizeReportStatus(cleanStatus)) {
        return false;
      }
    }

    if (!cleanQ) return true;

    const haystack = [
      item?.report_id,
      item?.facility_id,
      item?.facility_name,
      item?.description,
      item?.reporter_user_id,
      item?.building,
      item?.floor,
    ]
      .filter((val) => val !== null && val !== undefined && String(val).trim() !== '')
      .join(' ')
      .toLowerCase();

    return haystack.includes(cleanQ);
  });
}

function setFeedback(el, message = '', tone = 'info') {
  if (!el) return;
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    el.className = 'admin-feedback-banner';
    return;
  }
  el.textContent = message;
  el.className = `admin-feedback-banner is-${tone}`;
  el.hidden = false;
}

function formatAuditEntry(log) {
  const who = escapeHtml(log?.admin_user_id || 'admin');
  const from = escapeHtml(formatReportStatusLabel(log?.previous_status));
  const to = escapeHtml(formatReportStatusLabel(log?.new_status));
  const when = escapeHtml(formatVerificationTimestamp(log?.reviewed_at).text);
  return `<li><code>${who}</code>: ${from} &rarr; <strong>${to}</strong> (${when})</li>`;
}

/**
 * Create the Admin Review Queue controller (T39).
 * @param {object} options
 * @returns {object}
 */
export function createAdminReviewQueue({
  els = {},
  apiBaseUrl = 'http://localhost:3000/api',
  getAccessToken = () => '',
  onUnauthorized = null,
  urlApi = globalThis.URL,
  onStatusUpdated = null,
} = {}) {
  const queueState = {
    reports: [],
    isLoading: false,
    filters: {
      q: '',
      status: 'all',
    },
    busyReportIds: new Set(),
    activePhotoObjectUrl: null,
    photoAbortController: null,
  };

  function revokePhotoPreviewUrl() {
    if (queueState.activePhotoObjectUrl && typeof urlApi?.revokeObjectURL === 'function') {
      urlApi.revokeObjectURL(queueState.activePhotoObjectUrl);
    }
    queueState.activePhotoObjectUrl = null;
    if (els.photoImg) {
      els.photoImg.hidden = true;
      els.photoImg.removeAttribute?.('src');
    }
  }

  function closePhotoPreview() {
    queueState.photoAbortController?.abort();
    queueState.photoAbortController = null;
    revokePhotoPreviewUrl();
    if (els.photoLoading) els.photoLoading.hidden = true;
    setFeedback(els.photoError, '');
    if (els.photoCaption) els.photoCaption.textContent = '';
    if (els.photoModal) els.photoModal.hidden = true;
  }

  function updateCountsAndBadge() {
    const counts = computeQueueCounts(queueState.reports);
    if (els.countPending) els.countPending.textContent = String(counts.pending);
    if (els.countInReview) els.countInReview.textContent = String(counts.in_review);
    if (els.countResolved) els.countResolved.textContent = String(counts.resolved);
    if (els.countRejected) els.countRejected.textContent = String(counts.rejected);

    if (els.tabBadge) {
      els.tabBadge.textContent = String(counts.pending);
      els.tabBadge.hidden = counts.pending === 0;
    }
  }

  function renderQueue() {
    updateCountsAndBadge();
    if (!els.listEl) return;

    const visible = filterReviewQueueReports(queueState.reports, queueState.filters);
    if (visible.length === 0) {
      els.listEl.innerHTML = '';
      if (els.emptyEl) els.emptyEl.hidden = false;
      return;
    }

    if (els.emptyEl) els.emptyEl.hidden = true;

    els.listEl.innerHTML = visible
      .map((report) => {
        const status = normalizeReportStatus(report.status);
        const statusLabel = formatReportStatusLabel(status);
        const statusClass = getReportStatusBadgeClass(status);
        const created = formatVerificationTimestamp(report.created_at).text;
        const facilityTitle = report.facility_id
          ? `#${escapeHtml(report.facility_id)}${report.facility_name ? ` · ${escapeHtml(report.facility_name)}` : ''}`
          : 'General FCSIT Area';
        const coordsText =
          Number.isFinite(Number(report.latitude)) && Number.isFinite(Number(report.longitude))
            ? `${Number(report.latitude).toFixed(5)}, ${Number(report.longitude).toFixed(5)}`
            : 'Coordinates unavailable';
        const hasPhoto = Boolean(report.photo_ref || report.has_photo);
        const isBusy = queueState.busyReportIds.has(String(report.report_id));
        const actions = getAllowedReportActions(status);
        const reviewLogs = Array.isArray(report.review_logs) ? report.review_logs : [];

        return `
          <article class="queue-card" data-report-id="${escapeHtml(report.report_id)}">
            <header class="queue-card-header">
              <div class="queue-card-title-row">
                <span class="detail-id-pill">Report #${escapeHtml(report.report_id)}</span>
                <span class="queue-facility-tag">${facilityTitle}</span>
                <span class="state-pill ${statusClass}">${escapeHtml(statusLabel)}</span>
              </div>
              <span class="queue-timestamp">${escapeHtml(created)}</span>
            </header>

            <p class="queue-card-desc">${escapeHtml(report.description)}</p>

            <div class="queue-card-meta">
              <span>Reporter: <code>${escapeHtml(report.reporter_user_id || 'anonymous')}</code></span>
              <span>GPS: <code>${escapeHtml(coordsText)}</code></span>
              ${
                report.photo_ref
                  ? `<span>Photo Ref: <code>${escapeHtml(report.photo_ref)}</code></span>`
                  : ''
              }
            </div>

            ${
              reviewLogs.length > 0
                ? `<ul class="queue-audit-list" aria-label="Review audit log">${reviewLogs
                    .map(formatAuditEntry)
                    .join('')}</ul>`
                : ''
            }

            <footer class="queue-card-actions">
              ${
                hasPhoto
                  ? `<button
                      type="button"
                      class="btn btn-secondary btn-xs"
                      data-queue-action="photo"
                      data-report-id="${escapeHtml(report.report_id)}"
                    >
                      Preview Photo
                    </button>`
                  : '<span class="queue-no-photo">No photo attached</span>'
              }
              <div class="queue-transition-group">
                ${
                  actions.length > 0
                    ? actions
                        .map((act) => {
                          const btnToneClass =
                            act.tone === 'primary'
                              ? 'btn-primary'
                              : act.tone === 'danger'
                                ? 'btn-danger'
                                : 'btn-secondary';
                          return `
                            <button
                              type="button"
                              class="btn ${btnToneClass} btn-xs"
                              data-queue-action="transition"
                              data-report-id="${escapeHtml(report.report_id)}"
                              data-next-status="${escapeHtml(act.nextStatus)}"
                              ${isBusy ? 'disabled' : ''}
                            >
                              ${escapeHtml(act.label)}
                            </button>
                          `;
                        })
                        .join('')
                    : `<span class="queue-finalized-note">Finalized (${escapeHtml(statusLabel)})</span>`
                }
              </div>
            </footer>
          </article>
        `;
      })
      .join('');
  }

  async function loadReports() {
    const token = getAccessToken();
    if (!token) {
      queueState.reports = [];
      renderQueue();
      return [];
    }

    if (token === 'demo-preview') {
      queueState.reports = loadDemoReports();
      renderQueue();
      return queueState.reports;
    }

    queueState.isLoading = true;
    setFeedback(els.feedbackBanner, '');

    try {
      const records = await fetchAdminReports({ baseUrl: apiBaseUrl, token });
      queueState.reports = records;
      renderQueue();
      return records;
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        closePhotoPreview();
        onUnauthorized?.();
        return [];
      }
      if (isNetworkError(error)) {
        queueState.reports = loadDemoReports();
        renderQueue();
        setFeedback(
          els.feedbackBanner,
          'Prototype preview mode — showing demo review queue reports.',
          'warning'
        );
        return queueState.reports;
      }
      queueState.reports = [];
      renderQueue();
      setFeedback(
        els.feedbackBanner,
        error?.message ||
          'Review Queue backend endpoint (/api/admin/reports) is currently unavailable.',
        'warning'
      );
      return [];
    } finally {
      queueState.isLoading = false;
    }
  }

  async function openPhotoPreview(report) {
    if (!report || !els.photoModal) return;
    const token = getAccessToken();
    if (!token) {
      onUnauthorized?.();
      return;
    }

    queueState.photoAbortController?.abort();
    const controller = new AbortController();
    queueState.photoAbortController = controller;
    revokePhotoPreviewUrl();

    if (els.photoTitle) {
      els.photoTitle.textContent = `Report #${report.report_id} Photo Evidence`;
    }
    if (els.photoCaption) {
      els.photoCaption.textContent = report.description || '';
    }
    setFeedback(els.photoError, '');
    if (els.photoLoading) els.photoLoading.hidden = false;
    els.photoModal.hidden = false;

    try {
      const blob = await fetchAdminReportPhotoBlob({
        baseUrl: apiBaseUrl,
        token,
        reportId: report.report_id,
        signal: controller.signal,
      });

      if (queueState.photoAbortController !== controller) return;

      if (typeof urlApi?.createObjectURL === 'function') {
        const objectUrl = urlApi.createObjectURL(blob);
        queueState.activePhotoObjectUrl = objectUrl;
        if (els.photoImg) {
          els.photoImg.src = objectUrl;
          els.photoImg.hidden = false;
        }
      }
    } catch (error) {
      if (error?.name === 'AbortError' || queueState.photoAbortController !== controller) {
        return;
      }
      if (error?.status === 401 || error?.status === 403) {
        closePhotoPreview();
        onUnauthorized?.();
        return;
      }
      setFeedback(
        els.photoError,
        error?.message || 'Unable to load authenticated photo attachment.',
        'error'
      );
    } finally {
      if (queueState.photoAbortController === controller) {
        queueState.photoAbortController = null;
        if (els.photoLoading) els.photoLoading.hidden = true;
      }
    }
  }

  async function transitionReport(reportId, nextStatus) {
    const token = getAccessToken();
    if (!token) {
      onUnauthorized?.();
      return null;
    }

    const key = String(reportId);
    const currentReport = queueState.reports.find((item) => String(item.report_id) === key);
    if (!currentReport || queueState.busyReportIds.has(key)) {
      return null;
    }

    const currentStatus = normalizeReportStatus(currentReport.status);
    if (!isAllowedReportTransition(currentStatus, nextStatus)) {
      setFeedback(
        els.feedbackBanner,
        `Cannot transition report #${key} from ${formatReportStatusLabel(currentStatus)} to ${formatReportStatusLabel(nextStatus)}.`,
        'warning'
      );
      return null;
    }

    if (token === 'demo-preview') {
      const updated = updateDemoReportStatus(reportId, nextStatus, 'demo-admin');
      if (updated) {
        queueState.reports = queueState.reports.map((item) =>
          String(item.report_id) === key ? updated : item
        );
        renderQueue();
        setFeedback(
          els.feedbackBanner,
          `Report #${key} updated to ${formatReportStatusLabel(nextStatus)} (prototype preview).`,
          'success'
        );
        await onStatusUpdated?.(updated);
      }
      return updated;
    }

    queueState.busyReportIds.add(key);
    setFeedback(els.feedbackBanner, '');
    renderQueue();

    try {
      const updated = await updateAdminReportStatus({
        baseUrl: apiBaseUrl,
        token,
        reportId,
        status: nextStatus,
      });

      queueState.reports = queueState.reports.map((item) =>
        String(item.report_id) === key ? { ...item, ...updated } : item
      );
      renderQueue();
      setFeedback(
        els.feedbackBanner,
        `Report #${key} updated to ${formatReportStatusLabel(updated.status ?? nextStatus)}.`,
        'success'
      );
      await onStatusUpdated?.(updated);
      return updated;
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        closePhotoPreview();
        onUnauthorized?.();
        return null;
      }
      setFeedback(
        els.feedbackBanner,
        error?.message || `Failed to update report #${key}.`,
        'error'
      );
      return null;
    } finally {
      queueState.busyReportIds.delete(key);
      renderQueue();
    }
  }

  function reset() {
    closePhotoPreview();
    queueState.reports = [];
    queueState.busyReportIds.clear();
    setFeedback(els.feedbackBanner, '');
    renderQueue();
  }

  function findReport(reportId) {
    return (
      queueState.reports.find((item) => String(item.report_id) === String(reportId)) ?? null
    );
  }

  els.searchInput?.addEventListener?.('input', (event) => {
    queueState.filters.q = event.target?.value ?? '';
    renderQueue();
  });

  els.statusFilter?.addEventListener?.('change', (event) => {
    queueState.filters.status = event.target?.value || 'all';
    renderQueue();
  });

  els.refreshBtn?.addEventListener?.('click', () => loadReports());
  els.photoCloseBtn?.addEventListener?.('click', () => closePhotoPreview());
  els.photoDoneBtn?.addEventListener?.('click', () => closePhotoPreview());
  els.photoModal?.addEventListener?.('click', (event) => {
    if (event.target === els.photoModal) {
      closePhotoPreview();
    }
  });

  els.listEl?.addEventListener?.('click', (event) => {
    const btn = event.target?.closest?.('[data-queue-action]');
    if (!btn) return;
    const action = btn.dataset?.queueAction;
    const reportId = btn.dataset?.reportId;
    if (action === 'photo') {
      const target = findReport(reportId);
      if (target) openPhotoPreview(target);
    } else if (action === 'transition') {
      const nextStatus = btn.dataset?.nextStatus;
      if (reportId && nextStatus) {
        transitionReport(reportId, nextStatus);
      }
    }
  });

  renderQueue();

  return {
    loadReports,
    renderQueue,
    openPhotoPreview,
    closePhotoPreview,
    transitionReport,
    reset,
    isPhotoModalOpen: () => Boolean(els.photoModal && !els.photoModal.hidden),
    destroy: () => closePhotoPreview(),
    getState: () => ({
      reportCount: queueState.reports.length,
      counts: computeQueueCounts(queueState.reports),
      hasActivePhotoUrl: Boolean(queueState.activePhotoObjectUrl),
      filters: { ...queueState.filters },
    }),
  };
}

import { fetchMyReportPhoto, fetchMyReports } from './api.js';
import { formatVerificationTimestamp } from './detailModal.js';
import { formatReportStatusLabel, getReportStatusBadgeClass } from './reviewQueue.js';
import { isNetworkError, loadDemoReports } from './demoStore.js';

const REVIEW_STAGES = [
  ['pending', 'Submitted'],
  ['in_review', 'In Review'],
  ['resolved', 'Resolved'],
];

function textElement(tag, text, className = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
}

function buildReviewProgress(status) {
  const stage = REVIEW_STAGES.findIndex(([value]) => value === status);
  if (stage === -1) return null;

  const progress = textElement('ol', '', 'my-report-progress');
  progress.setAttribute('aria-label', 'Review progress');
  REVIEW_STAGES.forEach(([, label], index) => {
    const step = textElement('li', label);
    if (index === stage) step.setAttribute('aria-current', 'step');
    progress.append(step);
  });
  return progress;
}

function appendPhoto(item, reportId, loadPhoto) {
  const button = textElement('button', 'View photo', 'btn btn-secondary btn-xs');
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  const preview = document.createElement('div');
  preview.className = 'my-report-photo';
  preview.id = `my-report-photo-${reportId}`;
  preview.hidden = true;
  button.setAttribute('aria-controls', preview.id);

  const feedback = textElement('p', '', 'admin-subtitle');
  feedback.setAttribute('role', 'status');
  const image = document.createElement('img');
  image.alt = `Attached photo for report #${reportId}`;
  image.hidden = true;
  preview.append(feedback, image);
  item.append(button, preview);

  let request = null;
  let objectUrl = null;

  function closePhoto() {
    request?.abort();
    request = null;
    image.removeAttribute('src');
    image.hidden = true;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    preview.hidden = true;
    feedback.textContent = '';
    button.textContent = 'View photo';
    button.setAttribute('aria-expanded', 'false');
  }

  button.addEventListener('click', async () => {
    if (!preview.hidden) {
      closePhoto();
      return;
    }

    const controller = new AbortController();
    request = controller;
    preview.hidden = false;
    feedback.textContent = 'Loading photo…';
    button.textContent = 'Close photo';
    button.setAttribute('aria-expanded', 'true');
    try {
      const photo = await loadPhoto(reportId, controller.signal);
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(photo);
      image.src = objectUrl;
      image.hidden = false;
      feedback.textContent = '';
    } catch {
      if (!controller.signal.aborted) {
        feedback.textContent = 'Could not load the photo. Close it and try again.';
      }
    }
  });

  return closePhoto;
}

export function createMyReports({ els, apiBaseUrl, getReporterToken }) {
  let reports = [];
  let activeRequest = null;
  let photoCleanups = [];

  function clearList() {
    photoCleanups.forEach((close) => close());
    photoCleanups = [];
    els.list.replaceChildren();
  }

  function showFeedback(text, error = false) {
    els.feedback.textContent = text;
    els.feedback.hidden = !text;
    els.feedback.classList.toggle('is-error', error);
  }

  function render() {
    clearList();
    const filter = els.filter.value;
    const matches = reports.filter((report) => filter === 'all' || report.status === filter);
    if (!matches.length) {
      showFeedback(reports.length ? 'No reports match this status.' : 'No reports have been submitted from this browser.');
      return;
    }
    showFeedback('');

    for (const report of matches) {
      const item = textElement('li', '', 'report-card my-report');
      const header = textElement('div', '', 'my-report-heading');
      header.append(
        textElement('h2', `Report #${report.report_id}`),
        textElement('span', formatReportStatusLabel(report.status), `state-pill ${getReportStatusBadgeClass(report.status)}`),
      );
      const location = report.facility_name || report.custom_location || 'General FCSIT Area';
      const submitted = formatVerificationTimestamp(report.created_at);
      item.append(header, textElement('p', location, 'my-report-location'));
      if (submitted.isVerified) {
        const date = textElement('time', submitted.text, 'admin-subtitle');
        date.dateTime = report.created_at;
        item.append(date);
      }
      item.append(textElement('p', report.description, 'my-report-description'));
      const progress = buildReviewProgress(report.status);
      if (progress) item.append(progress);
      if (report.has_photo) {
        photoCleanups.push(appendPhoto(item, report.report_id, (reportId, signal) => fetchMyReportPhoto({
          baseUrl: apiBaseUrl,
          reporterToken: getReporterToken(),
          reportId,
          signal,
        })));
      }
      els.list.append(item);
    }
  }

  function deactivate() {
    activeRequest?.abort();
    activeRequest = null;
    reports = [];
    clearList();
  }

  async function load() {
    deactivate();
    const request = new AbortController();
    activeRequest = request;
    els.filter.disabled = true;
    els.refresh.disabled = true;
    showFeedback('Loading your reports…');

    try {
      const result = await fetchMyReports({
        baseUrl: apiBaseUrl,
        reporterToken: getReporterToken(),
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      reports = result;
      els.filter.disabled = reports.length === 0;
      render();
    } catch (error) {
      if (!request.signal.aborted) {
        if (isNetworkError(error)) {
          reports = loadDemoReports();
          els.filter.disabled = reports.length === 0;
          render();
          return;
        }
        showFeedback('Could not load your reports. Select Refresh reports to try again.', true);
      }
    } finally {
      if (activeRequest === request) {
        activeRequest = null;
        els.refresh.disabled = false;
      }
    }
  }

  els.filter.addEventListener('change', render);
  els.refresh.addEventListener('click', load);
  return { load, deactivate };
}

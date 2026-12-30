/**
 * FaciliMap Issue Report Form & PDPA 2010 Controller (T36)
 * Provides LAN HTTP-safe UUID v4 anonymous reporter identity, photo upload preview,
 * coordinate management (with T37 draggable-pin integration hook), and PDPA consent enforcement.
 */
import {
  MAX_REPORT_DESCRIPTION_LENGTH,
  submitIssueReport,
  validateReportPhoto,
} from './api.js';
import { escapeHtml, getMarkerAccessibleName } from './pins.js';
import { addDemoReport, isNetworkError } from './demoStore.js';
import {
  loadReportedPinDraft,
  normalizeReportedCoords,
  saveReportedPinDraft,
} from './reportPin.js';

export const REPORTER_TOKEN_STORAGE_KEY = 'facilimap_reporter_token_v1';
export const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function formatUuidFromBytes(bytes) {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Generate an RFC 4122 UUID v4 using crypto.randomUUID when available,
 * falling back to crypto.getRandomValues (safe on non-HTTPS LAN HTTP origins).
 * @param {Crypto | undefined} cryptoObj
 * @returns {string}
 */
export function generateUuidV4(cryptoObj = globalThis.crypto) {
  if (typeof cryptoObj?.randomUUID === 'function') {
    return cryptoObj.randomUUID().toLowerCase();
  }

  if (typeof cryptoObj?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return formatUuidFromBytes(bytes);
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Retrieve an existing reporter UUID v4 from storage or generate and persist a new one.
 * @param {Storage | undefined} storage
 * @param {Crypto | undefined} cryptoObj
 * @returns {string}
 */
export function getOrCreateReporterToken(
  storage = globalThis.localStorage,
  cryptoObj = globalThis.crypto
) {
  try {
    const existing = storage?.getItem?.(REPORTER_TOKEN_STORAGE_KEY);
    if (typeof existing === 'string' && UUID_V4_REGEX.test(existing.trim())) {
      return existing.trim().toLowerCase();
    }
  } catch {
    // Ignore storage read restrictions.
  }

  const token = generateUuidV4(cryptoObj);

  try {
    storage?.setItem?.(REPORTER_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or private-mode failures.
  }

  return token;
}

export function maskReporterToken(token) {
  const clean = String(token ?? '').trim();
  if (clean.length <= 12) return clean || 'anonymous';
  return `${clean.slice(0, 8)}…${clean.slice(-4)}`;
}

export function formatPhotoSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  if (num < 1024) return `${num} B`;
  const kb = num / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function setBanner(el, message = '', tone = 'info') {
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

/**
 * Create the Issue Report form controller (T36).
 * @param {object} options
 * @returns {object}
 */
export function createReportFormController({
  els = {},
  apiBaseUrl = 'http://localhost:3000/api',
  getFacilities = () => [],
  defaultCenter = [3.1282, 101.6506],
  storage = globalThis.localStorage,
  cryptoObj = globalThis.crypto,
  urlApi = globalThis.URL,
  geolocation = globalThis.navigator?.geolocation ?? null,
  onReportSubmitted = null,
  onCoordinatesChange = null,
  onRequestMainMapPick = null,
} = {}) {
  const reporterToken = getOrCreateReporterToken(storage, cryptoObj);

  const reportState = {
    reporterToken,
    selectedPhoto: null,
    photoObjectUrl: null,
    hasPhotoError: false,
    isSubmitting: false,
    receipts: [],
  };

  function revokeActivePhotoUrl() {
    if (reportState.photoObjectUrl && typeof urlApi?.revokeObjectURL === 'function') {
      urlApi.revokeObjectURL(reportState.photoObjectUrl);
    }
    reportState.photoObjectUrl = null;
  }

  function renderTokenBadge() {
    if (!els.tokenBadge) return;
    els.tokenBadge.textContent = `Token ${maskReporterToken(reportState.reporterToken)}`;
    els.tokenBadge.title = reportState.reporterToken;
  }

  function syncLocationField() {
    const general = !String(els.facilitySelect?.value ?? '').trim();
    if (els.locationField) els.locationField.hidden = !general;
    if (els.customLocationInput) els.customLocationInput.required = general;
    updateSubmitState();
  }

  function syncFacilityOptions() {
    const selectEl = els.facilitySelect;
    if (!selectEl || selectEl.options === undefined) return;

    const currentValue = String(selectEl.value ?? '');
    const facilities = Array.isArray(getFacilities()) ? [...getFacilities()] : [];
    facilities.sort((a, b) => Number(a.facility_id) - Number(b.facility_id));

    selectEl.innerHTML = [
      '<option value="">General FCSIT Area (No specific facility)</option>',
      ...facilities.map((item) => {
        const label = `#${item.facility_id} · ${getMarkerAccessibleName(item)}${
          item.building ? ` (${item.building})` : ''
        }`;
        return `<option value="${escapeHtml(item.facility_id)}">${escapeHtml(label)}</option>`;
      }),
    ].join('');

    if (
      currentValue &&
      Array.from(selectEl.options).some((opt) => String(opt.value) === currentValue)
    ) {
      selectEl.value = currentValue;
    }
    syncLocationField();
  }

  function getCoordinates() {
    return normalizeReportedCoords(els.latInput?.value, els.lngInput?.value, defaultCenter);
  }

  function setCoordinates(lat, lng, sourceLabel = '', { silentCallback = false } = {}) {
    const numLat = Number(lat);
    const numLng = Number(lng);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return false;

    const normalized = normalizeReportedCoords(numLat, numLng, defaultCenter);
    if (els.latInput) els.latInput.value = normalized.reported_lat.toFixed(5);
    if (els.lngInput) els.lngInput.value = normalized.reported_lng.toFixed(5);
    if (els.pinCoordHint) {
      els.pinCoordHint.textContent = sourceLabel
        ? `${normalized.reported_lat.toFixed(5)}, ${normalized.reported_lng.toFixed(5)} (${sourceLabel})`
        : `${normalized.reported_lat.toFixed(5)}, ${normalized.reported_lng.toFixed(5)}`;
    }
    saveReportedPinDraft(storage, {
      reported_lat: normalized.reported_lat,
      reported_lng: normalized.reported_lng,
      source: sourceLabel,
    });
    updateSubmitState();
    if (!silentCallback) {
      onCoordinatesChange?.(normalized, sourceLabel);
    }
    return true;
  }

  function prefillFacility(facility) {
    if (!facility) return;
    syncFacilityOptions();

    if (els.facilitySelect && facility.facility_id != null) {
      els.facilitySelect.value = String(facility.facility_id);
      syncLocationField();
    }

    const lat = Number(facility.latitude);
    const lng = Number(facility.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setCoordinates(lat, lng, `Pre-filled #${facility.facility_id}`);
    } else {
      updateSubmitState();
    }
  }

  function clearPhoto() {
    revokeActivePhotoUrl();
    reportState.selectedPhoto = null;
    reportState.hasPhotoError = false;
    if (els.photoError) {
      els.photoError.hidden = true;
      els.photoError.textContent = '';
    }
    if (els.photoInput) {
      els.photoInput.value = '';
    }
    if (els.photoPreviewImg) {
      els.photoPreviewImg.removeAttribute?.('src');
    }
    if (els.photoPreviewWrap) {
      els.photoPreviewWrap.hidden = true;
    }
    if (els.photoClearBtn) els.photoClearBtn.hidden = true;
    updateSubmitState();
  }

  function handlePhotoChange(file) {
    const check = validateReportPhoto(file);
    if (!check.valid) {
      clearPhoto();
      reportState.hasPhotoError = true;
      if (els.photoError) {
        els.photoError.textContent = check.error;
        els.photoError.hidden = false;
      }
      if (els.photoClearBtn) els.photoClearBtn.hidden = false;
      updateSubmitState();
      return false;
    }

    if (!check.file) {
      clearPhoto();
      return true;
    }

    revokeActivePhotoUrl();
    reportState.selectedPhoto = check.file;
    reportState.hasPhotoError = false;

    if (els.photoError) {
      els.photoError.hidden = true;
      els.photoError.textContent = '';
    }

    if (typeof urlApi?.createObjectURL === 'function') {
      reportState.photoObjectUrl = urlApi.createObjectURL(check.file);
    }

    if (els.photoPreviewImg && reportState.photoObjectUrl) {
      els.photoPreviewImg.src = reportState.photoObjectUrl;
    }
    if (els.photoMeta) {
      const safeName = check.file.name || 'attachment';
      els.photoMeta.textContent = `${safeName} · ${formatPhotoSize(check.file.size)}`;
    }
    if (els.photoPreviewWrap) {
      els.photoPreviewWrap.hidden = false;
    }
    if (els.photoClearBtn) els.photoClearBtn.hidden = false;

    updateSubmitState();
    return true;
  }

  function isFormValid() {
    const desc = String(els.descriptionInput?.value ?? '').trim();
    if (!desc || desc.length > MAX_REPORT_DESCRIPTION_LENGTH || /[\u0000-\u001f\u007f]/.test(desc)) {
      return false;
    }

    if (!String(els.facilitySelect?.value ?? '').trim()) {
      const location = String(els.customLocationInput?.value ?? '').trim();
      if (!location || location.length > 200 || /[\u0000-\u001f\u007f]/.test(location)) return false;
    }

    const lat = Number(els.latInput?.value);
    const lng = Number(els.lngInput?.value);
    if (
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180
    ) {
      return false;
    }

    if (reportState.hasPhotoError) {
      return false;
    }

    return Boolean(els.pdpaConsent?.checked);
  }

  function updateSubmitState() {
    const descLength = String(els.descriptionInput?.value ?? '').length;
    if (els.descCounter) {
      els.descCounter.textContent = `${descLength} / ${MAX_REPORT_DESCRIPTION_LENGTH}`;
    }

    const valid = isFormValid();
    if (els.submitBtn) {
      els.submitBtn.disabled = reportState.isSubmitting || !valid;
    }
    return valid;
  }

  function renderReceipts() {
    if (!els.recentList) return;
    if (reportState.receipts.length === 0) {
      els.recentList.innerHTML = '';
      if (els.recentEmpty) els.recentEmpty.hidden = false;
      return;
    }

    if (els.recentEmpty) els.recentEmpty.hidden = true;
    els.recentList.innerHTML = reportState.receipts
      .map((item) => {
        const badge = item.report_id ? `#${escapeHtml(item.report_id)}` : 'Submitted';
        const statusText = escapeHtml(item.status || 'pending');
        const target = item.facility_id
          ? `Facility #${escapeHtml(item.facility_id)}`
          : escapeHtml(item.custom_location || 'General FCSIT');
        return `
          <li class="report-receipt-item">
            <div class="report-receipt-top">
              <strong>${badge} · ${target}</strong>
              <span class="state-pill state-maintenance">${statusText}</span>
            </div>
            <p class="report-receipt-desc">${escapeHtml(item.description)}</p>
          </li>
        `;
      })
      .join('');
  }

  async function handleSubmit(event) {
    event?.preventDefault?.();
    if (reportState.isSubmitting || !isFormValid()) {
      updateSubmitState();
      return null;
    }

    const reportInput = {
      facility_id: els.facilitySelect?.value || null,
      custom_location: !els.facilitySelect?.value ? els.customLocationInput?.value ?? '' : undefined,
      description: els.descriptionInput?.value ?? '',
      latitude: els.latInput?.value,
      longitude: els.lngInput?.value,
      pdpaConsent: Boolean(els.pdpaConsent?.checked),
    };

    reportState.isSubmitting = true;
    setBanner(els.feedbackBanner, '');
    updateSubmitState();

    try {
      const result = await submitIssueReport({
        baseUrl: apiBaseUrl,
        reporterToken: reportState.reporterToken,
        report: reportInput,
        photoFile: reportState.selectedPhoto,
      });

      reportState.receipts = [
        {
          report_id: result.report_id ?? result.id ?? null,
          status: result.status ?? 'pending',
          facility_id: reportInput.facility_id,
          custom_location: reportInput.custom_location,
          description: String(reportInput.description).trim(),
        },
        ...reportState.receipts,
      ].slice(0, 5);

      renderReceipts();
      if (els.descriptionInput) els.descriptionInput.value = '';
      if (els.customLocationInput && !reportInput.facility_id) els.customLocationInput.value = '';
      if (els.pdpaConsent) els.pdpaConsent.checked = false;
      clearPhoto();
      setBanner(
        els.feedbackBanner,
        `Issue report ${result.report_id ? `#${result.report_id} ` : ''}submitted (status: ${result.status ?? 'pending'}).`,
        'success'
      );
      els.feedbackBanner?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      await onReportSubmitted?.(result);
      return result;
    } catch (error) {
      if (isNetworkError(error)) {
        const facilities = Array.isArray(getFacilities()) ? getFacilities() : [];
        const matched = reportInput.facility_id
          ? facilities.find((f) => String(f.facility_id) === String(reportInput.facility_id))
          : null;
        const result = addDemoReport(reportInput, {
          reporterToken: reportState.reporterToken,
          facilityName: matched ? getMarkerAccessibleName(matched) : '',
        });
        reportState.receipts = [
          {
            report_id: result.report_id,
            status: result.status,
            facility_id: reportInput.facility_id,
            custom_location: reportInput.custom_location,
            description: String(reportInput.description).trim(),
          },
          ...reportState.receipts,
        ].slice(0, 5);
        renderReceipts();
        if (els.descriptionInput) els.descriptionInput.value = '';
        if (els.customLocationInput && !reportInput.facility_id) els.customLocationInput.value = '';
        if (els.pdpaConsent) els.pdpaConsent.checked = false;
        clearPhoto();
        setBanner(
          els.feedbackBanner,
          `Issue report #${result.report_id} saved in preview mode (visible in My Reports & Admin Review Queue).`,
          'success'
        );
        await onReportSubmitted?.(result);
        return result;
      }
      setBanner(
        els.feedbackBanner,
        error?.message || 'Unable to submit issue report right now.',
        'error'
      );
      return null;
    } finally {
      reportState.isSubmitting = false;
      updateSubmitState();
    }
  }

  function handleUseGps() {
    if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') {
      setBanner(
        els.feedbackBanner,
        'Browser GPS geolocation is unavailable; adjust coordinates manually or use T37 pin.',
        'warning'
      );
      return;
    }

    geolocation.getCurrentPosition(
      (pos) => {
        setCoordinates(pos.coords.latitude, pos.coords.longitude, 'Device GPS');
        setBanner(els.feedbackBanner, 'Updated report coordinates from device GPS.', 'info');
      },
      (err) => {
        setBanner(
          els.feedbackBanner,
          err?.message || 'Unable to fetch GPS location. Please enter coordinates manually.',
          'warning'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  // Initialize defaults & bind DOM events
  renderTokenBadge();
  syncFacilityOptions();
  const savedPinDraft = loadReportedPinDraft(storage);
  if (savedPinDraft) {
    setCoordinates(savedPinDraft.reported_lat, savedPinDraft.reported_lng, 'Saved pin draft', {
      silentCallback: true,
    });
  } else {
    setCoordinates(defaultCenter[0], defaultCenter[1], 'FCSIT default', { silentCallback: true });
  }
  renderReceipts();

  els.facilitySelect?.addEventListener?.('change', () => {
    syncLocationField();
    const selectedId = String(els.facilitySelect.value ?? '').trim();
    if (!selectedId) return;
    const target = (getFacilities() || []).find(
      (item) => String(item.facility_id) === selectedId
    );
    if (target) {
      prefillFacility(target);
    }
  });

  function handleManualCoordInput() {
    const lat = Number(els.latInput?.value);
    const lng = Number(els.lngInput?.value);
    updateSubmitState();
    if (Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lng) && lng >= -180 && lng <= 180) {
      const normalized = normalizeReportedCoords(lat, lng, defaultCenter);
      if (els.pinCoordHint) {
        els.pinCoordHint.textContent = `${normalized.reported_lat.toFixed(5)}, ${normalized.reported_lng.toFixed(5)} (Manual)`;
      }
      saveReportedPinDraft(storage, { ...normalized, source: 'Manual' });
      onCoordinatesChange?.(normalized, 'Manual');
    }
  }

  els.descriptionInput?.addEventListener?.('input', () => updateSubmitState());
  els.customLocationInput?.addEventListener?.('input', () => updateSubmitState());
  els.latInput?.addEventListener?.('input', handleManualCoordInput);
  els.lngInput?.addEventListener?.('input', handleManualCoordInput);
  els.pdpaConsent?.addEventListener?.('change', () => updateSubmitState());

  els.photoInput?.addEventListener?.('change', (event) => {
    const file = event.target?.files?.[0] ?? null;
    handlePhotoChange(file);
  });
  els.photoClearBtn?.addEventListener?.('click', () => clearPhoto());
  els.gpsBtn?.addEventListener?.('click', () => handleUseGps());
  els.resetCoordsBtn?.addEventListener?.('click', () => {
    setCoordinates(defaultCenter[0], defaultCenter[1], 'FCSIT default');
  });
  els.pickOnMainMapBtn?.addEventListener?.('click', () => {
    onRequestMainMapPick?.(getCoordinates());
  });
  els.form?.addEventListener?.('submit', handleSubmit);

  return {
    getReporterToken: () => reportState.reporterToken,
    getCoordinates,
    syncFacilityOptions,
    prefillFacility,
    setCoordinates,
    handlePhotoChange,
    clearPhoto,
    updateSubmitState,
    handleSubmit,
    destroy() {
      revokeActivePhotoUrl();
    },
    getState: () => ({
      reporterToken: reportState.reporterToken,
      hasPhoto: Boolean(reportState.selectedPhoto),
      hasPhotoError: reportState.hasPhotoError,
      isFormValid: isFormValid(),
      receiptCount: reportState.receipts.length,
    }),
  };
}

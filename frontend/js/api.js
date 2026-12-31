/**
 * FaciliMap Frontend API Client (T18 / T26 / T27)
 * Connects to T14/T15/T21 public APIs and T25/T22/T23/T24 Admin Auth & CRUD APIs.
 */

export const MAX_SEARCH_QUERY_LENGTH = 200;
export const ADMIN_FACILITY_STATUSES = Object.freeze(['operational', 'maintenance', 'inactive']);
export const MAX_REPORT_DESCRIPTION_LENGTH = 1000;
export const MAX_REPORT_PHOTO_BYTES = 5 * 1024 * 1024;
export const ALLOWED_REPORT_PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png']);
export const REPORT_STATUSES = Object.freeze(['pending', 'in_review', 'resolved', 'rejected']);
export const REPORT_STATUS_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['in_review', 'rejected']),
  in_review: Object.freeze(['resolved', 'rejected']),
  resolved: Object.freeze([]),
  rejected: Object.freeze([]),
});
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

function normalizeBaseUrl(baseUrl) {
  return String(baseUrl ?? '').replace(/\/+$/, '');
}

function validatePositiveSafeInt(value, fieldName = 'facilityId') {
  const idText = String(value ?? '').trim();
  const idNum = Number(idText);
  if (!/^[1-9]\d*$/.test(idText) || !Number.isSafeInteger(idNum)) {
    throw new Error(`${fieldName} must be a positive safe integer without leading zeros.`);
  }
  return idText;
}

function validateFacilityId(facilityId) {
  return validatePositiveSafeInt(facilityId, 'facilityId');
}

export function validateReportId(reportId) {
  return validatePositiveSafeInt(reportId, 'reportId');
}

function requireAuthToken(token) {
  const clean = typeof token === 'string' ? token.trim() : '';
  if (!clean) {
    const error = new Error('Admin authentication token is required.');
    error.status = 401;
    throw error;
  }
  return clean;
}

async function parseJsonSafe(response) {
  if (!response || response.status === 204) {
    return null;
  }
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function createApiError(response, payload, fallbackMessage) {
  const retryAfterRaw = response?.headers?.get?.('Retry-After');
  const retryAfterNum = retryAfterRaw ? Number(retryAfterRaw) : NaN;
  let message =
    payload && typeof payload.error === 'string' && payload.error.trim()
      ? payload.error
      : `${fallbackMessage} (${response?.status ?? 'error'})`;

  if (response?.status === 429 && retryAfterRaw && !message.toLowerCase().includes('retry')) {
    message = `${message} Retry after ${retryAfterRaw}s.`;
  }

  const error = new Error(message);
  error.status = response?.status;
  if (Number.isFinite(retryAfterNum) && retryAfterNum > 0) {
    error.retryAfter = retryAfterNum;
  } else if (retryAfterRaw) {
    error.retryAfter = retryAfterRaw;
  }
  return error;
}

async function requestJson(
  url,
  { method = 'GET', token = '', headers: extraHeaders = null, body, signal, fallbackMessage } = {}
) {
  const headers = { Accept: 'application/json', ...(extraHeaders || {}) };
  if (token) {
    headers.Authorization = `Bearer ${requireAuthToken(token)}`;
  }

  const init = { method, headers, signal };
  if (body !== undefined) {
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      init.body = body;
    } else {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    const networkError = new Error('Unable to reach the API server.', { cause: error });
    networkError.isNetworkError = true;
    throw networkError;
  }
  const payload = await parseJsonSafe(response);

  if (!response.ok) {
    throw createApiError(response, payload, fallbackMessage || 'Request failed');
  }

  return payload;
}

export function sanitizeSearchQuery(query) {
  return String(query ?? '')
    .replaceAll('\0', '')
    .trim()
    .slice(0, MAX_SEARCH_QUERY_LENGTH);
}

export function buildFacilitiesUrl(baseUrl, { q = '', category = 'all', status = '' } = {}) {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const params = new URLSearchParams();

  const cleanQ = sanitizeSearchQuery(q);
  if (cleanQ) {
    params.set('q', cleanQ);
  }

  const cleanCategory = String(category ?? '').trim();
  if (cleanCategory && cleanCategory !== 'all') {
    params.set('category', cleanCategory);
  }

  const cleanStatus = String(status ?? '').trim().toLowerCase();
  if (cleanStatus) {
    params.set('status', cleanStatus);
  }

  const qs = params.toString();
  return qs ? `${normalizedBase}/facilities?${qs}` : `${normalizedBase}/facilities`;
}

export async function fetchFacilities({
  baseUrl,
  q = '',
  category = 'all',
  status = '',
  signal,
} = {}) {
  const url = buildFacilitiesUrl(baseUrl, { q, category, status });
  const payload = await requestJson(url, {
    signal,
    fallbackMessage: 'Failed to fetch facilities',
  });

  if (!Array.isArray(payload)) {
    throw new Error('Unexpected response format from /api/facilities');
  }

  return payload;
}

export function buildCategoriesUrl(baseUrl) {
  return `${normalizeBaseUrl(baseUrl)}/categories`;
}

export async function fetchCategories({ baseUrl, signal } = {}) {
  const url = buildCategoriesUrl(baseUrl);
  const payload = await requestJson(url, {
    signal,
    fallbackMessage: 'Failed to fetch categories',
  });

  if (!Array.isArray(payload)) {
    throw new Error('Unexpected response format from /api/categories');
  }

  return payload;
}

export function buildFacilityDetailUrl(baseUrl, facilityId) {
  const idText = validateFacilityId(facilityId);
  return `${normalizeBaseUrl(baseUrl)}/facilities/${idText}`;
}

export async function fetchFacilityById({ baseUrl, facilityId, signal } = {}) {
  const url = buildFacilityDetailUrl(baseUrl, facilityId);
  const payload = await requestJson(url, {
    signal,
    fallbackMessage: 'Failed to fetch facility',
  });

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Unexpected response format from /api/facilities/:id');
  }

  return payload;
}

// ============================================================================
// Admin Authentication (T25) & Facility CRUD (T22 / T23 / T24)
// ============================================================================

export function buildAdminLoginUrl(baseUrl) {
  return `${normalizeBaseUrl(baseUrl)}/admin/login`;
}

export function buildAdminMeUrl(baseUrl) {
  return `${normalizeBaseUrl(baseUrl)}/admin/me`;
}

export function buildAdminLogoutUrl(baseUrl) {
  return `${normalizeBaseUrl(baseUrl)}/admin/logout`;
}

export function buildAdminFacilitiesUrl(baseUrl) {
  return `${normalizeBaseUrl(baseUrl)}/admin/facilities`;
}

export function buildAdminFacilityItemUrl(baseUrl, facilityId) {
  const idText = validateFacilityId(facilityId);
  return `${normalizeBaseUrl(baseUrl)}/admin/facilities/${idText}`;
}

export function buildAdminFacilityVerifyUrl(baseUrl, facilityId) {
  return `${buildAdminFacilityItemUrl(baseUrl, facilityId)}/verify`;
}

function validateCoordinates(latValue, lngValue) {
  const lat = Number(latValue);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error('Latitude must be a valid number between -90 and 90.');
  }

  const lng = Number(lngValue);
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error('Longitude must be a valid number between -180 and 180.');
  }

  return { lat, lng };
}

function validateOptionalTextField(value, fieldLabel) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 200 || CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new Error(`${fieldLabel} must be 200 characters or fewer without control characters.`);
  }
  return trimmed;
}

/**
 * Validate and build the exact 8-key payload accepted by POST/PUT /api/admin/facilities.
 * @param {object} input
 * @returns {object}
 */
export function buildAdminFacilityPayload(input = {}) {
  if (!input || typeof input !== 'object') {
    throw new Error('Facility payload must be an object.');
  }

  const categoryIdNum = Number(input.category_id);
  if (!Number.isSafeInteger(categoryIdNum) || categoryIdNum <= 0) {
    throw new Error('category_id must be a positive integer.');
  }

  const name = typeof input.name === 'string' ? input.name.trim() : String(input.name ?? '').trim();
  if (!name || name.length > 200 || CONTROL_CHAR_REGEX.test(name)) {
    throw new Error('Facility name is required (1–200 characters, no control characters).');
  }

  const { lat, lng } = validateCoordinates(input.latitude, input.longitude);

  const status = String(input.status ?? '').trim().toLowerCase();
  if (!ADMIN_FACILITY_STATUSES.includes(status)) {
    throw new Error('Status must be operational, maintenance, or inactive.');
  }

  return {
    category_id: categoryIdNum,
    name,
    building: validateOptionalTextField(input.building, 'Building'),
    floor: validateOptionalTextField(input.floor, 'Floor'),
    latitude: lat,
    longitude: lng,
    opening_hours: validateOptionalTextField(input.opening_hours, 'Opening hours'),
    status,
  };
}

export async function loginAdmin({ baseUrl, email, password, signal } = {}) {
  const cleanEmail = String(email ?? '').trim();
  if (!cleanEmail || cleanEmail.length > 254 || CONTROL_CHAR_REGEX.test(cleanEmail)) {
    throw new Error('Please enter a valid admin email address (1–254 characters).');
  }
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Please enter your admin password.');
  }

  const payload = await requestJson(buildAdminLoginUrl(baseUrl), {
    method: 'POST',
    body: { email: cleanEmail, password },
    signal,
    fallbackMessage: 'Admin sign-in failed',
  });

  if (
    !payload ||
    typeof payload.access_token !== 'string' ||
    !payload.access_token ||
    payload.user?.role !== 'admin'
  ) {
    throw new Error('Unexpected response format from /api/admin/login');
  }

  return payload;
}

export async function fetchAdminMe({ baseUrl, token, signal } = {}) {
  const payload = await requestJson(buildAdminMeUrl(baseUrl), {
    method: 'GET',
    token,
    signal,
    fallbackMessage: 'Failed to verify admin session',
  });

  if (!payload || payload.user?.role !== 'admin') {
    throw new Error('Unexpected response format from /api/admin/me');
  }

  return payload;
}

export async function logoutAdmin({ baseUrl, token, signal } = {}) {
  await requestJson(buildAdminLogoutUrl(baseUrl), {
    method: 'POST',
    token,
    signal,
    fallbackMessage: 'Failed to log out admin session',
  });
}

export async function createAdminFacility({ baseUrl, token, facility, signal } = {}) {
  const body = buildAdminFacilityPayload(facility);
  const payload = await requestJson(buildAdminFacilitiesUrl(baseUrl), {
    method: 'POST',
    token,
    body,
    signal,
    fallbackMessage: 'Failed to create facility',
  });

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Unexpected response format from POST /api/admin/facilities');
  }

  return payload;
}

export async function updateAdminFacility({ baseUrl, token, facilityId, facility, signal } = {}) {
  const body = buildAdminFacilityPayload(facility);
  const payload = await requestJson(buildAdminFacilityItemUrl(baseUrl, facilityId), {
    method: 'PUT',
    token,
    body,
    signal,
    fallbackMessage: 'Failed to update facility',
  });

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Unexpected response format from PUT /api/admin/facilities/:id');
  }

  return payload;
}

export async function softDeleteAdminFacility({ baseUrl, token, facilityId, signal } = {}) {
  const payload = await requestJson(buildAdminFacilityItemUrl(baseUrl, facilityId), {
    method: 'DELETE',
    token,
    signal,
    fallbackMessage: 'Failed to deactivate facility',
  });

  return payload ?? { facility_id: Number(validateFacilityId(facilityId)), status: 'inactive' };
}

export async function verifyAdminFacility({ baseUrl, token, facilityId, signal } = {}) {
  const payload = await requestJson(buildAdminFacilityVerifyUrl(baseUrl, facilityId), {
    method: 'POST',
    token,
    body: {},
    signal,
    fallbackMessage: 'Failed to verify facility',
  });

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Unexpected response format from POST /api/admin/facilities/:id/verify');
  }

  return payload;
}

// ============================================================================
// Issue Report Submission (T32 / T36)
// ============================================================================

export function buildReportsUrl(baseUrl) {
  return `${normalizeBaseUrl(baseUrl)}/reports`;
}

function reporterHeaders(token) {
  const cleanToken = String(token ?? '').trim();
  if (!cleanToken) {
    throw new Error('Anonymous reporter token is required.');
  }
  return { 'X-Reporter-Token': cleanToken };
}

export async function fetchMyReports({ baseUrl, reporterToken, signal } = {}) {
  const reports = await requestJson(`${buildReportsUrl(baseUrl)}/mine`, {
    headers: reporterHeaders(reporterToken),
    signal,
    fallbackMessage: 'Failed to load My Reports',
  });
  if (!Array.isArray(reports)) {
    throw new Error('Unexpected response format from GET /api/reports/mine');
  }
  return reports;
}

export async function fetchMyReportPhoto({ baseUrl, reporterToken, reportId, signal } = {}) {
  const id = validateReportId(reportId);
  const response = await fetch(`${buildReportsUrl(baseUrl)}/${id}/photo`, {
    headers: { Accept: 'image/jpeg, image/png', ...reporterHeaders(reporterToken) },
    signal,
  });
  if (!response.ok) {
    throw createApiError(response, await parseJsonSafe(response), 'Failed to load report photo');
  }
  const contentType = response.headers.get('Content-Type')?.split(';', 1)[0].toLowerCase();
  if (!ALLOWED_REPORT_PHOTO_TYPES.includes(contentType)) {
    throw new Error('Unexpected report photo type.');
  }
  return response.blob();
}

/**
 * Validate an optional report photo attachment (JPEG/PNG up to 5 MB).
 * @param {File | { type?: string, size?: number, name?: string } | null | undefined} file
 * @returns {{ valid: boolean, file: object | null, error?: string }}
 */
export function validateReportPhoto(file) {
  if (!file) {
    return { valid: true, file: null };
  }

  const mimeType = String(file.type ?? '').trim().toLowerCase();
  if (!ALLOWED_REPORT_PHOTO_TYPES.includes(mimeType)) {
    return {
      valid: false,
      file: null,
      error: 'Only JPG or PNG photo files are allowed.',
    };
  }

  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return {
      valid: false,
      file: null,
      error: 'Selected photo file appears to be empty.',
    };
  }

  if (size > MAX_REPORT_PHOTO_BYTES) {
    return {
      valid: false,
      file: null,
      error: 'Photo file size must be 5 MB or smaller.',
    };
  }

  return { valid: true, file };
}

/**
 * Validate and build a clean issue report submission object aligned with T08 ISSUE_REPORT.
 * @param {object} input
 * @returns {object}
 */
export function buildReportPayload(input = {}) {
  if (!input || typeof input !== 'object') {
    throw new Error('Report input must be an object.');
  }

  const description = String(input.description ?? '')
    .trim();

  if (!description || description.length > MAX_REPORT_DESCRIPTION_LENGTH || CONTROL_CHAR_REGEX.test(description)) {
    throw new Error(`Issue description is required (1–${MAX_REPORT_DESCRIPTION_LENGTH} characters).`);
  }

  let facilityId = null;
  if (input.facility_id !== undefined && input.facility_id !== null && String(input.facility_id).trim() !== '') {
    facilityId = Number(validateFacilityId(input.facility_id));
  }

  const customLocation = facilityId === null ? String(input.custom_location ?? '').trim() : null;
  if (facilityId === null && (!customLocation || customLocation.length > 200 || CONTROL_CHAR_REGEX.test(customLocation))) {
    throw new Error('Provide a FCSIT location label (1–200 characters, no control characters).');
  }

  const { lat, lng } = validateCoordinates(
    input.reported_lat ?? input.latitude,
    input.reported_lng ?? input.longitude
  );

  if (input.pdpaConsent !== true) {
    throw new Error('PDPA 2010 consent must be acknowledged before submitting a report.');
  }

  return {
    facility_id: facilityId,
    ...(customLocation ? { custom_location: customLocation } : {}),
    description,
    latitude: lat,
    longitude: lng,
    pdpa_consent: true,
  };
}

export async function submitIssueReport({
  baseUrl,
  reporterToken,
  report,
  photoFile = null,
  signal,
} = {}) {
  const headers = reporterHeaders(reporterToken);

  const payload = buildReportPayload(report);
  const photoCheck = validateReportPhoto(photoFile);
  if (!photoCheck.valid) {
    throw new Error(photoCheck.error);
  }

  let body;
  if (photoCheck.file) {
    const formData = new FormData();
    formData.append('description', payload.description);
    formData.append('latitude', String(payload.latitude));
    formData.append('longitude', String(payload.longitude));
    formData.append('pdpa_consent', 'true');
    if (payload.facility_id !== null) {
      formData.append('facility_id', String(payload.facility_id));
    } else {
      formData.append('custom_location', payload.custom_location);
    }
    formData.append('photo', photoCheck.file);
    body = formData;
  } else {
    body = payload;
  }

  const responsePayload = await requestJson(buildReportsUrl(baseUrl), {
    method: 'POST',
    headers,
    body,
    signal,
    fallbackMessage: 'Failed to submit issue report',
  });

  if (!responsePayload || typeof responsePayload !== 'object' || Array.isArray(responsePayload)) {
    throw new Error('Unexpected response format from POST /api/reports');
  }

  return responsePayload;
}

// ============================================================================
// Admin Review Queue & Authenticated Report Media (T31 / T34 / T35 / T39)
// ============================================================================

export function isAllowedReportTransition(currentStatus, nextStatus) {
  const current = String(currentStatus ?? '').trim().toLowerCase();
  const next = String(nextStatus ?? '').trim().toLowerCase();
  return Boolean(REPORT_STATUS_TRANSITIONS[current]?.includes(next));
}

export function buildAdminReportsUrl(baseUrl, { status = 'all' } = {}) {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const cleanStatus = String(status ?? '').trim().toLowerCase();
  if (cleanStatus && cleanStatus !== 'all' && REPORT_STATUSES.includes(cleanStatus)) {
    const params = new URLSearchParams({ status: cleanStatus });
    return `${normalizedBase}/admin/reports?${params.toString()}`;
  }
  return `${normalizedBase}/admin/reports`;
}

export function buildAdminReportStatusUrl(baseUrl, reportId) {
  const idText = validateReportId(reportId);
  return `${normalizeBaseUrl(baseUrl)}/admin/reports/${idText}/status`;
}

export function buildAdminReportPhotoUrl(baseUrl, { reportId } = {}) {
  return `${normalizeBaseUrl(baseUrl)}/reports/${validateReportId(reportId)}/photo`;
}

export async function fetchAdminReports({ baseUrl, token, status = 'all', signal } = {}) {
  const url = buildAdminReportsUrl(baseUrl, { status });
  const payload = await requestJson(url, {
    method: 'GET',
    token,
    signal,
    fallbackMessage: 'Failed to fetch admin review queue',
  });

  if (Array.isArray(payload)) {
    return payload;
  }
  if (payload && typeof payload === 'object' && Array.isArray(payload.reports)) {
    return payload.reports;
  }

  throw new Error('Unexpected response format from GET /api/admin/reports');
}

export async function updateAdminReportStatus({ baseUrl, token, reportId, status, signal } = {}) {
  const cleanStatus = String(status ?? '').trim().toLowerCase();
  if (!REPORT_STATUSES.includes(cleanStatus)) {
    throw new Error('Invalid target report status.');
  }

  const payload = await requestJson(buildAdminReportStatusUrl(baseUrl, reportId), {
    method: 'PATCH',
    token,
    body: { status: cleanStatus },
    signal,
    fallbackMessage: 'Failed to update report status',
  });

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Unexpected response format from PATCH /api/admin/reports/:id/status');
  }

  return payload;
}

export async function fetchAdminReportPhotoBlob({
  baseUrl,
  token,
  reportId,
  signal,
} = {}) {
  const cleanToken = requireAuthToken(token);
  const url = buildAdminReportPhotoUrl(baseUrl, { reportId });
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'image/*',
      Authorization: `Bearer ${cleanToken}`,
    },
    signal,
  });

  if (!response.ok) {
    const errPayload = await parseJsonSafe(response);
    throw createApiError(response, errPayload, 'Failed to load authenticated report photo');
  }

  const contentType = response.headers?.get?.('Content-Type') ?? '';
  if (contentType && !contentType.toLowerCase().startsWith('image/')) {
    throw new Error('Unexpected non-image response from report photo endpoint.');
  }

  return response.blob();
}

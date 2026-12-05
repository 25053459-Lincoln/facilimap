/**
 * FaciliMap Frontend API Client (T18)
 * Connects to T14 (GET /api/facilities) and T15 (GET /api/categories).
 */

export const MAX_SEARCH_QUERY_LENGTH = 200;

export function sanitizeSearchQuery(query) {
  return String(query ?? '')
    .replaceAll('\0', '')
    .trim()
    .slice(0, MAX_SEARCH_QUERY_LENGTH);
}

export function buildFacilitiesUrl(baseUrl, { q = '', category = 'all', status = 'all' } = {}) {
  const normalizedBase = String(baseUrl ?? '').replace(/\/+$/, '');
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
  if (cleanStatus && cleanStatus !== 'all') {
    params.set('status', cleanStatus);
  }

  const qs = params.toString();
  return qs ? `${normalizedBase}/facilities?${qs}` : `${normalizedBase}/facilities`;
}

export async function fetchFacilities({
  baseUrl,
  q = '',
  category = 'all',
  status = 'all',
  signal,
} = {}) {
  const url = buildFacilitiesUrl(baseUrl, { q, category, status });
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload && typeof payload.error === 'string'
      ? payload.error
      : `Failed to fetch facilities (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  if (!Array.isArray(payload)) {
    throw new Error('Unexpected response format from /api/facilities');
  }

  return payload;
}

export function buildCategoriesUrl(baseUrl) {
  const normalizedBase = String(baseUrl ?? '').replace(/\/+$/, '');
  return `${normalizedBase}/categories`;
}

export async function fetchCategories({ baseUrl, signal } = {}) {
  const url = buildCategoriesUrl(baseUrl);
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload && typeof payload.error === 'string'
      ? payload.error
      : `Failed to fetch categories (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  if (!Array.isArray(payload)) {
    throw new Error('Unexpected response format from /api/categories');
  }

  return payload;
}

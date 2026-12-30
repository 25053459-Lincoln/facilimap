/**
 * FaciliMap Offline / Static Prototype Demo Store
 * Shared sessionStorage store used ONLY when the backend API is unreachable
 * (e.g., static GitHub Pages preview mode) or during explicit Demo Preview.
 */

export const DEMO_REPORTS_STORAGE_KEY = 'facilimap_demo_reports_v1';

export const SEED_DEMO_REPORTS = [
  {
    report_id: 9001,
    facility_id: 1002,
    facility_name: 'Block A Water Dispenser',
    building: 'Block A',
    floor: 'Level 1',
    description: 'Low water pressure at Block A L1 dispenser near Lecture Hall.',
    latitude: 3.1282,
    longitude: 101.6506,
    status: 'pending',
    reporter_user_id: 'demo-student',
    created_at: '2026-12-30T06:30:00.000Z',
    has_photo: false,
    review_logs: [],
  },
  {
    report_id: 9002,
    facility_id: 1004,
    facility_name: 'Block B Level 2 Toilet',
    building: 'Block B',
    floor: 'Level 2',
    description: 'Sink tap leaking continuously in Block B Level 2 washroom.',
    latitude: 3.1284,
    longitude: 101.6509,
    status: 'in_review',
    reporter_user_id: 'demo-student',
    created_at: '2026-12-30T05:15:00.000Z',
    has_photo: false,
    review_logs: [
      {
        admin_user_id: 'demo-admin',
        previous_status: 'pending',
        new_status: 'in_review',
        reviewed_at: '2026-12-30T05:45:00.000Z',
      },
    ],
  },
];

/**
 * Returns true ONLY for network/offline errors (no HTTP status code from server).
 * HTTP 400/401/403/404/422/500 responses return false so real API errors propagate.
 */
export function isNetworkError(error) {
  if (!error) return false;
  if (Number.isFinite(Number(error.status)) && Number(error.status) > 0) {
    return false;
  }
  return true;
}

export function loadDemoReports(storage = globalThis.sessionStorage) {
  try {
    const raw = storage?.getItem?.(DEMO_REPORTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors and fall back to seed list.
  }
  const seeded = SEED_DEMO_REPORTS.map((r) => ({ ...r, review_logs: [...(r.review_logs || [])] }));
  saveDemoReports(seeded, storage);
  return seeded;
}

export function saveDemoReports(reports, storage = globalThis.sessionStorage) {
  try {
    storage?.setItem?.(DEMO_REPORTS_STORAGE_KEY, JSON.stringify(reports));
  } catch {
    // Ignore quota / privacy mode errors.
  }
}

export function addDemoReport(reportInput, { reporterToken = 'demo-student', facilityName = '', storage = globalThis.sessionStorage } = {}) {
  const reports = loadDemoReports(storage);
  const maxId = reports.reduce((max, r) => Math.max(max, Number(r.report_id) || 9000), 9000);
  const nextId = maxId + 1;
  const created = {
    report_id: nextId,
    facility_id: reportInput.facility_id ? Number(reportInput.facility_id) : null,
    facility_name: facilityName || (reportInput.facility_id ? `Facility #${reportInput.facility_id}` : ''),
    custom_location: reportInput.custom_location || '',
    description: String(reportInput.description ?? '').trim(),
    latitude: Number(reportInput.latitude),
    longitude: Number(reportInput.longitude),
    status: 'pending',
    reporter_user_id: reporterToken || 'demo-student',
    created_at: new Date().toISOString(),
    has_photo: false,
    review_logs: [],
  };
  const updated = [created, ...reports];
  saveDemoReports(updated, storage);
  return created;
}

export function updateDemoReportStatus(reportId, nextStatus, adminUserId = 'demo-admin', storage = globalThis.sessionStorage) {
  const reports = loadDemoReports(storage);
  const key = String(reportId);
  let updatedRecord = null;
  const nextReports = reports.map((item) => {
    if (String(item.report_id) !== key) return item;
    const prevStatus = item.status || 'pending';
    const logEntry = {
      admin_user_id: adminUserId,
      previous_status: prevStatus,
      new_status: nextStatus,
      reviewed_at: new Date().toISOString(),
    };
    updatedRecord = {
      ...item,
      status: nextStatus,
      review_logs: [...(Array.isArray(item.review_logs) ? item.review_logs : []), logEntry],
    };
    return updatedRecord;
  });
  if (updatedRecord) {
    saveDemoReports(nextReports, storage);
  }
  return updatedRecord;
}

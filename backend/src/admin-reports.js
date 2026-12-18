import { HttpError } from './errors.js';

const statusAliases = Object.freeze({ submitted: 'pending', verified: 'in_review',
  pending: 'pending', in_review: 'in_review', resolved: 'resolved', rejected: 'rejected' });

export function parseAdminReportStatus(query) {
  if (Object.keys(query).some(key => key !== 'status') || Array.isArray(query.status)) {
    throw new HttpError(400, 'Invalid report filter');
  }
  if (query.status === undefined) return null;
  if (typeof query.status !== 'string' || !Object.hasOwn(statusAliases, query.status.toLowerCase())) {
    throw new HttpError(400, 'Invalid report status');
  }
  return statusAliases[query.status.toLowerCase()];
}

export function listAdminReports(db, status) {
  const columns = db.prepare('PRAGMA table_info(ISSUE_REPORT)').all();
  if (!columns.some(column => column.name === 'reporter_token_hash')) {
    throw new HttpError(503, 'T54 report migration required');
  }
  const rows = db.prepare(`SELECT r.report_id, r.reporter_user_id, r.facility_id,
      f.name AS facility_name, f.building, f.floor, r.custom_location,
      r.description, r.reported_lat, r.reported_lng,
      r.reported_lat AS latitude, r.reported_lng AS longitude,
      r.status, r.created_at, r.photo_ref IS NOT NULL AS has_photo
    FROM ISSUE_REPORT AS r
    LEFT JOIN FACILITY AS f ON f.facility_id = r.facility_id
    WHERE (? IS NULL OR r.status = ?)
    ORDER BY r.created_at DESC, r.report_id DESC`).all(status, status);
  if (!rows.length) return [];
  const logs = db.prepare(`SELECT report_id, admin_user_id, previous_status, new_status, reviewed_at
    FROM ADMIN_REVIEW_LOG WHERE report_id IN
      (SELECT report_id FROM ISSUE_REPORT WHERE (? IS NULL OR status = ?))
    ORDER BY reviewed_at, review_id`).all(status, status);
  const byReport = new Map();
  for (const log of logs) {
    if (!byReport.has(log.report_id)) byReport.set(log.report_id, []);
    const { report_id: _id, ...entry } = log;
    byReport.get(log.report_id).push(entry);
  }
  return rows.map(row => ({ ...row, has_photo: Boolean(row.has_photo),
    review_logs: byReport.get(row.report_id) ?? [] }));
}

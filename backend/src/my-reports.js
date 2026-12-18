import { HttpError } from './errors.js';

export function listMyReports(db, tokenHash) {
  const columns = db.prepare('PRAGMA table_info(ISSUE_REPORT)').all();
  if (!columns.some(column => column.name === 'reporter_token_hash')) {
    throw new HttpError(503, 'T54 report migration required');
  }
  return db.prepare(`SELECT r.report_id, r.facility_id, f.name AS facility_name,
      r.custom_location, r.description, r.reported_lat, r.reported_lng,
      r.status, r.created_at, r.photo_ref IS NOT NULL AS has_photo
    FROM ISSUE_REPORT AS r
    LEFT JOIN FACILITY AS f ON f.facility_id = r.facility_id
    WHERE r.reporter_token_hash = ?
    ORDER BY r.created_at DESC, r.report_id DESC`).all(tokenHash)
    .map(row => ({ ...row, has_photo: Boolean(row.has_photo) }));
}

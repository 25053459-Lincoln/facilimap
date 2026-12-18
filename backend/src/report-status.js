import { HttpError } from './errors.js';

const nextStates = Object.freeze({ pending: ['in_review', 'rejected'],
  in_review: ['resolved', 'rejected'] });
const aliases = Object.freeze({ verified: 'in_review', submitted: 'pending',
  in_review: 'in_review', pending: 'pending', resolved: 'resolved', rejected: 'rejected' });

export function parseReportStatusChange(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || typeof body.status !== 'string' ||
      !Object.hasOwn(aliases, body.status.toLowerCase())) {
    throw new HttpError(400, 'Provide a valid report status only');
  }
  return aliases[body.status.toLowerCase()];
}

export function changeReportStatus(db, id, nextStatus, adminId) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const previous = db.prepare('SELECT status FROM ISSUE_REPORT WHERE report_id = ?').get(id);
    if (!previous) throw new HttpError(404, 'Report not found');
    if (!nextStates[previous.status]?.includes(nextStatus)) {
      throw new HttpError(409, 'Invalid report status transition');
    }
    db.prepare('UPDATE ISSUE_REPORT SET status = ? WHERE report_id = ?').run(nextStatus, id);
    db.prepare(`INSERT INTO ADMIN_REVIEW_LOG
      (report_id, admin_user_id, previous_status, new_status) VALUES (?, ?, ?, ?)`)
      .run(id, adminId, previous.status, nextStatus);
    const report = db.prepare('SELECT report_id, status FROM ISSUE_REPORT WHERE report_id = ?').get(id);
    const reviewLogs = db.prepare(`SELECT admin_user_id, previous_status, new_status, reviewed_at
      FROM ADMIN_REVIEW_LOG WHERE report_id = ? ORDER BY reviewed_at, review_id`).all(id);
    db.exec('COMMIT');
    return { ...report, review_logs: reviewLogs };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const publicFacilityFields = `f.facility_id, f.category_id, c.name AS category_name,
    c.icon_key, f.name, f.building, f.floor, f.latitude, f.longitude,
    f.opening_hours, f.status, f.last_verified_at`;

const categoryKeys = ['motorcycle_parking', 'water_dispenser', 'toilet'];
const statuses = ['operational', 'maintenance', 'inactive'];

export function parseFacilityFilters(query) {
  for (const [key, value] of Object.entries(query)) {
    if (!['category', 'q', 'status'].includes(key) || typeof value !== 'string') {
      throw new Error('Use only category, q and status, each at most once.');
    }
  }
  const category = (query.category ?? '').trim();
  const q = (query.q ?? '').trim();
  const status = (query.status ?? '').trim();
  const numericCategory = /^[1-9]\d*$/.test(category) && Number.isSafeInteger(Number(category));
  if (category && category !== 'all' && !categoryKeys.includes(category) && !numericCategory) {
    throw new Error('category must be a positive category ID, a T07 icon key, or all.');
  }
  if (status && status !== 'all' && !statuses.includes(status)) {
    throw new Error('status must be operational, maintenance, inactive, or all.');
  }
  if (q.length > 200) throw new Error('q must be at most 200 characters.');
  if (q.includes('\0')) throw new Error('q must not contain a null character.');
  return { category: category === 'all' ? '' : category, q, status };
}

export function listFacilities(db, { category, q, status }) {
  const where = [];
  const values = [];
  if (category) {
    where.push(/^\d+$/.test(category) ? 'f.category_id = ?' : 'c.icon_key = ?');
    values.push(/^\d+$/.test(category) ? Number(category) : category);
  }
  if (status && status !== 'all') { where.push('f.status = ?'); values.push(status); }
  else if (!status) where.push("f.status != 'inactive'");
  if (q) {
    // Same searchable fields as the T17 frontend. Literal substring, not LIKE.
    where.push("instr(lower(f.name || ' ' || coalesce(f.building, '') || ' ' || coalesce(f.floor, '') || ' ' || c.name), lower(?)) > 0");
    values.push(q);
  }
  return db.prepare(`SELECT ${publicFacilityFields}
    FROM FACILITY f JOIN CATEGORY c ON c.category_id = f.category_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY f.facility_id ASC`).all(...values);
}

export function getFacilityById(db, id) {
  return db.prepare(`SELECT ${publicFacilityFields},
    (SELECT COUNT(*) FROM ISSUE_REPORT r WHERE r.facility_id = f.facility_id) AS report_count
    FROM FACILITY f JOIN CATEGORY c ON c.category_id = f.category_id
    WHERE f.facility_id = ?`).get(id);
}

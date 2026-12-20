// Count only public facilities; keep empty and fully inactive categories at zero.
export function listCategories(db) {
  return db.prepare(`SELECT c.category_id, c.name, c.icon_key,
    COUNT(f.facility_id) AS facility_count
    FROM CATEGORY c LEFT JOIN FACILITY f
      ON f.category_id = c.category_id AND f.status != 'inactive'
    GROUP BY c.category_id, c.name, c.icon_key
    ORDER BY c.category_id ASC`).all();
}

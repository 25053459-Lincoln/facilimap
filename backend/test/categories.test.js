import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

async function fixture(t, { seed = true, available = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  if (seed) {
    db.exec(`INSERT INTO CATEGORY VALUES (1,'Motorcycle Parking','motorcycle_parking'),
      (2,'Water Dispenser','water_dispenser'),(3,'Toilet','toilet')`);
    const rows = JSON.parse(readFileSync(new URL('../../database/seed_facilities.json', import.meta.url), 'utf8'));
    const ids = { motorcycle_parking: 1, water_dispenser: 2, toilet: 3 };
    const insert = db.prepare('INSERT INTO FACILITY (category_id,name,latitude,longitude,status) VALUES (?,?,?,?,?)');
    for (const row of rows) insert.run(ids[row.category],row.name,row.latitude,row.longitude,row.status);
  }
  const server = createApp(loadConfig({}), available ? { database: db } : {}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async () => { await new Promise(resolve=>server.close(resolve)); db.close(); });
  const get = async (route='/api/categories') => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${route}`);
    return { status: r.status, body: await r.json() };
  };
  return { db, get };
}
test('T12 category counts and metadata match the unfiltered T14 list', async t => {
  const { get } = await fixture(t);
  const r = await get();
  assert.equal(r.status,200);
  assert.deepEqual(r.body,[
    { category_id:1,name:'Motorcycle Parking',icon_key:'motorcycle_parking',facility_count:1 },
    { category_id:2,name:'Water Dispenser',icon_key:'water_dispenser',facility_count:6 },
    { category_id:3,name:'Toilet',icon_key:'toilet',facility_count:7 },
  ]);
  for (const category of r.body) {
    const facilities = await get('/api/facilities?category='+category.category_id);
    assert.equal(category.facility_count,facilities.body.length);
  }
});
test('empty categories are retained, empty database returns an empty array', async t => {
  const { db, get } = await fixture(t,{seed:false});
  assert.deepEqual((await get()).body,[]);
  db.exec("INSERT INTO CATEGORY VALUES (42,'Empty category','future_icon')");
  assert.deepEqual((await get()).body,[{category_id:42,name:'Empty category',icon_key:'future_icon',facility_count:0}]);
});
test('counts reflect database updates and exclude inactive while retaining empty categories', async t => {
  const { db, get } = await fixture(t);
  db.exec("UPDATE FACILITY SET status='inactive' WHERE facility_id=1; UPDATE FACILITY SET status='maintenance' WHERE facility_id=2");
  assert.equal((await get()).body.reduce((sum, row) => sum + row.facility_count, 0),13);
  assert.equal((await get()).body.find(x=>x.category_id===1).facility_count,1);
  assert.equal((await get()).body.find(x=>x.category_id===3).facility_count,6);
  db.exec('DELETE FROM FACILITY WHERE category_id=3');
  assert.equal((await get()).body.find(x=>x.category_id===3).facility_count,0);
  db.exec("UPDATE CATEGORY SET name='Water stations' WHERE category_id=2");
  assert.equal((await get()).body.find(x=>x.category_id===2).name,'Water stations');
});
test('unsupported parameters, unavailable database and query errors return JSON errors', async t => {
  const { db, get } = await fixture(t);
  for (const query of ['?q=water','?status=inactive','?category=1&category=2']) {
    const r=await get('/api/categories'+query); assert.equal(r.status,400); assert.equal(typeof r.body.error,'string');
  }
  const unavailable=await fixture(t,{available:false});
  assert.equal((await unavailable.get()).status,503);
  db.exec('DROP TABLE FACILITY');
  const r=await get(); assert.equal(r.status,500); assert.deepEqual(r.body,{error:'Internal server error'});
});

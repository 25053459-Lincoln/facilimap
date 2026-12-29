import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  CAMPUS_3D_WAYPOINTS,
  PRESET_3D_ROUTES,
  STATIC_3D_FACILITY_NODES,
  findRouteToFacility,
  findShortest3DPath,
} from '../js/floorplan3dData.js';

function extractConst(htmlPath, varName) {
  const html = readFileSync(new URL(htmlPath, import.meta.url), 'utf8');
  const re = new RegExp(`const ${varName} = (\\{[\\s\\S]*?\\n    \\});`);
  const match = html.match(re);
  assert.ok(match, `Could not find ${varName} definition in ${htmlPath}`);
  return JSON.parse(JSON.stringify(vm.runInNewContext(`(${match[1]})`)));
}

function getOutlineBoundsWorld(fl) {
  const SCALE = 1 / 24;
  const [ox, oz] = fl.origin;
  const o = fl.outline;
  if (o.type === 'rect') {
    return {
      x1: (ox + o.x1) * SCALE,
      z1: (oz + o.z1) * SCALE,
      x2: (ox + o.x2) * SCALE,
      z2: (oz + o.z2) * SCALE,
    };
  }
  const pts = o.type === 'poly'
    ? o.points
    : [...o.beforeArc, [o.arc.cx - o.arc.r, o.arc.cz], [o.arc.cx, o.arc.cz + o.arc.r], ...o.afterArc];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [lx, lz] of pts) {
    if (lx < minX) minX = lx;
    if (lx > maxX) maxX = lx;
    if (lz < minZ) minZ = lz;
    if (lz > maxZ) maxZ = lz;
  }
  return {
    x1: (ox + minX) * SCALE,
    z1: (oz + minZ) * SCALE,
    x2: (ox + maxX) * SCALE,
    z2: (oz + maxZ) * SCALE,
  };
}

test('T52 FLOORS geometry in frontend/3d-floorplan.html and root prototype are synced and match exact 1:1 FCSIT counts', () => {
  const mainFloors = extractConst('../3d-floorplan.html', 'FLOORS');
  const rootFloors = extractConst('../../facilimap_3d_floorplan.html', 'FLOORS');
  assert.deepEqual(mainFloors, rootFloors);

  const mainBridges = extractConst('../3d-floorplan.html', 'BRIDGES');
  const rootBridges = extractConst('../../facilimap_3d_floorplan.html', 'BRIDGES');
  assert.deepEqual(mainBridges, rootBridges);

  // Exact split-level alignment: B1 (-1), B2 & A1 (0), B3 & A2 (+1), A3 (+2)
  assert.equal(mainFloors.B1.levelIndex, -1);
  assert.equal(mainFloors.B2.levelIndex, 0);
  assert.equal(mainFloors.A1.levelIndex, 0);
  assert.equal(mainFloors.B3.levelIndex, 1);
  assert.equal(mainFloors.A2.levelIndex, 1);
  assert.equal(mainFloors.A3.levelIndex, 2);

  // Exact room counts per floor (total = 86)
  assert.equal(mainFloors.A1.rooms.length, 12);
  assert.equal(mainFloors.A2.rooms.length, 14);
  assert.equal(mainFloors.A3.rooms.length, 13);
  assert.equal(mainFloors.B1.rooms.length, 28);
  assert.equal(mainFloors.B2.rooms.length, 11);
  assert.equal(mainFloors.B3.rooms.length, 8);

  for (const [fk, fl] of Object.entries(mainFloors)) {
    for (const r of fl.rooms) {
      if (typeof r.x1 === 'number') {
        assert.ok(r.x2 > r.x1 && r.z2 > r.z1, `${fk} room ${r.name} has invalid dimensions`);
      } else {
        assert.ok(r.poly || r.polyArc || r.arcWedge, `${fk} room ${r.name} missing geometry`);
      }
    }
  }
});

test('T52 B1-A1 sloped ground ramp, B3-A2 level upper skybridge, and key FCSIT rooms align cleanly', () => {
  const floors = extractConst('../3d-floorplan.html', 'FLOORS');
  const bridges = extractConst('../3d-floorplan.html', 'BRIDGES');

  // Block origins: Block A [0,0], Block B [-1040,128]
  assert.deepEqual(floors.A1.origin, [0, 0]);
  assert.deepEqual(floors.B1.origin, [-1040, 128]);

  // Ground bridge connects B1 (-40, 420..463) to A1 (80, 560..605)
  assert.equal(bridges.ground.fromX, -40);
  assert.equal(bridges.ground.toX, 80);
  assert.equal(bridges.ground.fromZ1, 420);
  assert.equal(bridges.ground.fromZ2, 463);
  assert.equal(bridges.ground.toZ1, 560);
  assert.equal(bridges.ground.toZ2, 605);

  // Upper skybridge connects B3 (-160) to A2 (80) at z=553..596
  assert.equal(bridges.upper.x1, -160);
  assert.equal(bridges.upper.x2, 80);
  assert.equal(bridges.upper.z1, 553);
  assert.equal(bridges.upper.z2, 596);

  // Verify key rooms exist across blocks (A2 ML, B1 DK1/DK2/BT1-BT5/MM3-MM6/Pondok/Courtyard, B3 SL1/SL2)
  assert.ok(floors.A2.rooms.some((r) => r.code === 'ML'));
  assert.ok(floors.B1.rooms.some((r) => r.code === 'DK1'));
  assert.ok(floors.B1.rooms.some((r) => r.code === 'DK2'));
  assert.ok(floors.B1.rooms.some((r) => r.code === 'PONDOK'));
  assert.ok(floors.B1.rooms.some((r) => r.code === 'COURTYARD'));
  for (const code of ['BT1', 'BT2', 'BT3', 'BT4', 'BT5', 'MM3', 'MM4', 'MM5', 'MM6']) {
    assert.ok(floors.B1.rooms.some((r) => r.code === code), `Missing B1 room ${code}`);
  }
  assert.ok(floors.B3.rooms.some((r) => r.code === 'SL1'));
  assert.ok(floors.B3.rooms.some((r) => r.code === 'SL2'));
});

test('T53 static facility nodes and routing waypoints align with 1:1 FCSIT floor slabs and resolve all routes', () => {
  const floors = extractConst('../3d-floorplan.html', 'FLOORS');

  for (const node of STATIC_3D_FACILITY_NODES) {
    if (node.floorKey === 'OUTDOOR') continue;
    const bounds = getOutlineBoundsWorld(floors[node.floorKey]);
    assert.ok(
      node.x >= bounds.x1 && node.x <= bounds.x2 && node.y >= bounds.z1 && node.y <= bounds.z2,
      `Node ${node.facility_id} (${node.name}) at (${node.x}, ${node.y}) is outside ${node.floorKey} bounds (${bounds.x1.toFixed(2)}..${bounds.x2.toFixed(2)}, ${bounds.z1.toFixed(2)}..${bounds.z2.toFixed(2)})`
    );
    const wp = CAMPUS_3D_WAYPOINTS[node.waypointId];
    assert.ok(wp && wp.floorKey === node.floorKey, `Missing/mismatched waypoint for ${node.seedId}`);
  }

  for (const preset of PRESET_3D_ROUTES) {
    const route = findRouteToFacility(preset.startId, preset.facilityId);
    assert.equal(route.found, true, `Preset route ${preset.id} failed`);
    assert.ok(route.steps.length >= 2);
  }

  // Verify cross-block ground ramp route and upper skybridge route both resolve
  const lowLink = findShortest3DPath('b1-link', 'a1-link');
  assert.equal(lowLink.found, true);
  assert.deepEqual(lowLink.floorsVisited, ['B1', 'A1']);

  const skyRoute = findShortest3DPath('b3-bridge', 'a2-toilet');
  assert.equal(skyRoute.found, true);
  assert.deepEqual(skyRoute.floorsVisited, ['B3', 'A2']);
});

# T11 · FCSIT GPS survey register

The desktop survey records 20 map points across Block A, Block B, and surrounding outdoor grounds: 14 facilities in T07 categories (`toilet`, `water_dispenser`, `motorcycle_parking`) and 6 navigation landmarks. Coordinates are WGS84 decimal degrees in latitude–longitude order. OpenStreetMap provides three mapped points, Google Street View anchors the behind-Block-A motorcycle parking lot (150 motorbike lots per FCSIT facilities page), and the remaining indoor pins are provisional estimates from the project floor plan (`planToGps`). On-site confirmation of exact indoor water dispenser spots and opening hours remains pending before treating estimates as field measurements.

## Facilities with coordinates (14 T07 points)

| Seed ID | Facility | Building | Floor | Latitude | Longitude | Coordinate source |
| --- | --- | --- | --- | ---: | ---: | --- |
| `t-a1` | Block A L1 Toilet | Block A | Level 1 | 3.1281277 | 101.6505407 | [OSM 10818573863](https://www.openstreetmap.org/node/10818573863) (floor inferred from project plan) |
| `t-a2` | Block A L2 Women's Toilet | Block A | Level 2 | 3.128504 | 101.650699 | Project plan pin |
| `t-a3` | Block A L3 Men's Toilet | Block A | Level 3 | 3.128498 | 101.650636 | Project plan pin |
| `t-b1` | Block B L1 Northwest Toilet | Block B | Level 1 | 3.1285771 | 101.6501276 | [OSM 10818573864](https://www.openstreetmap.org/node/10818573864) (match and floor inferred from project plan) |
| `t-b1-central` | Block B L1 Central Toilet | Block B | Level 1 | 3.128403 | 101.650117 | Project plan, midpoint of east door edge |
| `t-b2` | Block B L2 Toilet | Block B | Level 2 | 3.128609 | 101.650334 | Project plan pin |
| `t-b3` | Block B L3 Toilet | Block B | Level 3 | 3.128581 | 101.650327 | Project plan pin |
| `w-a1` | Block A L1 Water Dispenser | Block A | Level 1 | 3.1281614 | 101.6504877 | [OSM 3830685717](https://www.openstreetmap.org/node/3830685717) |
| `mp-a-back` | Block A Back Motorcycle Parking | Block A (Back) | Outdoor | 3.128698 | 101.650472 | Google Street View anchor + [UM FCSIT Block A](https://fsktm.um.edu.my/facilities-a) (150 motorbike lots) |
| `w-a2` | Block A L2 Water Dispenser | Block A | Level 2 | 3.128438 | 101.650658 | Provisional floorplan estimate — pending on-site confirmation |
| `w-a3` | Block A L3 Water Dispenser | Block A | Level 3 | 3.128433 | 101.650608 | Provisional floorplan estimate — pending on-site confirmation |
| `w-b1` | Block B L1 Water Dispenser | Block B | Level 1 | 3.12835 | 101.650219 | Provisional floorplan estimate — pending on-site confirmation |
| `w-b2` | Block B L2 Water Dispenser | Block B | Level 2 | 3.128439 | 101.650132 | Provisional floorplan estimate — pending on-site confirmation |
| `w-b3` | Block B L3 Water Dispenser | Block B | Level 3 | 3.128581 | 101.65028 | Provisional floorplan estimate — pending on-site confirmation |

## DK and MM navigation landmarks (6 points)

DK1, DK2, and MM1–MM4 are shown as orientation points. Coordinates refer to the room interior or a representative point inside the lecture-hall wedge on the project plan. The T12 seed covers the three T07 facility categories.

| Landmark | Building | Floor | Latitude | Longitude |
| --- | --- | --- | ---: | ---: |
| DK1 | Block B | Level 1 | 3.128341 | 101.649939 |
| DK2 | Block B | Level 1 | 3.128478 | 101.649973 |
| MM1 | Block A | Level 2 | 3.128122 | 101.650712 |
| MM2 | Block A | Level 2 | 3.128334 | 101.650812 |
| MM3 | Block B | Level 1 | 3.128202 | 101.650029 |
| MM4 | Block B | Level 1 | 3.128213 | 101.650148 |

## Pending on-site field verification

- Confirm the exact motorcycle parking entrance coordinates behind Block A and verify whether front or west bays allow student motorcycles.
- Walk Block A (Levels 2–3) and Block B (Levels 1–3) to confirm exact dispenser positions, nearby landmarks, and operating hours. The observation report describes a main dispenser, a dispenser in a tight corridor, and a toilet in a narrow hallway, without GPS or unique room labels to match them yet. A low supply observation at lunch was historical and does not establish current status.

## T12 seed handoff

`database/seed_facilities.json` contains all 14 mapped T07 facilities above. Every record uses `"status": "operational"` as the baseline default to satisfy `FACILITY.status NOT NULL` in `database/schema.sql`, while `opening_hours` remains `null` for indoor facilities until confirmed. The `category` value is the corresponding T07 icon key (`toilet`, `water_dispenser`, `motorcycle_parking`). T13 can resolve the category key to its database ID directly. Keep the coordinate provenance in this file when refreshing the seed after on-site verification.

## Sources

- Spirit Systems, *WIA2006 FaciliMap Requirements Gathering Results & Output Report*, pp. 3–5.
- [FaciliMap 3D floor-plan preview](https://github.com/YJ0310/facilimap/blob/f1884f46c86c516d9477186768d79c8b72418933/facilimap_3d_floorplan.html), `SEED_RAW`, the room geometry, and `planToGps`.
- [UM FCSIT Block A](https://fsktm.um.edu.my/facilities-a), [Block B](https://fsktm.um.edu.my/facilities-b), and the [FCSIT undergraduate handbook](https://fsktm.um.edu.my/fsktm/doc/undergraduate/Handbook/UGHB2526.pdf), facilities and water purifiers.
- Map point data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.

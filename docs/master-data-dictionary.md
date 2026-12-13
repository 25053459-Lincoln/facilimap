# T08 · FaciliMap Master Data Dictionary

## DFD-to-SQLite mapping

| DFD data store | SQLite tables | Data represented |
| --- | --- | --- |
| D1 · Facilities | `FACILITY`, `CATEGORY` | Campus facility records and the shared categories used for map pins and filters. |
| D2 · Issue Reports | `ISSUE_REPORT`, `ADMIN_REVIEW_LOG` | Submitted issues, their current status, and the history of administrator review actions. |
| D3 · Users & Admins | `USER` | User identities and role information used to distinguish regular users from administrators. |

## Table and field definitions

The table names follow the repository README. The field names below are proposed logical names for the T05 schema. Match physical column names, SQL types, and constraints to the schema when it lands.

| Table | Proposed fields | Meaning |
| --- | --- | --- |
| `CATEGORY` | `category_id`, `name`, `icon_key` | Category identifier, display name, and marker lookup key. T07 defines Motorcycle Parking, Water Dispenser, and Toilet. |
| `FACILITY` | `facility_id`, `category_id`, `name`, `building`, `floor`, `latitude`, `longitude`, `opening_hours`, `status`, `last_verified_at`, `last_verified_by` (T23) | Facility identifier, category, display name, location and coordinates, hours, operational status, and the most recent verification time and admin actor. |
| `ISSUE_REPORT` | `report_id`, `reporter_user_id`, `facility_id`, `description`, `latitude`, `longitude`, `photo_ref`, `status`, `created_at` | Report identifier, reporter, linked facility when applicable, issue details, submitted pin location, optional photo reference, current status, and submission time. |
| `ADMIN_REVIEW_LOG` | `review_id`, `report_id`, `admin_user_id`, `previous_status`, `new_status`, `reviewed_at` | One review event, including the report reviewed, the reviewing administrator, the status change, and its timestamp. |
| `USER` | `user_id`, `role` | Stable account identifier and the role used to distinguish regular users from administrators. |

## Relationships

- Each facility belongs to one category. A category can be used by multiple facilities.
- T23 adds a nullable verifier reference from FACILITY to USER for the dedicated admin verify action. Existing verified timestamps can have an unknown actor.
- A report belongs to its submitting user and can reference a facility where applicable.
- Each review event references one report and one administrator from `USER`. A report can have multiple review events. `ISSUE_REPORT` holds the current status and `ADMIN_REVIEW_LOG` records the changes.

## T54 report migration handoff

The current `dev` schema retains the T08 report model. This section records the target fields from T54 and the current T36/T37 form contract. Confirm final storage names, nullability, and backfill rules against the migration SQL before updating the table definitions above.

| Concern | Current schema or form | T54 alignment |
| --- | --- | --- |
| Anonymous reporter | `ISSUE_REPORT.reporter_user_id` references `USER`. T36 sends an anonymous reporter identifier with the report request. | The planned `reporter_token_hash` represents the report's anonymous owner. Confirm the treatment of existing user-linked reports and how the original token is kept out of stored report data. |
| Linked facility | `facility_id` is a nullable foreign key. T36 offers a facility selection and a general campus option. | Preserve existing facility links through the rebuild. Confirm how a general report is represented when `facility_id` is absent. |
| Free-text location | The current report table has no `custom_location` column. | `custom_location` is planned for a reporter-supplied location label. Confirm which flows require it and the API field used to submit it. |
| Reported coordinates | SQLite stores `latitude` and `longitude`. The form displays `reported_lat` and `reported_lng`; its submission client currently sends `latitude` and `longitude`. | Align the T54 coordinate columns and API mapping. Preserve the reporter's chosen pin, including when a linked facility has different stored coordinates. |
| Report status and review history | The current report and review-log schema uses `pending`, `in_review`, `resolved`, and `rejected`. | Reconcile the stored values and historical review rows with the T35 workflow before documenting exact status mappings. |

The D2 mapping remains `ISSUE_REPORT` and `ADMIN_REVIEW_LOG`. Verify that the migration retains report IDs and existing review-log links. Confirm that the final schema and API use the same coordinate and status names.

## Sources

- Spirit Systems, *WIA2006 Task for Week 6*, “Diagram 0 DFD (Data Flow Diagram Level 0)”
- [FaciliMap README](https://github.com/YJ0310/facilimap#3-database-setup-database), database setup
- [T07 facility categories](https://github.com/YJ0310/facilimap/pull/1), category labels and icon keys

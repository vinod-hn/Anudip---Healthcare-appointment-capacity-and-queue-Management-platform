# Full-stack quality audit

## Scope

The audit covers all 11 HTML pages (landing, 4 patient screens, 3 reception
screens, 3 admin screens), shared JavaScript, stylesheets, the Express API,
SQLite persistence, and mobile responsiveness.

## Baseline & subsequent findings

- The original prototype lacked a package manifest, backend persistence, or automated tests.
- Admin capacity initially used a removed `slot.booked` property and displayed `NaN`.
- Confirmed appointments originally received queue tokens during initialization instead of at check-in.
- Calendar validation accepted normalized invalid dates such as February 31.
- `HealthcareState` did not expose `statuses`, causing `admin/appointments.html` to throw a `TypeError` on startup.
- `admin.js` contained a malformed CSS selector (`[data-close-doctor`) that prevented `admin/doctors.html` from initializing.
- `patient.js` fired 14 `/api/slots` requests per doctor synchronously inside `render()` and used UTC dates instead of local dates.
- Today's elapsed time slots remained selectable on patient booking and reception walk-in screens, causing avoidable server 400 errors.
- `reception.js` background polling re-focused the check-in detail panel and reset the walk-in time selector every 10 seconds.
- Navigating to **My booking** (`confirmation.html`) without `?id=` displayed an error instead of a booking lookup screen.
- Missing `favicon.ico` caused 404 console noise on browser page loads.

## Changes implemented

- Added Express 5 + SQLite (`better-sqlite3`) backend with `IMMEDIATE` transactions for capacity, duplicate-booking, schedule, and FIFO queue-order enforcement; wrapped upcoming slot generation in a transaction.
- Exposed `HealthcareState.statuses`, added local date/time helpers (`todayIso`, `isSlotPast`), and aligned `canBook()` with backend rules.
- Fixed `admin.js` selector syntax, added missing null guards, replaced `window.alert` error popups with inline banners and dialog error messages, and upgraded appointment rescheduling to populate valid open slots dynamically.
- Upgraded `doctors.html` to align duration bounds (`10–180` min) with backend validation and support custom departments via `<datalist>`.
- Fixed `patient.js` to use local dates, eliminated redundant slot polling in `nextOpenSlot()`, disabled elapsed slots on today's schedule, and added an interactive **Find your appointment** lookup + print/cancel actions on `confirmation.html`.
- Fixed `reception.js` to stop focus stealing and slot-dropdown resets during 10-second background refreshes, disable elapsed walk-in slots, and allow direct check-in from the live queue.
- Upgraded `frontend/index.html` into a role-based portal landing page with live clinic stats and added `frontend/assets/icons/favicon.svg` (plus `/favicon.ico` Express route).

## Executed validation

- `node --check` passed for all JavaScript files.
- `npm test` (`node --test`) passed: all API integration tests, SQLite persistence checks, and concurrent race tests pass.
- End-to-end browser verification across all 11 HTML pages confirmed zero console errors, zero 404 requests, working flows, and clean desktop + mobile layouts.

## Remaining limitations

- The demo has no authentication/authorization or audit trail. The server binds to `127.0.0.1` by default; do not expose it or enter real patient data.
- SQLite persistence is local to `data/healthcare.sqlite`.
- Cross-browser updates use 10-second periodic polling rather than WebSockets/SSE.
- GitHub Pages serves only static files and cannot host Express or SQLite.

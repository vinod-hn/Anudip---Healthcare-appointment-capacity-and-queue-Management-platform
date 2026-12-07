# Healthcare+ — Appointment Capacity & Queue Management Platform

Healthcare+ is a full-stack clinic appointment, capacity, and queue-management demonstration built with **vanilla HTML/CSS/JavaScript**, **Express.js**, and **SQLite** (`better-sqlite3`).

> **Demo notice:** This project is a demonstration built with fictional seed data. It does not include authentication, authorization, audit logging, or clinical/regulatory compliance controls. Do not enter real patient information or expose the server publicly.

---

## Features

### Patient Portal (`frontend/pages/patient/`)
- **Find a Doctor (`home.html`)**: Search active doctors by name or department, filter by department cards, view consultation duration, fees, and the next open time slot.
- **Doctor Availability (`doctor-details.html`)**: Browse 14 days of clinic schedules (Monday–Saturday, 09:00–13:00 and 14:00–17:00), with elapsed, full, and blocked slots clearly disabled.
- **Appointment Booking (`booking.html`)**: Client- and server-validated booking form with live capacity checks and duplicate-booking prevention.
- **Confirmation & Lookup (`confirmation.html`)**: Printable confirmation receipt, live status/token display, cancellation support, and appointment lookup by ID or 10-digit phone number.

### Reception Desk (`frontend/pages/reception/`)
- **Patient Check-in & Walk-ins (`check-in.html`)**: Search confirmed appointments by ID, name, or phone, assign sequential per-doctor queue tokens (`T001`, `T002`, ...), and register walk-in patients against open capacity.
- **Live Queue Management (`queue.html`)**: Real-time FIFO queue ordered by appointment time, check-in timestamp, and token, supporting `Check in`, `Call patient`, `Start consultation`, `Return to waiting`, `Skip`, and `Complete consultation` transitions.
- **Schedule & Capacity (`schedules.html`)**: View slot-level capacity and block/unblock empty slots for any doctor and date.

### Admin Workspace (`frontend/pages/admin/`)
- **Admin Dashboard (`dashboard.html`)**: Live KPI summary cards, workflow status breakdown, 14-day department capacity bars, and one-click **Reset demo data**.
- **Appointment Management (`appointments.html`)**: Search and filter appointments by keyword/phone, date, and status; inspect details; reschedule to valid open slots; cancel; or permanently delete records.
- **Doctor Management (`doctors.html`)**: Search the provider directory, add new doctors, edit profiles (department, consultation duration, fee), and toggle `active`/`inactive` status.

---

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3 (shared design tokens in `global.css` + role-specific stylesheets), ES5/ES6 browser JavaScript
- **Backend:** Node.js (`>=22.13`), Express 5, Helmet 8
- **Database:** SQLite via `better-sqlite3` (WAL mode, transactional capacity & queue-order enforcement)
- **Testing:** Node.js built-in test runner (`node --test`)

---

## Project Structure

```text
.
├── backend/
│   ├── app.js                  # Express API routes, validation, and static hosting
│   └── db.js                   # SQLite schema, indexes, seed data, and reset helper
├── frontend/
│   ├── index.html              # Portal landing page with live clinic snapshot
│   ├── assets/
│   │   ├── icons/favicon.svg   # Application icon / favicon
│   │   └── images/
│   ├── css/
│   │   ├── global.css          # Theme variables, typography, notices, base layout
│   │   ├── components.css      # Buttons, badges, navbars, sidebar, portal cards
│   │   ├── patient.css         # Patient portal & print receipt styles
│   │   ├── admin.css           # Admin dashboard, tables, and modal dialogs
│   │   ├── reception.css       # Reception check-in, schedule grid, and queue styles
│   │   └── responsive.css      # Mobile and tablet breakpoints
│   ├── js/
│   │   ├── shared-state.js     # API-backed state cache and periodic polling
│   │   ├── utils.js            # Date, fee, escaping, and formatting helpers
│   │   ├── main.js             # Skip link, patient navbar, and staff sidebar injection
│   │   ├── landing.js          # Landing page live clinic stats
│   │   ├── patient.js          # Patient search, slot selection, booking, and lookup
│   │   ├── admin.js            # Admin dashboard, appointments, and doctors logic
│   │   └── reception.js        # Schedule blocking, check-in, walk-ins, and live queue
│   └── pages/
│       ├── patient/            # home.html, doctor-details.html, booking.html, confirmation.html
│       ├── reception/          # check-in.html, queue.html, schedules.html
│       └── admin/              # dashboard.html, appointments.html, doctors.html
├── test/
│   └── api.test.js             # Integration tests for API, SQLite persistence, and concurrency
├── docs/
│   ├── README.md               # Documentation index
│   ├── api.md                  # REST API reference
│   ├── requirements.md         # Product scope and non-goals
│   ├── sprint-plan.md          # Team screen ownership
│   ├── ui-guidelines.md        # Visual and accessibility standards
│   ├── vinod-work.md           # Historical admin implementation notes
│   ├── quality-audit.md        # Audit findings, fixes, and test evidence
│   └── reference/              # Original Sprint 1 reference brief (PDF)
├── data/                       # Runtime SQLite database (gitignored, auto-created)
├── .github/workflows/          # GitHub Pages static preview workflow
├── .env.example                # Optional environment variable template
├── CONTRIBUTING.md             # Branching, style, and PR guidelines
├── index.html                  # Relative redirect to frontend/index.html
├── package.json                # Dependencies and npm scripts
└── server.js                   # Local HTTP server entry point (127.0.0.1)
```

---

## Getting Started

### Prerequisites
- **Node.js 22.13 or newer**

### Install, Test, and Run

```powershell
npm install
npm test
npm start
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

- `npm start` starts the Express server on `127.0.0.1:3000` (override port with `PORT`).
- `npm run dev` starts the server with `node --watch` for automatic restarts during development.
- `npm test` runs the `node --test` API & SQLite integration test suite against in-memory and temporary databases.
- On first startup, `data/healthcare.sqlite` is automatically created and seeded with 3 fictional doctors (`DOC001`–`DOC003`) and 3 sample appointments (`APT1001`–`APT1003`).
- Click **Reset demo data** on the Admin Dashboard at any time to restore the initial fictional seed records.

---

## API Overview

All endpoints live under `/api` and return JSON errors in `{ "error": "..." }` format. See [`docs/api.md`](docs/api.md) for full request/response details.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/state` | Fetch doctors, upcoming 14-day slots, and all appointments |
| `GET` | `/api/slots?doctorId=...&date=YYYY-MM-DD` | Generate/read slots for an active doctor and date |
| `GET` | `/api/appointments/:id` | Fetch a single appointment by ID |
| `POST` | `/api/appointments` | Book an appointment (server-validated) |
| `POST` | `/api/walk-ins` | Register a walk-in appointment |
| `POST` | `/api/appointments/:id/check-in` | Check in a confirmed appointment and assign a token |
| `PATCH` | `/api/appointments/:id/status` | Transition appointment status (`waiting`, `called`, `in_consultation`, `completed`, `skipped`, `cancelled`) |
| `PATCH` | `/api/appointments/:id/reschedule` | Move a non-final appointment to another open date/time |
| `DELETE` | `/api/appointments/:id` | Permanently delete an appointment |
| `PATCH` | `/api/slots/:doctorId/:date/:time` | Block or unblock an empty slot |
| `POST` | `/api/doctors` | Add a new doctor |
| `PATCH` | `/api/doctors/:id` | Update doctor details or active/inactive status |
| `POST` | `/api/reset` | Reset database to fictional seed data |

### Enforced Business Rules
- **Clinic hours:** Monday–Saturday, `09:00–13:00` and `14:00–17:00`; Sundays are closed.
- **Slot capacity & concurrency:** Bookings run inside SQLite `IMMEDIATE` transactions so concurrent requests cannot overbook a slot.
- **Duplicate prevention:** A patient phone number cannot hold more than one active (non-cancelled) appointment with the same doctor on the same date.
- **No past bookings:** Dates before today and elapsed times on today's date are rejected.
- **Slot blocking:** Only empty slots (`booked === 0`) can be blocked.
- **Queue ordering:** Only `confirmed` appointments receive a sequential per-doctor/per-day token (`T001`, `T002`, ...) at check-in, and waiting patients must be called in scheduled time + check-in order while no other patient is currently `called` or `in_consultation`.

---

## Hosting & Deployment

### Free Full-Stack Hosting (Render — Recommended, No Credit Card)
This repository includes a [`render.yaml`](render.yaml) Blueprint and cloud-ready host binding in [`server.js`](server.js) (`0.0.0.0` when `PORT` is provided, `/api/health` health check, automatic SQLite seed on startup):

1. Sign in at [render.com](https://render.com) with your GitHub account.
2. Click **New +** &rarr; **Blueprint** (or **Web Service**) and select this repository (`main` branch).
3. Render automatically reads `render.yaml` (`npm install`, `npm start`, Node `22.13.0`, `/api/health`) and deploys the full Express + SQLite + frontend app on a free `https://*.onrender.com` URL.

> Note: On free-tier ephemeral instances, the SQLite database automatically re-initializes with the fictional seed data after a spin-down or redeploy.

### GitHub Pages (Static Frontend Only)
GitHub Pages publishes only static files and cannot run Express or SQLite. A Pages deployment will therefore show the backend-unavailable notice. Use Render or another Node.js host for the live full-stack application, and add authentication and privacy/security controls before any real data is used.

---

## Documentation

- [`docs/README.md`](docs/README.md) — Documentation index
- [`docs/api.md`](docs/api.md) — Complete REST API reference
- [`docs/requirements.md`](docs/requirements.md) — Product scope and constraints
- [`docs/ui-guidelines.md`](docs/ui-guidelines.md) — Shared visual & accessibility rules
- [`docs/quality-audit.md`](docs/quality-audit.md) — Audit log and verification results
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — Contribution workflow and conventions

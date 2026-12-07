# REST API Reference

Base URL (local default): `http://127.0.0.1:3000/api`

All JSON request bodies are limited to `16kb` and validated on the server. Errors return an HTTP `4xx`/`5xx` status code with `{ "error": "Human-readable message" }`.

---

## Health & State

### `GET /api/health`
Returns `{ "status": "ok" }`.

### `GET /api/state`
Ensures slots exist for all active doctors for the next 14 days (Monday–Saturday) and returns:
```json
{
  "doctors": [
    {
      "id": "DOC001",
      "name": "Dr. Ananya Rao",
      "department": "General Medicine",
      "consultationMinutes": 15,
      "fee": 500,
      "status": "active"
    }
  ],
  "slots": [
    {
      "doctorId": "DOC001",
      "date": "2026-12-08",
      "time": "09:00",
      "capacity": 1,
      "blocked": false
    }
  ],
  "appointments": [
    {
      "id": "APT1001",
      "patientName": "Demo Patient",
      "phone": "9000000000",
      "doctorId": "DOC001",
      "department": "General Medicine",
      "date": "2026-12-08",
      "time": "10:00",
      "status": "confirmed",
      "token": null,
      "walkIn": false,
      "createdAt": "2026-12-07T11:00:00.000Z",
      "checkedInAt": null,
      "calledAt": null,
      "consultationStartedAt": null,
      "completedAt": null
    }
  ]
}
```

### `GET /api/slots?doctorId=DOC001&date=YYYY-MM-DD`
Generates (if needed) and returns the schedule slots for an active doctor on the given date. Returns `[]` on Sundays.

---

## Appointments & Walk-ins

### `GET /api/appointments/:id`
Returns a single appointment object or `404`.

### `POST /api/appointments`
Creates a confirmed appointment (`201 Created`).
```json
{
  "patientName": "Aarav Sharma",
  "phone": "9876543210",
  "doctorId": "DOC001",
  "date": "2026-12-08",
  "time": "09:00"
}
```
Validation rules:
- `patientName`: 2–120 characters (whitespace normalized)
- `phone`: 10 digits (non-digits stripped)
- `doctorId`: must belong to an `active` doctor
- `date` / `time`: valid calendar date, not in the past, not an elapsed time today, within clinic hours, slot unblocked with available capacity, and no active duplicate appointment for `(phone, doctorId, date)`.

### `POST /api/walk-ins`
Same validation as `POST /api/appointments`, creating an appointment with `"walkIn": true`.

### `POST /api/appointments/:id/check-in`
Transitions a `confirmed` appointment to `waiting`, assigns the next sequential per-doctor/per-day token (`T001`, `T002`, ...), and records `checkedInAt`.

### `PATCH /api/appointments/:id/status`
Body: `{ "status": "<nextStatus>" }`

Allowed transitions:
- Non-final (`confirmed`, `checked_in`, `waiting`, `called`, `in_consultation`) -> `cancelled`
- `waiting` -> `called` | `skipped`
- `called` -> `in_consultation` | `waiting` | `skipped`
- `in_consultation` -> `completed`

Calling a waiting patient enforces:
1. No other appointment for that doctor and date is currently `called` or `in_consultation`.
2. The earliest scheduled `waiting` patient (ordered by `time`, `checkedInAt`, `token`) must be called first.

### `PATCH /api/appointments/:id/reschedule`
Body: `{ "date": "YYYY-MM-DD", "time": "HH:MM" }`

Moves any non-final appointment to another valid, unblocked, available slot.

### `DELETE /api/appointments/:id`
Permanently deletes the appointment (`204 No Content`).

---

## Slots, Doctors & Reset

### `PATCH /api/slots/:doctorId/:date/:time`
Body: `{ "blocked": true | false }`

Blocks or unblocks an existing slot. Blocking is rejected (`409`) if the slot already has active bookings.

### `POST /api/doctors`
Creates an active doctor (`201 Created`).
```json
{
  "name": "Dr. Priya Nair",
  "department": "Pediatrics",
  "consultationMinutes": 15,
  "fee": 600
}
```
- `consultationMinutes`: integer `10`–`180`
- `fee`: non-negative integer `0`–`1000000`

### `PATCH /api/doctors/:id`
Updates any subset of `name`, `department`, `consultationMinutes`, `fee`, and `status` (`"active"` or `"inactive"`).

### `POST /api/reset`
Restores the SQLite database to the initial 3 doctors, 3 seed slots, and 3 sample appointments.

# Healthcare+ Requirements

Healthcare+ is a full-stack demonstration for appointment capacity and queue
management. The vanilla HTML/CSS/JavaScript frontend uses an Express API and
SQLite database. The application is restricted to fictional demo data and is
not suitable for real patient information or clinical operations.

## Screens

1. Patient home / find a doctor
2. Doctor details and availability
3. Patient appointment booking
4. Booking confirmation
5. Admin dashboard
6. Appointment management
7. Doctor management
8. Schedule / capacity management
9. Receptionist patient check-in
10. Live queue management

All screens remain connected through relative links and the shared
`HealthcareState` client cache, which loads and mutates data through the
backend. SQLite is the persistent source of truth. Server-side validation
enforces appointment capacity, duplicate-booking, schedule, and queue-order
rules. Browser pages refresh shared state periodically.

The API and development run commands are documented in the root
[README](../README.md). GitHub Pages serves static files only and cannot run
the backend.

Authentication, authorization, audit logging, real-time push updates, and
production privacy/compliance controls are out of scope. Never expose the
unauthenticated demo backend publicly or use it with real patient information.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, beforeEach, test } = require("node:test");
const { createApp } = require("../backend/app");
const { createDatabase } = require("../backend/db");

let app;
let server;
let baseUrl;

beforeEach(async () => {
  app = createApp({ databasePath: ":memory:" });
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  app.locals.db.close();
});

async function request(path, options) {
  const response = await fetch(baseUrl + path, {
    ...options,
    headers: {
      ...(options && options.headers),
      ...(options && options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options && options.body ? JSON.stringify(options.body) : undefined,
  });
  return {
    response,
    body: response.status === 204 ? null : await response.json(),
  };
}

async function futureDate() {
  const { body } = await request("/api/state");
  const today = new Date();
  const todayString = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  return body.slots.find((slot) => slot.doctorId === "DOC002" && slot.date > todayString).date;
}

test("serves a seeded state and frontend from Express", async () => {
  const { response: health, body: healthBody } = await request("/api/health");
  assert.equal(health.status, 200);
  assert.deepEqual(healthBody, { status: "ok" });

  const { response, body } = await request("/api/state");
  assert.equal(response.status, 200);
  assert.equal(body.doctors.length, 3);
  assert.equal(body.appointments.length, 3);
  assert.ok(body.slots.some((slot) => slot.date >= new Date().toISOString().slice(0, 10)));

  const frontend = await fetch(baseUrl + "/pages/patient/home.html");
  assert.equal(frontend.status, 200);
  assert.match(await frontend.text(), /Find the right care for you/);
});

test("can inspect historical schedules without allowing historical bookings", async () => {
  const { response, body } = await request(
    "/api/slots?doctorId=DOC001&date=2026-01-02",
  );
  assert.equal(response.status, 200);
  assert.ok(body.length > 0);

  const booking = await request("/api/appointments", {
    method: "POST",
    body: {
      patientName: "Historical Test",
      phone: "9555555555",
      doctorId: "DOC001",
      date: "2026-01-02",
      time: "09:00",
    },
  });
  assert.equal(booking.response.status, 400);
});

test("persists SQLite changes across database reopen", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "healthcare-plus-"));
  const databasePath = path.join(directory, "test.sqlite");
  try {
    const first = createDatabase(databasePath);
    first.prepare("UPDATE doctors SET name = ? WHERE id = ?")
      .run("Dr. Persisted Test", "DOC001");
    first.close();

    const reopened = createDatabase(databasePath);
    assert.equal(
      reopened.prepare("SELECT name FROM doctors WHERE id = ?").get("DOC001").name,
      "Dr. Persisted Test",
    );
    reopened.close();
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("books an appointment with server-side validation and persistence", async () => {
  const date = await futureDate();
  const { response, body } = await request("/api/appointments", {
    method: "POST",
    body: {
      patientName: "  Test Patient  ",
      phone: "9111111111",
      doctorId: "DOC002",
      date,
      time: "09:00",
    },
  });
  assert.equal(response.status, 201);
  assert.equal(body.id, "APT1004");
  assert.equal(body.patientName, "Test Patient");
  assert.equal(body.status, "confirmed");
  assert.equal(body.token, null);

  const { body: state } = await request("/api/state");
  assert.ok(state.appointments.some((appointment) => appointment.id === body.id));
});

test("rejects duplicate appointments and invalid patient input", async () => {
  const { body: initialState } = await request("/api/state");
  const date = initialState.appointments[0].date;
  const duplicate = await request("/api/appointments", {
    method: "POST",
    body: {
      patientName: "Demo Patient",
      phone: "9000000000",
      doctorId: "DOC001",
      date,
      time: "10:00",
    },
  });
  assert.equal(duplicate.response.status, 409);

  const invalid = await request("/api/appointments", {
    method: "POST",
    body: { patientName: "A", phone: "123", doctorId: "DOC001", date, time: "09:00" },
  });
  assert.equal(invalid.response.status, 400);
});

test("enforces slot capacity when booking requests race", async () => {
  const date = await futureDate();
  const payload = (phone) => ({
    patientName: "Capacity Test",
    phone,
    doctorId: "DOC002",
    date,
    time: "11:00",
  });
  const attempts = await Promise.all([
    request("/api/appointments", { method: "POST", body: payload("9222222222") }),
    request("/api/appointments", { method: "POST", body: payload("9333333333") }),
  ]);
  assert.equal(attempts.filter((attempt) => attempt.response.status === 201).length, 1);
  assert.equal(attempts.filter((attempt) => attempt.response.status === 409).length, 1);
});

test("assigns queue tokens at check-in and enforces queue order", async () => {
  const { response: checkInResponse, body: checkedIn } = await request(
    "/api/appointments/APT1001/check-in",
    { method: "POST" },
  );
  assert.equal(checkInResponse.status, 200);
  assert.equal(checkedIn.status, "waiting");
  assert.equal(checkedIn.token, "T001");

  const duplicateCheckIn = await request("/api/appointments/APT1001/check-in", {
    method: "POST",
  });
  assert.equal(duplicateCheckIn.response.status, 409);

  const secondCheckIn = await request("/api/appointments/APT1002/check-in", {
    method: "POST",
  });
  assert.equal(secondCheckIn.body.token, "T002");

  const outOfOrder = await request("/api/appointments/APT1002/status", {
    method: "PATCH",
    body: { status: "called" },
  });
  assert.equal(outOfOrder.response.status, 409);

  const called = await request("/api/appointments/APT1001/status", {
    method: "PATCH",
    body: { status: "called" },
  });
  assert.equal(called.response.status, 200);
  assert.equal(called.body.status, "called");
});

test("supports walk-ins and rescheduling through the API", async () => {
  const { body: initialState } = await request("/api/state");
  const date = initialState.appointments[0].date;
  const movedDate = new Date();
  movedDate.setDate(movedDate.getDate() + 2);
  while (movedDate.getDay() === 0) movedDate.setDate(movedDate.getDate() + 1);
  const targetDate = [
    movedDate.getFullYear(),
    String(movedDate.getMonth() + 1).padStart(2, "0"),
    String(movedDate.getDate()).padStart(2, "0"),
  ].join("-");

  const rescheduled = await request("/api/appointments/APT1001/reschedule", {
    method: "PATCH",
    body: { date: targetDate, time: "09:00" },
  });
  assert.equal(rescheduled.response.status, 200);
  assert.equal(rescheduled.body.date, targetDate);
  assert.equal(rescheduled.body.status, "confirmed");

  const walkIn = await request("/api/walk-ins", {
    method: "POST",
    body: {
      patientName: "Walk-in Test",
      phone: "9666666666",
      doctorId: "DOC001",
      date,
      time: "09:00",
    },
  });
  assert.equal(walkIn.response.status, 201);
  assert.equal(walkIn.body.walkIn, true);
  assert.equal(walkIn.body.token, null);
});

test("blocks only empty schedule slots and refuses bookings there", async () => {
  const { body: initialState } = await request("/api/state");
  const date = initialState.appointments[0].date;
  const blocked = await request(`/api/slots/DOC002/${date}/09%3A00`, {
    method: "PATCH",
    body: { blocked: true },
  });
  assert.equal(blocked.response.status, 200);
  assert.equal(blocked.body.blocked, true);

  const booking = await request("/api/appointments", {
    method: "POST",
    body: {
      patientName: "Blocked Slot Patient",
      phone: "9444444444",
      doctorId: "DOC002",
      date,
      time: "09:00",
    },
  });
  assert.equal(booking.response.status, 409);

  const occupiedSlot = await request(`/api/slots/DOC001/${date}/10%3A15`, {
    method: "PATCH",
    body: { blocked: true },
  });
  assert.equal(occupiedSlot.response.status, 409);
});

test("supports doctor management, appointment cancellation, and reset", async () => {
  const { response: created, body: doctor } = await request("/api/doctors", {
    method: "POST",
    body: {
      name: "Dr. Test",
      department: "Testing",
      consultationMinutes: 15,
      fee: 100,
    },
  });
  assert.equal(created.status, 201);

  const updated = await request(`/api/doctors/${doctor.id}`, {
    method: "PATCH",
    body: { status: "inactive" },
  });
  assert.equal(updated.body.status, "inactive");

  const cancelled = await request("/api/appointments/APT1001/status", {
    method: "PATCH",
    body: { status: "cancelled" },
  });
  assert.equal(cancelled.body.status, "cancelled");

  const reset = await request("/api/reset", { method: "POST" });
  assert.equal(reset.response.status, 200);
  const { body: state } = await request("/api/state");
  assert.equal(state.doctors.length, 3);
  assert.equal(state.appointments.length, 3);
});

test("returns clear client errors for missing records and malformed JSON", async () => {
  const missing = await request("/api/appointments/does-not-exist/check-in", {
    method: "POST",
  });
  assert.equal(missing.response.status, 404);
  assert.match(missing.body.error, /not found/i);

  const malformed = await fetch(baseUrl + "/api/appointments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid",
  });
  assert.equal(malformed.status, 400);
  assert.match((await malformed.json()).error, /valid json/i);
});

test("fetches a single appointment by ID and serves the favicon", async () => {
  const { response, body } = await request("/api/appointments/APT1001");
  assert.equal(response.status, 200);
  assert.equal(body.id, "APT1001");
  assert.equal(body.patientName, "Demo Patient");

  const missing = await request("/api/appointments/NOT_FOUND");
  assert.equal(missing.response.status, 404);

  const favicon = await fetch(baseUrl + "/favicon.ico");
  assert.equal(favicon.status, 200);
});

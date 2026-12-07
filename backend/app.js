const express = require("express");
const helmet = require("helmet");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase, resetDatabase } = require("./db");

const STATUSES = [
  "confirmed",
  "checked_in",
  "waiting",
  "called",
  "in_consultation",
  "completed",
  "cancelled",
  "skipped",
];
const FINAL_STATUSES = ["cancelled", "completed", "skipped"];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function today() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;
}

function validTime(value) {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function toDoctor(row) {
  return {
    id: row.id,
    name: row.name,
    department: row.department,
    consultationMinutes: row.consultation_minutes,
    fee: row.fee,
    status: row.status,
  };
}

function toSlot(row) {
  return {
    doctorId: row.doctor_id,
    date: row.date,
    time: row.time,
    capacity: row.capacity,
    blocked: Boolean(row.blocked),
  };
}

function toAppointment(row) {
  return {
    id: row.id,
    patientName: row.patient_name,
    phone: row.phone,
    doctorId: row.doctor_id,
    department: row.department,
    date: row.date,
    time: row.time,
    status: row.status,
    token: row.token,
    walkIn: Boolean(row.walk_in),
    createdAt: row.created_at,
    checkedInAt: row.checked_in_at,
    calledAt: row.called_at,
    consultationStartedAt: row.consultation_started_at,
    completedAt: row.completed_at,
  };
}

function createApp(options = {}) {
  const db = options.db || createDatabase(
    options.databasePath || path.join(__dirname, "..", "data", "healthcare.sqlite"),
  );
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(express.json({ limit: "16kb" }));

  const doctorById = db.prepare("SELECT * FROM doctors WHERE id = ?");
  const slotByKey = db.prepare(
    "SELECT * FROM slots WHERE doctor_id = ? AND date = ? AND time = ?",
  );
  const appointmentById = db.prepare("SELECT * FROM appointments WHERE id = ?");

  function getDoctor(id, activeOnly = false) {
    const row = doctorById.get(id);
    if (!row || (activeOnly && row.status !== "active")) {
      throw new HttpError(404, "Doctor not found or inactive.");
    }
    return row;
  }

  function getAppointment(id) {
    const row = appointmentById.get(id);
    if (!row) throw new HttpError(404, "Appointment not found.");
    return row;
  }

  function ensureSlots(doctorId, date) {
    const doctor = getDoctor(doctorId, true);
    if (!validDate(date)) {
      throw new HttpError(400, "Choose a valid appointment date.");
    }
    const weekday = new Date(date + "T00:00:00").getDay();
    if (weekday === 0) return [];

    const insertSlot = db.prepare(`
      INSERT OR IGNORE INTO slots (doctor_id, date, time, capacity, blocked)
      VALUES (?, ?, ?, 1, 0)
    `);
    const duration = doctor.consultation_minutes;
    [[540, 780], [840, 1020]].forEach(([start, end]) => {
      for (let minute = start; minute + duration <= end; minute += duration) {
        const time = String(Math.floor(minute / 60)).padStart(2, "0") +
          ":" + String(minute % 60).padStart(2, "0");
        insertSlot.run(doctorId, date, time);
      }
    });

    return db.prepare(`
      SELECT * FROM slots
      WHERE doctor_id = ? AND date = ?
      ORDER BY time
    `).all(doctorId, date);
  }

  function ensureUpcomingSlots() {
    const doctors = db.prepare(
      "SELECT id FROM doctors WHERE status = 'active'",
    ).all();
    const generateAll = db.transaction(() => {
      for (let offset = 0; offset < 14; offset += 1) {
        const date = new Date();
        date.setDate(date.getDate() + offset);
        const dateString = [
          date.getFullYear(),
          String(date.getMonth() + 1).padStart(2, "0"),
          String(date.getDate()).padStart(2, "0"),
        ].join("-");
        if (date.getDay() !== 0) {
          doctors.forEach(({ id }) => ensureSlots(id, dateString));
        }
      }
    });
    generateAll();
  }

  function slotAvailability(doctorId, date, time) {
    const slot = slotByKey.get(doctorId, date, time);
    if (!slot) return null;
    const booked = db.prepare(`
      SELECT COUNT(*) AS count FROM appointments
      WHERE doctor_id = ? AND date = ? AND time = ? AND status != 'cancelled'
    `).get(doctorId, date, time).count;
    return {
      ...toSlot(slot),
      booked,
      available: Math.max(0, slot.capacity - booked),
    };
  }

  function validPatient(input) {
    const patientName = String(input.patientName || "").trim().replace(/\s+/g, " ");
    const phone = String(input.phone || "").replace(/\D/g, "");
    if (patientName.length < 2 || patientName.length > 120) {
      throw new HttpError(400, "Enter a patient name between 2 and 120 characters.");
    }
    if (!/^\d{10}$/.test(phone)) {
      throw new HttpError(400, "Enter a valid 10-digit phone number.");
    }
    return { patientName, phone };
  }

  function assertBookable(doctorId, date, time, phone, currentAppointmentId) {
    getDoctor(doctorId, true);
    if (!validDate(date) || date < today()) {
      throw new HttpError(400, "Choose today or a future date.");
    }
    if (!validTime(time)) throw new HttpError(400, "Choose a valid appointment time.");
    if (date === today()) {
      const currentTime = new Date();
      const now = String(currentTime.getHours()).padStart(2, "0") +
        ":" + String(currentTime.getMinutes()).padStart(2, "0");
      if (time <= now) {
        throw new HttpError(400, "Choose a time that has not already passed.");
      }
    }
    const slots = ensureSlots(doctorId, date);
    const slot = slots.find((item) => item.time === time);
    if (!slot) {
      throw new HttpError(400, "This time is outside the doctor's working schedule.");
    }
    const availability = slotAvailability(doctorId, date, time);
    if (availability.blocked) throw new HttpError(409, "This slot is blocked.");
    const currentUsesSlot = currentAppointmentId &&
      db.prepare(`
        SELECT 1 FROM appointments
        WHERE id = ? AND doctor_id = ? AND date = ? AND time = ?
      `).get(currentAppointmentId, doctorId, date, time);
    if (availability.available + (currentUsesSlot ? 1 : 0) < 1) {
      throw new HttpError(409, "This slot is fully occupied. Please choose another time.");
    }
    const duplicate = db.prepare(`
      SELECT id FROM appointments
      WHERE phone = ? AND doctor_id = ? AND date = ?
        AND status != 'cancelled' AND id != COALESCE(?, '')
      LIMIT 1
    `).get(phone, doctorId, date, currentAppointmentId || "");
    if (duplicate) {
      throw new HttpError(409, "This patient already has an active appointment with this doctor on this date.");
    }
  }

  function createAppointment(input, walkIn = false) {
    const { patientName, phone } = validPatient(input);
    const doctorId = String(input.doctorId || "");
    const date = String(input.date || "");
    const time = String(input.time || "");
    const insert = db.prepare(`
      INSERT INTO appointments
        (id, patient_name, phone, doctor_id, department, date, time, status, token, walk_in)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', NULL, ?)
    `);
    const updateSequence = db.prepare(`
      INSERT INTO metadata (key, value) VALUES ('next_appointment', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);

    const create = db.transaction(() => {
      const doctor = getDoctor(doctorId, true);
      assertBookable(doctor.id, date, time, phone);
      const next = db.prepare(
        "SELECT value FROM metadata WHERE key = 'next_appointment'",
      ).get();
      const sequence = Number(next && next.value) || 1001;
      const id = "APT" + String(sequence).padStart(4, "0");
      insert.run(id, patientName, phone, doctor.id, doctor.department, date, time, walkIn ? 1 : 0);
      updateSequence.run(String(sequence + 1));
      return id;
    });
    return toAppointment(getAppointment(create.immediate()));
  }

  function updateStatus(id, nextStatus) {
    const update = db.transaction(() => {
    const appointment = getAppointment(id);
    const transitions = {
      waiting: ["called", "skipped"],
      called: ["in_consultation", "waiting", "skipped"],
      in_consultation: ["completed"],
    };
    if (!(transitions[appointment.status] || []).includes(nextStatus)) {
      throw new HttpError(409, "That queue action is not valid for this appointment.");
    }

    if (nextStatus === "called") {
      const active = db.prepare(`
        SELECT id FROM appointments
        WHERE doctor_id = ? AND date = ?
          AND status IN ('called', 'in_consultation') AND id != ?
        LIMIT 1
      `).get(appointment.doctor_id, appointment.date, id);
      if (active) {
        throw new HttpError(409, "Finish or return the currently called patient before calling another patient.");
      }

      const first = db.prepare(`
        SELECT id, patient_name, time FROM appointments
        WHERE doctor_id = ? AND date = ? AND status = 'waiting'
        ORDER BY time, COALESCE(checked_in_at, created_at), token
        LIMIT 1
      `).get(appointment.doctor_id, appointment.date);
      if (first && first.id !== id) {
        throw new HttpError(409, `Call the earliest scheduled waiting patient first: ${first.patient_name}, ${first.time}.`);
      }
    }

    if (nextStatus === "in_consultation") {
      const inConsultation = db.prepare(`
        SELECT id FROM appointments
        WHERE doctor_id = ? AND date = ? AND status = 'in_consultation' AND id != ?
        LIMIT 1
      `).get(appointment.doctor_id, appointment.date, id);
      if (inConsultation) {
        throw new HttpError(409, "This doctor already has a consultation in progress.");
      }
    }

    const timestamp = new Date().toISOString();
    const fields = {
      called: ["called_at", timestamp],
      in_consultation: ["consultation_started_at", timestamp],
      completed: ["completed_at", timestamp],
    };
    if (fields[nextStatus]) {
      db.prepare(`UPDATE appointments SET status = ?, ${fields[nextStatus][0]} = ? WHERE id = ?`)
        .run(nextStatus, timestamp, id);
    } else {
      db.prepare("UPDATE appointments SET status = ? WHERE id = ?").run(nextStatus, id);
    }
    return toAppointment(getAppointment(id));
    });
    return update.immediate();
  }

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

  app.get("/api/state", (_req, res) => {
    ensureUpcomingSlots();
    res.json({
      doctors: db.prepare("SELECT * FROM doctors ORDER BY name").all().map(toDoctor),
      slots: db.prepare("SELECT * FROM slots ORDER BY date, time").all().map(toSlot),
      appointments: db.prepare("SELECT * FROM appointments ORDER BY date, time, id").all().map(toAppointment),
    });
  });

  app.get("/api/slots", (req, res) => {
    const slots = ensureSlots(String(req.query.doctorId || ""), String(req.query.date || ""));
    res.json(slots.map(toSlot));
  });

  app.get("/api/appointments/:id", (req, res) => {
    res.json(toAppointment(getAppointment(req.params.id)));
  });

  app.post("/api/appointments", (req, res) => {
    const appointment = createAppointment(req.body || {});
    res.status(201).json(appointment);
  });

  app.post("/api/appointments/:id/check-in", (req, res) => {
    const checkIn = db.transaction(() => {
      const appointment = getAppointment(req.params.id);
      if (appointment.status !== "confirmed") {
        throw new HttpError(409, "Only confirmed appointments can be checked in.");
      }
      const highest = db.prepare(`
        SELECT MAX(CAST(SUBSTR(token, 2) AS INTEGER)) AS token
        FROM appointments WHERE doctor_id = ? AND date = ?
      `).get(appointment.doctor_id, appointment.date).token || 0;
      const token = "T" + String(highest + 1).padStart(3, "0");
      db.prepare(`
        UPDATE appointments SET status = 'waiting', token = ?, checked_in_at = ?
        WHERE id = ?
      `).run(token, new Date().toISOString(), appointment.id);
      return toAppointment(getAppointment(appointment.id));
    });
    res.json(checkIn.immediate());
  });

  app.post("/api/walk-ins", (req, res) => {
    res.status(201).json(createAppointment(req.body || {}, true));
  });

  app.patch("/api/appointments/:id/status", (req, res) => {
    const { status } = req.body || {};
    if (!STATUSES.includes(status)) throw new HttpError(400, "Invalid appointment status.");
    const appointment = getAppointment(req.params.id);
    if (status === "cancelled") {
      if (FINAL_STATUSES.includes(appointment.status)) {
        throw new HttpError(409, "This appointment cannot be cancelled.");
      }
      db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").run(appointment.id);
      return res.json(toAppointment(getAppointment(appointment.id)));
    }
    res.json(updateStatus(appointment.id, status));
  });

  app.patch("/api/appointments/:id/reschedule", (req, res) => {
    const { date, time } = req.body || {};
    const reschedule = db.transaction(() => {
      const appointment = getAppointment(req.params.id);
      if (FINAL_STATUSES.includes(appointment.status)) {
        throw new HttpError(409, "This appointment cannot be rescheduled.");
      }
      assertBookable(
        appointment.doctor_id,
        String(date || ""),
        String(time || ""),
        appointment.phone,
        appointment.id,
      );
      db.prepare("UPDATE appointments SET date = ?, time = ? WHERE id = ?")
        .run(date, time, appointment.id);
      return toAppointment(getAppointment(appointment.id));
    });
    res.json(reschedule.immediate());
  });

  app.delete("/api/appointments/:id", (req, res) => {
    const appointment = getAppointment(req.params.id);
    db.prepare("DELETE FROM appointments WHERE id = ?").run(appointment.id);
    res.status(204).end();
  });

  app.patch("/api/slots/:doctorId/:date/:time", (req, res) => {
    const { blocked } = req.body || {};
    if (typeof blocked !== "boolean") {
      throw new HttpError(400, "The blocked field must be a boolean.");
    }
    const slot = slotByKey.get(req.params.doctorId, req.params.date, req.params.time);
    if (!slot) throw new HttpError(404, "Slot not found in the doctor's schedule.");
    const updateSlot = db.transaction(() => {
      const availability = slotAvailability(req.params.doctorId, req.params.date, req.params.time);
      if (blocked && availability.booked > 0) {
        throw new HttpError(409, "Cannot block a slot that already has appointments.");
      }
      db.prepare(`
        UPDATE slots SET blocked = ?
        WHERE doctor_id = ? AND date = ? AND time = ?
      `).run(blocked ? 1 : 0, req.params.doctorId, req.params.date, req.params.time);
    });
    updateSlot.immediate();
    res.json(toSlot(slotByKey.get(req.params.doctorId, req.params.date, req.params.time)));
  });

  app.post("/api/doctors", (req, res) => {
    const doctor = normalizeDoctor(req.body || {});
    const id = "DOC" + randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    db.prepare(`
      INSERT INTO doctors (id, name, department, consultation_minutes, fee, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, doctor.name, doctor.department, doctor.consultationMinutes, doctor.fee, "active");
    res.status(201).json(toDoctor(doctorById.get(id)));
  });

  app.patch("/api/doctors/:id", (req, res) => {
    const existing = toDoctor(getDoctor(req.params.id));
    const doctor = normalizeDoctor({ ...existing, ...(req.body || {}) });
    db.prepare(`
      UPDATE doctors SET name = ?, department = ?, consultation_minutes = ?, fee = ?, status = ?
      WHERE id = ?
    `).run(doctor.name, doctor.department, doctor.consultationMinutes, doctor.fee, doctor.status, existing.id);
    res.json(toDoctor(doctorById.get(existing.id)));
  });

  app.post("/api/reset", (_req, res) => {
    resetDatabase(db);
    res.json({ status: "reset" });
  });

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "API route not found.")));
  app.get("/favicon.ico", (_req, res) => {
    res.sendFile(path.join(__dirname, "..", "frontend", "assets", "icons", "favicon.svg"));
  });
  app.use(express.static(path.join(__dirname, "..", "frontend")));

  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }
    if (error && error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ error: "That record already exists." });
    }
    if (error && error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Request body must contain valid JSON." });
    }
    console.error(error);
    return res.status(500).json({ error: "An unexpected server error occurred." });
  });

  app.locals.db = db;
  return app;
}

function normalizeDoctor(input) {
  const name = String(input.name || "").trim().replace(/\s+/g, " ");
  const department = String(input.department || "").trim().replace(/\s+/g, " ");
  const consultationMinutes = Number(input.consultationMinutes);
  const fee = Number(input.fee);
  const status = input.status || "active";
  if (name.length < 2 || name.length > 120) throw new HttpError(400, "Enter a valid doctor name.");
  if (department.length < 2 || department.length > 100) throw new HttpError(400, "Enter a valid department.");
  if (!Number.isInteger(consultationMinutes) || consultationMinutes < 10 || consultationMinutes > 180) {
    throw new HttpError(400, "Consultation duration must be between 10 and 180 minutes.");
  }
  if (!Number.isInteger(fee) || fee < 0 || fee > 1000000) {
    throw new HttpError(400, "Fee must be a non-negative whole number.");
  }
  if (!["active", "inactive"].includes(status)) throw new HttpError(400, "Invalid doctor status.");
  return { name, department, consultationMinutes, fee, status };
}

module.exports = { createApp };

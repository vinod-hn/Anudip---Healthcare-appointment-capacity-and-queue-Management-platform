const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

function localDate(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function nextClinicDate() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  while (date.getDay() === 0) date.setDate(date.getDate() + 1);
  return localDate(date);
}

function seedDatabase(db) {
  const insertDoctor = db.prepare(`
    INSERT INTO doctors (id, name, department, consultation_minutes, fee, status)
    VALUES (@id, @name, @department, @consultationMinutes, @fee, @status)
  `);
  const insertSlot = db.prepare(`
    INSERT INTO slots (doctor_id, date, time, capacity, blocked)
    VALUES (@doctorId, @date, @time, @capacity, 0)
  `);
  const insertAppointment = db.prepare(`
    INSERT INTO appointments
      (id, patient_name, phone, doctor_id, department, date, time, status, token, walk_in)
    VALUES
      (@id, @patientName, @phone, @doctorId, @department, @date, @time, 'confirmed', NULL, 0)
  `);
  const date = nextClinicDate();

  const seed = db.transaction(() => {
    [
      ["DOC001", "Dr. Ananya Rao", "General Medicine", 15, 500],
      ["DOC002", "Dr. Arjun Mehta", "Cardiology", 20, 800],
      ["DOC003", "Dr. Sara Khan", "Dermatology", 15, 600],
    ].forEach(([id, name, department, consultationMinutes, fee]) => {
      insertDoctor.run({
        id,
        name,
        department,
        consultationMinutes,
        fee,
        status: "active",
      });
    });

    insertSlot.run({ doctorId: "DOC001", date, time: "10:00", capacity: 2 });
    insertSlot.run({ doctorId: "DOC001", date, time: "10:15", capacity: 2 });
    insertSlot.run({ doctorId: "DOC002", date, time: "11:00", capacity: 1 });

    [
      {
        id: "APT1001",
        patientName: "Demo Patient",
        phone: "9000000000",
        doctorId: "DOC001",
        department: "General Medicine",
        date,
        time: "10:00",
      },
      {
        id: "APT1002",
        patientName: "Demo Patient Two",
        phone: "9000000001",
        doctorId: "DOC001",
        department: "General Medicine",
        date,
        time: "10:15",
      },
      {
        id: "APT1003",
        patientName: "Demo Patient Three",
        phone: "9000000002",
        doctorId: "DOC001",
        department: "General Medicine",
        date,
        time: "10:15",
      },
    ].forEach((appointment) => insertAppointment.run(appointment));

    db.prepare(`
      INSERT INTO metadata (key, value) VALUES ('next_appointment', '1004')
    `).run();
  });

  seed();
}

function createDatabase(databasePath) {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const db = new Database(databasePath);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.exec(`
    CREATE TABLE IF NOT EXISTS doctors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      department TEXT NOT NULL,
      consultation_minutes INTEGER NOT NULL CHECK (consultation_minutes BETWEEN 10 AND 180),
      fee INTEGER NOT NULL CHECK (fee >= 0),
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive'))
    );

    CREATE TABLE IF NOT EXISTS slots (
      doctor_id TEXT NOT NULL REFERENCES doctors(id),
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 100),
      blocked INTEGER NOT NULL DEFAULT 0 CHECK (blocked IN (0, 1)),
      PRIMARY KEY (doctor_id, date, time)
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      patient_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      doctor_id TEXT NOT NULL REFERENCES doctors(id),
      department TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN (
        'confirmed', 'checked_in', 'waiting', 'called', 'in_consultation',
        'completed', 'cancelled', 'skipped'
      )),
      token TEXT,
      walk_in INTEGER NOT NULL DEFAULT 0 CHECK (walk_in IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      checked_in_at TEXT,
      called_at TEXT,
      consultation_started_at TEXT,
      completed_at TEXT,
      UNIQUE (doctor_id, date, token)
    );

    CREATE INDEX IF NOT EXISTS appointments_slot_idx
      ON appointments (doctor_id, date, time, status);
    CREATE INDEX IF NOT EXISTS appointments_queue_idx
      ON appointments (doctor_id, date, status, time);
    CREATE UNIQUE INDEX IF NOT EXISTS appointments_active_patient_idx
      ON appointments (phone, doctor_id, date)
      WHERE status != 'cancelled';

    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  if (db.prepare("SELECT COUNT(*) AS count FROM doctors").get().count === 0) {
    seedDatabase(db);
  }

  return db;
}

function resetDatabase(db) {
  const reset = db.transaction(() => {
    db.exec(`
      DELETE FROM appointments;
      DELETE FROM slots;
      DELETE FROM doctors;
      DELETE FROM metadata;
    `);
    seedDatabase(db);
  });
  reset();
}

module.exports = { createDatabase, resetDatabase };

/* The API and SQLite database are the source of truth for application data. */
(function () {
  "use strict";

  var apiBase = window.HEALTHCARE_API_BASE || "/api";
  var statuses = [
    "confirmed",
    "checked_in",
    "waiting",
    "called",
    "in_consultation",
    "completed",
    "cancelled",
    "skipped"
  ];
  var state = {
    statuses: statuses,
    data: { doctors: [], slots: [], appointments: [] },
    available: false
  };
  var errorNotice;

  function localDate(date) {
    var d = date || new Date();
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function nowTime() {
    var d = new Date();
    return String(d.getHours()).padStart(2, "0") + ":" +
      String(d.getMinutes()).padStart(2, "0");
  }

  function isSlotPast(date, time) {
    var today = localDate();
    if (!date) return false;
    if (date < today) return true;
    if (date === today && time) return time <= nowTime();
    return false;
  }

  function showBackendError(message) {
    if (!errorNotice) {
      errorNotice = document.createElement("p");
      errorNotice.className = "backend-error-banner";
      errorNotice.setAttribute("role", "alert");
      document.body.insertBefore(errorNotice, document.body.firstChild);
    }
    errorNotice.textContent = message;
  }

  function clearBackendError() {
    if (errorNotice) {
      errorNotice.remove();
      errorNotice = null;
    }
  }

  function request(path, options) {
    options = options || {};
    var config = { method: options.method || "GET", headers: {} };
    if (options.body !== undefined) {
      config.headers["Content-Type"] = "application/json";
      config.body = JSON.stringify(options.body);
    }

    return fetch(apiBase + path, config).then(function (response) {
      if (response.status === 204) return null;
      return response.json().catch(function () {
        throw new Error("The server returned an invalid response.");
      }).then(function (body) {
        if (!response.ok) {
          throw new Error(body.error || "The server could not complete the request.");
        }
        return body;
      });
    }).catch(function (error) {
      if (error instanceof TypeError) {
        showBackendError(
          "The application backend is unavailable. Start it with npm start, then open http://localhost:3000."
        );
        throw new Error("Cannot connect to the application backend.");
      }
      throw error;
    });
  }

  function emitChange() {
    window.dispatchEvent(new CustomEvent("healthcare:state-change"));
  }

  function applyState(data) {
    state.data = data;
    state.available = true;
    clearBackendError();
    emitChange();
  }

  function refresh() {
    return request("/state").then(function (data) {
      applyState(data);
      return data;
    });
  }

  function mutate(path, options) {
    return request(path, options).then(function (result) {
      return refresh().then(function () {
        return result;
      });
    });
  }

  function dateValid(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    var parts = date.split("-").map(Number);
    var parsed = new Date(parts[0], parts[1] - 1, parts[2]);
    return parsed.getFullYear() === parts[0] &&
      parsed.getMonth() === parts[1] - 1 &&
      parsed.getDate() === parts[2];
  }

  function slotInfo(doctorId, date, time) {
    var slot = state.data.slots.find(function (item) {
      return item.doctorId === doctorId &&
        item.date === date &&
        item.time === time;
    });
    var booked = state.data.appointments.filter(function (appointment) {
      return appointment.doctorId === doctorId &&
        appointment.date === date &&
        appointment.time === time &&
        appointment.status !== "cancelled";
    }).length;
    var past = isSlotPast(date, time);
    if (!slot) {
      return {
        doctorId: doctorId,
        date: date,
        time: time,
        capacity: 1,
        booked: booked,
        available: 0,
        blocked: false,
        past: past,
        status: "unavailable"
      };
    }
    var available = Math.max(0, Number(slot.capacity) - booked);
    return {
      doctorId: doctorId,
      date: date,
      time: time,
      capacity: Number(slot.capacity),
      booked: booked,
      available: available,
      blocked: Boolean(slot.blocked),
      past: past,
      status: slot.blocked ? "blocked" : available === 0 ? "full" : "available"
    };
  }

  function ensureSlots(doctorId, date) {
    return request(
      "/slots?doctorId=" + encodeURIComponent(doctorId) +
      "&date=" + encodeURIComponent(date)
    ).then(function (slots) {
      state.data.slots = state.data.slots.filter(function (slot) {
        return slot.doctorId !== doctorId || slot.date !== date;
      }).concat(slots);
      return slots;
    });
  }

  state.ready = refresh().catch(function (error) {
    showBackendError(
      error.message === "Cannot connect to the application backend."
        ? "The application backend is unavailable. Start it with npm start, then open http://localhost:3000."
        : "Could not load application data: " + error.message
    );
    return null;
  });

  window.setInterval(function () {
    if (state.available && !document.hidden) {
      refresh().catch(function (error) {
        showBackendError("Could not refresh application data: " + error.message);
      });
    }
  }, 10000);

  state.subscribe = function (listener) {
    window.addEventListener("healthcare:state-change", listener);
    return function () {
      window.removeEventListener("healthcare:state-change", listener);
    };
  };

  state.getDoctor = function (id) {
    return state.data.doctors.find(function (doctor) {
      return doctor.id === id && doctor.status !== "inactive";
    });
  };

  state.slotInfo = slotInfo;
  state.ensureSlots = ensureSlots;
  state.isSlotPast = isSlotPast;
  state.todayIso = function () { return localDate(); };
  state.canBook = function (doctorId, date, time) {
    var doctor = state.getDoctor(doctorId);
    if (!doctor) return { ok: false, message: "Please select an active doctor." };
    if (!dateValid(date) || date < localDate()) {
      return { ok: false, message: "Choose today or a future date." };
    }
    var info = slotInfo(doctorId, date, time);
    if (info.past) {
      return { ok: false, message: "Choose a time that has not already passed." };
    }
    if (info.status === "unavailable") {
      return { ok: false, message: "This time is outside the doctor's working schedule." };
    }
    if (info.blocked) return { ok: false, message: "This slot is blocked and cannot be booked." };
    if (info.available < 1) {
      return { ok: false, message: "This slot is fully occupied. Please choose another time." };
    }
    return { ok: true, message: "Slot available." };
  };

  state.bookAppointment = function (input) {
    return mutate("/appointments", { method: "POST", body: input });
  };
  state.checkIn = function (id) {
    return mutate("/appointments/" + encodeURIComponent(id) + "/check-in", { method: "POST" });
  };
  state.registerWalkIn = function (input) {
    return mutate("/walk-ins", { method: "POST", body: input });
  };
  state.setBlocked = function (doctorId, date, time, blocked) {
    return mutate(
      "/slots/" + encodeURIComponent(doctorId) + "/" +
      encodeURIComponent(date) + "/" + encodeURIComponent(time),
      { method: "PATCH", body: { blocked: Boolean(blocked) } }
    );
  };
  state.changeStatus = function (id, status) {
    return mutate("/appointments/" + encodeURIComponent(id) + "/status", {
      method: "PATCH",
      body: { status: status }
    });
  };
  state.updateAppointment = function (id, changes) {
    return state.changeStatus(id, changes.status);
  };
  state.deleteAppointment = function (id) {
    return mutate("/appointments/" + encodeURIComponent(id), { method: "DELETE" });
  };
  state.rescheduleAppointment = function (id, date, time) {
    return mutate("/appointments/" + encodeURIComponent(id) + "/reschedule", {
      method: "PATCH",
      body: { date: date, time: time }
    });
  };
  state.addDoctor = function (doctor) {
    return mutate("/doctors", { method: "POST", body: doctor });
  };
  state.updateDoctor = function (id, doctor) {
    return mutate("/doctors/" + encodeURIComponent(id), {
      method: "PATCH",
      body: doctor
    });
  };
  state.reset = function () {
    return mutate("/reset", { method: "POST" });
  };

  window.HealthcareState = state;
})();

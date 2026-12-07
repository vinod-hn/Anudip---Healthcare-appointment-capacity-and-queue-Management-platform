/* ===== Screen 1: Patient Home / Find a Doctor ===== */
(function () {
  "use strict";

  HealthcareState.ready.then(function () {
    if (!HealthcareState.available) return;

    var search = document.querySelector("#doctor-search");
    var results = document.querySelector("#doctor-results");
    var deptBox = document.querySelector("#department-cards");
    var count = document.querySelector("#results-count");
    var form = document.querySelector("#search-form");
    if (!search || !results) return;

    var selectedDepartment = "";
    var esc = HealthcareUtils.escapeHtml;

    function activeDoctors() {
      return HealthcareState.data.doctors.filter(function (d) {
        return d.status === "active";
      });
    }

    function departmentsOf(doctors) {
      var seen = [];
      doctors.forEach(function (d) {
        if (seen.indexOf(d.department) === -1) seen.push(d.department);
      });
      return seen;
    }

    function nextOpenSlot(doctorId) {
      var today = HealthcareUtils.todayIso();
      var open = HealthcareState.data.slots
        .filter(function (s) {
          if (s.doctorId !== doctorId || s.date < today) return false;
          var info = HealthcareState.slotInfo(s.doctorId, s.date, s.time);
          return info.status === "available" && !info.past;
        })
        .sort(function (a, b) {
          return (a.date + a.time).localeCompare(b.date + b.time);
        });
      return open[0] || null;
    }

    function renderDepartments(doctors) {
      var departments = departmentsOf(doctors);
      if (selectedDepartment && departments.indexOf(selectedDepartment) === -1) {
        selectedDepartment = "";
      }

      function card(label, value, total) {
        var pressed = selectedDepartment === value;
        return (
          '<button type="button" class="dept-card" data-dept="' +
          esc(value) +
          '" aria-pressed="' +
          pressed +
          '">' +
          "<strong>" +
          esc(label) +
          "</strong><span>" +
          total +
          (total === 1 ? " doctor" : " doctors") +
          "</span></button>"
        );
      }

      deptBox.innerHTML =
        card("All departments", "", doctors.length) +
        departments
          .map(function (department) {
            var total = doctors.filter(function (d) {
              return d.department === department;
            }).length;
            return card(department, department, total);
          })
          .join("");
    }

    function doctorCard(doctor) {
      var slot = nextOpenSlot(doctor.id);
      var slotBadge = slot
        ? '<span class="status-badge status-confirmed">Next slot: ' +
          esc(HealthcareUtils.formatDate(slot.date)) +
          ", " +
          esc(slot.time) +
          "</span>"
        : '<span class="status-badge status-waiting">No open slots</span>';
      var fee = HealthcareUtils.formatFee(doctor.fee);

      return (
        '<article class="card doctor-card">' +
        '<div class="doctor-card-head">' +
        '<div class="doctor-avatar" aria-hidden="true">' +
        esc(HealthcareUtils.initials(doctor.name)) +
        "</div>" +
        "<div><h3>" +
        esc(doctor.name) +
        '</h3><p class="doctor-department">' +
        esc(doctor.department) +
        "</p></div>" +
        "</div>" +
        '<ul class="doctor-meta"><li>' +
        esc(doctor.consultationMinutes) +
        " min consultation</li><li>" +
        esc(fee) +
        "</li></ul>" +
        "<div>" +
        slotBadge +
        "</div>" +
        '<a class="btn btn-primary" href="doctor-details.html?doctor=' +
        encodeURIComponent(doctor.id) +
        '">View availability</a>' +
        "</article>"
      );
    }

    function render() {
      var doctors = activeDoctors();
      renderDepartments(doctors);

      var query = search.value.trim().toLowerCase();
      var matches = doctors.filter(function (d) {
        var inDepartment =
          !selectedDepartment || d.department === selectedDepartment;
        var inQuery =
          (d.name + " " + d.department).toLowerCase().indexOf(query) !== -1;
        return inDepartment && inQuery;
      });

      count.textContent =
        matches.length +
        (matches.length === 1 ? " doctor found" : " doctors found");
      results.innerHTML = matches.length
        ? matches.map(doctorCard).join("")
        : '<div class="empty-state"><p>No doctors match your search. Try a different name or department.</p>' +
          '<button type="button" class="btn btn-secondary" data-clear>Clear filters</button></div>';
    }

    search.addEventListener("input", render);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      render();
    });

    deptBox.addEventListener("click", function (e) {
      var button = e.target.closest(".dept-card");
      if (!button) return;
      var value = button.getAttribute("data-dept");
      selectedDepartment = selectedDepartment === value ? "" : value;
      render();
    });

    results.addEventListener("click", function (e) {
      if (!e.target.closest("[data-clear]")) return;
      search.value = "";
      selectedDepartment = "";
      render();
      search.focus();
    });

    HealthcareState.subscribe(render);
    render();
  });
})();

/* ===== Helpers for Screens 2-4 ===== */
window.PatientBooking = (function () {
  "use strict";
  var esc = HealthcareUtils.escapeHtml;

  function doctor(id) {
    var found = id ? HealthcareUtils.getDoctor(id) : null;
    return found && found.status === "active" ? found : null;
  }
  function slotsFor(doctorId) {
    return HealthcareState.data.slots
      .filter(function (s) {
        return s.doctorId === doctorId;
      })
      .sort(function (a, b) {
        return (a.date + a.time).localeCompare(b.date + b.time);
      });
  }
  function findSlot(doctorId, date, time) {
    return (
      HealthcareState.data.slots.find(function (s) {
        return s.doctorId === doctorId && s.date === date && s.time === time;
      }) || null
    );
  }
  function slotStatus(s) {
    var info = HealthcareState.slotInfo(s.doctorId, s.date, s.time);
    if (info.past) {
      return {
        key: "past",
        label: "Elapsed",
        open: false,
      };
    }
    return {
      key: info.status,
      label:
        info.status === "blocked"
          ? "Blocked"
          : info.status === "full"
            ? "Full"
            : info.available + " left",
      open: info.status === "available",
    };
  }
  function fee(d) {
    return HealthcareUtils.formatFee(d.fee);
  }
  function initials(name) {
    return HealthcareUtils.initials(name);
  }
  function notice(el, title, text) {
    el.innerHTML =
      '<div class="card empty-state"><h2>' +
      esc(title) +
      "</h2><p>" +
      esc(text) +
      '</p><a class="btn btn-primary" href="home.html">Find a doctor</a></div>';
  }
  function row(label, value) {
    return "<div><dt>" + esc(label) + "</dt><dd>" + value + "</dd></div>";
  }
  return {
    doctor: doctor,
    slotsFor: slotsFor,
    findSlot: findSlot,
    slotStatus: slotStatus,
    fee: fee,
    initials: initials,
    notice: notice,
    row: row,
  };
})();

/* ===== Screen 2: Doctor Details & Availability ===== */
(function () {
  "use strict";
  HealthcareState.ready.then(async function () {
    if (!HealthcareState.available) return;

    var view = document.querySelector("#doctor-view");
    if (!view) return;

    var P = PatientBooking,
      esc = HealthcareUtils.escapeHtml;
    var params = new URLSearchParams(location.search);
    var docId = params.get("doctor");
    var requestedDate = params.get("date") || "";

    if (docId && requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
      try {
        await HealthcareState.ensureSlots(docId, requestedDate);
      } catch (_ignored) {
        // Handled by standard render below if doctor/date is invalid
      }
    }

    var date = requestedDate;
    var time = "";

    function render(focusKey) {
      var doc = P.doctor(docId);
      if (!doc) {
        P.notice(
          view,
          "Doctor not found",
          "This doctor is not available. Go back and pick another.",
        );
        return;
      }

      var today = HealthcareUtils.todayIso();
      var slots = P.slotsFor(doc.id).filter(function (slot) {
        return slot.date >= today;
      });
      var dates = slots.reduce(function (list, s) {
        if (list.indexOf(s.date) === -1) list.push(s.date);
        return list;
      }, []);

      if (!date || dates.indexOf(date) === -1) {
        date = dates[0] || "";
      }

      var daySlots = slots.filter(function (s) {
        return s.date === date;
      });
      var chosen = time ? P.findSlot(doc.id, date, time) : null;
      var canContinue = !!(chosen && P.slotStatus(chosen).open);
      if (time && !canContinue) {
        time = "";
      }

      var html =
        '<section class="card doctor-profile">' +
        '<div class="doctor-avatar" aria-hidden="true">' +
        esc(P.initials(doc.name)) +
        "</div>" +
        "<div><h1>" +
        esc(doc.name) +
        '</h1><p class="doctor-department">' +
        esc(doc.department) +
        "</p>" +
        '<ul class="doctor-meta"><li>' +
        esc(doc.consultationMinutes) +
        " min consultation</li><li>" +
        esc(P.fee(doc)) +
        "</li><li>Mon\u2013Sat, 09:00\u201313:00 &amp; 14:00\u201317:00</li></ul></div>" +
        "</section>";

      if (!dates.length) {
        html +=
          '<section class="card"><p class="empty-state">No time slots are listed for this doctor yet.</p>' +
          '<a class="btn btn-secondary" href="home.html">Back to doctors</a></section>';
      } else {
        html +=
          '<section class="card"><h2>Choose a date</h2><div class="chip-row" role="group" aria-label="Available dates">' +
          dates
            .map(function (d) {
              return (
                '<button type="button" class="chip" data-date="' +
                esc(d) +
                '" data-key="d-' +
                esc(d) +
                '" aria-pressed="' +
                (d === date) +
                '">' +
                esc(HealthcareUtils.formatDate(d)) +
                "</button>"
              );
            })
            .join("") +
          "</div>" +
          '<h2>Choose a time</h2><div class="slot-grid" role="group" aria-label="Time slots">' +
          daySlots
            .map(function (s) {
              var st = P.slotStatus(s);
              return (
                '<button type="button" class="slot slot-' +
                st.key +
                '" data-time="' +
                esc(s.time) +
                '" data-key="t-' +
                esc(s.time) +
                '"' +
                ' aria-pressed="' +
                (s.time === time) +
                '"' +
                (st.open ? "" : " disabled") +
                ">" +
                "<strong>" +
                esc(s.time) +
                "</strong><span>" +
                esc(st.label) +
                "</span></button>"
              );
            })
            .join("") +
          "</div>" +
          '<p class="slot-note">Elapsed, full, and blocked times cannot be selected.</p>' +
          '<div class="slot-actions"><p aria-live="polite">' +
          (canContinue
            ? "Selected: " +
              esc(HealthcareUtils.formatDate(date)) +
              " at " +
              esc(time)
            : "Select an open time slot to continue.") +
          "</p>" +
          '<button type="button" class="btn btn-primary" id="continue-btn"' +
          (canContinue ? "" : " disabled") +
          ">Continue to booking</button></div></section>";
      }

      view.innerHTML = html;
      if (focusKey) {
        var el = view.querySelector('[data-key="' + focusKey + '"]');
        if (el && !el.disabled) el.focus();
      }
    }

    view.addEventListener("click", function (e) {
      var chip = e.target.closest(".chip");
      var slot = e.target.closest(".slot");
      if (chip) {
        date = chip.getAttribute("data-date");
        time = "";
        render(chip.getAttribute("data-key"));
      } else if (slot) {
        time = slot.getAttribute("data-time");
        render(slot.getAttribute("data-key"));
      } else if (e.target.closest("#continue-btn")) {
        var doc = P.doctor(docId);
        var chosen = doc ? P.findSlot(doc.id, date, time) : null;
        if (!chosen || !P.slotStatus(chosen).open) {
          time = "";
          render();
          return;
        }
        location.href =
          "booking.html?doctor=" +
          encodeURIComponent(doc.id) +
          "&date=" +
          encodeURIComponent(date) +
          "&time=" +
          encodeURIComponent(time);
      }
    });

    HealthcareState.subscribe(function () {
      render();
    });
    render();
  });
})();

/* ===== Screen 3: Appointment Booking ===== */
(function () {
  "use strict";
  HealthcareState.ready.then(async function () {
    if (!HealthcareState.available) return;

    var view = document.querySelector("#booking-view");
    if (!view) return;

    var P = PatientBooking,
      esc = HealthcareUtils.escapeHtml;
    var params = new URLSearchParams(location.search);
    var doc = P.doctor(params.get("doctor"));
    var date = params.get("date") || "",
      time = params.get("time") || "";

    if (doc && date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !P.findSlot(doc.id, date, time)) {
      try {
        await HealthcareState.ensureSlots(doc.id, date);
      } catch (_ignored) {
        // Handled below
      }
    }

    var slot = doc ? P.findSlot(doc.id, date, time) : null;

    var back = document.querySelector("#change-slot");
    if (doc && back) {
      back.href =
        "doctor-details.html?doctor=" +
        encodeURIComponent(doc.id) +
        "&date=" +
        encodeURIComponent(date);
    }

    if (!doc || !slot || !P.slotStatus(slot).open) {
      P.notice(
        view,
        "This time is not available",
        "Choose a doctor and an open time to continue.",
      );
      return;
    }

    view.innerHTML =
      '<div class="booking-layout">' +
      '<form class="card" id="booking-form" novalidate><h2>Patient details</h2>' +
      '<div class="field"><label for="patient-name">Full name</label>' +
      '<input id="patient-name" class="input" type="text" autocomplete="name" placeholder="e.g. Aarav Sharma" aria-describedby="name-error" required>' +
      '<p class="field-error" id="name-error" role="alert"></p></div>' +
      '<div class="field"><label for="patient-phone">Phone number</label>' +
      '<input id="patient-phone" class="input" type="tel" inputmode="numeric" autocomplete="tel" maxlength="15" placeholder="10-digit mobile number" aria-describedby="phone-error" required>' +
      '<p class="field-error" id="phone-error" role="alert"></p></div>' +
      '<p class="form-error" id="form-error" role="alert"></p>' +
      '<button type="submit" class="btn btn-primary" id="confirm-btn">Confirm booking</button></form>' +
      '<aside class="card" aria-labelledby="summary-heading"><h2 id="summary-heading">Appointment summary</h2><dl class="summary-list">' +
      P.row("Doctor", esc(doc.name)) +
      P.row("Department", esc(doc.department)) +
      P.row("Date", esc(HealthcareUtils.formatDate(date))) +
      P.row("Time", esc(time)) +
      P.row("Duration", esc(doc.consultationMinutes) + " min") +
      P.row("Fee", esc(P.fee(doc))) +
      "</dl></aside></div>";

    var form = view.querySelector("#booking-form");
    var nameEl = view.querySelector("#patient-name"),
      phoneEl = view.querySelector("#patient-phone");
    var nameErr = view.querySelector("#name-error"),
      phoneErr = view.querySelector("#phone-error");
    var formErr = view.querySelector("#form-error"),
      btn = view.querySelector("#confirm-btn");

    function setError(input, out, message) {
      out.textContent = message;
      input.classList.toggle("invalid", !!message);
      input.setAttribute("aria-invalid", message ? "true" : "false");
    }
    nameEl.addEventListener("input", function () {
      setError(nameEl, nameErr, "");
      formErr.textContent = "";
    });
    phoneEl.addEventListener("input", function () {
      setError(phoneEl, phoneErr, "");
      formErr.textContent = "";
    });

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var name = nameEl.value.trim().replace(/\s+/g, " ");
      var phone = phoneEl.value.replace(/\D/g, "");
      var okName = name.length >= 2 && name.length <= 120;
      var okPhone = /^\d{10}$/.test(phone);
      setError(
        nameEl,
        nameErr,
        okName ? "" : "Enter a patient name between 2 and 120 characters.",
      );
      setError(
        phoneEl,
        phoneErr,
        okPhone ? "" : "Enter a valid 10-digit phone number.",
      );
      if (!okName || !okPhone) {
        (okName ? phoneEl : nameEl).focus();
        return;
      }

      var check = HealthcareState.canBook(doc.id, date, time);
      if (!check.ok) {
        formErr.textContent = check.message;
        return;
      }

      btn.disabled = true;
      btn.textContent = "Confirming...";
      try {
        var appointment = await HealthcareState.bookAppointment({
          patientName: name,
          phone: phone,
          doctorId: doc.id,
          date: date,
          time: time,
        });
        try {
          sessionStorage.setItem("healthcare_last_booking_id", appointment.id);
        } catch (_ignored) {
          // Ignore storage restrictions
        }
        location.href =
          "confirmation.html?id=" + encodeURIComponent(appointment.id);
      } catch (error) {
        btn.disabled = false;
        btn.textContent = "Confirm booking";
        formErr.textContent = error.message;
      }
    });
  });
})();

/* ===== Screen 4: Booking Confirmation & Lookup ===== */
(function () {
  "use strict";
  HealthcareState.ready.then(function () {
    if (!HealthcareState.available) return;

    var view = document.querySelector("#confirmation-view");
    if (!view) return;

    var P = PatientBooking,
      esc = HealthcareUtils.escapeHtml;
    var params = new URLSearchParams(location.search);
    var id = (params.get("id") || "").trim();

    function renderLookup(initialQuery, noticeText) {
      var recentId = "";
      try {
        recentId = sessionStorage.getItem("healthcare_last_booking_id") || "";
      } catch (_ignored) {
        recentId = "";
      }
      var recentAppt = recentId
        ? HealthcareState.data.appointments.find(function (a) {
            return a.id === recentId;
          })
        : null;

      var query = (initialQuery || "").trim().toLowerCase();
      var matches = query
        ? HealthcareState.data.appointments.filter(function (a) {
            return (
              a.id.toLowerCase() === query ||
              a.phone.indexOf(query.replace(/\D/g, "") || "__none__") !== -1
            );
          })
        : [];

      var recentHtml = recentAppt
        ? '<div class="next-steps"><p><strong>Recent booking:</strong> ' +
          esc(recentAppt.id) +
          " — " +
          esc(recentAppt.patientName) +
          " on " +
          esc(HealthcareUtils.formatDate(recentAppt.date)) +
          " at " +
          esc(recentAppt.time) +
          ' <a href="confirmation.html?id=' +
          encodeURIComponent(recentAppt.id) +
          '">View details</a></p></div>'
        : "";

      var resultsHtml = "";
      if (query) {
        resultsHtml = matches.length
          ? '<div class="lookup-results">' +
            matches
              .map(function (a) {
                var doc = HealthcareUtils.getDoctor(a.doctorId);
                return (
                  '<article class="lookup-item">' +
                  "<div><strong>" +
                  esc(a.id) +
                  "</strong> · " +
                  esc(a.patientName) +
                  '<div class="muted">' +
                  esc(doc ? doc.name : a.doctorId) +
                  " · " +
                  esc(HealthcareUtils.formatDate(a.date)) +
                  " at " +
                  esc(a.time) +
                  "</div></div>" +
                  '<div class="lookup-item-actions">' +
                  '<span class="status-badge status-' +
                  esc(a.status) +
                  '">' +
                  esc(HealthcareUtils.statusLabel(a.status)) +
                  "</span>" +
                  '<a class="btn btn-secondary" href="confirmation.html?id=' +
                  encodeURIComponent(a.id) +
                  '">Open</a>' +
                  "</div></article>"
                );
              })
              .join("") +
            "</div>"
          : '<p class="empty-state">No appointments matched "' +
            esc(initialQuery) +
            '". Try a seeded ID like APT1001 or phone 9000000000.</p>';
      }

      view.innerHTML =
        '<section class="card confirm-card lookup-card">' +
        '<p class="eyebrow">My booking</p>' +
        "<h1>Find your appointment</h1>" +
        '<p class="muted">Enter your appointment ID (for example, APT1001) or 10-digit phone number.</p>' +
        (noticeText
          ? '<p class="form-error" role="alert">' + esc(noticeText) + "</p>"
          : "") +
        '<form id="lookup-form" class="search-bar">' +
        '<label for="booking-lookup" class="sr-only">Appointment ID or phone number</label>' +
        '<input id="booking-lookup" class="input" type="search" value="' +
        esc(initialQuery || "") +
        '" placeholder="e.g. APT1001 or 9000000000" required>' +
        '<button type="submit" class="btn btn-primary">Look up</button>' +
        "</form>" +
        recentHtml +
        resultsHtml +
        '<div class="confirm-actions"><a class="btn btn-secondary" href="home.html">Book a new appointment</a></div>' +
        "</section>";

      var form = view.querySelector("#lookup-form");
      var input = view.querySelector("#booking-lookup");
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var value = input.value.trim();
        var exact = HealthcareState.data.appointments.find(function (a) {
          return a.id.toUpperCase() === value.toUpperCase();
        });
        if (exact) {
          location.href =
            "confirmation.html?id=" + encodeURIComponent(exact.id);
          return;
        }
        renderLookup(value, "");
      });
    }

    function renderAppointment(appointmentId) {
      var appt = HealthcareState.data.appointments.find(function (a) {
        return a.id === appointmentId;
      });
      if (!appt) {
        renderLookup(
          appointmentId,
          "We could not find appointment " +
            appointmentId +
            ". Search by ID or phone below.",
        );
        return;
      }

      var doc = HealthcareUtils.getDoctor(appt.doctorId);
      var canCancel =
        ["cancelled", "completed", "skipped"].indexOf(appt.status) === -1;
      var heading =
        appt.status === "cancelled"
          ? "Appointment cancelled"
          : appt.status === "completed"
            ? "Consultation completed"
            : "Booking confirmed";

      view.innerHTML =
        '<section class="card confirm-card">' +
        '<div class="confirm-icon' +
        (appt.status === "cancelled" ? " confirm-icon-muted" : "") +
        '" aria-hidden="true">' +
        (appt.status === "cancelled" ? "&times;" : "&#10003;") +
        "</div>" +
        "<h1>" +
        heading +
        "</h1><p>Keep your appointment ID handy for reception check-in.</p>" +
        '<div class="appt-id" aria-label="Appointment ID">' +
        esc(appt.id) +
        "</div>" +
        '<dl class="summary-list">' +
        P.row("Patient", esc(appt.patientName)) +
        P.row("Doctor", esc(doc ? doc.name : appt.doctorId)) +
        P.row("Department", esc(appt.department)) +
        P.row("Date", esc(HealthcareUtils.formatDate(appt.date))) +
        P.row("Time", esc(appt.time)) +
        (appt.token ? P.row("Queue token", "<strong>" + esc(appt.token) + "</strong>") : "") +
        P.row(
          "Status",
          '<span class="status-badge status-' +
            esc(appt.status) +
            '">' +
            esc(HealthcareUtils.statusLabel(appt.status)) +
            "</span>",
        ) +
        "</dl>" +
        '<div class="next-steps"><p><strong>At the clinic:</strong> ' +
        (appt.token
          ? "You are checked in with token <strong>" +
            esc(appt.token) +
            "</strong>. Watch the live queue display for your turn."
          : "Show this appointment ID at reception when you arrive. Your queue token is assigned at check-in.") +
        "</p></div>" +
        '<p class="form-error" id="confirm-feedback" role="alert"></p>' +
        '<div class="confirm-actions">' +
        '<a class="btn btn-primary" href="home.html">Book another appointment</a>' +
        '<button type="button" class="btn btn-secondary" data-print-booking>Print details</button>' +
        (canCancel
          ? '<button type="button" class="btn btn-danger" data-cancel-booking>Cancel booking</button>'
          : "") +
        '<a class="btn btn-secondary" href="confirmation.html">Look up another</a>' +
        "</div>" +
        "</section>";

      var printBtn = view.querySelector("[data-print-booking]");
      if (printBtn) {
        printBtn.addEventListener("click", function () {
          window.print();
        });
      }

      var cancelBtn = view.querySelector("[data-cancel-booking]");
      if (cancelBtn) {
        cancelBtn.addEventListener("click", async function () {
          if (
            !window.confirm(
              "Cancel appointment " + appt.id + "? This frees up your slot.",
            )
          ) {
            return;
          }
          cancelBtn.disabled = true;
          try {
            await HealthcareState.changeStatus(appt.id, "cancelled");
            renderAppointment(appt.id);
          } catch (error) {
            cancelBtn.disabled = false;
            var fb = view.querySelector("#confirm-feedback");
            if (fb) fb.textContent = error.message;
          }
        });
      }
    }

    if (!id) {
      renderLookup("", "");
      return;
    }

    HealthcareState.subscribe(function () {
      renderAppointment(id);
    });
    renderAppointment(id);
  });
})();

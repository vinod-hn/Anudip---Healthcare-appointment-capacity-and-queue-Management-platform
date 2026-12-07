(function () {
  var page = document.body.dataset.page;
  var state = window.HealthcareState;
  var utils = window.HealthcareUtils;

  function statusBadge(status) {
    return (
      '<span class="status-badge status-' +
      utils.escapeHtml(status) +
      '">' +
      utils.escapeHtml(utils.statusLabel(status)) +
      "</span>"
    );
  }

  function showNotice(element, text, type) {
    if (!element) return;
    element.textContent = text;
    element.className = "notice" + (type ? " notice-" + type : "");
  }

  function doctorName(doctorId) {
    var doctor = utils.getDoctor(doctorId);
    return doctor ? doctor.name : "Unknown doctor";
  }

  function renderDashboard() {
    var appointments = state.data.appointments;
    var count = function (status) {
      return appointments.filter(function (item) {
        return item.status === status;
      }).length;
    };
    document.querySelector('[data-kpi="total"]').textContent =
      appointments.length;
    document.querySelector('[data-kpi="confirmed"]').textContent =
      count("confirmed");
    document.querySelector('[data-kpi="checked-in"]').textContent =
      appointments.filter(function (item) {
        return (
          ["checked_in", "waiting", "called", "in_consultation"].indexOf(
            item.status,
          ) !== -1
        );
      }).length;
    document.querySelector('[data-kpi="completed"]').textContent =
      count("completed");

    var summary = [
      "confirmed",
      "waiting",
      "called",
      "in_consultation",
      "completed",
      "cancelled",
      "skipped",
    ]
      .map(function (status) {
        return (
          '<div class="summary-row"><span>' +
          utils.escapeHtml(utils.statusLabel(status)) +
          "</span><strong>" +
          count(status) +
          "</strong></div>"
        );
      })
      .join("");
    document.querySelector("[data-appointment-summary]").innerHTML = summary;

    var capacity = {};
    state.data.slots.forEach(function (slot) {
      var doctor = utils.getDoctor(slot.doctorId);
      var department = doctor ? doctor.department : "Unassigned";
      var info = state.slotInfo(slot.doctorId, slot.date, slot.time);
      if (!capacity[department]) capacity[department] = { booked: 0, total: 0 };
      capacity[department].booked += info.booked;
      capacity[department].total += info.capacity;
    });

    var departments = Object.keys(capacity);
    document.querySelector("[data-capacity-summary]").innerHTML =
      departments.length
        ? departments
            .map(function (department) {
              var item = capacity[department];
              var percentage = item.total
                ? Math.round((item.booked / item.total) * 100)
                : 0;
              return (
                '<div><div class="capacity-row"><span>' +
                utils.escapeHtml(department) +
                "</span><strong>" +
                item.booked +
                " / " +
                item.total +
                '</strong></div><div class="capacity-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
                percentage +
                '" aria-label="' +
                utils.escapeHtml(department) +
                ' capacity booked"><span style="width:' +
                percentage +
                '%"></span></div></div>'
              );
            })
            .join("")
        : '<p class="empty-state">No department slots available.</p>';
  }

  function renderAppointments() {
    var search = (
      document.querySelector("[data-appointment-search]").value || ""
    )
      .trim()
      .toLowerCase();
    var date = document.querySelector("[data-appointment-date]").value;
    var status = document.querySelector("[data-appointment-status]").value;
    var rows = state.data.appointments.filter(function (item) {
      var searchable = (
        item.id +
        " " +
        item.patientName +
        " " +
        item.phone
      ).toLowerCase();
      return (
        searchable.indexOf(search) !== -1 &&
        (!date || item.date === date) &&
        (!status || item.status === status)
      );
    });
    var empty = document.querySelector("[data-appointment-empty]");
    empty.hidden = rows.length !== 0;
    document.querySelector("[data-appointment-table]").innerHTML = rows
      .map(function (item) {
        var meta = [];
        if (item.token) meta.push("Token " + utils.escapeHtml(item.token));
        if (item.walkIn) meta.push("Walk-in");
        return (
          "<tr><td><strong>" +
          utils.escapeHtml(item.id) +
          "</strong>" +
          (meta.length
            ? '<br><span class="muted">' + meta.join(" · ") + "</span>"
            : "") +
          "</td><td>" +
          utils.escapeHtml(item.patientName) +
          '<br><span class="muted">' +
          utils.escapeHtml(item.phone) +
          "</span></td><td>" +
          utils.escapeHtml(doctorName(item.doctorId)) +
          "</td><td>" +
          utils.escapeHtml(utils.formatDate(item.date)) +
          '<br><span class="muted">' +
          utils.escapeHtml(item.time) +
          "</span></td><td>" +
          statusBadge(item.status) +
          '</td><td class="action-cell"><button class="table-action" data-view-appointment="' +
          utils.escapeHtml(item.id) +
          '" type="button">View</button> <button class="table-action table-action-danger" data-delete-appointment="' +
          utils.escapeHtml(item.id) +
          '" type="button">Delete</button></td></tr>'
        );
      })
      .join("");
  }

  function setupAppointmentFilters() {
    var notice = document.querySelector("[data-appointment-message]");
    var dialog = document.querySelector("[data-appointment-dialog]");
    var dialogError = document.querySelector("[data-appointment-dialog-error]");
    var rescheduleForm = document.querySelector("[data-reschedule-form]");
    var rescheduleDate = document.querySelector("[data-reschedule-date]");
    var rescheduleTime = document.querySelector("[data-reschedule-time]");
    var select = document.querySelector("[data-appointment-status]");

    state.statuses.forEach(function (status) {
      select.insertAdjacentHTML(
        "beforeend",
        '<option value="' +
          utils.escapeHtml(status) +
          '">' +
          utils.escapeHtml(utils.statusLabel(status)) +
          "</option>",
      );
    });

    [
      "[data-appointment-search]",
      "[data-appointment-date]",
      "[data-appointment-status]",
    ].forEach(function (selector) {
      document
        .querySelector(selector)
        .addEventListener("input", renderAppointments);
    });

    async function populateRescheduleSlots(appointment, date) {
      dialogError.textContent = "";
      rescheduleTime.innerHTML = '<option value="">Loading slots...</option>';
      if (!date) {
        rescheduleTime.innerHTML = '<option value="">Select a date</option>';
        return;
      }
      if (date < utils.todayIso()) {
        rescheduleTime.innerHTML =
          '<option value="">Past dates cannot be booked</option>';
        return;
      }
      try {
        var slots = await state.ensureSlots(appointment.doctorId, date);
        var openSlots = slots.filter(function (slot) {
          var info = state.slotInfo(slot.doctorId, slot.date, slot.time);
          var isOwnSlot =
            appointment.date === date && appointment.time === slot.time;
          return !info.past && !info.blocked && (info.available > 0 || isOwnSlot);
        });
        if (!openSlots.length) {
          rescheduleTime.innerHTML =
            '<option value="">No open slots on this date</option>';
          return;
        }
        rescheduleTime.innerHTML = openSlots
          .map(function (slot) {
            var info = state.slotInfo(slot.doctorId, slot.date, slot.time);
            var isOwnSlot =
              appointment.date === date && appointment.time === slot.time;
            var label =
              slot.time + (isOwnSlot ? " (current)" : " (" + info.available + " left)");
            return (
              '<option value="' +
              utils.escapeHtml(slot.time) +
              '"' +
              (isOwnSlot ? " selected" : "") +
              ">" +
              utils.escapeHtml(label) +
              "</option>"
            );
          })
          .join("");
      } catch (error) {
        rescheduleTime.innerHTML =
          '<option value="">Unable to load slots</option>';
        dialogError.textContent = error.message;
      }
    }

    document
      .querySelector("[data-appointment-table]")
      .addEventListener("click", async function (event) {
        var deleteButton = event.target.closest("[data-delete-appointment]");
        if (deleteButton) {
          var appointmentId = deleteButton.dataset.deleteAppointment;
          if (
            !window.confirm(
              "Permanently delete appointment " +
                appointmentId +
                "? This cannot be undone.",
            )
          ) {
            return;
          }
          try {
            await state.deleteAppointment(appointmentId);
            showNotice(
              notice,
              "Appointment " + appointmentId + " deleted.",
              "success",
            );
          } catch (error) {
            showNotice(notice, error.message, "error");
          }
          return;
        }

        var button = event.target.closest("[data-view-appointment]");
        if (!button) return;
        var appointment = state.data.appointments.find(function (item) {
          return item.id === button.dataset.viewAppointment;
        });
        if (!appointment) return;

        dialogError.textContent = "";
        document.querySelector("[data-appointment-details]").innerHTML =
          "<p><strong>" +
          utils.escapeHtml(appointment.patientName) +
          "</strong><br>" +
          utils.escapeHtml(appointment.phone) +
          "</p><p>" +
          utils.escapeHtml(doctorName(appointment.doctorId)) +
          "<br>" +
          utils.escapeHtml(utils.formatDate(appointment.date)) +
          " at " +
          utils.escapeHtml(appointment.time) +
          (appointment.token
            ? " · Token " + utils.escapeHtml(appointment.token)
            : "") +
          "</p><p>" +
          statusBadge(appointment.status) +
          "</p>";

        var isFinal =
          ["cancelled", "completed", "skipped"].indexOf(appointment.status) !==
          -1;
        var cancelBtn = document.querySelector("[data-cancel-appointment]");
        var rescheduleBtn = document.querySelector(
          "[data-reschedule-appointment]",
        );
        cancelBtn.dataset.appointmentId = appointment.id;
        cancelBtn.disabled = isFinal;
        rescheduleBtn.dataset.appointmentId = appointment.id;
        rescheduleBtn.disabled = isFinal;
        rescheduleForm.hidden = true;
        dialog.showModal();
      });

    document
      .querySelector("[data-cancel-appointment]")
      .addEventListener("click", async function (event) {
        var id = event.currentTarget.dataset.appointmentId;
        if (!window.confirm("Cancel appointment " + id + "?")) return;
        dialogError.textContent = "";
        try {
          await state.updateAppointment(id, { status: "cancelled" });
          dialog.close();
          showNotice(notice, "Appointment " + id + " cancelled.", "success");
          renderAppointments();
        } catch (error) {
          dialogError.textContent = error.message;
        }
      });

    document
      .querySelector("[data-reschedule-appointment]")
      .addEventListener("click", async function (event) {
        var id = event.currentTarget.dataset.appointmentId;
        var appointment = state.data.appointments.find(function (item) {
          return item.id === id;
        });
        if (!appointment) return;
        rescheduleDate.min = utils.todayIso();
        rescheduleDate.value = appointment.date;
        rescheduleForm.hidden = false;
        document.querySelector("[data-save-reschedule]").dataset.appointmentId =
          id;
        await populateRescheduleSlots(appointment, appointment.date);
      });

    rescheduleDate.addEventListener("change", async function () {
      var id = document.querySelector("[data-save-reschedule]").dataset
        .appointmentId;
      var appointment = state.data.appointments.find(function (item) {
        return item.id === id;
      });
      if (!appointment) return;
      await populateRescheduleSlots(appointment, rescheduleDate.value);
    });

    document
      .querySelector("[data-save-reschedule]")
      .addEventListener("click", async function (event) {
        var date = rescheduleDate.value;
        var time = rescheduleTime.value;
        if (!date || !time) {
          dialogError.textContent = "Choose a valid date and open time slot.";
          return;
        }
        var id = event.currentTarget.dataset.appointmentId;
        dialogError.textContent = "";
        try {
          await state.rescheduleAppointment(id, date, time);
          dialog.close();
          showNotice(
            notice,
            "Appointment " +
              id +
              " rescheduled to " +
              utils.formatDate(date) +
              " at " +
              time +
              ".",
            "success",
          );
          renderAppointments();
        } catch (error) {
          dialogError.textContent = error.message;
        }
      });
  }

  function renderDoctors() {
    var query = (
      document.querySelector("[data-doctor-search]").value || ""
    )
      .trim()
      .toLowerCase();
    var doctors = state.data.doctors.filter(function (doctor) {
      return (
        (doctor.name + " " + doctor.department).toLowerCase().indexOf(query) !==
        -1
      );
    });
    var empty = document.querySelector("[data-doctor-empty]");
    if (empty) empty.hidden = doctors.length !== 0;

    document.querySelector("[data-doctor-table]").innerHTML = doctors
      .map(function (doctor) {
        var isActive = doctor.status === "active";
        var badgeClass = isActive ? "status-confirmed" : "status-cancelled";
        return (
          "<tr><td><strong>" +
          utils.escapeHtml(doctor.name) +
          "</strong><br><span class=\"muted\">" +
          utils.escapeHtml(doctor.id) +
          "</span></td><td>" +
          utils.escapeHtml(doctor.department) +
          "</td><td>" +
          utils.escapeHtml(doctor.consultationMinutes) +
          " min</td><td>" +
          utils.escapeHtml(utils.formatFee(doctor.fee)) +
          '</td><td><span class="status-badge ' +
          badgeClass +
          '">' +
          utils.escapeHtml(utils.statusLabel(doctor.status)) +
          '</span></td><td class="action-cell"><button class="table-action" data-edit-doctor="' +
          utils.escapeHtml(doctor.id) +
          '" type="button">Edit</button> <button class="table-action" aria-label="' +
          (isActive ? "Deactivate " : "Activate ") +
          utils.escapeHtml(doctor.name) +
          '" data-toggle-doctor="' +
          utils.escapeHtml(doctor.id) +
          '" type="button">' +
          (isActive ? "Deactivate" : "Activate") +
          "</button></td></tr>"
        );
      })
      .join("");
  }

  function setupDoctors() {
    var notice = document.querySelector("[data-doctor-message]");
    var dialog = document.querySelector("[data-doctor-dialog]");
    var dialogError = document.querySelector("[data-doctor-dialog-error]");
    var form = document.querySelector("[data-doctor-form]");

    document
      .querySelector("[data-doctor-search]")
      .addEventListener("input", renderDoctors);

    document
      .querySelector("[data-add-doctor]")
      .addEventListener("click", function () {
        form.reset();
        form.elements.id.value = "";
        dialogError.textContent = "";
        document.querySelector("[data-doctor-form-title]").textContent =
          "Add doctor";
        dialog.showModal();
      });

    document
      .querySelector("[data-doctor-table]")
      .addEventListener("click", async function (event) {
        var toggle = event.target.closest("[data-toggle-doctor]");
        var edit = event.target.closest("[data-edit-doctor]");
        if (toggle) {
          var toggled = utils.getDoctor(toggle.dataset.toggleDoctor);
          if (!toggled) return;
          var nextStatus = toggled.status === "active" ? "inactive" : "active";
          try {
            await state.updateDoctor(toggled.id, { status: nextStatus });
            showNotice(
              notice,
              toggled.name +
                " marked " +
                utils.statusLabel(nextStatus).toLowerCase() +
                ".",
              "success",
            );
            renderDoctors();
          } catch (error) {
            showNotice(notice, error.message, "error");
          }
        }
        if (edit) {
          var doctor = utils.getDoctor(edit.dataset.editDoctor);
          if (!doctor) return;
          dialogError.textContent = "";
          form.elements.id.value = doctor.id;
          form.elements.name.value = doctor.name;
          form.elements.department.value = doctor.department;
          form.elements.consultationMinutes.value = doctor.consultationMinutes;
          form.elements.fee.value = doctor.fee;
          document.querySelector("[data-doctor-form-title]").textContent =
            "Edit doctor";
          dialog.showModal();
        }
      });

    document.querySelectorAll("[data-close-doctor]").forEach(function (button) {
      button.addEventListener("click", function () {
        dialog.close();
      });
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      dialogError.textContent = "";
      var values = Object.fromEntries(new FormData(form).entries());
      values.consultationMinutes = Number(values.consultationMinutes);
      values.fee = Number(values.fee);
      try {
        if (values.id) {
          await state.updateDoctor(values.id, values);
          showNotice(notice, "Doctor profile updated.", "success");
        } else {
          await state.addDoctor(values);
          showNotice(notice, "Doctor added to directory.", "success");
        }
        dialog.close();
        renderDoctors();
      } catch (error) {
        dialogError.textContent = error.message;
      }
    });
  }

  state.ready.then(function () {
    if (!state.available) return;
    if (page === "dashboard") {
      var dashNotice = document.querySelector("[data-dashboard-message]");
      renderDashboard();
      state.subscribe(renderDashboard);
      document
        .querySelector("[data-reset-demo]")
        .addEventListener("click", async function () {
          if (!window.confirm("Reset all demo changes back to seed data?")) {
            return;
          }
          try {
            await state.reset();
            showNotice(
              dashNotice,
              "Demo data restored to initial seed records.",
              "success",
            );
          } catch (error) {
            showNotice(dashNotice, error.message, "error");
          }
        });
    }
    if (page === "appointments") {
      setupAppointmentFilters();
      renderAppointments();
      state.subscribe(renderAppointments);
    }
    if (page === "doctors") {
      setupDoctors();
      renderDoctors();
      state.subscribe(renderDoctors);
    }
  });
})();

(function () {
  "use strict";

  var state = window.HealthcareState;
  var utils = window.HealthcareUtils;
  if (!state || !utils) return;

  function render() {
    if (!state.available) return;
    var activeDoctors = state.data.doctors.filter(function (d) {
      return d.status === "active";
    });
    var today = utils.todayIso();
    var openToday = state.data.slots.filter(function (slot) {
      if (slot.date !== today) return false;
      var info = state.slotInfo(slot.doctorId, slot.date, slot.time);
      return info.status === "available" && !info.past;
    }).length;
    var activeBookings = state.data.appointments.filter(function (a) {
      return ["cancelled", "completed", "skipped"].indexOf(a.status) === -1;
    }).length;

    var elDoctors = document.querySelector("[data-stat-doctors]");
    var elSlots = document.querySelector("[data-stat-slots]");
    var elAppointments = document.querySelector("[data-stat-appointments]");
    if (elDoctors) elDoctors.textContent = String(activeDoctors.length);
    if (elSlots) elSlots.textContent = String(openToday);
    if (elAppointments) elAppointments.textContent = String(activeBookings);
  }

  state.ready.then(function () {
    render();
    state.subscribe(render);
  });
})();

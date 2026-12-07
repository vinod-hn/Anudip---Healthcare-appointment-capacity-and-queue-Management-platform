window.HealthcareUtils = {
  createId: function (prefix) {
    return prefix + Date.now().toString().slice(-6);
  },
  localDate: function (date) {
    var d = date || new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  },
  todayIso: function () {
    return this.localDate(new Date());
  },
  nowTime: function () {
    var d = new Date();
    return (
      String(d.getHours()).padStart(2, "0") +
      ":" +
      String(d.getMinutes()).padStart(2, "0")
    );
  },
  isSlotPast: function (date, time) {
    var today = this.todayIso();
    if (!date) return false;
    if (date < today) return true;
    if (date === today && time) return time <= this.nowTime();
    return false;
  },
  formatDate: function (value) {
    if (!value) return "—";
    var parsed = new Date(value + "T00:00:00");
    if (Number.isNaN(parsed.getTime())) return String(value);
    return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(
      parsed,
    );
  },
  formatFee: function (fee) {
    var amount = Number(fee);
    return amount > 0
      ? "\u20B9" + amount.toLocaleString("en-IN")
      : "Fee not listed";
  },
  initials: function (name) {
    var words = String(name || "")
      .replace(/^Dr\.?\s*/i, "")
      .split(/\s+/)
      .filter(Boolean);
    return (
      (words[0] || "?").charAt(0) + (words[1] || "").charAt(0)
    ).toUpperCase();
  },
  escapeHtml: function (value) {
    return String(value == null ? "" : value).replace(
      /[&<>"']/g,
      function (char) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#039;",
        }[char];
      },
    );
  },
  getDoctor: function (doctorId) {
    return HealthcareState.data.doctors.find(function (doctor) {
      return doctor.id === doctorId;
    });
  },
  getAppointmentDoctor: function (appointment) {
    return this.getDoctor(appointment.doctorId);
  },
  statusLabel: function (status) {
    return String(status || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, function (letter) {
        return letter.toUpperCase();
      });
  },
};

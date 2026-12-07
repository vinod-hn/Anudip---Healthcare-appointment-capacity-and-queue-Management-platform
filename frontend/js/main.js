(function () {
  var main = document.querySelector("main");
  if (main) {
    main.id = "main-content";
    main.tabIndex = -1;
    var skip = document.createElement("a");
    skip.className = "skip-link";
    skip.href = "#main-content";
    skip.textContent = "Skip to main content";
    document.body.insertBefore(skip, document.body.firstChild);
  }

  var page = document.body.dataset.page || "";
  var brandMark =
    '<span class="brand-mark" aria-hidden="true">+</span>';

  var root = document.querySelector("[data-site-header]");
  if (root) {
    var patientLinks = [
      ["patient-home", "Find a doctor", "home.html"],
      ["patient-confirmation", "My booking", "confirmation.html"],
      ["staff", "Staff workspace", "../admin/dashboard.html"],
    ];
    var patientNav = patientLinks
      .map(function (item) {
        return (
          '<a href="' +
          item[2] +
          '"' +
          (page === item[0] ? ' aria-current="page"' : "") +
          ">" +
          item[1] +
          "</a>"
        );
      })
      .join("");
    root.outerHTML =
      '<header class="patient-navbar"><a class="brand" href="../../index.html">' +
      brandMark +
      "Healthcare<span>+</span></a>" +
      '<nav aria-label="Patient navigation">' +
      patientNav +
      "</nav></header>";
  }

  var layout = document.querySelector("[data-staff-layout]");
  if (layout) {
    var receptionPage =
      page === "schedules" || page === "check-in" || page === "queue";
    var adminPath = receptionPage ? "../admin/" : "";
    var receptionPath = receptionPage ? "" : "../reception/";
    var links = [
      ["dashboard", "Dashboard", adminPath + "dashboard.html"],
      ["appointments", "Appointments", adminPath + "appointments.html"],
      ["doctors", "Doctors", adminPath + "doctors.html"],
      ["schedules", "Schedules", receptionPath + "schedules.html"],
      ["check-in", "Check-in", receptionPath + "check-in.html"],
      ["queue", "Live queue", receptionPath + "queue.html"],
    ];
    var nav = links
      .map(function (item) {
        return (
          '<a href="' +
          item[2] +
          '"' +
          (page === item[0] ? ' aria-current="page"' : "") +
          ">" +
          item[1] +
          "</a>"
        );
      })
      .join("");
    layout.outerHTML =
      '<aside class="staff-sidebar">' +
      '<a class="brand" href="../../index.html">' +
      brandMark +
      "Healthcare<span>+</span></a>" +
      '<p class="sidebar-subtitle">Clinic operations</p>' +
      '<nav aria-label="Staff navigation">' +
      nav +
      "</nav>" +
      '<div class="sidebar-footer">' +
      '<a class="sidebar-portal-link" href="../patient/home.html">Patient portal &rarr;</a>' +
      "</div>" +
      "</aside>";
  }
})();

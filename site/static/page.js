// Keeps an open status page current. Every page is complete without this script.
// - Once a minute it reads data.json (same origin, cache-busting query). When a newer
//   build is out, it fetches this page again and swaps the content in place.
// - It also re-checks the age of the last check against the browser clock, so a page left
//   open never keeps saying "Wszystko działa" on old data.
(function () {
  "use strict";
  var body = document.body;
  var base = body.getAttribute("data-base") || "";
  var INTERVAL = 60000;

  function age(lastCheck) {
    return lastCheck ? (Date.now() - new Date(lastCheck).getTime()) / 60000 : Infinity;
  }

  function markStale(data) {
    var banner = document.querySelector(".banner");
    var tpl = document.getElementById("stale-banner");
    if (!banner || !tpl || banner.getAttribute("data-state") === "stale" || banner.getAttribute("data-state") === "nodata") return;
    if (age(data.lastCheck) > data.staleAfterMinutes) banner.replaceWith(tpl.content.cloneNode(true));
  }

  function checkedPeriods() {
    var out = {};
    document.querySelectorAll(".periods input:checked").forEach(function (i) { out[i.name] = i.value; });
    return out;
  }

  function swap(html) {
    var active = document.activeElement;
    var main = document.getElementById("tresc");
    // Do not pull content from under someone who is using it.
    if (active && active !== document.body && main.contains(active) && active.tagName !== "A") return false;
    var doc = new DOMParser().parseFromString(html, "text/html");
    var next = doc.getElementById("tresc");
    if (!next) return false;
    var periods = checkedPeriods();
    main.innerHTML = next.innerHTML;
    Object.keys(periods).forEach(function (name) {
      var input = document.querySelector('.periods input[name="' + name + '"][value="' + periods[name] + '"]');
      if (input) input.checked = true;
    });
    document.title = doc.title;
    body.setAttribute("data-generated", doc.body.getAttribute("data-generated"));
    return true;
  }

  function refresh() {
    if (document.hidden) return;
    var t = Date.now();
    fetch(base + "/data.json?t=" + t, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (data) {
        if (data.generatedAt > body.getAttribute("data-generated")) {
          return fetch(location.pathname + "?t=" + t, { cache: "no-store" })
            .then(function (r) { return r.ok ? r.text() : Promise.reject(r.status); })
            .then(function (html) { swap(html); markStale(data); });
        }
        markStale(data);
      })
      .catch(function () { /* Offline or a deploy in progress: keep what is shown. */ });
  }

  setInterval(refresh, INTERVAL);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
  refresh();
})();

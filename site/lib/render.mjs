// HTML pages from the model. Every page is complete without JavaScript.

import { SITE_URL, basePath } from "../config.mjs";
import { chart } from "./chart.mjs";
import { dateTime, day, dayKey, duration, esc, markdown, ms, percent, shortDay } from "./format.mjs";
import { PERIOD_KEYS, overallState } from "./data.mjs";

const B = () => basePath();
const url = (p) => `${B()}/${p}`.replace(/\/+$/, "/");

const PERIOD_LABEL = { day: "24 h", week: "7 dni", month: "30 dni", year: "Rok" };
const PERIOD_WORDS = { day: "ostatnie 24 godziny", week: "ostatnie 7 dni", month: "ostatnie 30 dni", year: "ostatni rok" };
const PERIOD_MS = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5, year: 365 * 864e5 };
const DEFAULT_PERIOD = "week";

const STATUS = {
  up: { word: "Działa", symbol: "✓" },
  degraded: { word: "Spowolnienie", symbol: "!" },
  down: { word: "Awaria", symbol: "×" },
  unknown: { word: "Brak danych", symbol: "?" },
};

export const badge = (status) =>
  `<span class="badge badge-${status}"><span aria-hidden="true">${STATUS[status].symbol}</span> ${STATUS[status].word}</span>`;

const list = (names) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} i ${names.at(-1)}`;

const layout = ({ title, description, path, body, model }) => `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#ffffff">
<meta name="color-scheme" content="light">
<meta property="og:type" content="website">
<meta property="og:locale" content="pl_PL">
<meta property="og:site_name" content="Status Estetify">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(SITE_URL + "/" + path)}">
<meta property="og:image" content="${esc(SITE_URL)}/logo-512.png">
<link rel="icon" href="${url("favicon.svg")}" type="image/svg+xml">
<link rel="icon" href="${url("logo-192.png")}" type="image/png">
<link rel="apple-touch-icon" href="${url("logo-192.png")}">
<link rel="manifest" href="${url("manifest.json")}">
<link rel="preload" href="${url("fonts/inter-latin-400.woff2")}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${url("estetify.css")}?v=${esc(model.version)}">
<script src="${url("page.js")}?v=${esc(model.version)}" defer></script>
</head>
<body data-generated="${esc(model.generatedAt)}" data-base="${esc(B())}">
<a class="skip" href="#tresc">Przejdź do treści</a>
<header class="top">
<div class="wrap top-row">
<a class="brand" href="${url("")}"><img src="${url("logo.svg")}" alt="Estetify" width="96" height="36"><span class="tag">Status</span></a>
<nav aria-label="Linki"><a href="https://app.estetify.pl">Otwórz aplikację</a><a href="https://www.estetify.pl">estetify.pl</a></nav>
</div>
</header>
<main id="tresc" class="wrap">
${body}
</main>
<footer class="foot"><div class="wrap">Estetify · <a href="https://www.estetify.pl">estetify.pl</a> · <a href="mailto:biuro@estetify.pl">biuro@estetify.pl</a></div></footer>
</body>
</html>
`;

/** Overall banner. The page script swaps in the stale variant if the data ages in the browser. */
export const banner = (model, now) => {
  const o = overallState(model, now);
  const last = model.lastCheck
    ? `<p class="banner-meta">Ostatnie sprawdzenie: <time datetime="${esc(model.lastCheck)}">${esc(dateTime(model.lastCheck))}</time></p>`
    : "";
  const staleText = model.lastCheck
    ? `Ostatnie sprawdzenie było ${esc(dateTime(model.lastCheck))}. Stan usług mógł się od tego czasu zmienić.`
    : "";
  const variants = {
    nodata: ["info", "Zbieramy pierwsze pomiary", "Status pojawi się tu po pierwszych sprawdzeniach usług."],
    stale: ["warning", "Brak aktualnych danych", staleText],
    down: ["error", `Awaria: ${esc(list(o.down))}`, o.degraded.length ? `Spowolnienie: ${esc(list(o.degraded))}.` : ""],
    degraded: ["warning", `Spowolnienie: ${esc(list(o.degraded))}`, "Usługa działa, ale odpowiada wolniej niż zwykle."],
    maintenance: ["info", "Trwają prace serwisowe", ""],
    up: ["success", "Wszystko działa", ""],
  };
  const [tone, title, text] = variants[o.state];
  return `<section class="banner banner-${tone}" data-state="${o.state}" aria-live="polite">
<span class="banner-icon" aria-hidden="true">${{ success: "✓", warning: "!", error: "×", info: "i" }[tone]}</span>
<div><p class="banner-title">${title}</p>${text ? `<p class="banner-text">${text}</p>` : ""}${o.state === "stale" ? "" : last}</div>
</section>
<template id="stale-banner"><section class="banner banner-warning" data-state="stale" aria-live="polite"><span class="banner-icon" aria-hidden="true">!</span><div><p class="banner-title">Brak aktualnych danych</p><p class="banner-text">${staleText}</p></div></section></template>`;
};

const periodSwitch = (id) => `<fieldset class="periods">
<legend class="sr-only">Okres</legend>
${PERIOD_KEYS.map(
  (k) =>
    `<input type="radio" name="${id}" id="${id}-${k}" value="${k}"${k === DEFAULT_PERIOD ? " checked" : ""}><label for="${id}-${k}">${PERIOD_LABEL[k]}</label>`,
).join("")}
</fieldset>`;

const daysStrip = (c, large) => {
  const withData = c.days.filter((d) => d.state !== "nodata");
  const bad = withData.filter((d) => d.minutes > 0);
  const summary = !withData.length
    ? "Brak danych z ostatnich 90 dni."
    : bad.length
      ? `${bad.length} ${bad.length === 1 ? "dzień" : "dni"} z przerwą w ostatnich 90 dniach, razem ${bad.reduce((a, d) => a + d.minutes, 0)} min.`
      : `Bez przerw od ${esc(shortDay(withData[0].date + "T12:00:00Z"))} (${withData.length} ${withData.length === 1 ? "dzień" : "dni"} pomiarów).`;
  const word = { nodata: "brak danych", up: "bez przerw", minor: "krótka przerwa", major: "przerwa" };
  return `<div class="days${large ? " days-large" : ""}">
<ol class="days-cells" aria-hidden="true">${c.days
    .map(
      (d) =>
        `<li class="day day-${d.state}" title="${esc(shortDay(d.date + "T12:00:00Z"))}: ${
          d.state === "nodata" ? "brak danych" : d.minutes ? `${d.minutes} min przerwy` : word[d.state]
        }"></li>`,
    )
    .join("")}</ol>
<div class="days-axis" aria-hidden="true"><span>90 dni temu</span><span>Dziś</span></div>
<p class="days-summary">${summary}</p>
</div>`;
};

const figures = (c) =>
  PERIOD_KEYS.map(
    (k) => `<dl class="figures pv pv-${k}">
<div><dt>Dostępność</dt><dd>${percent(c.periods[k].uptime)}</dd></div>
<div><dt>Średni czas odpowiedzi</dt><dd>${ms(c.periods[k].avgMs)}</dd></div>
</dl>`,
  ).join("");

const charts = (c, now, large) =>
  PERIOD_KEYS.map(
    (k) =>
      `<div class="pv pv-${k}">${chart(c.periods[k].series, {
        from: new Date(now.getTime() - PERIOD_MS[k]),
        to: now,
        label: PERIOD_WORDS[k],
        hours: k === "day",
        large,
      })}</div>`,
  ).join("");

const componentCard = (c, now) => `<article class="card component" id="usluga-${esc(c.slug)}">
<header class="card-head"><h3><a href="${url(`history/${c.slug}/`)}">${esc(c.name)}</a></h3>${badge(c.status)}</header>
${figures(c)}
${charts(c, now, false)}
${daysStrip(c, false)}
</article>`;

const incidentRow = (i, now) => `<li class="incident incident-${i.type}${i.end ? "" : " incident-open"}">
<span class="incident-icon" aria-hidden="true">${i.type === "down" ? "×" : "!"}</span>
<div class="incident-body">
<a class="incident-title" href="${url(`incident/${i.number}/`)}">${esc(i.title)}</a>
<p class="incident-meta">${
  i.end
    ? `${esc(dateTime(i.start))}, trwało ${esc(duration(new Date(i.end) - new Date(i.start)))}`
    : `Od ${esc(dateTime(i.start))}, trwa ${esc(duration(now - new Date(i.start)))}`
}${i.updates.length ? `, aktualizacje: ${i.updates.length}` : ""}</p>
</div>
</li>`;

const maintenanceRow = (m) => `<li class="incident incident-maintenance">
<span class="incident-icon" aria-hidden="true">i</span>
<div class="incident-body">
<p class="incident-title">${esc(m.title)}${m.state === "ongoing" ? " <span class=\"badge badge-info\">Trwa</span>" : ""}</p>
<p class="incident-meta">${esc(dateTime(m.start))} - ${esc(dateTime(m.end))}${m.components.length ? `. Dotyczy: ${esc(list(m.components))}` : ""}</p>
${m.description ? `<div class="incident-text">${markdown(m.description)}</div>` : ""}
</div>
</li>`;

const intro = `<header class="intro">
<h1>Czy Estetify działa?</h1>
<p class="lead">Co kilka minut sprawdzamy aplikację, rezerwacje online, SMS-y i stronę estetify.pl. Jeśli tutaj wszystko działa, a u Ciebie coś nie, napisz do nas: <a href="mailto:biuro@estetify.pl">biuro@estetify.pl</a>.</p>
</header>`;

export const homePage = (model, now) => {
  const open = model.incidents.filter((i) => !i.end);
  const recent = model.incidents.filter((i) => i.end).slice(0, 5);
  const maint = model.maintenance
    .filter((m) => m.state !== "completed")
    .sort((a, b) => (a.state === b.state ? (a.start < b.start ? -1 : 1) : a.state === "ongoing" ? -1 : 1));
  const o = overallState(model, now);
  const body = `${intro}
${banner(model, now)}
${open.length ? `<section aria-labelledby="h-trwa"><h2 id="h-trwa">Trwające problemy</h2><ul class="incidents">${open.map((i) => incidentRow(i, now)).join("")}</ul></section>` : ""}
${maint.length ? `<section aria-labelledby="h-prace"><h2 id="h-prace">Prace serwisowe</h2><ul class="incidents">${maint.map(maintenanceRow).join("")}</ul></section>` : ""}
<section class="services" aria-labelledby="h-uslugi">
<div class="section-head"><h2 id="h-uslugi">Usługi</h2>${periodSwitch("okres")}</div>
${model.components.map((c) => componentCard(c, now)).join("")}
</section>
<section aria-labelledby="h-zdarzenia">
<div class="section-head"><h2 id="h-zdarzenia">Ostatnie zdarzenia</h2>${model.incidents.length ? `<a class="more" href="${url("zdarzenia/")}">Wszystkie zdarzenia</a>` : ""}</div>
${recent.length ? `<ul class="incidents">${recent.map((i) => incidentRow(i, now)).join("")}</ul>` : `<p class="empty">Od początku pomiarów nie było awarii ani spowolnień.</p>`}
</section>`;
  const title = { up: "Status Estetify: wszystko działa", down: "Status Estetify: awaria", degraded: "Status Estetify: spowolnienie", maintenance: "Status Estetify: prace serwisowe", stale: "Status Estetify", nodata: "Status Estetify" }[o.state];
  return layout({
    title,
    description: "Aktualny stan aplikacji Estetify, rezerwacji online, SMS-ów i strony estetify.pl.",
    path: "",
    body,
    model,
  });
};

export const componentPage = (model, c, now) => {
  const incidents = model.incidents.filter((i) => i.slug === c.slug);
  const body = `<p class="back"><a href="${url("")}">← Wszystkie usługi</a></p>
<header class="page-head"><h1>${esc(c.name)}</h1>${badge(c.status)}</header>
${c.since ? `<p class="lead">Sprawdzamy od ${esc(day(c.since))}.</p>` : `<p class="lead">Tej usługi jeszcze nie sprawdziliśmy.</p>`}
<section aria-labelledby="h-dost">
<h2 id="h-dost">Dostępność</h2>
<div class="table-wrap"><table class="uptime">
<thead><tr><th scope="col">Okres</th><th scope="col">Dostępność</th><th scope="col">Średni czas odpowiedzi</th></tr></thead>
<tbody>${PERIOD_KEYS.map((k) => `<tr><th scope="row">${PERIOD_LABEL[k]}</th><td>${percent(c.periods[k].uptime)}</td><td>${ms(c.periods[k].avgMs)}</td></tr>`).join("")}
<tr><th scope="row">Od początku</th><td>${percent(c.uptimeAll)}</td><td>${ms(c.avgMsAll)}</td></tr></tbody>
</table></div>
</section>
<section class="services" aria-labelledby="h-czas">
<div class="section-head"><h2 id="h-czas">Czas odpowiedzi</h2>${periodSwitch("okres-wykres")}</div>
<div class="card">${charts(c, now, true)}</div>
</section>
<section aria-labelledby="h-90">
<h2 id="h-90">Ostatnie 90 dni</h2>
<div class="card">${daysStrip(c, true)}
<ul class="legend"><li><span class="day day-up"></span>Bez przerw</li><li><span class="day day-minor"></span>Do 30 min przerwy</li><li><span class="day day-major"></span>Ponad 30 min przerwy</li><li><span class="day day-nodata"></span>Brak danych</li></ul></div>
</section>
<section aria-labelledby="h-zd">
<h2 id="h-zd">Zdarzenia</h2>
${incidents.length ? `<ul class="incidents">${incidents.map((i) => incidentRow(i, now)).join("")}</ul>` : `<p class="empty">Bez awarii i spowolnień od początku pomiarów.</p>`}
</section>`;
  return layout({
    title: `${c.name}: ${STATUS[c.status].word.toLowerCase()} | Status Estetify`,
    description: `Stan usługi ${c.name}: dostępność, czas odpowiedzi i zdarzenia.`,
    path: `history/${c.slug}/`,
    body,
    model,
  });
};

export const incidentPage = (model, i, now) => {
  const updates = [
    { at: i.start, html: `<p>${i.type === "down" ? "Wykryliśmy awarię" : "Wykryliśmy spowolnienie"}: ${esc(i.componentName)}.</p>`, auto: true },
    ...i.updates.map((u) => ({ at: u.at, html: u.fromBot ? `<p>${esc(u.text)}</p>` : markdown(u.text), auto: u.fromBot })),
  ];
  if (i.end && !i.updates.some((u) => u.fromBot))
    updates.push({ at: i.end, html: `<p>Rozwiązane.</p>`, auto: true });
  updates.sort((a, b) => (a.at < b.at ? 1 : -1));
  const body = `<p class="back"><a href="${url("zdarzenia/")}">← Wszystkie zdarzenia</a></p>
<header class="page-head"><h1>${esc(i.title)}</h1>${i.end ? `<span class="badge badge-up"><span aria-hidden="true">✓</span> Rozwiązane</span>` : `<span class="badge badge-${i.type}"><span aria-hidden="true">${i.type === "down" ? "×" : "!"}</span> Trwa</span>`}</header>
<dl class="facts">
<div><dt>Początek</dt><dd>${esc(dateTime(i.start))}</dd></div>
<div><dt>${i.end ? "Koniec" : "Trwa od"}</dt><dd>${i.end ? esc(dateTime(i.end)) : esc(duration(now - new Date(i.start)))}</dd></div>
${i.end ? `<div><dt>Czas trwania</dt><dd>${esc(duration(new Date(i.end) - new Date(i.start)))}</dd></div>` : ""}
</dl>
<section aria-labelledby="h-akt">
<h2 id="h-akt">Przebieg</h2>
<ol class="updates">${updates
    .map(
      (u) => `<li class="update"><p class="update-meta"><time datetime="${esc(u.at)}">${esc(dateTime(u.at))}</time>, ${u.auto ? "monitoring" : "Zespół Estetify"}</p><div class="update-text">${u.html}</div></li>`,
    )
    .join("")}</ol>
</section>
${i.slug ? `<p><a href="${url(`history/${i.slug}/`)}">Stan usługi ${esc(i.componentName)} →</a></p>` : ""}`;
  return layout({
    title: `${i.title}, ${day(i.start)} | Status Estetify`,
    description: `${i.title}: początek ${dateTime(i.start)}${i.end ? `, czas trwania ${duration(new Date(i.end) - new Date(i.start))}` : ", trwa"}.`,
    path: `incident/${i.number}/`,
    body,
    model,
  });
};

export const historyPage = (model, now) => {
  const groups = new Map();
  for (const i of model.incidents) {
    const k = dayKey(i.start);
    if (!groups.has(k)) groups.set(k, { label: day(i.start), items: [] });
    groups.get(k).items.push(i);
  }
  const done = model.maintenance.filter((m) => m.state === "completed");
  const body = `<p class="back"><a href="${url("")}">← Wszystkie usługi</a></p>
<header class="page-head"><h1>Zdarzenia</h1></header>
<p class="lead">Awarie i spowolnienia wykryte przez monitoring, od najnowszych.</p>
${groups.size ? [...groups.values()].map((g) => `<section><h2>${esc(g.label)}</h2><ul class="incidents">${g.items.map((i) => incidentRow(i, now)).join("")}</ul></section>`).join("") : `<p class="empty">Od początku pomiarów nie było awarii ani spowolnień.</p>`}
${done.length ? `<section aria-labelledby="h-prace"><h2 id="h-prace">Zakończone prace serwisowe</h2><ul class="incidents">${done.map(maintenanceRow).join("")}</ul></section>` : ""}`;
  return layout({ title: "Zdarzenia | Status Estetify", description: "Historia awarii i spowolnień usług Estetify.", path: "zdarzenia/", body, model });
};

export const notFoundPage = (model) =>
  layout({
    title: "Nie ma takiej strony | Status Estetify",
    description: "Nie ma takiej strony.",
    path: "404.html",
    body: `<header class="page-head"><h1>Nie ma takiej strony</h1></header><p class="lead">Aktualny stan usług znajdziesz na <a href="${url("")}">stronie głównej statusu</a>.</p>`,
    model,
  });

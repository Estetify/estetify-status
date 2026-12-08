import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { build } from "../build.mjs";
import { siteUrl } from "../config.mjs";
import { chart } from "../lib/chart.mjs";
import { buildModel, dayStrip, overallState, parseMaintenance, parseSites, seriesFromCommits } from "../lib/data.mjs";
import { duration, markdown, percent } from "../lib/format.mjs";
import { componentPage, homePage, incidentPage } from "../lib/render.mjs";
import * as fx from "./fixtures.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const model = (input) => Object.assign(buildModel(input), { version: "test" });
const bannerTitle = (html) => /class="banner-title">([^<]*)</.exec(html)?.[1];

test("reads the sites from .upptimerc.yml, the repository's own file included", () => {
  assert.deepEqual(parseSites(fx.UPPTIMERC), fx.SITES);
  const real = parseSites(readFileSync(join(repoRoot, ".upptimerc.yml"), "utf8"));
  assert.ok(real.length >= 4 && real.every((s) => s.name && s.slug));
});

test("response times come from Upptime's commit messages; zero and malformed are skipped", () => {
  const s = seriesFromCommits([
    { date: "2026-12-01T10:00:00Z", message: "🟩 Aplikacja is up (200 in 403 ms) [skip ci] [upptime]" },
    { date: "2026-12-01T11:00:00Z", message: "🟥 Aplikacja is down (500 in 0 ms) [skip ci] [upptime]" },
    { date: "2026-12-01T09:00:00Z", message: ":bento: Update graphs [skip ci]" },
  ]);
  assert.deepEqual(s, [["2026-12-01T10:00:00Z", 403]]);
});

test("all up: green banner, badges with words, no incidents", () => {
  const m = model(fx.allUp());
  assert.equal(overallState(m, fx.NOW).state, "up");
  const html = homePage(m, fx.NOW);
  assert.equal(bannerTitle(html), "Wszystko działa");
  assert.match(html, /Ostatnie sprawdzenie/);
  assert.equal((html.match(/badge badge-up/g) || []).length, 4);
  assert.match(html, /Od początku pomiarów nie było awarii/);
  assert.match(html, /<html lang="pl">/);
});

test("one down and one degraded: outage banner names both, open incidents listed first", () => {
  const m = model(fx.withIncident());
  const o = overallState(m, fx.NOW);
  assert.equal(o.state, "down");
  const html = homePage(m, fx.NOW);
  assert.equal(bannerTitle(html), "Awaria: Aplikacja");
  assert.match(html, /Spowolnienie: Rezerwacje online/);
  assert.match(html, /Trwające problemy/);
  assert.match(html, /Aplikacja: awaria/);
  assert.match(html, /Rezerwacje online: spowolnienie/);
  assert.doesNotMatch(html, /Wszystko działa/);
});

test("incident updates: members as written and escaped, strangers dropped, bot phrase translated, no logins", () => {
  const m = model(fx.withIncident());
  const open = m.incidents.find((i) => i.number === 21);
  assert.equal(open.updates.length, 1);
  const page = incidentPage(m, open, fx.NOW);
  assert.match(page, /Sprawdzamy serwer\. <strong>Rezerwacje<\/strong> działają\./);
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(page, /&lt;script&gt;/);
  assert.doesNotMatch(page, /spam from a stranger/);
  assert.match(page, /Zespół Estetify/);
  assert.match(page, /<title>Aplikacja: awaria, /);
  const closed = incidentPage(m, m.incidents.find((i) => i.number === 9), fx.NOW);
  assert.match(closed, /Rozwiązane\. SMS znowu działa\./);
  assert.doesNotMatch(closed, /Resolved|is back up|abc1234/);
  assert.match(closed, /12 min/);
});

test("maintenance: Upptime's front matter, ongoing banner, strangers' issues ignored", () => {
  const meta = parseMaintenance("Tekst.\n<!--\nstart: 2026-12-20T11:30:00Z\nend: 2026-12-20T12:30:00Z\nexpectedDown: app, sms\n-->");
  assert.equal(meta.start, "2026-12-20T11:30:00Z");
  assert.deepEqual(meta.expectedDown, ["app", "sms"]);
  assert.equal(meta.description, "Tekst.");
  const m = model(fx.withMaintenance());
  assert.deepEqual(m.maintenance.map((x) => [x.number, x.state]), [[31, "planned"], [30, "ongoing"]]);
  assert.equal(overallState(m, fx.NOW).state, "maintenance");
  const html = homePage(m, fx.NOW);
  assert.equal(bannerTitle(html), "Trwają prace serwisowe");
  assert.match(html, /Dotyczy: Aplikacja i SMS/);
  assert.doesNotMatch(html, /Spam/);
});

test("stale data never says everything works, and carries the time of the last check", () => {
  const m = model(fx.stale());
  assert.equal(overallState(m, fx.NOW).state, "stale");
  const html = homePage(m, fx.NOW);
  assert.equal(bannerTitle(html), "Brak aktualnych danych");
  assert.doesNotMatch(html, /Wszystko działa/);
  assert.match(html, /Ostatnie sprawdzenie było 20 grudnia 2026/);
  // The browser can switch a fresh page to this banner when it ages.
  assert.match(homePage(model(fx.allUp()), fx.NOW), /<template id="stale-banner">/);
});

test("no data yet: an intentional empty state, not an error", () => {
  const m = model(fx.noData());
  assert.equal(overallState(m, fx.NOW).state, "nodata");
  const html = homePage(m, fx.NOW);
  assert.equal(bannerTitle(html), "Zbieramy pierwsze pomiary");
  assert.match(html, /Brak pomiarów w tym okresie/);
  assert.match(html, /Brak danych z ostatnich 90 dni/);
});

test("a component added later shows as no data, the others are unaffected", () => {
  const m = model(fx.addedLater());
  const added = m.components.find((c) => c.slug === "payments");
  assert.equal(added.status, "unknown");
  assert.ok(added.days.every((d) => d.state === "nodata"));
  assert.equal(overallState(m, fx.NOW).state, "up");
  assert.match(componentPage(m, added, fx.NOW), /Tej usługi jeszcze nie sprawdziliśmy/);
});

test("90-day strip: days before monitoring started are 'no data', not green", () => {
  const cells = dayStrip({ "2026-12-18": 5, "2026-12-19": 45 }, "2026-12-15T08:00:00Z", fx.NOW);
  assert.equal(cells.length, 90);
  assert.equal(cells.at(-1).date, "2026-12-20");
  assert.equal(cells.find((c) => c.date === "2026-12-14").state, "nodata");
  assert.equal(cells.find((c) => c.date === "2026-12-15").state, "up");
  assert.equal(cells.find((c) => c.date === "2026-12-18").state, "minor");
  assert.equal(cells.find((c) => c.date === "2026-12-19").state, "major");
});

test("Polish formatting", () => {
  assert.equal(duration(12 * 60000), "12 min");
  assert.equal(duration(65 * 60000), "1 h 5 min");
  assert.equal(duration(50 * 3600000), "2 dni 2 h");
  assert.equal(percent(99.98), "99,98%");
  assert.equal(percent(100), "100%");
  assert.equal(markdown("[x](javascript:alert(1))"), "<p>[x](javascript:alert(1))</p>");
});

// Builds with the real CLI in a child process, as CI does, so SITE_URL is read from the
// environment exactly as the workflow passes it (the base_url of the Pages site).
const fullBuild = (siteUrl) => {
  const dir = mkdtempSync(join(tmpdir(), "status-"));
  const repo = join(dir, "repo");
  mkdirSync(join(repo, "history"), { recursive: true });
  cpSync(join(repoRoot, "assets"), join(repo, "assets"), { recursive: true });
  writeFileSync(join(repo, ".upptimerc.yml"), fx.UPPTIMERC);
  const input = fx.withIncident();
  writeFileSync(join(repo, "history/summary.json"), JSON.stringify(input.summary));
  for (const [slug, h] of Object.entries(input.history))
    writeFileSync(join(repo, `history/${slug}.yml`), Object.entries(h).map(([k, v]) => `${k}: ${v}`).join("\n"));
  writeFileSync(join(dir, "api.json"), JSON.stringify(input));
  const out = join(dir, "out");
  const env = { ...process.env };
  delete env.SITE_URL;
  if (siteUrl !== undefined) env.SITE_URL = siteUrl;
  execFileSync(process.execPath, [join(repoRoot, "site/build.mjs"), "--repo", repo, "--api", join(dir, "api.json"), "--out", out, "--now", fx.NOW.toISOString()], { env, stdio: "pipe" });
  return out;
};

test("site URL: trailing slash dropped, http from the Pages API upgraded, empty refused", () => {
  assert.equal(siteUrl("https://estetify.github.io/estetify-status/"), "https://estetify.github.io/estetify-status");
  assert.equal(siteUrl("http://status.estetify.pl/"), "https://status.estetify.pl");
  assert.equal(siteUrl("https://status.estetify.pl"), "https://status.estetify.pl");
  assert.throws(() => siteUrl(""), /SITE_URL is set but empty/);
});

// [SITE_URL passed to the build, base path, origin]. undefined is a local build.
const BASES = [
  [undefined, "/estetify-status", "https://estetify.github.io"],
  ["https://estetify.github.io/estetify-status", "/estetify-status", "https://estetify.github.io"],
  ["http://status.estetify.pl/", "", "https://status.estetify.pl"],
];

for (const [given, base, origin] of BASES) {
  test(`full build at ${given ?? "the default address"}: every page and file, only same-origin resources under "${base}/"`, () => {
    const out = fullBuild(given);

    for (const f of ["index.html", "404.html", "data.json", "series.json", "zdarzenia/index.html", "history/app/index.html", "incident/21/index.html", "estetify.css", "page.js", "logo.svg", "manifest.json", "fonts/inter-latin-400.woff2"])
      assert.ok(statSync(join(out, f)).size > 0, f);

    const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
    for (const f of files(out).filter((f) => /\.(html|js|css|json)$/.test(f))) {
      const text = readFileSync(f, "utf8");
      assert.doesNotMatch(text, /api\.github\.com|githubusercontent\.com|duckduckgo|googleapis|gstatic/, f);
      if (base === "") assert.doesNotMatch(text, /estetify-status|github\.io/, f);
      if (f.endsWith(".html")) {
        for (const [, attr, value] of text.matchAll(/\s(src|href)="([^"]+)"/g)) {
          const external = /^https:\/\/(app\.estetify\.pl|www\.estetify\.pl)\/?$|^mailto:biuro@estetify\.pl$/.test(value);
          const local = value.startsWith(`${base}/`) && !value.startsWith("//");
          assert.ok(local || external || /^#/.test(value), `${f}: ${attr}=${value}`);
          // Every same-origin link resolves to a file of the build.
          if (local) {
            const path = value.slice(base.length).split("?")[0].replace(/^\//, "");
            assert.ok(statSync(join(out, path.endsWith("/") || path === "" ? join(path, "index.html") : path)).isFile(), `${f}: ${value} is not in the build`);
          }
        }
        assert.match(text, new RegExp(`data-base="${base}"`), f);
        assert.doesNotMatch(text, /health\/ready|health\/sms/, f);
      }
    }

    const home = readFileSync(join(out, "index.html"), "utf8");
    assert.match(home, new RegExp(`<link rel="stylesheet" href="${base}/estetify\\.css\\?v=`));
    assert.match(home, new RegExp(`<script src="${base}/page\\.js\\?v=`));
    assert.match(home, new RegExp(`href="${base}/history/app/"`));
    assert.match(home, new RegExp(`href="${base}/incident/21/"`));
    assert.match(home, new RegExp(`<meta property="og:url" content="${origin}${base}/">`));
    assert.match(home, new RegExp(`<meta property="og:image" content="${origin}${base}/logo-512\\.png">`));
    const service = readFileSync(join(out, "history/app/index.html"), "utf8");
    assert.match(service, new RegExp(`<a href="${base}/">← Wszystkie usługi</a>`));
    assert.match(service, new RegExp(`<meta property="og:url" content="${origin}${base}/history/app/">`));
    assert.match(readFileSync(join(out, "404.html"), "utf8"), new RegExp(`href="${base}/">stronie głównej statusu`));

    // The once-a-minute refresh: page.js fetches data-base + "/data.json", a file of the build.
    assert.match(readFileSync(join(out, "page.js"), "utf8"), /fetch\(base \+ "\/data\.json\?t=" \+ t/);
    const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    assert.equal(manifest.start_url, `${base}/`);
    assert.deepEqual(manifest.icons.map((i) => i.src), [`${base}/logo-192.png`, `${base}/logo-512.png`]);

    const data = JSON.parse(readFileSync(join(out, "data.json"), "utf8"));
    assert.equal(data.components.length, 4);
    assert.equal(data.components[0].series, undefined, "data.json is polled every minute and carries no series");
    const series = JSON.parse(readFileSync(join(out, "series.json"), "utf8"));
    assert.deepEqual(Object.keys(series), ["app", "self-booking", "sms", "website"]);
    assert.ok(series.app.length > 0);
  });
}

// Chart helpers: a series of [iso, ms] at the given minutes before NOW.
const at = (...minutesAgo) => minutesAgo.map((m, i) => [new Date(fx.NOW.getTime() - m * 60000).toISOString(), 300 + i * 10]);
const paths = (html) => {
  const d = (cls) => new RegExp(`class="${cls}" d="([^"]*)"`).exec(html)?.[1] || "";
  return { line: d("line"), area: d("area"), dots: (html.match(/class="dot[ "]/g) || []).length, lone: (html.match(/dot-lone/g) || []).length };
};
const dayChart = (points) => chart(points, { from: new Date(fx.NOW.getTime() - 864e5), label: "ostatnie 24 godziny" });

test("chart: points more than 150 min apart are not joined, by line or fill", () => {
  // Four points a few minutes apart, then 9.5 hours without a measurement, then one more:
  // the shape of the first day of data on the live page.
  const html = dayChart(at(630, 606, 603, 599, 60));
  const { line, area, dots } = paths(html);
  assert.equal((line.match(/M/g) || []).length, 1, "one line segment for the first four points");
  assert.equal((line.match(/L/g) || []).length, 3);
  assert.equal((area.match(/Z/g) || []).length, 1, "the fill closes under the first segment only");
  assert.equal(dots, 5);
  assert.equal(paths(html).lone, 1, "the fifth point, with no neighbour, is drawn as a solid dot");
  assert.match(html, /Przerwa w linii oznacza brak pomiaru czasu odpowiedzi, a nie awarię\./);

  // Hourly points with one missed run (2 h apart) stay one line; two missed runs (3 h) break it.
  assert.equal((paths(dayChart(at(600, 540, 480, 360, 300))).line.match(/M/g) || []).length, 1);
  assert.equal((paths(dayChart(at(600, 540, 360, 300))).line.match(/M/g) || []).length, 2);
  assert.doesNotMatch(dayChart(at(600, 540, 480, 360, 300)), /Przerwa w linii/);
});

test("chart: only isolated points, no line and no fill, every one a dot", () => {
  const html = dayChart(at(1200, 900, 600, 300));
  const { line, area, dots } = paths(html);
  assert.equal(line, "");
  assert.equal(area, "");
  assert.equal(dots, 4);
  assert.equal(paths(html).lone, 4);
});

test("chart: one point in the period is said in words, none is an empty state", () => {
  assert.match(dayChart(at(60)), /Jeden pomiar w tym okresie: 300 ms/);
  assert.doesNotMatch(dayChart(at(60)), /<svg/);
  assert.match(dayChart([]), /Brak pomiarów w tym okresie\./);
});

test("chart: the x axis ends at the last measurement, and the right label says so", () => {
  const html = dayChart(at(600, 540, 480));
  const xs = [...paths(html).line.matchAll(/[ML]([\d.]+),/g)].map((m) => Number(m[1]));
  assert.equal(xs.at(-1), 100, "the last point sits on the right edge");
  assert.equal(xs[0], 0, "the axis starts at the first measurement when monitoring began within the period");
  // 480 min before 12:00 UTC is 04:00 UTC, 05:00 in Warsaw.
  assert.match(html, /<span>Ostatni pomiar: 20 gru, 05:00<\/span>/);
});

test("chart: a year of hourly points is averaged into at most 240 drawn points", () => {
  const year = Array.from({ length: 8760 }, (_, i) => [new Date(fx.NOW.getTime() - (8760 - i) * 3600000).toISOString(), 400]);
  const html = chart(year, { from: new Date(fx.NOW.getTime() - 365 * 864e5), label: "ostatni rok" });
  const { line } = paths(html);
  assert.equal((line.match(/M/g) || []).length, 1, "hourly data is one continuous line");
  assert.ok((line.match(/L/g) || []).length < 240);
  assert.ok(html.length < 20000, `chart is ${html.length} bytes`);
});

test("periods: each tab holds only its window, and its average is of those points", () => {
  const input = fx.allUp();
  // Hourly for the last 2 days, daily before that for 60 days.
  const hourly = Array.from({ length: 48 }, (_, i) => [new Date(fx.NOW.getTime() - (48 - i) * 3600000).toISOString(), 100]);
  const daily = Array.from({ length: 60 }, (_, i) => [new Date(fx.NOW.getTime() - (62 - i) * 864e5).toISOString(), 400]);
  input.series.app = [...daily, ...hourly];
  const app = model(input).components.find((c) => c.slug === "app");
  const since = (d) => new Date(fx.NOW.getTime() - d * 864e5).toISOString();
  assert.equal(app.periods.day.series.length, 24);
  assert.ok(app.periods.day.series.every(([t]) => t >= since(1)));
  assert.equal(app.periods.week.series.length, 48 + 5);
  assert.equal(app.periods.month.series.length, 48 + 28);
  assert.equal(app.periods.year.series.length, 48 + 60);
  assert.equal(app.periods.day.avgMs, 100);
  assert.equal(app.periods.week.avgMs, Math.round((48 * 100 + 5 * 400) / 53));
  assert.equal(app.periods.year.avgMs, Math.round((48 * 100 + 60 * 400) / 108));
  // The figure shown above each tab's chart is that tab's average.
  const html = homePage(model(input), fx.NOW);
  assert.match(html, /pv-day">\s*<div><dt>Dostępność<\/dt><dd>[^<]*<\/dd><\/div>\s*<div><dt>Średni czas odpowiedzi<\/dt><dd>100 ms</);
  assert.equal(app.avgMsAll, app.periods.year.avgMs, "monitoring younger than a year: since the start is the year");
  assert.equal(model(fx.noData()).components[0].periods.week.avgMs, null);
});

test("monitoring cutoff: earlier points, days and start dates are left out of the page", () => {
  // The real setup: Upptime started at 22:43 Warsaw time on 7 Dec, the page counts from
  // midnight Warsaw time on 8 Dec (23:00 UTC on 7 Dec).
  const cutoff = "2026-12-07T23:00:00.000Z";
  const now = new Date("2026-12-08T12:00:00Z");
  const input = { ...fx.allUp(), now, monitoringStartsAt: cutoff, lastRun: { at: "2026-12-08T11:58:00Z", workflow: "uptime.yml", event: "schedule" } };
  input.history = Object.fromEntries(fx.SITES.map((s) => [s.slug, { ...fx.history("up"), startTime: "2026-12-07T21:43:13.701Z" }]));
  const before = [["2026-12-07T21:44:00Z", 900], ["2026-12-07T22:30:00Z", 800], ["2026-12-07T22:59:59Z", 700]];
  const after = [["2026-12-08T07:33:00Z", 300], ["2026-12-08T08:33:00Z", 400], ["2026-12-08T09:33:00Z", 500]];
  input.series = Object.fromEntries(fx.SITES.map((s) => [s.slug, [...before, ...after]]));
  input.summary = input.summary.map((s) => ({ ...s, dailyMinutesDown: { "2026-12-07": 20 } }));
  const m = model(input);
  const app = m.components.find((c) => c.slug === "app");

  for (const k of ["day", "week", "month", "year"]) assert.deepEqual(app.periods[k].series, after, k);
  assert.equal(app.periods.week.avgMs, 400);
  assert.equal(app.avgMsAll, 400);

  // 7 Dec is a UTC day that holds the cutoff, but in Warsaw it is the day before: no data.
  assert.equal(app.days.find((d) => d.date === "2026-12-07").state, "nodata");
  assert.equal(app.days.at(-1).date, "2026-12-08");
  assert.equal(app.days.at(-1).state, "up");
  assert.equal(app.days.filter((d) => d.state !== "nodata").length, 1);

  assert.equal(app.since, cutoff);
  const home = homePage(m, now);
  assert.match(home, /Bez przerw od 8 gru \(1 dzień pomiarów\)\./);
  assert.match(home, /<span>8 gru, 08:33<\/span>/, "the chart starts at the first point after the cutoff");
  const page = componentPage(m, app, now);
  assert.match(page, /Sprawdzamy od 8 grudnia 2026\./);
  // 7 Dec appears only as the tooltip of its grey "no data" cell.
  assert.match(home, /title="7 gru: brak danych"/);
  for (const html of [home, page]) assert.doesNotMatch(html.replace(/title="[^"]*: brak danych"/g, ""), /7 gru|7 grudnia|900 ms|800 ms|700 ms/);
});

test("monitoring cutoff: a later Upptime start and incidents before the cutoff are kept", () => {
  const cutoff = "2026-12-07T23:00:00.000Z";
  const input = { ...fx.withIncident(), monitoringStartsAt: cutoff };
  input.issues = [...input.issues, { number: 3, title: "🛑 SMS is down", state: "closed", created_at: "2026-12-07T22:00:00Z", closed_at: "2026-12-07T22:10:00Z", labels: ["status", "sms"], author_association: "OWNER" }];
  input.history.app = { ...input.history.app, startTime: "2026-12-10T08:00:00.000Z" };
  const m = model(input);
  assert.ok(m.incidents.some((i) => i.number === 3), "a real incident is never hidden by the cutoff");
  assert.equal(m.components.find((c) => c.slug === "app").since, "2026-12-10T08:00:00.000Z");
  assert.equal(m.components.find((c) => c.slug === "sms").since, cutoff);
});

test("monitoring cutoff: series.json carries no point before it", () => {
  const dir = mkdtempSync(join(tmpdir(), "status-cutoff-"));
  const repo = join(dir, "repo");
  mkdirSync(join(repo, "history"), { recursive: true });
  cpSync(join(repoRoot, "assets"), join(repo, "assets"), { recursive: true });
  writeFileSync(join(repo, ".upptimerc.yml"), fx.UPPTIMERC);
  const input = fx.allUp();
  const out = join(dir, "out");
  const cutoff = "2026-12-15T00:00:00.000Z";
  build({ repo, api: input, out, now: fx.NOW, monitoringStartsAt: cutoff });
  const series = JSON.parse(readFileSync(join(out, "series.json"), "utf8"));
  assert.ok(series.app.length > 0 && series.app.length < input.series.app.length);
  assert.ok(Object.values(series).flat().every(([t]) => t >= cutoff));
});

import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { build } from "../build.mjs";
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

test("full build: every page and file, only same-origin resources, no GitHub API or third parties", () => {
  const dir = mkdtempSync(join(tmpdir(), "status-"));
  const repo = join(dir, "repo");
  mkdirSync(join(repo, "history"), { recursive: true });
  cpSync(join(repoRoot, "assets"), join(repo, "assets"), { recursive: true });
  writeFileSync(join(repo, ".upptimerc.yml"), fx.UPPTIMERC);
  const input = fx.withIncident();
  writeFileSync(join(repo, "history/summary.json"), JSON.stringify(input.summary));
  for (const [slug, h] of Object.entries(input.history))
    writeFileSync(join(repo, `history/${slug}.yml`), Object.entries(h).map(([k, v]) => `${k}: ${v}`).join("\n"));
  const out = join(dir, "out");
  build({ repo, api: input, out, now: fx.NOW });

  for (const f of ["index.html", "404.html", "data.json", "zdarzenia/index.html", "history/app/index.html", "incident/21/index.html", "estetify.css", "page.js", "logo.svg", "manifest.json", "fonts/inter-latin-400.woff2"])
    assert.ok(statSync(join(out, f)).size > 0, f);

  const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
  for (const f of files(out).filter((f) => /\.(html|js|css|json)$/.test(f))) {
    const text = readFileSync(f, "utf8");
    assert.doesNotMatch(text, /api\.github\.com|githubusercontent\.com|duckduckgo|googleapis|gstatic/, f);
    if (f.endsWith(".html")) {
      for (const [, attr, value] of text.matchAll(/\s(src|href)="([^"]+)"/g)) {
        const external = /^https:\/\/(app\.estetify\.pl|www\.estetify\.pl)\/?$|^mailto:biuro@estetify\.pl$/.test(value);
        assert.ok(value.startsWith("/estetify-status/") || external || /^#/.test(value) || /^https:\/\/www\.estetify\.pl\/$/.test(value), `${f}: ${attr}=${value}`);
      }
      assert.doesNotMatch(text, /health\/ready|health\/sms/, f);
    }
  }
  const data = JSON.parse(readFileSync(join(out, "data.json"), "utf8"));
  assert.equal(data.components.length, 4);
  assert.ok(data.components[0].series.length > 0);
});

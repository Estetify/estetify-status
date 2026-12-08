// Turns Upptime's committed files and the repository's issues into the page model.
// Pure functions: no network, no file system, `now` is passed in.

import { DAYS_IN_STRIP, MONITORING_STARTS_AT, STALE_AFTER_MINUTES, TIME_ZONE } from "../config.mjs";

const DAY = 86400000;

/** The `sites:` list of .upptimerc.yml (name and slug of each entry). */
export const parseSites = (yaml) => {
  const block = yaml.split(/^sites:\s*$/m)[1];
  if (!block) return [];
  const sites = [];
  for (const line of block.split("\n")) {
    if (/^\S/.test(line)) break; // next top-level key
    const item = line.match(/^\s*-\s+name:\s*(.+?)\s*$/);
    if (item) {
      sites.push({ name: unquote(item[1]) });
      continue;
    }
    const slug = line.match(/^\s+slug:\s*(.+?)\s*$/);
    if (slug && sites.length) sites[sites.length - 1].slug = unquote(slug[1]);
  }
  return sites.map((s) => ({ ...s, slug: s.slug || slugify(s.name) }));
};

const unquote = (s) => s.replace(/^["']|["']$/g, "");
const slugify = (s) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** history/<slug>.yml: flat `key: value` lines. */
export const parseHistory = (yaml) => {
  const out = {};
  for (const line of (yaml || "").split("\n")) {
    const m = line.match(/^(\w+):\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
};

/** "🟩 App is up (200 in 403 ms) [skip ci] [upptime]" -> 403, or null. */
export const responseTimeOf = (message) => {
  const m = /\(\d+ in (\d+) ms\)/.exec(message || "");
  const ms = m ? Number(m[1]) : NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : null;
};

/** Commits of history/<slug>.yml -> [[iso, ms]] oldest first, deduplicated by time. */
export const seriesFromCommits = (commits) => {
  const seen = new Map();
  for (const c of commits || []) {
    const ms = responseTimeOf(c.message);
    if (ms !== null && c.date) seen.set(c.date, ms);
  }
  return [...seen.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
};

export const mergeSeries = (older, newer, sinceIso) => {
  const map = new Map([...(older || []), ...(newer || [])]);
  return [...map.entries()]
    .filter(([t]) => !sinceIso || t >= sinceIso)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
};

const percent = (s) => {
  const n = parseFloat(String(s ?? "").replace("%", ""));
  return Number.isFinite(n) ? n : null;
};

const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
// The calendar day in Warsaw: the cutoff is Warsaw midnight, which is still the day before in UTC.
const localDayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const localDay = (d) => localDayFmt.format(new Date(d));

/** Points at or after the cutoff; no cutoff keeps them all. */
export const fromCutoff = (series, cutoff) => (cutoff ? (series || []).filter(([t]) => new Date(t) >= new Date(cutoff)) : series || []);

/** The later of two instants as an ISO string; either may be missing. */
const later = (a, b) => (!a ? b || null : !b ? a : new Date(a) >= new Date(b) ? a : new Date(b).toISOString());

/**
 * One cell per UTC day, oldest first, from Upptime's dailyMinutesDown. Days before the
 * Warsaw calendar day on which monitoring started are "no data".
 */
export const dayStrip = (dailyMinutesDown, monitoringStart, now, days = DAYS_IN_STRIP) => {
  const firstDay = monitoringStart ? localDay(monitoringStart) : null;
  const cells = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = isoDay(now.getTime() - i * DAY);
    const minutes = (dailyMinutesDown || {})[date] || 0;
    let state;
    if (!firstDay || date < firstDay) state = "nodata";
    else if (minutes === 0) state = "up";
    else if (minutes <= 30) state = "minor";
    else state = "major";
    cells.push({ date, minutes, state });
  }
  return cells;
};

const PERIODS = {
  day: { ms: DAY, uptime: "uptimeDay" },
  week: { ms: 7 * DAY, uptime: "uptimeWeek" },
  month: { ms: 30 * DAY, uptime: "uptimeMonth" },
  year: { ms: 365 * DAY, uptime: "uptimeYear" },
};
export const PERIOD_KEYS = Object.keys(PERIODS);

const incidentType = (title) => (/degraded/i.test(title) ? "degraded" : "down");

const MEMBERS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

/** Upptime's fixed bot texts in Polish; other member comments are shown as written. */
export const translateComment = (body, componentName) => {
  const resolved = /^\s*\*\*Resolved:\*\*.*?(is back up|performance has improved)/s.exec(body);
  if (resolved)
    return {
      text:
        resolved[1] === "is back up"
          ? `Rozwiązane. ${componentName} znowu działa.`
          : `Rozwiązane. ${componentName} znowu odpowiada w normalnym czasie.`,
      fromBot: true,
    };
  return { text: body, fromBot: false };
};

/** Front matter in an HTML comment, Upptime's format for scheduled maintenance. */
export const parseMaintenance = (body) => {
  const meta = {};
  const m = /<!--([\s\S]*?)-->/.exec(body || "");
  if (m)
    for (const line of m[1].split("\n")) {
      const kv = /^\s*([A-Za-z]+)\s*:\s*(.+?)\s*$/.exec(line);
      if (kv) meta[kv[1]] = kv[2];
    }
  const list = (s) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);
  return {
    start: meta.start || null,
    end: meta.end || null,
    expectedDown: list(meta.expectedDown),
    expectedDegraded: list(meta.expectedDegraded),
    description: (body || "").replace(/<!--[\s\S]*?-->/g, "").trim(),
  };
};

/**
 * @param {object} input
 * @param {{name:string, slug:string}[]} input.sites       from .upptimerc.yml
 * @param {object[]} input.summary                         history/summary.json (may be [])
 * @param {Record<string, object>} input.history           parsed history/<slug>.yml
 * @param {Record<string, [string, number][]>} input.series response times per slug
 * @param {object[]} input.issues        issues labelled `status` (open and closed)
 * @param {object[]} input.maintenance   issues labelled `maintenance`
 * @param {object[]} input.comments      issue comments of the repository
 * @param {{at:string, conclusion:string}|null} input.lastRun latest Uptime CI run
 * @param {Date} input.now
 * @param {string|null} [input.monitoringStartsAt] cutoff, MONITORING_STARTS_AT unless given
 */
export const buildModel = (input) => {
  const now = input.now;
  const cutoff = input.monitoringStartsAt === undefined ? MONITORING_STARTS_AT : input.monitoringStartsAt;
  const summaryBySlug = new Map((input.summary || []).map((s) => [s.slug, s]));
  const names = new Map(input.sites.map((s) => [s.slug, s.name]));
  const nameOf = (slug) => names.get(slug) || summaryBySlug.get(slug)?.name || slug;

  const components = input.sites.map(({ slug, name }) => {
    const sum = summaryBySlug.get(slug) || {};
    const hist = (input.history || {})[slug] || {};
    const series = fromCutoff((input.series || {})[slug], cutoff);
    const status = ["up", "down", "degraded"].includes(hist.status)
      ? hist.status
      : ["up", "down", "degraded"].includes(sum.status)
        ? sum.status
        : "unknown";
    // Upptime's startTime is the setup evening; the page counts from the cutoff.
    const started = hist.startTime ? later(hist.startTime, cutoff) : null;
    const firstSeen = [started, series[0]?.[0]].filter(Boolean).sort()[0] || null;
    const periods = {};
    for (const [key, p] of Object.entries(PERIODS)) {
      const since = new Date(now.getTime() - p.ms).toISOString();
      const points = series.filter(([t]) => t >= since);
      // The average is taken from the same points the chart draws. Upptime's own figure
      // (summary.json timeDay etc.) is computed once a day and lags the chart.
      periods[key] = {
        uptime: percent(sum[p.uptime]),
        avgMs: points.length ? Math.round(points.reduce((a, q) => a + q[1], 0) / points.length) : null,
        series: points,
      };
    }
    return {
      slug,
      name,
      status,
      since: started,
      lastChange: hist.lastUpdated || null,
      uptimeAll: percent(sum.uptime),
      // While monitoring is younger than the year of points we keep, "since the start" is
      // the year's average; later only Upptime's own figure covers it.
      avgMsAll:
        firstSeen && now - new Date(firstSeen) <= PERIODS.year.ms
          ? periods.year.avgMs
          : Number.isFinite(sum.time) && sum.time > 0
            ? sum.time
            : null,
      periods,
      days: dayStrip(sum.dailyMinutesDown, firstSeen, now),
    };
  });

  const commentsByIssue = new Map();
  for (const c of input.comments || []) {
    const n = Number(String(c.issue_url || "").split("/").pop());
    if (!MEMBERS.has(c.author_association)) continue;
    if (!commentsByIssue.has(n)) commentsByIssue.set(n, []);
    commentsByIssue.get(n).push(c);
  }

  const incidents = (input.issues || [])
    .filter((i) => !i.pull_request)
    .map((i) => {
      const labels = (i.labels || []).map((l) => (typeof l === "string" ? l : l.name));
      const slug = labels.find((l) => names.has(l)) || labels.find((l) => l !== "status") || null;
      const type = incidentType(i.title);
      const componentName = slug ? nameOf(slug) : i.title.replace(/^\W+/, "").split(" ")[0];
      const updates = (commentsByIssue.get(i.number) || [])
        .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
        .map((c) => ({ at: c.created_at, ...translateComment(c.body || "", componentName) }));
      return {
        number: i.number,
        slug,
        componentName,
        type,
        title: `${componentName}: ${type === "down" ? "awaria" : "spowolnienie"}`,
        start: i.created_at,
        end: i.state === "closed" ? i.closed_at : null,
        updates,
      };
    })
    .sort((a, b) => (a.start < b.start ? 1 : -1));

  const maintenance = (input.maintenance || [])
    .filter((i) => !i.pull_request && MEMBERS.has(i.author_association))
    .map((i) => {
      const m = parseMaintenance(i.body);
      const slugs = [...m.expectedDown, ...m.expectedDegraded];
      const start = m.start ? new Date(m.start) : null;
      const end = m.end ? new Date(m.end) : null;
      let state = "planned";
      if (end && end <= now) state = "completed";
      else if (start && start <= now) state = "ongoing";
      if (i.state === "closed" && state !== "completed") state = "completed";
      return {
        number: i.number,
        title: i.title,
        description: m.description,
        start: m.start,
        end: m.end,
        components: [...new Set(slugs)].map(nameOf),
        state,
      };
    })
    .filter((m) => m.start && m.end)
    .sort((a, b) => (a.start < b.start ? 1 : -1));

  const lastCheck = input.lastRun?.at || null;
  const ageMinutes = lastCheck ? (now - new Date(lastCheck)) / 60000 : Infinity;
  const stale = ageMinutes > STALE_AFTER_MINUTES;

  return {
    generatedAt: now.toISOString(),
    lastCheck,
    staleAfterMinutes: STALE_AFTER_MINUTES,
    stale,
    components,
    incidents,
    maintenance,
  };
};

/**
 * Overall state for the banner. Stale or missing data is never reported as "up".
 * The page script runs the same function in the browser with the browser's clock.
 */
export const overallState = (model, now) => {
  const last = model.lastCheck ? new Date(model.lastCheck) : null;
  const age = last ? (now - last) / 60000 : Infinity;
  const known = model.components.filter((c) => c.status !== "unknown");
  const down = model.components.filter((c) => c.status === "down").map((c) => c.name);
  const degraded = model.components.filter((c) => c.status === "degraded").map((c) => c.name);
  const maintenance = model.maintenance.filter((m) => m.state === "ongoing");
  if (!last || !known.length) return { state: "nodata", down, degraded };
  if (age > model.staleAfterMinutes) return { state: "stale", down, degraded, ageMinutes: age };
  if (down.length) return { state: "down", down, degraded };
  if (degraded.length) return { state: "degraded", down, degraded };
  if (maintenance.length) return { state: "maintenance", down, degraded, maintenance };
  return { state: "up", down, degraded };
};

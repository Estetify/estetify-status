#!/usr/bin/env node
// Reads what the page needs from the GitHub API with the workflow's own GITHUB_TOKEN, so
// visitors never call the API. Writes one JSON file for site/build.mjs.
//
//   GITHUB_TOKEN=... node site/fetch.mjs --repo . --out api-data.json [--full]
//
// Requests per run: 2 issue lists, 1 to 5 pages of comments, 2 workflow-run lookups and,
// per component, the commits of history/<slug>.yml since the newest point already
// published in series.json (normally 1 request). --full refetches a year of commits (up to
// about 90 requests per component at an hourly cadence).

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { MONITORING_STARTS_AT, REPOSITORY, SITE_URL } from "./config.mjs";
import { mergeSeries, parseSites, seriesFromCommits } from "./lib/data.mjs";

const API = "https://api.github.com";
const YEAR = 365 * 86400000;

const { values } = parseArgs({
  options: { repo: { type: "string", default: "." }, out: { type: "string", default: "api-data.json" }, full: { type: "boolean", default: false } },
});

const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("GITHUB_TOKEN is not set");
const repository = process.env.GITHUB_REPOSITORY || REPOSITORY;
let remaining = null;

const get = async (path) => {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "estetify-status-site" },
  });
  remaining = res.headers.get("x-ratelimit-remaining");
  if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${await res.text()}`);
  return res.json();
};

const pages = async (path, max) => {
  const all = [];
  for (let page = 1; page <= max; page++) {
    const batch = await get(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
};

const now = new Date();
const yearAgo = new Date(now.getTime() - YEAR).toISOString();
// Response times before the monitoring cutoff are neither fetched nor kept. Incident issues
// and their comments are not cut off.
const seriesSince = new Date(Math.max(new Date(yearAgo).getTime(), new Date(MONITORING_STARTS_AT).getTime())).toISOString();
const sites = parseSites(readFileSync(join(values.repo, ".upptimerc.yml"), "utf8"));

// The previous snapshot from the live site: its series let us fetch only new commits.
// series.json since the series moved out of data.json; data.json is read once more for the
// first build after that change.
const valid = (s) => Array.isArray(s) && s.every((p) => typeof p[0] === "string" && Number.isFinite(p[1]));
let previous = {};
if (!values.full) {
  try {
    const res = await fetch(`${SITE_URL}/series.json?t=${now.getTime()}`, { cache: "no-store" });
    if (res.ok) {
      for (const [slug, s] of Object.entries(await res.json())) if (valid(s)) previous[slug] = s;
    } else {
      const old = await fetch(`${SITE_URL}/data.json?t=${now.getTime()}`, { cache: "no-store" });
      if (old.ok) for (const c of (await old.json()).components || []) if (valid(c.series)) previous[c.slug] = c.series;
    }
  } catch {
    previous = {};
  }
}

const series = {};
for (const { slug } of sites) {
  const old = previous[slug] || [];
  const since = old.length ? old.at(-1)[0] : seriesSince;
  // A year at one response-time commit an hour is about 8,800 commits (89 pages); 100 pages
  // leave room for status changes. An incremental run normally needs one page.
  const commits = await pages(`/repos/${repository}/commits?path=${encodeURIComponent(`history/${slug}.yml`)}&since=${since}`, 100);
  const fresh = seriesFromCommits(commits.map((c) => ({ date: c.commit.author?.date || c.commit.committer?.date, message: c.commit.message })));
  series[slug] = mergeSeries(old, fresh, seriesSince);
}

const strip = (i) => ({
  number: i.number,
  title: i.title,
  state: i.state,
  created_at: i.created_at,
  closed_at: i.closed_at,
  labels: (i.labels || []).map((l) => l.name),
  author_association: i.author_association,
  body: i.body,
  pull_request: i.pull_request ? true : undefined,
});
const issues = (await get(`/repos/${repository}/issues?state=all&labels=status&per_page=100`)).map(strip);
const maintenance = (await get(`/repos/${repository}/issues?state=all&labels=maintenance&per_page=100`)).map(strip);
const comments = (await pages(`/repos/${repository}/issues/comments?since=${yearAgo}&sort=created&direction=desc`, 5)).map((c) => ({
  issue_url: c.issue_url,
  created_at: c.created_at,
  author_association: c.author_association,
  body: c.body,
}));

// "Last check": the newest successful run of Upptime's monitor (every 5 minutes) or of its
// daily response-time run, whichever finished later.
let lastRun = null;
for (const wf of ["uptime.yml", "response-time.yml"]) {
  const runs = await get(`/repos/${repository}/actions/workflows/${wf}/runs?status=success&per_page=1`);
  const r = runs.workflow_runs?.[0];
  if (r && (!lastRun || r.updated_at > lastRun.at)) lastRun = { at: r.updated_at, workflow: wf, event: r.event };
}

writeFileSync(values.out, JSON.stringify({ fetchedAt: now.toISOString(), series, issues, maintenance, comments, lastRun }));
console.log(
  `Fetched: ${issues.length} incidents, ${maintenance.length} maintenance, ${comments.length} comments, series ${Object.entries(series)
    .map(([k, v]) => `${k}=${v.length}`)
    .join(" ")}, last run ${lastRun?.at ?? "none"} (${lastRun?.event ?? "-"}); API requests left this hour: ${remaining}`,
);

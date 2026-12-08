#!/usr/bin/env node
// Builds the static status site from Upptime's committed files plus the issues and
// response-time series fetched in CI (site/fetch.mjs).
//
//   node site/build.mjs --repo . --api api-data.json --out _site [--now 2026-12-08T10:00:00Z]

import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { MONITORING_STARTS_AT, SITE_URL, basePath } from "./config.mjs";
import { buildModel, fromCutoff, parseHistory, parseSites } from "./lib/data.mjs";
import { componentPage, historyPage, homePage, incidentPage, notFoundPage } from "./lib/render.mjs";

const here = dirname(fileURLToPath(import.meta.url));

export const build = ({ repo, api, out, now, monitoringStartsAt = MONITORING_STARTS_AT }) => {
  const read = (p) => readFileSync(join(repo, p), "utf8");
  const sites = parseSites(read(".upptimerc.yml"));
  const summary = existsSync(join(repo, "history/summary.json")) ? JSON.parse(read("history/summary.json")) : [];
  const history = {};
  for (const s of sites) {
    const p = `history/${s.slug}.yml`;
    if (existsSync(join(repo, p))) history[s.slug] = parseHistory(read(p));
  }
  const fetched = api || {};
  const model = buildModel({
    sites,
    summary,
    history,
    series: fetched.series || {},
    issues: fetched.issues || [],
    maintenance: fetched.maintenance || [],
    comments: fetched.comments || [],
    lastRun: fetched.lastRun || null,
    now,
    monitoringStartsAt,
  });

  const css = readFileSync(join(here, "static/estetify.css"), "utf8");
  const js = readFileSync(join(here, "static/page.js"), "utf8");
  model.version = createHash("sha256").update(css).update(js).digest("hex").slice(0, 10);

  mkdirSync(out, { recursive: true });
  const write = (p, content) => {
    mkdirSync(dirname(join(out, p)), { recursive: true });
    writeFileSync(join(out, p), content);
  };

  write("index.html", homePage(model, now));
  write("zdarzenia/index.html", historyPage(model, now));
  write("404.html", notFoundPage(model));
  for (const c of model.components) write(`history/${c.slug}/index.html`, componentPage(model, c, now));
  for (const i of model.incidents) write(`incident/${i.number}/index.html`, incidentPage(model, i, now));

  // data.json is polled by every open page once a minute, so it stays small. The year of
  // response times goes to series.json, which only site/fetch.mjs reads back.
  const { components, ...rest } = model;
  write(
    "data.json",
    JSON.stringify({
      ...rest,
      components: components.map(({ periods, ...c }) => ({
        ...c,
        periods: Object.fromEntries(Object.entries(periods).map(([k, p]) => [k, { uptime: p.uptime, avgMs: p.avgMs }])),
      })),
    }),
  );
  write("series.json", JSON.stringify(Object.fromEntries(components.map((c) => [c.slug, fromCutoff((fetched.series || {})[c.slug], monitoringStartsAt)]))));

  write("estetify.css", css);
  write("page.js", js);
  for (const f of ["logo.svg", "favicon.svg", "logo-192.png", "logo-512.png"]) cpSync(join(repo, "assets", f), join(out, f));
  mkdirSync(join(out, "fonts"), { recursive: true });
  for (const f of readdirSync(join(repo, "assets/fonts"))) cpSync(join(repo, "assets/fonts", f), join(out, "fonts", f));
  write(
    "manifest.json",
    JSON.stringify(
      {
        name: "Status Estetify",
        short_name: "Status",
        lang: "pl",
        start_url: `${basePath()}/`,
        display: "minimal-ui",
        background_color: "#faf9f9",
        theme_color: "#ffffff",
        icons: [
          { src: `${basePath()}/logo-192.png`, sizes: "192x192", type: "image/png" },
          { src: `${basePath()}/logo-512.png`, sizes: "512x512", type: "image/png" },
        ],
      },
      null,
      2,
    ),
  );
  return model;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { repo: { type: "string", default: "." }, api: { type: "string" }, out: { type: "string", default: "_site" }, now: { type: "string" } },
  });
  const api = values.api ? JSON.parse(readFileSync(values.api, "utf8")) : null;
  const model = build({ repo: values.repo, api, out: values.out, now: values.now ? new Date(values.now) : new Date() });
  console.log(
    `Built ${SITE_URL}: ${model.components.length} components, ${model.incidents.length} incidents, ${model.maintenance.length} maintenance, last check ${model.lastCheck ?? "none"}${model.stale ? " (stale)" : ""}`,
  );
}

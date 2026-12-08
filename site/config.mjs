// The public address of the status page, without a trailing slash. CI sets SITE_URL to the
// base_url of the repository's Pages site (actions/configure-pages), so setting a custom
// domain in the Pages settings moves every link and URL with the next build. The API
// reports http:// until HTTPS is enforced; the page is only ever linked over https.
// Local builds and tests without SITE_URL get the github.io address.
export const siteUrl = (raw = process.env.SITE_URL ?? "https://estetify.github.io/estetify-status") => {
  if (!raw) throw new Error("SITE_URL is set but empty: the Pages configuration step gave no base_url");
  const u = new URL(raw);
  return `https://${u.host}${u.pathname.replace(/\/+$/, "")}`;
};
export const SITE_URL = siteUrl();

export const REPOSITORY = "Estetify/estetify-status";

// Data older than this is shown as stale and never as "Wszystko działa". Upptime checks
// every 5 minutes, GitHub may start a scheduled run late, and build plus deploy take a
// few minutes more.
export const STALE_AFTER_MINUTES = 30;

export const TIME_ZONE = "Europe/Warsaw";

// Monitoring counts from here: 2026-12-08 00:00 in Warsaw. The measurements of the setup
// evening (7 Dec) were tests and are left out of every figure, chart, day and date on the
// page. Upptime's own files keep them; only incident issues are shown regardless.
export const MONITORING_STARTS_AT = "2026-12-07T23:00:00.000Z";

export const DAYS_IN_STRIP = 90;

// Response times reach the chart only from Upptime's Response Time CI, started hourly from
// AWS (estetify-infra, live/prod/eu-central-1/status-trigger). The 5-minute uptime checks
// add a point only when a status changes.
export const RESPONSE_TIME_EVERY_MINUTES = 60;

// Two neighbouring points further apart than this are not joined: the chart breaks the line
// and the fill. 2.5 runs tolerates one missed or late run, two missed runs show as a gap.
export const CHART_GAP_MINUTES = 2.5 * RESPONSE_TIME_EVERY_MINUTES;

// A chart draws at most this many points: longer periods are averaged into equal time
// buckets, so a year of hourly data stays a small page.
export const CHART_BUCKETS = 240;

export const basePath = () => new URL(SITE_URL).pathname.replace(/\/$/, "");

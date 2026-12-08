// Test data shaped like Upptime's files and the GitHub API responses site/fetch.mjs keeps.

export const NOW = new Date("2026-12-20T12:00:00Z");
const minutesAgo = (m) => new Date(NOW.getTime() - m * 60000).toISOString();
const daysAgo = (d) => new Date(NOW.getTime() - d * 86400000).toISOString();

export const SITES = [
  { name: "Aplikacja", slug: "app" },
  { name: "Rezerwacje online", slug: "self-booking" },
  { name: "SMS", slug: "sms" },
  { name: "Strona estetify.pl", slug: "website" },
];

export const UPPTIMERC = `owner: Estetify
repo: estetify-status
sites:
  - name: Aplikacja
    slug: app
    url: https://app.estetify.pl/health/ready
  - name: Rezerwacje online
    slug: self-booking
    url: https://book.estetify.pl/health/ready
  - name: SMS
    slug: sms
    url: https://app.estetify.pl/health/sms
  - name: Strona estetify.pl
    slug: website
    url: https://www.estetify.pl/
skipTopicsUpdate: true
`;

const summaryEntry = (name, slug, status, extra = {}) => ({
  name, slug, status, url: "https://example.invalid/health",
  uptime: "99.95%", uptimeDay: "100.00%", uptimeWeek: "99.98%", uptimeMonth: "99.95%", uptimeYear: "99.95%",
  time: 400, timeDay: 380, timeWeek: 390, timeMonth: 400, timeYear: 400,
  dailyMinutesDown: {}, ...extra,
});

const series = (base, n, everyHours) =>
  Array.from({ length: n }, (_, i) => [
    new Date(NOW.getTime() - (n - i) * everyHours * 3600000).toISOString(),
    Math.round(base * (0.9 + ((i * 7) % 5) / 20)),
  ]);

export const history = (status, startDays = 20) => ({
  status, code: status === "down" ? "500" : "200", responseTime: "400",
  lastUpdated: minutesAgo(60), startTime: daysAgo(startDays),
});

export const allUp = () => ({
  sites: SITES,
  summary: SITES.map((s) => summaryEntry(s.name, s.slug, "up", { dailyMinutesDown: s.slug === "sms" ? { [daysAgo(3).slice(0, 10)]: 12 } : {} })),
  history: Object.fromEntries(SITES.map((s) => [s.slug, history("up")])),
  series: Object.fromEntries(SITES.map((s, i) => [s.slug, series(300 + i * 50, 40, 12)])),
  issues: [],
  maintenance: [],
  comments: [],
  lastRun: { at: minutesAgo(4), workflow: "uptime.yml", event: "schedule" },
  now: NOW,
  // The fixtures span weeks before the real cutoff; the cutoff tests set their own.
  monitoringStartsAt: null,
});

export const ISSUE_URL = (n) => `https://api.github.com/repos/Estetify/estetify-status/issues/${n}`;

export const withIncident = () => {
  const d = allUp();
  d.history.app = history("down");
  d.history["self-booking"] = history("degraded");
  d.issues = [
    { number: 21, title: "🛑 Aplikacja is down", state: "open", created_at: minutesAgo(25), closed_at: null, labels: ["status", "app"], author_association: "OWNER" },
    { number: 22, title: "⚠️ Rezerwacje online has degraded performance", state: "open", created_at: minutesAgo(10), closed_at: null, labels: ["status", "self-booking"], author_association: "OWNER" },
    { number: 9, title: "🛑 SMS is down", state: "closed", created_at: daysAgo(3), closed_at: new Date(new Date(daysAgo(3)).getTime() + 12 * 60000).toISOString(), labels: ["status", "sms"], author_association: "OWNER" },
  ];
  d.comments = [
    { issue_url: ISSUE_URL(21), created_at: minutesAgo(15), author_association: "MEMBER", body: "Sprawdzamy serwer. **Rezerwacje** działają.\n\n<script>alert(1)</script> [szczegóły](https://www.estetify.pl/)" },
    { issue_url: ISSUE_URL(21), created_at: minutesAgo(14), author_association: "NONE", body: "spam from a stranger" },
    { issue_url: ISSUE_URL(9), created_at: new Date(new Date(daysAgo(3)).getTime() + 12 * 60000).toISOString(), author_association: "OWNER", body: "**Resolved:** SMS is back up in [`abc1234`](https://github.com/Estetify/estetify-status/commit/abc1234) after 12 minutes." },
  ];
  return d;
};

export const withMaintenance = () => {
  const d = allUp();
  const body = (start, end) => `Aktualizacja bazy danych.\n\n<!--\nstart: ${start}\nend: ${end}\nexpectedDown: app, sms\n-->`;
  d.maintenance = [
    { number: 30, title: "Prace przy bazie danych", state: "open", created_at: daysAgo(1), labels: ["maintenance"], author_association: "OWNER", body: body(minutesAgo(30), minutesAgo(-30)) },
    { number: 31, title: "Nowe serwery", state: "open", created_at: daysAgo(1), labels: ["maintenance"], author_association: "MEMBER", body: body(minutesAgo(-2880), minutesAgo(-2940)) },
    { number: 32, title: "Spam", state: "open", created_at: daysAgo(1), labels: ["maintenance"], author_association: "NONE", body: body(minutesAgo(10), minutesAgo(-10)) },
  ];
  return d;
};

export const stale = () => ({ ...allUp(), lastRun: { at: minutesAgo(120), workflow: "uptime.yml", event: "schedule" } });

export const noData = () => ({
  sites: SITES,
  summary: [],
  history: {},
  series: {},
  issues: [],
  maintenance: [],
  comments: [],
  lastRun: null,
  now: NOW,
  monitoringStartsAt: null,
});

export const addedLater = () => {
  const d = allUp();
  d.sites = [...SITES, { name: "Płatności", slug: "payments" }];
  return d;
};

// Polish formatting in the Europe/Warsaw time zone, and HTML escaping.

import { TIME_ZONE } from "../config.mjs";

export const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const fmt = (opts) => new Intl.DateTimeFormat("pl-PL", { timeZone: TIME_ZONE, ...opts });
const dateTimeFmt = fmt({ day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dayFmt = fmt({ day: "numeric", month: "long", year: "numeric" });
const shortDayFmt = fmt({ day: "numeric", month: "short" });
const timeFmt = fmt({ hour: "2-digit", minute: "2-digit" });
const keyFmt = fmt({ year: "numeric", month: "2-digit", day: "2-digit" });

export const dateTime = (iso) => dateTimeFmt.format(new Date(iso));
export const day = (iso) => dayFmt.format(new Date(iso));
export const shortDay = (iso) => shortDayFmt.format(new Date(iso));
export const time = (iso) => timeFmt.format(new Date(iso));
/** Calendar day in Warsaw, for grouping: "07.12.2026". */
export const dayKey = (iso) => keyFmt.format(new Date(iso));

export const percent = (n) => {
  if (n === null || n === undefined) return "brak danych";
  if (n >= 100) return "100%";
  return `${n.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
};

export const ms = (n) => (n === null || n === undefined ? "brak danych" : `${Math.round(n)} ms`);

const plural = (n, one, few, many) => {
  if (n === 1) return one;
  const t = n % 10, h = n % 100;
  return t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
};

/** 12 min, 1 h 5 min, 2 dni 4 h. Under a minute: "mniej niż minutę". */
export const duration = (millis) => {
  const minutes = Math.round(millis / 60000);
  if (minutes < 1) return "mniej niż minutę";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return `${days} ${plural(days, "dzień", "dni", "dni")}${hours % 24 ? ` ${hours % 24} h` : ""}`;
};

/**
 * Markdown subset for comments written by the team: paragraphs, line breaks, **bold**,
 * *italic*, `code` and http(s) links. Everything is escaped first, so no HTML gets through.
 */
export const markdown = (src) =>
  esc(src)
    .trim()
    .split(/\n{2,}/)
    .map((para) =>
      para
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" rel="nofollow noopener">$1</a>')
        .replace(/\n/g, "<br>"),
    )
    .filter(Boolean)
    .map((p) => `<p>${p}</p>`)
    .join("");

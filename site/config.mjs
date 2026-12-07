// The public address of the status page. The only value to change when the page moves
// to its own domain: "https://status.estetify.pl" (no trailing slash, no path).
export const SITE_URL = "https://estetify.github.io/estetify-status";

export const REPOSITORY = "Estetify/estetify-status";

// Data older than this is shown as stale and never as "Wszystko działa". Upptime checks
// every 5 minutes, GitHub may start a scheduled run late, and build plus deploy take a
// few minutes more.
export const STALE_AFTER_MINUTES = 30;

export const TIME_ZONE = "Europe/Warsaw";

export const DAYS_IN_STRIP = 90;

export const basePath = () => new URL(SITE_URL).pathname.replace(/\/$/, "");

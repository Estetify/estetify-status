// Response-time chart: time on x (real spacing, so gaps stay gaps), ms on y. Lines are an
// SVG stretched to the box; the axis labels are HTML placed by percentage, so text never
// scales with the chart.
//
// The x axis runs from the start of the period (or the first measurement, if later) to the
// last measurement, never to "now": nothing is drawn where nothing was measured.

import { CHART_BUCKETS, CHART_GAP_MINUTES } from "../config.mjs";
import { esc, ms, shortDay, time } from "./format.mjs";

const niceMax = (v) => {
  if (v <= 0) return 100;
  const step = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (v <= m * step) return m * step;
  return 10 * step;
};

const f = (n) => n.toFixed(2);

/**
 * Points as [time ms, value], averaged into `buckets` equal slices of [t0, t1]; a slice
 * with one point keeps it as measured.
 */
export const downsample = (points, t0, t1, buckets = CHART_BUCKETS) => {
  const width = (t1 - t0) / buckets;
  const slices = new Map();
  for (const [t, v] of points) {
    const i = width > 0 ? Math.min(buckets - 1, Math.floor((t - t0) / width)) : 0;
    if (!slices.has(i)) slices.set(i, []);
    slices.get(i).push([t, v]);
  }
  return [...slices.values()].map((s) =>
    s.length === 1 ? s[0] : [s.reduce((a, p) => a + p[0], 0) / s.length, s.reduce((a, p) => a + p[1], 0) / s.length],
  );
};

/** Runs of points whose neighbours are at most `gapMs` apart. */
export const segments = (points, gapMs) => {
  const out = [];
  for (const p of points) {
    const last = out.at(-1);
    if (last && p[0] - last.at(-1)[0] <= gapMs) last.push(p);
    else out.push([p]);
  }
  return out;
};

/**
 * @param {[string, number][]} points  [iso, ms], oldest first, already limited to the period
 * @param {object} o
 * @param {Date} o.from   start of the period (clamped to the first measurement)
 * @param {string} o.label  the period in words, for the accessible description
 * @param {boolean} [o.large]
 */
export const chart = (points, o) => {
  if (points.length < 2)
    return `<p class="chart-empty">${
      points.length === 1
        ? `Jeden pomiar w tym okresie: ${ms(points[0][1])} (${esc(shortDay(points[0][0]))}, ${esc(
            time(points[0][0]),
          )}). Wykres pojawi się po kolejnych pomiarach.`
        : "Brak pomiarów w tym okresie."
    }</p>`;

  const raw = points.map(([iso, v]) => [new Date(iso).getTime(), v]);
  const t0 = Math.max(o.from.getTime(), raw[0][0]);
  const t1 = Math.max(raw.at(-1)[0], t0 + 60000);
  const drawn = downsample(raw, t0, t1);
  // A gap narrower than two buckets cannot be told apart from a bucket boundary.
  const gapMs = Math.max(CHART_GAP_MINUTES * 60000, (2 * (t1 - t0)) / CHART_BUCKETS);
  const runs = segments(drawn, gapMs);

  const values = points.map((p) => p[1]);
  const max = niceMax(Math.max(...values) * 1.1);
  // Coordinates in percent of the plot box.
  const x = (t) => ((t - t0) / (t1 - t0)) * 100;
  const y = (v) => (1 - v / max) * 100;
  const lines = runs.filter((r) => r.length > 1);
  const line = lines.map((r) => r.map((p, i) => `${i ? "L" : "M"}${f(x(p[0]))},${f(y(p[1]))}`).join("")).join("");
  const area = lines
    .map((r) => `${r.map((p, i) => `${i ? "L" : "M"}${f(x(p[0]))},${f(y(p[1]))}`).join("")}L${f(x(r.at(-1)[0]))},100L${f(x(r[0][0]))},100Z`)
    .join("");
  // Every point gets a dot while they are few; a point with no neighbour always gets one.
  const lone = new Set(runs.filter((r) => r.length === 1).map((r) => r[0]));
  const dotted = drawn.length <= 60 ? drawn : [...lone];
  const dots = dotted
    .map((p) => `<span class="dot${lone.has(p) ? " dot-lone" : ""}" style="left:${f(x(p[0]))}%;top:${f(y(p[1]))}%"></span>`)
    .join("");

  const ticks = [max, max / 2];
  const hours = t1 - t0 < 36 * 3600000;
  const left = hours ? `${shortDay(t0)}, ${time(t0)}` : shortDay(t0);
  const right = `${shortDay(t1)}, ${time(t1)}`;
  const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const gaps = runs.length > 1;
  const gapNote = "Przerwa w linii oznacza brak pomiaru czasu odpowiedzi, a nie awarię.";
  const desc = `Czas odpowiedzi, ${o.label}: ${points.length} pomiarów, od ${Math.min(...values)} do ${Math.max(
    ...values,
  )} ms, średnio ${avg} ms. Ostatni pomiar ${right}.${gaps ? ` ${gapNote}` : ""}`;

  return `<figure class="chart${o.large ? " chart-large" : ""}" role="img" aria-label="${esc(desc)}">
<div class="chart-plot" aria-hidden="true">
${ticks.map((v) => `<span class="chart-grid" style="top:${f(y(v))}%"><span class="chart-tick">${Math.round(v)}</span></span>`).join("")}
<span class="chart-grid chart-zero" style="top:100%"><span class="chart-tick">0 ms</span></span>
<svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">${area ? `<path class="area" d="${area}"/>` : ""}${
    line ? `<path class="line" d="${line}" vector-effect="non-scaling-stroke"/>` : ""
  }</svg>
${dots}
</div>
<div class="chart-x" aria-hidden="true"><span>${esc(left)}</span><span>Ostatni pomiar: ${esc(right)}</span></div>
${gaps ? `<p class="chart-note" aria-hidden="true">${gapNote}</p>` : ""}
</figure>`;
};

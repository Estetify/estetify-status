// Response-time chart: time on x (real spacing, so gaps stay gaps), ms on y. Lines are an
// SVG stretched to the box; the axis labels are HTML placed by percentage, so text never
// scales with the chart.

import { esc, ms, shortDay, time } from "./format.mjs";

const niceMax = (v) => {
  if (v <= 0) return 100;
  const step = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (v <= m * step) return m * step;
  return 10 * step;
};

const f = (n) => n.toFixed(2);

/**
 * @param {[string, number][]} points  [iso, ms], oldest first
 * @param {object} o
 * @param {Date} o.from   start of the period (clamped to the first measurement)
 * @param {Date} o.to
 * @param {string} o.label  the period in words, for the accessible description
 * @param {boolean} [o.hours] label the x axis with times instead of dates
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

  const t0 = Math.max(o.from.getTime(), new Date(points[0][0]).getTime());
  const t1 = Math.max(o.to.getTime(), t0 + 60000);
  const values = points.map((p) => p[1]);
  const max = niceMax(Math.max(...values) * 1.1);
  // Coordinates in percent of the plot box.
  const x = (iso) => ((new Date(iso).getTime() - t0) / (t1 - t0)) * 100;
  const y = (v) => (1 - v / max) * 100;
  const line = points.map((p, i) => `${i ? "L" : "M"}${f(x(p[0]))},${f(y(p[1]))}`).join("");
  const area = `${line}L${f(x(points.at(-1)[0]))},100L${f(x(points[0][0]))},100Z`;
  const ticks = [max, max / 2];
  const hours = o.hours || t1 - t0 < 36 * 3600000;
  const xl = (t) => (hours ? `${shortDay(t)}, ${time(t)}` : shortDay(t));
  const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const desc = `Czas odpowiedzi, ${o.label}: ${points.length} pomiarów, od ${Math.min(...values)} do ${Math.max(
    ...values,
  )} ms, średnio ${avg} ms.`;
  const dots =
    points.length <= 60
      ? points.map((p) => `<span class="dot" style="left:${f(x(p[0]))}%;top:${f(y(p[1]))}%"></span>`).join("")
      : "";

  return `<figure class="chart${o.large ? " chart-large" : ""}" role="img" aria-label="${esc(desc)}">
<div class="chart-plot" aria-hidden="true">
${ticks.map((v) => `<span class="chart-grid" style="top:${f(y(v))}%"><span class="chart-tick">${Math.round(v)}</span></span>`).join("")}
<span class="chart-grid chart-zero" style="top:100%"><span class="chart-tick">0 ms</span></span>
<svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false"><path class="area" d="${area}"/><path class="line" d="${line}" vector-effect="non-scaling-stroke"/></svg>
${dots}
</div>
<div class="chart-x" aria-hidden="true"><span>${esc(xl(new Date(t0)))}</span><span>${esc(xl(new Date(t1)))}</span></div>
</figure>`;
};

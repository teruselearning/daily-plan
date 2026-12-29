// Small SVG charts. Each hit area carries a sentence that main.js shows when it is
// tapped, hovered or focused; the same numbers are in a table underneath.
import { addDays, daysBetween } from './plan.js';

const round = (n) => Math.round(n * 10) / 10;
const text = (x, y, s, anchor = 'start') => `<text x="${round(x)}" y="${round(y)}" text-anchor="${anchor}">${s}</text>`;
const line = (x1, y1, x2, y2, cls) => `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" class="${cls}"/>`;
const hit = (x, w, h, tip) => `<rect class="hit" x="${round(x)}" y="0" width="${round(w)}" height="${h}" tabindex="0" role="img" aria-label="${tip}" data-tip="${tip}"/>`;
const svg = (w, h, label, body) => `<svg class="chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="group" aria-label="${label}">${body}</svg>`;

/** days: [{ date, kcal (null when nothing was logged), goal }] */
export function calorieChart(days, today, width, short) {
  const H = 180, L = 40, R = width - 4, T = 22, B = H - 22;
  const step = 500;
  const top = Math.ceil(Math.max(...days.map((d) => Math.max(d.kcal ?? 0, d.goal))) / step) * step;
  const slot = (R - L) / days.length, bar = Math.min(24, Math.max(3, slot - 2));
  const y = (k) => B - (k / top) * (B - T);
  let out = '';
  for (let k = 0; k <= top; k += top > 2000 ? 1000 : step) out += line(L, y(k), R, y(k), 'grid') + text(L - 6, y(k) + 4, k.toLocaleString('en-GB'), 'end');
  let goal = '', hits = '';
  days.forEach((d, i) => {
    const x = L + i * slot, mid = x + slot / 2;
    if (d.kcal) {
      const h = Math.max(1, B - y(d.kcal)), r = Math.min(4, bar / 2, h);
      out += `<path class="bar${d.date === today ? ' partial' : ''}" d="M${round(mid - bar / 2)} ${B}v${round(r - h)}q0 ${-r} ${r} ${-r}h${round(bar - 2 * r)}q${r} 0 ${r} ${r}v${round(h - r)}z"/>`;
    }
    goal += `${i ? 'L' : 'M'}${round(x)} ${round(y(d.goal))}H${round(x + slot)}`;
    hits += hit(x, slot, H, `${short(d.date)}: ${d.kcal == null ? (d.date > today ? 'still to come' : 'nothing logged') : `${d.kcal} kcal${d.date === today ? ' so far' : ''}`}, goal ${d.goal}`);
  });
  out += `<path class="halo" d="${goal}"/><path class="plan" d="${goal}"/>`; // the outline keeps it visible over the bars
  out += text(L, H - 5, short(days[0].date)) + text(R, H - 5, days.at(-1).date === today ? 'Today' : short(days.at(-1).date), 'end');
  return svg(width, H, 'Calories eaten each day compared with the goal', out + hits);
}

/** points: [{ date, kg }] in date order, starting with the starting weight. */
export function weightChart(points, plan, width, short, kg) {
  const H = 200, L = 40, R = width - 10, T = 12, B = H - 22;
  const last = [plan.end, points.at(-1).date].sort().at(-1);
  const x = (d) => L + (daysBetween(plan.start, d) / Math.max(1, daysBetween(plan.start, last))) * (R - L);
  const all = [...points.map((p) => p.kg), plan.from, plan.to];
  const lo = Math.floor(Math.min(...all) - 0.5), hi = Math.ceil(Math.max(...all) + 0.5);
  const y = (v) => B - ((v - lo) / (hi - lo)) * (B - T);
  const step = [1, 2, 5, 10, 20, 50].find((s) => (hi - lo) / s <= 5);
  let out = '';
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out += line(L, y(v), R, y(v), 'grid') + text(L - 6, y(v) + 4, v, 'end');
  out += `<path class="plan" d="M${round(x(plan.start))} ${round(y(plan.from))}L${round(x(plan.end))} ${round(y(plan.to))}"/>`;
  out += `<path class="trend" d="${points.map((p, i) => `${i ? 'L' : 'M'}${round(x(p.date))} ${round(y(p.kg))}`).join('')}"/>`;
  out += points.map((p) => `<circle class="dot" cx="${round(x(p.date))}" cy="${round(y(p.kg))}" r="4"/>`).join('');
  out += text(L, H - 5, short(plan.start)) + text(R, H - 5, short(last), 'end');
  // Each reading owns the space halfway to its neighbours, so small dots are easy to hit.
  const hits = points.map((p, i) => {
    const a = i ? (x(points[i - 1].date) + x(p.date)) / 2 : L;
    const b = i < points.length - 1 ? (x(p.date) + x(points[i + 1].date)) / 2 : Math.min(R, x(p.date) + 24);
    const planned = plan.from + (plan.to - plan.from) * Math.min(1, daysBetween(plan.start, p.date) / Math.max(1, daysBetween(plan.start, plan.end)));
    return hit(a, Math.max(1, b - a), H, `${short(p.date)}: ${kg(p.kg)}, plan ${kg(planned)}`);
  }).join('');
  return svg(width, H, 'Weight compared with the plan', out + hits);
}

/** The last four weeks, or the first two weeks of a new plan. */
export function chartDays(startDate, today) {
  const first = [startDate, addDays(today, -27)].sort().at(-1);
  const count = Math.max(14, daysBetween(first, today) + 1);
  return Array.from({ length: count }, (_, i) => addDays(first, i));
}

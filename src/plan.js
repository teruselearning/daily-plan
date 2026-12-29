// Works out what to do each day. Nothing here is stored: every target is recalculated
// from the ticks, so changing an old tick or merging another device's file just works.
import { EXERCISES, BODYWEIGHT, WORKOUTS, NO_BENCH } from './exercises.js';

const DAY = 86400000;
const num = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
export const addDays = (d, n) => new Date((num(d) + n) * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => num(b) - num(a);
export const weekday = (d) => new Date(num(d) * DAY).getUTCDay(); // 0 = Sunday
export const addMonths = (d, n) => {
  const [y, m, day] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10);
};

const STRENGTH_DAYS = [1, 3, 5];
const SPIN_DAYS = [2, 6];
const WORK_DAYS = [1, 2, 3, 4, 5];

// ---- Calories -------------------------------------------------------------

const KCAL_PER_KG = 7700;
const MAX_DEFICIT = 500;

/** settings: startDate, goalDate, startKg, goalKg, heightCm, age, sex, activity. weights: [{date, kg}] */
export function calories(s, weights, date) {
  const healthyMin = Math.ceil(18.5 * (s.heightCm / 100) ** 2 * 10) / 10;
  const goalKg = Math.max(s.goalKg, healthyMin);
  const last = weights
    .filter((w) => w.date <= date && w.date >= s.startDate)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1) ?? { date: s.startDate, kg: s.startKg };

  // Between weigh-ins, assume the plan is being followed in a straight line.
  const span = Math.max(28, daysBetween(last.date, s.goalDate));
  const perDay = Math.max(0, last.kg - goalKg) / span;
  const expectedKg = Math.max(Math.min(last.kg, goalKg), last.kg - perDay * daysBetween(last.date, date));

  const bmr = 10 * last.kg + 6.25 * s.heightCm - 5 * s.age + (s.sex === 'male' ? 5 : -161);
  const maintenance = bmr * s.activity;
  const reached = expectedKg <= goalKg;
  const deficit = reached ? 0 : Math.min(MAX_DEFICIT, perDay * KCAL_PER_KG);
  const floor = s.sex === 'male' ? 1500 : 1200;
  const target = Math.round(Math.max(floor, maintenance - deficit) / 10) * 10;
  return {
    target,
    maintenance: Math.round(maintenance / 10) * 10,
    deficit: Math.max(0, Math.round((maintenance - target) / 10) * 10),
    expectedKg, goalKg, reached,
    goalRaised: goalKg > s.goalKg,
    // False when the limits above mean the goal date will be missed.
    onTime: reached || maintenance - target >= perDay * KCAL_PER_KG - 10,
  };
}

/** Straight-line weight milestones, about one a fortnight. */
export function milestones(s) {
  const goalKg = calories(s, [], s.startDate).goalKg;
  const total = Math.max(1, daysBetween(s.startDate, s.goalDate));
  const out = [];
  for (let d = 14; d < total - 6; d += 14) {
    out.push({ date: addDays(s.startDate, d), kg: s.startKg + (goalKg - s.startKg) * (d / total) });
  }
  out.push({ date: s.goalDate, kg: goalKg });
  return out;
}

// ---- Bodyweight ladder ----------------------------------------------------

const MAX_LEVEL = 61; // 5 sets of 20
/** 1x1, 2x1 ... 5x1, 3x2, 4x2, 5x2, 3x3 ... */
export function ladder(level) {
  if (level < 5) return { sets: level + 1, reps: 1 };
  return { sets: 3 + ((level - 5) % 3), reps: 2 + Math.floor((level - 5) / 3) };
}
// Successful sessions needed to move up. Pull-ups improve more slowly.
const NEED = { pushup: 1, situp: 1, pullup: 2 };

// ---- State ----------------------------------------------------------------

const initialState = () => ({
  session: 0,
  lastStrength: null,
  body: Object.fromEntries(BODYWEIGHT.map((id) => [id, { level: 1, wins: 0, need: NEED[id] }])),
  dumbbell: {},
  spin: { min: 8, pains: 0, pausedUntil: null },
  stand: { min: 30, wins: 0, fails: 0 },
});

const roundTo = (kg, step) => Math.max(step, Math.round(kg / step) * step);
const dumbbell = (st, id, s) =>
  (st.dumbbell[id] ??= { kg: roundTo(EXERCISES[id].start, s.stepKg), reps: EXERCISES[id].range[0] });

/** Start short, then add exercises and sets. */
function stage(session) {
  if (session < 10) return { count: 3, sets: 2 };
  if (session < 25) return { count: 4, sets: 3 };
  return { count: 6, sets: 3 };
}

function workoutList(st, s) {
  const list = WORKOUTS[st.session % WORKOUTS.length].list
    .map((id) => (!s.bench && id in NO_BENCH ? NO_BENCH[id] : id))
    .filter(Boolean);
  return [...new Set(list)].slice(0, stage(st.session).count);
}

function itemsFor(st, s, date) {
  const dow = weekday(date);
  const items = [];
  if (STRENGTH_DAYS.includes(dow)) {
    for (const id of BODYWEIGHT) {
      const { sets, reps } = ladder(st.body[id].level);
      items.push({ id, group: 'strength', sets, reps, target: `${sets} × ${reps}` });
    }
    const { sets } = stage(st.session);
    for (const id of workoutList(st, s)) {
      const { kg, reps } = dumbbell(st, id, s);
      const ex = EXERCISES[id];
      const each = ex.each ? ' each side' : '';
      items.push({ id, group: 'strength', sets, reps, kg, target: `${sets} × ${reps}${each}`, load: `${kg} kg, ${ex.hold}` });
    }
  }
  const spin = st.spin;
  if (SPIN_DAYS.includes(dow) && spin.pains < 2 && !(spin.pausedUntil && date < spin.pausedUntil)) {
    items.push({ id: 'spin', group: 'spin', target: `${spin.min} minutes` });
  }
  if (WORK_DAYS.includes(dow)) items.push({ id: 'stand', group: 'stand', target: `${st.stand.min} minutes` });
  return items;
}

const apply = {
  body(b, id, result) {
    if (result === 'done') {
      if (++b.wins >= b.need) Object.assign(b, { level: Math.min(MAX_LEVEL, b.level + 1), wins: 0, need: NEED[id] });
    } else {
      // Step down, then ask for an extra good session before trying the hard level again.
      Object.assign(b, { level: Math.max(0, b.level - 1), wins: 0, need: NEED[id] + 1 });
    }
  },
  dumbbell(d, id, result, step) {
    const [lo, hi] = EXERCISES[id].range;
    if (result === 'done') {
      if (d.reps >= hi) Object.assign(d, { kg: d.kg + step, reps: lo });
      else d.reps = Math.min(hi, d.reps + 2);
    } else if (d.reps > lo) d.reps = Math.max(lo, d.reps - 2);
    else d.kg = Math.max(step, d.kg - step);
  },
  spin(sp, result, date) {
    if (result === 'done') sp.min = Math.min(20, sp.min + 1);
    else if (result === 'fail') sp.min = Math.max(5, sp.min - 2);
    else if (result === 'pain') {
      sp.min = Math.max(5, Math.floor(sp.min / 2));
      sp.pausedUntil = addDays(date, 8);
      sp.pains++;
    }
  },
  stand(t, result) {
    if (result === 'done') {
      t.fails = 0;
      if (++t.wins >= 4) { t.min = Math.min(180, t.min + 15); t.wins = 0; }
    } else {
      t.wins = 0;
      if (++t.fails >= 2) { t.min = Math.max(15, t.min - 15); t.fails = 0; }
    }
  },
};

/** ticks: Map of "date|item" to "done", "fail" or "pain". Unticked items change nothing. */
export function stateOn(s, ticks, date) {
  const st = initialState();
  for (let d = s.startDate; d < date; d = addDays(d, 1)) {
    // After a break of 10 days, ease back in.
    if (st.lastStrength && daysBetween(st.lastStrength, d) === 10) {
      for (const b of Object.values(st.body)) Object.assign(b, { level: Math.max(0, b.level - 2), wins: 0 });
      for (const [id, x] of Object.entries(st.dumbbell)) x.reps = EXERCISES[id].range[0];
    }
    if (s.spinReset === d) Object.assign(st.spin, { min: 5, pains: 0, pausedUntil: null });
    let trained = false;
    for (const item of itemsFor(st, s, d)) {
      const result = ticks.get(`${d}|${item.id}`);
      if (!result) continue;
      if (item.group === 'spin') apply.spin(st.spin, result, d);
      else if (item.group === 'stand') apply.stand(st.stand, result);
      else {
        trained = true;
        if (BODYWEIGHT.includes(item.id)) apply.body(st.body[item.id], item.id, result);
        else apply.dumbbell(dumbbell(st, item.id, s), item.id, result, s.stepKg);
      }
    }
    if (trained) { st.session++; st.lastStrength = d; }
  }
  if (s.spinReset === date) Object.assign(st.spin, { min: 5, pains: 0, pausedUntil: null });
  return st;
}

export function planFor(s, ticks, date) {
  const state = stateOn(s, ticks, date);
  const items = itemsFor(state, s, date);
  const strength = items.some((i) => i.group === 'strength');
  let next = addDays(date, 1);
  while (!STRENGTH_DAYS.includes(weekday(next))) next = addDays(next, 1);
  return {
    items, state,
    workout: strength ? WORKOUTS[state.session % WORKOUTS.length].name : null,
    nextStrength: next,
    weighDay: weekday(date) === 0,
  };
}

/** Share of the week's planned items ticked as done, Monday to `date`. */
export function weekProgress(s, ticks, date) {
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  const out = {};
  for (let d = monday; d <= addDays(monday, 6); d = addDays(d, 1)) {
    if (d < s.startDate) continue;
    for (const { id, group } of itemsFor(stateOn(s, ticks, d), s, d)) {
      const g = (out[group] ??= { done: 0, total: 0 });
      g.total++;
      if (ticks.get(`${d}|${id}`) === 'done') g.done++;
    }
  }
  return out;
}

/**
 * For looking ahead: the ticks, plus "done" for everything still unticked from today up to
 * `date`. Without this, a future day would repeat the next workout instead of moving on.
 */
export function lookAhead(s, ticks, today, date) {
  const out = new Map(ticks);
  for (let d = today; d < date; d = addDays(d, 1)) {
    for (const { id } of itemsFor(stateOn(s, out, d), s, d)) if (!out.get(`${d}|${id}`)) out.set(`${d}|${id}`, 'done');
  }
  return out;
}

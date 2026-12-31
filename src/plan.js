// Works out what to do each day. Nothing here is stored: every target is recalculated
// from the ticks, so changing an old tick or merging another device's file just works.
import { EXERCISES, BODYWEIGHT, WORKOUTS, NO_BENCH, LOADS, START_KG } from './exercises.js';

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

/**
 * Daily protein in grams. Trials of strength training find little extra muscle beyond about
 * 1.6 g per kg of body weight (Morton et al. 2018, https://pubmed.ncbi.nlm.nih.gov/28698222/).
 * This aims slightly higher because the plan also eats below maintenance.
 */
const PROTEIN_PER_KG = 1.8;
export function proteinTarget(s, weights, date) {
  const last = weights.filter((w) => w.date <= date && w.date >= s.startDate).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  return Math.round(((last?.kg ?? s.startKg) * PROTEIN_PER_KG) / 5) * 5;
}

const monday = (d) => addDays(d, -((weekday(d) + 6) % 7));

/**
 * Target weight for the Sunday ending the week that contains `date`. It runs from the last
 * weigh-in before that week, so weighing in moves next week's target, never this week's.
 */
export function weekTarget(s, weights, date) {
  const start = monday(date), end = addDays(start, 6);
  const before = weights.filter((w) => w.date < start);
  const from = before.filter((w) => w.date >= s.startDate).map((w) => w.date).sort().at(-1) ?? s.startDate;
  const c = calories(s, before, from);
  const kg = before.find((w) => w.date === from)?.kg ?? s.startKg;
  // Follow what the calorie goal will really achieve, which can be slower than the goal date needs.
  const perDay = c.reached ? 0 : Math.min((kg - c.goalKg) / Math.max(28, daysBetween(from, s.goalDate)), (c.maintenance - c.target) / KCAL_PER_KG + 0.002);
  return { date: end, kg: Math.max(Math.min(kg, c.goalKg), kg - perDay * Math.max(0, daysBetween(from, end))) };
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
  // For each kind of session: which load, and how far the reps have climbed on it.
  loads: Object.fromEntries(Object.entries(START_KG).map(([k, kg]) => [k, { index: LOADS.findIndex((l) => l.kg === kg), step: 0 }])),
  // Lower rep limits for exercises that were failed.
  caps: {},
  spin: { min: 8, pains: 0, pausedUntil: null },
  stand: { min: 30, wins: 0, fails: 0 },
});

const workoutOf = (st) => WORKOUTS[st.session % WORKOUTS.length];
const HEAVIEST = LOADS.length - 1;
const MIN_REPS = 3;

/** Reps for an exercise before any limit from failing it. */
function fullReps(st, id, kind) {
  const [lo, hi] = EXERCISES[id].range;
  const { index, step } = st.loads[kind];
  return Math.min(index === HEAVIEST ? hi + 10 : hi, lo + 2 * step);
}
const repsFor = (st, id, kind) => Math.min(fullReps(st, id, kind), st.caps[id] ?? Infinity);

/** Start short, then add exercises and sets. */
function stage(session) {
  if (session < 10) return { count: 3, sets: 2 };
  if (session < 25) return { count: 4, sets: 3 };
  return { count: 6, sets: 3 };
}

function workoutList(st, s) {
  const list = workoutOf(st).list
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
      const ex = EXERCISES[id];
      const reps = repsFor(st, id, workoutOf(st).load);
      items.push({ id, group: 'strength', dumbbell: true, sets, reps, kg: LOADS[st.loads[workoutOf(st).load].index].kg, hold: ex.hold, target: `${sets} × ${reps}${ex.each ? ' each side' : ''}` });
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
  /** results: [{ id, reps, result }] for one session, all on the same load. */
  dumbbells(st, results) {
    const { load: kind } = workoutOf(st);
    const load = st.loads[kind];
    const failed = results.filter((r) => r.result === 'fail');
    for (const { id, reps, result } of results) {
      if (result === 'fail') st.caps[id] = Math.max(MIN_REPS, reps - 2);
      else if (id in st.caps && (st.caps[id] += 2) >= fullReps(st, id, kind)) delete st.caps[id];
    }
    if (failed.length > results.length / 2) {
      // Mostly too hard: go down a load as well.
      Object.assign(load, { index: Math.max(0, load.index - 1), step: 0 });
    } else if (!failed.length) {
      const limited = WORKOUTS.some((w) => w.load === kind && w.list.some((id) => id in st.caps));
      if (load.step < 3 || load.index === HEAVIEST) load.step = Math.min(8, load.step + 1);
      // Only add weight once nothing is still recovering from a failure.
      else if (!limited) Object.assign(load, { index: load.index + 1, step: 0 });
    }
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

/** Changes that happen at the start of a day, before its targets are worked out. */
function startDay(st, s, d) {
  // After a break of 10 days, ease back in.
  if (st.lastStrength && daysBetween(st.lastStrength, d) === 10) {
    for (const b of Object.values(st.body)) Object.assign(b, { level: Math.max(0, b.level - 2), wins: 0 });
    for (const load of Object.values(st.loads)) load.step = 0;
  }
  if (s.spinReset === d) Object.assign(st.spin, { min: 5, pains: 0, pausedUntil: null });
}

/** Apply a day's results. resultOf(id) gives "done", "fail", "pain" or nothing. */
function finishDay(st, s, d, resultOf) {
  let trained = false;
  const lifts = [];
  for (const item of itemsFor(st, s, d)) {
    const result = resultOf(item.id);
    if (!result) continue;
    if (item.group === 'spin') apply.spin(st.spin, result, d);
    else if (item.group === 'stand') apply.stand(st.stand, result);
    else {
      trained = true;
      if (BODYWEIGHT.includes(item.id)) apply.body(st.body[item.id], item.id, result);
      else lifts.push({ id: item.id, reps: item.reps, result });
    }
  }
  if (lifts.length) apply.dumbbells(st, lifts);
  if (trained) { st.session++; st.lastStrength = d; }
}

/** ticks: Map of "date|item" to a result. Unticked items change nothing. */
export function stateOn(s, ticks, date) {
  const st = initialState();
  for (let d = s.startDate; d < date; d = addDays(d, 1)) {
    startDay(st, s, d);
    finishDay(st, s, d, (id) => ticks.get(`${d}|${id}`));
  }
  startDay(st, s, date);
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
    workout: strength ? workoutOf(state).name : null,
    load: strength ? LOADS[state.loads[workoutOf(state).load].index] : null,
    nextStrength: next,
    weighDay: weekday(date) === 0,
  };
}

/** Share of the week's planned items ticked as done, Monday to `date`. */
export function weekProgress(s, ticks, date) {
  const start = monday(date);
  const out = {};
  for (let d = start; d <= addDays(start, 6); d = addDays(d, 1)) {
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
  if (today < s.startDate) today = s.startDate; // nothing is planned before the start
  const out = new Map(ticks);
  const st = stateOn(s, ticks, today);
  for (let d = today; d < date; d = addDays(d, 1)) {
    if (d !== today) startDay(st, s, d);
    finishDay(st, s, d, (id) => {
      const key = `${d}|${id}`;
      if (!out.get(key)) out.set(key, 'done');
      return out.get(key);
    });
  }
  return out;
}

/**
 * The next milestone for each activity and the day its target first gets there, if
 * everything from today is completed. date is null when it is already reached or switched off.
 */
export function milestones(s, ticks, today) {
  if (today < s.startDate) today = s.startDate;
  const st = stateOn(s, ticks, today);
  const list = BODYWEIGHT.map((id) => {
    const { sets, reps } = ladder(st.body[id].level);
    const next = [3, 5, 8, 10, 15, 20].find((r) => r > reps);
    return { id, now: `${sets} × ${reps}`, next: next && `3 × ${next}`, met: () => ladder(st.body[id].level).reps >= next };
  });
  const off = st.spin.pains >= 2;
  list.push({ id: 'spin', off, now: `${st.spin.min} minutes`, next: !off && st.spin.min < 20 ? '20 minutes' : undefined, met: () => st.spin.min >= 20 });
  const hours = Math.floor(st.stand.min / 60) + 1;
  list.push({ id: 'stand', now: `${st.stand.min} minutes`, next: hours <= 3 ? `${hours * 60} minutes` : undefined, met: () => st.stand.min >= hours * 60 });

  const waiting = new Set(list.filter((m) => m.next));
  for (let d = today, n = 0; waiting.size && n < 500; d = addDays(d, 1), n++) {
    if (n) startDay(st, s, d);
    const planned = itemsFor(st, s, d);
    for (const m of waiting) if (planned.some((i) => i.id === m.id) && m.met()) { m.date = d; waiting.delete(m); }
    finishDay(st, s, d, (id) => ticks.get(`${d}|${id}`) || 'done');
  }
  return list.map(({ id, off: isOff = false, now, next = null, date = null }) => ({ id, off: isOff, now, next, date }));
}

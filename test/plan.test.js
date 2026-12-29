import test from 'node:test';
import assert from 'node:assert/strict';
import { planFor, stateOn, calories, ladder, milestones, addDays, addMonths, weekday, weekProgress, lookAhead } from '../src/plan.js';
import { EXERCISES, WORKOUTS } from '../src/exercises.js';

const S = { startDate: '2026-12-28', goalDate: '2027-04-28', startKg: 80, goalKg: 75, heightCm: 180, age: 30, sex: 'male', activity: 1.375, stepKg: 2, bench: false };
const find = (p, id) => p.items.find((i) => i.id === id);
/** Tick every item from the start up to (not including) `end`. */
function simulate(end, answer, s = S) {
  const t = new Map();
  for (let d = s.startDate; d < end; d = addDays(d, 1)) {
    for (const i of planFor(s, t, d).items) { const r = answer(i, d); if (r) t.set(`${d}|${i.id}`, r); }
  }
  return t;
}

test('calorie goal is a modest deficit that reaches the goal on time', () => {
  const c = calories(S, [], S.startDate);
  // BMR 10*80 + 6.25*180 - 5*30 + 5 = 1780; x1.375 = 2447.5; minus 5*7700/121 = 318
  assert.equal(c.target, 2130);
  assert.equal(c.maintenance, 2450);
  assert.ok(c.onTime);
});
test('without weigh-ins the calorie goal does not drift', () => {
  assert.equal(calories(S, [], '2027-04-01').target, calories(S, [], S.startDate).target);
});
test('calorie goal goes to maintenance once the goal is reached', () => {
  const c = calories(S, [{ date: '2027-03-01', kg: 75 }], '2027-03-02');
  assert.ok(c.reached); assert.equal(c.deficit, 0);
  assert.equal(c.target, c.maintenance);
});
test('calories: deficit capped, floor respected, and goal date flagged as missed', () => {
  const late = calories(S, [{ date: '2027-04-20', kg: 79 }], '2027-04-20');
  assert.ok(late.deficit <= 500); assert.equal(late.onTime, false);
  const small = calories({ ...S, sex: 'female', heightCm: 150, age: 70, activity: 1.2 }, [], S.startDate);
  assert.ok(small.target >= 1200);
});
test('goal weight never goes below a healthy BMI', () => {
  const c = calories({ ...S, heightCm: 205 }, [], S.startDate);
  assert.ok(c.goalRaised); assert.equal(c.goalKg, 77.8);
  assert.equal(milestones({ ...S, heightCm: 205 }).at(-1).kg, 77.8);
});
test('ladder rises steadily', () => {
  assert.deepEqual([0, 4, 5, 7, 8].map((l) => { const x = ladder(l); return `${x.sets}x${x.reps}`; }), ['1x1', '5x1', '3x2', '5x2', '3x3']);
  assert.deepEqual(ladder(61), { sets: 5, reps: 20 });
});
test('starts at single reps on Mon/Wed/Fri only', () => {
  const p = planFor(S, new Map(), S.startDate);
  for (const id of ['pushup', 'pullup', 'situp']) assert.equal(find(p, id).target, '2 × 1');
  assert.equal(p.items.filter((i) => i.group === 'strength').length, 6);
  const days = [0, 1, 2, 3, 4, 5, 6].filter((n) => planFor(S, new Map(), addDays(S.startDate, n)).workout);
  assert.deepEqual(days, [0, 2, 4]);
});
test('done raises the target, fail lowers it, nothing ticked leaves it', () => {
  const d = S.startDate, next = '2026-12-30';
  assert.equal(find(planFor(S, new Map([[`${d}|pushup`, 'done']]), next), 'pushup').target, '3 × 1');
  assert.equal(find(planFor(S, new Map([[`${d}|pushup`, 'fail']]), next), 'pushup').target, '1 × 1');
  assert.equal(find(planFor(S, new Map(), next), 'pushup').target, '2 × 1');
  assert.equal(find(planFor(S, new Map([[`${d}|pullup`, 'done']]), next), 'pullup').target, '2 × 1');
});
test('dumbbell weight rises after top reps, drops after failing at the bottom', () => {
  const kg = (r, end) => stateOn(S, simulate(end, () => r), end).dumbbell.row;
  assert.ok(kg('done', '2027-04-28').kg > 6);
  assert.equal(kg('fail', '2027-04-28').kg, 2);
});
test('spin stays small and stops after knee pain twice', () => {
  const all = simulate('2027-04-28', (i) => (i.id === 'spin' ? 'done' : null));
  assert.equal(stateOn(S, all, '2027-04-28').spin.min, 20);
  const pain = simulate('2027-02-28', (i) => (i.id === 'spin' ? 'pain' : null));
  assert.equal(pain.size, 2);
  const [a, b] = [...pain.keys()].map((k) => k.slice(0, 10));
  assert.ok(b > addDays(a, 7));
  const on = planFor({ ...S, spinReset: '2027-03-02' }, pain, '2027-03-02');
  assert.equal(find(on, 'spin').target, '5 minutes');
});
test('standing time rises after four good days and falls after two misses', () => {
  const run = (r, end) => stateOn(S, simulate(end, (i) => (i.id === 'stand' ? r : null)), end).stand.min;
  assert.equal(run('done', addDays(S.startDate, 4)), 45);
  assert.equal(run('fail', addDays(S.startDate, 2)), 15);
  assert.equal(run('done', S.goalDate), 180);
});
test('workouts rotate, and a missed day is not skipped', () => {
  const t = new Map([['2026-12-28|pushup', 'done']]);
  assert.equal(planFor(S, t, '2026-12-30').workout, WORKOUTS[1].name);
  assert.equal(planFor(S, t, '2027-01-01').workout, WORKOUTS[1].name);
});
test('a long break eases targets back', () => {
  const t = simulate('2027-01-23', () => 'done');
  const before = stateOn(S, t, '2027-01-24').body.pushup.level;
  assert.equal(stateOn(S, t, '2027-02-10').body.pushup.level, before - 2);
});
test('no bench means no bench exercises; every exercise has a video', () => {
  const t = simulate('2027-04-28', () => 'done');
  for (const k of t.keys()) assert.ok(!EXERCISES[k.slice(11)]?.bench, k);
  for (const w of WORKOUTS) for (const id of w.list) assert.match(EXERCISES[id].video, /^[\w-]{11}$/);
});
test('dates and week progress', () => {
  assert.equal(addMonths('2026-10-31', 4), '2027-02-28');
  assert.equal(weekday('2026-12-28'), 1);
  const w = weekProgress(S, new Map([['2026-12-28|stand', 'done']]), '2026-12-29');
  assert.deepEqual(w.stand, { done: 1, total: 5 });
  assert.equal(w.spin.total, 2);
});
test('looking ahead moves through the workouts and never changes real ticks', () => {
  const t = new Map([['2026-12-28|pushup', 'fail']]);
  const names = ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-04', '2027-01-06', '2027-01-08']
    .map((d) => planFor(S, lookAhead(S, t, '2026-12-28', d), d).workout);
  assert.deepEqual(names, [0, 1, 2, 3, 4, 0].map((i) => WORKOUTS[i].name));
  assert.equal(find(planFor(S, lookAhead(S, t, '2026-12-28', '2026-12-30'), '2026-12-30'), 'pushup').target, '1 × 1');
  assert.equal(t.size, 1);
});

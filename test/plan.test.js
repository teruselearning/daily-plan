import test from 'node:test';
import assert from 'node:assert/strict';
import { planFor, stateOn, calories, ladder, weekTarget, addDays, addMonths, weekday, weekProgress, lookAhead, milestones, proteinTarget } from '../src/plan.js';
import { EXERCISES, WORKOUTS, LOADS } from '../src/exercises.js';

const S = { startDate: '2026-12-28', goalDate: '2027-04-28', startKg: 80, goalKg: 75, heightCm: 180, age: 30, sex: 'male', activity: 1.375, bench: false };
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
  assert.equal(weekTarget({ ...S, heightCm: 205 }, [], S.goalDate).kg, 77.8);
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
test('plates make eight loads, one plate of each size per end at most', () => {
  assert.deepEqual(LOADS.map((l) => l.kg), [0, 1, 2.5, 3.5, 5, 6, 7.5, 8.5]);
  for (const l of LOADS) assert.equal(new Set(l.perEnd).size, l.perEnd.length);
});
test('every session uses one load, and each exercise belongs to one kind of session', () => {
  const t = simulate(S.goalDate, (i, d) => (d.endsWith('7') ? 'fail' : 'done'));
  for (let d = S.startDate; d < S.goalDate; d = addDays(d, 1)) {
    const p = planFor(S, t, d);
    assert.ok(new Set(p.items.filter((i) => i.dumbbell).map((i) => i.kg)).size <= 1, d);
    if (p.workout) assert.equal(p.items.find((i) => i.dumbbell).kg, p.load.kg);
  }
  const kinds = {};
  for (const w of WORKOUTS) for (const id of w.list) assert.equal(kinds[id] ??= w.load, w.load, id);
});
test('succeeding raises reps then load; failing everything ends at the bare bars', () => {
  const load = (r) => stateOn(S, simulate(S.goalDate, () => r), S.goalDate).loads;
  assert.ok(load('done').medium.index > 3);
  assert.ok(load('done').medium.index <= LOADS.length - 1);
  for (const l of Object.values(load('fail'))) assert.equal(l.index, 0);
});
test('any failed exercise has a lower target the next time it comes up', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const t = new Map(), last = {};
  let checked = 0;
  for (let d = S.startDate; d < S.goalDate; d = addDays(d, 1)) {
    for (const i of planFor(S, t, d).items.filter((x) => x.group === 'strength')) {
      const was = last[i.id];
      if (was?.result === 'fail') {
        checked++;
        const floor = i.dumbbell ? was.reps <= 3 : was.reps * was.sets === 1;
        if (i.dumbbell) assert.ok(i.kg <= was.kg && (i.reps < was.reps || floor), `${d} ${i.id}`);
        else assert.ok(i.reps < was.reps || i.sets < was.sets || floor, `${d} ${i.id}`);
      }
      const result = random() < 0.25 ? 'fail' : 'done';
      t.set(`${d}|${i.id}`, result);
      last[i.id] = { ...i, result };
    }
  }
  assert.ok(checked > 30, String(checked));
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
test('weekly target weights', () => {
  const at = (d, w = []) => Math.round(weekTarget(S, w, d).kg * 100) / 100;
  assert.equal(weekTarget(S, [], '2026-12-30').date, '2027-01-03');
  assert.equal(at('2026-12-30'), 79.75); // 5 kg over 121 days, 6 days in
  assert.equal(at('2027-01-06'), 79.46);
  const sunday = [{ date: '2027-01-03', kg: 79.2 }];
  assert.equal(at('2027-01-03', sunday), 79.75); // weighing in does not move this week's target
  assert.ok(at('2027-01-04', sunday) < 79.2);
  assert.equal(at('2027-06-01'), 75);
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
  assert.deepEqual(names, [0, 1, 2, 3, 4, 5].map((i) => WORKOUTS[i].name));
  assert.equal(find(planFor(S, lookAhead(S, t, '2026-12-28', '2026-12-30'), '2026-12-30'), 'pushup').target, '1 × 1');
  assert.equal(t.size, 1);
});
test('milestone dates match the day the target first appears when looking ahead', () => {
  const check = (t, from) => {
    const list = milestones(S, t, from);
    for (const m of list.filter((x) => x.date)) {
      const on = (d) => find(planFor(S, lookAhead(S, t, from, d), d), m.id);
      const reached = (i) => (i.reps ? i.reps >= Number(m.next.split(' × ')[1]) : parseInt(i.target) >= parseInt(m.next));
      assert.ok(reached(on(m.date)), `${m.id} ${m.date}`);
      for (let d = from; d < m.date; d = addDays(d, 1)) if (on(d)) assert.ok(!reached(on(d)), `${m.id} early ${d}`);
    }
    return Object.fromEntries(list.map((m) => [m.id, m]));
  };
  const fresh = check(new Map(), S.startDate);
  assert.equal(fresh.pushup.now, '2 × 1');
  assert.equal(fresh.pushup.next, '3 × 3');
  // 8 sessions to climb from 2 x 1 to 3 x 3, so it is asked for in the 8th
  assert.equal(fresh.pushup.date, '2027-01-13');
  assert.ok(fresh.pullup.date > fresh.pushup.date);
  const failed = check(new Map([['2026-12-28|pushup', 'fail']]), '2026-12-29');
  assert.ok(failed.pushup.date > fresh.pushup.date);
});
test('milestones: finished and switched-off activities have no date', () => {
  const done = simulate('2027-04-28', () => 'done');
  const m = Object.fromEntries(milestones(S, done, '2027-04-28').map((x) => [x.id, x]));
  assert.equal(m.stand.next, null); assert.equal(m.spin.next, null);
  const pain = simulate('2027-02-28', (i) => (i.id === 'spin' ? 'pain' : null));
  const spin = milestones(S, pain, '2027-02-28').find((x) => x.id === 'spin');
  assert.ok(spin.off); assert.equal(spin.date, null);
});
test('the first day back after a break already shows the eased target', () => {
  const t = simulate('2027-01-02', () => 'done'); // last trained Friday 1 January
  assert.equal(stateOn(S, t, '2027-01-11').body.pushup.level, stateOn(S, t, '2027-01-10').body.pushup.level - 2);
});
test('protein target follows the latest weight', () => {
  assert.equal(proteinTarget(S, [], S.startDate), 145); // 80 x 1.8 = 144
  const w = [{ date: '2027-02-01', kg: 76 }];
  assert.equal(proteinTarget(S, w, '2027-01-31'), 145);
  assert.equal(proteinTarget(S, w, '2027-02-01'), 135);
});
test('before the start date nothing is planned or assumed done', () => {
  const late = { ...S, startDate: '2027-01-02', goalDate: '2027-05-01' }; // a Saturday
  const early = '2026-12-31';
  for (const d of ['2027-01-02', '2027-01-04', '2027-01-20']) {
    assert.deepEqual(planFor(late, lookAhead(late, new Map(), early, d), d), planFor(late, lookAhead(late, new Map(), late.startDate, d), d));
  }
  assert.ok([...lookAhead(late, new Map(), early, '2027-01-20').keys()].every((k) => k >= '2027-01-02'));
  assert.deepEqual(milestones(late, new Map(), early), milestones(late, new Map(), late.startDate));
  // Ticks from before a moved start date don't count.
  const old = new Map([['2026-12-30|pushup', 'done'], ['2026-12-29|spin', 'done']]);
  assert.deepEqual(stateOn(late, old, '2027-01-04'), stateOn(late, new Map(), '2027-01-04'));
  assert.equal(find(planFor(late, new Map(), '2027-01-02'), 'spin').target, '8 minutes');
  assert.equal(planFor(late, new Map(), '2027-01-02').nextStrength, '2027-01-04');
  assert.equal(calories(late, [], early).target, calories(late, [], late.startDate).target);
});

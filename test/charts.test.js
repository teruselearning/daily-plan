import test from 'node:test';
import assert from 'node:assert/strict';
import { calorieChart, weightChart, chartDays } from '../src/charts.js';

const id = (x) => x;
test('chart days: two weeks for a new plan, then the last four', () => {
  assert.equal(chartDays('2027-01-01', '2027-01-03').length, 14);
  const later = chartDays('2027-01-01', '2027-03-31');
  assert.equal(later.length, 28); assert.equal(later.at(-1), '2027-03-31');
});
test('unlogged days have no bar, and nothing draws outside the chart', () => {
  const days = [{ date: '2027-01-01', kcal: 2600, goal: 2000 }, { date: '2027-01-02', kcal: null, goal: 2000 }, { date: '2027-01-03', kcal: 40, goal: 2000 }];
  const svg = calorieChart(days, '2027-01-03', 300, id);
  assert.equal(svg.match(/class="bar/g).length, 2);
  assert.match(svg, /nothing logged/); assert.doesNotMatch(svg, /NaN|Infinity/);
});
test('weight chart copes with one reading, and with readings after the goal date', () => {
  const plan = { start: '2027-01-01', end: '2027-04-30', from: 80, to: 75 };
  for (const pts of [[{ date: '2027-01-01', kg: 80 }], [{ date: '2027-01-01', kg: 80 }, { date: '2027-06-01', kg: 74 }]]) {
    const svg = weightChart(pts, plan, 300, id, String);
    assert.doesNotMatch(svg, /NaN|Infinity/);
    for (const [, x] of svg.matchAll(/cx="([\d.]+)"/g)) assert.ok(x >= 0 && x <= 300);
  }
});

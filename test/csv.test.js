import test from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, parseCsv, merge, TABLES } from '../src/csv.js';

test('awkward text survives a round trip', () => {
  const row = { updated_at: 't', id: '1', date: 'd', description: 'eggs, "fried"\nand toast', grams: '200', kcal: '300', source: 'claude', deleted: '', protein: '18' };
  assert.deepEqual(parseCsv(toCsv(TABLES.food.columns, [row])), [row]);
});
test('reads files re-saved with a BOM and plain newlines', () => {
  assert.deepEqual(parseCsv('\uFEFFkey,value\na,1\n'), [{ key: 'a', value: '1' }]);
});
test('newest edit wins in either order', () => {
  const a = { updated_at: '2027-01-01', date: 'd', kg: '80' }, b = { updated_at: '2027-01-02', date: 'd', kg: '79' };
  assert.deepEqual(merge('weight', [a], [b]), [b]);
  assert.deepEqual(merge('weight', [b], [a]), [b]);
});

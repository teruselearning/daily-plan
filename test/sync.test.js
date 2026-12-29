import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcile, toCsv, parseCsv, TABLES } from '../src/csv.js';

const csv = (...rows) => toCsv(TABLES.weight.columns, rows.map(([updated_at, date, kg]) => ({ updated_at, date, kg })));
/** Apply a sync to a device, returning Drive's new contents. */
function sync(local, drive) {
  const { writes, uploads } = reconcile(local, drive);
  for (const w of writes) local.set(w.name, w.text);
  const out = drive.map((f) => ({ ...f }));
  for (const u of uploads) {
    const f = out.find((x) => x.id === u.id);
    if (f) f.text = u.text; else out.push({ id: u.name, name: u.name, text: u.text });
  }
  return { drive: out, changes: writes.length + uploads.length };
}

test('two devices end up with the same files, then sync goes quiet', () => {
  const pc = new Map([['weight-pc-1.csv', csv(['1', 'a', '80'])]]);
  const phone = new Map([['weight-phone-2.csv', csv(['2', 'b', '79'])]]);
  let r = sync(pc, []);
  r = sync(phone, r.drive);
  r = sync(pc, r.drive);
  assert.deepEqual([...pc].sort(), [...phone].sort());
  assert.equal(pc.size, 2);
  assert.equal(sync(pc, r.drive).changes, 0);
  assert.equal(sync(phone, r.drive).changes, 0);
});
test('a stale copy never overwrites newer rows', () => {
  const name = 'weight-pc-1.csv';
  const stale = new Map([[name, csv(['1', 'a', '80'])]]);
  const drive = [{ id: 'x', name, text: csv(['3', 'a', '78'], ['4', 'b', '77']) }];
  const r = sync(stale, drive);
  assert.deepEqual(parseCsv(stale.get(name)).map((x) => x.kg), ['78', '77']);
  assert.equal(r.changes, 1);
});
test('duplicate files in Drive are combined', () => {
  const name = 'weight-pc-1.csv', local = new Map();
  sync(local, [{ id: 'x', name, text: csv(['1', 'a', '80']) }, { id: 'y', name, text: csv(['2', 'b', '79']) }]);
  assert.equal(parseCsv(local.get(name)).length, 2);
});
test('a damaged file stops the sync instead of losing data', () => {
  assert.throws(() => reconcile(new Map(), [{ id: 'x', name: 'weight-pc-1.csv', text: 'date,kilos\na,80\n' }]), /missing some columns/);
});

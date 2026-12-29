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
test('food files from before protein was added still sync, and protein is never lost', () => {
  const old = 'updated_at,id,date,description,grams,kcal,source,deleted\r\n1,a,d,Toast,60,160,typed,\r\n';
  const local = new Map([['food-pc-1.csv', old]]);
  const phone = 'updated_at,id,date,description,grams,kcal,source,deleted,protein\r\n2,b,d,Eggs,120,180,typed,,15\r\n';
  // This device still holds a copy of the phone's file that an older app version saved without protein.
  local.set('food-phone-2.csv', 'updated_at,id,date,description,grams,kcal,source,deleted\r\n2,b,d,Eggs,120,180,typed,\r\n');
  let r = sync(local, [{ id: 'x', name: 'food-pc-1.csv', text: old }, { id: 'y', name: 'food-phone-2.csv', text: phone }]);
  assert.equal(parseCsv(local.get('food-phone-2.csv'))[0].protein, '15');
  assert.equal(parseCsv(r.drive.find((f) => f.id === 'y').text)[0].protein, '15');
  assert.equal(parseCsv(local.get('food-pc-1.csv') ?? old)[0].kcal, '160');
  assert.equal(sync(local, r.drive).changes, 0);
});
test('a device on the old version cannot wipe protein, but a newer edit can clear it', () => {
  const head = 'updated_at,id,date,description,grams,kcal,source,deleted', name = 'food-phone-2.csv';
  const full = `${head},protein\r\n2,b,d,Eggs,120,180,typed,,15\r\n`;
  const stripped = `${head}\r\n2,b,d,Eggs,120,180,typed,\r\n`;
  const cleared = `${head},protein\r\n3,b,d,Eggs,120,180,typed,,\r\n`;
  const after = (mine, drive) => {
    const local = new Map([[name, mine]]);
    const r = sync(local, [{ id: 'x', name, text: drive }]);
    return [local.get(name), r.drive[0].text].map((t) => parseCsv(t)[0].protein ?? '');
  };
  assert.deepEqual(after(full, stripped), ['15', '15']);
  assert.deepEqual(after(stripped, full), ['15', '15']);
  assert.deepEqual(after(full, cleared), ['', '']);
  assert.deepEqual(after(cleared, full), ['', '']);
});

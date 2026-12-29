import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateMeal, MODELS } from '../src/estimate.js';

const reply = (status, body) => { let sent; globalThis.fetch = async (url, o) => { sent = { url, ...o, body: JSON.parse(o.body) }; return new Response(JSON.stringify(body), { status }); }; return () => sent; };
const content = (o) => ({ choices: [{ finish_reason: 'stop', message: { content: typeof o === 'string' ? o : JSON.stringify(o) } }] });
const run = () => estimateMeal('test-key', MODELS[0].id, 'Curry', '450');

test('adds up the items and sends the expected request', async () => {
  const sent = reply(200, content({ items: [{ name: 'Curry', grams: 300, kcal: 420, protein_g: 30 }, { name: 'Rice', grams: 150, kcal: 195, protein_g: 4 }], note: 'Creamy.' }));
  const r = await run();
  assert.equal(r.kcal, 615); assert.equal(r.protein, 34);
  assert.equal(sent().url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(sent().body.model, 'anthropic/claude-haiku-5.5');
  assert.match(sent().body.messages[1].content, /450 g/);
});
test('explains failures, including ones inside a 200', async () => {
  for (const [status, body, want] of [
    [401, { error: { code: 401, message: 'x' } }, /rejected the API key/],
    [402, { error: { code: 402, message: 'x' } }, /out of credit/],
    [200, { error: { code: 429, message: 'x' } }, /busy/],
    [200, { choices: [{ finish_reason: 'error', error: { code: 502, message: 'Down' }, message: { content: '{' } }] }, /502.*Down/],
    [200, content('not json'), /garbled/],
    [200, content(''), /garbled/],
    [200, content({ items: [{ name: 'a', grams: 1, kcal: '9' }], note: '' }), /garbled/],
    [200, content({ items: [{ name: 'a', grams: 1, kcal: 9 }], note: '' }), /garbled/],
    [200, content({ items: [], note: 'Not food.' }), /Not food/],
  ]) { reply(status, body); await assert.rejects(run(), want); }
});
test('explains being offline', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(run(), /Could not reach OpenRouter/);
});

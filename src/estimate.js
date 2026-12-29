// Estimates the calories and protein in a meal using a model on OpenRouter.
export const MODELS = [
  { id: 'anthropic/claude-haiku-5.5', name: 'Claude Haiku 5.5' },
  { id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash (cheaper)' },
  { id: 'mistralai/mistral-5-flash', name: 'Mistral 5 Flash (cheaper)' },
];

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, grams: { type: 'integer' }, kcal: { type: 'integer' }, protein_g: { type: 'integer' } },
        required: ['name', 'grams', 'kcal', 'protein_g'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
};

const SYSTEM = `Estimate the calories and protein in a meal for someone's food diary.
List each food with its weight in grams, its kcal and its protein in grams (protein_g). If a total weight is given, the item weights must add up to it. Otherwise assume typical UK portions.
Include cooking oil, butter, dressings and sauces that the dish would normally contain. Give your most likely figures, not deliberately low or high ones.
In "note", state the main assumption in one short sentence. If the text does not describe food or drink, return no items and say so in "note".`;

const RETRY = 'Try again, or type the calories yourself.';
function explain(code, message) {
  if (code === 401) return 'OpenRouter rejected the API key. Check it in Settings.';
  if (code === 402) return 'Your OpenRouter account or key is out of credit. Top it up, or type the calories yourself.';
  if (code === 429) return 'OpenRouter is busy or you’ve hit a limit. Try again in a minute.';
  if (code === 404 || code === 503) return `No provider is available for this model right now. ${RETRY} You can also pick another model in Settings.`;
  return `OpenRouter returned an error${code ? ` (${code})` : ''}. ${message ?? ''} ${RETRY}`;
}

/** Not every provider enforces the format, so check the reply rather than trust it. */
function read(content) {
  let out;
  try { out = JSON.parse(content); } catch { /* handled below */ }
  const amount = (n) => Number.isFinite(n) && n >= 0;
  if (!Array.isArray(out?.items) || !out.items.every((i) => i && typeof i.name === 'string' && amount(i.grams) && amount(i.kcal) && amount(i.protein_g))) {
    throw new Error(`The estimate came back garbled. ${RETRY}`);
  }
  const note = typeof out.note === 'string' ? out.note : '';
  if (!out.items.length) throw new Error(note || 'That does not look like a meal.');
  const items = out.items.map((i) => ({ name: i.name, grams: Math.round(i.grams), kcal: Math.round(i.kcal), protein: Math.round(i.protein_g) }));
  const total = (key) => items.reduce((n, i) => n + i[key], 0);
  return { items, note, kcal: total('kcal'), protein: total('protein') };
}

export async function estimateMeal(apiKey, model, description, grams) {
  let res, body;
  try {
    res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        model,
        max_tokens: 4000,
        reasoning: { effort: 'low' },
        response_format: { type: 'json_schema', json_schema: { name: 'meal', strict: true, schema: SCHEMA } },
        // Only providers that support the format and don't keep the text for training.
        provider: { require_parameters: true, data_collection: 'deny' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: `Meal: ${description}\nTotal weight: ${grams ? `about ${grams} g` : 'not given'}` },
        ],
      }),
    });
    body = await res.json().catch(() => null);
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? `The estimate took too long. ${RETRY}` : 'Could not reach OpenRouter. Check your connection, or type the calories yourself.');
  }
  // Provider failures can also arrive inside a "200 OK" reply.
  const choice = body?.choices?.[0];
  const error = body?.error ?? choice?.error;
  if (!res.ok || error) throw new Error(explain(res.ok ? error?.code : res.status, error?.message));
  return read(choice?.message?.content);
}

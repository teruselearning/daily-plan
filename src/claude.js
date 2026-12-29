import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';

const MODEL = 'claude-haiku-5-5'; // the cheapest Claude model

const FORMAT = jsonSchemaOutputFormat({
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, grams: { type: 'integer' }, kcal: { type: 'integer' } },
        required: ['name', 'grams', 'kcal'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
});

const SYSTEM = `Estimate the calories in a meal for someone's food diary.
List each food with its weight in grams and its kcal. If a total weight is given, the item weights must add up to it. Otherwise assume typical UK portions.
Include cooking oil, butter, dressings and sauces that the dish would normally contain. Give your most likely figure, not a deliberately low one.
In "note", state the main assumption in one short sentence. If the text does not describe food or drink, return no items and say so in "note".`;

export async function estimateMeal(apiKey, description, grams) {
  // The key belongs to the person using this device and is only ever sent to Anthropic.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: 30_000, maxRetries: 1 });
  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      messages: [{ role: 'user', content: `Meal: ${description}\nTotal weight: ${grams ? `about ${grams} g` : 'not given'}` }],
      output_config: { effort: 'low', format: FORMAT },
    });
    const out = res.parsed_output;
    if (res.stop_reason !== 'end_turn' || !out) throw new Error('No estimate came back. Try rewording the meal, or type the calories yourself.');
    if (!out.items.length) throw new Error(out.note || 'That does not look like a meal.');
    return { ...out, kcal: out.items.reduce((n, i) => n + Math.max(0, i.kcal), 0) };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude rejected the API key. Check it in Settings.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Claude is busy or your limit is used up. Try again in a minute.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach Claude. Check your connection, or type the calories yourself.');
    if (e instanceof Anthropic.APIError) throw new Error(`Claude returned an error: ${e.message}`);
    throw e;
  }
}

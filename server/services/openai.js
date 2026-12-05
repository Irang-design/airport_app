const { OPENAI_API_KEY, OPENAI_MODEL } = require('../config');

async function extractJson({ instructions, input, name, schema }) {
  const apiKey = OPENAI_API_KEY?.trim();
  const model = OPENAI_MODEL?.trim();
  if (!apiKey || !model) throw new Error('OpenAI configuration missing');

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(35_000),
    redirect: 'error',
    body: JSON.stringify({
      model,
      instructions,
      input,
      reasoning: { effort: 'low' },
      store: false,
      text: { format: { type: 'json_schema', name, strict: true, schema } },
    }),
  });
  if (!response.ok) throw new Error('OpenAI request failed');

  const data = await response.json();
  if (data.status !== 'completed' || !Array.isArray(data.output)) {
    throw new Error('OpenAI response incomplete');
  }
  const content = data.output.filter((item) => item.type === 'message')
    .flatMap((item) => item.content);
  if (content.some((part) => part.type === 'refusal')) throw new Error('OpenAI response refused');
  const result = content.filter((part) => part.type === 'output_text').map((part) => part.text).join('');
  return JSON.parse(result);
}

module.exports = { extractJson };

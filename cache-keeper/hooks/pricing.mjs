// Dollars per million tokens, from the Claude API pricing page (read 2026-12-26):
// https://platform.claude.com/docs/en/about-claude/pricing
// Cache writes cost 1.25x input on the 5-minute TTL and 2x input on the 1-hour TTL.
// The newest model of each family stands first: one the table does not know gets its price.
const TABLE = [
  ['fable-5-2', { input: 8, output: 40, read: 0.2 }],
  ['fable-5-1', { input: 10, output: 50, read: 0.25 }],
  ['fable-5', { input: 10, output: 50, read: 1.0 }],
  ['mythos-5-2', { input: 8, output: 40, read: 0.2 }],
  ['mythos-5-1', { input: 10, output: 50, read: 0.25 }],
  ['mythos-5', { input: 10, output: 50, read: 1.0 }],
  ['opus-5-6', { input: 4, output: 20, read: 0.2 }],
  ['opus-5-5', { input: 4, output: 20, read: 0.2 }],
  ['opus-5', { input: 5, output: 25, read: 0.5 }],
  ['opus-4-8', { input: 5, output: 25, read: 0.5 }],
  ['opus-4-7', { input: 5, output: 25, read: 0.5 }],
  ['opus-4-6', { input: 5, output: 25, read: 0.5 }],
  ['opus-4-5', { input: 5, output: 25, read: 0.5 }],
  ['opus-4-1', { input: 15, output: 75, read: 1.5 }],
  ['opus-4', { input: 15, output: 75, read: 1.5 }],
  ['sonnet-5-6', { input: 2, output: 10, read: 0.1 }],
  ['sonnet-5-5', { input: 2, output: 10, read: 0.1 }],
  ['sonnet-5', { input: 2, output: 10, read: 0.2 }],
  ['sonnet-4-6', { input: 3, output: 15, read: 0.3 }],
  ['sonnet-4-5', { input: 3, output: 15, read: 0.3 }],
  ['sonnet-4', { input: 3, output: 15, read: 0.3 }],
  // long: a request whose prompt, cached part included, is over LONG_PROMPT tokens
  ['haiku-5-5', { input: 0.1, output: 0.5, read: 0.01, long: { input: 0.5, output: 2.5, read: 0.05 } }],
  ['haiku-4-5', { input: 1, output: 5, read: 0.1 }],
]
const LONG_PROMPT = 100000

export function normalizeModel(model) {
  return String(model || '')
    .toLowerCase()
    .replace(/^claude-/, '')
    .replace(/\[.*?\]/g, '')
    .replace(/-\d{8}$/, '')
    .trim()
}

// The family and version in a model's id, wherever it stands: 'opus-5-7' is not 'opus-5'
const NAME = /(fable|mythos|opus|sonnet|haiku)(?:-\d{1,2}(?!\d)){0,2}/

// prompt: the request's input tokens, cached ones included
export function priceFor(model, prompt = 0) {
  const id = normalizeModel(model)
  const [name, family] = NAME.exec(id) || ['', 'opus']
  const [key, { long, ...price }] = TABLE.find(([k]) => k === name) || TABLE.find(([k]) => k.startsWith(family))
  return { id: id || key, ...price, ...(prompt > LONG_PROMPT && long) }
}

export function writeRate(model, ttlMinutes, prompt) {
  const p = priceFor(model, prompt)
  return p.input * (ttlMinutes >= 60 ? 2 : 1.25)
}

// usage: { input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens }
export function requestCost(usage, model, ttlMinutes = 60) {
  if (!usage) return 0
  const prompt = totalInput(usage)
  const p = priceFor(model || usage.model, prompt)
  const w = writeRate(model || usage.model, ttlMinutes, prompt)
  return (
    ((usage.input_tokens || 0) * p.input +
      (usage.cache_read_input_tokens || 0) * p.read +
      (usage.cache_creation_input_tokens || 0) * w +
      (usage.output_tokens || 0) * p.output) /
    1e6
  )
}

export function rewriteCost(tokens, model, ttlMinutes = 60) {
  return ((tokens || 0) * writeRate(model, ttlMinutes, tokens)) / 1e6
}

export function readCost(tokens, model) {
  return ((tokens || 0) * priceFor(model, tokens).read) / 1e6
}

export function totalInput(usage) {
  if (!usage) return 0
  return (
    (usage.input_tokens || 0) +
    (usage.cache_read_input_tokens || 0) +
    (usage.cache_creation_input_tokens || 0)
  )
}

// Share of a request's input served from the cache, 0 to 1.
export function cachedShare(usage) {
  const total = totalInput(usage)
  return total > 0 ? (usage.cache_read_input_tokens || 0) / total : 0
}

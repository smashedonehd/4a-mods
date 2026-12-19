import { expect, test } from 'claude-code/testing'

import { parseChunk, unwrapPeer } from './parse'

// Entries shaped as a Code Mode session writes them (trimmed from a real transcript)
const peer =
  'Another Claude session sent a message:\n<cross-session-message from="uds:x" from-session="local_1" from-name="parent chat" from-mode="prompting">\nList the folder.\n</cross-session-message>\n\nThis came from another Claude session.'
const lines = [
  { type: 'permission-mode', permissionMode: 'auto' },
  { type: 'user', message: { content: peer } },
  { type: 'assistant', message: { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'I will list it in one REPL step.' }] } },
  { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'REPL', input: { code: 'const r = await $`ls -la`\nr.output' } }] } },
  { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: '(dispatched #1)' }] } },
  { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'repl_a', name: 'Bash', input: { command: 'ls -la' } }] } },
  { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'p1', name: 'Poll', input: {} }] } },
  { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'p1', content: [{ type: 'text', text: 'poll noise' }] }] } },
  { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'repl_a', content: 'total 0', is_error: false }] } },
  { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'repl_b', name: 'SendMessage', input: { to: 'uds:x', message: 'Done: empty.' } }] } },
  { type: 'user', isMeta: true, message: { content: '<system-reminder>hidden</system-reminder>' } },
  { type: 'assistant', message: { content: [{ type: 'text', text: 'The folder is empty.' }] } },
].map(l => JSON.stringify(l))

test('parse: a Code Mode turn reads as prompt, text, REPL, inner tools and results', () => {
  const { rows, rest } = parseChunk('', `${lines.join('\n')}\n`, new Set())
  expect(rest).toBe('')
  expect(rows).toEqual([
    { kind: 'prompt', text: '[parent chat] List the folder.' },
    { kind: 'text', text: 'I will list it in one REPL step.' },
    { kind: 'repl', text: 'const r = await $`ls -la`\nr.output' },
    { kind: 'tool', text: 'Bash: ls -la' },
    { kind: 'result', text: 'total 0', isError: false },
    { kind: 'tool', text: 'SendMessage → uds:x: Done: empty.' },
    { kind: 'text', text: 'The folder is empty.' },
  ])
})

test('parse: a line cut by the read waits for its rest', () => {
  const whole = `${lines[2]}\n`
  const skip = new Set<string>()
  const first = parseChunk('', whole.slice(0, 20), skip)
  expect(first.rows).toEqual([])
  const second = parseChunk(first.rest, whole.slice(20), skip)
  expect(second.rows).toEqual([{ kind: 'text', text: 'I will list it in one REPL step.' }])
})

test('parse: a Poll result in a later read stays out', () => {
  const skip = new Set<string>()
  parseChunk('', `${lines[6]}\n`, skip)
  expect(parseChunk('', `${lines[7]}\n`, skip).rows).toEqual([])
})

test('parse: a prompt the person typed shows whole, a frame-less one too', () => {
  expect(unwrapPeer('  fix the lint  ')).toBe('fix the lint')
  const typed = JSON.stringify({ type: 'user', message: { content: 'fix the lint' } })
  expect(parseChunk('', `${typed}\n`, new Set()).rows).toEqual([{ kind: 'prompt', text: 'fix the lint' }])
})

test('parse: a long result is shortened, an error marked', () => {
  const long = JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: 'a'.repeat(700), is_error: true }] } })
  const [row] = parseChunk('', `${long}\n`, new Set()).rows
  expect(row?.text.length).toBe(602)
  expect(row?.isError).toBe(true)
})

test('parse: a long text, prompt or REPL script is shortened too', () => {
  const long = 'x'.repeat(20_000)
  const chunk = [
    { type: 'assistant', message: { content: [{ type: 'text', text: long }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'r', name: 'REPL', input: { code: long } }] } },
    { type: 'user', message: { content: long } },
    { type: 'user', message: { content: [{ type: 'text', text: long }] } },
  ].map(l => `${JSON.stringify(l)}\n`).join('')
  expect(parseChunk('', chunk, new Set()).rows.map(r => r.text.length)).toEqual([4002, 4002, 4002, 4002])
})

test('parse: a cut never splits an emoji', () => {
  const text = `${'x'.repeat(3999)}😀 and on`
  const [row] = parseChunk('', `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })}\n`, new Set()).rows
  expect(row.text).toBe(`${'x'.repeat(3999)} …`)
})

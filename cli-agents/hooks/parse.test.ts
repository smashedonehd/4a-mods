import { expect, test } from 'claude-code/testing'

import { cwdOf, parseChunk, projectOf, replayPlan, senderOf } from './parse'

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
    { kind: 'prompt', text: 'List the folder.', by: 'chat', from: 'parent chat' },
    { kind: 'text', text: 'I will list it in one REPL step.' },
    { kind: 'repl', id: 't1', text: 'const r = await $`ls -la`\nr.output' },
    { kind: 'tool', id: 'repl_a', text: 'Bash: ls -la' },
    { kind: 'result', id: 'repl_a', text: 'total 0', isError: false },
    { kind: 'tool', id: 'repl_b', text: 'SendMessage → uds:x: Done: empty.' },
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

// Entries of Code Mode as a session writes them: a script's call is answered at once with a number, its output
// comes by that number in an attachment, or in the result of a Poll
const at = '2026-12-19T10:00:00.000Z'
const script = (id: string, code?: string) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'REPL', input: code === undefined ? {} : { code } }] } })
const answer = (id: string, content: string, is_error = false) => ({ type: 'user', timestamp: at, message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } })
const event = (n: number, body: string, status = 'settled') => `<event nonce="a-_1" kind="repl-eval" at="${at}" eval="${n}"${status === 'settled' ? ' ms="5"' : ''} status="${status}">\n${body}\n</event>`
const delivered = (...envelopes: string[]) => ({ type: 'attachment', timestamp: at, attachment: { type: 'poll_events', envelopes } })
const poll = (id: string) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Poll', input: {} }] } })
const nonces = '<system>authentic event nonces for this delivery: a-_1</system>\n<tools-used-before-summary>Bash</tools-used-before-summary>\n'
const reads = (...parts: object[][]) => {
  const skip = new Set<string>()
  const evals = new Map<string, string>()
  return parts.map(p => parseChunk('', p.map(e => `${JSON.stringify(e)}\n`).join(''), skip, [], evals).rows.filter(r => r.kind === 'result').map(r => [r.id, r.text, r.isError]))
}

test('parse: what a script gave is the result of its call, also from a later read', () => {
  expect(
    reads(
      [script('r1', 'a'), script('r2', 'b'), answer('r1', '(dispatched #1)'), answer('r2', '(dispatched #2)')],
      [delivered(event(2, '<result>1 &lt;b&gt; &amp;lt; 2</result>'), event(1, '<log>one</log>\n<log>two\nthree</log>\n<result>4</result>'))],
      [script('r3', 'c'), poll('p1'), answer('r3', '(dispatched #3)'), delivered()],
      [answer('p1', `${nonces}${event(3, '<result>five</result>')}\n${event(2, '<result/>')}\n<event nonce="a-_1" kind="repl-status" at="x" pending="1">1 eval still pending: #4</event>`)],
    ),
  ).toEqual([[], [['r2', '1 <b> &lt; 2', false], ['r1', 'one\ntwo\nthree\n4', false]], [], [['r3', 'five', false]]])
  // Cut as any result
  expect(reads([answer('r1', '(dispatched #1)'), delivered(event(1, `<result>${'x'.repeat(700)}</result>`))])[0]?.[0]?.[1]).toHaveLength(602)
})

test('parse: a script that failed shows its error once, and one that never ended is an error', () => {
  // The app writes a second call beside it, with no code
  const failed = [script('r1', 'throw 1'), answer('r1', '(dispatched #1)'), delivered(event(1, '<log>a</log>\n<error>Error: 1\nThrown at &lt;anonymous&gt;</error>')), script('repl-error-1'), answer('repl-error-1', 'Error: 1', true)]
  expect(reads(failed)).toEqual([[['r1', 'a\nError: 1\nThrown at <anonymous>', true]]])
  expect(parseChunk('', failed.map(e => `${JSON.stringify(e)}\n`).join(''), new Set()).rows.filter(r => r.kind === 'repl')).toHaveLength(1)
  expect(reads([answer('r1', '(dispatched #7)')], [delivered(event(7, 'eval #7 never settled: the process exited.', 'lost'))])[1]).toEqual([['r1', 'eval #7 never settled: the process exited.', true]])
  // Its words are no marks: it only prints them
  expect(reads([answer('r1', '(dispatched #1)'), delivered(event(1, '<result>&lt;error&gt; status="lost"</result>'))])).toEqual([[['r1', '<error> status="lost"', false]]])
})

test("parse: a failed script's error is seen after however much it printed, in the room of one result", () => {
  const log = (n: number) => `<log>${'x'.repeat(n)}</log>`
  const text = (printed: number, error: number) => reads([answer('r1', '(dispatched #1)'), delivered(event(1, `${log(printed)}\n<error>Error: ${'y'.repeat(error - 7)}</error>`))])[0]?.[0]?.[1] as string
  for (const [printed, error] of [[5000, 20], [5000, 5000], [500, 200], [20, 5000]] as const) {
    const [out = '', end = ''] = text(printed, error).split('\n')
    expect([out.length + end.length + 1 <= 602, end.startsWith('Error: y'), end.length >= Math.min(error, 300)], `${printed} and ${error}`).toEqual([true, true, true])
  }
  // Neither is cut where both fit, and what fits stays whole beside a longer one
  expect(text(300, 299)).toBe(`${'x'.repeat(300)}\nError: ${'y'.repeat(292)}`)
  expect(text(20, 5000).split('\n')[0]).toBe('x'.repeat(20))
  // The same where the call itself is answered with it
  expect(reads([answer('r1', `<repl-output>\n${log(5000)}\n<error>Error: z</error>\n</repl-output>`, true)])[0]?.[0]?.[1]).toMatch(/^x+ …\nError: z$/)
})

test('parse: a resumed session counts its scripts anew, and an event quoted elsewhere is none', () => {
  expect(reads([answer('r1', '(dispatched #1)'), delivered(event(1, '<result>old</result>')), answer('r9', '(dispatched #1)'), delivered(event(1, '<result>new</result>'))])[0]).toEqual([['r1', 'old', false], ['r9', 'new', false]])
  expect(reads([answer('b1', event(1, '<result>x</result>'))])[0]?.length, 'the output of a command that has one in it').toBe(1)
  expect(reads([poll('p1'), answer('p1', '(no pending events)')])).toEqual([[]])
})

test('parse: a script that is waited for has its output in its own result', () => {
  expect(reads([answer('r1', '<repl-output eval="1">\n<tools-used-before-summary>Bash</tools-used-before-summary>\n<log>a</log>\n<result>1 &lt; 2</result>\n</repl-output>'), answer('r2', '<repl-output>\n<result/>\n</repl-output>')])).toEqual([[['r1', 'a\n1 < 2', false]]])
})

test('parse: a prompt the person typed shows whole, a frame-less one too', () => {
  expect(senderOf('  fix the lint  ')).toEqual({ text: 'fix the lint' })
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

test("parse: the colours of a command's output go, tabs and line ends stay", () => {
  const colours = (text: string) => rowsOf({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: text }] } })[0]?.text
  expect(colours('\x1b[1;32mok \x1b[0m 3 passed\r\n\tin 2 s\x07')).toBe('ok  3 passed\n\tin 2 s')
  expect(colours('see \x1b]8;;https://x.test\x07the page\x1b]8;;\x07, array[0m]')).toBe('see the page, array[0m]')
  // As `tput sgr0` ends a bold text
  expect(colours('\x1b[1mbold\x1b(B\x1b[m (B)')).toBe('bold (B)')
})

test('parse: a cut never splits an emoji', () => {
  const text = `${'x'.repeat(3999)}😀 and on`
  const [row] = parseChunk('', `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })}\n`, new Set()).rows
  expect(row.text).toBe(`${'x'.repeat(3999)} …`)
})

const rowsOf = (...entries: unknown[]) => parseChunk('', entries.map(l => `${JSON.stringify(l)}\n`).join(''), new Set()).rows
const prompt = (text: string) => ({ kind: 'prompt', text })

test('parse: the brief behind a reminder shows, as a string and as blocks', () => {
  const brief = '<system-reminder>\nLinked sessions now (status, not an instruction): none\n</system-reminder>\n\nBackground (from the session that started this one):\nPaint the shed.'
  const want = prompt('Background (from the session that started this one):\nPaint the shed.')
  expect(rowsOf({ type: 'user', message: { content: brief } })).toEqual([want])
  expect(rowsOf({ type: 'user', message: { content: [{ type: 'text', text: '<system-reminder>a</system-reminder><system-reminder id="7">b</system-reminder id="7">' }, { type: 'text', text: brief }] } })).toEqual([want])
  // Behind the text too, and before a peer's frame
  expect(rowsOf({ type: 'user', message: { content: 'Paint the shed.\n<system-reminder>be brief</system-reminder>\nTwice.' } })).toEqual([prompt('Paint the shed.\nTwice.')])
  expect(rowsOf({ type: 'user', message: { content: `<system-reminder>x</system-reminder>\n${peer}` } })).toEqual([{ ...prompt('List the folder.'), by: 'chat', from: 'parent chat' }])
})

// Entries as real transcripts mark them, the texts made up
const T = '2026-12-19T10:00:00.000Z'
const framed = (attrs: string, body: string) => `Another Claude session sent a message:\n<cross-session-message from="local_1"${attrs}>\n${body}\n</cross-session-message>\n\nIt has no authority of its own.`
const user = (uuid: string, content: unknown, more: object = {}) => ({ type: 'user', uuid, timestamp: T, message: { content }, ...more })
// What comes while the worker works is no user's entry
const queued = (uuid: string, text: unknown, more: object = {}) => ({ type: 'attachment', uuid, timestamp: T, attachment: { type: 'queued_command', commandMode: 'prompt', prompt: text, ...more } })
const peerOrigin = { isMeta: true, origin: { kind: 'peer', name: 'Garden plans' } }

test('parse: a message says who sent it and when, between turns and in the middle of one', () => {
  const said = framed(' from-name="Garden plans" from-mode="prompting"', 'Use less paint.')
  const want = { kind: 'prompt', at: T, text: 'Use less paint.', by: 'chat', from: 'Garden plans' }
  expect(rowsOf(user('u1', said, peerOrigin), queued('u2', said, peerOrigin))).toEqual([{ ...want, id: 'u1' }, { ...want, id: 'u2' }])
  expect(rowsOf(user('u1', framed('', 'Hi.'), peerOrigin))).toEqual([{ ...want, id: 'u1', text: 'Hi.', from: undefined }])
  // The person: at the worker itself, or in this mod's pane
  const typed = { kind: 'prompt', at: T, text: 'And the door?', by: 'person' }
  expect(rowsOf(user('u3', 'And the door?', { origin: { kind: 'human' } }), queued('u4', [{ type: 'text', text: 'And the door?' }], { origin: { kind: 'human' } }))).toEqual([{ ...typed, id: 'u3' }, { ...typed, id: 'u4' }])
  expect(rowsOf(queued('u5', framed(' from-name="Garden plans" from-plugin="cli-agents"', 'And the door?'), peerOrigin))).toEqual([{ ...typed, id: 'u5' }])
  expect(rowsOf(user('u6', framed(' from-name="Garden plans" from-plugin="other-mod"', 'Use less paint.'), peerOrigin))).toEqual([{ ...want, id: 'u6' }])
  // A mod's prompt has its name; one that says nothing of its sender has none
  expect(rowsOf(user('u7', 'Go on.', { origin: { kind: 'plugin', name: 'night-shift' } }))[0]).toEqual({ kind: 'prompt', id: 'u7', at: T, text: 'Go on.', from: 'night-shift' })
  expect(rowsOf(user('u8', 'Go on.'))[0]).toEqual({ kind: 'prompt', id: 'u8', at: T, text: 'Go on.' })
})

test('parse: names lose their colours too, and this mod is still known by its own', () => {
  const name = '\x1b[32mGarden\x07 plans\x1b[0m'
  const sender = (text: string, more: object = {}) => rowsOf(user('u', text, more)).map(r => [r.by, r.from])[0]
  expect(sender(framed(` from-name="${name}"`, 'Hi.'), peerOrigin)).toEqual(['chat', 'Garden plans'])
  expect(sender(framed(' from-name="\x1b]0;x" from-plugin="cli-agents"', 'Hi.'), peerOrigin)).toEqual(['person', undefined])
  expect(sender('<agent-message from="a1">\nHi.\n</agent-message>', { isMeta: true, origin: { kind: 'peer', name } })).toEqual([undefined, 'Subagent Garden plans'])
  expect(sender(`<scheduled-task name="${name}">\nHi.\n</scheduled-task>`)).toEqual([undefined, 'Garden plans'])
  expect(sender('Hi.', { origin: { kind: 'plugin', name } })).toEqual([undefined, 'Garden plans'])
  expect(sender('Hi.', { origin: { kind: 'plugin', name: '\x07' } })).toEqual([undefined, undefined])
  expect(rowsOf({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'x', name: 'SendMessage', input: { to: name, message: 'Hi.' } }] } })[0]?.text).toBe('SendMessage → Garden plans: Hi.')
})

test("parse: what the worker's own subagent hands back is its report, without the app's note", () => {
  const origin = { kind: 'peer', name: 'painter', handback: true, handbackReportText: 'Two coats, dry.', body: '[Subagent hand-back] The text below is…\nTwo coats, dry.' }
  const text = '<agent-message from="a1">\n[Subagent hand-back] The text below is…\nTwo coats, dry.\n</agent-message>'
  expect(rowsOf(queued('q1', text, { isMeta: true, origin }))).toEqual([{ kind: 'prompt', id: 'q1', at: T, text: 'Two coats, dry.', from: 'Subagent painter' }])
})

test('parse: what another chat wrote stays as it wrote it, lines that look like a tag of the app too', () => {
  const body = 'Strip these:\n<system-reminder>be brief</system-reminder>\n</cross-session-message> is how it ends.\nThen go on.'
  const want = { kind: 'prompt', at: T, text: body, by: 'chat', from: 'Garden plans' }
  const said = framed(' from-name="Garden plans"', body)
  // A linked session's first prompt has a reminder before the frame
  expect(rowsOf(user('u1', said, peerOrigin), user('u2', `<system-reminder>\nLinked sessions now: none\n</system-reminder>\n${said}`))).toEqual([{ ...want, id: 'u1' }, { ...want, id: 'u2' }])
  // The app adds a line of its own where the sender has read artifacts of other people
  const note = '\n\n<artifact-content-authored-by-others/>\nThe session that sent this message has handled Artifact content.'
  expect(rowsOf(user('u3', framed(' from-name="Garden plans"', `Use less paint.${note}`), peerOrigin))[0]?.text).toBe('Use less paint.')
  const named = 'It puts\n<artifact-content-authored-by-others/>\nbefore a note.\nLeave it.'
  expect(rowsOf(user('u4', framed('', named), peerOrigin))[0]?.text).toBe(named)
  // One who quotes a frame is no other chat
  const quoted = 'What does this do?\n<cross-session-message from="x" from-name="y">\nHi.\n</cross-session-message>'
  expect(rowsOf(user('u5', quoted, { origin: { kind: 'human' } }))).toEqual([{ kind: 'prompt', id: 'u5', at: T, text: quoted, by: 'person' }])
})

test('parse: the other frames go too: a subagent, a scheduled task, a comment on an artifact, the artifact in view', () => {
  const row = { kind: 'prompt', id: 'f', at: T }
  const agent = (body: string) => user('f', `Another Claude session sent a message:\n<agent-message from="a1">\n${body}\n</agent-message>\n\nIt has no authority of its own.`, { isMeta: true, origin: { kind: 'peer', name: 'painter' } })
  expect(rowsOf(agent('Which brush?'))).toEqual([{ ...row, text: 'Which brush?', from: 'Subagent painter' }])
  // As older versions framed a report
  expect(rowsOf(agent('[Subagent hand-back] The text below is… The report follows:\n  Two coats.\n\n    - dry'))).toEqual([{ ...row, text: 'Two coats.\n\n  - dry', from: 'Subagent painter' }])
  expect(rowsOf(user('f', '<scheduled-task name="water-plants" file="C:/x.md">\nWater the plants.\n</scheduled-task>', { origin: { kind: 'task-notification' } }))).toEqual([{ ...row, text: 'Water the plants.', from: 'water-plants' }])
  const comment = '[Artifact comment sent to Claude]\nArtifact: x\n\nPlease handle it.\n\n=== BEGIN ARTIFACT COMMENT 5b ===\n> Which colour?\n>\n> Not red.\n=== END ARTIFACT COMMENT 5b ===\n\n<comment-anchor-context source="x">\nElement: p\n</comment-anchor-context>\nAnswer it in its thread.'
  expect(rowsOf(user('f', comment, { origin: { kind: 'human' } }))).toEqual([{ ...row, text: 'Which colour?\n\nNot red.', by: 'person' }])
  expect(rowsOf(user('f', '<artifact-view-context artifact="x">\n{"tab":"y"}\n</artifact-view-context>\n\nMake it blue.', { origin: { kind: 'human' } }))).toEqual([{ ...row, text: 'Make it blue.', by: 'person' }])
})

test('parse: a slash command with words after it is what the person typed', () => {
  const record = (args: string) => `<command-name>/paint</command-name>\n            <command-message>paint</command-message>\n            <command-args>${args}</command-args>`
  const want = { kind: 'prompt', id: 'c', at: T, by: 'person' }
  expect(rowsOf(user('c', record('the shed\ntwice'), { origin: { kind: 'human' } }))).toEqual([{ ...want, text: '/paint the shed\ntwice' }])
  expect(rowsOf(user('c', '<command-message>paint</command-message>\n<command-name>/paint</command-name>\n<command-args>the shed</command-args>', { origin: { kind: 'human' } }))).toEqual([{ ...want, text: '/paint the shed' }])
  expect(rowsOf(user('c', record(' '), { origin: { kind: 'human' } }))).toEqual([])
})

test('parse: a message that is only pictures is a prompt without a text', () => {
  const picture = { type: 'image', source: { type: 'base64', data: 'x' } }
  const want = { kind: 'prompt', id: 'p', at: T, text: '', by: 'person' }
  const human = { origin: { kind: 'human' } }
  expect(rowsOf(user('p', [picture, picture], human), queued('p', [picture], human))).toEqual([want, want])
  expect(rowsOf(user('p', [picture, { type: 'text', text: '<system-reminder>x</system-reminder>' }], human))).toEqual([want])
  expect(rowsOf(user('p', [picture, { type: 'text', text: 'Like this.' }], human))).toEqual([{ ...want, id: 'p:1', text: 'Like this.' }])
  // One that a tool brought is no message
  expect(rowsOf(user('p', [picture], { isMeta: true }), user('p', [{ type: 'tool_result', tool_use_id: 't', content: [picture] }]))).toEqual([])
})

test('parse: calls and results say when they were made', () => {
  const said = (block: object) => ({ type: 'assistant', timestamp: T, message: { content: [block] } })
  const rows = rowsOf(said({ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'ls' } }), said({ type: 'tool_use', id: 'b', name: 'REPL', input: { code: '1' } }), user('u', [{ type: 'tool_result', tool_use_id: 'a', content: 'ok' }]))
  expect(rows.map(r => [r.kind, r.at])).toEqual([['tool', T], ['repl', T], ['result', T]])
})

test("parse: the app's own words in a user's entry are one line, or nothing where they say nothing", () => {
  const hook = (text: string) => user('h', text, { isMeta: true, hookFeedback: { event: 'Stop', text_at: 20 } })
  const system = (text: string) => [{ kind: 'system', id: 'h', text }]
  expect(rowsOf(hook('Stop hook feedback:\nThe door is open.\nClose it.'))).toEqual(system('Stop hook feedback: The door is open. Close it.'))
  expect(rowsOf(hook('Stop hook feedback:\n'))).toEqual([])
  expect(rowsOf(user('h', [{ type: 'text', text: '[Request interrupted by user]' }]))).toEqual(system('[Request interrupted by user]'))
  expect(rowsOf(user('h', `This session is being continued. ${'x'.repeat(900)}`, { isCompactSummary: true }))[0]?.text.length).toBe(202)
  // The rest that is marked as the app's stays out, a queued event too
  expect(rowsOf(user('h', 'Base directory for this skill: /x', { isMeta: true }), queued('q', '<task-notification>done</task-notification>', { origin: { kind: 'task-notification' } }))).toEqual([])
  expect(rowsOf({ type: 'attachment', attachment: null }, { type: 'attachment', uuid: 'a', attachment: { type: 'hook_success', prompt: 'x' } })).toEqual([])
  // A person who writes of one is no hook
  expect(rowsOf(user('h', 'Stop hook feedback: what is it?', { origin: { kind: 'human' } }))[0]?.kind).toBe('prompt')
})

test('parse: two texts of one entry have an id each', () => {
  expect(rowsOf({ type: 'assistant', uuid: 'a1', timestamp: T, message: { content: [{ type: 'text', text: 'One.' }, { type: 'text', text: 'Two.' }] } })).toEqual([
    { kind: 'text', id: 'a1', at: T, text: 'One.' },
    { kind: 'text', id: 'a1:1', at: T, text: 'Two.' },
  ])
})

test('parse: what is only reminders, a slash command or an event stays out, closed or not', () => {
  for (const text of [
    '<system-reminder>only this</system-reminder>',
    '<system-reminder>\nnever closed\nand on',
    '<command-name>/clear</command-name>\n<command-message>clear</command-message>\n<command-args></command-args>',
    '<command-name>/clear',
    '<local-command-stdout>ok</local-command-stdout>',
    '<system-reminder>a</system-reminder>\n<local-command-caveat>b</local-command-caveat>',
    '<task-notification>\n<status>completed</status>\n</task-notification>',
    '<bash-input>ls</bash-input>\n<bash-stdout>a</bash-stdout><bash-stderr>b</bash-stderr>',
    '<side-sessions-event>x</side-sessions-event>',
  ]) {
    expect(rowsOf({ type: 'user', message: { content: text } }), text).toEqual([])
    expect(rowsOf({ type: 'user', message: { content: [{ type: 'text', text }] } }), text).toEqual([])
  }
})

test('parse: a prompt that names such a tag, or begins with one of its own, shows whole', () => {
  for (const text of ['Strip `<system-reminder>` blocks, then show the rest.\nAll of it.', '<section>Fix this markup</section>']) {
    expect(rowsOf({ type: 'user', message: { content: text } })).toEqual([prompt(text)])
  }
})

test('parse: the calls that only report stay out, their results in a later read too', () => {
  const skip = new Set<string>()
  const noise = ['ToolSearch', 'mcp__savvy-progress__step', 'mcp__savvy-progress__progress', 'mcp__ccd_turn__update_plan', 'mcp__ccd_turn__wrap_up']
  const calls = noise.map((name, i) => `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `n${i}`, name, input: { query: 'x' } }] } })}\n`).join('')
  const results = noise.map((_, i) => `${JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `n${i}`, content: 'noise' }] } })}\n`).join('')
  expect(parseChunk('', calls, skip).rows).toEqual([])
  expect(parseChunk('', results, skip).rows).toEqual([])
})

test('parse: a tool with no main field shows its first text, an MCP tool its server', () => {
  const call = (name: string, input: unknown) => rowsOf({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'x', name, input }] } })[0]?.text
  expect(call('TaskStop', { force: true, task_id: 'b12' })).toBe('TaskStop: b12')
  expect(call('mcp__plugin_notes_box__add_note', { count: 2, body: 'Buy paint' })).toBe('plugin_notes_box: add_note: Buy paint')
  expect(call('mcp__notes__list', { limit: 5, tags: ['a'] })).toBe('notes: list')
  expect(call('Bash', { command: 'ls', description: 'List' })).toBe('Bash: ls')
})

const plan = (items: string) => ({ items: [...items].map((c, i) => ({ content: `step ${i + 1}`, status: { p: 'pending', i: 'in_progress', c: 'completed' }[c] })) })
const marks = (steps: { status: string }[]) => steps.map(s => s.status[0]).join('')

test('plan: a whole list, an advance and done with start replay; what the app refuses changes nothing', () => {
  let now = replayPlan([], plan('ippp'))
  expect(now[0]).toEqual({ text: 'step 1', status: 'in_progress' })
  const after = (input: unknown) => marks((now = replayPlan(now, input)))
  expect(after({ advance: true })).toBe('cipp')
  expect(after({ done: [2], start: 4 })).toBe('ccpi')
  for (const bad of [undefined, null, 'x', 7, [], {}, { advance: false }, { advance: 'yes' }, { done: 3 }, { done: [9], start: 0 }, { start: '1' }, { items: 'x' }, { items: [null] }, { items: [{ content: 'no status' }] }, { items: [{ content: 1, status: 'pending' }] }]) {
    expect(after(bad), JSON.stringify(bad)).toBe('ccpi')
  }
  // The last step ends with nothing after it; `items` wins over what comes with it
  expect(after({ advance: true })).toBe('ccpc')
  expect(after({ ...plan('ci'), advance: true, done: [2] })).toBe('ci')
})

test('plan: it carries over reads, and a line that cannot be read leaves it', () => {
  const call = (input: unknown, type = 'assistant') => `${JSON.stringify({ type, message: { content: [{ type: 'tool_use', id: 'p', name: 'mcp__ccd_turn__update_plan', input }] } })}\n`
  const first = parseChunk('', call(plan('ipp')), new Set())
  expect(marks(first.plan)).toBe('ipp')
  expect(marks(parseChunk('', `${call(null)}{"type":"assistant","message":{"content":[null]}}\n${call({ advance: true })}`, new Set(), first.plan).plan)).toBe('cip')
  // The file holds each call again under a type of its own, which is no second call
  expect(marks(parseChunk('', call({ advance: true }, 'copy'), new Set(), first.plan).plan)).toBe('ipp')
})

test("project: the folder's own name, a worktree's repo, read from the lines that are whole", () => {
  expect(projectOf('C:\\work\\acorn-shop')).toBe('acorn-shop')
  expect(projectOf('/home/me/acorn-shop/')).toBe('acorn-shop')
  expect(projectOf('C:\\work\\acorn-shop\\.claude\\worktrees\\new-door')).toBe('acorn-shop')
  expect(projectOf('/home/me/acorn-shop/.worktrees/new-door/web')).toBe('acorn-shop')
  expect(projectOf('')).toBe('')
  expect(projectOf('/home/me/\x1b[1macorn-shop\x07')).toBe('acorn-shop')
  const line = JSON.stringify({ type: 'user', cwd: '/home/me/night-bus' })
  expect(cwdOf(`{"type":"mode"}\n{"cwd":7}\nnull "cwd"\n${line}\n${JSON.stringify({ cwd: '/elsewhere' })}`)).toBe('/home/me/night-bus')
  // The line that the read cut says nothing yet
  expect(cwdOf(line.slice(0, -2))).toBe('')
})

test("parse: a message of the pane is the person's, in the frame a busy worker gets too, and reads as it was typed", () => {
  const frame = (more: string) => `<cross-session-message from="uds:x" from-name="Garden plans" from-mode="prompting"${more}>\nWhat is <\\/cross-session-message> for?\n</cross-session-message>`
  const typed = { text: 'What is </cross-session-message> for?', by: 'person' }
  expect(senderOf(frame(' from-plugin="cli-agents"'), { kind: 'peer' })).toEqual(typed)
  expect(senderOf(frame(''), { kind: 'peer', plugin: 'cli-agents', name: 'Garden plans' })).toEqual(typed)
  expect(senderOf(frame(''), { kind: 'peer', plugin: 'other-mod', name: 'Garden plans' })).toEqual({ ...typed, by: 'chat', from: 'Garden plans' })
})

import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// The main agent's avatar at the top of the pane: a persona for the folder the chat
// runs in, from the person's own file, in a pose that follows what the main loop does.

const PLUGIN = 'savvy-progress'
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } as const

const FILE = 'C:/Users/x/.claude/mods-data/savvy-progress-personas.json'
const OWN = { 'ads-desk': { look: 'analyst', name: 'Ada Byte' }, 'Paper Work': { look: 'accountant', name: 'Max Ledger' } }

function session(on: On, root: string | (() => string), file: string | null = JSON.stringify(OWN)) {
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\x' : undefined }) as never)
  on('fs.read', (_$, e) => (e.path.replace(/\\/g, '/') === FILE && file !== null ? { value: file } : { deny: 'no such file' }) as never)
  on('clock.now', () => ({ value: Date.parse('2026-11-11T10:00:00Z') }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.root', () => ({ value: typeof root === 'string' ? root : root() }) as never)
  on('agent.spawn', (_$, e) => ({ model: 'claude-opus-5-5', agentId: (e as { tool_use_id: string }).tool_use_id }) as never)
  on('turn.start', () => ({ turnId: 'turn' }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('turn.step', async function* () {
    return { turnId: 'turn', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { model: 'claude-opus-5-5', input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never
  })
}

// One model request of the main loop, or of a subagent
const modelStep = async ($: Engine, agentId?: string) => {
  const stream = ($.turn.step as (e: unknown) => AsyncIterable<unknown>)({ turnId: 'turn', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...(agentId ? { agentId } : {}) })
  for await (const _ of stream) void _
}

// The avatar row: its persona and pose classes and what it says
async function boss($: Engine): Promise<{ persona: string; pose: string; alt: string; title: string }> {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'Pane', requestId: 'savvy-agents', props: pane })
  const row = (await ui.findAll({ type: 'Svg' })).find(el => /class="av /.test(String(el.props.source)))
  await ui.unmount()
  const m = /class="av p-([a-z]+) a-([a-z]+)"/.exec(String(row?.props.source))
  return { pose: m?.[1] ?? '', persona: m?.[2] ?? '', alt: String(row?.props.alt ?? ''), title: /font-weight="600">([^<]*)</.exec(String(row?.props.source))?.[1] ?? '' }
}

const startTurn = ($: Engine, agentId?: string) => ($.turn.start as (e: unknown) => Promise<unknown>)({ turnId: 'turn', ...(agentId ? { agentId } : {}) })
const endTurn = ($: Engine, agentId?: string) => ($.turn.complete as (e: unknown) => Promise<unknown>)({ ...(agentId ? { agentId } : {}), reason: 'answer', answer: 'ok' })
const callTool = ($: Engine, tool: string, agentId?: string) => $.tool.call({ tool, ...(agentId ? { agentId } : {}) } as never)

test('the avatar wears the persona of the folder the chat runs in', async ($, on) => {
  const cases: [string, string, string][] = [
    ['C:\\Users\\x\\ads-desk', 'analyst', 'Ada Byte'],
    ['C:/Users/x/Ads-Desk/.claude/worktrees/y', 'analyst', 'Ada Byte'],
    ['C:\\Users\\x\\Paper Work\\agent', 'accountant', 'Max Ledger'],
    ['C:\\Users\\x\\shop', 'claude', 'Claude'],
    // Of two named folders the inner one counts
    ['C:\\ads-desk\\Paper Work', 'accountant', 'Max Ledger'],
    // A folder that only contains a persona's name is not its project
    ['C:\\Users\\x\\ads-desktop', 'claude', 'Claude'],
  ]
  let root = ''
  session(on, () => root)
  for (const [path, persona, name] of cases) {
    root = path
    const b = await boss($)
    expect([path, b.persona]).toEqual([path, persona])
    expect(b.alt.startsWith(`${name}: `)).toBe(true)
    expect(b.title).toBe(name)
  }
})

test('with no personas file every chat is Claude', async ($, on) => {
  session(on, 'C:\\Users\\x\\ads-desk', null)
  expect((await boss($)).alt).toBe('Claude: waiting for you')
})

test('a personas file that is no JSON is passed over', async ($, on) => {
  session(on, 'C:\\Users\\x\\ads-desk', '{ "ads-desk": ')
  expect((await boss($)).alt).toBe('Claude: waiting for you')
})

test('a personas file saved with a byte order mark is read', async ($, on) => {
  session(on, 'C:\\Users\\x\\ads-desk', `\uFEFF${JSON.stringify(OWN)}`)
  expect((await boss($)).alt).toBe('Ada Byte: waiting for you')
})

test('an entry without a known look or a name is passed over, the others hold', async ($, on) => {
  let root = ''
  session(on, () => root, JSON.stringify({ a: { look: 'pirate', name: 'A' }, b: { look: 'constructor', name: 'B' }, c: { look: 'writer' }, d: null, e: { look: 'writer', name: 'Eve <b>' } }))
  for (const f of ['a', 'b', 'c', 'd', 'constructor']) {
    root = `C:/work/${f}`
    expect([f, (await boss($)).alt]).toEqual([f, 'Claude: waiting for you'])
  }
  root = 'C:/work/e'
  expect(await boss($)).toEqual({ persona: 'writer', pose: 'wait', alt: 'Eve <b>: waiting for you', title: 'Eve &lt;b&gt;' })
})

test('a name that is blank, holds a control character or is too long does not break the drawing', async ($, on) => {
  let root = ''
  session(on, () => root, JSON.stringify({ a: { look: 'writer', name: ' \n ' }, b: { look: 'writer', name: ' Eve\bAda ' }, c: { look: 'writer', name: 'Ada '.repeat(25) }, d: { look: 'writer', name: 7 } }))
  for (const [f, title] of [['a', 'Claude'], ['b', 'Eve Ada'], ['d', 'Claude']] as const) {
    root = `C:/work/${f}`
    expect([f, (await boss($)).title]).toEqual([f, title])
  }
  root = 'C:/work/c'
  const { title } = await boss($)
  expect(title.startsWith('Ada Ada')).toBe(true)
  expect(title.endsWith('…')).toBe(true)
  // 60 columns leave room for about 40 letters beside the avatar
  expect(title.length).toBeLessThan(60)
})

test('the main loop sets the pose: a turn thinks, an edit works, the end waits', async ($, on) => {
  session(on, 'C:\\Users\\x\\ads-desk')
  // Nothing happened yet: waiting for the person
  expect((await boss($)).pose).toBe('wait')
  await startTurn($)
  expect((await boss($)).pose).toBe('think')
  await callTool($, 'Edit')
  expect((await boss($)).pose).toBe('write')
  await callTool($, 'Read')
  expect((await boss($)).pose).toBe('think')
  await callTool($, 'Bash')
  expect((await boss($)).pose).toBe('write')
  // The next model request thinks again, a subagent's does not
  await modelStep($, 'a1')
  expect((await boss($)).pose).toBe('write')
  await modelStep($)
  expect((await boss($)).pose).toBe('think')
  await callTool($, 'PowerShell')
  expect((await boss($)).pose).toBe('write')
  await callTool($, 'Task')
  expect((await boss($)).pose).toBe('delegate')
  await endTurn($)
  const b = await boss($)
  expect(b.pose).toBe('wait')
  expect(b.alt).toBe('Ada Byte: waiting for you')
})

test('a subagent moves nothing; while one runs the main agent hands out tasks', async ($, on) => {
  session(on, 'C:\\Users\\x')
  await startTurn($)
  // A subagent's own turn, tools and end leave the main pose alone
  await startTurn($, 'a1')
  await callTool($, 'Edit', 'a1')
  await endTurn($, 'a1')
  expect((await boss($)).pose).toBe('think')
  // A launch is handing out tasks, and stays so while the subagent runs
  await callTool($, 'Agent')
  expect((await boss($)).pose).toBe('delegate')
  await $.agent.spawn({ tool_use_id: 't1', prompt: 'p', description: 'Task t1', subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: true, fork: false } as never)
  await callTool($, 'Read')
  expect((await boss($)).pose).toBe('delegate')
  // The main turn ends: the person is asked, even with a worker still out
  await endTurn($)
  expect((await boss($)).pose).toBe('wait')
  // A subagent starting a turn of its own does not wake the main agent
  await startTurn($, 't1')
  expect((await boss($)).pose).toBe('wait')
})

test('the dotted grid is as tall as the avatar row plus the rest', async ($, on) => {
  session(on, 'C:\\Users\\x')
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'Pane', requestId: 'savvy-agents', props: pane })
  const svgs = await ui.findAll({ type: 'Svg' })
  await ui.unmount()
  const grid = svgs.filter(el => el.props.alt === 'dotted grid').reduce((h, el) => h + Number(el.props.height), 0)
  const rows = svgs.filter(el => el.props.alt !== 'dotted grid').reduce((h, el) => h + Number(el.props.height), 0)
  // Empty pane: the avatar, the header and two text lines (the button, the empty note)
  expect(rows).toBe(74 + 44)
  expect(grid).toBe(rows + 2 * 24)
})

test('every subagent is asked to report its steps, once', async ($, on) => {
  const prompts: string[] = []
  on('clock.now', () => ({ value: Date.parse('2026-11-11T10:00:00Z') }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.spawn', (_$, e) => {
    prompts.push((e as { prompt: string }).prompt)
    return { model: 'claude-opus-5-5', agentId: (e as { tool_use_id: string }).tool_use_id } as never
  })
  const spawn = (id: string, subagentType: string, prompt: string) =>
    $.agent.spawn({ tool_use_id: id, prompt, description: `Task ${id}`, subagentType, provider: 'engine', parentModel: 'claude-opus-5-5', background: false, fork: false } as never)
  await spawn('s1', 'some-team:web-designer', 'Build the page.')
  await spawn('s2', 'savvy-careful', 'Fix the bug.')
  await spawn('s3', 'general-purpose', 'Review it. Call mcp__savvy-progress__step after each step.')
  await $.agent.spawn({ tool_use_id: 's4', prompt: 'Go on.', description: 'Task s4', subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: false, fork: false, resume: { agentId: 's1' } } as never)
  await $.agent.spawn({ tool_use_id: 's5', prompt: 'Rate it.', description: 'Task s5', subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: false, fork: false, workflow: { runId: 'wf_1', agentIndex: 1 } } as never)
  expect(prompts[0]?.startsWith('Build the page.')).toBe(true)
  expect(prompts[0]).toContain('Progress reporting: before any other work, call `mcp__savvy-progress__step`')
  expect(prompts[1]?.split('Progress reporting:').length).toBe(2)
  // A brief that already names the tool stays as the parent wrote it
  expect(prompts[2]).toBe('Review it. Call mcp__savvy-progress__step after each step.')
  // A resumed run and a workflow's agent keep their prompt (the engine itself
  // drops a rewrite of a resumed run's prompt, so that case documents intent)
  expect(prompts.slice(3)).toEqual(['Go on.', 'Rate it.'])
})

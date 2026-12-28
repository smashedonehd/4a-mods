import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

// A CLI worker (`claude -p` started from the parent's shell) runs in a process of
// its own: it reports into the shared store, and the parent's tick draws the row.

const PLUGIN = 'savvy-progress'
const PROGRESS = 'mcp__savvy-progress__progress'
const STEP = 'mcp__savvy-progress__step'
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as const
const T0 = Date.parse('2026-12-17T10:00:00Z')
const start = { cwd: '.', surface: null, isInteractive: false }

// The store sessions share, kept here so the test can look into it
function session(on: On, id: string, env: Record<string, string>, entries: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: T0 })
  const store = new Map(Object.entries(entries))
  on('store.get', (_$, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_$, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } } as never
  })
  on('store.delete', (_$, e) => {
    store.delete(e.key)
    return { value: {} } as never
  })
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  return { ...host(on, id, env), clock, store }
}

function host(on: On, id: string, env: Record<string, string>) {
  on('tool.register', () => ({ value: {} }) as never)
  on('command.register', () => ({ value: {} }) as never)
  mock.env(on, env)
  const set: Record<string, string | undefined> = {}
  on('env.set', (_$, e) => {
    set[e.name] = e.value
    return { value: {} } as never
  })
  on('session.id', () => ({ value: id }) as never)
  on('session.model', () => ({ value: 'claude-haiku-5-5' }) as never)
  on('session.start', () => ({ cwd: '.' }) as never)
  on('session.end', () => ({ sessionId: id }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  // What each model request reports, for a test to change
  const usage = { model: 'claude-haiku-5-5', input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
  on('turn.step', async function* () {
    return { turnId: 'turn', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { ...usage } } as never
  })
  on('turn.complete', () => ({ text: '' }) as never)
  return { set, usage }
}

test('cli: a parent tells what it starts its id', async ($, on) => {
  const { set } = session(on, 'P', {})
  await $.session.start(start as never)
  expect(set.SAVVY_PROGRESS_PARENT).toBe('P')
  // Its own step call is still not a worker's
  expect(await $.tool.call({ tool: STEP, done: 1 } as never)).toMatchObject({ result: 'ignored: only subagents report steps' })
})

test('cli: a worker reports its task and steps into the store under its parent', async ($, on) => {
  const { set, store } = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P', SAVVY_PROGRESS_TASK: 'Build the import' })
  await $.session.start(start as never)
  // The parent's id stays for what the worker starts; its task does not
  expect(set.SAVVY_PROGRESS_PARENT).toBeUndefined()
  expect('SAVVY_PROGRESS_TASK' in set && set.SAVVY_PROGRESS_TASK === undefined).toBe(true)
  expect(await $.tool.call({ tool: STEP, done: 2, total: 5, note: 'tests' } as never)).toMatchObject({ result: 'ok' })
  expect(store.get('cli/P/W')).toMatchObject({ title: 'Build the import', status: 'running', stepDone: 2, stepTotal: 5, stepNote: 'tests' })
  await $.session.end({ reason: 'other', sessionId: 'W' } as never)
  expect(store.get('cli/P/W')).toMatchObject({ status: 'done' })
})

test('cli: a worker adds up what its requests cost, each priced by its own prompt length', async ($, on) => {
  const { store, usage } = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P', SAVVY_PROGRESS_TASK: 'Build the import' })
  await $.session.start(start as never)
  const request = async (input_tokens: number) => {
    Object.assign(usage, { input_tokens, output_tokens: 1000, cache_read_input_tokens: 70_000, cache_creation_input_tokens: 10_000, ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 10_000 })
    for await (const _ of $.turn.step({ turnId: 'turn', index: 0, model: 'claude-haiku-5-5', messageCount: 1 } as never)) void _
    return Math.round((store.get('cli/P/W') as { costUsd: number }).costUsd * 1e9)
  }
  // Haiku 5.5 with a prompt of 100,000 tokens, in billionths of a dollar:
  // 20,000 × 100 + 1,000 × 500 + 70,000 × 10 + 10,000 × 200
  expect(await request(20_000)).toBe(5_200_000)
  // One token more pays the long-prompt prices, on top of the first request:
  // 20,001 × 500 + 1,000 × 2,500 + 70,000 × 50 + 10,000 × 1,000
  expect(await request(20_001)).toBe(5_200_000 + 26_000_500)
})

test('cli: a worker with no task shows only once it reports a step, titled by it', async ($, on) => {
  const { store } = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P' })
  await $.session.start(start as never)
  expect(store.get('cli/P/W')).toBeUndefined()
  await $.tool.call({ tool: STEP, done: 0, total: 3, task: 'Review branch' } as never)
  expect(store.get('cli/P/W')).toMatchObject({ title: 'Review branch', stepTotal: 3 })
})

test('cli: the parent draws a worker row with its plan tier and steps, and drops the key once done', async ($, on) => {
  const record = { title: 'Build the import', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 1000, tokens: 5000, costUsd: 0.31, steps: 3, stepDone: 2, stepTotal: 5, stepNote: 'tests' }
  const { clock, store } = session(on, 'P', {}, { 'cli/P/W': record, 'cli/Q/X': { ...record, title: 'Someone else' } })
  await $.session.start(start as never)
  await $.tool.call({ tool: PROGRESS, title: 'Import', total: 1, phase: 'delegate', tasks: [{ title: 'Build the import', tier: 'careful' }] } as never)
  // With no worker seen yet the parent looks every fifth second
  await clock.advance(5000)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Build the import/ })).toBeDefined()
  expect(await ui.find({ text: /2\/5/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /≈\$0\.31 \d/ })).toBeDefined()
  // Another session's worker is not this one's
  expect(await ui.find({ text: /Someone else/ })).toBeUndefined()
  await ui.unmount()

  store.set('cli/P/W', { ...record, status: 'done', stepDone: 5, at: T0 + 1500 })
  await clock.advance(1000)
  expect(store.get('cli/P/W')).toBeUndefined()
  expect(store.get('cli/Q/X')).toBeDefined()
})

test('cli: a worker row has a Transcript button that names the worker for the cli-agents mod', async ($, on) => {
  const record = { title: 'Build the import', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 }
  const { clock } = session(on, 'P', {}, { 'cli/P/W': record })
  const written: unknown[] = []
  on('state.set', async (_$, e, next) => {
    if ((e as { key: string }).key === 'cliView') written.push((e as { value: unknown }).value)
    return next(e)
  })
  await $.session.start(start as never)
  await clock.advance(5000)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: PLUGIN, surface, component: 'Pane', requestId: 'savvy-agents', props: pane })
    expect(await ui.find({ key: 'transcript-cli:W' })).toBeDefined()
    await ui.unmount()
  }
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  await ui.press({ key: 'transcript-cli:W' })
  expect(written).toEqual([expect.objectContaining({ id: 'W' })])
  await ui.unmount()
})

test('cli: a subagent row has no Transcript button', async ($, on) => {
  session(on, 'P', {})
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 't1' }) as never)
  await $.session.start(start as never)
  await $.agent.spawn({ tool_use_id: 't1', prompt: 'p', description: 'Plain subagent', subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: true, fork: false } as never)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Plain subagent/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', text: /Transcript/ })).toBeUndefined()
  await ui.unmount()
})

test('cli: a worker that went quiet too long shows failed, and comes back when it writes', { timeoutMs: 20_000 }, async ($, on) => {
  const record = { title: 'Stuck one', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 }
  const { clock, store } = session(on, 'P', {}, { 'cli/P/W': record })
  await $.session.start(start as never)
  await clock.advance(31 * 60_000)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Finished · 1/ })).toBeDefined()
  await ui.unmount()
  // The key stays: the worker was only quiet
  expect(store.get('cli/P/W')).toBeDefined()
  store.set('cli/P/W', { ...record, at: clock.now() })
  await clock.advance(1000)
  const again = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await again.find({ text: /Running · 1/ })).toBeDefined()
  expect(await again.find({ text: /Stuck one/ })).toBeDefined()
})

test('cli: a worker that crashed before the chat first read it shows failed beside one at work', async ($, on) => {
  const record = { title: 'At work', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 }
  const { clock } = session(on, 'P', {}, { 'cli/P/X': record, 'cli/P/W': { ...record, title: 'Crashed', at: T0 - 31 * 60_000 } })
  await $.session.start(start as never)
  await clock.advance(5000)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Running · 1/ })).toBeDefined()
  expect(await ui.find({ text: /Finished · 1/ })).toBeDefined()
  await ui.unmount()
})

test('cli: a worker counts its requests from the first, and a -p worker is done at its turn end', async ($, on) => {
  const { store } = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P' })
  await $.session.start(start as never)
  const stream = ($.turn.step as (e: unknown) => AsyncIterable<unknown>)({ turnId: 'turn', index: 0, model: 'claude-haiku-5-5', messageCount: 1 })
  for await (const _ of stream) void _
  // Not shown yet: no title
  expect(store.get('cli/P/W')).toBeUndefined()
  await $.tool.call({ tool: STEP, done: 1, total: 2, task: 'Count me' } as never)
  expect(store.get('cli/P/W')).toMatchObject({ tokens: 150, steps: 1 })
  await ($.turn.complete as (e: unknown) => Promise<unknown>)({ reason: 'answer', answer: 'ok' })
  expect(store.get('cli/P/W')).toMatchObject({ status: 'done' })
})

test('cli: a parent drops records no one wrote for a day', async ($, on) => {
  const old = { title: 'Orphan', model: '', status: 'running', startedAt: 0, at: T0 - 25 * 3_600_000, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 }
  const { store } = session(on, 'P', {}, { 'cli/Gone/W': old, 'cli/Other/X': { ...old, at: T0 } })
  await $.session.start(start as never)
  expect(store.get('cli/Gone/W')).toBeUndefined()
  expect(store.get('cli/Other/X')).toBeDefined()
})

test('cli: a parent reloaded after a /clear goes on under its old id, not as a worker', async ($, on) => {
  const record = { title: 'Before clear', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 }
  const { clock, store } = session(on, 'N', { SAVVY_PROGRESS_PARENT: 'O' }, { 'root/N': { id: 'O', at: T0 }, 'cli/O/W': record })
  await $.session.start(start as never)
  expect(await $.tool.call({ tool: STEP, done: 1 } as never)).toMatchObject({ result: 'ignored: only subagents report steps' })
  expect(store.has('cli/O/N')).toBe(false)
  await clock.advance(5000)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Before clear/ })).toBeDefined()
})

test('cli: a parent started in a new process after a /clear goes on under its old id', async ($, on) => {
  const record = { title: 'Before clear', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 }
  // The variable went with the old process; the store still names the old id
  const { clock, set } = session(on, 'N', {}, { 'root/N': { id: 'O', at: T0 }, 'cli/O/W': record })
  await $.session.start(start as never)
  expect(set.SAVVY_PROGRESS_PARENT).toBe('O')
  await clock.advance(5000)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Before clear/ })).toBeDefined()
})

test('cli: a variable that names another chat makes a cleared session its worker, under its own id', async ($, on) => {
  const { store } = session(on, 'N', { SAVVY_PROGRESS_PARENT: 'P', SAVVY_PROGRESS_TASK: 'Build the import' }, { 'root/N': { id: 'O', at: T0 } })
  await $.session.start(start as never)
  expect([...store.keys()]).toEqual(['root/N', 'cli/P/N'])
})

for (const [name, root] of [['no id', { at: T0 }], ['an empty id', { id: '', at: T0 }], ['a number for an id', { id: 5, at: T0 }]] as const)
  test(`cli: a kept record with ${name} leaves the session its own`, async ($, on) => {
    const { set } = session(on, 'N', {}, { 'root/N': root })
    await $.session.start(start as never)
    expect(set.SAVVY_PROGRESS_PARENT).toBe('N')
  })

test('cli: a reload under the newest id leaves the kept record of an older one', async ($, on) => {
  const { store } = session(on, 'N', { SAVVY_PROGRESS_PARENT: 'N' }, { 'root/N': { id: 'O', at: T0 - 1000 } })
  await $.session.start(start as never)
  expect(store.get('root/N')).toEqual({ id: 'O', at: T0 - 1000 })
})

// ---- a store file a power loss or a crash damaged ----

// The engine's store over a file: with malformed text every call throws, as the engine's does
const STORE = 'C:\\Users\\t\\.claude\\plugins\\store\\savvy-progress_4a-mods-0.json'
function torn(on: On, text: string) {
  const disk = { text }
  mock.clock(on, { now: T0 })
  host(on, 'P', {})
  // A hook that denies is a $ call that throws
  const over = (use: (data: Record<string, unknown>) => unknown) => {
    try {
      return { value: use(JSON.parse(disk.text)) } as never
    } catch {
      return { deny: `savvy-progress@4a-mods: store file ${STORE} is malformed (JSON Parse error: Unexpected EOF)` } as never
    }
  }
  on('store.get', (_$, e) => over(data => data[e.key]))
  on('store.keys', () => over(Object.keys))
  on('store.set', (_$, e) => over(data => void (disk.text = JSON.stringify({ ...data, [e.key]: e.value }))))
  on('store.delete', (_$, e) => over(data => void (disk.text = JSON.stringify({ ...data, [e.key]: undefined }))))
  on('fs.read', (_$, e) => (e.path === STORE ? { value: disk.text } : { deny: 'no such file' }) as never)
  on('fs.write', (_$, e) => (e.path === STORE ? { value: void (disk.text = e.text) } : { deny: 'not the store' }) as never)
  return disk
}

for (const [name, text] of [['full of zero bytes', '\0'.repeat(500)], ['of 0 bytes', '']] as const)
  test(`cli: a store file ${name} is replaced at the start, and the chat works with it`, async ($, on) => {
    const disk = torn(on, text)
    await $.session.start(start as never)
    expect(disk.text).toBe('{}')
    await $.command.run({ command: 'cli-workers', args: '' } as never)
    expect(JSON.parse(disk.text)).toEqual({ 'mode/P': { at: T0 } })
  })

for (const [name, tail] of [['cut off', ''], ['ending in zero bytes', '\0'.repeat(500)]] as const)
  test(`cli: a damaged store file that still holds text is left as it is (${name})`, async ($, on) => {
    const text = `{"root/P2":{"id"${tail}`
    const disk = torn(on, text)
    await $.session.start(start as never)
    expect(disk.text).toBe(text)
  })

// ---- a worker's step ----

test('cli: a worker’s step past its total is stored as the total', async ($, on) => {
  const { store } = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P' })
  await $.session.start(start as never)
  await $.tool.call({ tool: STEP, done: 9, total: 3, task: 'Count me' } as never)
  expect(store.get('cli/P/W')).toMatchObject({ stepDone: 3, stepTotal: 3 })
})

test('cli: a worker’s later step without a total keeps the earlier one', async ($, on) => {
  const { store } = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P' })
  await $.session.start(start as never)
  await $.tool.call({ tool: STEP, done: 1, total: 5, task: 'Count me' } as never)
  await $.tool.call({ tool: STEP, done: 2 } as never)
  expect(store.get('cli/P/W')).toMatchObject({ stepDone: 2, stepTotal: 5 })
})

// The parent takes a record's steps as written, another version's worker included
test('cli: a record with more steps done than planned draws a full bar, not a longer one', async ($, on) => {
  const record = { title: 'Over', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0, stepDone: 9, stepTotal: 5 }
  const { clock } = session(on, 'P', {}, { 'cli/P/W': record })
  await $.session.start(start as never)
  await clock.advance(5000)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  const bars = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? '')).filter(t => /^[█░]+$/.test(t))
  expect(bars).toEqual(['█'.repeat(20)])
  await ui.unmount()
})

test('cli: a worker not read yet at a handoff counts its task as started', async ($, on) => {
  const { store } = session(on, 'P', {})
  on('classic.SessionStart', () => ({}) as never)
  const entered: { context?: readonly string[] }[] = []
  on('prompt.submit', (_$, e) => {
    entered.push(e)
    return { text: e.text } as never
  })
  await $.session.start(start as never)
  await $.tool.call({ tool: PROGRESS, title: 'Ship it', tasks: [{ title: 'Build the import', tier: 'light' }, { title: 'Write the docs', tier: 'light' }] } as never)
  await $.session.end({ reason: 'clear', sessionId: 'P' } as never)
  await $.classic.SessionStart({ source: 'clear' } as never)
  store.set('cli/P/W', { title: 'Build the import', model: 'claude-haiku-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 })
  await $.prompt.submit({ text: 'Handoff from my previous session', origin: { kind: 'plugin', name: 'cache-keeper' } } as never)
  expect(entered[0]?.context?.[0]).toContain('- Write the docs\n')
  expect(entered[0]?.context?.[0]).not.toContain('Build the import')
})

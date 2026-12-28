import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// A run whose end never came: a subagent the engine lists as ended, and a CLI
// worker that stopped writing.

const PLUGIN = 'savvy-progress'
const PROGRESS = 'mcp__savvy-progress__progress'
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as const
const band = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} }
const T0 = Date.parse('2026-12-19T10:00:00Z')
const start = { cwd: '.', surface: null, isInteractive: false }

// What the engine lists: ids written `x:completed`; a plain id runs. 'throw' makes the call fail.
type Listing = string[] | 'throw'

function session(on: On, id: string, entries: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: T0 })
  const store = new Map(Object.entries(entries))
  const state: { listing: Listing; asked: number } = { listing: [], asked: 0 }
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
  on('tool.register', () => ({ value: {} }) as never)
  on('command.register', () => ({ value: {} }) as never)
  mock.env(on, {})
  on('env.set', () => ({ value: {} }) as never)
  on('session.id', () => ({ value: id }) as never)
  on('session.model', () => ({ value: 'claude-haiku-5-5' }) as never)
  on('session.start', () => ({ cwd: '.' }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.spawn', (_$, e) => ({ model: 'claude-opus-5-5', agentId: (e as { tool_use_id: string }).tool_use_id }) as never)
  on('agent.list', async () => {
    state.asked++
    if (gate.p) await gate.p
    if (state.listing === 'throw') throw new Error('no list')
    return { value: state.listing.map(s => s.split(':')).map(([lid, status = 'running']) => ({ id: lid, description: `Task ${lid}`, type: 'general-purpose', status })) } as never
  })
  on('turn.complete', () => ({ text: '' }) as never)
  on('turn.step', async function* () {
    return { turnId: 'turn', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  gate.p = null
  return { clock, store, state }
}

const spawn = ($: Engine, id: string) =>
  $.agent.spawn({ tool_use_id: id, prompt: 'p', description: `Task ${id}`, subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: true, fork: false } as never)

async function panel($: Engine) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  // The Finished group's head is a button
  const texts = [...(await ui.findAll({ type: 'Text' })), ...(await ui.findAll({ type: 'Button' }))].map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.join(' | ')
}

// The band's count, "1/3", null when no band draws
async function label($: Engine) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })
  const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.map(t => /^(\d+\/\d+)(?: steps)?$/.exec(t)?.[1]).find(Boolean) ?? null
}

const count = (s: string, ch: string) => s.split(ch).length - 1

test('hang: a subagent the engine lists as completed, failed or killed is ended', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  for (const id of ['a', 'b', 'c', 'd']) await spawn($, id)
  expect(await panel($)).toContain('Running · 4')
  // idle is between turns: it ends nothing
  state.listing = ['a:completed', 'b:failed', 'c:killed', 'd:idle']
  await clock.advance(5000)
  const texts = await panel($)
  expect(texts).toContain('Running · 1')
  expect(texts).toContain('Finished · 3')
  // completed is done, failed and killed are failed
  expect(count(texts, '✓')).toBe(1)
  expect(count(texts, '✗')).toBe(2)
})

test('hang: it asks the engine every fifth second, and only while a subagent runs', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await clock.advance(10_000)
  expect(state.asked).toBe(0)
  await spawn($, 'a')
  state.listing = ['a']
  await clock.advance(4000)
  expect(state.asked).toBe(0)
  await clock.advance(1000)
  expect(state.asked).toBe(1)
})

for (const [name, listing] of [
  ['fails', 'throw'],
  ['is empty', []],
  ['does not name it', ['other:completed']],
  ['says idle', ['a:idle']],
] as [string, Listing][]) {
  test(`hang: a listing that ${name} ends nothing`, async ($, on) => {
    const { clock, state } = session(on, 'P')
    await $.session.start(start as never)
    await spawn($, 'a')
    state.listing = listing
    await clock.advance(10_000)
    expect(await panel($)).toContain('Running · 1')
  })
}

const gate: { p: Promise<void> | null } = { p: null }
const finish = ($: Engine, id: string, reason = 'answer', usage?: unknown) =>
  ($.turn.complete as (e: unknown) => Promise<unknown>)({ agentId: id, reason, answer: 'ok', ...(usage ? { usage } : {}) })
// One model request of a subagent: for a finished one, a follow-up that wakes it
const modelStep = async ($: Engine, id: string) => {
  const stream = ($.turn.step as (e: unknown) => AsyncIterable<unknown>)({ turnId: 'turn', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: id })
  for await (const _ of stream) void _
}
const usage = { model: 'claude-opus-5-5', input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const desktopTexts = async ($: Engine) => {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'Pane', requestId: 'savvy-agents', props: pane })
  const out = [...(await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? '')), ...(await ui.findAll({ type: 'Svg' })).map(el => String((el.props as { alt?: string }).alt))].join(' | ')
  await ui.unmount()
  return out
}
// The pane's Collapse button flips the compact view for every surface
const toggleCompact = async ($: Engine) => {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  await ui.press({ key: 'compact' } as never)
  await ui.unmount()
}
const drawing = async ($: Engine, surface: 'terminal' | 'desktop') => {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface, component: 'Pane', requestId: 'savvy-agents', props: pane })
  const svg = (await ui.findAll({ type: 'Svg' })).map(el => String(el.props.source)).join('')
  const text = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? '')).join(' | ')
  await ui.unmount()
  return { svg, text }
}

const record = { title: 'Quiet one', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 }

test('hang: a CLI worker with no write for three beats is unresponsive, and a beat restores it', async ($, on) => {
  const { clock, store } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await clock.advance(150_000)
  expect(await panel($)).toContain('Running · 1')
  await clock.advance(31_000)
  const texts = await panel($)
  expect(texts).toContain('Not responding · 1')
  expect(texts).not.toContain('Running')
  expect(texts).not.toContain('Finished')
  expect(texts).toContain('◌')
  // The key stays: the worker is only quiet
  expect(store.get('cli/P/W')).toBeDefined()
  store.set('cli/P/W', { ...record, at: clock.now() })
  await clock.advance(1000)
  const again = await panel($)
  expect(again).toContain('Running · 1')
  expect(again).not.toContain('Not responding')
})

const turnEnd = ($: Engine) => ($.turn.complete as (e: unknown) => Promise<unknown>)({ reason: 'answer', answer: 'ok' })
const list = { tool: PROGRESS, title: 'Flow', tasks: [{ title: 'Quiet one', tier: 'light' }, { title: 'Task b', tier: 'light' }] }

test('hang: an unresponsive worker is not counted ended, and holds its list open', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await $.tool.call(list as never)
  await clock.advance(200_000)
  expect(await panel($)).toContain('Not responding · 1')
  expect(await label($)).toBe('0/2')
  await turnEnd($)
  expect(await label($)).toBe('0/2')
})

test('hang: a CLI worker not read yet at the main turn end holds the list open', async ($, on) => {
  const { clock, store } = session(on, 'P')
  await $.session.start(start as never)
  await $.tool.call(list as never)
  store.set('cli/P/W', record)
  await turnEnd($)
  await clock.advance(5000)
  expect(await label($)).toBe('0/2')
})

test('hang: a CLI worker that ended before the list but was not read yet is not counted', async ($, on) => {
  const { clock, store } = session(on, 'P')
  await $.session.start(start as never)
  store.set('cli/P/W', { ...record, status: 'done', endedAt: T0 })
  await $.tool.call(list as never)
  await spawn($, 'b')
  await clock.advance(5000)
  expect(await label($)).toBe('0/2')
})

test('hang: a quiet worker at work when the list arrived stays counted once closed as failed', async ($, on) => {
  // Written 29 minutes ago: closed a minute from now, its end set at that old write
  const at = T0 - 29 * 60_000
  const { clock } = session(on, 'P', { 'cli/P/W': { ...record, startedAt: at, at } })
  await $.session.start(start as never)
  await clock.advance(5000)
  await $.tool.call(list as never)
  expect(await label($)).toBe('0/2')
  await clock.advance(61_000)
  expect(await label($)).toBe('1/2')
})

test('hang: an unresponsive worker is failed once CLI_STALE_MS has passed', async ($, on) => {
  // Written 29 minutes ago: quiet at once, failed a minute later
  const at = T0 - 29 * 60_000
  const { clock } = session(on, 'P', { 'cli/P/W': { ...record, startedAt: at, at } })
  await $.session.start(start as never)
  await clock.advance(5000)
  expect(await panel($)).toContain('Not responding · 1')
  await clock.advance(61_000)
  const texts = await panel($)
  expect(texts).toContain('Finished · 1')
  expect(texts).not.toContain('Not responding')
  expect(count(texts, '✗')).toBe(1)
})

test('hang: only a CLI worker running: the engine is not asked', async ($, on) => {
  const { clock, state } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await clock.advance(20_000)
  expect(await panel($)).toContain('Running · 1')
  expect(state.asked).toBe(0)
})

test('hang: a run ended by the timer keeps its end time and is not ended again', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await spawn($, 'a')
  await spawn($, 'b')
  state.listing = ['a:completed', 'b']
  await clock.advance(5000)
  await clock.advance(60_000)
  const texts = await panel($)
  // a stopped at 0:05 (endedAt set, not moved by the later listings), b still counts
  expect(texts).toContain('0:05')
  expect(texts).toContain('1:05')
})

test('hang: a late turn.complete after the timer end keeps its usage', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await spawn($, 'a')
  state.listing = ['a:completed']
  await clock.advance(5000)
  await finish($, 'a', 'answer', usage)
  const texts = await panel($)
  expect(texts).toContain('Finished · 1')
  expect(texts).toContain('≈$24.0')
})

test('hang: a turn that failed the run while the listing is open is not overwritten', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await spawn($, 'a')
  state.listing = ['a:completed']
  let open = () => {}
  gate.p = new Promise<void>(r => (open = r))
  await clock.advance(5000)
  expect(state.asked).toBe(1)
  await finish($, 'a', 'error')
  open()
  gate.p = null
  await clock.advance(1000)
  const texts = await panel($)
  expect(count(texts, '✗')).toBe(1)
  expect(count(texts, '✓')).toBe(0)
})

test('hang: a run woken while the listing is open stays running', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await spawn($, 'a')
  state.listing = ['a:completed']
  let open = () => {}
  gate.p = new Promise<void>(r => (open = r))
  await clock.advance(5000)
  await finish($, 'a')
  await modelStep($, 'a')
  open()
  gate.p = null
  await clock.advance(1000)
  expect(await panel($)).toContain('Running · 1')
})

test('hang: a listing still open is not asked for again', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await spawn($, 'a')
  state.listing = ['a']
  let open = () => {}
  gate.p = new Promise<void>(r => (open = r))
  await clock.advance(30_000)
  expect(state.asked).toBe(1)
  open()
  gate.p = null
  await clock.advance(5000)
  expect(state.asked).toBe(2)
})

test('hang: a run spawned again under its id while the listing is open stays running', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await spawn($, 'a')
  state.listing = ['a:completed']
  let open = () => {}
  gate.p = new Promise<void>(r => (open = r))
  await clock.advance(5000)
  expect(state.asked).toBe(1)
  await clock.advance(1000)
  await spawn($, 'a')
  open()
  gate.p = null
  await clock.advance(1000)
  expect(await panel($)).toContain('Running · 1')
})

test('hang: a listing that never answers is given up, and its late answer ends nothing', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await spawn($, 'a')
  state.listing = ['a']
  let open = () => {}
  gate.p = new Promise<void>(r => (open = r))
  await clock.advance(5000)
  gate.p = null
  await clock.advance(25_000)
  expect(state.asked).toBe(1)
  // 30 s after it was asked
  await clock.advance(5000)
  expect(state.asked).toBe(2)
  state.listing = ['a:completed']
  open()
  await clock.advance(1000)
  expect(await panel($)).toContain('Running · 1')
  // The next listing is heard again
  await clock.advance(5000)
  expect(await panel($)).toContain('Finished · 1')
})

const rowOf = async ($: Engine) => {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: band })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  return { alt: String(svg?.props.alt), source: String(svg?.props.source) }
}

test('hang: an unresponsive worker is named ahead of a failed run, in the warning colour, and marked', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await spawn($, 'a')
  await finish($, 'a', 'error')
  await clock.advance(200_000)
  const row = await rowOf($)
  expect(row.alt).toBe('Agents: 1/2 steps, 50%, Quiet one unresponsive')
  expect(row.source).toMatch(/<text class="w"[^>]*>Quiet one unresponsive</)
  expect(row.source.match(/<rect class="w"/g)?.length).toBe(2)
})

test('hang: two unresponsive workers are counted', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': record, 'cli/P/X': { ...record, title: 'Another' } })
  await $.session.start(start as never)
  await clock.advance(200_000)
  expect((await rowOf($)).alt).toBe('Agents: 0/2 steps, 0%, 2 unresponsive')
})

test('hang: an unresponsive worker has its own section on the desktop', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await clock.advance(200_000)
  const texts = await desktopTexts($)
  expect(texts).toContain('Not responding · 1')
  expect(texts).toContain('Quiet one: Sonnet 5.5, Not responding')
  expect(texts).not.toContain('Running ·')
})

test('hang: the compact views show an unresponsive worker as quiet, not running', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await toggleCompact($)
  await clock.advance(150_000)
  // Control: a worker still beating is drawn live
  expect((await drawing($, 'desktop')).svg).toContain('class="live"')
  expect((await drawing($, 'terminal')).text).toContain('●')
  await clock.advance(50_000)
  const desktop = await drawing($, 'desktop')
  expect(desktop.svg).toContain('<svg')
  expect(desktop.svg).not.toContain('class="live"')
  expect(desktop.svg).not.toMatch(/class="c-[^"]* run"/)
  const terminal = await drawing($, 'terminal')
  expect(terminal.text).toContain('◌')
  expect(terminal.text).not.toContain('●')
})

test('hang: an unresponsive worker is told ahead of another run’s step', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await spawn($, 'a')
  await $.tool.call({ tool: 'mcp__savvy-progress__step', agentId: 'a', total: 8, done: 5 } as never)
  await clock.advance(200_000)
  expect((await rowOf($)).alt).toBe('Agents: 5/9 steps, 55%, Quiet one unresponsive')
})

test('hang: an unresponsive worker keeps the steps it last reported, not counted ended', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': { ...record, stepDone: 3, stepTotal: 8 } })
  await $.session.start(start as never)
  await clock.advance(200_000)
  const row = await rowOf($)
  expect(row.alt).toBe('Agents: 3/8 steps, 37%, Quiet one unresponsive')
  expect(row.source).toContain('>3/8 steps</text>')
})

test('hang: a worker record’s steps over its total, or junk, are clamped on the row', async ($, on) => {
  const { clock } = session(on, 'P', {
    'cli/P/W': { ...record, stepDone: 99, stepTotal: 8 },
    'cli/P/X': { ...record, title: 'Another', stepDone: 'y', stepTotal: 'x' },
  })
  await $.session.start(start as never)
  await clock.advance(5000)
  // 8/8 and an unreadable report's 0/1; the step text agrees with the pill
  expect((await rowOf($)).alt).toBe('Agents: 8/9 steps, 88%, Quiet one: step 8/8')
})

test('hang: a worker record with a huge total counts at most 999 steps', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': { ...record, stepDone: 5, stepTotal: 1e12 } })
  await $.session.start(start as never)
  await clock.advance(5000)
  expect((await rowOf($)).alt).toBe('Agents: 5/999 steps, 0%, Quiet one: step 5/999')
})

for (const [lang, word] of [
  ['ru_RU.UTF-8', 'без ответа'],
  ['he_IL.UTF-8', 'ללא תגובה'],
] as const) {
  test(`hang: unresponsive is in the language (${lang})`, async ($, on) => {
    const { clock } = session(on, 'P', { 'cli/P/W': record })
    on('settings.read', async () => ({ value: { language: lang.startsWith('he') ? 'he' : 'ru' } }) as never)
    await $.session.start(start as never)
    await clock.advance(200_000)
    expect((await rowOf($)).alt).toContain(`Quiet one ${word}`)
  })
}

for (const [name, title] of [['titled', { title: 'Flow' }], ['untitled', {}]] as const) {
  test(`hang: a late end of a run the timer ended does not bring it into a later ${name} list`, async ($, on) => {
    const { clock, state } = session(on, 'P')
    await $.session.start(start as never)
    await spawn($, 'a')
    state.listing = ['a:completed']
    await clock.advance(5000)
    await $.tool.call({ tool: PROGRESS, tasks: list.tasks, ...title } as never)
    await clock.advance(1000)
    await finish($, 'a', 'answer', usage)
    await spawn($, 'b')
    expect(await label($)).toBe('0/2')
  })
}

test('hang: a given-up listing that answers late leaves the newer one awaited', async ($, on) => {
  const { clock, state } = session(on, 'P')
  await $.session.start(start as never)
  await spawn($, 'a')
  state.listing = ['a']
  let open = () => {}
  gate.p = new Promise<void>(r => (open = r))
  await clock.advance(5000)
  // The next one hangs too
  gate.p = new Promise<void>(() => {})
  await clock.advance(30_000)
  expect(state.asked).toBe(2)
  open()
  await clock.advance(10_000)
  expect(state.asked).toBe(2)
})

test('hang: a CLI worker not read yet holds a list that already has an ended run', async ($, on) => {
  const { clock, store } = session(on, 'P')
  await $.session.start(start as never)
  await $.tool.call({ tool: PROGRESS, tasks: ['1', '2', '3'].map(n => ({ title: `Task ${n}`, tier: 'light' })) } as never)
  await spawn($, '2')
  await ($.turn.complete as (e: unknown) => Promise<unknown>)({ agentId: '2', reason: 'answer', answer: 'ok' })
  store.set('cli/P/W', { ...record, title: 'Task 1', startedAt: clock.now(), at: clock.now() })
  await ($.turn.complete as (e: unknown) => Promise<unknown>)({ reason: 'answer', answer: 'ok' })
  // Read at the turn end, the worker (Task 1) is at work: Task 3 still waits
  expect(await label($)).toBe('1/3')
})

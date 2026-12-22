import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// The band without a reported plan: it draws itself from the subagents of the
// current wave, so a main session that never calls `progress` still shows one.

const PLUGIN = 'savvy-progress'
const PROGRESS = 'mcp__savvy-progress__progress'
const band = { hasSurvey: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} }
const T0 = Date.parse('2026-11-10T10:00:00Z')

// A session whose clock the test moves, and whose spawns answer with the id asked for
function session(on: On) {
  const clock = { now: T0 }
  on('clock.now', () => ({ value: clock.now }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  // A band that draws nothing falls through to the host, here an empty box
  on('ui.render', () => ({ type: 'Box', props: {}, children: [] }) as never)
  on('agent.spawn', (_$, e) => ({ model: 'claude-opus-5-5', agentId: (e as { tool_use_id: string }).tool_use_id }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('turn.step', async function* () {
    return { turnId: 'turn', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { model: 'claude-opus-5-5', input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never
  })
  return clock
}

const spawn = ($: Engine, id: string, subagentType = 'general-purpose') =>
  $.agent.spawn({ tool_use_id: id, prompt: 'p', description: `Task ${id}`, subagentType, provider: 'engine', parentModel: 'claude-opus-5-5', background: false, fork: false } as never)

const finish = ($: Engine, id: string, reason = 'answer') =>
  ($.turn.complete as (e: unknown) => Promise<unknown>)({ agentId: id, reason, answer: 'ok' })

// One model request of a subagent: for a finished one, a follow-up sent to it
const step = async ($: Engine, id: string) => {
  const stream = ($.turn.step as (e: unknown) => AsyncIterable<unknown>)({ turnId: 'turn', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: id })
  for await (const _ of stream) void _
}

const drawn = ($: Engine) => $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })

const dismiss = async (ui: Awaited<ReturnType<typeof drawn>>) => {
  await ui.press({ key: 'savvy-dismiss' } as never)
  await ui.unmount()
}

// The row's count, "1/3", or null when no row draws
async function shown($: Engine) {
  const ui = await drawn($)
  const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.map(t => /^(\d+\/\d+)(?: steps)?$/.exec(t)?.[1]).find(Boolean) ?? null
}

test('auto band: a single run gets a row', async ($, on) => {
  session(on)
  expect(await shown($)).toBeNull()
  await spawn($, 'a')
  expect(await shown($)).toBe('0/1')
  await spawn($, 'b')
  expect(await shown($)).toBe('0/2')
})

test('auto band: finished and failed runs count as done', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await spawn($, 'c')
  await finish($, 'a')
  expect(await shown($)).toBe('1/3')
  await finish($, 'b', 'error')
  expect(await shown($)).toBe('2/3')
  await finish($, 'c')
  expect(await shown($)).toBe('3/3')
})

test('auto band: a spawn while others run joins the wave', async ($, on) => {
  const clock = session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  // The run still working is not the last one of the list
  await finish($, 'b')
  clock.now += 60_000
  await spawn($, 'c')
  expect(await shown($)).toBe('1/3')
})

// The wave ends when its last run ends, not when that run started
test('auto band: a spawn in the millisecond the wave ended still joins it', async ($, on) => {
  const clock = session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  clock.now += 1000
  await finish($, 'a')
  await finish($, 'b')
  await spawn($, 'c')
  expect(await shown($)).toBe('2/3')
})

test('auto band: a finished run that works again joins the current wave, not its old one', async ($, on) => {
  const clock = session(on)
  for (const id of ['a', 'b']) await spawn($, id)
  // A failed run moves as a finished one does
  await finish($, 'a', 'error')
  await finish($, 'b')
  clock.now += 1000
  for (const id of ['c', 'd']) await spawn($, id)
  for (const id of ['c', 'd']) await finish($, id)
  expect(await shown($)).toBe('2/2')
  clock.now += 1000
  await step($, 'a')
  expect(await shown($)).toBe('2/3')
})

test('auto band: a follow-up to an old run does not bring a dismissed band back', async ($, on) => {
  const clock = session(on)
  for (const id of ['a', 'b']) await spawn($, id)
  for (const id of ['a', 'b']) await finish($, id)
  clock.now += 1000
  for (const id of ['c', 'd']) await spawn($, id)
  await dismiss(await drawn($))
  clock.now += 1000
  await step($, 'a')
  expect(await shown($)).toBeNull()
})

test('auto band: a spawn after everything finished starts a new wave', async ($, on) => {
  const clock = session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await finish($, 'a')
  await finish($, 'b')
  clock.now += 60_000
  await spawn($, 'c')
  // The old wave no longer counts
  expect(await shown($)).toBe('0/1')
  await spawn($, 'd')
  expect(await shown($)).toBe('0/2')
})

test('auto band: dismissed, it stays away for the rest of the wave and returns with the next', async ($, on) => {
  const clock = session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await dismiss(await drawn($))
  expect(await shown($)).toBeNull()
  clock.now += 1000
  await spawn($, 'c')
  expect(await shown($)).toBeNull()
  for (const id of ['a', 'b', 'c']) await finish($, id)
  clock.now += 1000
  await spawn($, 'd')
  await spawn($, 'e')
  expect(await shown($)).toBe('0/2')
})

// The press dismisses the wave that runs now, not an earlier one
test('auto band: a dismiss hides the wave that runs now, not an earlier one', async ($, on) => {
  const clock = session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await finish($, 'a')
  await finish($, 'b')
  // Drawn before the new wave begins: the press must still hide the new one
  const ui = await drawn($)
  clock.now += 1000
  await spawn($, 'c')
  await spawn($, 'd')
  await dismiss(ui)
  expect(await shown($)).toBeNull()
})

// Only a finished run moves: one that never stopped keeps its place, and its wave
test('auto band: a run that never stopped keeps its wave together while it works', async ($, on) => {
  const clock = session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  clock.now += 1000
  await finish($, 'b')
  clock.now += 1000
  await spawn($, 'c')
  await finish($, 'c')
  await step($, 'a')
  expect(await shown($)).toBe('2/3')
})

// The dismissed wave is named by a run, and a follow-up moves that run: the wave stays hidden
test('auto band: a follow-up to the first run of a dismissed wave keeps it hidden', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await finish($, 'a')
  await dismiss(await drawn($))
  await step($, 'a')
  expect(await shown($)).toBeNull()
})

// ---- a subagent this session never saw start (it ran before a /clear) ----------

const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as const

// What the Agents panel says
async function panelTexts($: Engine) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.join(' | ')
}

// The engine's own list of agents: the ids it names, with a description each.
// An id written `x:completed` stands at that status; the others run.
const listed = (on: On, ...ids: string[]) =>
  on('agent.list', () => ({ value: ids.map(s => s.split(':')).map(([id, status = 'running']) => ({ id, description: `Old ${id}`, type: 'general-purpose', status })) }) as never)

const cleared = ($: Engine) => ($.classic.SessionStart as (e: unknown) => Promise<unknown>)({ source: 'clear' })

test('unseen: a step of a listed subagent that never spawned here founds its run', async ($, on) => {
  session(on)
  listed(on, 'x')
  expect(await panelTexts($)).toContain('No subagents yet.')
  await step($, 'x')
  const texts = await panelTexts($)
  expect(texts).not.toContain('No subagents yet.')
  expect(texts).toContain('Old x')
  // Its first request is counted: 2 tokens, not 0
  expect(texts).toContain('· 2 tokens ·')
})

test('unseen: two of them make a wave, and their ends close it', async ($, on) => {
  session(on)
  listed(on, 'x', 'y')
  await step($, 'x')
  expect(await shown($)).toBe('0/1')
  await step($, 'y')
  // A second step of the same one founds nothing more
  await step($, 'x')
  expect(await shown($)).toBe('0/2')
  await finish($, 'x')
  expect(await shown($)).toBe('1/2')
  await finish($, 'y')
  expect(await shown($)).toBe('2/2')
})

test('unseen: one that ends before any step was seen shows as finished', async ($, on) => {
  session(on)
  listed(on, 'x', 'y')
  await step($, 'y')
  await finish($, 'x')
  expect(await shown($)).toBe('1/2')
})

test('unseen: an id the engine does not list (its own fork, a workflow agent) gets no run', async ($, on) => {
  session(on)
  listed(on, 'x')
  await step($, 'fork-1')
  await finish($, 'fork-2')
  expect(await panelTexts($)).toContain('No subagents yet.')
})

test('unseen: a list that fails founds nothing and breaks nothing', async ($, on) => {
  session(on)
  on('agent.list', () => {
    throw new Error('no list')
  })
  await step($, 'x')
  expect(await panelTexts($)).toContain('No subagents yet.')
})

test('unseen: a spawned subagent is not founded a second time', async ($, on) => {
  session(on)
  listed(on, 'a', 'b')
  await spawn($, 'a')
  await step($, 'a')
  await step($, 'b')
  expect(await shown($)).toBe('0/2')
  // A spawn answered with a founded run's id takes its place
  await spawn($, 'b')
  expect(await shown($)).toBe('0/2')
})

test('unseen: a /clear gives the agents still at work a run at once, and the ended ones none', async ($, on) => {
  session(on)
  on('classic.SessionStart', () => ({}) as never)
  listed(on, 'x', 'y:waiting', 'z:completed', 'w:idle')
  await cleared($)
  const texts = await panelTexts($)
  expect(texts).toContain('Old x')
  expect(texts).toContain('Old y')
  expect(texts).not.toContain('Old z')
  expect(texts).not.toContain('Old w')
  expect(await shown($)).toBe('0/2')
  // The first request of one names its model and founds nothing more
  await step($, 'x')
  expect(await shown($)).toBe('0/2')
  expect(await panelTexts($)).toContain('Opus 5.5')
})

test('unseen: a /clear keeps the runs the list still has, and survives a list that fails', async ($, on) => {
  session(on)
  on('classic.SessionStart', () => ({}) as never)
  let fails = false
  on('agent.list', () => {
    if (fails) throw new Error('no list')
    return { value: [{ id: 'a', description: 'Task a', type: 'general-purpose', status: 'running' }] } as never
  })
  await spawn($, 'a')
  await spawn($, 'b')
  await cleared($)
  expect(await shown($)).toBe('0/2')
  fails = true
  await cleared($)
  expect(await shown($)).toBe('0/2')
})

test('unseen: a /clear leaves a teammate to its own events', async ($, on) => {
  session(on)
  on('classic.SessionStart', () => ({}) as never)
  on('agent.list', () => ({ value: [{ id: 't', teammateId: 'ann@team', description: 'Old t', type: 'teammate', status: 'running' }] }) as never)
  await cleared($)
  expect(await panelTexts($)).toContain('No subagents yet.')
  await step($, 't')
  expect(await panelTexts($)).toContain('Old t')
})

// ---- a worker's reported steps ----

const STEP = 'mcp__savvy-progress__step'

// A worker that reported its plan and stopped reporting reads as complete once it
// ends, on both surfaces, so the text agrees with the full bar.
test('steps: a finished run counts all its steps and drops the last note', async ($, on) => {
  session(on)
  await spawn($, 'a')
  expect(await $.tool.call({ tool: STEP, agentId: 'a', total: 4, done: 0, note: 'reading' } as never)).toMatchObject({ result: 'ok' })
  expect(await panelTexts($)).toContain('0/4 reading · ')
  await finish($, 'a')
  const texts = await panelTexts($)
  expect(texts).toContain('4/4 · ')
  expect(texts).not.toContain('reading')
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'Pane', requestId: 'savvy-agents', props: pane })
  const svg = (await ui.findAll({ type: 'Svg' })).map(el => String(el.props.source)).join('')
  await ui.unmount()
  expect(svg).toContain('>4/4<')
  expect(svg).not.toContain('reading')
})

// A failed run did not finish its plan: it keeps where it stopped, as its bar does.
test('steps: a failed run keeps the steps it reached and its note', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await $.tool.call({ tool: STEP, agentId: 'a', total: 4, done: 1, note: 'reading' } as never)
  await finish($, 'a', 'error')
  expect(await panelTexts($)).toContain('1/4 reading · ')
})

// ---- a /clear ----

// The old session's end, then the new one's start; `reason` another end than a clear
const ended = ($: Engine, reason: string) =>
  ($.session.end as (e: unknown) => Promise<unknown>)({ reason, sessionId: 's', resume: { id: 's' } })

// A session the test can clear
function clearable(on: On) {
  on('session.end', () => ({ sessionId: 's' }) as never)
  on('classic.SessionStart', () => ({}) as never)
  return session(on)
}

const list = { tool: PROGRESS, title: 'Ship it', tasks: [{ title: 'Task x', tier: 'light' }, { title: 'Task b', tier: 'light' }, { title: 'Task c', tier: 'light' }] }

test('clear: the row is the runs still at work, and the list is not carried over', async ($, on) => {
  clearable(on)
  listed(on, 'x')
  await $.tool.call(list as never)
  await spawn($, 'x')
  await spawn($, 'b')
  await finish($, 'b')
  expect(await shown($)).toBe('1/3')
  await ended($, 'clear')
  await cleared($)
  // The kit keeps the runs over a clear (the engine does not): the list is what went
  expect(await shown($)).toBe('1/2')
  await $.tool.call({ tool: PROGRESS, done: 1 } as never)
  expect(await shown($)).toBe('1/2')
  expect(await panelTexts($)).not.toContain('Planned')
})

test('clear: only a clear ends the list, not another end', async ($, on) => {
  clearable(on)
  await $.tool.call(list as never)
  await spawn($, 'x')
  await ended($, 'resume')
  expect(await shown($)).toBe('0/3')
})

test('clear: an ended list is dropped too, so the same tasks start fresh', async ($, on) => {
  const clock = clearable(on)
  await $.tool.call(list as never)
  for (const id of ['x', 'b']) {
    clock.now += 1000
    await spawn($, id)
    await finish($, id)
  }
  await ($.turn.complete as (e: unknown) => Promise<unknown>)({ reason: 'answer', answer: 'ok' })
  expect(await shown($)).toBe('2/2')
  await ended($, 'clear')
  await cleared($)
  await $.tool.call(list as never)
  clock.now += 1000
  await spawn($, 'c')
  expect(await shown($)).toBe('0/3')
})

// ---- a /clear as the engine does it: the state goes too ----

// A session with prompts and turns, and the whole /clear: the old session's end, the state
// emptied (each value reads as not set until its next write), the new session's start.
// `meanwhile` is what happens between the last two.
function clearing(on: On) {
  let written: Set<string> | null = null
  const isGone = (e: unknown) => written !== null && !written.has((e as { key: string }).key)
  on('state.get', async (_$, e, next) => {
    const isEmpty = isGone(e)
    const got = (await next(e)) as { value: { version: number } }
    return (isEmpty ? { value: { version: got.value.version } } : got) as never
  })
  on('state.set', (_$, e, next) => {
    written?.add((e as { key: string }).key)
    return next(e)
  })
  const entered: { context?: readonly string[] }[] = []
  // What the engine does with the prompt first; an answer of its own stands
  const engine: { first?: () => Promise<unknown> } = {}
  on('prompt.submit', async (_$, e) => {
    const refusal = await engine.first?.()
    if (refusal) return refusal as never
    entered.push(e)
    return { text: e.text, context: e.context } as never
  })
  on('turn.start', () => ({ turnId: 'turn' }) as never)
  const clear = async ($: Engine, meanwhile?: () => Promise<unknown>) => {
    await ended($, 'clear')
    written = new Set()
    expect(await panelTexts($)).toContain('No subagents yet.')
    await meanwhile?.()
    await cleared($)
  }
  return { clock: clearable(on), entered, engine, clear }
}

const HANDOFF = 'Handoff from my previous session (written 1m ago). Start from "Open".'
const submit = ($: Engine, text: string, origin: object) => ($.prompt.submit as (e: unknown) => Promise<unknown>)({ text, wait: false, origin })
const handOff = ($: Engine, name = 'cache-keeper@4a-mods') => submit($, HANDOFF, { kind: 'plugin', name, asUser: true })
const startTurn = ($: Engine, agentId?: string) => ($.turn.start as (e: unknown) => Promise<unknown>)({ turnId: 'turn', ...(agentId ? { agentId } : {}) })
const report = ($: Engine, id: string, steps: object) => $.tool.call({ tool: STEP, agentId: id, ...steps } as never)

test('clear: a run still at work keeps its steps, time, tokens and model, and a step with no total keeps the total', async ($, on) => {
  const { clock, clear } = clearing(on)
  listed(on, 'x')
  await spawn($, 'x')
  await step($, 'x')
  await report($, 'x', { total: 5, done: 1, note: 'reading' })
  clock.now += 60_000
  await clear($)
  let texts = await panelTexts($)
  expect(texts).toContain('1/5 reading · ')
  expect(texts).toContain('Opus 5.5')
  expect(texts).toContain('· 2 tokens ·')
  expect(await report($, 'x', { done: 3, note: 'writing' })).toMatchObject({ result: 'ok' })
  expect(await shown($)).toBe('3/5')
  await finish($, 'x')
  texts = await panelTexts($)
  expect(texts).toContain('5/5 · ')
  expect(texts).toContain('1:00')
})

test('clear: a run whose request comes before the new session starts keeps its steps too', async ($, on) => {
  const { clear } = clearing(on)
  listed(on, 'x')
  await spawn($, 'x')
  await report($, 'x', { total: 5, done: 2 })
  await clear($, () => step($, 'x'))
  expect(await shown($)).toBe('2/5')
})

test('clear: an agent that ended during the clear does not come back, and one with no run before gets a new one', async ($, on) => {
  const { clear } = clearing(on)
  listed(on, 'x:completed', 'y')
  await spawn($, 'x')
  await spawn($, 'gone')
  await report($, 'x', { total: 5, done: 2 })
  await clear($)
  const texts = await panelTexts($)
  expect(texts).toContain('Old y')
  expect(texts).not.toContain('Task x')
  expect(texts).not.toContain('Task gone')
  expect(await shown($)).toBe('0/1')
})

test('clear: a run that ends during the clear ends with its own steps and time', async ($, on) => {
  const { clock, clear } = clearing(on)
  listed(on, 'x')
  await spawn($, 'x')
  await report($, 'x', { total: 5, done: 2 })
  clock.now += 60_000
  await clear($, () => finish($, 'x'))
  expect(await panelTexts($)).toContain('5/5 · ')
  expect(await panelTexts($)).toContain('1:00')
})

test('clear: a run kept over it is used once, and a follow-up hours later counts from its own start', async ($, on) => {
  const { clock, clear } = clearing(on)
  listed(on, 'x', 'y:completed')
  for (const id of ['x', 'y']) {
    await spawn($, id)
    await step($, id)
    await report($, id, { total: 5, done: 2, note: 'old note' })
  }
  await clear($)
  await finish($, 'x')
  // A new list takes the ended run from the panel
  clock.now += 60_000
  await $.tool.call(list as never)
  expect(await panelTexts($)).not.toContain('Old x')
  clock.now += 3 * 3_600_000
  // x ended after the clear, y during it
  for (const id of ['x', 'y']) {
    await step($, id)
    clock.now += 1000
    await finish($, id)
    clock.now += 1000
  }
  const texts = await panelTexts($)
  expect(texts).toContain('Old x')
  expect(texts).toContain('Old y')
  expect(texts).not.toContain('/5')
  // Two tokens and a second each
  expect(texts).toContain('4 tokens · 0:03')
})

test('clear: the open list comes back with the handoff, and Claude is told the titles not started yet', async ($, on) => {
  const { entered, clear } = clearing(on)
  listed(on, 'x')
  await $.tool.call(list as never)
  await spawn($, 'x')
  await spawn($, 'b')
  await finish($, 'b')
  await clear($)
  expect(await panelTexts($)).not.toContain('Planned')
  await handOff($)
  // The run at work and the task that waits: the ended one is not planned again
  expect(await shown($)).toBe('0/2')
  const texts = await panelTexts($)
  expect(texts).toContain('Ship it')
  expect(texts).toContain('Planned · 1')
  expect(texts).toContain('3. Task c')
  const context = entered[0]?.context ?? []
  expect(context.length).toBe(1)
  expect(context[0]).toContain('"Ship it"')
  expect(context[0]).toContain('- Task c\n')
  expect(context[0]).not.toContain('Task x')
  expect(context[0]).not.toContain('Task b')
  // Started under its title, the task is no longer planned
  await startTurn($)
  await spawn($, 'c')
  expect(await shown($)).toBe('0/2')
  expect(await panelTexts($)).not.toContain('Planned')
})

test('clear: a list carried over two handoffs keeps what had started before the first', async ($, on) => {
  const { entered, clear } = clearing(on)
  listed(on, 'x')
  await $.tool.call(list as never)
  await spawn($, 'x')
  await spawn($, 'b')
  await finish($, 'b')
  // The plugin's name comes with its marketplace or without
  for (const name of ['cache-keeper', 'cache-keeper@4a-mods']) {
    await clear($)
    await handOff($, name)
    await startTurn($)
  }
  expect(entered[1]?.context?.[0]).toContain('- Task c\n')
  expect(entered[1]?.context?.[0]).not.toContain('Task b')
  expect(await panelTexts($)).toContain('Planned · 1')
})

test('clear: with every task started the list comes back and the handoff passes as it is', async ($, on) => {
  const { entered, clear } = clearing(on)
  listed(on, 'x', 'b', 'c')
  await $.tool.call(list as never)
  for (const id of ['x', 'b', 'c']) await spawn($, id)
  await clear($)
  await handOff($)
  expect(await panelTexts($)).toContain('Ship it')
  expect(entered[0]?.context).toBeUndefined()
})

test('clear: a run that ended before the list began leaves its task of the same title waiting', async ($, on) => {
  const { clock, entered, clear } = clearing(on)
  // The title sent first keeps the run in the panel
  await $.tool.call({ tool: PROGRESS, title: 'Ship it' } as never)
  clock.now += 1000
  await spawn($, 'c')
  await finish($, 'c')
  await $.tool.call(list as never)
  expect(await panelTexts($)).toContain('Task c | ✓')
  await clear($)
  await handOff($)
  expect(await panelTexts($)).toContain('Planned · 3')
  expect(entered[0]?.context?.[0]).toContain('- Task c\n')
})

test('clear: a list with no task left and no run at work does not come back', async ($, on) => {
  const { entered, clear } = clearing(on)
  await $.tool.call(list as never)
  for (const id of ['x', 'b', 'c']) {
    await spawn($, id)
    await finish($, id)
  }
  await clear($)
  await handOff($)
  expect(await panelTexts($)).not.toContain('Ship it')
  expect(entered[0]?.context).toBeUndefined()
})

test('clear: the list comes back when the turn starts before the handoff\u2019s submit is answered', async ($, on) => {
  const { engine, clear } = clearing(on)
  await $.tool.call(list as never)
  await clear($)
  engine.first = async () => void (await startTurn($))
  await handOff($)
  expect(await panelTexts($)).toContain('Planned · 3')
})

test('clear: a handoff the engine refused brings no list back', async ($, on) => {
  const { entered, engine, clear } = clearing(on)
  await $.tool.call(list as never)
  await clear($)
  engine.first = async () => ({ drop: 'a limit' })
  await handOff($)
  engine.first = undefined
  expect(entered.length).toBe(0)
  expect(await panelTexts($)).not.toContain('Planned')
  await submit($, HANDOFF, { kind: 'composer' })
  await startTurn($)
  expect(await panelTexts($)).not.toContain('Planned')
})

for (const [name, text, origin] of [
  ['a typed prompt', 'Now something else', { kind: 'composer' }],
  ['the handoff text typed by hand', HANDOFF, { kind: 'composer' }],
  ['a message Cache Keeper held', 'Now something else', { kind: 'plugin', name: 'cache-keeper@4a-mods', asUser: true }],
  ['another plugin', HANDOFF, { kind: 'plugin', name: 'cache-keeper-pro', asUser: true }],
] as const) {
  test(`clear: the list does not come back with ${name}, nor with a handoff after its turn`, async ($, on) => {
    const { entered, clear } = clearing(on)
    await $.tool.call(list as never)
    await clear($)
    await submit($, text, origin)
    expect(await panelTexts($)).not.toContain('Planned')
    await startTurn($)
    await handOff($)
    expect(await panelTexts($)).not.toContain('Planned')
    expect(entered.map(e => e.context)).toEqual([undefined, undefined])
  })
}

// Cache Keeper drops what is typed during its clear and sends it later: no turn begins
test('clear: a prompt held during the clear and a subagent\u2019s turn leave the list for the handoff', async ($, on) => {
  const { clear } = clearing(on)
  await $.tool.call(list as never)
  await clear($)
  await submit($, 'And then this', { kind: 'composer' })
  await startTurn($, 'x')
  await handOff($)
  expect(await panelTexts($)).toContain('Planned · 3')
})

test('clear: a list that ended or was marked finished does not come back with the handoff', async ($, on) => {
  const { entered, clear } = clearing(on)
  listed(on, 'x')
  await $.tool.call(list as never)
  await spawn($, 'x')
  await $.tool.call({ tool: PROGRESS, finished: true } as never)
  await clear($)
  await handOff($)
  expect(await panelTexts($)).not.toContain('Planned')
  await $.tool.call(list as never)
  await finish($, 'x')
  await ($.turn.complete as (e: unknown) => Promise<unknown>)({ reason: 'answer', answer: 'ok' })
  await clear($)
  await handOff($)
  expect(await panelTexts($)).not.toContain('Planned')
  expect(entered.map(e => e.context)).toEqual([undefined, undefined])
})

test('clear: a second clear with no turn between drops the list the first one kept', async ($, on) => {
  const { clear } = clearing(on)
  await $.tool.call(list as never)
  await clear($)
  await clear($)
  await handOff($)
  expect(await panelTexts($)).not.toContain('Planned')
})

test('clear: a finished run that works again as the chat clears counts anew, at work', async ($, on) => {
  const { clear } = clearing(on)
  listed(on, 'x')
  await spawn($, 'x')
  await report($, 'x', { total: 5, done: 5 })
  await finish($, 'x')
  await clear($)
  expect(await shown($)).toBe('0/1')
})

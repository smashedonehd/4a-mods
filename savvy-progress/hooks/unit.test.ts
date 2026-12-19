import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// The row counts one unit: ended runs out of runs handed out. Only the engine's
// events (and the CLI records) move it.

const PLUGIN = 'savvy-progress'
const PROGRESS = 'mcp__savvy-progress__progress'
const STEP = 'mcp__savvy-progress__step'
const band = { hasSurvey: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} }
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } as const

function session(on: On, isDenied = false) {
  const clock = { now: Date.parse('2026-12-19T10:00:00Z') }
  on('clock.now', () => ({ value: clock.now }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.render', () => ({ type: 'Box', props: {}, children: [] }) as never)
  on('agent.spawn', (_$, e) => (isDenied ? { deny: 'no' } : { model: 'claude-opus-5-5', agentId: (e as { tool_use_id: string }).tool_use_id }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('turn.step', async function* () {
    return { turnId: 'turn', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { model: 'claude-opus-5-5', input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never
  })
  return clock
}

const spawn = ($: Engine, id: string, description = `Task ${id}`) =>
  $.agent.spawn({ tool_use_id: id, prompt: 'p', description, subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: false, fork: false } as never)

const turnEnd = ($: Engine, agentId?: string, reason = 'answer') =>
  ($.turn.complete as (e: unknown) => Promise<unknown>)({ ...(agentId ? { agentId } : {}), reason, answer: 'ok' })
const finish = ($: Engine, id: string, reason?: string) => turnEnd($, id, reason)

// One model request of a subagent: for a finished one, a follow-up sent to it
const modelStep = async ($: Engine, id: string) => {
  const stream = ($.turn.step as (e: unknown) => AsyncIterable<unknown>)({ turnId: 'turn', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: id })
  for await (const _ of stream) void _
}

const progress = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: PROGRESS, ...input } as never)
const titles = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ title: `Task ${i + from}`, tier: 'light' }))
const plan = ($: Engine, n: number, title = 'Plan') => progress($, { title, tasks: titles(n) })

const drawn = ($: Engine) => $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })

// The row's count, "1/3", or null when no row draws
async function count($: Engine) {
  const ui = await drawn($)
  const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.map(t => /^(\d+\/\d+)(?: agents)?$/.exec(t)?.[1]).find(Boolean) ?? null
}

const dismiss = async ($: Engine) => {
  const ui = await drawn($)
  await ui.press({ key: 'savvy-dismiss' } as never)
  await ui.unmount()
}

async function panel($: Engine) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.join(' | ')
}

// ---- the number ----

test('unit: eight tasks, one run ended and two at work, read 1/8 with five waiting', async ($, on) => {
  session(on)
  await plan($, 8)
  for (const id of ['1', '2', '3']) await spawn($, id)
  await finish($, '1')
  expect(await count($)).toBe('1/8')
  const texts = await panel($)
  expect(texts).toContain('Planned · 5')
  expect(texts).toContain('Plan')
})

test('unit: a second round of a task is one more run, and the panel plans the same one', async ($, on) => {
  session(on)
  await plan($, 3)
  for (const [id, title] of [['a', 'Task 1'], ['b', 'Task 1'], ['c', 'Task 2']] as const) {
    await spawn($, id, title)
    await finish($, id)
  }
  expect(await count($)).toBe('3/4')
  expect(await panel($)).toContain('Planned · 1')
})

test('unit: two workers at 5/8 and 2/5 read 0/2, a fourth keeps the unit, the last end reads all', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await $.tool.call({ tool: STEP, agentId: 'a', total: 8, done: 5 } as never)
  await $.tool.call({ tool: STEP, agentId: 'b', total: 5, done: 2 } as never)
  expect(await count($)).toBe('0/2')
  await spawn($, 'c')
  await spawn($, 'd')
  expect(await count($)).toBe('0/4')
  for (const id of ['a', 'b', 'c', 'd']) await finish($, id)
  expect(await count($)).toBe('4/4')
})

test('unit: a failed run is counted', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await finish($, 'a', 'error')
  expect(await count($)).toBe('1/1')
})

test('unit: done, total and finished reported for a list never move its number', async ($, on) => {
  session(on)
  await plan($, 2)
  await spawn($, '1')
  await spawn($, '2')
  await finish($, '1')
  for (const input of [{ done: 2, total: 9 }, { done: 0, phase: 'review' }, { finished: true }]) {
    await progress($, input)
    expect(await count($)).toBe('1/2')
  }
})

test('unit: nor the number of a wave with no list, a new title included', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await finish($, 'a')
  for (const input of [{ title: 'Other', total: 9, done: 7 }, { done: 7, total: 9 }, { title: 'Third', finished: true }]) {
    await progress($, input)
    expect(await count($)).toBe('1/2')
  }
})

test('unit: finished: true changes nothing on the call; the list ends at the next main turn end with no run active', async ($, on) => {
  session(on)
  await plan($, 8)
  for (const id of ['1', '2', '3']) await spawn($, id)
  await finish($, '1')
  await progress($, { finished: true })
  expect(await count($)).toBe('1/8')
  expect(await panel($)).toContain('Planned · 5')
  // A marked list is still open: the panel keeps the flow's name
  expect(await panel($)).toMatch(/(^| )Plan \|/)
  // Runs still at work hold the marked list
  await turnEnd($)
  expect(await count($)).toBe('1/8')
  await finish($, '2')
  await finish($, '3')
  await turnEnd($)
  expect(await count($)).toBe('3/3')
  expect(await panel($)).not.toContain('Planned')
})

test('unit: a marked list with no run yet goes at that turn end', async ($, on) => {
  session(on)
  await plan($, 3)
  await progress($, { finished: true })
  expect(await panel($)).toContain('Planned · 3')
  await turnEnd($)
  expect(await panel($)).not.toContain('Planned')
  await spawn($, 'x')
  expect(await count($)).toBe('0/1')
})

test('unit: tasks sent again take a finished back, so a list with no run yet waits again', async ($, on) => {
  session(on)
  await plan($, 3)
  await progress($, { finished: true })
  await plan($, 3)
  await turnEnd($)
  await spawn($, '1')
  expect(await count($)).toBe('0/3')
})

test('unit: a plan shown before approval outlives that turn and counts its first run', async ($, on) => {
  const clock = session(on)
  await spawn($, 'old', 'Old run')
  await finish($, 'old')
  clock.now += 1000
  await plan($, 3)
  await turnEnd($)
  await spawn($, '1')
  expect(await count($)).toBe('0/3')
})

test('unit: a run the list does not name joins a waiting list, which ends at that turn end', async ($, on) => {
  session(on)
  await plan($, 3)
  await turnEnd($)
  await spawn($, 'x', 'Something else')
  expect(await count($)).toBe('0/4')
  await finish($, 'x')
  await turnEnd($)
  expect(await count($)).toBe('1/1')
  expect(await panel($)).not.toContain('Planned')
})

for (const [name, spawnFirst] of [['before the turn end', false], ['after it', true]] as const) {
  test(`unit: a closing call repeating tasks with finished, ${name}, keeps the row and the panel`, async ($, on) => {
    session(on)
    await plan($, 2)
    for (const id of ['1', '2']) await spawn($, id)
    for (const id of ['1', '2']) await finish($, id)
    if (spawnFirst) await turnEnd($)
    await progress($, { title: 'Plan', tasks: titles(3), total: 2, done: 2, finished: true })
    expect(await count($)).toBe('2/2')
    expect(await panel($)).toContain('Task 1')
  })
}

test('unit: one closing call with tasks and finished over a wave starts no list', async ($, on) => {
  session(on)
  await spawn($, 'a', 'Old run')
  await finish($, 'a')
  await progress($, { title: 'Plan', tasks: titles(1), finished: true })
  expect(await count($)).toBe('1/1')
  const texts = await panel($)
  expect(texts).toContain('Old run')
  expect(texts).not.toContain('Planned')
})

// ---- the list ----

test('unit: tasks sent again under the same title, or none, keep the count', async ($, on) => {
  session(on)
  await plan($, 8)
  for (const id of ['1', '2', '3']) await spawn($, id)
  for (const id of ['1', '2', '3']) await finish($, id)
  expect(await count($)).toBe('3/8')
  await plan($, 8)
  expect(await count($)).toBe('3/8')
  await progress($, { tasks: titles(9) })
  expect(await count($)).toBe('3/9')
})

test('unit: a new title starts a new list', async ($, on) => {
  session(on)
  await plan($, 8)
  await spawn($, '1')
  await finish($, '1')
  await plan($, 2, 'Other')
  // No run of it yet: no row
  expect(await count($)).toBeNull()
  await spawn($, 'x', 'Task 2')
  expect(await count($)).toBe('0/2')
})

test('unit: a run that had ended before the list was reported is never counted', async ($, on) => {
  session(on)
  await spawn($, 'a', 'Task 1')
  await finish($, 'a')
  // No title: the runs of the list are not cleared
  await progress($, { tasks: titles(2) })
  expect(await count($)).toBeNull()
  await spawn($, 'b', 'Task 2')
  expect(await count($)).toBe('0/2')
  // Task 1's ended run is not the list's: the panel still plans it, as the row waits for it
  expect(await panel($)).toContain('Planned · 1')
})

test('unit: a run at work when the list arrives is counted', async ($, on) => {
  session(on)
  await spawn($, 'a', 'Task 1')
  await plan($, 2)
  expect(await count($)).toBe('0/2')
  await finish($, 'a')
  expect(await count($)).toBe('1/2')
})

test('unit: a run that ended before the list counts once a follow-up works it again', async ($, on) => {
  const clock = session(on)
  await spawn($, 'a')
  await finish($, 'a')
  await progress($, { tasks: titles(2) })
  await modelStep($, 'a')
  expect(await count($)).toBe('0/3')
  clock.now += 1000
  await finish($, 'a')
  expect(await count($)).toBe('1/3')
})

test('unit: the list ends at a main turn end with no run at work, and later runs count as a wave', async ($, on) => {
  const clock = session(on)
  await plan($, 3)
  for (const [id, want] of [['1', '1/3'], ['2', '2/3'], ['3', '3/3']] as const) {
    clock.now += 1000
    await spawn($, id)
    await finish($, id)
    expect(await count($)).toBe(want)
  }
  await turnEnd($)
  expect(await count($)).toBe('3/3')
  clock.now += 1000
  await spawn($, 'd')
  expect(await count($)).toBe('0/1')
  await finish($, 'd')
  expect(await count($)).toBe('1/1')
})

test('unit: the tasks still waiting go with the list', async ($, on) => {
  session(on)
  await plan($, 3)
  await spawn($, '1')
  await finish($, '1')
  // The subagent's own turn end ended nothing
  expect(await count($)).toBe('1/3')
  await turnEnd($)
  expect(await count($)).toBe('1/1')
})

test('unit: a run that ends while the main session idles holds the count until its next turn end', async ($, on) => {
  session(on)
  await plan($, 3)
  await spawn($, '1')
  await turnEnd($)
  expect(await count($)).toBe('0/3')
  await finish($, '1')
  expect(await count($)).toBe('1/3')
  await turnEnd($)
  expect(await count($)).toBe('1/1')
})

test('unit: a late done or finished leaves an ended list as it was', async ($, on) => {
  const clock = session(on)
  await plan($, 3)
  for (const id of ['1', '2']) {
    clock.now += 1000
    await spawn($, id)
    await finish($, id)
  }
  await turnEnd($)
  for (const input of [{ done: 3 }, { finished: true }]) {
    await progress($, input)
    expect(await count($)).toBe('2/2')
  }
})

test('unit: a follow-up to a run of an ended list keeps that list', async ($, on) => {
  const clock = session(on)
  await plan($, 2)
  for (const id of ['1', '2']) {
    clock.now += 1000
    await spawn($, id)
    await finish($, id)
  }
  await turnEnd($)
  await modelStep($, '1')
  expect(await count($)).toBe('1/2')
})

test('unit: tasks sent again after a list ended reopen it with its runs', async ($, on) => {
  const clock = session(on)
  await plan($, 8)
  for (const id of ['1', '2', '3']) {
    clock.now += 1000
    await spawn($, id)
    await finish($, id)
  }
  await turnEnd($)
  expect(await count($)).toBe('3/3')
  for (const input of [{ title: 'Plan', tasks: titles(8) }, { tasks: titles(8) }]) {
    await progress($, input)
    expect(await count($)).toBe('3/8')
  }
  expect(await panel($)).toContain('Task 1')
})

test('unit: a new title over an ended list starts fresh', async ($, on) => {
  session(on)
  await plan($, 2)
  await spawn($, '1')
  await finish($, '1')
  await turnEnd($)
  await plan($, 2, 'Other')
  expect(await count($)).toBeNull()
  await spawn($, 'b', 'Task 2')
  expect(await count($)).toBe('0/2')
})

test('unit: tasks after a new wave replaced an ended list start fresh', async ($, on) => {
  const clock = session(on)
  await plan($, 2)
  await spawn($, '1')
  await finish($, '1')
  await turnEnd($)
  clock.now += 1000
  await spawn($, 'x', 'Loose')
  await finish($, 'x')
  await plan($, 2)
  expect(await count($)).toBeNull()
  await spawn($, 'b', 'Task 2')
  expect(await count($)).toBe('0/2')
})

test('unit: a late finished does not mark the list a new title brings', async ($, on) => {
  session(on)
  await progress($, { title: 'T', phase: 'plan' })
  await progress($, { finished: true })
  await progress($, { title: 'T', tasks: titles(2) })
  await turnEnd($)
  await spawn($, '1')
  expect(await count($)).toBe('0/2')
})

test('unit: a new titled list over an earlier list clears the panel of its finished runs', async ($, on) => {
  const clock = session(on)
  await progress($, { title: 'One', tasks: titles(1) })
  await spawn($, 'old', 'Old run')
  await finish($, 'old')
  clock.now += 1000
  await progress($, { title: 'Two', tasks: titles(2) })
  expect(await panel($)).not.toContain('Old run')
})

test('unit: the dismiss ends the list', async ($, on) => {
  const clock = session(on)
  await plan($, 3)
  await spawn($, '1')
  await dismiss($)
  expect(await count($)).toBeNull()
  await finish($, '1')
  clock.now += 1000
  await spawn($, 'b')
  expect(await count($)).toBe('0/1')
})

test('unit: a list shows its run even from a wave the dismiss hid', async ($, on) => {
  session(on)
  await spawn($, 'a', 'Task 1')
  await dismiss($)
  expect(await count($)).toBeNull()
  await plan($, 2)
  expect(await count($)).toBe('0/2')
})

// ---- the reports ----

test('unit: every old shape of progress answers ok', async ($, on) => {
  session(on)
  for (const input of [{ done: 1 }, { total: 3 }, { phase: 'review' }, { finished: true }, { title: 'T' }, {}]) {
    expect(await progress($, input)).toMatchObject({ result: 'ok' })
  }
})

test('unit: a denied delegation leaves no run', async ($, on) => {
  session(on, true)
  await spawn($, 'a')
  expect(await panel($)).toContain('No subagents yet.')
  expect(await count($)).toBeNull()
})

// ---- the panel at a new list ----

for (const [name, first] of [['in one call', false], ['title first, tasks second', true]] as const) {
  test(`unit: a new list clears the panel's finished runs, ${name}`, async ($, on) => {
    const clock = session(on)
    await spawn($, 'old', 'Old run')
    await finish($, 'old')
    await spawn($, 'live', 'Live run')
    clock.now += 1000
    if (first) await progress($, { title: 'New flow', phase: 'plan' })
    await progress($, { title: 'New flow', tasks: titles(2) })
    const texts = await panel($)
    expect(texts).not.toContain('Old run')
    expect(texts).toContain('Live run')
  })
}

// ---- an ended list, and lists with no counted run ----

// Eight tasks, three runs ended, then the main turn end: the list is ended at 3/3
async function ended($: Engine, clock: { now: number }, title?: string) {
  await progress($, { ...(title ? { title } : {}), tasks: titles(8) })
  for (const id of ['1', '2', '3']) {
    clock.now += 1000
    await spawn($, id)
    await finish($, id)
  }
  await turnEnd($)
}

test('unit: a second turn end over an ended list leaves it, so a later wave keeps its own count', async ($, on) => {
  const clock = session(on)
  await ended($, clock, 'Plan')
  clock.now += 1000
  await spawn($, 'z')
  await finish($, 'z')
  expect(await count($)).toBe('1/1')
  await turnEnd($)
  expect(await count($)).toBe('1/1')
})

test('unit: an older ended run left in the panel does not end a list with no run', async ($, on) => {
  const clock = session(on)
  await spawn($, 'old', 'Old run')
  await finish($, 'old')
  clock.now += 1000
  await progress($, { tasks: titles(3) })
  await turnEnd($)
  await spawn($, '1')
  expect(await count($)).toBe('0/3')
})

test('unit: the dismiss drops an ended list, so the same tasks start fresh', async ($, on) => {
  const clock = session(on)
  await ended($, clock, 'Plan')
  await dismiss($)
  expect(await count($)).toBeNull()
  await plan($, 8)
  clock.now += 1000
  await spawn($, '4')
  expect(await count($)).toBe('0/8')
})

test('unit: an ended list beside an older run it never counted still shows', async ($, on) => {
  const clock = session(on)
  await spawn($, 'old', 'Old run')
  await finish($, 'old')
  clock.now += 1000
  await ended($, clock)
  expect(await count($)).toBe('3/3')
})

test('unit: the flow name leaves the panel when its list ends', async ($, on) => {
  const clock = session(on)
  await ended($, clock, 'Zeta')
  expect(await panel($)).not.toContain('Zeta')
})

test('unit: a finished flow that only had a title has no name in the panel, and untitled tasks take none from it', async ($, on) => {
  session(on)
  await progress($, { title: 'Zeta', phase: 'plan' })
  expect(await panel($)).toContain('Zeta')
  await progress($, { finished: true })
  expect(await panel($)).not.toContain('Zeta')
  await progress($, { tasks: titles(2) })
  expect(await panel($)).not.toContain('Zeta')
})

test('unit: a closing call’s title is ignored', async ($, on) => {
  session(on)
  await plan($, 2)
  await progress($, { title: 'Other', finished: true })
  const texts = await panel($)
  expect(texts).toContain('Plan')
  expect(texts).not.toContain('Other')
})

// ---- what the panel keeps at a list ----

for (const [name, report] of [['a phase', { phase: 'plan' }], ['a done count', { done: 1 }]] as const) {
  test(`unit: untitled tasks after a call with only ${name} clear no finished run`, async ($, on) => {
    const clock = session(on)
    await spawn($, 'old', 'Old run')
    await finish($, 'old')
    clock.now += 1000
    await progress($, report)
    await progress($, { tasks: titles(2) })
    expect(await panel($)).toContain('Old run')
  })
}

for (const [name, tasks] of [['the same title', { title: 'New flow', tasks: titles(2) }], ['no title', { tasks: titles(2) }]] as const) {
  test(`unit: tasks with ${name} keep the runs that ended after the title-only call`, async ($, on) => {
    const clock = session(on)
    await spawn($, 'old', 'Old run')
    await finish($, 'old')
    await spawn($, 'live', 'Live at the title')
    clock.now += 1000
    await progress($, { title: 'New flow', phase: 'plan' })
    clock.now += 1000
    await spawn($, 'r', 'Research run')
    await finish($, 'r')
    await finish($, 'live')
    clock.now += 1000
    await progress($, tasks)
    const texts = await panel($)
    expect(texts).not.toContain('Old run')
    expect(texts).toContain('Research run')
    expect(texts).toContain('Live at the title')
  })
}

test('unit: a turn end does not take a later wave into an ended list, a follow-up to its run included', async ($, on) => {
  const clock = session(on)
  await progress($, { title: 'Plan', tasks: titles(1) })
  await spawn($, '1')
  await finish($, '1')
  await turnEnd($)
  clock.now += 1000
  await spawn($, 'z')
  await modelStep($, '1')
  await finish($, '1')
  await finish($, 'z')
  await turnEnd($)
  clock.now += 1000
  await progress($, { tasks: titles(4, 11) })
  await spawn($, 'n', 'Task 11')
  expect(await count($)).toBe('0/4')
})

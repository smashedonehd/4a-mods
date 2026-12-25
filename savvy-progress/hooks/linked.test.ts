import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

// A session a chat starts with the desktop app's `start_session`: the app gives it an
// environment of its own, so it finds the chat through `link/<its local_ id>` in the store.

const PLUGIN = 'savvy-progress'
const PROGRESS = 'mcp__savvy-progress__progress'
const STEP = 'mcp__savvy-progress__step'
const START = 'mcp__ccd_session__start_session'
const HOST = 'local_00000000-0000-4000-8000-000000000001'
const HOST2 = 'local_00000000-0000-4000-8000-000000000002'
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as const
const band = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} }
const T0 = Date.parse('2026-12-23T10:00:00Z')
const link = { parent: 'P', title: 'Agents panel', at: T0 }
const record = { title: 'Agents panel', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0, isLinked: true }
// As since 1.17.1; `record` is an older version's
const hosted = { ...record, host: HOST }
const clicked = (title: string, host = HOST) => `<system-reminder>\nThe user started your proposal task_ab12cd34 ("${title}") as session ${host}. It runs on its own; a note reaches you when it ends a turn.\n</system-reminder>`
const started = (title: string, host = HOST) => `Started session "${title}" (session_id: ${host}, name: panel). It runs on its own; you get a note here when its turn ends.`

type AgentRow = { id: string; status: string; endedAt?: number; isPast?: boolean }

// One session: its id can change (a /clear), its environment keeps what the mod sets, and
// the app's tool answers with `answer`. A reload is a new session over the same store and env.
function session(on: On, id: string, env: Record<string, string | undefined> = {}, entries: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: T0 })
  const store = new Map(Object.entries(entries))
  const s = { id, answer: '', clock, env, store, calls: [] as Record<string, unknown>[], entered: [] as { context?: readonly string[] }[], agents: [] as AgentRow[], onRows: () => {}, onFlow: async () => {}, isLocked: false, wipe: () => {} }
  // A /clear empties the state: each value reads as not set until its next write
  let written: Set<string> | null = null
  s.wipe = () => {
    written = new Set()
    s.agents = []
  }
  on('state.get', async (_$, e, next) => {
    const isGone = written !== null && !written.has(e.key)
    const got = (await next(e)) as { value: { version: number } }
    return (isGone ? { value: { version: got.value.version } } : got) as never
  })
  on('store.get', (_$, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_$, e) => {
    store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } } as never
  })
  on('store.delete', (_$, e) => {
    if (s.isLocked) throw new Error('the store is locked')
    store.delete(e.key)
    return { value: {} } as never
  })
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  on('tool.register', () => ({ value: {} }) as never)
  on('command.register', () => ({ value: {} }) as never)
  on('env.get', (_$, e) => ({ value: env[e.name] }) as never)
  on('env.set', (_$, e) => {
    env[e.name] = e.value
    return { value: {} } as never
  })
  on('state.set', async (_$, e, next) => {
    written?.add(e.key)
    if (e.key === 'flow') await s.onFlow()
    if (e.key === 'agents') {
      s.agents = e.value as AgentRow[]
      s.onRows()
    }
    return next(e)
  })
  on('session.id', () => ({ value: s.id }) as never)
  on('session.model', () => ({ value: 'claude-haiku-5-5' }) as never)
  on('session.start', () => ({ cwd: '.' }) as never)
  on('session.end', () => ({ sessionId: s.id }) as never)
  on('classic.SessionStart', () => ({}) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('prompt.submit', (_$, e) => {
    s.entered.push(e)
    return { text: e.text } as never
  })
  on('tool.call', (_$, e) => {
    s.calls.push(e as never)
    return { result: [{ type: 'text', text: s.answer }], text: s.answer } as never
  })
  on('turn.start', () => ({ turnId: 'turn' }) as never)
  on('turn.step', async function* () {
    return { turnId: 'turn', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { model: 'claude-haiku-5-5', input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never
  })
  on('turn.complete', () => ({ text: '' }) as never)
  return s
}

const start = ($: Engine, isInteractive = false) => $.session.start({ cwd: '.', surface: null, isInteractive } as never)
const startTurn = ($: Engine) => ($.turn.start as (e: unknown) => Promise<unknown>)({ turnId: 'turn' })
const endTurn = ($: Engine, reason = 'answer') => ($.turn.complete as (e: unknown) => Promise<unknown>)({ reason, answer: 'ok' })
const request = async ($: Engine) => {
  for await (const _ of ($.turn.step as (e: unknown) => AsyncIterable<unknown>)({ turnId: 'turn', index: 0, model: 'claude-haiku-5-5', messageCount: 1 })) void _
}
const submit = ($: Engine, text: string, origin: object = { kind: 'sdk' }, more: object = {}) => ($.prompt.submit as (e: unknown) => Promise<unknown>)({ text, wait: false, origin, ...more })
const call = ($: Engine, input: object) => $.tool.call(input as never)
// `ending` is what happens before the engine empties the state, `starting` what happens after
const clear = async ($: Engine, s: { id: string; wipe: () => void }, id: string, { ending, starting }: { ending?: () => Promise<unknown>; starting?: () => Promise<unknown> } = {}) => {
  await $.session.end({ reason: 'clear', sessionId: s.id } as never)
  await ending?.()
  s.wipe()
  await starting?.()
  s.id = id
  await $.classic.SessionStart({ source: 'clear' } as never)
}
const shown = (s: { agents: AgentRow[] }) => s.agents.map(a => `${a.id} ${a.status}`)
// What the row above the prompt counts; undefined when it is not drawn
const label = async ($: Engine) => {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })
  const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.find(t => /^\d+\/\d+ steps$/.test(t))
}

// ---- the chat that starts it ----

test('linked: a chat leaves a link for the session it started, and the call goes on as it was', async ($, on) => {
  const s = session(on, 'P')
  await start($)
  s.answer = started('Agents "panel"')
  const input = { tool: START, initiation: 'user_asked', title: 'Agents "panel"', prompt: 'Build it', background: 'b'.repeat(90) }
  expect(await call($, input)).toMatchObject({ text: s.answer })
  expect(s.store.get(`link/${HOST}`)).toEqual({ parent: 'P', title: 'Agents "panel"', at: T0 })
  // Auto mode refuses a call a hook changed
  expect(s.calls[0]).toMatchObject(input)
})

test('linked: a proposal started by its id links the session under the title the app names', async ($, on) => {
  const s = session(on, 'P')
  await start($)
  s.answer = started('Proposed work')
  await call($, { tool: START, proposal_id: 'task_ab12cd34' })
  expect(s.store.get(`link/${HOST}`)).toMatchObject({ parent: 'P', title: 'Proposed work' })
})

test('linked: no link for another machine, an offer, a waiting card, a refusal or an id of another shape', async ($, on) => {
  const s = session(on, 'P')
  await start($)
  const links = () => [...s.store.keys()].filter(k => k.startsWith('link/'))
  for (const [input, answer] of [
    [{ initiation: 'user_asked', target: 'cloud' }, started('T')],
    [{ initiation: 'user_asked', target: 'ssh', host: 'box' }, started('T')],
    [{ initiation: 'offer', title: 'T' }, 'The user chose "T" — the session is already opening for "T" (task_id: task_ab12cd34). Write its brief now.'],
    [{ initiation: 'own_initiative' }, 'Proposed "T" (task_id: task_ab12cd34). The user sees a card and nothing runs until they start it.'],
    [{ initiation: 'user_asked' }, `Not started: ${started('T')}`],
    [{ initiation: 'user_asked' }, started('T', 'local_../../cli/Q')],
  ] as const) {
    s.answer = answer
    await call($, { tool: START, ...input })
    expect(links()).toEqual([])
  }
})

test('linked: a card the person clicked is linked by the app’s note in the next prompt', async ($, on) => {
  const s = session(on, 'P')
  await start($)
  const note = `The user started your proposal task_ab12cd34 ("Fix the tower") as session ${HOST}. It runs on its own; a note reaches you when it ends a turn.`
  // The same words in what a person pastes are not the app's
  await submit($, `Look at this line:\n${note}`)
  expect(s.store.has(`link/${HOST}`)).toBe(false)
  await submit($, `<system-reminder>\n${note}\n</system-reminder>\nGo on`)
  expect(s.store.get(`link/${HOST}`)).toMatchObject({ parent: 'P', title: 'Fix the tower' })
})

test('linked: a prompt links by the app’s note only, takes no other chat’s session, and at most 20', async ($, on) => {
  const theirs = { ...link, parent: 'Q', title: 'Theirs' }
  const s = session(on, 'P', {}, { [`link/${HOST2}`]: theirs })
  await start($)
  await submit($, started('Pasted result'))
  expect(s.store.has(`link/${HOST}`)).toBe(false)
  await submit($, `${clicked('First')}\n${clicked('Mine now', HOST2)}`)
  expect(s.store.get(`link/${HOST}`)).toMatchObject({ parent: 'P', title: 'First' })
  expect(s.store.get(`link/${HOST2}`)).toEqual(theirs)
  await submit($, Array.from({ length: 50 }, (_, i) => clicked('Many', `local_00000000-0000-4000-9000-0000000000${10 + i}`)).join('\n'))
  expect([...s.store.keys()].filter(k => k.includes('-9000-')).length).toBe(20)
})

test('linked: a long title is cut', async ($, on) => {
  const s = session(on, 'P')
  await start($)
  s.answer = started('x'.repeat(300))
  await call($, { tool: START, initiation: 'user_asked' })
  expect((s.store.get(`link/${HOST}`) as { title: string }).title.length).toBe(120)
})

test('linked: a new turn that begins while the chat draws the last one’s end is not lost', async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': { ...record, status: 'done', endedAt: T0 } })
  await start($)
  s.onRows = () => {
    s.onRows = () => {}
    s.store.set('cli/P/C', { ...record, at: s.clock.now() })
  }
  await s.clock.advance(6000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:C running'])
})

test('linked: a finished row shows done though its record cannot be deleted yet', async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': record })
  await start($)
  await s.clock.advance(5000)
  s.isLocked = true
  s.store.set('cli/P/C', { ...record, status: 'done', endedAt: T0 })
  await s.clock.advance(1000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:C done'])
  s.isLocked = false
  await s.clock.advance(5000)
  expect(s.store.has('cli/P/C')).toBe(false)
})

test('linked: after a /clear the chat’s links name the id its workers report to', async ($, on) => {
  const s = session(on, 'P')
  await start($)
  await clear($, s, 'P2')
  s.answer = started('Later')
  await call($, { tool: START, initiation: 'user_asked', title: 'Later', prompt: 'p' })
  expect(s.store.get(`link/${HOST}`)).toMatchObject({ parent: 'P' })
})

test('linked: a linked session’s new turn joins the current wave; an env worker’s row keeps its place', async ($, on) => {
  const other = { ...record, title: 'Other', isLinked: undefined }
  const s = session(on, 'P', {}, { 'cli/P/C': { ...record, status: 'done' }, 'cli/P/E': { ...other, status: 'done' }, 'cli/P/X': other })
  await start($)
  await s.clock.advance(5000)
  expect(s.agents.map(a => a.id)).toEqual(['cli:C', 'cli:E', 'cli:X'])
  s.store.set('cli/P/C', { ...record, at: s.clock.now() })
  s.store.set('cli/P/E', { ...other, at: s.clock.now() })
  await s.clock.advance(1000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:E running', 'cli:X running', 'cli:C running'])
})

// The person opens its transcript and writes to it from the panel's row, also after its turn
test('linked: a finished session keeps its row over a new list, uncounted until it works again; a finished terminal worker goes', async ($, on) => {
  const other = { ...record, title: 'Other', isLinked: undefined }
  const end = { status: 'done', endedAt: T0 + 1000 }
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, ...end }, 'cli/P/E': { ...other, ...end }, 'cli/P/X': other })
  await start($)
  await s.clock.advance(5000)
  expect(await label($)).toBe('2/3 steps')
  await call($, { tool: PROGRESS, title: 'New', tasks: [{ title: 'Agents panel', tier: 'light' }] })
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:C done', 'cli:X running'])
  expect(await label($)).toBe('0/2 steps')
  // With no list the row counts the wave, which X shares with it
  await call($, { tool: PROGRESS, title: 'Newer' })
  expect(await label($)).toBe('0/1 steps')
  s.store.set('cli/P/C', { ...hosted, at: s.clock.now() })
  await s.clock.advance(1000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:X running', 'cli:C running'])
  expect(await label($)).toBe('0/2 steps')
})

test('linked: a kept row adds no cost and no round to the new list, and a turn too short to be seen puts it last', async ($, on) => {
  const other = { ...record, title: 'Other', isLinked: undefined }
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, status: 'done', endedAt: T0 + 1000, tokens: 5000 }, 'cli/P/X': other })
  await start($)
  await s.clock.advance(5000)
  await call($, { tool: PROGRESS, title: 'New', tasks: [{ title: 'Agents panel', tier: 'light' }] })
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /^≈\$0\.00 · 0 tokens/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', text: /Finished · 1/ })).toBeDefined()
  await ui.unmount()
  s.store.set('cli/P/W', { ...record, isLinked: undefined, startedAt: s.clock.now(), at: s.clock.now() })
  await s.clock.advance(1000)
  expect(s.agents.at(-1)).toMatchObject({ id: 'cli:W', round: 1 })
  s.store.set('cli/P/C', { ...hosted, status: 'done', endedAt: s.clock.now() })
  await s.clock.advance(1000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:X running', 'cli:W running', 'cli:C done'])
  // The second run of its title now
  expect(s.agents.at(-1)).toMatchObject({ round: 2 })
})

test('linked: an end read while the new list is written stays out of its count', async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': hosted, 'cli/P/X': { ...record, title: 'Other', isLinked: undefined } })
  await start($)
  await s.clock.advance(5000)
  s.onFlow = async () => {
    s.onFlow = async () => {}
    s.store.set('cli/P/C', { ...hosted, status: 'done', endedAt: T0 + 4000 })
    await s.clock.advance(1000)
  }
  await call($, { tool: PROGRESS, title: 'New', tasks: [{ title: 'Build it', tier: 'light' }] })
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })
  expect(await ui.find({ text: /^0\/2 steps$/ })).toBeDefined()
  await ui.unmount()
})

test('linked: a session cleared again and again keeps one row over new lists, that of its newest id', async ($, on) => {
  const done = (endedAt: number, more: object = {}) => ({ ...hosted, status: 'done', endedAt, ...more })
  // Read in the store's order, the newest id first; D is another session, E one of an older version
  const s = session(on, 'P', {}, { 'cli/P/D': done(T0 + 1000, { host: HOST2 }), 'cli/P/C3': done(T0 + 3000), 'cli/P/C2': done(T0 + 2000), 'cli/P/C': done(T0 + 1000), 'cli/P/E': { ...record, status: 'done', endedAt: T0 + 1000 } })
  const ids = () => s.agents.map(a => `${a.id} ${a.status}`)
  const list = (title: string) => call($, { tool: PROGRESS, title, tasks: [{ title: 'Build it', tier: 'light' }] })
  await start($)
  await s.clock.advance(5000)
  expect(ids().length).toBe(5)
  await list('New')
  expect(ids()).toEqual(['cli:D done', 'cli:C3 done'])
  // A record whose delete failed does not take the kept row
  s.store.set('cli/P/C2', done(T0 + 2000))
  await s.clock.advance(5000)
  expect(ids()).toEqual(['cli:D done', 'cli:C3 done'])
  // Its next id takes the kept row's place at once
  s.store.set('cli/P/C4', { ...hosted, startedAt: s.clock.now(), at: s.clock.now() })
  await s.clock.advance(5000)
  expect(ids()).toEqual(['cli:D done', 'cli:C4 running'])
  s.store.set('cli/P/C4', done(s.clock.now()))
  await list('Newer')
  expect(ids()).toEqual(['cli:D done', 'cli:C4 done'])
})

test('linked: a crashed session whose record is still in the store stays out of the wave after a new list', async ($, on) => {
  const at = T0 - 31 * 60_000
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, startedAt: at, at }, 'cli/P/X': { ...record, title: 'Other', isLinked: undefined, startedAt: at } })
  await start($)
  await s.clock.advance(5000)
  await call($, { tool: PROGRESS, title: 'New', tasks: [{ title: 'Build it', tier: 'light' }] })
  await s.clock.advance(5000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:C failed', 'cli:X running'])
  await call($, { tool: PROGRESS, title: 'No list yet' })
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })
  expect(await ui.find({ text: /^0\/1 steps$/ })).toBeDefined()
  await ui.unmount()
})

test('linked: the record a crash left under an older id takes no kept row, and no count once the session works again', async ($, on) => {
  // Given up for dead after the first look, 30 minutes from its last write
  const at = T0 + 8000 - 30 * 60_000
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, startedAt: at, at }, 'cli/P/C2': { ...hosted, status: 'done', endedAt: T0 } })
  await start($)
  await s.clock.advance(5000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:C running', 'cli:C2 done'])
  await s.clock.advance(5000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:C failed', 'cli:C2 done'])
  await call($, { tool: PROGRESS, title: 'New', tasks: [{ title: 'Build it', tier: 'light' }] })
  await s.clock.advance(5000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:C2 done'])
  // The second list has not seen that record, so it could not skip it
  await call($, { tool: PROGRESS, title: 'Newer', tasks: [{ title: 'Build it', tier: 'light' }] })
  s.store.set('cli/P/C2', { ...hosted, startedAt: s.clock.now(), at: s.clock.now() })
  await s.clock.advance(5000)
  expect(s.agents.map(a => `${a.id} ${a.status}`)).toEqual(['cli:C2 running'])
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })
  expect(await ui.find({ text: /^0\/2 steps$/ })).toBeDefined()
  await ui.unmount()
})

test('linked: a session cleared while a list runs keeps its count of rounds, and only its live row over the next list', async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': hosted })
  const list = (title: string) => call($, { tool: PROGRESS, title, tasks: [{ title: 'Build it', tier: 'light' }] })
  await start($)
  await list('New')
  s.store.set('cli/P/C', { ...hosted, status: 'done', endedAt: s.clock.now() })
  s.store.set('cli/P/C2', { ...hosted, startedAt: s.clock.now() })
  await s.clock.advance(5000)
  s.store.set('cli/P/C2', { ...hosted, startedAt: T0, stepDone: 1, stepTotal: 2 })
  await list('Newer')
  expect(s.agents).toMatchObject([{ id: 'cli:C2', status: 'running', round: 2, stepDone: 1 }])
})

test('linked: a link nobody used for 30 days goes', async ($, on) => {
  const day = 24 * 3_600_000
  const s = session(on, 'P', {}, { 'link/local_old': { ...link, at: T0 - 31 * day }, 'link/local_new': { ...link, at: T0 - 29 * day } })
  await start($)
  expect([...s.store.keys()]).toEqual(['link/local_new'])
})

// ---- a /clear of the chat that started it ----

test('linked: a session idle at a /clear is listed right after it as it was, once and uncounted, over later clears too', async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, status: 'failed', endedAt: T0 + 1000, tokens: 5000, steps: 7, stepDone: 2, stepTotal: 4, stepNote: 'reading' } })
  await start($)
  await s.clock.advance(5000)
  const row = s.agents[0]!
  expect(row).toMatchObject({ id: 'cli:C', status: 'failed', tokens: 5000 })
  for (const id of ['P2', 'P3', 'P4']) {
    await clear($, s, id)
    expect(s.agents).toEqual([{ ...row, isPast: true }])
    expect(await label($)).toBeUndefined()
    await s.clock.advance(6000)
    expect(s.agents).toEqual([{ ...row, isPast: true }])
  }
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Agents panel/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', text: /Finished · 1/ })).toBeDefined()
  expect(await ui.find({ text: /^≈\$0\.00 · 0 tokens/ })).toBeDefined()
  await ui.unmount()
})

test('linked: a session at work at a /clear has one row after it, which ends with its turn', async ($, on) => {
  // Its row from before a clear of its own does not come back beside it
  const s = session(on, 'P', {}, { 'cli/P/C0': { ...hosted, status: 'done', endedAt: T0 - 1000 }, 'cli/P/C': hosted })
  await start($)
  await s.clock.advance(5000)
  await clear($, s, 'P2')
  expect(shown(s)).toEqual([])
  await s.clock.advance(5000)
  expect(shown(s)).toEqual(['cli:C running'])
  expect(await label($)).toBe('0/1 steps')
  s.store.set('cli/P/C', { ...hosted, status: 'done', endedAt: s.clock.now() })
  await s.clock.advance(1000)
  expect(shown(s)).toEqual(['cli:C done'])
  expect(await label($)).toBe('1/1 steps')
})

for (const id of ['C', 'C2']) test(`linked: idle at a /clear, its next turn under the id ${id} runs in the same one row, counted again`, async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, status: 'done', endedAt: T0 + 1000 } })
  await start($)
  await s.clock.advance(5000)
  await clear($, s, 'P2')
  s.store.set(`cli/P/${id}`, { ...hosted, startedAt: s.clock.now(), at: s.clock.now() })
  await s.clock.advance(5000)
  expect(shown(s)).toEqual([`cli:${id} running`])
  expect(await label($)).toBe('0/1 steps')
  s.store.set(`cli/P/${id}`, { ...hosted, status: 'done', endedAt: s.clock.now() })
  await s.clock.advance(1000)
  expect(shown(s)).toEqual([`cli:${id} done`])
  await clear($, s, 'P3')
  expect(shown(s)).toEqual([`cli:${id} done`])
})

for (const when of ['before the state goes', 'after the state goes', 'unread until the clear is over']) test(`linked: a turn that ends during a /clear, ${when}, shows its end`, async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': hosted })
  await start($)
  await s.clock.advance(5000)
  const end = async () => {
    s.store.set('cli/P/C', { ...hosted, status: 'failed', endedAt: T0 + 5000, tokens: 900 })
    // Slow hooks of other mods: the chat looks twice
    if (!when.startsWith('unread')) await s.clock.advance(2000)
  }
  await clear($, s, 'P2', when.startsWith('before') ? { ending: end } : { starting: end })
  await s.clock.advance(5000)
  expect(s.agents).toMatchObject([{ id: 'cli:C', status: 'failed', endedAt: T0 + 5000, tokens: 900 }])
  await s.clock.advance(5000)
  expect(shown(s)).toEqual(['cli:C failed'])
  // It was at work when the clear began, so it counts as one that ends after it
  expect(await label($)).toBe('1/1 steps')
  expect(s.store.has('cli/P/C')).toBe(false)
})

test('linked: a turn that starts during a /clear is not doubled by the row from before', async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, status: 'done', endedAt: T0 + 1000 } })
  await start($)
  await s.clock.advance(5000)
  await clear($, s, 'P2', {
    starting: async () => {
      s.store.set('cli/P/C2', { ...hosted, startedAt: s.clock.now(), at: s.clock.now() })
      await s.clock.advance(5000)
    },
  })
  expect(shown(s)).toEqual(['cli:C2 running'])
})

test('linked: a /clear whose end never reached the mod brings back no row of the one before', async ($, on) => {
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, status: 'done', endedAt: T0 + 1000 } })
  await start($)
  await s.clock.advance(5000)
  await clear($, s, 'P2')
  expect(shown(s)).toEqual(['cli:C done'])
  // Slow hooks of other mods used up the end's short bound
  s.wipe()
  await $.classic.SessionStart({ source: 'clear' } as never)
  expect(shown(s)).toEqual([])
})

test('linked: the record a crash left under an older id takes no place of the row a /clear kept', async ($, on) => {
  const at = T0 - 31 * 60_000
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, startedAt: at, at }, 'cli/P/C2': { ...hosted, status: 'done', endedAt: T0 } })
  await start($)
  await s.clock.advance(5000)
  for (const [id, more] of [['P2', {}], ['P3', { starting: () => s.clock.advance(5000) }]] as const) {
    await clear($, s, id, more)
    await s.clock.advance(5000)
    expect(shown(s)).toEqual(['cli:C2 done'])
    expect(await label($)).toBeUndefined()
  }
})

test('linked: a /clear brings back no ended subagent, terminal worker or session of an older version, and counts what is at work alone', async ($, on) => {
  const end = { status: 'done', endedAt: T0 + 1000 }
  const s = session(on, 'P', {}, { 'cli/P/C': { ...hosted, ...end }, 'cli/P/E': { ...record, title: 'Terminal', isLinked: undefined, ...end }, 'cli/P/O': { ...record, title: 'Old', ...end } })
  on('agent.spawn', (_$, e) => ({ agentId: e.description, model: 'claude-sonnet-5-5' }) as never)
  on('agent.list', () => ({ value: ['a', 'b'].map(id => ({ id, description: id, type: 'general-purpose', status: id === 'a' ? 'running' : 'completed' })) }) as never)
  await start($)
  await s.clock.advance(5000)
  for (const id of ['a', 'b']) await ($.agent.spawn as (e: unknown) => Promise<unknown>)({ tool_use_id: id, subagentType: 'general-purpose', description: id, prompt: 'p' })
  await ($.turn.complete as (e: unknown) => Promise<unknown>)({ reason: 'answer', answer: 'ok', agentId: 'b' })
  expect(shown(s)).toEqual(['cli:C done', 'cli:E done', 'cli:O done', 'a running', 'b done'])
  await clear($, s, 'P2')
  await s.clock.advance(5000)
  expect(shown(s)).toEqual(['cli:C done', 'a running'])
  expect(await label($)).toBe('0/1 steps')
})

test('linked: a chat that is itself a linked session keeps the row of the one it started over its own /clear', async ($, on) => {
  const s = session(on, 'C', { CLAUDE_CODE_HOST_SESSION_ID: HOST }, { [`link/${HOST}`]: link, 'cli/C/W': { ...hosted, host: HOST2, title: 'Nested', status: 'done', endedAt: T0 } })
  await start($)
  await startTurn($)
  await s.clock.advance(5000)
  await endTurn($)
  await clear($, s, 'C2')
  expect(shown(s)).toEqual(['cli:W done'])
  await s.clock.advance(5000)
  expect(shown(s)).toEqual(['cli:W done'])
})

// ---- the session it started ----

const child = (on: On, entries: Record<string, unknown> = { [`link/${HOST}`]: link }, env: Record<string, string> = {}) =>
  session(on, 'C', { CLAUDE_CODE_HOST_SESSION_ID: HOST, ...env }, entries)

test('linked: it runs under the chat that started it from its first turn, with title and model', async ($, on) => {
  const s = child(on)
  await start($)
  // Its first turn is still to come
  expect(s.store.has('cli/P/C')).toBe(false)
  await startTurn($)
  expect(s.store.get('cli/P/C')).toMatchObject({ title: 'Agents panel', model: 'claude-haiku-5-5', status: 'running', startedAt: T0 })
  expect(await call($, { tool: STEP, done: 1, total: 4, note: 'reading' })).toMatchObject({ result: 'ok' })
  expect(s.store.get('cli/P/C')).toMatchObject({ stepDone: 1, stepTotal: 4, stepNote: 'reading' })
})

test('linked: each turn’s end reads done, or failed, and the next turn running again', async ($, on) => {
  const s = child(on)
  await start($, true)
  await startTurn($)
  await s.clock.advance(3000)
  await endTurn($)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'done', endedAt: T0 + 3000 })
  // The chat has read it
  s.store.delete('cli/P/C')
  await s.clock.advance(60_000)
  expect(s.store.has('cli/P/C')).toBe(false)
  await startTurn($)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'running', startedAt: T0 })
  expect((s.store.get('cli/P/C') as { endedAt?: number }).endedAt).toBeUndefined()
  await endTurn($, 'aborted')
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'failed' })
})

test('linked: a link that comes after its first turn began brings what it did so far', async ($, on) => {
  const s = child(on, {})
  await start($)
  await startTurn($)
  await request($)
  s.store.set(`link/${HOST}`, link)
  await s.clock.advance(5000)
  expect(s.store.get('cli/P/C')).toMatchObject({ title: 'Agents panel', status: 'running', startedAt: T0, steps: 1, tokens: 150 })
})

test('linked: a link that comes after its first turn ended shows it done', async ($, on) => {
  const s = child(on, {})
  await start($)
  await startTurn($)
  await s.clock.advance(2000)
  await endTurn($)
  s.store.set(`link/${HOST}`, link)
  await s.clock.advance(3000)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'done', endedAt: T0 + 2000 })
})

test('linked: a link that comes after a first turn that failed shows it failed', async ($, on) => {
  const s = child(on, {})
  await start($)
  await startTurn($)
  await endTurn($, 'aborted')
  s.store.set(`link/${HOST}`, link)
  await s.clock.advance(5000)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'failed' })
})

test('linked: a step reported before the next look finds the link itself', async ($, on) => {
  const s = child(on, {})
  await start($)
  await startTurn($)
  s.store.set(`link/${HOST}`, link)
  expect(await call($, { tool: STEP, done: 0, total: 3 })).toMatchObject({ result: 'ok' })
  expect(s.store.get('cli/P/C')).toMatchObject({ stepDone: 0, stepTotal: 3 })
})

test('linked: its first prompt asks for steps, once, and not when the brief does', async ($, on) => {
  const s = child(on, {})
  await start($)
  // The link came between the start and the prompt
  s.store.set(`link/${HOST}`, link)
  await submit($, 'A note', { kind: 'sdk' }, { isMeta: true })
  await submit($, '/cost', { kind: 'composer' }, { command: 'cost' })
  expect(s.entered.splice(0).map(e => e.context)).toEqual([undefined, undefined])
  await submit($, 'Build it')
  await submit($, 'And this')
  expect(s.entered.map(e => (e.context ?? []).filter(c => c.includes(STEP)).length)).toEqual([1, 0])
  // A cleared chat has forgotten it
  await clear($, s, 'C2')
  await submit($, 'Go on')
  expect(s.entered[2]?.context?.[0]).toContain(STEP)
  await clear($, s, 'C3')
  await submit($, `Go on, and report with ${STEP}`)
  expect(s.entered[3]?.context).toBeUndefined()
})

test('linked: a session nobody linked is no worker and gets no brief', async ($, on) => {
  const s = child(on, {})
  await start($)
  await submit($, 'Hello')
  await startTurn($)
  await endTurn($)
  await s.clock.advance(5000)
  expect(s.entered[0]?.context).toBeUndefined()
  expect(await call($, { tool: STEP, done: 1 })).toMatchObject({ result: 'ignored: only subagents report steps' })
  expect([...s.store.keys()]).toEqual([])
})

test('linked: a link that names the session itself is ignored', async ($, on) => {
  const s = child(on, { [`link/${HOST}`]: { ...link, parent: 'C' } })
  await start($)
  await startTurn($)
  expect(await call($, { tool: STEP, done: 1 })).toMatchObject({ result: 'ignored: only subagents report steps' })
  expect([...s.store.keys()]).toEqual([`link/${HOST}`])
})

// The variable holds the session's own id from its start on, also when it is read back
test('linked: what it starts still reports to it, and it reads and shows those workers', async ($, on) => {
  const own = { ...record, title: 'Own worker', isLinked: undefined }
  const s = child(on, { [`link/${HOST}`]: link, 'cli/C/W': own }, { SAVVY_PROGRESS_PARENT: 'C' })
  await start($)
  await startTurn($)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'running' })
  expect(s.env.SAVVY_PROGRESS_PARENT).toBe('C')
  await s.clock.advance(5000)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Own worker/ })).toBeDefined()
  // CLI workers mode asks it too to start workers of its own
  await ui.press({ key: 'cli' })
  await submit($, 'Do it', { kind: 'composer' })
  expect(s.entered[0]?.context?.[0]).toContain("$env:SAVVY_PROGRESS_PARENT = 'C'")
  await ui.unmount()
})

test('linked: a `claude` it starts inherits the app’s id too, and stays that session’s own worker', async ($, on) => {
  const s = session(on, 'W', { CLAUDE_CODE_HOST_SESSION_ID: HOST, SAVVY_PROGRESS_PARENT: 'C', SAVVY_PROGRESS_TASK: 'Count' }, { [`link/${HOST}`]: link })
  await start($)
  await startTurn($)
  await s.clock.advance(5000)
  expect(s.store.get('cli/C/W')).toMatchObject({ title: 'Count' })
  expect(s.store.has('cli/P/W')).toBe(false)
})

test('linked: the sessions it starts in turn are linked to it', async ($, on) => {
  const s = child(on)
  await start($)
  s.answer = started('Nested', HOST2)
  await call($, { tool: START, initiation: 'user_asked' })
  expect(s.store.get(`link/${HOST2}`)).toMatchObject({ parent: 'C', title: 'Nested' })
  s.store.delete(`link/${HOST2}`)
  await submit($, clicked('Nested card', HOST2))
  expect(s.store.get(`link/${HOST2}`)).toMatchObject({ parent: 'C', title: 'Nested card' })
})

// ---- a worker its environment names ----

test('env worker: it leaves no links', async ($, on) => {
  const s = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P', SAVVY_PROGRESS_TASK: 'Count' })
  await start($)
  s.answer = started('T')
  await call($, { tool: START, initiation: 'user_asked' })
  await submit($, clicked('T'))
  expect(s.store.has(`link/${HOST}`)).toBe(false)
})

test('env worker: in a terminal it ends with each turn, runs again with the next, and its exit tells no end twice', async ($, on) => {
  const s = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P', SAVVY_PROGRESS_TASK: 'Count' })
  await start($, true)
  await startTurn($)
  // Its last step stays unreported, as often
  await call($, { tool: STEP, done: 1, total: 3 })
  await s.clock.advance(3000)
  await endTurn($)
  expect(s.store.get('cli/P/W')).toMatchObject({ status: 'done', endedAt: T0 + 3000, stepDone: 1 })
  // The chat has read it
  s.store.delete('cli/P/W')
  await s.clock.advance(60_000)
  expect(s.store.has('cli/P/W')).toBe(false)
  await startTurn($)
  expect(s.store.get('cli/P/W')).toMatchObject({ title: 'Count', status: 'running', startedAt: T0 })
  expect((s.store.get('cli/P/W') as { endedAt?: number }).endedAt).toBeUndefined()
  await endTurn($, 'aborted')
  expect(s.store.get('cli/P/W')).toMatchObject({ status: 'failed' })
  s.store.delete('cli/P/W')
  await $.session.end({ reason: 'other', sessionId: 'W' } as never)
  expect(s.store.has('cli/P/W')).toBe(false)
})

test('env worker: closed in the middle of a turn in a terminal its row ends', async ($, on) => {
  const s = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P', SAVVY_PROGRESS_TASK: 'Count' })
  await start($, true)
  await startTurn($)
  await $.session.end({ reason: 'other', sessionId: 'W' } as never)
  expect(s.store.get('cli/P/W')).toMatchObject({ status: 'done', endedAt: T0 })
})

test('env worker: a turn’s end closes a `claude -p`, and a later turn does not reopen it', async ($, on) => {
  const s = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P', SAVVY_PROGRESS_TASK: 'Count' })
  await start($)
  await startTurn($)
  await endTurn($)
  await startTurn($)
  expect(s.store.get('cli/P/W')).toMatchObject({ status: 'done' })
})

test('env worker: a /clear leaves its row and its key', async ($, on) => {
  const s = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P', SAVVY_PROGRESS_TASK: 'Count' })
  await start($)
  await clear($, s, 'W2')
  expect(s.store.get('cli/P/W')).toMatchObject({ status: 'running' })
  await call($, { tool: STEP, done: 1, total: 2 })
  expect(s.store.get('cli/P/W')).toMatchObject({ title: 'Count', stepDone: 1 })
  expect([...s.store.keys()]).toEqual(['cli/P/W'])
})

// ---- a reload, a restart and a /clear ----

test('linked: reloaded between turns it is still that worker, and writes nothing until its next turn', async ($, on) => {
  const s = child(on, { [`link/${HOST}`]: { ...link, at: T0 - 1000 } }, { SAVVY_PROGRESS_PARENT: 'C' })
  await start($)
  // The link counts its 30 days from its last use
  expect(s.store.get(`link/${HOST}`)).toEqual(link)
  await s.clock.advance(60_000)
  await $.session.end({ reason: 'other', sessionId: 'C' } as never)
  expect(s.store.has('cli/P/C')).toBe(false)
  await startTurn($)
  expect(s.store.get('cli/P/C')).toMatchObject({ title: 'Agents panel', status: 'running' })
})

test('linked: a record a crash left running is not kept alive, and goes on with its next turn', async ($, on) => {
  const s = child(on, { [`link/${HOST}`]: link, 'cli/P/C': { ...record, tokens: 500 } })
  await start($)
  await s.clock.advance(60_000)
  expect(s.store.get('cli/P/C')).toMatchObject({ at: T0 })
  await startTurn($)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'running', tokens: 500, at: T0 + 60_000 })
})

test('linked: reloaded in the middle of a turn it goes on beating', async ($, on) => {
  const s = child(on, { 'cli/P/C': record })
  await start($)
  // The turn's start went to the module before the reload; its tool calls come here
  await call($, { tool: 'Bash', command: 'ls' })
  s.store.set(`link/${HOST}`, link)
  await s.clock.advance(60_000)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'running', at: T0 + 60_000 })
})

// The avatar's pose is no proof of a turn: a tool that ran outside one leaves it at work
test('linked: reloaded between turns with the pose at work, a record that has ended stays ended until its next turn', async ($, on) => {
  const ended = { ...record, status: 'failed', endedAt: T0 - 1000, tokens: 500 }
  const s = child(on, { [`link/${HOST}`]: link, 'cli/P/C': ended })
  await call($, { tool: 'Bash', command: 'ls' })
  await start($)
  await s.clock.advance(120_000)
  expect(s.store.get('cli/P/C')).toEqual(ended)
  await startTurn($)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'running', tokens: 500 })
  expect((s.store.get('cli/P/C') as { endedAt?: number }).endedAt).toBeUndefined()
})

test('linked: so does one whose end the chat has read, which leaves no record', async ($, on) => {
  const s = child(on)
  await call($, { tool: 'Bash', command: 'ls' })
  await start($)
  await s.clock.advance(120_000)
  expect(s.store.has('cli/P/C')).toBe(false)
  await startTurn($)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'running', startedAt: T0 + 120_000 })
})

test('linked: after a /clear between turns with the pose at work it writes nothing until its next turn', async ($, on) => {
  const s = child(on)
  await start($)
  await startTurn($)
  await endTurn($)
  await call($, { tool: 'Bash', command: 'ls' })
  await clear($, s, 'C2')
  await s.clock.advance(120_000)
  expect(s.store.has('cli/P/C2')).toBe(false)
  await startTurn($)
  expect(s.store.get('cli/P/C2')).toMatchObject({ status: 'running' })
})

for (const [name, end] of [['its end', { status: 'done', endedAt: T0 - 1000 }], ['no time of its end', { status: 'done' }], ['an end and running, as 1.17.1 left it', { endedAt: T0 - 1000 }]] as const) test(`linked: a link found late takes a record with ${name} for ended`, async ($, on) => {
  const ended = { ...record, ...end }
  const s = child(on, { 'cli/P/C': ended })
  await start($)
  await call($, { tool: 'Bash', command: 'ls' })
  s.store.set(`link/${HOST}`, link)
  await s.clock.advance(120_000)
  expect(s.store.get('cli/P/C')).toEqual(ended)
})

test('linked: linked only after a reload in the middle of its first turn, it counts from then', async ($, on) => {
  const s = child(on, {})
  await start($)
  await call($, { tool: 'Bash', command: 'ls' })
  s.store.set(`link/${HOST}`, link)
  await s.clock.advance(5000)
  await call($, { tool: STEP, done: 1, total: 2 })
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'running', startedAt: T0 + 5000 })
})

test('linked: a /clear ends its row, and its next turn goes on under the new id', async ($, on) => {
  const s = child(on)
  await start($)
  await startTurn($)
  await request($)
  await clear($, s, 'C2')
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'done', host: HOST })
  expect(s.store.has('cli/P/C2')).toBe(false)
  await startTurn($)
  // The same `host` under both ids: the chat knows them for one session
  expect(s.store.get('cli/P/C2')).toMatchObject({ title: 'Agents panel', status: 'running', steps: 0, host: HOST })
  // A reload now must find the session again
  expect(s.store.get('root/C2')).toMatchObject({ id: 'C' })
  expect(s.env.SAVVY_PROGRESS_PARENT).toBe('C')
})

test('linked: reloaded after a /clear it is still that worker, under its new id', async ($, on) => {
  const s = session(on, 'C2', { CLAUDE_CODE_HOST_SESSION_ID: HOST, SAVVY_PROGRESS_PARENT: 'C' }, { [`link/${HOST}`]: link, 'root/C2': { id: 'C', at: T0 } })
  await start($)
  await startTurn($)
  expect(s.store.get('cli/P/C2')).toMatchObject({ title: 'Agents panel', status: 'running' })
  expect(s.store.has('cli/C/C2')).toBe(false)
})

// The first start brings the variable back, and drops what nobody used for 30 days
test('linked: a chat cleared over 30 days ago stays itself over a start and a reload', async ($, on) => {
  const s = session(on, 'P2', {}, { 'root/P2': { id: 'P', at: T0 - 31 * 24 * 3_600_000 } })
  for (let i = 0; i < 2; i++) {
    await start($)
    expect(s.env.SAVVY_PROGRESS_PARENT).toBe('P')
    expect(await call($, { tool: STEP, done: 1, task: 'Itself' })).toMatchObject({ result: 'ignored: only subagents report steps' })
  }
  expect([...s.store]).toEqual([['root/P2', { id: 'P', at: T0 }]])
})

// Each start of any chat reads them all
test('linked: a chat cleared again and again keeps one record of its first id, and a reload and a restart still know it', async ($, on) => {
  const s = session(on, 'P2', { SAVVY_PROGRESS_PARENT: 'P' }, { 'root/P2': { id: 'P', at: T0 }, 'root/Q2': { id: 'Q', at: T0 } })
  await start($)
  await clear($, s, 'P3')
  expect([...s.store.keys()]).toEqual(['root/Q2', 'root/P3'])
  await clear($, s, 'P4')
  expect([...s.store.keys()]).toEqual(['root/Q2', 'root/P4'])
  // A reload keeps the variable, a new process has none
  for (const parent of ['P', undefined]) {
    s.env.SAVVY_PROGRESS_PARENT = parent
    await start($)
    expect(s.env.SAVVY_PROGRESS_PARENT).toBe('P')
    expect(await call($, { tool: STEP, done: 1, task: 'Itself' })).toMatchObject({ result: 'ignored: only subagents report steps' })
  }
  expect(s.store.get('root/P4')).toEqual({ id: 'P', at: T0 })
})

test('linked: a clear whose old record cannot be deleted keeps the new one', async ($, on) => {
  const s = session(on, 'P')
  await start($)
  await clear($, s, 'P2')
  s.isLocked = true
  await clear($, s, 'P3')
  expect(s.store.get('root/P3')).toEqual({ id: 'P', at: T0 })
  s.isLocked = false
  await clear($, s, 'P4')
  expect([...s.store.keys()]).toEqual(['root/P2', 'root/P4'])
})

test('linked: a clear leaves a record that names another id than the chat goes by', async ($, on) => {
  const s = session(on, 'N', { SAVVY_PROGRESS_PARENT: 'N' }, { 'root/N': { id: 'O', at: T0 } })
  await start($)
  await clear($, s, 'N2')
  expect([...s.store]).toEqual([['root/N', { id: 'O', at: T0 }], ['root/N2', { id: 'N', at: T0 }]])
})

test('linked: closed in the middle of a turn its row ends', async ($, on) => {
  const s = child(on)
  await start($)
  await startTurn($)
  await $.session.end({ reason: 'other', sessionId: 'C' } as never)
  expect(s.store.get('cli/P/C')).toMatchObject({ status: 'done', endedAt: T0 })
})

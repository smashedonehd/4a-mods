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
  return { clock, set, store }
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

test('cli: a worker with no task shows only once it reports a step, titled by it', async ($, on) => {
  const { store } = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P' })
  await $.session.start(start as never)
  expect(store.get('cli/P/W')).toBeUndefined()
  await $.tool.call({ tool: STEP, done: 0, total: 3, task: 'Review branch' } as never)
  expect(store.get('cli/P/W')).toMatchObject({ title: 'Review branch', stepTotal: 3 })
})

test('cli: the parent draws a worker row with its plan tier and steps, and drops the key once done', async ($, on) => {
  const record = { title: 'Build the import', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 1000, tokens: 5000, costUsd: 0.01, steps: 3, stepDone: 2, stepTotal: 5, stepNote: 'tests' }
  const { clock, store } = session(on, 'P', {}, { 'cli/P/W': record, 'cli/Q/X': { ...record, title: 'Someone else' } })
  await $.session.start(start as never)
  await $.tool.call({ tool: PROGRESS, title: 'Import', total: 1, phase: 'delegate', tasks: [{ title: 'Build the import', tier: 'careful' }] } as never)
  await clock.advance(1000)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  expect(await ui.find({ text: /Build the import/ })).toBeDefined()
  expect(await ui.find({ text: /2\/5/ })).toBeDefined()
  // Another session's worker is not this one's
  expect(await ui.find({ text: /Someone else/ })).toBeUndefined()
  await ui.unmount()

  store.set('cli/P/W', { ...record, status: 'done', stepDone: 5, at: T0 + 1500 })
  await clock.advance(1000)
  expect(store.get('cli/P/W')).toBeUndefined()
  expect(store.get('cli/Q/X')).toBeDefined()
})

test('cli: a worker that went quiet too long is closed as failed', async ($, on) => {
  const record = { title: 'Stuck one', model: 'claude-sonnet-5-5', status: 'running', startedAt: T0, at: T0, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 }
  const { clock, store } = session(on, 'P', {}, { 'cli/P/W': record })
  await $.session.start(start as never)
  await clock.advance(31 * 60_000)
  expect(store.get('cli/P/W')).toBeUndefined()
})

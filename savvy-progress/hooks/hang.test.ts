import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// A run whose end never came: a subagent the engine lists as ended, and a CLI
// worker that stopped writing.

const PLUGIN = 'savvy-progress'
const PROGRESS = 'mcp__savvy-progress__progress'
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as const
const band = { hasSurvey: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} }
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
  on('agent.list', () => {
    state.asked++
    if (state.listing === 'throw') throw new Error('no list')
    return { value: state.listing.map(s => s.split(':')).map(([lid, status = 'running']) => ({ id: lid, description: `Task ${lid}`, type: 'general-purpose', status })) } as never
  })
  on('turn.complete', () => ({ text: '' }) as never)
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

// The band's label: its Tasks n/m or Done, null when no band draws
async function label($: Engine) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })
  const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.find(t => /^(Tasks \d+\/\d+|Done)$/.test(t)) ?? null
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

test('hang: an unresponsive worker is neither finished nor done for the band', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await $.tool.call({ tool: PROGRESS, title: 'Flow', total: 1, phase: 'delegate', tasks: [{ title: 'Quiet one', tier: 'light' }] } as never)
  await clock.advance(200_000)
  expect(await panel($)).toContain('Not responding · 1')
  // Not counted accepted or ended: the plan is still open
  expect(await label($)).toBe('Tasks 0/1')
  await $.tool.call({ tool: PROGRESS, done: 1, finished: true } as never)
  // A plan finished over a worker that has not ended: its wave shows, never Done
  expect(await label($)).toBe('Tasks 0/1')
})

test('hang: an unresponsive worker is failed once CLI_STALE_MS has passed', async ($, on) => {
  const { clock } = session(on, 'P', { 'cli/P/W': record })
  await $.session.start(start as never)
  await clock.advance(200_000)
  expect(await panel($)).toContain('Not responding · 1')
  await clock.advance(30 * 60_000)
  const texts = await panel($)
  expect(texts).toContain('Finished · 1')
  expect(texts).not.toContain('Not responding')
  expect(count(texts, '✗')).toBe(1)
})

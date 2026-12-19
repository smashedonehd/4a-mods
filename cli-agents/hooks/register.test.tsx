import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const PANE = { plugin: 'cli-agents', component: 'Pane', requestId: 'cli-agents', props: { title: 'CLI agents', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } } as const
const T0 = Date.parse('2026-12-19T10:00:00Z')
const W = 'aaaaaaaa-1111-2222-3333-444444444444'
const FILE = `C:/Users/me/.claude/projects/D--work/${W}.jsonl`
const run = { id: `cli:${W}`, type: 'cli', description: 'Code Mode worker', model: 'claude-opus-5-5', status: 'running', startedAt: T0, contextTokens: 0, contextMax: 1, tokens: 0, costUsd: 0, steps: 0, round: 1 }
const transcript = [
  { type: 'user', message: { content: 'List the folder.' } },
  { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'REPL', input: { code: 'await $`ls`' } }] } },
  { type: 'assistant', message: { content: [{ type: 'text', text: 'It is empty.' }] } },
]
  .map(l => JSON.stringify(l))
  .join('\n')

// The engine beneath: savvy-progress's agents and cliView, the projects folder, sends
function world(on: On, agents: unknown[]) {
  const clock = mock.clock(on, { now: T0 })
  mock.env(on, { USERPROFILE: 'C:\\Users\\me' })
  const state = new Map<string, { value: unknown; version: number }>([['savvy-progress/agents', { value: agents, version: 1 }]])
  on('state.get', (_$, e) => ({ value: state.get(`${e.plugin}/${e.key}`) ?? { value: undefined, version: 0 } }) as never)
  on('state.set', (_$, e) => {
    const k = `${e.plugin}/${e.key}`
    const version = (state.get(k)?.version ?? 0) + 1
    state.set(k, { value: e.value, version })
    return { value: { isSet: true, version } } as never
  })
  const calls: string[] = []
  on('fs.list', (_$, e) => (calls.push(`list ${JSON.stringify(e)}`), { value: [{ name: 'D--work', kind: 'directory' }] }) as never)
  on('fs.exists', (_$, e) => (calls.push(`exists ${e.path}`), { value: e.path.replace(/\\/g, '/') === FILE }) as never)
  on('fs.stat', () => (calls.push('stat'), { value: { size: transcript.length + 1 } }) as never)
  on('fs.read', () => (calls.push('read'), { value: `${transcript}\n` }) as never)
  const panes: string[] = []
  on('ui.open', (_$, e) => {
    panes.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.panes', () => ({ value: panes.map(id => ({ id, isPlaced: true })) }) as never)
  on('command.register', () => ({ value: {} }) as never)
  on('session.start', () => ({ cwd: '.' }) as never)
  const sends: unknown[] = []
  on('session.send', (_$, e) => {
    sends.push(e)
    return { isDelivered: true } as never
  })
  return { clock, state, panes, sends, calls }
}

test('pane: a worker from savvy-progress shows with its transcript, and a message reaches it', async ($, on) => {
  const { clock, sends, calls } = world(on, [run, { ...run, id: 'sub-1', description: 'A plain subagent' }])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  await clock.advance(2000)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Button', text: /Code Mode worker/ }), 'worker button').toBeDefined()
    // A subagent is the app's own, not a CLI worker
    expect(await ui.find({ type: 'Button', text: /plain subagent/ })).toBeUndefined()
    expect(await ui.find({ text: /List the folder/ }), calls.join(' | ')).toBeDefined()
    expect(calls.filter(c => c.startsWith('list')).length, 'the file is looked for once').toBe(1)
    expect(await ui.find({ type: 'Code' }), 'code row').toBeDefined()
    await ui.unmount()
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'message', text: 'Now count the files.' })
  expect(sends).toEqual([expect.objectContaining({ text: 'Now count the files.' })])
  await ui.unmount()
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await after.find({ text: /Sent to Code Mode worker/ }), 'sent note').toBeDefined()
})

test('pane: with no CLI worker it says how to start one', async ($, on) => {
  world(on, [])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ text: /No CLI workers yet/ })).toBeDefined()
})

test("savvy-progress's Transcript press opens the pane on that worker", async ($, on) => {
  const { clock, panes, state } = world(on, [run, { ...run, id: 'cli:other', description: 'Other worker' }])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await clock.advance(1000)
  expect(panes).toEqual([])
  // The press writes savvy-progress's cliView; the next tick opens the pane on it
  state.set('savvy-progress/cliView', { value: { id: W, at: T0 }, version: 1 })
  await clock.advance(1000)
  expect(panes).toContain('cli-agents')
  expect(state.get('cli-agents/selected')?.value).toBe(W)
})

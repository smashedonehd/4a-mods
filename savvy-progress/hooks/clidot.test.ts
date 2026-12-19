import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { expect, mock, test } from 'claude-code/testing'

// CLI workers mode: a flag in the session's state that adds a hidden brief beside each prompt the user types.

const PLUGIN = 'savvy-progress'
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as const
const start = { cwd: '.', surface: null, isInteractive: true }
const typed = { kind: 'composer' }

function session(on: On, id: string, env: Record<string, string> = {}, wasOn = false) {
  // The flag as last written, and as a reload finds it
  const flag = { isOn: wasOn }
  on('state.set', async (_$, e, next) => {
    if ((e as { key: string }).key === 'cliMode') flag.isOn = (e as { value: boolean }).value
    return next(e)
  })
  if (wasOn) on('state.get', (_$, e, next) => ((e as { key: string }).key === 'cliMode' ? ({ value: { value: true, version: 1 } } as never) : next(e)))
  mock.clock(on, { now: 0 })
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => ({ value: { isSet: true, version: 1 } }) as never)
  on('store.keys', () => ({ value: [] }) as never)
  on('tool.register', () => ({ value: {} }) as never)
  const commands: string[] = []
  on('command.register', (_$, e) => {
    commands.push(e.name)
    return { value: {} } as never
  })
  mock.env(on, env)
  on('env.set', () => ({ value: {} }) as never)
  on('session.id', () => {
    if (!id) throw new Error('no id')
    return { value: id } as never
  })
  on('session.model', () => ({ value: 'claude-haiku-5-5' }) as never)
  on('session.start', () => ({ cwd: '.' }) as never)
  on('classic.SessionStart', () => ({}) as never)
  on('agent.list', () => ({ value: [] }) as never)
  const status: (string | undefined)[] = []
  on('ui.status', (_$, e) => {
    status.push(e.text)
    return { value: undefined } as never
  })
  const toasts: string[] = []
  on('ui.toast', (_$, e) => {
    toasts.push(e.text)
    return { value: undefined } as never
  })
  // The prompt as it reaches the engine
  const entered: { context?: readonly string[] }[] = []
  on('prompt.submit', (_$, e) => {
    entered.push(e)
    return { text: e.text, context: e.context } as never
  })
  return { commands, flag, status, toasts, entered }
}

const submit = ($: Engine, e: Record<string, unknown>) =>
  ($.prompt.submit as (e: unknown) => Promise<unknown>)({ text: 'do it', wait: false, origin: typed, ...e })
const cleared = ($: Engine) => ($.classic.SessionStart as (e: unknown) => Promise<unknown>)({ source: 'clear' })
const cliWorkers = ($: Engine) => $.command.run({ command: 'cli-workers', args: '' } as never)

test('clidot: with the flag on, a typed or Remote Control prompt gets the brief with the parent id, and keeps earlier context', async ($, on) => {
  const { entered } = session(on, 'P')
  await $.session.start(start as never)
  await cliWorkers($)
  await submit($, { context: ['earlier'] })
  const context = entered[0]?.context ?? []
  expect(context.length).toBe(2)
  expect(context[0]).toBe('earlier')
  expect(context[1]).toContain("$env:SAVVY_PROGRESS_PARENT = 'P'")
  for (const name of ['SAVVY_PROGRESS_PARENT', 'SAVVY_PROGRESS_TASK', 'CLAUDE_CODE_EXPERIMENTAL_CODE_MODE']) expect(context[1]).toContain(name)
  expect(context[1]).not.toContain('<PARENT ID>')
  await submit($, { origin: { kind: 'bridge' } })
  expect(entered[1]?.context?.length).toBe(1)
})

test('clidot: with no session id, nothing is added', async ($, on) => {
  const { entered } = session(on, '')
  await $.session.start(start as never)
  await cliWorkers($)
  await submit($, {})
  expect(entered[0]?.context ?? []).toEqual([])
})

test('clidot: with the flag off, the prompt passes unchanged', async ($, on) => {
  const { entered } = session(on, 'P')
  await $.session.start(start as never)
  await submit($, { context: ['earlier'] })
  expect(entered[0]?.context).toEqual(['earlier'])
})

test('clidot: a worker session never gets the brief', async ($, on) => {
  const { entered } = session(on, 'W', { SAVVY_PROGRESS_PARENT: 'P' })
  await $.session.start(start as never)
  await cliWorkers($)
  await submit($, {})
  expect(entered[0]?.context ?? []).toEqual([])
})

test('clidot: a prompt not typed by the user, a meta prompt and a slash command never get it', async ($, on) => {
  const { entered } = session(on, 'P')
  await $.session.start(start as never)
  await cliWorkers($)
  await submit($, { origin: { kind: 'task-notification' } })
  await submit($, { origin: { kind: 'plugin', name: 'x', asUser: true } })
  await submit($, { isMeta: true })
  await submit($, { command: { name: 'compact', args: '' } })
  expect(entered.length).toBe(4)
  for (const e of entered) expect(e.context ?? []).toEqual([])
})

test('clidot: /cli-workers is registered, and flips the flag and the status both ways, with a toast', async ($, on) => {
  const { commands, flag, status, toasts } = session(on, 'P')
  await $.session.start(start as never)
  expect(commands).toContain('cli-workers')
  expect(status).toEqual([])
  await cliWorkers($)
  expect(flag.isOn).toBe(true)
  await cliWorkers($)
  expect(flag.isOn).toBe(false)
  expect(status).toEqual(['● CLI workers', undefined])
  expect(toasts).toEqual(['CLI workers on.', 'CLI workers off.'])
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`clidot: ${surface}: the pane button flips the flag and the status both ways`, async ($, on) => {
    const { flag, status } = session(on, 'P')
    await $.session.start(start as never)
    const ui = await $.ui.mount({ plugin: PLUGIN, surface, component: 'Pane', requestId: 'savvy-agents', props: pane })
    expect((await ui.find({ key: 'cli' } as never))?.props.label).toBe('○ CLI')
    await ui.press({ key: 'cli' } as never)
    expect(flag.isOn).toBe(true)
    expect((await ui.find({ key: 'cli' } as never))?.props.label).toBe('● CLI')
    await ui.press({ key: 'cli' } as never)
    expect(flag.isOn).toBe(false)
    expect(status).toEqual(['● CLI workers', undefined])
    // The compact toggle beside it still works
    expect(await ui.find({ key: 'compact' } as never)).toBeDefined()
    await ui.unmount()
  })
}

test('clidot: desktop: the compact header has the CLI button too', async ($, on) => {
  const { flag } = session(on, 'P')
  await $.session.start(start as never)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'Pane', requestId: 'savvy-agents', props: pane })
  await ui.press({ key: 'compact' } as never)
  expect(await ui.find({ text: /Expand/ })).toBeDefined()
  await ui.press({ key: 'cli' } as never)
  expect(flag.isOn).toBe(true)
  await ui.unmount()
})

test('clidot: the flag survives the /clear hook', async ($, on) => {
  const { flag, entered, status } = session(on, 'P')
  await $.session.start(start as never)
  await cliWorkers($)
  await cleared($)
  expect(flag.isOn).toBe(true)
  expect(status.at(-1)).toBe('● CLI workers')
  await submit($, {})
  expect(entered[0]?.context?.length).toBe(1)
})

// The engine may hand the new session its state anew: the status line must not stay lit then
test('clidot: a /clear that finds the flag off clears the status line', async ($, on) => {
  const { status } = session(on, 'P')
  await $.session.start(start as never)
  await cleared($)
  expect(status).toEqual([undefined])
})

test('clidot: a session start with the flag already on lights the status again', async ($, on) => {
  const { status } = session(on, 'P', {}, true)
  await $.session.start(start as never)
  expect(status).toEqual(['● CLI workers'])
})

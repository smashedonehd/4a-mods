import type { On } from 'claude-code'
import type { Engine, Plugin } from 'claude-code/testing'
import { expect, mock, test } from 'claude-code/testing'

// CLI workers mode: a flag in the session's state that adds a hidden brief beside each prompt the user types.

const PLUGIN = 'savvy-progress'
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as const
const start = { cwd: '.', surface: null, isInteractive: true }
const typed = { kind: 'composer' }

function session(on: On, id: string, env: Record<string, string> = {}, wasOn = false, entries: Record<string, unknown> = {}, now = 0) {
  // The flag as last written, and as a reload finds it
  const flag = { isOn: wasOn }
  // The engine's /clear: the state reads as never written, until the next write
  let isDropped = false
  const clear = ($: Engine) => {
    isDropped = true
    flag.isOn = false
    return cleared($)
  }
  on('state.set', async (_$, e, next) => {
    if ((e as { key: string }).key !== 'cliMode') return next(e)
    flag.isOn = (e as { value: boolean }).value
    if (!isDropped) return next(e)
    isDropped = false
    const { ifVersion: _, ...write } = e as { ifVersion?: number }
    return next(write as never)
  })
  on('state.get', (_$, e, next) => {
    if ((e as { key: string }).key !== 'cliMode' || !(isDropped || wasOn)) return next(e)
    return { value: isDropped ? { value: undefined, version: 0 } : { value: true, version: 1 } } as never
  })
  mock.clock(on, { now })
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
  // Claude Code's own mode labels, beneath every mod
  on('ui.render', { component: 'SessionMode' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: ['modes'] }) as never
  })
  return { commands, flag, status, toasts, entered, store, clear }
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

test('clidot: /cli-workers is registered, and flips the flag both ways, with a toast and no status line', async ($, on) => {
  const { commands, flag, status, toasts } = session(on, 'P')
  await $.session.start(start as never)
  expect(commands).toContain('cli-workers')
  await cliWorkers($)
  expect(flag.isOn).toBe(true)
  await cliWorkers($)
  expect(flag.isOn).toBe(false)
  expect(status).toEqual([undefined])
  expect(toasts).toEqual(['CLI workers on.', 'CLI workers off.'])
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`clidot: ${surface}: the pane badge flips the flag both ways, lit while on`, async ($, on) => {
    const { flag, status } = session(on, 'P')
    await $.session.start(start as never)
    const ui = await $.ui.mount({ plugin: PLUGIN, surface, component: 'Pane', requestId: 'savvy-agents', props: pane })
    await expectBadge(ui as never, false)
    await ui.press({ key: 'cli' } as never)
    expect(flag.isOn).toBe(true)
    await expectBadge(ui as never, true)
    await ui.press({ key: 'cli' } as never)
    expect(flag.isOn).toBe(false)
    await expectBadge(ui as never, false)
    expect(status).toEqual([undefined])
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
  expect(status).toEqual([undefined])
  await submit($, {})
  expect(entered[0]?.context?.length).toBe(1)
})

// The status line an older version lit outlives a reload: the start clears it, once
test('clidot: a session start clears the old status line once, a /clear leaves it be', async ($, on) => {
  const { status } = session(on, 'P')
  await $.session.start(start as never)
  await cleared($)
  expect(status).toEqual([undefined])
})

test('clidot: a session start with the flag already on lights the badge, not a status line', async ($, on) => {
  const { status, store } = session(on, 'P', {}, true)
  await $.session.start(start as never)
  expect(status).toEqual([undefined])
  const foot = await $.ui.mount({ ...FOOT, surface: 'desktop' })
  await expectBadge(foot as never, true)
  await foot.unmount()
  // Turned on before the store kept it: the next /clear must find it
  expect(store.has('mode/P')).toBe(true)
})

// ---- the footer ----

const FOOT = { plugin: PLUGIN, component: 'SessionMode', props: { modes: [] } } as const
const ON = 'CLI workers on.'
const OFF = 'CLI workers off.'
type Found = { find: (q: never) => Promise<{ props: Record<string, unknown> } | undefined> }
const labelOf = async (ui: Found) => (await ui.find({ key: 'cli' } as never))?.props.label
// `>_` in either state: lit (the accent, bold) while on, dim while off, and the name says which
async function expectBadge(ui: Found, isOn: boolean) {
  expect((await ui.find({ key: 'cli' } as never))?.props).toMatchObject({ label: isOn ? ON : OFF, dimColor: !isOn })
  const badge = (await ui.find({ type: 'Text', text: /^>_$/ } as never))?.props
  expect(badge?.color).toBe(isOn ? '#8f8cf4' : undefined)
  expect(Boolean(badge?.bold)).toBe(isOn)
}

for (const surface of ['terminal', 'desktop'] as const) {
  test(`clidot: ${surface}: the footer badge and the pane badge follow one flag, whichever is pressed`, async ($, on) => {
    const { flag, status } = session(on, 'P')
    await $.session.start(start as never)
    const foot = await $.ui.mount({ ...FOOT, surface })
    const ui = await $.ui.mount({ plugin: PLUGIN, surface, component: 'Pane', requestId: 'savvy-agents', props: pane })
    await expectBadge(foot as never, false)
    await foot.press({ key: 'cli' })
    expect(flag.isOn).toBe(true)
    await expectBadge(foot as never, true)
    await expectBadge(ui as never, true)
    await ui.press({ key: 'cli' } as never)
    await expectBadge(foot as never, false)
    await cliWorkers($)
    await expectBadge(foot as never, true)
    expect(status).toEqual([undefined])
    await Promise.all([foot.unmount(), ui.unmount()])
  })
}

test('clidot: the footer draws `>_` alone at any width', async ($, on) => {
  session(on, 'P')
  await $.session.start(start as never)
  const text = async (surface: 'terminal' | 'desktop', columns: number) => {
    const ui = await $.ui.mount({ ...FOOT, surface, viewport: { columns, rows: 30 } })
    const button = (await ui.find({ key: 'cli' })) as { text?: string } | undefined
    await ui.unmount()
    return button?.text
  }
  for (const [surface, columns] of [['terminal', 40], ['terminal', 80], ['desktop', 60]] as const) expect(await text(surface, columns)).toBe('>_')
})

// The other two mods, as they draw in the footer: an inline plugin closes over nothing, so each is a copy of the shared rule
const toggles: Plugin = {
  name: 'toggles',
  register(on) {
    on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
      const { Box, Button } = $.ui.resolve(e)
      const drawn = (await next(e)) as any
      const at = (c: any) => ['cli', 'open', 'translate'].indexOf(c?.props?.key)
      const row: any[] = drawn?.props?.key === 'footer' ? drawn.children : [drawn]
      return Box({ key: 'footer', gap: 1, children: [...row, Button({ key: 'open', label: 'Toggles', onPress: () => $.ui.toast('Toggles') })].sort((a, b) => at(a) - at(b)) })
    })
  },
}
const english: Plugin = {
  name: 'english',
  register(on) {
    on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
      const { Box, Button } = $.ui.resolve(e)
      const drawn = (await next(e)) as any
      const at = (c: any) => ['cli', 'open', 'translate'].indexOf(c?.props?.key)
      const row: any[] = drawn?.props?.key === 'footer' ? drawn.children : [drawn]
      return Box({ key: 'footer', gap: 1, children: [...row, Button({ key: 'translate', label: 'EN', onPress: () => $.ui.toast('EN') })].sort((a, b) => at(a) - at(b)) })
    })
  },
}

// This mod at each place in the chain, the others in both orders around it: all six nestings, then one or both missing
const CHAINS: [outer: Plugin[], inner: Plugin[]][] = [
  [[], [toggles, english]],
  [[], [english, toggles]],
  [[toggles], [english]],
  [[english], [toggles]],
  [[toggles, english], []],
  [[english, toggles], []],
  [[], [toggles]],
  [[toggles], []],
  [[], [english]],
  [[english], []],
  [[], []],
]
for (const [outer, inner] of CHAINS) {
  const names = [...outer.map(p => p.name), 'cli', ...inner.map(p => p.name)]
  const plugins = [...outer.map(p => ({ ...p, tier: 'prepend' as const })), ...inner.map(p => ({ ...p, tier: 'append' as const }))]
  test(`clidot: footer order with ${names.join(' over ')}`, { plugins }, async ($, on) => {
    const { flag, toasts } = session(on, 'P')
    const ui = await $.ui.mount({ ...FOOT, surface: 'desktop' })
    const rows = (await ui.findAll({ key: 'footer' })) as any[]
    expect(rows.length).toBe(1)
    expect(rows[0].children.map((c: any) => c.props?.key ?? 'modes')).toEqual(['modes', ...['cli', 'open', 'translate'].filter(k => k === 'cli' || plugins.some(p => p.name === (k === 'open' ? 'toggles' : 'english')))])
    await ui.press({ key: 'cli' })
    expect(flag.isOn).toBe(true)
    // Another mod's button still reaches it through this mod's row
    if (plugins.some(p => p.name === 'toggles')) await $.ui.press({ plugin: 'toggles', key: 'open' })
    expect(toasts).toEqual(plugins.some(p => p.name === 'toggles') ? ['Toggles'] : [])
    await ui.unmount()
  })
}

// ---- the flag past a /clear or a reload ----

test('clidot: on, then a /clear that drops the state: still on, in the footer and the brief', async ($, on) => {
  const { flag, entered, clear, store } = session(on, 'P')
  await $.session.start(start as never)
  const foot = await $.ui.mount({ ...FOOT, surface: 'desktop' })
  await foot.press({ key: 'cli' })
  expect(store.has('mode/P')).toBe(true)
  for (let i = 0; i < 2; i++) {
    await clear($)
    expect(flag.isOn).toBe(true)
    expect(await labelOf(foot as never)).toBe(ON)
  }
  await submit($, {})
  expect(entered[0]?.context?.length).toBe(1)
  await foot.unmount()
})

test('clidot: turned off again, a /clear leaves it off', async ($, on) => {
  const { flag, status, entered, clear, store } = session(on, 'P')
  await $.session.start(start as never)
  await cliWorkers($)
  await cliWorkers($)
  expect(store.has('mode/P')).toBe(false)
  await clear($)
  expect(flag.isOn).toBe(false)
  expect(status).toEqual([undefined])
  await submit($, {})
  expect(entered[0]?.context ?? []).toEqual([])
})

// id and parent as the process has them, what the store holds, whether the mode comes back
const HELD = { 'mode/P': { at: 0 } }
for (const [name, id, env, entries, isOn] of [
  ['a reload', 'P', { SAVVY_PROGRESS_PARENT: 'P' }, HELD, true],
  ['a reload after a /clear', 'N', { SAVVY_PROGRESS_PARENT: 'P' }, { ...HELD, 'root/N': { id: 'P', at: 0 } }, true],
  ['another chat', 'Q', {}, HELD, false],
  ['a worker of the chat', 'W', { SAVVY_PROGRESS_PARENT: 'P' }, HELD, false],
] as [string, string, Record<string, string>, Record<string, unknown>, boolean][])
  test(`clidot: ${name} ${isOn ? 'finds' : 'does not get'} the kept flag`, async ($, on) => {
    const { status } = session(on, id, env, false, entries)
    await $.session.start(start as never)
    expect(status).toEqual([undefined])
    const foot = await $.ui.mount({ ...FOOT, surface: 'desktop' })
    expect(await labelOf(foot as never)).toBe(isOn ? ON : OFF)
    await foot.unmount()
  })

test('clidot: a kept flag goes with the store’s other old entries, a recent one stays', async ($, on) => {
  const day = 24 * 3_600_000
  const { store } = session(on, 'P', {}, false, { 'mode/old': { at: 0 }, 'root/old': { id: 'x', at: 0 }, 'mode/new': { at: 2 * day } }, 31 * day)
  await $.session.start(start as never)
  expect([...store.keys()]).toEqual(['mode/new'])
})

import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { iconSvg, STYLE_IDS, SUBJECTS } from './icons'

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

const base64 = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s)
}

// The engine beneath: savvy-progress's agents and cliView, the projects folder, settings, the store, sends.
// With `agents` null the state is the engine's own, which `savvy` below writes
function world(on: On, agents: unknown[] | null, start = `${transcript}\n`, env: Record<string, string> = { USERPROFILE: 'C:\\Users\\me' }, stored: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: T0 })
  mock.env(on, env)
  const store = new Map(Object.entries(stored))
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  on('store.get', (_$, e) => ({ value: store.get(e.key) }) as never)
  // Said outright, so no test reads the machine's locale
  const settings: Record<string, unknown> = { language: 'english' }
  on('store.set', (_$, e) => (settings.isDiskFull ? { deny: 'disk full' } : (store.set(e.key, e.value), { value: undefined })) as never)
  on('settings.read', () => {
    if (settings.isBroken) throw new Error('no settings')
    return { value: settings } as never
  })
  const state = new Map<string, { value: unknown; version: number }>([['savvy-progress/agents', { value: agents, version: 1 }]])
  if (agents) {
    on('state.get', (_$, e) => ({ value: state.get(`${e.plugin}/${e.key}`) ?? { value: undefined, version: 0 } }) as never)
    on('state.set', (_$, e) => {
      const k = `${e.plugin}/${e.key}`
      const version = (state.get(k)?.version ?? 0) + 1
      state.set(k, { value: e.value, version })
      return { value: { isSet: true, version } } as never
    })
  }
  const calls: string[] = []
  on('fs.list', (_$, e) => (calls.push(`list ${JSON.stringify(e)}`), { value: [{ name: 'D--work', kind: 'dir' }, { name: 'notes.txt', kind: 'file' }] }) as never)
  // The transcripts of workers other than W, by session id
  const others = new Map<string, string>()
  const idOf = (path: string) => path.replace(/^.*[\\/]|\.jsonl$/g, '')
  on('fs.exists', (_$, e) => (calls.push(`exists ${e.path}`), { value: others.has(idOf(e.path)) || (!file.isMissing && e.path.replace(/\\/g, '/') === FILE) }) as never)
  // The worker's file as bytes: reads honour offset and length, as the engine's do
  const file = { bytes: new TextEncoder().encode(start), hold: undefined as Promise<void> | undefined, isMissing: false }
  on('fs.stat', () => (calls.push('stat'), { value: { size: file.bytes.length } }) as never)
  on('fs.read', async (_$, e) => {
    const from = e.offset ?? 0
    // The look for the worker's folder asks for 64 KB, the follower for what the file holds
    calls.push(e.length === 64 << 10 ? 'head' : `read@${from}`)
    if (file.hold) await file.hold
    const other = others.get(idOf(e.path))
    const bytes = other === undefined ? file.bytes : new TextEncoder().encode(other)
    const part = bytes.slice(from, from + (e.length ?? bytes.length))
    return { value: e.as === 'bytes' ? { base64: base64(part) } : new TextDecoder().decode(part) } as never
  })
  const panes: string[] = []
  // Whether the pane stands behind another one's tab, and what was asked for it
  const tabs = { isBehind: false, asked: [] as string[] }
  on('ui.open', (_$, e) => {
    panes.push(e.id)
    tabs.asked.push(e.focus ? 'open with focus' : 'open')
    return { value: { isPlaced: true } }
  })
  // Closed, it would lose what is typed in its fields
  on('ui.close', () => (tabs.asked.push('close'), { value: undefined }) as never)
  on('ui.panes', () => ({ value: panes.map(id => ({ id, isPlaced: true, isShown: !tabs.isBehind })) }) as never)
  on('command.register', () => ({ value: {} }) as never)
  on('session.start', () => ({ cwd: '.' }) as never)
  const toasts: string[] = []
  on('ui.toast', (_$, e) => (toasts.push(e.text), { value: undefined }) as never)
  const sends: unknown[] = []
  const post = { hold: undefined as Promise<void> | undefined }
  on('session.send', async (_$, e, next) => {
    sends.push(e)
    await post.hold
    // Nothing beneath answers it, so the call throws
    if (settings.isBrokenSend) return next(e)
    return (settings.isAway ? { isDelivered: false, reason: settings.reason ?? 'nobody \x1b[31mthere\x1b[0m' } : { isDelivered: true }) as never
  })
  // The elements that were given the keys
  const focused: string[] = []
  on('ui.focus', { plugin: '*' }, (_$, e) => (focused.push(String(e.element)), { value: {} }) as never)
  // The kit answers no scroll, so each one asked for ends in the debug log
  const scrolls: string[] = []
  on('ui.log', (_$, e) => (scrolls.push(...[.../scroll to (\w+)/.exec(JSON.stringify(e)) ?? []].slice(1)), { value: undefined }) as never)
  const append = (text: string) => {
    const more = new TextEncoder().encode(text)
    const next = new Uint8Array(file.bytes.length + more.length)
    next.set(file.bytes)
    next.set(more, file.bytes.length)
    file.bytes = next
  }
  // savvy-progress writing its agents anew
  const write = (value: unknown[]) => state.set('savvy-progress/agents', { value, version: (state.get('savvy-progress/agents')?.version ?? 0) + 1 })
  return { clock, state, panes, tabs, sends, post, scrolls, focused, toasts, calls, file, append, settings, others, store, write }
}

// What the pane keeps its tree under (TREE_MAX), with a little more for one that is opened at the edge
const DESKTOP_MAX = 240_000
// The tree as it goes to the desktop, svgs too; the kit adds its text to what it finds
const weight = async (ui: { find: (q: { type: 'Box' }) => Promise<object | undefined> }): Promise<number> =>
  JSON.stringify({ ...(await ui.find({ type: 'Box' })), text: '' }).length

type Drawing = { redraw: () => Promise<unknown>; find: (q: { type: 'Input' }) => Promise<{ props: Record<string, unknown> } | undefined>; input: (q: { key: string; text: string; kind?: 'change' }) => Promise<unknown> }
const fieldOf = async (ui: Drawing) => (await ui.redraw(), (await ui.find({ type: 'Input' }))?.props as { key: string; value?: string } | undefined)
const type = async (ui: Drawing, text: string) => ui.input({ key: (await fieldOf(ui))?.key ?? '', text, kind: 'change' })
// Sends a text from the field that is drawn; what comes of it is waited for
const write = async (ui: Drawing, clock: { advance: (ms: number) => Promise<void> }, text: string) => {
  await ui.input({ key: (await fieldOf(ui))?.key ?? '', text })
  await clock.advance(0)
}

type Node = { type?: string; props?: Record<string, unknown>; children?: Node[] }
const holds = (n: Node, what: (c: Node) => boolean) => (n.children ?? []).some(what)

// Opens the pane and presses the worker's card, as the person does
const openWorker = async ($: Engine): Promise<void> => {
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `w-${W}` })
  await ui.unmount()
}

test('pane: a worker from savvy-progress shows with its transcript, and a message reaches it', async ($, on) => {
  const { clock, sends, calls } = world(on, [run, { ...run, id: 'sub-1', description: 'A plain subagent' }])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(2000)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /^Code Mode worker$/ }), 'the title').toBeDefined()
    expect(await ui.find({ text: /List the folder/ }), calls.join(' | ')).toBeDefined()
    expect(calls.filter(c => c.startsWith('list')).length, 'the file is looked for once').toBe(1)
    await ui.unmount()
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // A subagent is the app's own, not a CLI worker
  await ui.press({ key: 'back' })
  await ui.redraw()
  expect(await ui.find({ type: 'Button', text: /Code Mode worker/ }), 'worker card').toBeDefined()
  expect(await ui.find({ text: /plain subagent/ })).toBeUndefined()
  await ui.press({ key: `w-${W}` })
  await ui.redraw()
  await write(ui, clock, 'Now count the files.')
  expect(sends).toEqual([expect.objectContaining({ text: 'Now count the files.' })])
  await ui.unmount()
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await after.find({ type: 'Text', text: /^You · \d\d:\d\d · sent$/ }), 'it stands in the chat').toBeDefined()
  expect(await after.find({ type: 'Text', text: /^Now count the files\.$/ })).toBeDefined()
})

test('pane: a list kept from 0.1.0 is made anew before it is drawn', async ($, on) => {
  const { state, panes } = world(on, [run])
  // What a reload finds: the pane open, its workers in the old version's shape
  state.set('cli-agents/workers', { value: [{ id: W, title: 'Code Mode worker', model: 'claude-opus-5-5', status: 'running' }], version: 1 })
  panes.push('cli-agents')
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: `w-${W}` }), 'the card').toBeDefined()
  await ui.unmount()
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

const asked = (content: string) => `${JSON.stringify({ type: 'user', message: { content } })}\n`
const line = (text: string) => `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })}\n`
// The rows the pane draws, as its state holds them
const drawn = (state: Map<string, { value: unknown }>) => ((state.get('cli-agents/rows')?.value ?? []) as { text: string }[]).map(r => r.text)

test('pane: a line the worker is still writing shows once, whole, when it is done', async ($, on) => {
  const second = new TextEncoder().encode(line('Hotovo, žluťoučký kůň.'))
  // The first tick sees the second line cut inside the two bytes of "ž"
  const cut = new TextEncoder().encode(line('Hotovo, ').slice(0, -6)).length + 1
  const { clock, state, file, calls } = world(on, [run], line('První řádek.'))
  const first = file.bytes
  file.bytes = new Uint8Array([...first, ...second.slice(0, cut)])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(1000)
  expect(drawn(state)).toEqual(['První řádek.'])
  // A tick on the unfinished line waits for it
  await clock.advance(1000)
  expect(drawn(state)).toEqual(['První řádek.'])
  file.bytes = new Uint8Array([...first, ...second])
  await clock.advance(2000)
  expect(drawn(state)).toEqual(['První řádek.', 'Hotovo, žluťoučký kůň.'])
  // The next read starts at the byte after the first line, not at its character count
  expect(calls.filter(c => c.startsWith('read'))).toEqual(['read@0', `read@${first.length}`, `read@${first.length}`])
  // A file that starts over takes its rows with it, before it has a whole line
  file.bytes = second.slice(0, cut)
  await clock.advance(1000)
  expect(drawn(state)).toEqual([])
})

test('pane: ticks that come while a read is still out do not read the same bytes again', async ($, on) => {
  const { clock, calls, state, file } = world(on, [run])
  let release = () => {}
  file.hold = new Promise<void>(r => (release = r))
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(3000)
  expect(calls.filter(c => c.startsWith('read')).length, calls.join(' | ')).toBe(1)
  file.hold = undefined
  release()
  await clock.advance(2000)
  expect(drawn(state).filter(t => t === 'List the folder.').length).toBe(1)
})

// Stands in for savvy-progress: its Transcript press is a write of its own cliView, its list one of its agents
const savvy = {
  name: 'savvy-progress',
  register(on: On) {
    on('command.run', { command: 'press-transcript' }, async $ => {
      await $.state.set({ plugin: 'savvy-progress', key: 'cliView' }, { id: 'other', at: 0 } as never)
      return { text: 'pressed' }
    })
    on('command.run', { command: 'write-agents' }, async ($, e) => {
      await $.state.set({ plugin: 'savvy-progress', key: 'agents' }, JSON.parse(e.args) as never)
      return { text: 'written' }
    })
  },
}

test("savvy-progress's Transcript press opens the pane in its own dispatch", { plugins: [savvy] }, async ($, on) => {
  const { clock, panes, state } = world(on, [run, { ...run, id: 'cli:other', description: 'Other worker' }])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await $.command.run({ command: 'press-transcript', args: '' } as never)
  expect(panes).toContain('cli-agents')
  expect(state.get('cli-agents/selected')?.value).toBe('other')
  // The next tick still catches a press the hook does not see
  state.set('savvy-progress/cliView', { value: { id: W, at: 1 }, version: 2 })
  await clock.advance(1000)
  expect(state.get('cli-agents/selected')?.value).toBe(W)
})

test('pane: a finished worker draws its transcript by itself after the press', { plugins: [savvy] }, async ($, on) => {
  const { clock } = world(on, null)
  await $.command.run({ command: 'write-agents', args: JSON.stringify([{ ...run, status: 'done' }]) } as never)
  await openList($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `w-${W}` })
  // No redraw() here: only the state written may draw the pane again
  await clock.advance(2000)
  expect(await ui.find({ text: /Reading the transcript/ })).toBeUndefined()
  expect(await ui.find({ text: /List the folder/ })).toBeDefined()
})

test('pane: a line over the read cap, cut inside a character, still lines up the next reads', async ($, on) => {
  const READ_MAX = 3 << 20
  const head = '{"type":"assistant","message":{"content":[{"type":"text","text":"'
  // "ž" (two bytes) straddles the end of the first read
  const big = `${head}${'a'.repeat(READ_MAX - head.length - 1)}ž"}]}}\n`
  const { clock, state, calls, append } = world(on, [run], big + line('second'))
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(4000)
  // The big line, joined from its two reads, shows shortened
  expect(drawn(state)).toEqual([`${'a'.repeat(4000)} …`, 'second'])
  const size = new TextEncoder().encode(big + line('second')).length
  append(line('third'))
  await clock.advance(1000)
  expect(drawn(state)).toEqual([`${'a'.repeat(4000)} …`, 'second', 'third'])
  expect(calls.filter(c => c.startsWith('read'))).toEqual(['read@0', `read@${READ_MAX - 1}`, `read@${size}`])
})

test('pane: a transcript not there yet is looked for again after 10 s, not every tick', async ($, on) => {
  const { clock, state, calls, file } = world(on, [run])
  file.isMissing = true
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(5000)
  const lists = () => calls.filter(c => c.startsWith('list')).length
  expect(lists()).toBe(1)
  expect(calls.filter(c => c.startsWith('exists')).length, 'files in the projects folder are skipped').toBe(1)
  file.isMissing = false
  await clock.advance(4000)
  expect(lists(), 'not before 10 s').toBe(1)
  await clock.advance(2000)
  expect(lists()).toBe(2)
  expect(drawn(state)).toContain('List the folder.')
})

test('pane: a transcript that just fits says nothing is left out', async ($, on) => {
  const { clock, state } = world(on, [run], asked('Paint the shed.') + Array.from({ length: 1999 }, (_, i) => line(`row ${i}`)).join(''))
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(1000)
  expect(drawn(state).length).toBe(2000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ text: /left out$/ })).toBeUndefined()
})

test('pane: a long transcript draws its brief, then its newest rows', async ($, on) => {
  const many = Array.from({ length: 300 }, (_, i) => line(`row ${i} ${'y'.repeat(600)}`)).join('')
  const { clock, state, append } = world(on, [run], asked(`Paint the shed. ${'z'.repeat(20_000)}`) + many)
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(1000)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ text: /^Paint the shed/ }), `brief drawn on ${surface}`).toBeDefined()
    expect(await ui.find({ text: /row 299 / }), `newest row drawn on ${surface}`).toBeDefined()
    expect(await ui.find({ text: /^⋯ part of the transcript left out$/ }), `the gap named on ${surface}`).toBeDefined()
    await ui.unmount()
  }
  append(line('row 300'))
  await clock.advance(1000)
  const all = drawn(state)
  expect([all[0]?.slice(0, 15), all.at(-1)], 'after a later read too').toEqual(['Paint the shed.', 'row 300'])
  expect(all.filter(t => t.startsWith('Paint')).length).toBe(1)
  expect(all.join('    ').length).toBeLessThan(80_000)
})

test('pane: thousands of short tool calls still draw, newest row and message box included', async ($, on) => {
  const step = (i: number) =>
    `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `b${i}`, name: 'Bash', input: { command: 'sleep 30' } }] } })}\n` +
    `${JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `b${i}`, content: i === 3499 ? 'last ok' : 'ok' }] } })}\n`
  const { clock, state } = world(on, [run], asked('Paint the shed.') + Array.from({ length: 3500 }, (_, i) => step(i)).join(''))
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(1000)
  expect(drawn(state).length).toBe(2000)
  expect(drawn(state)[0]).toBe('Paint the shed.')
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    // One piece of work, folded; its key is the first call kept
    if (surface === 'desktop') await ui.press({ key: 'fold-b2501' })
    await ui.redraw()
    expect(await ui.find({ text: /last ok/ }), `newest row on ${surface}`).toBeDefined()
    if (surface === 'desktop') expect(await weight(ui)).toBeLessThan(DESKTOP_MAX)
    expect(await ui.find({ type: 'Input' }), `message box on ${surface}`).toBeDefined()
    await ui.unmount()
  }
})

test('pane: bytes that are not UTF-8 in an over-cap line are read past, not over and over', async ($, on) => {
  const READ_MAX = 3 << 20
  const { clock, state, calls, file } = world(on, [run])
  const tail = new TextEncoder().encode(`\n${line('after')}`)
  file.bytes = new Uint8Array([...new Uint8Array(READ_MAX + 10).fill(0xff), ...tail])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(4000)
  expect(drawn(state)).toEqual(['after'])
  expect(calls.filter(c => c === 'read@0').length).toBe(1)
})

test("a Transcript press opens the pane once; later ticks leave it as the person left it", { plugins: [savvy] }, async ($, on) => {
  const { clock, panes } = world(on, [run, { ...run, id: 'cli:other', description: 'Other worker' }])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await clock.advance(1000)
  await $.command.run({ command: 'press-transcript', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await write(ui, clock, 'Go on.')
  await ui.unmount()
  await clock.advance(3000)
  expect(panes.filter(p => p === 'cli-agents').length).toBe(1)
  // A later tick does not show the worker again, which would fold what the person opened
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await after.find({ text: /^Go on\.$/ })).toBeDefined()
  await after.press({ key: 'back' })
  await after.redraw()
  await after.press({ key: `w-${W}` })
  await after.redraw()
  expect(await after.find({ type: 'Input' })).toBeDefined()
  expect(await after.find({ text: /^Go on\.$/ }), "it is not in the next worker's chat").toBeUndefined()
})

test('pane: CLAUDE_CONFIG_DIR is where the transcripts are looked for', async ($, on) => {
  const { clock, calls, state } = world(on, [run], undefined, { USERPROFILE: 'C:\\Users\\other', CLAUDE_CONFIG_DIR: 'C:\\Users\\me\\.claude\\' })
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await openWorker($)
  await clock.advance(2000)
  expect(calls.find(c => c.startsWith('list'))?.replace(/\\+/g, '/'), 'the projects folder under it').toContain('C:/Users/me/.claude/projects')
  expect(drawn(state)).toContain('List the folder.')
})

const START = { cwd: '.', surface: 'desktop', isInteractive: true } as never
const cli = (id: string, more: object = {}) => ({ ...run, id: `cli:${id}`, description: `Worker ${id}`, ...more })
const begun = (cwd: string) => `${JSON.stringify({ type: 'user', cwd, message: { content: 'Go.' } })}\n`
const openList = async ($: Engine) => {
  await $.session.start(START)
  await $.command.run({ command: 'cli-agents', args: '' } as never)
}
// The icon each card draws, by worker
const icons = async (ui: { findAll: (q: { type: string }) => Promise<{ key: string | undefined; children: unknown[] }[]> }) => {
  const source = (node: unknown): string => {
    const { type, props, children = [] } = (node ?? {}) as { type?: string; props?: { source?: string }; children?: unknown[] }
    return type === 'Svg' ? (props?.source ?? '') : children.map(source).join('')
  }
  return Object.fromEntries((await ui.findAll({ type: 'Button' })).map(b => [b.key, b.children.map(source).join('')]))
}

test('pane: the list opens a worker and comes back, the terminal without icons', async ($, on) => {
  const { clock } = world(on, [cli(W, { stepNote: 'Counting the files', stepDone: 2, stepTotal: 5, model: '\x1b[1mclaude-opus-5-5\x1b[0m' })], begun('/work/acorn-shop'))
  await openList($)
  await clock.advance(1000)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const card = await ui.find({ key: `w-${W}` })
    for (const text of [`Worker ${W}`, 'Counting the files', 'acorn-shop · 2 of 5']) expect(card?.text, surface).toContain(text)
    expect(card?.props.label).toBe(`Worker ${W}: Working, Counting the files, acorn-shop, 2 of 5`)
    expect(card?.text.includes('●'), 'the glyph stands in for the icon').toBe(surface === 'terminal')
    expect((await ui.findAll({ type: 'Svg' })).length, surface).toBe(surface === 'desktop' ? 1 : 0)
    expect(await ui.find({ type: 'Input' })).toBeUndefined()
    await ui.press({ key: `w-${W}` })
    await ui.redraw()
    expect(await ui.find({ type: 'Input' }), surface).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^acorn-shop · Opus 5\.5$/ }), surface).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^(● )?Counting the files · 2 of 5$/ }), surface).toBeDefined()
    expect(await ui.find({ key: 'plan' }), 'no plan in this transcript to open').toBeUndefined()
    expect(await ui.find({ key: `w-${W}` })).toBeUndefined()
    await ui.press({ key: 'back' })
    await ui.redraw()
    expect(await ui.find({ type: 'Input' })).toBeUndefined()
    expect(await ui.find({ key: `w-${W}` }), surface).toBeDefined()
    await ui.unmount()
  }
})

test('pane: the heading counts the workers by state; running first, then quiet, then finished', async ($, on) => {
  const { settings, write } = world(on, [
    cli('old', { stepNote: 'Sanding' }),
    cli('late', { unresponsive: true, stepNote: 'Drying' }),
    cli('ended', { status: 'done', stepDone: 2, stepTotal: 3 }),
    cli('broken', { status: 'failed' }),
    cli('new'),
  ])
  await openList($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Button' })).map(b => b.key)).toEqual(['w-new', 'w-old', 'w-late', 'w-broken', 'w-ended'])
  expect((await ui.findAll({ type: 'Text' }))[0]?.text).toBe('2 working, 1 asleep, 1 done, 1 failed')
  const said = async () => (await ui.findAll({ type: 'Button' })).map(b => b.text)
  // The note is what a running worker does; a quiet one is said to be asleep
  expect(await said()).toEqual([expect.stringContaining('Working'), expect.stringContaining('Sanding'), expect.stringContaining('Asleep'), expect.stringContaining('Failed'), expect.stringMatching(/Done\s*3 of 3/)])
  settings.language = 'čeština'
  await ui.redraw()
  expect((await ui.findAll({ type: 'Text' }))[0]?.text).toBe('2 pracují, 1 spí, 1 má hotovo, 1 skončil chybou')
  write([cli('ended', { status: 'done' })])
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  await ui.redraw()
  expect((await ui.findAll({ type: 'Text' }))[0]?.text).toBe('1 má hotovo')
  // Settings that cannot be read: the locale decides, and the pane still draws
  settings.isBroken = true
  await ui.redraw()
  expect((await ui.findAll({ type: 'Text' }))[0]?.text).toMatch(/^1 (má hotovo|done)$/)
})

// WCAG's contrast of two #rrggbb colours
const contrast = (a: string, b: string): number => {
  const [low, high] = [a, b]
    .map(color => {
      const [red, green, blue] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue! + 0.05
    })
    .sort((x, y) => x - y)
  return high! / low!
}

test('swap: a pick changes every worker of the project at once, and a new session still has it', async ($, on) => {
  const { clock, state, calls, others, store } = world(on, [cli('bus'), cli('twin'), cli(W)], begun('/work/acorn-shop'), undefined, { 'look/night-bus': { style: 'neon', subject: 'van' } })
  others.set('twin', begun('C:\\work\\acorn-shop\\.claude\\worktrees\\new-door'))
  others.set('bus', begun('/work/night-bus'))
  const share = { state: 'run', from: 0.5, to: 0.5 } as const
  await $.session.start(START)
  await openWorker($)
  await clock.advance(1000)
  expect(calls.filter(c => c.startsWith('list')).length, 'the others are found in the first one\'s folder').toBe(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const press = async (key: string) => (await ui.press({ key }), await ui.redraw())
  expect(await ui.find({ key: 'style-neon' }), 'closed at first').toBeUndefined()
  await press('swap')
  const choices = (await ui.findAll({ type: 'Button' })).filter(b => /^(style|subject)-/.test(b.key ?? ''))
  expect(choices.map(b => b.key)).toEqual([...STYLE_IDS.map(x => `style-${x}`), ...SUBJECTS.map(x => `subject-${x}`)])
  expect(choices.filter(b => String(b.props.label).startsWith('✓ ')).length, 'one style and one subject are marked').toBe(2)
  await press('style-blocks')
  await press('subject-sheet')
  expect((await ui.find({ key: 'style-blocks' }))?.text).toBe('✓ Building blocks')
  expect((await ui.find({ key: 'subject-sheet' }))?.text).toBe('✓ Document')
  await press('back')
  const picked = iconSvg({ style: 'blocks', subject: 'sheet', ...share })
  const list = { [`w-${W}`]: picked, 'w-twin': picked, 'w-bus': iconSvg({ style: 'neon', subject: 'van', ...share }) }
  expect(await icons(ui)).toEqual(list)
  await press('w-twin')
  expect(await ui.find({ key: 'style-neon' }), 'closed again for the next worker').toBeUndefined()
  await press('back')
  await ui.unmount()

  // Another chat, meanwhile, picks for its own project; then this one starts anew
  expect([...store]).toEqual([['look/night-bus', { style: 'neon', subject: 'van' }], ['look/acorn-shop', { style: 'blocks', subject: 'sheet' }]])
  store.set('look/night-bus', { style: 'signs', subject: 'cabin' })
  for (const key of [...state.keys()]) if (key.startsWith('cli-agents/')) state.delete(key)
  await $.session.start(START)
  expect(state.get('cli-agents/looks')?.value).toEqual({ 'acorn-shop': { style: 'blocks', subject: 'sheet' }, 'night-bus': { style: 'signs', subject: 'cabin' } })
  // And a pick made while this chat runs shows when the pane opens
  store.set('look/night-bus', { style: 'orbs', subject: 'terminal' })
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await icons(again)).toEqual({ ...list, 'w-bus': iconSvg({ style: 'orbs', subject: 'terminal', ...share }) })
})

test('swap: the frame of the chosen icons is seen on a light and a dark pane and beside every ground', async ($, on) => {
  const { clock } = world(on, [cli(W)], begun('/work/acorn-shop'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'swap' })
  await ui.redraw()
  const choices = ((await ui.findAll({ type: 'Box' })) as Node[]).filter(b => holds(b, c => c.type === 'Svg' && c.props?.width === 56)).map(b => [String(b.props?.borderColor), String(b.props?.backgroundColor)] as const)
  const frames = choices.filter(([edge, ground]) => edge !== ground).map(([edge]) => edge)
  expect([choices.length, frames.length]).toEqual([STYLE_IDS.length + SUBJECTS.length, 2])
  // The desktop's two panes; the subjects to pick from have all the grounds
  const beside = ['#ffffff', '#1f1f1f', ...choices.map(([, ground]) => ground)]
  for (const frame of frames) for (const c of beside) expect(contrast(frame, c), `${frame} on ${c}`).toBeGreaterThan(3)
})

test('swap: two picks pressed at once are both kept', async ($, on) => {
  const { clock, store } = world(on, [cli(W)], begun('/work/acorn-shop'))
  await $.session.start(START)
  await openWorker($)
  await clock.advance(1000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'swap' })
  await ui.redraw()
  await Promise.all([ui.press({ key: 'style-neon' }), ui.press({ key: 'subject-sheet' })])
  expect(store.get('look/acorn-shop')).toEqual({ style: 'neon', subject: 'sheet' })
})

test('swap: a pick changes its own part of what the store holds now, and says when it is not saved', async ($, on) => {
  const { clock, settings, store, toasts } = world(on, [cli(W)], begun('/work/acorn-shop'))
  await $.session.start(START)
  await openWorker($)
  await clock.advance(1000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'swap' })
  await ui.redraw()
  // Another chat picks for the same project
  store.set('look/acorn-shop', { style: 'neon', subject: 'van' })
  await ui.press({ key: 'subject-sheet' })
  expect(store.get('look/acorn-shop')).toEqual({ style: 'neon', subject: 'sheet' })
  expect(toasts).toEqual([])
  settings.isDiskFull = true
  await ui.press({ key: 'style-signs' })
  expect(toasts).toEqual([expect.stringMatching(/^Icon not saved: .*disk full/)])
})

test('swap: a stored value that is no known style and subject is passed over', async ($, on) => {
  const { clock, state } = world(on, [cli(W)], begun('/work/constructor'), undefined, {
    'look/a': 'neon',
    'look/b': { style: 'orbs', subject: 'castle' },
    'look/c': { subject: 'van' },
    'look/d': null,
    'look/night-bus': { style: 'neon', subject: 'van' },
    other: { style: 'neon', subject: 'van' },
  })
  await openList($)
  await clock.advance(1000)
  expect(state.get('cli-agents/looks')?.value).toEqual({ 'night-bus': { style: 'neon', subject: 'van' } })
  // A project named as something every object has takes the default too, light orbs
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(SUBJECTS.map(subject => iconSvg({ style: 'orbs', subject, state: 'run', from: 0.5, to: 0.5 }))).toContain((await icons(ui))[`w-${W}`])
})

test('icon: the same svg while no step is made, then a rise from the share before', async ($, on) => {
  const { clock, state, write } = world(on, [cli(W, { stepDone: 2, stepTotal: 5 })], begun('/work/acorn-shop'))
  await openList($)
  await clock.advance(1000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const draw = async () => (await ui.redraw(), (await icons(ui))[`w-${W}`])
  const first = await draw()
  const version = state.get('cli-agents/workers')?.version
  const subject = SUBJECTS.find(x => first === iconSvg({ style: 'orbs', subject: x, state: 'run', from: 0.4, to: 0.4 }))!
  expect(subject, 'at rest at its own share').toBeDefined()
  // savvy-progress writes cost, tokens and time every second
  const ticks = async (more: object) => {
    for (let i = 1; i < 4; i++) {
      write([cli(W, { ...more, costUsd: i, tokens: i * 100, steps: i })])
      await clock.advance(1000)
    }
  }
  await ticks({ stepDone: 2, stepTotal: 5 })
  expect(await draw()).toBe(first)
  expect(state.get('cli-agents/workers')?.version, 'nothing to redraw for').toBe(version)
  await ticks({ stepDone: 3, stepTotal: 5 })
  expect(await draw(), 'still from the share before, ticks later').toBe(iconSvg({ style: 'orbs', subject, state: 'run', from: 0.4, to: 0.6 }))
  await ticks({ stepDone: 3, stepTotal: 5, status: 'done' })
  expect(await draw(), 'it only paused').toBe(iconSvg({ style: 'orbs', subject, state: 'done', from: 0.4, to: 0.6 }))
  await ticks({ stepDone: 4, stepTotal: 5, status: 'done' })
  expect(await draw(), 'its last step is taken as made').toBe(iconSvg({ style: 'orbs', subject, state: 'done', from: 0.6, to: 1 }))
  await ticks({ status: 'done' })
  expect(await draw(), 'with no steps').toBe(iconSvg({ style: 'orbs', subject, state: 'done', from: 0.6, to: 1 }))
})

test("project: read once from a transcript's start, and a file just begun is asked again after 10 s", async ($, on) => {
  const { clock, calls, append, state } = world(on, [cli(W)], line('No folder yet.'))
  const heads = () => calls.filter(c => c === 'head').length
  const project = () => (state.get('cli-agents/workers')?.value as { project: string }[])[0]?.project
  await openList($)
  await clock.advance(5000)
  expect([heads(), project()]).toEqual([1, ''])
  // An icon is a project's: none to swap yet
  await openWorker($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 'swap' })).toBeUndefined()
  append(begun('C:\\work\\acorn-shop\\.claude\\worktrees\\new-door'))
  await clock.advance(3000)
  expect(heads(), 'not before 10 s').toBe(1)
  await clock.advance(20_000)
  expect([heads(), project()]).toEqual([2, 'acorn-shop'])
  await ui.redraw()
  expect(await ui.find({ key: 'swap' })).toBeDefined()
})

test('project: 64 KB that name no folder are not read again', async ($, on) => {
  const { clock, calls } = world(on, [cli(W)], line('x'.repeat(70_000)))
  await openList($)
  await clock.advance(30_000)
  expect(calls.filter(c => c === 'head').length).toBe(1)
})

const planCall = (input: unknown) => `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'p', name: 'mcp__ccd_turn__update_plan', input }] } })}\n`

test("detail: the worker's plan opens above the field, its steps told apart by more than colour", async ($, on) => {
  const items = ['Sand', 'Paint', 'Dry'].map((content, i) => ({ content, status: i ? 'pending' : 'in_progress' }))
  const { clock, append, file, write } = world(on, [cli(W, { stepNote: 'Painting', stepDone: 1, stepTotal: 3 })], planCall({ items }) + planCall({ items: 'x' }))
  await $.session.start(START)
  await openWorker($)
  await clock.advance(1000)
  let isOpen = false
  const steps = async (surface: 'desktop' | 'terminal') => {
    const ui = await $.ui.mount({ ...PANE, surface })
    const drawn = async () => (await ui.redraw(), (await ui.findAll({ type: 'Text' })).map(t => t.text).filter(t => /^[✓▸○] /.test(t)))
    // Shut at first, open until it is pressed again
    const before = await drawn()
    if (!before.length && (await ui.find({ key: 'plan' }))) {
      expect(isOpen).toBe(false)
      await ui.press({ key: 'plan' })
      isOpen = true
    }
    const steps = await drawn()
    await ui.unmount()
    return steps
  }
  expect(await steps('desktop')).toEqual(['▸ Sand', '○ Paint', '○ Dry'])
  append(planCall({ advance: true }))
  await clock.advance(1000)
  for (const surface of ['desktop', 'terminal'] as const) expect(await steps(surface), surface).toEqual(['✓ Sand', '▸ Paint', '○ Dry'])
  // A transcript that starts over takes its plan with it
  file.bytes = new TextEncoder().encode(line('Anew.'))
  await clock.advance(1000)
  expect(await steps('desktop')).toEqual([])
  // Done after a turn, with steps still to come: it only paused
  append(planCall({ items }))
  write([cli(W, { status: 'done' })])
  await clock.advance(1000)
  expect(await steps('desktop')).toEqual(['▸ Sand', '○ Paint', '○ Dry'])
  // A worker ends with its last step in progress; the app checks it off
  append(planCall({ done: [1, 2], start: 3 }))
  await clock.advance(1000)
  expect(await steps('desktop')).toEqual(['✓ Sand', '✓ Paint', '✓ Dry'])
  // Not while it is still at work on it
  write([cli(W)])
  await clock.advance(1000)
  expect(await steps('desktop')).toEqual(['✓ Sand', '✓ Paint', '▸ Dry'])
})

test('detail: a worker that is done keeps the steps it reported, only the last one is taken as made', async ($, on) => {
  const { clock, append, write } = world(on, [run], line('Go.'))
  await $.session.start(START)
  await openWorker($)
  // What the opened worker's card says and lights, and what its card in the list says
  const told = async (more: object) => {
    write([cli(W, more)])
    await clock.advance(1000)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const text = (await ui.findAll({ type: 'Text' })).map(t => t.text.match(/^(?:Done|Working) · (.*)$/)?.[1] ?? '').find(Boolean)
    const lit = (await ui.findAll({ type: 'Box' })).filter(b => b.props.height === 0.25 && b.props.backgroundColor === '#ff4fa8').length
    await ui.press({ key: 'back' })
    await ui.redraw()
    const listed = (await ui.find({ key: `w-${W}` }))?.props.label
    await ui.press({ key: `w-${W}` })
    await ui.unmount()
    return [text, lit, listed]
  }
  const status = 'done'
  expect(await told({ status, stepDone: 2, stepTotal: 5 })).toEqual(['2 of 5', 2, `Worker ${W}: Done, 2 of 5`])
  expect(await told({ status, stepDone: 3, stepTotal: 5 })).toEqual(['3 of 5', 3, `Worker ${W}: Done, 3 of 5`])
  expect(await told({ stepDone: 4, stepTotal: 5 })).toEqual(['4 of 5', 4, `Worker ${W}: Working, 4 of 5`])
  expect(await told({ status, stepDone: 4, stepTotal: 5 })).toEqual(['5 of 5', 5, `Worker ${W}: Done, 5 of 5`])
  expect(await told({ status, stepDone: 5, stepTotal: 5 })).toEqual(['5 of 5', 5, `Worker ${W}: Done, 5 of 5`])
  // With no numbers of its own the steps are those of its plan
  append(planCall({ items: ['completed', 'in_progress', 'pending', 'pending'].map((s, i) => ({ content: `step ${i}`, status: s })) }))
  expect(await told({ status })).toEqual(['1 of 4', 1, `Worker ${W}: Done`])
  append(planCall({ done: [2, 3], start: 4 }))
  expect(await told({ status })).toEqual(['4 of 4', 4, `Worker ${W}: Done`])
})

test('pane: a worker savvy-progress no longer lists gives way to the list', async ($, on) => {
  const { clock, write } = world(on, [cli(W), cli('other')])
  await $.session.start(START)
  await openWorker($)
  write([cli('other')])
  await clock.advance(1000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Input' })).toBeUndefined()
  expect(await ui.find({ key: 'w-other' })).toBeDefined()
})

test('pane: twenty workers draw whole, icons included, and a long title is cut before an emoji', async ($, on) => {
  const { write } = world(on, Array.from({ length: 20 }, (_, i) => cli(`n${i}`, { stepNote: `Note ${i}.` })))
  await openList($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Svg' })).length).toBe(20)
  // The oldest is the last drawn
  expect((await ui.findAll({ type: 'Button' })).at(-1)?.text).toContain('Note 0.')
  const long = `${'x'.repeat(119)}😀 and on`
  write([cli(W, { description: long, stepNote: long })])
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  await ui.redraw()
  expect((await ui.find({ key: `w-${W}` }))?.props.label).toBe(`${'x'.repeat(119)} …: Working, ${'x'.repeat(119)} …`)
})

const chatLines = (n: number, text: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => `${JSON.stringify({ type: 'assistant', uuid: `a${i}`, timestamp: `2026-12-19T10:00:${String(i % 60).padStart(2, '0')}.000Z`, message: { content: [{ type: 'text', text: text(i) }] } })}\n`).join('')
const calls = (id: string, results: { text: string; isError?: boolean }[], timestamp?: string) =>
  results.map((r, i) => `${JSON.stringify({ type: 'assistant', timestamp, message: { content: [{ type: 'tool_use', id: `${id}${i}`, name: 'Bash', input: { command: `step ${id}${i}` } }] } })}\n${JSON.stringify({ type: 'user', timestamp, message: { content: [{ type: 'tool_result', tool_use_id: `${id}${i}`, content: r.text, is_error: r.isError ?? false }] } })}\n`).join('')
const texts = async (ui: { findAll: (q: { type: 'Text' | 'Markdown' }) => Promise<{ text: string }[]> }) => (await ui.findAll({ type: 'Markdown' })).map(t => t.text)
const openChat = async ($: Engine, clock: { advance: (ms: number) => Promise<void> }) => {
  await $.session.start(START)
  await openWorker($)
  await clock.advance(1000)
}

test('chat: the calls between two messages are one line, which opens and shuts by its first call', async ($, on) => {
  const { clock, append } = world(on, [run], asked('Paint the shed.') + calls('p', [{ text: `\x1b[32m  primed\x1b[0m\n  twice\n   \nthrice\n${' '.repeat(40)}far` }, { text: 'no brush', isError: true }]) + line('Primed.'))
  await openChat($, clock)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const fold = async () => (await ui.find({ key: 'fold-p0' }))!
    // VS Code and the phones draw the label alone
    expect([(await fold()).text, (await fold()).props.label], surface).toEqual(['▸ 2 commands · 1 error', '▸ 2 commands, 1 error'])
    expect(await ui.find({ text: /primed/ })).toBeUndefined()
    await ui.press({ key: 'fold-p0' })
    append(calls('late', [{ text: 'ok' }]) + line('Later.'))
    await clock.advance(1000)
    await ui.redraw()
    expect((await fold()).text, 'still open as the chat grows').toBe('▾ 2 commands · 1 error')
    const block = (await ui.findAll({ type: 'Text' })).find(t => t.props.mono)
    // The desktop would put a long word below ordinary spaces and leave their row empty; a line of spaces alone keeps them, and so does a deep indent
    const own = (text: string) => (surface === 'desktop' ? text.replaceAll(' ', '\u00a0') : text)
    const mark = own('  ⎿ ')
    expect(block?.text, surface).toBe(`Bash: step p0\n${mark}${own('  ')}primed\n${own('      ')}twice\n       \n${own('    ')}thrice\n${' '.repeat(44)}far\nBash: step p1\n${mark}no brush`)
    expect((await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'error').map(t => t.text)).toEqual([' · 1 error', `\n${mark}no brush`])
    // In a row the desktop lets a long word of the error run out of the box
    const around = ((await ui.findAll({ type: 'Box' })) as Node[]).filter(b => holds(b, c => c.props?.mono === true))
    expect(around.map(b => b.props?.flexDirection)).toEqual(['column'])
    await ui.press({ key: 'fold-p0' })
    await ui.redraw()
    expect(await ui.find({ text: /primed/ })).toBeUndefined()
    // Opened anew, a chat starts folded
    for (const key of ['fold-p0', 'back', `w-${W}`]) {
      await ui.press({ key })
      await ui.redraw()
    }
    expect((await fold()).text).toBe('▸ 2 commands · 1 error')
    await ui.unmount()
  }
})

test('chat: on the desktop scripts and commands keep their own spaces, so that they run when copied', async ($, on) => {
  const code = 'if (isDry) {\n  paint()\n}'
  const { clock } = world(on, [run], `${asked('Paint the shed.')}${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 's0', name: 'REPL', input: { code } }, { type: 'tool_use', id: 's1', name: 'Bash', input: { command: code } }] } })}\n${line('Primed.')}`)
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-s0' })
  await ui.redraw()
  expect((await ui.findAll({ type: 'Text' })).find(t => t.props.mono)?.text).toBe(`${code}\nBash: ${code}`)
  await ui.unmount()
})

test('chat: a long message shows three lines until it is opened; the brief says whose it is', async ($, on) => {
  const from = { isMeta: true, origin: { kind: 'peer', name: 'Garden plans' }, timestamp: '2026-12-19T10:00:00.000Z' }
  const peer = (uuid: string, text: string) => `${JSON.stringify({ type: 'user', uuid, ...from, message: { content: `Another Claude session sent a message:\n<cross-session-message from="x" from-name="Garden plans">\n${text}\n</cross-session-message>` } })}\n`
  const long = `Paint the shed.\n${'Two coats. '.repeat(90)}End.`
  const { clock, settings } = world(on, [run], peer('u1', long) + line('Yes.') + peer('u2', 'Use less paint.'))
  await openChat($, clock)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const shown = async () => (await ui.findAll({ type: 'Text' })).filter(t => /^(Paint|Use)/.test(t.text)).map(t => [t.props.maxLines, t.text.endsWith('End.') || t.text === 'Use less paint.'])
    expect(await shown(), surface).toEqual([[3, false], [undefined, true]])
    expect((await ui.find({ type: 'Text', text: /^(▶ )?Brief from the chat Garden plans · \d\d:\d\d$/ })) && (await ui.find({ type: 'Text', text: /^(▶ )?Message from the chat Garden plans · / })), surface).toBeDefined()
    expect((await ui.find({ key: 'whole-u1' }))?.props.label).toBe('Whole brief ▾')
    await ui.press({ key: 'whole-u1' })
    await ui.redraw()
    expect(await shown(), surface).toEqual([[undefined, true], [undefined, true]])
    expect((await ui.find({ key: 'whole-u1' }))?.props.label).toBe('Show less ▴')
    await ui.press({ key: 'whole-u1' })
    await ui.unmount()
  }
  settings.language = 'czech'
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^Zadání z chatu Garden plans · / })).toBeDefined()
})

test('chat: a sent message waits in the chat, then is the one the worker read', async ($, on) => {
  const { clock, append, state } = world(on, [run], asked('Paint the shed.') + line('Yes.'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await write(ui, clock, ' And the door? ')
  const kept = state.get('cli-agents/mine')?.value as { to: string; text: string; at: string }[]
  expect(kept).toEqual([{ to: W, text: 'And the door?', at: '2026-12-19T10:00:01.000Z' }])
  state.set('cli-agents/mine', { value: [...kept, { ...kept[0], to: 'other', text: 'Not here.' }], version: 9 })
  expect(await headsOf(ui)).toEqual(['Brief', 'You · T · sent'])
  // It comes in the middle of the worker's turn, framed as any chat's message
  append(said('q1', 9, framed('And the door?'), fromChat))
  await clock.advance(1000)
  expect(await headsOf(ui)).toEqual(['Brief', 'You · T'])
})

test("chat: a page of the newest messages, more by a press, and the first drawn stays while new ones come", async ($, on) => {
  const { clock, append } = world(on, [run], asked('Paint the shed.') + chatLines(100, i => `Text ${i}`))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect([await texts(ui)].map(t => [t[0], t.at(-1), t.length])).toEqual([['Text 60', 'Text 99', 40]])
  append(line('New one.'))
  await clock.advance(1000)
  await ui.redraw()
  expect([await texts(ui)].map(t => [t[0], t.at(-1), t.length])).toEqual([['Text 60', 'New one.', 41]])
  await ui.press({ key: 'older' })
  await ui.redraw()
  expect([await texts(ui)].map(t => [t[0], t.length])).toEqual([['Text 21', 80]])
  await ui.press({ key: 'older' })
  await ui.redraw()
  expect([await texts(ui)].map(t => [t[0], t.length])).toEqual([['Text 0', 101]])
  expect(await ui.find({ key: 'older' })).toBeUndefined()
  // A page of new ones later the oldest go
  await ui.press({ key: 'back' })
  await ui.redraw()
  await ui.press({ key: `w-${W}` })
  await ui.redraw()
  append(chatLines(100, i => `More ${i}`))
  await clock.advance(1000)
  await ui.redraw()
  expect((await texts(ui)).length).toBe(40)
})

test('chat: the desktop gets no more than it draws, however much is asked for', async ($, on) => {
  // Neon has the largest icons
  const { clock } = world(on, [cli(W, { stepDone: 3, stepTotal: 90 })], begun('/work/acorn-shop') + chatLines(1990, i => `Text "${i}"\n`), undefined, { 'look/acorn-shop': { style: 'neon', subject: 'van' } })
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'swap' })
  for (let i = 0; i < 60 && (await ui.find({ key: 'older' })); i++) {
    await ui.press({ key: 'older' })
    await ui.redraw()
  }
  const drawn = await texts(ui)
  expect([drawn.length > 100, drawn.at(-1)?.trim()]).toEqual([true, 'Text "1989"'])
  expect(await weight(ui)).toBeLessThan(DESKTOP_MAX)
  expect(await ui.find({ text: /left out$/ }), 'the gap is named').toBeDefined()
  expect((await ui.findAll({ type: 'Box' })).filter(b => b.props.height === 0.25).length, 'ninety steps share the bar').toBe(24)
})

test('chat: long texts between messages from two sides stay within it too', async ($, on) => {
  const both = Array.from({ length: 60 }, (_, i) => asked(`Ask ${i} ${'"q"\n'.repeat(300)}`) + line(`Say ${i} ${'"a"\n'.repeat(300)}`)).join('')
  const { clock } = world(on, [cli(W)], begun('/work/acorn-shop') + both, undefined, { 'look/acorn-shop': { style: 'neon', subject: 'van' } })
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await weight(ui)).toBeLessThan(DESKTOP_MAX)
  expect((await texts(ui)).at(-1)).toMatch(/^Say 59 /)
  // The still ones have no text of their own; the two that move say the state
  const svgs = (await ui.findAll({ type: 'Svg' })).map(x => [x.props.width, x.props.alt === '', String(x.props.source).includes('none!important}</style>')])
  expect(svgs.filter(([size]) => size !== 28)).toEqual([[72, false, false], [36, false, false], [44, false, false]])
  expect((await ui.findAll({ type: 'Svg' })).every(x => String(x.props.source).includes('prefers-reduced-motion:reduce') || x.props.width === 28), 'what moves can be asked to stand still').toBe(true)
  expect(svgs.filter(([size, isMute, isStill]) => size === 28 && isMute && isStill).length).toBe(4)
})

test('chat: rows an older version kept draw, and a narrow pane has no icon column', async ($, on) => {
  const { clock, state } = world(on, [run], asked('Paint the shed.'))
  await openChat($, clock)
  state.set('cli-agents/rows', { value: [{ kind: 'prompt', text: 'Paint.' }, { kind: 'text', text: 'Yes.' }, { kind: 'tool', text: 'Bash: ls' }, { kind: 'result', text: 'a', isError: false }], version: 99 })
  for (const bodyColumns of [80, 40]) {
    const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns }, surface: 'desktop' })
    expect([(await ui.findAll({ type: 'Markdown' })).length, (await ui.find({ key: 'fold-r2' }))?.text]).toEqual([1, '▸ 1 command'])
    expect((await ui.findAll({ type: 'Svg' })).filter(x => x.props.width === 28).length).toBe(bodyColumns === 80 ? 1 : 0)
    await ui.unmount()
  }
})

test('chat: a one-line answer narrows with the pane, the small icon stands at its top, the button beside the title keeps its line', async ($, on) => {
  const { clock } = world(on, [cli(W)], begun('/work/acorn-shop') + line('Two.\nLines.') + line('Fixed `/work/acorn-shop/src/shed/walls/paint.test.ts`.'))
  await openChat($, clock)
  const isAnswer = (n: Node) => holds(n, c => c.type === 'Markdown')
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const boxes = (await ui.findAll({ type: 'Box' })) as Node[]
    await ui.unmount()
    const answers = boxes.filter(isAnswer).map(b => b.props)
    const around = boxes.filter(b => holds(b, isAnswer)).map(b => b.props?.flexDirection ?? 'row')
    if (surface === 'terminal') {
      const plain = { paddingLeft: 2, flexDirection: 'column' }
      expect([answers, around], 'the terminal needs no row').toEqual([[plain, plain], ['column', 'column']])
      continue
    }
    expect([answers.map(p => [p?.flexShrink, p?.minWidth]), around]).toEqual([[[undefined, undefined], [1, 0]], ['column', 'row']])
    // The app puts an icon in the middle of a row that has no alignItems
    expect(boxes.filter(b => holds(b, c => c.type === 'Svg' && c.props?.width === 28)).map(b => b.props?.alignItems)).toEqual(['flex-start'])
    expect(boxes.filter(b => holds(b, c => c.type === 'Button' && c.props?.key === 'swap')).map(b => b.props?.flexShrink)).toEqual([0])
  }
})

test('chat: on the terminal the messages scroll alone where the pane is tall enough, and with the plan shut', async ($, on) => {
  const { clock } = world(on, [run], asked('Paint the shed.') + planCall({ items: [{ content: 'Sand', status: 'in_progress' }] }))
  await openChat($, clock)
  const scrolls = async (surface: 'desktop' | 'terminal', bodyRows: number, press?: string) => {
    const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, scroll: { offset: 0, bodyRows } }, surface })
    if (press) await ui.press({ key: press })
    await ui.redraw()
    const n = (await ui.findAll({ type: 'Box' })).filter(b => b.props.overflowY === 'scroll').length
    await ui.unmount()
    return n
  }
  expect([await scrolls('terminal', 40), await scrolls('terminal', 12), await scrolls('desktop', 40), await scrolls('terminal', 40, 'plan')]).toEqual([1, 0, 0, 0])
})

const NEON = { 'look/acorn-shop': { style: 'neon', subject: 'van' } }
const smallIcons = async (ui: { findAll: (q: { type: 'Svg' }) => Promise<{ props: { width?: number } }[]> }) => (await ui.findAll({ type: 'Svg' })).filter(x => x.props.width === 28).length

test('chat: each answer of a long chat can be reached, the icon at the newest four, picking an icon hides none', async ($, on) => {
  // With an icon at each answer 14 of these would fit; with four beside the icons to pick from not all
  const both = Array.from({ length: 30 }, (_, i) => asked(`Ask ${i}`) + line(`Say ${i} ${'x'.repeat(1800)}`)).join('')
  const { clock } = world(on, [cli(W)], begun('/work/acorn-shop') + both, undefined, NEON)
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'older' })
  await ui.redraw()
  const said = async () => (await texts(ui)).map(t => t.split(' ')[1])
  const all = Array.from({ length: 30 }, (_, i) => String(i))
  expect(await said()).toEqual(all)
  expect(await smallIcons(ui)).toBe(4)
  // The bubbles stay in line: the column of the icon is there at each, and at the dots
  const columns = (await ui.findAll({ type: 'Box' })).filter(b => b.props.width === 4)
  expect([columns.length, columns.map(c => c.children.length > 0).lastIndexOf(false)], 'the last one is the dots').toEqual([31, 30])
  expect(columns.slice(26, 30).every(c => c.children.length > 0)).toBe(true)
  await ui.press({ key: 'swap' })
  await ui.redraw()
  expect(await ui.find({ key: 'style-neon' })).toBeDefined()
  expect([await said(), await smallIcons(ui)]).toEqual([all, 0])
  expect(await weight(ui)).toBeLessThan(DESKTOP_MAX)
})

test('chat: the dots of a worker at work move on one beat of 8 a second, as the icons do', async ($, on) => {
  const { clock } = world(on, [cli(W)], begun('/work/acorn-shop') + line('Say'), undefined, NEON)
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const dots = (await ui.findAll({ type: 'Svg' })).map(x => String(x.props.source)).find(s => s.includes('@keyframes dot{')) ?? ''
  const [secs, up, stop, down] = (/animation:dot ([\d.]+)s steps\((\d+)\) infinite\}.*@keyframes dot\{(\d+)%\{[^}]*:steps\((\d+)\)\}\}/.exec(dots) ?? []).slice(1).map(Number) as [number, number, number, number]
  // Up and down again, a step each eighth of a second
  expect([up, down]).toEqual([(secs * 8 * stop) / 100, (secs * 8 * (100 - stop)) / 100])
  const lags = [...dots.matchAll(/animation-delay:([\d.]+)s/g)].map(m => Number(m[1]) * 8)
  expect([lags.length, lags.every(Number.isInteger)]).toEqual([2, true])
  await ui.unmount()
})

// Quotes double in the tree's JSON, lines get an indent each: the one meets the desktop's bound, the other the engine's
for (const [what, text, isPicking] of [['quotes', '"'.repeat(570), true], ['lines', 'q\n'.repeat(290), false]] as const) {
  test(`chat: a fold too large to draw whole keeps its line and shows its newest calls, so it can be shut (${what})`, async ($, on) => {
    const results = Array.from({ length: 120 }, (_, i) => ({ text: `${text}end ${i}`, isError: i % 2 > 0 }))
    const { clock } = world(on, [cli(W)], begun('/work/acorn-shop') + line('Before.') + calls('c', results) + line('After.'), undefined, NEON)
    await openChat($, clock)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    if (isPicking) await ui.press({ key: 'swap' })
    const fold = async () => (await ui.redraw(), (await ui.find({ key: 'fold-c0' }))?.text)
    expect([await fold(), await texts(ui)]).toEqual(['▸ 120 commands · 60 errors', ['Before.', 'After.']])
    await ui.press({ key: 'fold-c0' })
    expect([await fold(), (await texts(ui)).at(-1)]).toEqual(['▾ 120 commands · 60 errors', 'After.'])
    const block = (await ui.findAll({ type: 'Text' })).find(t => t.props.mono)!.text
    expect([block.split('\n')[0], block.endsWith('end 119')]).toEqual(['⋯ part of the transcript left out', true])
    expect(await weight(ui)).toBeLessThan(DESKTOP_MAX)
    await ui.press({ key: 'fold-c0' })
    expect([await fold(), await texts(ui)]).toEqual(['▸ 120 commands · 60 errors', ['Before.', 'After.']])
  })
}

for (const [what, answer] of [['from the newest', line('"'.repeat(1000))], ['from the oldest', '']]) {
  test(`chat: a message opened where the drawing is full stays, so it can be shut (${what})`, async ($, on) => {
    const asks = Array.from({ length: 26 }, (_, i) => `${JSON.stringify({ type: 'user', uuid: `u${i}`, message: { content: '"'.repeat(3000) } })}\n${answer}`).join('')
    const { clock } = world(on, [cli(W)], begun('/work/acorn-shop') + asks, undefined, NEON)
    await openChat($, clock)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key: 'swap' })
    const order = Array.from({ length: 26 }, (_, i) => (answer ? 25 - i : i))
    for (const i of order) {
      // The older ones go as the newer take their place
      if (!(await ui.find({ key: `whole-u${i}` }))) continue
      await ui.press({ key: `whole-u${i}` })
      await ui.redraw()
      expect((await ui.find({ key: `whole-u${i}` }))?.props.label, `message ${i}`).toBe('Show less ▴')
    }
    expect(await weight(ui)).toBeLessThan(DESKTOP_MAX)
    expect(await weight(ui), 'it is full').toBeGreaterThan(215_000)
  })
}

test('chat: opened, the calls of a full transcript all show, the indents of their results come on top', async ($, on) => {
  const { clock } = world(on, [run], asked('Paint the shed.') + calls('c', Array.from({ length: 125 }, () => ({ text: `${'x'.repeat(28)}\n`.repeat(20) }))))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-c0' })
  await ui.redraw()
  expect((await ui.findAll({ type: 'Text' })).find(t => t.props.mono)?.text).toMatch(/^Bash: step c0\n/)
})

test('chat: long results of a folded line take nothing from one that is opened', async ($, on) => {
  const long = Array.from({ length: 20 }, () => ({ text: 'q\n'.repeat(290) }))
  const { clock } = world(on, [run], asked('Paint the shed.') + calls('old', [{ text: 'first\nsecond' }]) + line('Primed.') + calls('new', long) + line('Painted.'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-old0' })
  await ui.redraw()
  expect((await ui.findAll({ type: 'Text' })).find(t => t.props.mono)?.text).toBe('Bash: step old0\n\u00a0\u00a0⎿\u00a0first\n\u00a0\u00a0\u00a0\u00a0second')
})

test('chat: the lines of a script take nothing from what is kept for the indents of results', async ($, on) => {
  const script = (id: string) => `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'REPL', input: { code: `// ${id}\n${'q\n'.repeat(1900)}` } }] } })}\n`
  const { clock } = world(on, [run], asked('Paint the shed.') + script('r1') + script('r2'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'fold-r1' })
  await ui.redraw()
  expect((await ui.findAll({ type: 'Text' })).find(t => t.props.mono)?.text).toMatch(/^\/\/ r1\n/)
})

const said = (uuid: string, second: number, text: string, more: object = {}) =>
  `${JSON.stringify({ type: 'attachment', uuid, timestamp: `2026-12-19T10:00:${String(second).padStart(2, '0')}.000Z`, attachment: { type: 'queued_command', prompt: text, ...more } })}\n`
const fromChat = { isMeta: true, origin: { kind: 'peer', name: 'Garden plans' } }
const framed = (text: string) => `<cross-session-message from="x" from-name="Garden plans">\n${text}\n</cross-session-message>`
const headsOf = async (ui: { redraw: () => Promise<unknown>; findAll: (q: { type: 'Text' }) => Promise<{ text: string; props: { size?: string } }[]> }) =>
  (await ui.redraw(), (await ui.findAll({ type: 'Text' })).filter(t => t.props.size === 'footnote').map(t => t.text.replace(/\d\d:\d\d/, 'T')))

test('chat: what is sent to the worker stands on the right under its sender, only what you sent in the strong colour', async ($, on) => {
  const picture = { type: 'image', source: { type: 'base64', data: 'x' } }
  const messages = [
    said('b', 1, 'Paint the shed.', { origin: { kind: 'human' } }),
    said('c', 2, framed('Use less paint.'), fromChat),
    said('d', 3, 'And the door?', { origin: { kind: 'human' } }),
    said('e', 4, '<agent-message from="a1">\nTwo coats.\n</agent-message>', { isMeta: true, origin: { kind: 'peer', name: 'painter' } }),
    said('f', 5, 'Go on.', { origin: { kind: 'plugin', name: 'night-shift' } }),
    `${JSON.stringify({ type: 'user', uuid: 'g', timestamp: '2026-12-19T10:00:06.000Z', origin: { kind: 'human' }, message: { content: [picture] } })}\n`,
  ]
  const { clock } = world(on, [run], messages.join('') + line('Yes.'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const [strong, quiet] = ['#5b3fc4', '#3f2e3c']
  const right = (await ui.findAll({ type: 'Box' })).filter(b => b.props.alignItems === 'flex-end')
  type Node = { props?: { backgroundColor?: string }; children?: (Node | string)[] }
  const textOf = (n: Node | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(textOf).join(''))
  expect(right.map(b => [b.props.marginLeft, ...(b.children as Node[]).flatMap(c => [c.props?.backgroundColor, textOf(c).replace(/\d\d:\d\d/, 'T')])].filter(x => x !== undefined))).toEqual([
    [9, 'Brief · T', quiet, 'Paint the shed.'],
    [9, 'Message from the chat Garden plans · T', quiet, 'Use less paint.'],
    [9, 'You · T', strong, 'And the door?'],
    [9, 'Subagent painter · T', quiet, 'Two coats.'],
    [9, 'night-shift · T', quiet, 'Go on.'],
    [9, 'You · T', strong, 'Picture'],
  ])
  const left = (await ui.findAll({ type: 'Box' })).filter(b => b.props.marginRight === 9)
  expect(left.map(b => b.text)).toEqual(['Yes.', ''])
})

test("chat: until its own transcript is read, a worker shows no rows of the one before", async ($, on) => {
  const { clock } = world(on, [run, { ...run, id: 'cli:other', description: 'Other worker' }], asked('Paint the shed.') + line('Yes.'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const key of ['back', 'w-other']) {
    await ui.press({ key })
    await ui.redraw()
  }
  expect(await ui.find({ type: 'Text', text: /^Other worker$/ })).toBeDefined()
  expect([await headsOf(ui), await texts(ui)]).toEqual([[], []])
  expect(await ui.find({ text: /^Reading the transcript/ })).toBeDefined()
})

for (const [what, text] of [['empty', ''], ['with another line', '{"type":"mode"}\n'], ['half-written', '{"type":"user","mess']]) {
  test(`chat: a transcript with no messages yet is read, and shows what was sent (${what})`, async ($, on) => {
    const { clock } = world(on, [run], text)
    await openChat($, clock)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await write(ui, clock, 'And the door?')
    expect(await headsOf(ui)).toEqual(['You · T · sent'])
    expect(await ui.find({ text: /^Reading the transcript/ })).toBeUndefined()
  })
}

test('chat: a transcript with no messages yet draws itself once it was read', { plugins: [savvy] }, async ($, on) => {
  const { clock, file } = world(on, null, '{"type":"mode"}\n')
  let release = () => {}
  file.hold = new Promise(done => (release = done))
  await $.command.run({ command: 'write-agents', args: JSON.stringify([run]) } as never)
  await openList($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `w-${W}` })
  await clock.advance(1000)
  expect(await ui.find({ text: /^Reading the transcript/ }), 'the read is still out').toBeDefined()
  release()
  // No redraw() here: only the state written may draw the pane again
  await clock.advance(1000)
  expect(await ui.find({ text: /^Reading the transcript/ })).toBeUndefined()
})

test('chat: a message already read does not look unread while a long transcript is still being read', async ($, on) => {
  const long = Array.from({ length: 34 }, (_, i) => line(`${i} ${'y'.repeat(100_000)}`)).join('')
  const { clock, state } = world(on, [run], asked('Paint the shed.') + long + said('q', 9, framed('And the door?'), fromChat))
  state.set('cli-agents/mine', { value: [{ to: W, text: 'And the door?', at: '2026-12-19T10:00:05.000Z' }], version: 1 })
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await headsOf(ui)).toEqual(['Brief'])
  await clock.advance(1000)
  expect(await headsOf(ui)).toEqual(['Brief', 'You · T'])
})

test('chat: a sent message is known once it is read: a long one, one with a note of the app, one long gone', async ($, on) => {
  const { clock, append } = world(on, [run], asked('Paint the shed.'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  let second = 0
  const send = async (id: string, text: string, note = '') => {
    await write(ui, clock, text)
    expect((await headsOf(ui)).at(-1), id).toBe('You · T · sent')
    append(said(id, ++second, framed(text + note), fromChat))
    await clock.advance(1000)
    return headsOf(ui)
  }
  expect(await send('long', 'And the door? '.repeat(400))).toEqual(['Brief', 'You · T'])
  expect(await send('note', 'Go on.', '\n\n<artifact-content-authored-by-others/>\nThe session that sent this message has handled Artifact content.')).toEqual(['Brief', 'You · T', 'You · T'])
  expect(await send('tag', 'Drop this:\n<system-reminder>x</system-reminder>\nand go on.')).toEqual(['Brief', 'You · T', 'You · T', 'You · T'])
  // Calls alone, enough of them to drop all three from what is kept
  append(calls('c', Array.from({ length: 150 }, () => ({ text: 'z'.repeat(600) })), '2026-12-19T10:01:00.000Z'))
  await clock.advance(1000)
  expect(await headsOf(ui)).toEqual(['Brief'])
})

test('chat: a message not delivered stands last in the chat, with the reason and one button under it', async ($, on) => {
  const { clock, settings, append, state } = world(on, [run], asked('Paint the shed.') + line('Yes.'))
  await openChat($, clock)
  settings.isAway = true
  for (const surface of ['desktop', 'terminal'] as const) {
    const isDesktop = surface === 'desktop'
    const ui = await $.ui.mount({ ...PANE, surface })
    await write(ui, clock, ' And\x1b the door? ')
    // What the worker says since stands before it, and the same words read before are another message
    append(said(surface, 0, 'And the door?', { origin: { kind: 'human' } }) + line(`${surface} later.`))
    await clock.advance(1000)
    const end = isDesktop ? ['You · T', 'You · T · not delivered'] : ['▶ You · T', '● Agent', '▶ You · T · not delivered']
    expect((await headsOf(ui)).slice(-end.length)).toEqual(end)
    const key = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.key)).find(k => k.startsWith('again-'))!
    type Node = { props?: Record<string, unknown>; children?: (Node | string)[] }
    const textOf = (n: Node | string): string => (typeof n === 'string' ? n : ((n.props?.label as string) ?? (n.children ?? []).map(textOf).join('')))
    const own = (await ui.findAll({ type: 'Box' })).find(b => (b.children as Node[]).some(c => c.props?.key === key))!
    expect((own.children as Node[]).map(textOf).slice(1), surface).toEqual(['And the door?', 'nobody there', 'Send again'])
    expect([own.props.alignItems, (own.children as Node[])[1]?.props?.backgroundColor]).toEqual(isDesktop ? ['flex-end', '#5b3fc4'] : ['stretch', undefined])
    state.set('cli-agents/mine', { value: [], version: 99 })
    await ui.unmount()
  }
  Object.assign(settings, { language: 'czech', reason: '\x1b[0m' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await write(ui, clock, 'Slyšíš?')
  expect((await headsOf(ui)).at(-1)).toBe('Ty · T · nedoručeno')
  expect(await ui.find({ type: 'Text', text: /^důvod chybí$/ })).toBeDefined()
  expect((await ui.findAll({ type: 'Button' })).map(b => b.props.label)).toContain('Poslat znovu')
})

// Sends a text whose delivery takes its time; the function ends it
const slowly = async ({ post, clock }: Pick<ReturnType<typeof world>, 'clock' | 'post'>, send: () => Promise<unknown>) => {
  let release = () => {}
  post.hold = new Promise(done => (release = done))
  await send()
  await clock.advance(0)
  post.hold = undefined
  return async () => (release(), await clock.advance(0))
}
const failedOnes = async (ui: Drawing & { findAll: (q: { type: 'Button' }) => Promise<{ props: Record<string, unknown> }[]> }) =>
  (await ui.redraw(), (await ui.findAll({ type: 'Button' })).map(b => String(b.props.key)).filter(k => k.startsWith('again-')))

test('chat: sent again it is the whole text, once, and it stands there again when that fails too', async ($, on) => {
  const w = world(on, [run], asked('Paint the shed.'))
  await openChat($, w.clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const long = `Keep\x1b this.\n${'x'.repeat(9000)}\nEnd. `
  const sent = () => w.sends.splice(0).map(m => (m as { text: string }).text)
  const drawnText = async () => (await ui.redraw(), (await ui.findAll({ type: 'Text' })).find(t => t.text.startsWith('Keep this.')))
  w.settings.isAway = true
  await write(ui, w.clock, long)
  expect(sent()).toEqual([long])
  expect([(await drawnText())?.props.maxLines, (await drawnText())?.text.length]).toEqual([3, 602])
  const [first = ''] = await failedOnes(ui)
  await ui.press({ key: first.replace('again', 'whole') })
  expect((await drawnText())?.text.length).toBe(4002)
  w.scrolls.length = 0
  await w.clock.advance(5000)
  // Two presses on one drawing
  const end = await slowly(w, async () => (await ui.press({ key: first }), await ui.press({ key: first })))
  // The button is gone, so who pressed it by the keys goes on in the field
  expect(w.focused).toEqual([`message-${W}`])
  expect([sent(), await failedOnes(ui), await headsOf(ui)], 'on its way').toEqual([[long], [], ['Brief', 'You · T · sent']])
  await end()
  const [second = '', ...more] = await failedOnes(ui)
  expect([second === first, more, w.scrolls]).toEqual([false, [], ['end', 'end']])
  w.settings.isAway = false
  await ui.press({ key: second })
  await w.clock.advance(0)
  expect([sent(), await failedOnes(ui), await headsOf(ui)]).toEqual([[long], [], ['Brief', 'You · T · sent']])
})

test('chat: a send that throws is not delivered either, and says why', async ($, on) => {
  const { clock, settings } = world(on, [run], asked('Paint the shed.'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  settings.isBrokenSend = true
  await write(ui, clock, 'Anybody?')
  expect(await headsOf(ui)).toEqual(['Brief', 'You · T · not delivered'])
  expect(await ui.find({ type: 'Text', text: /no implementation for session\.send/ })).toBeDefined()
})

test('chat: a message on its way stands in the chat at once, and one read meanwhile does not fail', async ($, on) => {
  const w = world(on, [run], asked('Paint the shed.') + said('q0', 0, framed('Go on.'), fromChat))
  await openChat($, w.clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  w.settings.isAway = true
  const before = ['Brief', 'Message from the chat Garden plans · T']
  const end = await slowly(w, () => write(ui, w.clock, 'Go on.'))
  expect(await headsOf(ui), 'the same words read before are another message').toEqual([...before, 'You · T · sent'])
  w.append(said('q1', 9, framed('Go on.'), fromChat))
  await w.clock.advance(1000)
  expect(await headsOf(ui)).toEqual([...before, 'You · T'])
  await end()
  expect([await headsOf(ui), await failedOnes(ui)]).toEqual([[...before, 'You · T'], []])
  // Nor once its row is dropped
  w.append(calls('c', Array.from({ length: 150 }, () => ({ text: 'z'.repeat(600) })), '2026-12-19T10:01:00.000Z'))
  await w.clock.advance(1000)
  expect([await headsOf(ui), await failedOnes(ui)]).toEqual([['Brief'], []])
})

test("chat: sent again, a message leaves another worker's of the same moment", async ($, on) => {
  const { clock, settings, state } = world(on, [run, { ...run, id: 'cli:other', description: 'Other worker' }], asked('Paint the shed.'))
  const message = { text: 'Go on.', at: '2026-12-19T10:00:00.000Z', reason: 'nobody there' }
  const others = [{ ...message, to: 'other' }, { to: 'other', text: 'And the door?', at: '2026-12-19T10:00:01.000Z' }]
  state.set('cli-agents/mine', { value: [...others, { ...message, to: W }], version: 1 })
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  settings.isAway = true
  await ui.press({ key: (await failedOnes(ui))[0]! })
  await clock.advance(0)
  expect(state.get('cli-agents/mine')?.value).toEqual([...others, { ...message, to: W, at: '2026-12-19T10:00:01.000Z' }])
})

test('chat: what waits before the transcript is there does not keep out what came before it', async ($, on) => {
  const { clock, file } = world(on, [run], asked('Paint the shed.') + line('Yes.'))
  file.isMissing = true
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await write(ui, clock, 'And the door?')
  expect(await headsOf(ui)).toEqual(['You · T · sent'])
  file.isMissing = false
  await clock.advance(11_000)
  expect([await headsOf(ui), await texts(ui), await ui.find({ key: 'older' })]).toEqual([['Brief', 'You · T · sent'], ['Yes.'], undefined])
})

test('chat: beside an unread message a long run of calls keeps its line, and opened it gives way by its oldest', async ($, on) => {
  const { clock } = world(on, [run], asked('Paint the shed.') + line('Before.') + calls('c', Array.from({ length: 128 }, (_, i) => ({ text: `${'x'.repeat(580)} ${i}.` }))) + line('After.'))
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await write(ui, clock, 'z'.repeat(5000))
  const all = async () => (await ui.redraw(), [(await ui.find({ key: 'fold-c0' }))?.text, (await texts(ui)).join(' ')])
  expect(await all()).toEqual(['▸ 128 commands', 'Before. After.'])
  await ui.press({ key: 'fold-c0' })
  expect((await all())[0]).toBe('▾ 128 commands')
  const block = (await ui.findAll({ type: 'Text' })).find(t => t.props.mono)!.text
  expect([block.split('\n')[0], block.endsWith(' 127.')]).toEqual(['⋯ part of the transcript left out', true])
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text).join('').length).toBeLessThan(85_000)
  await ui.press({ key: 'fold-c0' })
  expect(await all()).toEqual(['▸ 128 commands', 'Before. After.'])
})

test('chat: failed messages stand in the order they were sent, not in the one they failed in', async ($, on) => {
  const w = world(on, [run], asked('Paint the shed.'))
  await openChat($, w.clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  w.settings.isAway = true
  const end = await slowly(w, () => write(ui, w.clock, 'One.'))
  await w.clock.advance(1000)
  await write(ui, w.clock, 'Two.')
  await end()
  await ui.redraw()
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text).filter(t => /^(One|Two)/.test(t))).toEqual(['One.', 'Two.'])
  const keys = await failedOnes(ui)
  expect(keys.length).toBe(2)
  w.settings.isAway = false
  await ui.press({ key: keys[0]! })
  await w.clock.advance(0)
  expect([await failedOnes(ui), (w.sends.at(-1) as { text: string }).text], 'the other one stays').toEqual([[keys[1]], 'One.'])
})

test('chat: a message not delivered that the worker reads after all is an ordinary one, for good', async ($, on) => {
  const { clock, settings, append, state, sends } = world(on, [run], asked('Paint the shed.'))
  await openChat($, clock)
  settings.isAway = true
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const long = `And the door? ${'x'.repeat(5000)}`
  await write(ui, clock, long)
  expect(await headsOf(ui)).toEqual(['▶ Brief', '▶ You · T · not delivered'])
  const [key = ''] = await failedOnes(ui)
  append(said('q1', 9, framed(long), fromChat))
  await clock.advance(1000)
  // A press on the drawing from before
  await ui.press({ key })
  expect(sends.length, 'nothing is sent twice').toBe(1)
  expect([await headsOf(ui), await failedOnes(ui)]).toEqual([['▶ Brief', '▶ You · T'], []])
  // Enough to drop its row
  append(calls('c', Array.from({ length: 150 }, () => ({ text: 'z'.repeat(600) })), '2026-12-19T10:01:00.000Z'))
  await clock.advance(1000)
  expect([await headsOf(ui), await failedOnes(ui)]).toEqual([['▶ Brief'], []])
  expect((state.get('cli-agents/mine')?.value as { text: string }[]).map(m => m.text.length), 'no more of it than of others').toEqual([4002])
})

test('chat: in a long transcript the row is not the one of the same words read long ago', async ($, on) => {
  const old = calls('c', Array.from({ length: 150 }, () => ({ text: 'z'.repeat(600) })), '2026-12-19T10:00:00.500Z')
  const { clock, settings, append, state } = world(on, [run], asked('Paint the shed.') + old)
  state.set('cli-agents/mine', { value: [{ to: W, text: 'Go on.', at: '2026-12-19T10:00:00.000Z' }], version: 1 })
  await openChat($, clock)
  settings.isAway = true
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await write(ui, clock, 'Go on.')
  append(said('q1', 9, framed('Go on.'), fromChat))
  await clock.advance(1000)
  expect((state.get('cli-agents/mine')?.value as { reason?: string }[]).map(m => m.reason)).toEqual([undefined, undefined])
})

test('chat: a message read after all does not look failed while a long transcript is still being read', async ($, on) => {
  const long = Array.from({ length: 34 }, (_, i) => line(`${i} ${'y'.repeat(100_000)}`)).join('')
  const { clock, state } = world(on, [run], asked('Paint the shed.') + long + said('q', 9, framed('And the door?'), fromChat))
  const message = { to: W, at: '2026-12-19T10:00:05.000Z', reason: 'nobody there' }
  state.set('cli-agents/mine', { value: [{ ...message, text: 'And the door?' }, { ...message, text: 'And the roof?' }], version: 1 })
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await headsOf(ui)).toEqual(['Brief'])
  await clock.advance(1000)
  expect(await headsOf(ui)).toEqual(['Brief', 'You · T', 'You · T · not delivered'])
})

// The engine's own state, which takes 4,194,304 characters a value
test('chat: failed messages are kept whole within what a state takes, and push no delivered one out', { plugins: [savvy], timeoutMs: 20_000 }, async ($, on) => {
  const { clock, settings, sends } = world(on, null, asked('Paint the shed.'))
  await $.command.run({ command: 'write-agents', args: JSON.stringify([run]) } as never)
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const some = async (isAway: boolean, all: string[]) => {
    settings.isAway = isAway
    for (const text of all) {
      await write(ui, clock, text)
      await clock.advance(1)
    }
  }
  const waiting = async () => (await headsOf(ui)).filter(h => h.endsWith('· sent')).length
  await some(false, ['Go on.'])
  await some(true, Array.from({ length: 52 }, () => 'Anybody?'))
  expect([await waiting(), (await failedOnes(ui)).length]).toEqual([1, 52])
  await some(false, Array.from({ length: 52 }, (_, i) => `Go ${i}.`))
  await some(true, ['a', 'b', 'c', 'd'].map(c => `${c}${'"'.repeat(550_000)}`))
  const newest = (await failedOnes(ui)).slice(-2)
  settings.isAway = false
  for (const key of newest) {
    await ui.press({ key })
    await clock.advance(1)
  }
  expect(sends.slice(-2).map(m => [(m as { text: string }).text[0], (m as { text: string }).text.length])).toEqual([['c', 550_001], ['d', 550_001]])
})

test("chat: failed messages count among what the pane draws, the oldest of all give way", async ($, on) => {
  // As many characters as the pane keeps of a transcript
  const { clock, settings } = world(on, [run], asked('Paint the shed.') + chatLines(100, i => `Text ${i} ${'y'.repeat(1900)}`))
  await openChat($, clock)
  Object.assign(settings, { isAway: true, reason: 'r'.repeat(3000) })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ text: /^Text 99 / })).toBeDefined()
    for (let i = 0; i < 10; i++) {
      await write(ui, clock, `${surface} ${i} ${'z'.repeat(5000)}`)
      await clock.advance(1)
      const key = (await failedOnes(ui)).at(-1)!.replace('again', 'whole')
      await ui.press({ key })
    }
    await ui.redraw()
    const all = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    expect(all.filter(t => t.startsWith(`${surface} `)).length, 'the newest are there').toBe(10)
    expect(await ui.find({ text: /left out$/ }), 'the gap is named').toBeDefined()
    expect([...all, ...(await texts(ui))].join('').length, 'the engine draws 100,000, buttons too').toBeLessThan(90_000)
    expect(await weight(ui)).toBeLessThan(DESKTOP_MAX)
    await ui.unmount()
  }
})

// By its code the desktop app keeps what is typed in a field until another `value` is drawn there
test('chat: on the desktop a sent text leaves the field at once, also a second one, and a late failure leaves it as it is', async ($, on) => {
  const w = world(on, [run], asked('Paint the shed.'))
  await openChat($, w.clock)
  w.settings.isAway = true
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const field = async () => Object.entries((await fieldOf(ui)) ?? {}).filter(([k]) => k === 'key' || k === 'value').map(([, v]) => v)
    const empty = surface === 'desktop' ? [`message-${W}`, ''] : [`message-${W}`]
    for (const text of ['One.', 'Two.']) {
      expect(await field(), `${surface}, before ${text}`).toEqual([`message-${W}`])
      const end = await slowly(w, () => write(ui, w.clock, text))
      expect(await field(), 'while it is on its way').toEqual(empty)
      for (const typed of ['A', 'An', 'And']) {
        await type(ui, typed)
        expect(await field(), typed).toEqual([`message-${W}`])
      }
      await end()
      expect((await failedOnes(ui)).length, 'it failed').toBeGreaterThan(0)
      await w.clock.advance(3000)
      expect(await field(), 'nothing is written into what is typed').toEqual([`message-${W}`])
    }
    await write(ui, w.clock, ' \n ')
    expect([await field(), w.sends.length], 'a blank text stays').toEqual([[`message-${W}`], surface === 'desktop' ? 2 : 4])
    await ui.unmount()
  }
  // What is typed on the one is not emptied by what is sent from the other
  for (const [from, other] of [['terminal', 'desktop'], ['desktop', 'terminal']] as const) {
    const ui = await $.ui.mount({ ...PANE, surface: from })
    await write(ui, w.clock, 'Three.')
    await ui.unmount()
    const there = await $.ui.mount({ ...PANE, surface: other })
    expect((await fieldOf(there))?.value, `sent from the ${from}`).toBeUndefined()
    await there.unmount()
  }
})

test('chat: on the terminal the field comes before every button, and is drawn last', async ($, on) => {
  const { clock } = world(on, [run], asked('Paint the shed.') + planCall({ items: [{ content: 'Sand', status: 'in_progress' }, { content: 'Paint', status: 'pending' }] }) + calls('c', [{ text: 'x' }]))
  await openChat($, clock)
  const order = async (surface: 'desktop' | 'terminal') => {
    const ui = await $.ui.mount({ ...PANE, surface })
    const all = [...(await ui.findAll({ type: 'Button' })), ...(await ui.findAll({ type: 'Input' }))].map(x => String(x.props.key))
    const tree = JSON.stringify(await ui.find({ type: 'Box' }))
    const direction = (await ui.find({ type: 'Box' }))?.props.flexDirection
    await ui.unmount()
    return [direction, all.sort((a, b) => tree.indexOf(`"${a}"`) - tree.indexOf(`"${b}"`)).join(' ')]
  }
  expect(await order('terminal')).toEqual(['column-reverse', `message-${W} back fold-c0 plan`])
  expect(await order('desktop')).toEqual(['column', `back fold-c0 plan message-${W}`])
})

// The engine's own state here, and the person at the other worker, or back, while the message is on its way
for (const path of [[], ['back', 'w-other'], ['back', 'w-other', 'back', `w-${W}`]]) {
  test(`chat: what comes of a slow message is said at its own worker only (${path.length / 2} away)`, { plugins: [savvy] }, async ($, on) => {
    const w = world(on, null, asked('Paint the shed.'))
    await $.command.run({ command: 'write-agents', args: JSON.stringify([run, { ...run, id: 'cli:other', description: 'Other worker' }]) } as never)
    await openChat($, w.clock)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const go = async (keys: string[]) => {
      for (const key of keys) {
        await ui.redraw()
        await ui.press({ key })
      }
      await w.clock.advance(1000)
    }
    const send = async (isAway: boolean) => {
      w.settings.isAway = isAway
      const end = await slowly(w, () => write(ui, w.clock, 'And the door?'))
      await go(path)
      w.scrolls.length = 0
      await end()
      return [(await headsOf(ui)).filter(h => h !== 'Brief'), w.scrolls.length, (await fieldOf(ui))?.key, (await fieldOf(ui))?.value]
    }
    const isElsewhere = path.length === 2
    const field = isElsewhere ? ['message-other', undefined] : [`message-${W}`, '']
    expect(await send(true)).toEqual([isElsewhere ? [] : ['You · T · not delivered'], isElsewhere ? 0 : 1, ...field])
    if (isElsewhere) await go(['back', `w-${W}`])
    expect(await headsOf(ui), 'it waits at its own worker').toEqual(['Brief', 'You · T · not delivered'])
    expect(await send(false)).toEqual([isElsewhere ? [] : ['You · T · sent', 'You · T · not delivered'], 0, ...field])
  })
}

test('chat: the pane goes to the end when a chat opens and when you write, never for a new message', async ($, on) => {
  const { clock, append, scrolls, state } = world(on, [run], asked('Paint the shed.'))
  const since = () => scrolls.splice(0).join(' ')
  await $.session.start(START)
  await openWorker($)
  expect(since(), 'the list, then the press').toBe('start end')
  await clock.advance(1000)
  expect(since(), 'its first rows').toBe('end')
  append(line('Yes.'))
  await clock.advance(2000)
  expect(since(), 'a new message').toBe('')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await write(ui, clock, 'And the door?')
  expect(since(), 'a sent one').toBe('end')
  await ui.press({ key: 'back' })
  expect(since(), 'the list').toBe('start')
  // savvy-progress's Transcript button: before the pane is open, and once it is
  state.set('savvy-progress/cliView', { value: { id: W, at: T0 }, version: 1 })
  await clock.advance(1000)
  expect(since(), 'the Transcript button').toBe('end end')
})

test('pane: /cli-agents opens the list, also from an open worker', async ($, on) => {
  const { state } = world(on, [run])
  await $.session.start(START)
  await openWorker($)
  expect(state.get('cli-agents/selected')?.value).toBe(W)
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  expect(state.get('cli-agents/selected')?.value).toBe('')
})

test("pane: from behind another one's tab it is asked for with focus, and only from there", { plugins: [savvy] }, async ($, on) => {
  const { tabs } = world(on, [run, { ...run, id: 'cli:other', description: 'Other worker' }])
  await $.session.start(START)
  for (const isBehind of [false, true]) {
    tabs.isBehind = isBehind
    await $.command.run({ command: 'cli-agents', args: '' } as never)
    await $.command.run({ command: 'press-transcript', args: '' } as never)
  }
  expect(tabs.asked).toEqual(['open', 'open', 'open with focus', 'open with focus'])
})

test('pane: a worker at a new message does not show the note of its last turn', async ($, on) => {
  const { state } = world(on, [])
  for (const [stepDone, said] of [[2, 'painting'], [4, 'Working']] as const) {
    state.set('savvy-progress/agents', { value: [{ ...run, stepDone, stepTotal: 4, stepNote: 'painting' }], version: 9 + stepDone })
    await openList($)
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: new RegExp(`^${said}$`) }), said).toBeDefined()
    await ui.unmount()
  }
})

// What script 1 printed, as it comes in an entry of its own
const SHED_PRINTED = `${JSON.stringify({ type: 'attachment', attachment: { type: 'poll_events', envelopes: ['<event nonce="n1" kind="repl-eval" at="x" eval="1" ms="5" status="settled">\n<result>shed.txt</result>\n</event>'] } })}\n`

test("chat: a script's number is of its own worker", async ($, on) => {
  const { clock, state, others } = world(on, [run, { ...run, id: 'cli:other', description: 'Other worker' }], asked('List it.') + calls('c', [{ text: '(dispatched #1)' }]))
  others.set('other', SHED_PRINTED)
  await openChat($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  for (const key of ['back', 'w-other']) {
    await ui.press({ key })
    await ui.redraw()
  }
  await clock.advance(1000)
  expect((state.get('cli-agents/rows')?.value as { id?: string; text: string }[]).map(r => [r.id, r.text])).toEqual([[undefined, 'shed.txt']])
})

test('chat: what a script gives comes in a later read, and stands under its call', async ($, on) => {
  const { clock, append } = world(on, [run], asked('List it.') + calls('c', [{ text: '(dispatched #1)' }, { text: 'second' }]))
  await openChat($, clock)
  append(SHED_PRINTED)
  await clock.advance(1000)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'fold-c0' })
  await ui.redraw()
  expect(await ui.find({ type: 'Text', text: /shed\.txt[^]*second$/ }), 'under the first call, not after the last').toBeDefined()
})

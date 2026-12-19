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

const base64 = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s)
}

// The engine beneath: savvy-progress's agents and cliView, the projects folder, sends
function world(on: On, agents: unknown[], start = `${transcript}\n`, env: Record<string, string> = { USERPROFILE: 'C:\\Users\\me' }) {
  const clock = mock.clock(on, { now: T0 })
  mock.env(on, env)
  const state = new Map<string, { value: unknown; version: number }>([['savvy-progress/agents', { value: agents, version: 1 }]])
  on('state.get', (_$, e) => ({ value: state.get(`${e.plugin}/${e.key}`) ?? { value: undefined, version: 0 } }) as never)
  on('state.set', (_$, e) => {
    const k = `${e.plugin}/${e.key}`
    const version = (state.get(k)?.version ?? 0) + 1
    state.set(k, { value: e.value, version })
    return { value: { isSet: true, version } } as never
  })
  const calls: string[] = []
  on('fs.list', (_$, e) => (calls.push(`list ${JSON.stringify(e)}`), { value: [{ name: 'D--work', kind: 'dir' }, { name: 'notes.txt', kind: 'file' }] }) as never)
  on('fs.exists', (_$, e) => (calls.push(`exists ${e.path}`), { value: !file.isMissing && e.path.replace(/\\/g, '/') === FILE }) as never)
  // The worker's file as bytes: reads honour offset and length, as the engine's do
  const file = { bytes: new TextEncoder().encode(start), hold: undefined as Promise<void> | undefined, isMissing: false }
  on('fs.stat', () => (calls.push('stat'), { value: { size: file.bytes.length } }) as never)
  on('fs.read', async (_$, e) => {
    const from = e.offset ?? 0
    calls.push(`read@${from}`)
    if (file.hold) await file.hold
    const part = file.bytes.slice(from, from + (e.length ?? file.bytes.length))
    return { value: e.as === 'bytes' ? { base64: base64(part) } : new TextDecoder().decode(part) } as never
  })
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
  const append = (text: string) => {
    const more = new TextEncoder().encode(text)
    const next = new Uint8Array(file.bytes.length + more.length)
    next.set(file.bytes)
    next.set(more, file.bytes.length)
    file.bytes = next
  }
  return { clock, state, panes, sends, calls, file, append }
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
  await $.command.run({ command: 'cli-agents', args: '' } as never)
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
})

test('pane: ticks that come while a read is still out do not read the same bytes again', async ($, on) => {
  const { clock, calls, state, file } = world(on, [run])
  let release = () => {}
  file.hold = new Promise<void>(r => (release = r))
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  await clock.advance(3000)
  expect(calls.filter(c => c.startsWith('read')).length, calls.join(' | ')).toBe(1)
  file.hold = undefined
  release()
  await clock.advance(2000)
  expect(drawn(state).filter(t => t === 'List the folder.').length).toBe(1)
})

// Stands in for savvy-progress: its Transcript press is a write of its own cliView
const savvy = {
  name: 'savvy-progress',
  register(on: On) {
    on('command.run', { command: 'press-transcript' }, async $ => {
      await $.state.set({ plugin: 'savvy-progress', key: 'cliView' }, { id: 'other', at: 0 } as never)
      return { text: 'pressed' }
    })
  },
}

test("savvy-progress's Transcript press opens the pane in its own dispatch", { plugins: [savvy] }, async ($, on) => {
  const { panes, state } = world(on, [run, { ...run, id: 'cli:other', description: 'Other worker' }])
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await $.command.run({ command: 'press-transcript', args: '' } as never)
  expect(panes).toContain('cli-agents')
  expect(state.get('cli-agents/selected')?.value).toBe('other')
})

test('pane: a line over the read cap, cut inside a character, still lines up the next reads', async ($, on) => {
  const READ_MAX = 3 << 20
  const head = '{"type":"assistant","message":{"content":[{"type":"text","text":"'
  // "ž" (two bytes) straddles the end of the first read
  const big = `${head}${'a'.repeat(READ_MAX - head.length - 1)}ž"}]}}\n`
  const { clock, state, calls, append } = world(on, [run], big + line('second'))
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await $.command.run({ command: 'cli-agents', args: '' } as never)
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
  await $.command.run({ command: 'cli-agents', args: '' } as never)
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

test('pane: a long transcript draws its newest rows', async ($, on) => {
  const many = Array.from({ length: 300 }, (_, i) => line(`row ${i} ${'y'.repeat(600)}`)).join('')
  const { clock } = world(on, [run], many)
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  await clock.advance(1000)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ text: /row 299 / }), `newest row drawn on ${surface}`).toBeDefined()
    await ui.unmount()
  }
})

test('pane: thousands of short tool calls still draw, newest row and message box included', async ($, on) => {
  const step = (i: number) =>
    `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `b${i}`, name: 'Bash', input: { command: 'sleep 30' } }] } })}\n` +
    `${JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `b${i}`, content: i === 3499 ? 'last ok' : 'ok' }] } })}\n`
  const { clock, state } = world(on, [run], Array.from({ length: 3500 }, (_, i) => step(i)).join(''))
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  await clock.advance(1000)
  expect(drawn(state).length).toBe(2000)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ text: /last ok/ }), `newest row on ${surface}`).toBeDefined()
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
  await $.command.run({ command: 'cli-agents', args: '' } as never)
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
  await ui.input({ key: 'message', text: 'Go on.' })
  await ui.unmount()
  await clock.advance(3000)
  expect(panes.filter(p => p === 'cli-agents').length).toBe(1)
  // A later tick does not show the worker again, which would wipe the note
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await after.find({ text: /Sent to Other worker/ })).toBeDefined()
})

test('pane: CLAUDE_CONFIG_DIR is where the transcripts are looked for', async ($, on) => {
  const { clock, calls, state } = world(on, [run], undefined, { USERPROFILE: 'C:\\Users\\other', CLAUDE_CONFIG_DIR: 'C:\\Users\\me\\.claude\\' })
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  await $.command.run({ command: 'cli-agents', args: '' } as never)
  await clock.advance(2000)
  expect(calls.find(c => c.startsWith('list'))?.replace(/\\+/g, '/'), 'the projects folder under it').toContain('C:/Users/me/.claude/projects')
  expect(drawn(state)).toContain('List the folder.')
})

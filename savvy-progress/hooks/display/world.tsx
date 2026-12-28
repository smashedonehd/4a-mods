import { mock } from 'claude-code/testing'
import type { Engine, TestBody } from 'claude-code/testing'

import type { Settings } from './skins.mjs'

// What the tests of the display stand on: a host that remembers what it was asked, the rows of the mods, a band and a pane

export const T0 = 1.7e12, MIN = 60_000
export const OPTIONS = ['off', '150k', '200k', '250k', '300k', '400k', '500k', '600k']

export const el = (type: string, props: object, ...children: unknown[]) => ({ type, props, children })
export const CACHE = { plugin: 'cache-keeper', tree: el('Box', {}, el('Box', { key: 'cards' }, el('Box', { key: 'card-cache' }, el('Text', { key: 'card-cache-value' }, '47m left')))) }
export const CARD = { plugin: 'cache-keeper', tree: el('Box', {}, el('Text', {}, 'Handoff'), el('Box', { key: 'cards' })) }
export const planOf = (alt: string) => ({ plugin: 'plan-keeper', tree: el('Box', {}, el('Svg', { source: '<svg xmlns="http://www.w3.org/2000/svg"/>', alt })) })
export const PLAN = planOf('Trial: 2 of 5 tasks done, next: Draw it')
export const PONY = { plugin: 'ponytail', tree: el('Text', {}, 'Ponytail') }
export const ROWS = [CACHE, PLAN, PONY]

type Options = {
  // The chosen skin as the store has it, and as the mod said it at the start; null: neither holds one
  skin?: string | null
  // Values of `$.state` from before the test, by `<plugin>.<key>`
  held?: Record<string, unknown>
  deny?: string
  isStoreFull?: boolean
  hasUsage?: boolean
  tokens?: unknown
}
const command = (name: string, plugin: string) => ({ name, description: '', source: 'plugin', plugin })

export const world = (on: Parameters<TestBody>[1], o: Options = {}) => {
  const clock = mock.clock(on, { now: T0 })
  const skin = o.skin === undefined ? 'ferris' : o.skin
  const w = {
    clock,
    store: { ...(skin && { skin }) } as Record<string, unknown>,
    held: { ...(skin && { 'savvy-progress.skin': skin }), ...o.held } as Record<string, unknown>,
    wrote: [] as [string, unknown][],
    commands: [command('cache', 'cache-keeper'), command('keepwarm', 'cache-keeper'), command('handoff', 'cache-keeper'), command('plan-keeper', 'plan-keeper'), command('cli-agents', 'cli-agents')],
    ran: [] as string[],
    opened: [] as string[],
    toasts: [] as string[],
    files: {} as Record<string, string>,
    offer: '250k' as string | undefined,
    // While one of these is held, what it stands before does not answer: a drawing, a command, the settings, the store, the usage
    stop: undefined as Promise<void> | undefined,
    isHeld: false, // a drawing waits for `stop`
    gate: undefined as Promise<void> | undefined,
    slow: undefined as Promise<void> | undefined,
    slowStore: undefined as Promise<void> | undefined,
    hold: undefined as Promise<void> | undefined,
    // Runs before a read of the state is answered
    onRead: undefined as ((e: { plugin: string; key: string }) => unknown) | undefined,
    areSettingsBroken: false,
    // A /clear empties the state: a value reads as not set until its next write
    wipe: () => { w.held = {}; written = new Set() },
  }
  let written: Set<string> | undefined
  const nameOf = (e: { plugin: string; key: string }) => `${e.plugin}.${e.key}`
  on('state.get', async (_$, e, next) => {
    await w.onRead?.(e)
    const got = (await next(e)) as { value: { value?: unknown; version: number } }
    if (got.value.version > 0 && (!written || written.has(nameOf(e)))) return got as never
    return { value: { value: w.held[nameOf(e)], version: got.value.version } } as never
  })
  on('state.set', (_$, e, next) => {
    written?.add(nameOf(e))
    w.wrote.push([e.key, e.value])
    return next(e)
  })
  on('fs.read', async (_$, e) => {
    if (e.path.endsWith('gate')) { w.isHeld = Boolean(w.stop); await w.stop }
    return { deny: 'no file' } as never
  })
  on('fs.write', (_$, e) => ({ value: void (w.files[e.path.split(/[\\/]/).at(-1)!] = String((e as { text?: string }).text)) }) as never)
  on('store.get', async (_$, e) => { const value = w.store[e.key]; await w.slowStore; return { value } as never })
  on('store.set', (_$, e) => (o.isStoreFull ? { deny: 'full' } : { value: void (w.store[e.key] = e.value) }) as never)
  on('store.delete', () => ({ value: {} }) as never)
  on('store.keys', () => ({ value: Object.keys(w.store) }) as never)
  on('session.id', () => ({ value: 'me' }) as never)
  on('session.model', () => ({ value: 'claude-opus-5-5' }) as never)
  on('session.usage', async () => (await w.hold, o.hasUsage === false ? { deny: 'none' } : { value: { startedAt: 0, context: { tokens: o.tokens ?? 140_000, window: 1e6 }, rateLimits: [], promptCache: { isWarm: true, expiresAt: T0 + 47 * MIN, ttl: '1h' } } }) as never)
  on('config.list', async () => (await w.slow, w.areSettingsBroken ? { deny: 'busy' } : { value: w.offer === undefined ? [] : [{ key: 'cache-keeper@4a-mods.handoffOfferAt', label: 'x', kind: 'choice', value: w.offer, options: OPTIONS, provider: {}, isLocked: false }] }) as never)
  on('config.set', (_$, e) => (o.deny ? { deny: o.deny } : { value: (w.offer = String(e.value)) }) as never)
  on('command.list', () => ({ value: w.commands }) as never)
  on('command.run', async (_$, e) => { await w.gate; w.ran.push(`/${e.command} ${e.args}`.trim()); return { text: 'fifteen lines' } })
  on('ui.open', (_$, e) => { w.opened.push(e.id); return { value: { isPlaced: true } } as never })
  on('ui.toast', (_$, e) => { w.toasts.push(String((e as { text?: string }).text)); return { value: undefined } as never })
  // The start of a session, for the tests that raise it
  on('settings.read', () => ({ value: {} }) as never)
  on('env.get', () => ({ value: undefined }) as never)
  on('env.set', () => ({ value: {} }) as never)
  on('tool.register', () => ({ value: {} }) as never)
  on('command.register', () => ({ value: {} }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('session.start', () => ({ cwd: '.' }) as never)
  on('session.end', () => ({ sessionId: 'me' }) as never)
  on('classic.SessionStart', () => ({}) as never)
  on('turn.start', (_$, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  return w
}
// The events as Claude Code 2.1.358 sent them, with values made up. The app runs it without a terminal, so a start tells of no surface yet and of nobody
// at the prompt. It comes once for a process and once for each load of the mod
const CWD = 'C:/work/app', OLD = '11111111-1111-4111-8111-111111111111', NEW = '22222222-2222-4222-8222-222222222222'
export const start = ($: Engine) => $.session.start({ cwd: CWD, surface: null, isInteractive: false })
// Another chat takes the place of this one in the same process: by a /clear, a /resume, or a /branch, which is a fork
export const SOURCES = ['clear', 'resume', 'fork'] as const
type Source = (typeof SOURCES)[number]
export const leave = ($: Engine, source: Source) => $.session.end({ reason: source === 'clear' ? 'clear' : 'resume', sessionId: OLD, resume: { id: OLD } } as never)
export const enter = ($: Engine, source: Source) => $.classic.SessionStart({
  session_id: NEW, transcript_path: `C:/Users/x/.claude/projects/C--work-app/${NEW}.jsonl`, cwd: CWD, scratchpad_dir: 'C:/Users/x/AppData/Local/Temp/claude/s/1/scratchpad', hook_event_name: 'SessionStart', source,
  ...(source !== 'clear' && { prompt_id: '33333333-3333-4333-8333-333333333333', model: 'claude-opus-5-5', seconds_since_last_response: 7205, context_tokens: 30015, prompt_cache_likely_expired: true, estimated_cache_write_usd: 0.24 }),
  ...(source === 'fork' && { session_title: 'Hello (Branch)' }),
} as never)

export const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 94, scroll: { offset: 0, bodyRows: 40 }, view: {} }
export const band = ($: Engine, props: object = {}) =>
  $.ui.mount({ plugin: 'savvy-progress', surface: 'desktop', component: 'AbovePromptList', props: { ...BAND, rows: ROWS, ...props } as never })
export type Ui = Awaited<ReturnType<typeof band>>
export const pane = ($: Engine, surface: 'desktop' | 'terminal' = 'desktop', placement = 'dock', bodyColumns = 37) =>
  $.ui.mount({ plugin: 'plugin-toggles', surface, component: 'Pane', requestId: 'plugin-toggles', props: { title: 'Toggles', isFocused: false, bodyColumns, placement, scroll: { offset: 0, bodyRows: 30 }, view: {} } } as never)
export type PaneUi = Awaited<ReturnType<typeof pane>>

// Real time: the clicks carry it, the mock clock does not move it
declare const setTimeout: (run: () => void, ms: number) => unknown
export const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))
// Before a second click in the same place that is meant: sooner it would be the rest of a double one
export const pause = () => wait(510)

type Raw = { type: string; key?: string; props: Record<string, unknown>; hover?: { scope?: string; display?: string; top?: number }; children?: Raw[] }
const keyOf = (n: { key?: unknown; props: Record<string, unknown> }) => String(n.key ?? n.props.key)
// The names of the things that can be clicked
export const namesOf = async (ui: Ui) => (await ui.findAll({ type: 'Client' })).map(c => keyOf(c as never)).filter(n => n.startsWith('z-'))
export const faceOf = async (ui: Ui) => /^z-(\w+)-/.exec((await namesOf(ui))[0] ?? '')?.[1]
export const highOf = async (ui: Ui) => ((await ui.find({ key: 'glass' }))!.props.props as { px: number }).px
// What lies on the picture, as the app gets it
export const insideOf = async (ui: Ui) => (await ui.findAll({ type: 'Box' })).find(b => b.props.borderStyle === 'round')!.children as unknown as Raw[]
// The pictures that lie over each other: one, or three when something moves, and over a new frame the whole one for a moment
export const picturesOf = async (ui: Ui) => (await insideOf(ui))
  .flatMap(b => b.type === 'Svg' ? [b] : b.type === 'Box' && !b.hover && b.children?.[0]?.type === 'Svg' && b.props.width === '100%' ? b.children : []).map(s => ({ source: String(s.props.source), isFrame: s.props.isInteractive === true }))
export const sourceOf = async (ui: Ui) => (await picturesOf(ui)).map(p => p.source).join('')
export const labelOf = async (ui: Ui) => String((await ui.find({ type: 'Svg' }))?.props.alt)
// The app's sizes: 8 by 20 px to a cell, the picture 752 px wide
export const lay = async (ui: Ui) => { await ui.resize({ in: 'ruler', columns: 337, rows: 9 }); await ui.resize({ in: 'glass', columns: 846, rows: Math.floor(((await highOf(ui)) * 9) / 20) }) }

const middleOf = async (ui: Ui, name: string) => {
  const { columns, rows } = (await ui.find({ key: name }))!.props.props as { columns: number; rows: number }
  return { in: name, x: Math.floor(columns / 2), y: Math.floor(rows / 2), fine: { x: columns / 2, y: rows / 2 } }
}
// `key`: a thing of the face that is drawn now
export const nameOf = async (ui: Ui, key: string) => (await namesOf(ui)).find(n => new RegExp(`^z-\\w+-${key}(-\\w+)?$`).test(n)) ?? `no ${key}`
export const click = async (ui: Ui, key: string, isFine = true) => {
  const { fine, ...at } = await middleOf(ui, await nameOf(ui, key))
  for (const type of ['down', 'up'] as const) await ui.pointer({ ...at, ...(isFine && { fine }), type, button: 'left' })
}
// Two clicks, the second one before the drawing the first one asked for is there
export const doubleClick = async (w: ReturnType<typeof world>, ui: Ui, key: string) => {
  const at = await middleOf(ui, await nameOf(ui, key))
  let go = () => {}
  w.isHeld = false
  w.stop = new Promise<void>(done => { go = done })
  const press = (type: 'down' | 'up') => ui.pointer({ ...at, type, button: 'left' })
  await press('down')
  const first = press('up') // it ends with that drawing
  for (let i = 0; i < 1000 && !w.isHeld; i++) await wait(1)
  await press('down')
  const second = press('up')
  await Promise.race([second, wait(500)]) // one that counts would wait for the drawing too
  go()
  w.stop = undefined
  await Promise.all([first, second])
  await w.clock.settle()
  await ui.redraw()
}
// Stands above the mod: while `stop` is held, a drawing that was asked for has not begun
export const GATE = { name: 'gate', tier: 'prepend' as const, register(on: any) {
  on('ui.render', { component: 'AbovePromptList' }, async ($: any, e: any, next: any) => { await $.fs.read('gate').catch(() => {}); return next(e) })
} }

export const SET: Settings = { options: OPTIONS, offer: '250k', auto: true, until: '23:45', hours: 4, cli: true, rows: false, question: '' }

// What a desktop asks of a Pane tree before it draws it, as its renderer
// checks: fewer than 2000 nodes (each element and each string among
// children) and 32 levels; characters taken as JSON, past what it counts.
export const drawable = (tree: unknown) => {
  const json = JSON.stringify(tree)
  if (json.length > 262144) return `${json.length} characters`
  const stack: { value: unknown; depth: number; nesting: number; child: boolean }[] = [
    { value: JSON.parse(json), depth: 0, nesting: 0, child: true },
  ]
  let nodes = 0
  for (let it = stack.pop(); it; it = stack.pop()) {
    const v = it.value
    const isObj = typeof v === 'object' && v !== null
    const typed = isObj && 'type' in (v as object)
    const depth = typed ? it.depth + 1 : it.depth
    const nesting = isObj ? it.nesting + 1 : it.nesting
    if (typed || (it.child && typeof v === 'string')) nodes++
    if (nodes >= 2000 || depth > 32 || nesting > 66) return `${nodes} nodes, depth ${depth}, nesting ${nesting}`
    if (isObj) {
      const list = Array.isArray(v)
      for (const c of Object.values(v as object)) stack.push({ value: c, depth, nesting, child: list })
    }
  }
  return 'ok'
}

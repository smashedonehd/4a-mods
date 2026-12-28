import { expect, test } from 'claude-code/testing'

import { stateOf, tokensOf } from './facts'
import { wordsOf } from './kit.mjs'
import { planIn } from './look'
import { endDisplay, registerDisplay, startDisplay, turnDisplay } from './register'
import { SKINS } from './skins.mjs'
import type { Settings } from './skins.mjs'
import { HARD, PAGE } from './states.mjs'
import { BAND, band, CACHE, CARD, click, doubleClick, drawable, el, enter, faceOf, GATE, highOf, insideOf, labelOf, lay, leave, MIN, nameOf, namesOf, OPTIONS, pane, pause, picturesOf, PLAN, planOf, PONY, ROWS, SET as BASE, SOURCES, sourceOf, start, T0, wait, world } from './world'
import type { Ui } from './world'

const SET: Settings = { ...BASE, question: HARD.asking!.ask! }
const usage = (o: Record<string, unknown> = {}) => ({
  startedAt: 0,
  context: { tokens: 140_000, window: 1_000_000 },
  rateLimits: [{ kind: 'seven_day', percentUsed: 72.4 }],
  promptCache: { isWarm: true, expiresAt: 47 * MIN, ttl: '1h' },
  ...o,
}) as never
const NONE = { row: null, runs: [] }
const PLANNED = { done: 2, total: 5, next: 'Draw it' }
const raw = (o: Record<string, unknown> = {}) => ({ usage: usage(), now: 0, offerAt: 250_000, isWorking: true, ask: '', plan: PLANNED, agents: NONE, ...o }) as never

// ---- The figures

test('the figures: handoff, cache, week, tasks', () => {
  const s = stateOf(raw())
  expect([s.context.value, s.cache.value, s.week.value, s.plan.value, s.plan.steps]).toEqual(['110k', '47m', '72%', '2/5', 5])
  expect([s.ask, s.fable, s.done, s.agents, s.chats]).toEqual([undefined, undefined, undefined, undefined, 0])
  expect(stateOf(raw({ offerAt: 0 })).context).toMatchObject({ value: 'off', p: 1 })
  expect([tokensOf('250k'), tokensOf('1M'), tokensOf('off'), tokensOf('?'), tokensOf(''), tokensOf(undefined)]).toEqual([250_000, 1_000_000, 0, 300_000, 300_000, 0])
})

test('a chat at rest is the person\'s turn, with the question when there is one', () => {
  expect(stateOf(raw({ isWorking: false })).ask).toBe('Read the answer')
  expect(stateOf(raw({ isWorking: false, ask: 'Which one?' })).ask).toBe('Which one?')
  expect(stateOf(raw({ isWorking: false, usage: usage({ context: { window: 1e6 } }) })).ask).toBe('Write the first message')
})

test('all done: every step of a plan, and nobody at work', () => {
  const plan = { done: 5, total: 5, next: '' }
  expect(stateOf(raw({ isWorking: false, plan })).done).toBe(true)
  expect(stateOf(raw({ plan })).done).toBe(undefined)
  expect(stateOf(raw({ isWorking: false, plan, agents: { row: null, runs: [{ status: 'running' }] } })).done).toBe(undefined)
  expect(stateOf(raw({ isWorking: false, plan: undefined })).done).toBe(undefined)
})

test('cooling warns only at rest and without keep warm; a cold cache and a passed threshold stay at zero', () => {
  const soon = usage({ promptCache: { isWarm: true, expiresAt: 4 * MIN, ttl: '1h' } })
  expect(stateOf(raw({ usage: soon, isWorking: false })).alert?.say).toBe('Cache cools in 4 min')
  expect(stateOf(raw({ usage: soon })).alert).toBe(undefined)
  const kept = stateOf(raw({ usage: soon, isWorking: false, shared: { waiting: 2, warmUntil: 60 * MIN } }))
  expect([kept.alert, kept.chats]).toEqual([undefined, 2])
  // It was kept warm until a while ago
  expect(stateOf(raw({ usage: soon, now: 1, isWorking: false, shared: { waiting: 0, warmUntil: 1 } })).alert?.say).toBe('Cache cools in 4 min')
  const s = stateOf(raw({ usage: usage({ promptCache: { isWarm: false, expiresAt: -1, ttl: '1h' }, context: { tokens: 300_000, window: 1e6 }, rateLimits: [] }) }))
  expect([s.cache.value, s.context.value, s.week.value]).toEqual(['cold', '0k', '–'])
})

test('work that goes on after the last step is no step of the plan', () => {
  const of = (alt: string, o: object = {}) => { const s = stateOf(raw({ plan: planIn([planOf(alt)]), ...o })); const { label, head } = wordsOf(s); return [label, head, s.plan.value] }
  expect(of('Can it be interactive?: 11 of 11 tasks done')).toEqual(['', 'Working', '11/11'])
  expect(of('Can it be interactive?: 2 of 11 tasks done, next: Draw it')).toEqual(['Working on task 3 of 11', 'Draw it', '2/11'])
  expect(of('Can it be interactive?: 11 of 11 tasks done', { isWorking: false })).toEqual(['', 'All done', '11/11'])
})

test('the rows: no plan without Plan Keeper, and nothing may be hidden beside a card or an open menu', () => {
  expect([planIn([]), planIn([CACHE, PONY]), planIn([CACHE, PLAN]), planIn([{ ...PLAN, plugin: 'plan-keeper@4a-mods' }])]).toEqual([undefined, undefined, PLANNED, PLANNED])
  expect([planIn([CARD, PLAN]), planIn([{ plugin: 'cache-keeper@4a-mods', tree: CARD.tree }]), planIn([{ plugin: 'plan-keeper', tree: el('Box', {}, el('Text', {}, 'a menu')) }])]).toEqual([null, null, null])
})

// ---- What no skin costs

// Every call to the host is written down; what it answers says that nothing was chosen
const spyHost = () => {
  const calls: string[] = []
  const at = (path: string): any => new Proxy(() => {}, {
    get: (_t, key) => at(path ? `${path}.${String(key)}` : String(key)),
    apply: (_t, _this, [ref]) => { calls.push(ref?.key ? `${path} ${ref.key}` : path); return Promise.resolve(path === 'state.get' ? { version: 0 } : undefined) },
  })
  return { $: at(''), calls }
}
type Hook = ($: unknown, e: unknown, next: (e: unknown) => unknown) => Promise<unknown>
const hooksOf = () => {
  const all: { event: string; about: { component?: string; tool?: string }; run: Hook }[] = []
  registerDisplay(((event: string, about: object, run?: Hook) => { all.push(run ? { event, about, run } : { event, about: {}, run: about as Hook }); return { catch: () => {} } }) as never)
  return (event: string, what?: string) => all.find(h => h.event === event && (h.about.component ?? h.about.tool) === what)!.run
}

test('no skin costs one look at the choice for each drawing of the band and nothing else, and the rows go on as they came', async () => {
  const hook = hooksOf(), { $, calls } = spyHost()
  const said = async (run: () => unknown) => { calls.length = 0; await run(); return [...calls] }
  const pass = async (e: unknown) => e
  expect(await said(() => startDisplay($))).toEqual(['store.get', 'state.set skin'])
  const event = { surface: 'desktop', props: { ...BAND, rows: ROWS } }
  for (let i = 0; i < 3; i++) {
    let got: unknown
    expect(await said(() => hook('ui.render', 'AbovePromptList')($, event, async e => { got = e; return e }))).toEqual(['state.get skin'])
    expect(got === event).toBe(true)
  }
  // Other surfaces do not even look
  for (const surface of ['terminal', 'mobile', 'vscode']) expect(await said(() => hook('ui.render', 'AbovePromptList')($, { ...event, surface }, pass))).toEqual([])
  // A turn with a question in it, and another tab of the Toggles pane
  expect(await said(() => turnDisplay($))).toEqual([])
  expect(await said(() => hook('tool.call', 'AskUserQuestion')($, { questions: [{ question: 'Which colour?' }] }, pass))).toEqual([])
  expect(await said(() => hook('tool.call', 'mcp__ccd_turn__wrap_up')($, { ask: 'Which size?' }, pass))).toEqual([])
  expect(await said(() => hook('ui.render', 'Pane')($, { surface: 'desktop', props: {} }, async () => el('Box', {}, el('Text', {}, 'plugins'))))).toEqual([])
  expect(await said(() => endDisplay($, 'clear'))).toEqual([])
  expect(await said(() => hook('classic.SessionStart')($, { source: 'clear' }, pass))).toEqual(['state.set skin'])
})

test('a start goes on with the store and the state out of reach: the rest of the mod starts after it', async () => {
  const lost = () => Promise.reject(new Error('locked'))
  await startDisplay({ store: { get: lost }, state: { get: lost, set: lost } } as never)
})

test('nothing new: no picture is drawn; something new: it is drawn once, and the string that was there stays when it looks the same', async () => {
  // The hooks run in here, for the mod that is mounted has skins of its own, whose drawings nobody can count
  const first = SKINS[0]!, { draw } = first, hook = hooksOf()
  let drawn = 0, now = T0, tokens = 140_000
  const none = async () => undefined
  const $ = {
    clock: { now: async () => now, after: none }, config: { list: async () => [{ key: 'cache-keeper@4a-mods.handoffOfferAt', value: '250k', options: OPTIONS }] }, session: { usage: async () => usage({ context: { tokens, window: 1e6 } }) },
    state: { get: async () => ({ version: 0 }), set: none }, store: { get: async (key: string) => (key === 'skin' ? first.id : undefined), set: none }, ui: { invalidate() {}, resolve: () => ({ Box: 'Box', Button: 'Button', Client: 'Client', Svg: 'Svg' }), toast() {} },
  }
  await startDisplay($ as never)
  const render = async () => { drawn = 0; now += 3000; return [JSON.stringify(await hook('ui.render', 'AbovePromptList')($, { surface: 'desktop', props: { ...BAND, isWorking: true, rows: ROWS } }, none)), drawn] as const }
  Object.assign(first, { draw: (...a: Parameters<typeof draw>) => { drawn++; return draw(...a) } })
  try {
    await render()
    const [was] = await render()
    expect([was.includes('<svg'), (await render())[1]]).toEqual([true, 0])
    tokens += 10
    const [tree, times] = await render()
    expect([tree === was, times, (await render())[1]]).toEqual([true, 1, 0])
    await hook('ui.message')($, { element: 'z-main-cache', data: { clickedAt: 1 } }, none)
    const [other, once] = await render()
    expect([other === was, once]).toEqual([false, 1])
  } finally {
    Object.assign(first, { draw })
  }
})

test('a drawing waits for one trip to the host, and so does the one after a click', async () => {
  // Each answer waits until all that was asked for by then is let go: as often as that has to happen, so many trips lie one after the other
  let asked: (() => void)[] = []
  const slow = <T,>(value: T) => new Promise<T>(done => asked.push(() => done(value)))
  const trips = async (run: () => unknown) => {
    let isOver = false
    void Promise.resolve(run()).then(() => { isOver = true })
    for (let n = 0; ; n++) {
      await wait(0)
      if (isOver) return n
      for (const answer of asked.splice(0)) answer()
    }
  }
  const hook = hooksOf(), { id } = SKINS[0]!
  const $ = {
    clock: { now: () => slow(T0), after() {} }, config: { list: () => slow([]) }, session: { usage: () => slow(usage({ promptCache: { isWarm: true, expiresAt: T0 + 47 * MIN, ttl: '1h' } })) },
    state: { get: ({ key }: { key: string }) => slow({ version: 1, value: key === 'skin' ? id : undefined }), set: () => slow({ isSet: true }) }, store: { get: (key: string) => slow(key === 'skin' ? id : undefined) },
    ui: { invalidate() {}, resolve: () => ({ Box: 'Box', Button: 'Button', Client: 'Client', Svg: 'Svg' }), toast() {} },
  }
  const draw = () => hook('ui.render', 'AbovePromptList')($, { surface: 'desktop', props: { ...BAND, rows: ROWS } }, e => slow(e))
  await trips(() => startDisplay($ as never))
  await trips(draw)
  // The test above left the face of the cache open
  const out = { drawing: await trips(draw), click: await trips(() => hook('ui.message')($, { element: 'z-cache-back', data: { clickedAt: 2 } }, async e => e)), after: await trips(draw) }
  expect(out).toEqual({ drawing: 1, click: 1, after: 1 })
})

// ---- Which mods are there

test('without a skin the rows of the mods stand as they are, after a start with an empty store too, and with an id nobody knows', async ($, on) => {
  const w = world(on, { skin: null })
  const rows: string[][] = []
  on('ui.render', { component: 'AbovePromptList' }, ($, e) => { rows.push(e.props.rows.map(r => r.plugin)); const { Text } = $.ui.resolve(e); return <Text>as it was</Text> })
  const ui = await band($)
  for (const skin of [undefined, 'gone', 'none', true]) {
    w.store.skin = skin
    await start($)
    await ui.redraw()
    expect([await ui.find({ type: 'Svg' }), rows.at(-1), w.wrote.filter(([key]) => key === 'skin').at(-1)]).toEqual([undefined, ['cache-keeper', 'plan-keeper', 'ponytail'], ['skin', 'none']])
  }
  await ui.unmount()
})

const AGENT = { id: 'a', agentId: 'a', type: 'general-purpose', description: 'Fix the test', model: '', status: 'running', startedAt: T0, contextTokens: 0, contextMax: 0, tokens: 0, costUsd: 0, steps: 0, round: 1, stepDone: 1, stepTotal: 4 }
const AGENTS = { plugin: 'savvy-progress', tree: el('Box', {}, el('Svg', { alt: 'Агенты: 1/4 шагов, 25%' })) }

test('the agents figure is the count of the mod\'s own row, whatever language that speaks, and goes with the row', async ($, on) => {
  const w = world(on, { held: { 'savvy-progress.agents': [AGENT] } })
  const ui = await band($, { isWorking: true, rows: [CACHE, PLAN, AGENTS, PONY] })
  expect(await labelOf(ui)).toContain('Subtasks 1/4')
  // Dismissed by its ✕
  w.held['savvy-progress.dismissed'] = 'a'
  await ui.redraw()
  expect(await labelOf(ui)).not.toContain('Subtasks')
  await ui.unmount()
})

const chatsIn = (label: string) => /\d+ other chats? waits?/.exec(label)?.[0]
test('the waiting chats and keep warm come out of what cache-keeper publishes, and are not shown while it publishes nothing', async ($, on) => {
  const w = world(on)
  const ui = await band($)
  await lay(ui)
  expect([chatsIn(await labelOf(ui)), await nameOf(ui, 'keep:4'), (await sourceOf(ui)).includes('Warm until')]).toEqual([undefined, 'z-main-keep:4', false])
  w.held['cache-keeper.shared'] = { waiting: 2, warmUntil: T0 + 4 * 60 * MIN, auto: false }
  await ui.redraw()
  expect([chatsIn(await labelOf(ui)), await nameOf(ui, 'keep:off'), await nameOf(ui, 'auto:on'), (await sourceOf(ui)).includes('Warm until')]).toEqual(['2 other chats wait', 'z-main-keep:off', 'z-main-auto:on', true])
  // That time is over, and cache-keeper has not said so yet
  await w.clock.advance(4 * 60 * MIN)
  await ui.redraw()
  expect((await sourceOf(ui)).includes('Warm until')).toBe(false)
  await ui.unmount()
})

// What the picture says of keep warm, of auto and of the offer, without the hard spaces
const toldIn = async (ui: Ui) => [...(await sourceOf(ui)).matchAll(/>([^<>]*)<\/text>/g)].map(m => m[1]!.replaceAll('\u00a0', ' ')).filter(t => /^(auto|keep warm|warm|off now|when on|the (offer|cache))\b|by itself|starts|only offers/i.test(t))
test('how keep warm and auto stand is said only when cache-keeper tells it: an older one does not, nor one that was turned off', async ($, on) => {
  const w = world(on)
  const ui = await band($)
  await lay(ui)
  const says = async (shared: unknown, offer: string | null = '250k') => {
    w.held['cache-keeper.shared'] = shared
    w.offer = offer ?? undefined
    await w.clock.advance(6000)
    await ui.redraw()
    await w.clock.settle()
    const out: string[] = []
    for (const [open, back] of [['', ''], ['cache', 'back'], ['context', 'back']] as const) {
      if (open) await click(ui, open)
      // The bar is on every face
      out.push((await toldIn(ui)).filter(t => !open || !out[0]!.includes(t)).join(' '))
      if (back) await click(ui, back)
    }
    return out
  }
  const nobody = ['Keep warm Auto', 'Warm for another 47 min', 'When on, auto writes the handoff and clears the chat by itself']
  expect(await says(undefined)).toEqual(nobody)
  expect(await says(null)).toEqual(nobody)
  // One that says nothing of auto
  expect(await says({ waiting: 0, warmUntil: 0 })).toEqual(['Keep warm Auto', 'Off now, warm for another 47 min', nobody[2]])
  const told = { waiting: 0, warmUntil: 0, auto: false }
  expect(await says(told)).toEqual(['Keep warm Auto off', 'Off now, warm for another 47 min', 'Auto is off: it only offers the handoff'])
  expect((await says({ ...told, auto: true })).filter((_, i) => i !== 1)).toEqual(['Keep warm Auto on', 'Auto is on: it writes the handoff and clears the chat by itself'])
  // The offer is off, by the setting: auto is told as off then, whatever it is set to. A setting that is not there says nothing
  const OFF = 'The offer is off, so auto starts no handoff'
  expect([(await says(told, 'off'))[2], (await says(undefined, 'off'))[2], (await says(undefined, null))[2]]).toEqual([OFF, OFF, nobody[2]])
  await ui.unmount()
})

test('with the offer off a press of auto starts nothing that would change nothing: it opens the choice of the threshold', { timeoutMs: 20_000 }, async ($, on) => {
  const w = world(on, { held: { 'cache-keeper.shared': { waiting: 0, warmUntil: 0, auto: false } } })
  w.offer = 'off'
  const ui = await band($)
  await lay(ui)
  await click(ui, 'auto:on')
  await w.clock.settle()
  expect([await faceOf(ui), w.ran, w.toasts]).toEqual(['handoff', [], []])
  // Pressed there it leaves the choice open
  await pause()
  await click(ui, 'auto:on')
  expect([await faceOf(ui), w.ran]).toEqual(['handoff', []])
  await click(ui, 'offer:250k')
  await pause()
  await click(ui, 'auto:on')
  await w.clock.settle()
  expect(w.ran).toEqual(['/cache handoff auto on'])
  // Told as on, it can be turned off whatever the setting says
  w.held['cache-keeper.shared'] = { waiting: 0, warmUntil: 0, auto: true }
  await pause()
  await click(ui, 'offer:off')
  await click(ui, 'auto:off')
  await w.clock.settle()
  expect(w.ran.at(-1)).toBe('/cache handoff auto off')
  await ui.unmount()
})

test('the lit hours are those keep warm was set for last, by a press or by a command in the chat, and none where nobody can tell', async ($, on) => {
  const w = world(on)
  const ui = await band($)
  await lay(ui)
  await click(ui, 'cache')
  let now = T0
  const shown = async () => [...(await sourceOf(ui)).matchAll(/fill-opacity="\.32"\/><rect [^>]*\/><text [^>]*>(\d+ h)</g)].map(m => m[1]).join()
  const lit = async (hours: number, late = 0) => {
    w.held['cache-keeper.shared'] = { waiting: 0, warmUntil: hours && now + hours * 60 * MIN }
    await w.clock.advance(late)
    now += late
    await ui.redraw()
    return shown()
  }
  // The first end that is told may be from long before, as after a reload: two hours may be left of four
  expect(await lit(2)).toBe('')
  expect([await lit(0), await lit(2), await lit(8), await lit(4, 20_000), await lit(3), await lit(1)]).toEqual(['', '2 h', '8 h', '4 h', '', '1 h'])
  // They stay lit while that time runs down, and those of an end that was set while nothing was drawn are not known
  const until = w.held['cache-keeper.shared']
  await w.clock.advance(20 * MIN)
  now += 20 * MIN
  await ui.redraw()
  expect([w.held['cache-keeper.shared'] === until, await shown()]).toEqual([true, '1 h'])
  expect(await lit(2.1)).toBe('')
  await ui.unmount()
})

test('with none of the other mods the display stands alone; a press that needs one says so and does nothing', async ($, on) => {
  const w = world(on)
  w.commands = [{ name: 'cache', description: '', source: 'builtin', plugin: undefined }, { name: 'handoff', description: '', source: 'plugin', plugin: 'another' }] as never
  w.offer = undefined
  for (const rows of [[], [PONY]]) {
    const ui = await band($, { rows })
    expect([await faceOf(ui), (await sourceOf(ui)).length > 1000]).toEqual(['main', true])
    await ui.unmount()
  }
  const ui = await band($, { rows: [], isWorking: true })
  await lay(ui)
  // No setting of a threshold: no handoff is offered, and nothing offers to change it
  expect([await nameOf(ui, 'offerAt'), await labelOf(ui)]).toEqual(['no offerAt', expect.stringContaining('To handoff off')])
  for (const key of ['keep:4', 'auto:on', 'handoff', 'cliAgents']) await click(ui, key)
  await click(ui, 'settings')
  await w.clock.advance(1500)
  expect([w.ran, w.opened, w.toasts]).toEqual([[], [], ['Keep the cache warm for 4 h', 'Auto handoff on', 'Handoff', 'CLI agents'].map(what => `${what}: its mod is off or not installed`).concat('The skins are chosen in the pane of the mod Toggles: turn it on or update it')])
  await ui.unmount()
})

// ---- What a click and a press do

test('a click on each thing in the picture does its own', async ($, on) => {
  const w = world(on)
  const ui = await band($)
  await lay(ui)
  for (const [key, to] of [['wheel', 'more'], ['context', 'handoff'], ['cache', 'cache']] as const) {
    await click(ui, key)
    expect(await faceOf(ui)).toBe(to)
    await click(ui, key === 'cache' ? 'wheel' : 'back')
    expect(await faceOf(ui)).toBe('main')
  }
  for (const [open, key, line] of [['', 'plan', '/plan-keeper'], ['cache', 'warm:2', '/keepwarm 2'], ['cache', 'warm:8', '/keepwarm 8']] as const) {
    if (open) await click(ui, open)
    w.ran.length = 0
    await click(ui, key)
    await w.clock.settle()
    expect(w.ran).toEqual([line])
    if (open) await click(ui, 'back')
  }
  await click(ui, 'context')
  for (const o of OPTIONS) {
    await click(ui, `offer:${o}`)
    expect(w.offer).toBe(o)
  }
  expect([w.ran.length, w.toasts]).toEqual([1, []])
  await ui.unmount()
})

test('each button of the bar does its own, on the main face, on another one and in the compact form', async ($, on) => {
  const w = world(on)
  // cache-keeper found the name taken
  w.commands = w.commands.map(c => (c.name === 'keepwarm' ? { ...c, name: 'ck-keepwarm' } : c))
  const ui = await band($)
  await lay(ui)
  const whole = await highOf(ui)
  for (const open of ['', 'cache', 'size']) {
    if (open) await click(ui, open)
    expect([await faceOf(ui), (await highOf(ui)) < whole]).toEqual([open === 'cache' ? 'cache' : 'main', open === 'size'])
    for (const [key, line] of [['keep:4', '/ck-keepwarm 4'], ['auto:on', '/cache handoff auto on'], ['handoff', '/handoff'], ['cliAgents', '/cli-agents']] as const) {
      w.ran.length = 0
      await click(ui, key)
      await w.clock.settle()
      expect(w.ran).toEqual([line])
    }
  }
  // Warm already: the same button stops it
  w.held['cache-keeper.shared'] = { waiting: 0, warmUntil: T0 + 4 * 60 * MIN }
  await ui.redraw()
  await click(ui, 'keep:off')
  await w.clock.settle()
  expect(w.ran.at(-1)).toBe('/ck-keepwarm off')
  // The choice of the threshold: the button opens it and closes it again
  await click(ui, 'offerAt')
  expect(await faceOf(ui)).toBe('handoff')
  await click(ui, 'offer:400k')
  expect(w.offer).toBe('400k')
  await click(ui, 'offerAt')
  expect(await faceOf(ui)).toBe('main')
  await ui.unmount()
})

test('what is the mod\'s own happens at once in a running turn, without a command: the Agents pane and code mode', async ($, on) => {
  const w = world(on, { held: { 'savvy-progress.agents': [AGENT] } })
  w.gate = new Promise(() => {})
  const ui = await band($, { isWorking: true, rows: [CACHE, PLAN, AGENTS] })
  await lay(ui)
  await click(ui, 'agents')
  const mode = () => w.wrote.filter(([key]) => key === 'cliMode').map(([, on]) => on)
  const lit = async () => { const at = (await insideOf(ui)).findIndex(b => b.hover?.scope === 'z-main-cli'); return [at >= 0, await sourceOf(ui)] as const }
  const [isThere, off] = await lit()
  await click(ui, 'cli')
  const [, on1] = await lit()
  await pause()
  await click(ui, 'cli')
  expect([w.opened, mode(), w.toasts, isThere, off === on1]).toEqual([['savvy-agents'], [true, false], [], true, false])
  await ui.unmount()
})

test('compact: there and back by the button or the wheel, other faces whole, and it is remembered', async ($, on) => {
  const w = world(on)
  const ui = await band($)
  await lay(ui)
  const whole = await highOf(ui)
  await click(ui, 'size')
  await pause()
  const low = await highOf(ui)
  expect([low < whole / 1.9, w.store.compact]).toEqual([true, true])
  await click(ui, 'cache')
  expect([await faceOf(ui), await highOf(ui)]).toEqual(['cache', whole])
  await click(ui, 'back')
  expect([await faceOf(ui), await highOf(ui)]).toEqual(['main', low])
  await click(ui, 'wheel')
  expect([await faceOf(ui), await highOf(ui), w.store.compact]).toEqual(['main', whole, false])
  // The rest of a double click, on the large wheel by now, does nothing; a later click opens its face
  await click(ui, 'wheel')
  expect(await faceOf(ui)).toBe('main')
  await pause()
  // From another face straight to the compact form
  await click(ui, 'wheel')
  expect(await faceOf(ui)).toBe('more')
  await click(ui, 'size')
  expect([await faceOf(ui), await highOf(ui)]).toEqual(['main', low])
  await ui.unmount()
})

test('a chat that starts takes the compact form from the store', async ($, on) => {
  world(on).store.compact = true
  const ui = await band($)
  expect((await highOf(ui)) < 145).toBe(true)
  await ui.unmount()
})

test('a double click is one: it never undoes itself', { plugins: [GATE] }, async ($, on) => {
  const w = world(on)
  const ui = await band($)
  await lay(ui)
  for (const [key, to] of [['context', 'handoff'], ['cache', 'cache'], ['offerAt', 'handoff'], ['wheel', 'more']] as const) {
    await doubleClick(w, ui, key)
    expect(await faceOf(ui)).toBe(to)
    await click(ui, 'back')
  }
  const whole = await highOf(ui)
  await doubleClick(w, ui, 'size')
  expect((await highOf(ui)) < whole).toBe(true)
  await doubleClick(w, ui, 'wheel')
  expect([await faceOf(ui), await highOf(ui)]).toEqual(['main', whole])
  await ui.unmount()
})

// Every click on every thing: in place of the app and of the other mods stands a host that answers at once, does what a press asks for, and gives
// a pane that opens a part of the band's width
type Thing = { name: string; x: number; y: number; w: number; h: number }
let offer = '250k'
const nodesOf = (at: any): any[] => (Array.isArray(at) ? at.flatMap(nodesOf) : at && typeof at === 'object' ? [at, ...nodesOf(at.children)] : [])
const quick = async (skin: string, isWorking: boolean, { plan = PLAN, columns = 94 } = {}) => {
  const hook = hooksOf(), did: string[] = [], calls: string[] = [], panes = new Set<string>()
  const noted = (host: object, path = ''): object => Object.fromEntries(Object.entries(host).map(([name, it]) => [name, typeof it === 'function' ? (...a: any[]) => { calls.push([path + name, a[0]?.key].filter(Boolean).join(' ')); return it(...a) } : noted(it, `${name}.`)]))
  const held: Record<string, any> = {}
  let tree: any, at = Date.now() + 60_000
  const take = (word: string) => {
    const [what, value] = word.split(':')
    if (what === 'warm') held.shared = { ...held.shared, warmUntil: value === 'off' ? 0 : T0 + Number(value) * 60 * MIN }
    if (what === 'auto') held.shared = { ...held.shared, auto: value === 'on' }
    if (what === 'plan' && !panes.delete('plan')) panes.add('plan')
  }
  const $ = noted({
    clock: { now: async () => T0, after: (_ms: number, run: () => void) => run() }, session: { usage: async () => usage({ promptCache: { isWarm: true, expiresAt: T0 + 47 * MIN, ttl: '1h' } }) },
    config: { list: async () => [{ key: 'cache-keeper@4a-mods.handoffOfferAt', value: offer, options: OPTIONS }], set: async ({ value }: { value: string }) => void did.push(`offer ${offer = value}`) },
    state: {
      get: async ({ key }: { key: string }) => ({ version: key in held ? 1 : 0, value: held[key] }),
      set: async ({ key }: { key: string }, value: any) => {
        held[key] = key === 'press' ? '' : value
        if (key === 'press' ? value : key === 'cliMode') did.push(`${key} ${value}`)
        if (key === 'press') take(value)
        return { isSet: true }
      },
    },
    store: { get: async (key: string) => (key === 'skin' ? skin : undefined), set: async () => {} },
    ui: { invalidate() {}, resolve: () => ({ Box: 'Box', Button: 'Button', Client: 'Client', Svg: 'Svg' }), toast() {}, open: async ({ id }: { id: string }) => void did.push(`open ${panes.add(id) && id}`) },
  })
  const settle = async () => { for (let i = 0; i < 40; i++) await null }
  const d = {
    did, calls,
    draw: async () => {
      tree = await hook('ui.render', 'AbovePromptList')($, { surface: 'desktop', props: { ...BAND, isWorking, bodyColumns: panes.size ? 70 : columns, rows: [CACHE, plan, AGENTS, PONY] } }, async () => null)
      return JSON.stringify(tree)
    },
    // In cells, as the app places them
    things: (): Thing[] => nodesOf(tree).filter(b => b.hover && b.props.display !== 'none').map(b => ({ name: b.hover.scope, x: b.props.left, y: b.props.top, w: b.props.width, h: b.props.height })),
    high: () => nodesOf(tree).find(b => b.props?.key === 'glass').props.props.px / 20.2,
    // `ms` after the last one that was meant; without it one that is meant, long after
    click: async (name: string, ms = 0, clickedAt = (at += ms ? 0 : 60_000) + ms) => { await hook('ui.message')($, { element: name, data: { clickedAt } }, async () => null); await settle() },
    named: (key: string) => d.things().find(t => new RegExp(`^z-\\w+-${key}(-\\w+)?$`).test(t.name))!.name,
    show: async () => { await nodesOf(tree).find(b => b.type === 'Button').onPress(); await settle(); return d.draw() },
    // Back to where a try begins: `open` is what is pressed on the main face, whole
    reach: async (open: string) => {
      Object.assign(held, { agents: [AGENT], cliMode: false, shared: { waiting: 0, warmUntil: isWorking ? 0 : T0 + 4 * 60 * MIN, auto: !isWorking } })
      panes.clear()
      await d.draw()
      if (!d.things().length) await d.show()
      if (!d.things()[0]!.name.startsWith('z-main')) { await d.click(d.named('back')); await d.draw() }
      if (d.high() < 7) { await d.click(d.named('size')); await d.draw() }
      if (open) await d.click(d.named(open))
      did.length = 0
      return d.draw()
    },
  }
  await startDisplay($ as never)
  await hook('tool.call', WRAP_UP)($, { ask: isWorking ? '' : SET.question }, async () => null)
  return d
}
for (const skin of ['ferris', 'metro', 'neon', 'numbers']) test(`${skin}: the rest of a double click does nothing, whatever stands under the pointer by then, on every thing of every face`, { timeoutMs: 60_000 }, async () => {
  const bad: string[] = []
  let tried = 0
  // In a band wider than the largest drawing too, whose pictures are of another scale than those beside a pane
  for (const [isWorking, columns] of [[true, 94], [false, 94], [true, 180]] as const) {
    const d = await quick(skin, isWorking, { columns })
    for (const open of ['', 'size', 'offerAt', 'cache', 'wheel', ...(isWorking ? [] : ['ask'])]) {
      await d.reach(open)
      for (const { name } of d.things()) {
        await d.reach(open)
        const a = d.things().find(t => t.name === name)!, high = d.high()
        await d.click(name)
        const count = d.did.length
        await d.click(name, 100)
        const drawn = await d.draw()
        if (d.did.length !== count) bad.push(`${name} twice, before the drawing`)
        if (!d.things().length) continue // closed
        // The band stands on the prompt, or hangs from what is above it: nobody tells. Rows that come under the picture move it as well, by a height of their own
        const ys = [0.1, 0.5, 0.9].flatMap(k => [a.y + a.h * k, a.y + a.h * k + d.high() - high])
        const under = d.things().filter(b => [0.1, 0.5, 0.9].some(k => a.x + a.w * k > b.x && a.x + a.w * k < b.x + b.w) && (name.includes('-rows') || ys.some(y => y > b.y && y < b.y + b.h)))
        for (const b of under) {
          tried++
          await d.click(b.name, 499)
          if (d.did.length !== count || (await d.draw()) !== drawn) { bad.push(`${name}, then ${b.name}`); break }
        }
        if (name.includes('-rows')) await d.click(d.named('rows'))
      }
    }
  }
  expect([bad, tried > 100]).toEqual([[], true])
})

test('half a second later a click on the same thing counts, and on another thing one counts at any time', async () => {
  const d = await quick('ferris', true)
  for (const [open, key] of [['', 'cli'], ['', 'offerAt'], ['', 'wheel'], ['', 'size'], ['wheel', 'rows'], ['', 'plan']] as const) {
    const was = await d.reach(open)
    await d.click(d.named(key))
    const once = await d.draw()
    await d.click(d.named(key), 500)
    expect([key, once === was, (await d.draw()) === was]).toEqual([key, false, true])
  }
  // Not on a picture whose successor is still being drawn, however long that takes
  for (const key of ['offerAt', 'wheel', 'size']) {
    await d.reach('')
    await d.click(d.named(key))
    const once = await d.draw()
    await d.reach('')
    await d.click(d.named(key))
    await d.click(d.named(key), 700)
    expect([key, (await d.draw()) === once]).toEqual([key, true])
  }
  // Two things in the same millisecond, as a busy app may tell them
  await d.reach('')
  for (const key of ['cli', 'handoff']) await d.click(d.named(key), 0, 1e13)
  expect(d.did).toEqual(['cliMode true', 'press handoff:'])
  // The clock of the PC was set back by an hour
  await d.click(d.named('handoff'), 0, 1e13 - 3_600_000)
  expect(d.did.slice(2)).toEqual(['press handoff:'])
})

test('a press its mod takes is written and read back, and the drawing is asked for right after', async () => {
  const d = await quick('ferris', true)
  await d.reach('')
  d.calls.length = 0
  await d.click(d.named('plan'))
  expect(d.calls).toEqual(['state.set press', 'state.get press', 'clock.after', 'state.set bell'])
})

test('a double click on "Show the display" presses nothing in the picture that comes under the pointer', async () => {
  const d = await quick('ferris', true)
  const out: unknown[] = []
  for (const ms of [100, 600]) {
    await d.reach('')
    await d.click(d.named('close'))
    await d.draw()
    await d.show()
    await d.click(d.named('keep:4'), 0, Date.now() + ms)
    out.push([...d.did])
  }
  expect(out).toEqual([[], ['press warm:4']])
})

test('a second drawing during the first read waits for it too', async ($, on) => {
  const w = world(on)
  w.store.compact = true
  let give = () => {}
  w.slowStore = new Promise<void>(done => { give = done })
  const first = band($)
  await wait(100)
  const second = band($)
  await wait(100)
  give()
  for (const ui of [await first, await second]) {
    expect((await highOf(ui)) < 145).toBe(true)
    await ui.unmount()
  }
})

test('a click needs its down and up in one thing, and works without the exact place', async ($, on) => {
  world(on)
  const ui = await band($)
  await lay(ui)
  const wheel = { in: 'z-main-wheel', x: 9, y: 3 }
  await ui.pointer({ ...wheel, type: 'down', button: 'left' })
  await ui.pointer({ ...wheel, type: 'up', button: 'left', x: 60 })
  await ui.pointer({ ...wheel, type: 'down', button: 'right' })
  await ui.pointer({ ...wheel, type: 'up', button: 'right' })
  await ui.pointer({ ...wheel, type: 'up', button: 'left' })
  expect(await faceOf(ui)).toBe('main')
  await click(ui, 'wheel', false)
  expect(await faceOf(ui)).toBe('more')
  await ui.unmount()
})

test('each thing in the picture has one light and one place under the pointer, of one name, and no hook runs for it', { timeoutMs: 60_000 }, async ($, on) => {
  world(on)
  on('tool.call', () => ({ result: {} }) as never)
  const ui = await band($)
  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', ask: SET.question } as never)
  await ui.redraw()
  for (const px of [744, 600, 440]) for (const [open, face] of [['', 'main'], ['wheel', 'more'], ['context', 'handoff'], ['cache', 'cache'], ['ask', 'ask']] as const) {
    await ui.redraw({ ...BAND, bodyColumns: px / 8, rows: ROWS } as never)
    await ui.resize({ in: 'ruler', columns: 337, rows: 9 })
    await ui.resize({ in: 'glass', columns: Math.floor((px * 9) / (2700 / 337)), rows: 82 })
    if (open) await click(ui, open)
    expect(await faceOf(ui)).toBe(face)
    const high = await highOf(ui)
    await ui.resize({ in: 'glass', columns: Math.floor((px * 9) / (2700 / 337)), rows: Math.floor((high * 9) / 20) })
    const boxes = (await insideOf(ui)).filter(b => b.type === 'Box')
    const lights = boxes.filter(b => b.hover?.scope && b.props.display === 'none'), places = boxes.filter(b => b.hover?.scope && b.props.display !== 'none')
    // The app takes no notice of a scope whose Box restyles nothing; the light must come on, the place must not move
    expect([lights.every(b => b.hover!.display === 'flex'), places.every(b => b.hover!.top === b.props.top && typeof b.props.top === 'number')]).toEqual([true, true])
    const names = places.map(b => b.hover!.scope!)
    expect([names.length >= (face === 'ask' ? 2 : 4), new Set(names).size === names.length, names.filter(n => !n.startsWith(`z-${face}-`))]).toEqual([true, true, []])
    expect(lights.map(b => b.hover!.scope)).toEqual(names)
    expect(places.map(b => b.children![0]!.props.key ?? b.children![0]!.key)).toEqual(names)
    expect(lights.every(b => b.props.display === 'none' && b.props.position === 'absolute')).toBe(true)
    // A keyed Box around them would be a hover group of its own
    expect((await ui.findAll({ type: 'Box' })).some(b => b.key !== undefined || b.props.key !== undefined)).toBe(false)
    // In px of the app: inside the picture, apart, and each no smaller than the thing
    const at = places.map(b => { const p = b.props as { left: number; top: number; width: number; height: number }; return { x: p.left * 8, y: p.top * 20, w: p.width * 8, h: p.height * 20 } })
    const bad = at.flatMap((a, i) => [
      ...(a.x >= 0 && a.y >= 0 && a.x + a.w <= px + 3 && a.y + a.h <= high + 3 && a.w >= 25 && a.h >= 25 ? [] : [[px, names[i], high, a]]),
      ...at.slice(i + 1).filter(b => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1).map(b => [px, names[i], 'over', b]),
    ])
    expect(bad).toEqual([])
    if (open) await click(ui, open === 'wheel' ? 'back' : 'wheel')
    if (open === 'ask') await pause()
  }
  await ui.unmount()
})

test('a place under the pointer lies where the drawing has the thing', async ($, on) => {
  world(on)
  const ui = await band($)
  await lay(ui)
  const { zones } = SKINS[0]!.draw(PAGE.work!, 752, { face: 'more', set: { ...SET, auto: undefined, until: '', cli: false } })
  await click(ui, 'wheel')
  for (const z of zones) {
    const p = (await insideOf(ui)).find(b => b.hover?.scope === `z-more-${z.key}` && b.props.display !== 'none')!.props as { left: number; top: number }
    expect([Math.abs(p.left * 8 - z.x) < 2.5, Math.abs(p.top * 20 - z.y) < 1.5]).toEqual([true, true])
  }
  await ui.unmount()
})

test('a drawing never waits for the settings but the first time; what is new there is drawn after', async ($, on) => {
  const w = world(on)
  const ui = await band($)
  await lay(ui)
  let answer = () => {}
  w.offer = '400k'
  w.slow = new Promise<void>(done => { answer = done })
  await w.clock.advance(6000)
  const told = async () => /To handoff (\w+)/.exec(await labelOf(ui))![1]
  await ui.redraw()
  await click(ui, 'context')
  expect([await faceOf(ui), await told()]).toEqual(['handoff', '110k'])
  answer()
  await w.clock.settle()
  expect(await told()).toBe('260k')
  await ui.unmount()
})

test('while a turn runs a command says so and is not queued twice; the threshold is set at once', async ($, on) => {
  const w = world(on)
  let open = () => {}
  w.gate = new Promise<void>(done => { open = done })
  const ui = await band($, { isWorking: true })
  await lay(ui)
  await click(ui, 'cliAgents')
  await pause()
  await click(ui, 'cliAgents')
  await click(ui, 'offerAt')
  await click(ui, 'offer:300k')
  expect([w.offer, w.ran]).toEqual(['300k', []])
  expect(w.toasts).toEqual(['CLI agents: runs when this turn ends', 'CLI agents: already waiting for this turn to end'])
  open()
  await w.clock.settle()
  expect(w.ran).toEqual(['/cli-agents'])
  await ui.unmount()
})

// What was written as a press, as it came past the hooks of the mods: the last one stands
const pressesOf = (w: ReturnType<typeof world>) => w.wrote.filter(([key]) => key === 'press').map(([, value]) => value)
const pressAll = async (w: ReturnType<typeof world>, ui: Ui, keys: string[]) => {
  for (const key of keys) {
    await click(ui, key)
    await w.clock.settle()
  }
}
// The mods that take a press: every one but that for CLI Agents, which hears none
const OWNERS = { name: 'cache-keeper', register(on: any) {
  on('state.set', { plugin: 'savvy-progress', key: 'press' }, (_$: any, e: any, next: any) => next(e.value === 'cliAgents:' ? e : { ...e, value: '' }))
} }
for (const [when, isWorking] of [['in a running turn', true], ['in a chat at rest', false]] as const) {
  test(`a press its mod takes, ${when}: no command and no word, and the display shows what came of it`, { plugins: [OWNERS] }, async ($, on) => {
    const w = world(on)
    const ui = await band($, { isWorking })
    await lay(ui)
    await pressAll(w, ui, ['plan', 'auto:on', 'handoff', 'keep:4', 'cache'])
    const looks: string[] = []
    for (const hours of [2, 8]) {
      // Only the end of a press draws this
      w.held['cache-keeper.shared'] = { waiting: 0, warmUntil: T0 + hours * 60 * MIN, auto: true }
      await pressAll(w, ui, [`warm:${hours}`])
      looks.push(await sourceOf(ui))
    }
    expect(looks.map(look => /Warm until ([\d:]+)/.exec(look)?.[1])).toEqual([2, 8].map(hours => new Date(T0 + hours * 60 * MIN).toTimeString().slice(0, 5)))
    expect([w.ran, w.toasts, pressesOf(w).at(-1)]).toEqual([[], [], ''])
    await click(ui, 'cliAgents')
    await w.clock.settle()
    expect([w.ran, w.toasts]).toEqual([['/cli-agents'], isWorking ? ['CLI agents: runs when this turn ends'] : []])
    await ui.unmount()
  })

  test(`a press nobody takes, ${when}: its command runs once, also when the press cannot be written or read back`, { timeoutMs: 20_000 }, async ($, on) => {
    const w = world(on)
    let isDenied = false
    on('state.set', { key: 'press' } as never, ((_$: unknown, e: unknown, next: (e: unknown) => unknown) => (isDenied ? { deny: 'no' } : next(e))) as never)
    const ui = await band($, { isWorking })
    await lay(ui)
    const presses = async () => {
      w.ran.length = w.toasts.length = 0
      await pause()
      await click(ui, 'plan')
      await w.clock.settle()
      return [w.ran, w.toasts, pressesOf(w).at(-1)]
    }
    const once = [['/plan-keeper'], isWorking ? ['Plan: runs when this turn ends'] : [], '']
    expect(await presses()).toEqual(once)
    // The '' of the press before still stands
    isDenied = true
    expect(await presses()).toEqual(once)
    isDenied = false
    let reads = 0
    w.onRead = e => { if (e.key === 'press' && !reads++) throw new Error('locked') }
    expect(await presses()).toEqual(once)
    await ui.unmount()
  })
}

test('a press is written in the words its mod knows, and a second click while the first is on its way writes nothing', async ($, on) => {
  const w = world(on, { held: { 'cache-keeper.shared': { waiting: 0, warmUntil: 0, auto: false } } })
  const ui = await band($)
  await lay(ui)
  const words = () => pressesOf(w).filter(value => value !== '')
  await pressAll(w, ui, ['plan', 'keep:4', 'auto:on', 'handoff', 'cliAgents', 'cache', 'warm:1', 'warm:2', 'warm:4', 'warm:8', 'back'])
  w.held['cache-keeper.shared'] = { waiting: 0, warmUntil: T0 + 4 * 60 * MIN, auto: true }
  await ui.redraw()
  await pressAll(w, ui, ['keep:off', 'auto:off', 'cache', 'warm:off', 'back'])
  expect(words()).toEqual(['plan:', 'warm:4', 'auto:on', 'handoff:', 'cliAgents:', 'warm:1', 'warm:2', 'warm:4', 'warm:8', 'warm:off', 'auto:off', 'warm:off'])
  w.wrote.length = 0
  let go = () => {}
  const held = new Promise<void>(done => { go = done })
  w.onRead = e => (e.key === 'press' ? held : undefined)
  const first = click(ui, 'plan')
  await pause()
  const second = click(ui, 'plan')
  await wait(50)
  go()
  await Promise.all([first, second])
  expect(words()).toEqual(['plan:'])
  await ui.unmount()
})

test('a refused threshold goes into a toast', async ($, on) => {
  const w = world(on, { deny: 'locked' })
  const ui = await band($)
  await lay(ui)
  await click(ui, 'offerAt')
  await click(ui, 'offer:300k')
  expect([w.offer, w.toasts]).toEqual(['250k', ['Handoff at 300k: locked']])
  await ui.unmount()
})

for (const [language, handoff, show] of [['ru', 'Handoff при 300k: locked', 'Показать дисплей'], ['he', 'Handoff ב-300k: locked', 'הצגת התצוגה']] as const) test(`the texts around the pictures speak the language of the mod: ${language}`, { options: { language } }, async ($, on) => {
  const w = world(on, { deny: 'locked' })
  await start($)
  const ui = await band($)
  await lay(ui)
  await click(ui, 'offerAt')
  await click(ui, 'offer:300k')
  await click(ui, 'close')
  const button = (await ui.find({ key: 'open' }))!
  expect([w.toasts, button.text ?? button.children]).toEqual([[handoff], show])
  await ui.unmount()
})

test('close and back, the rows of the mods under the display on a press, and the rows of others always', async ($, on) => {
  world(on)
  const rows: string[][] = []
  on('ui.render', { component: 'AbovePromptList' }, ($, e) => { rows.push(e.props.rows.map(r => r.plugin)); const { Text } = $.ui.resolve(e); return <Text>old band</Text> })
  const ui = await band($)
  expect(rows.at(-1)).toEqual(['ponytail'])
  await lay(ui)
  await click(ui, 'wheel')
  const button = async () => (await sourceOf(ui)).match(/Rows o\w+/)?.[0]
  expect(await button()).toBe('Rows off')
  await click(ui, 'rows')
  expect([rows.at(-1), await faceOf(ui), await button()]).toEqual([['cache-keeper', 'plan-keeper', 'ponytail'], 'more', 'Rows on'])
  await click(ui, 'close')
  expect([(await ui.find({ key: 'glass' })), rows.at(-1)?.length]).toEqual([undefined, 3])
  await ui.press({ key: 'open' })
  expect(await faceOf(ui)).toBe('more')
  await ui.unmount()
})

test('the guard: a card of cache-keeper\'s and a survey keep the rows', async ($, on) => {
  world(on)
  on('ui.render', { component: 'AbovePromptList' }, ($, e) => { const { Text } = $.ui.resolve(e); return <Text>{`old band of ${e.props.rows.length}`}</Text> })
  for (const props of [{ rows: [CARD, PLAN, PONY] }, { hasSurvey: true }]) {
    const ui = await band($, props)
    expect([(await ui.find({ type: 'Text' }))?.text, await ui.find({ type: 'Svg' })]).toEqual(['old band of 3', undefined])
    await ui.unmount()
  }
})

// ---- The picture

test('the same state keeps the same picture; the width is corrected at most twice', async ($, on) => {
  const w = world(on)
  // At work, where things move
  const ui = await band($, { isWorking: true })
  await w.clock.advance(400)
  await ui.redraw()
  const first = await sourceOf(ui)
  await w.clock.advance(20_000)
  await ui.redraw()
  expect(await sourceOf(ui) === first).toBe(true)
  await ui.resize({ in: 'ruler', columns: 346, rows: 1 }) // 7.8 px to a cell
  const widths: number[] = []
  for (const columns of [846, 820, 790, 760]) {
    await ui.resize({ in: 'glass', columns, rows: 82 })
    widths.push(Number(/viewBox="0 0 (\d+)/.exec(await sourceOf(ui))![1]))
  }
  expect(widths).toEqual([734, 711, 711, 711])
  await ui.unmount()
})

test('a click is drawn with the figures read last, without a wait for new ones, and once more when these come', async ($, on) => {
  const o = { tokens: 140_000 }, w = world(on, o)
  const ui = await band($)
  await lay(ui)
  const says = async () => [await faceOf(ui), /To handoff (\w+)/.exec(await labelOf(ui))![1]]
  let go = () => {}
  w.hold = new Promise<void>(done => { go = done })
  o.tokens = 180_000
  const clicked = click(ui, 'wheel')
  await wait(200)
  const atOnce = await Promise.race([says(), wait(200)])
  go()
  await clicked
  await w.clock.settle()
  expect([atOnce, await says()]).toEqual([['more', '110k'], ['more', '70k']])
  await ui.unmount()
})

for (const late of ['', 'bell', 'skin', 'question', 'agents', 'shared', 'cliMode']) test(`clicks one after the other, while another mod answers ${late ? `the read of ${late}` : 'every read of the state'} late`, async ($, on) => {
  const w = world(on)
  w.onRead = e => (!late || e.key === late ? wait(30) : undefined)
  const ui = await band($)
  await lay(ui)
  await wait(100)
  const seen: string[] = []
  const settle = async () => { await w.clock.settle(); await wait(250) }
  for (const key of ['cache', 'wheel', 'cache']) {
    await click(ui, key)
    await settle()
    seen.push(String(await faceOf(ui)))
  }
  // And the band still hears what its mod writes: code mode
  const was = await sourceOf(ui)
  await click(ui, 'cli')
  await settle()
  expect([seen, await sourceOf(ui) === was]).toEqual([['cache', 'main', 'cache'], false])
  await ui.unmount()
})

// Past either limit the app keeps the old drawing without a word. While the whole picture lies over a new frame it is the largest
test('a plan of hundreds of steps leaves the drawing well below what the app takes, in every skin', { timeoutMs: 60_000 }, async () => {
  const bad: string[] = [], next = 'Which of the two ways do you want, the short one or the long one, and why? '.repeat(4).trim()
  // The most steps that have a mark each, and more than that
  for (const { id } of SKINS) for (const plan of ['99 of 100', '399 of 400']) {
    const d = await quick(id, true, { plan: planOf(`Trial: ${plan} tasks done, next: ${next}`), columns: 146 })
    for (const open of ['', 'offerAt']) {
      const json = await d.reach(open), says = drawable(JSON.parse(json))
      if (says !== 'ok' || json.length > 200_000) bad.push(`${id} ${plan} ${open || 'main'}: ${json.length} characters, ${says}`)
    }
  }
  expect(bad).toEqual([])
})

test('what moves lies in a frame that a changed figure leaves alone; over a new one lies the whole picture until it is loaded', async ($, on) => {
  const o = { tokens: 140_000 }, w = world(on, o)
  const ui = await band($, { isWorking: true })
  const kinds = async () => (await picturesOf(ui)).map(p => (p.isFrame ? 'frame' : 'picture'))
  const frame = async () => (await picturesOf(ui)).find(p => p.isFrame)?.source
  expect(await kinds()).toEqual(['picture', 'frame', 'picture', 'picture'])
  const [under, moving, over, whole] = await picturesOf(ui)
  expect([under!, over!].some(p => p.source.includes('animation'))).toBe(false)
  expect([moving!.source.includes('@media (resolution:1.3693064451217651dppx)'), whole!.source.includes('resolution')]).toEqual([true, false])
  await w.clock.advance(400)
  expect(await kinds()).toEqual(['picture', 'frame', 'picture'])
  // Another figure: the same frame, so nothing lies over it
  o.tokens = 180_000
  await w.clock.advance(3000)
  await ui.redraw()
  expect([await kinds(), await frame() === moving!.source, (await picturesOf(ui))[2]!.source === over!.source]).toEqual([['picture', 'frame', 'picture'], true, false])
  // Another step is in the frame
  await ui.redraw({ ...BAND, isWorking: true, rows: [CACHE, planOf('Trial: 3 of 5 tasks done, next: Draw it'), PONY] } as never)
  expect([await kinds(), await frame() === moving!.source]).toEqual([['picture', 'frame', 'picture', 'picture'], false])
  // On the person's turn the wheel stands, and there is the one picture
  await ui.redraw({ ...BAND, isWorking: false, rows: ROWS } as never)
  expect(await kinds()).toEqual(['picture'])
  await ui.unmount()
})

test('a turn ends and the next one starts: what moves is always there, in the frame, in the picture over it or in the one picture, which nothing covers', async ($, on) => {
  const w = world(on)
  const ui = await band($, { isWorking: true })
  const seen = async () => (await picturesOf(ui)).map(p => (p.isFrame ? 'frame' : p.source.includes('animation:') ? 'moves' : 'still')).join(' ')
  expect(await seen()).toBe('still frame still moves')
  // The person is away, and the cache cools: the sparks of the wheel, in one picture
  await w.clock.advance(44 * MIN)
  await ui.redraw({ ...BAND, isWorking: false, rows: ROWS } as never)
  expect(await seen()).toBe('moves')
  const [waits] = await picturesOf(ui)
  await w.clock.advance(400)
  await ui.redraw()
  expect([await seen(), (await picturesOf(ui))[0]!.source === waits!.source]).toEqual(['moves', true])
  await ui.redraw({ ...BAND, isWorking: true, rows: ROWS } as never)
  expect(await seen()).toBe('still frame still moves')
  await w.clock.advance(400)
  expect(await seen()).toBe('still frame still')
  await ui.unmount()
})

// ---- A question that is over

const WRAP_UP = 'mcp__ccd_turn__wrap_up'
const isKept = (w: ReturnType<typeof world>) => w.wrote.filter(([key]) => key === 'question').at(-1)?.[1]

test('a question opens whole, and a new turn leads back to the main face', async ($, on) => {
  world(on)
  on('tool.call', () => ({ result: {} }) as never)
  const ui = await band($)
  await $.tool.call({ tool: WRAP_UP, ask: SET.question } as never)
  await ui.redraw()
  await lay(ui)
  await click(ui, 'ask')
  expect([await faceOf(ui), (await sourceOf(ui)).includes('jiné')]).toEqual(['ask', true])
  await $.turn.start({ text: 'go on', turnId: 't1' } as never)
  await ui.redraw({ ...BAND, rows: ROWS, isWorking: true } as never)
  expect([await faceOf(ui), (await sourceOf(ui)).includes('Your turn')]).toEqual(['main', false])
  await ui.unmount()
})

test('an answered question dialog is over at once', async ($, on) => {
  const w = world(on)
  let answer = () => {}
  on('tool.call', async () => (await new Promise<void>(done => { answer = done }), { result: {} }) as never)
  const ui = await band($, { isWorking: true })
  await lay(ui)
  const says = async () => [await faceOf(ui), (await sourceOf(ui)).includes('Your turn')]
  for (const open of [false, true]) {
    const dialog = $.tool.call({ tool: 'AskUserQuestion', questions: [{ question: 'Which colour?' }] } as never)
    await wait(80)
    if (open) await click(ui, 'ask')
    expect(await says()).toEqual([open ? 'ask' : 'main', true])
    answer()
    await dialog
    await w.clock.settle()
    expect(await says()).toEqual(['main', false])
  }
  await ui.unmount()
})

// The turns and calls of agents reach the same hooks, with the id of the agent
test('an agent at work leaves the open question of the chat and its face', async ($, on) => {
  const w = world(on)
  let answer = () => {}
  on('tool.call', async (_$, e) => { if (e.tool === 'AskUserQuestion') await new Promise<void>(done => { answer = done }); return { result: {} } as never })
  const ui = await band($)
  const says = async () => {
    await ui.redraw()
    const svg = await sourceOf(ui)
    return [await faceOf(ui), ...['Which colour?', 'Which size?', 'Your turn'].filter(words => svg.includes(words))]
  }
  await $.tool.call({ tool: WRAP_UP, ask: 'Which colour?' } as never)
  await ui.redraw()
  await lay(ui)
  const main = await says()
  expect(main).toContain('Which colour?')
  await $.tool.call({ tool: WRAP_UP, ask: '', agentId: 'a1' } as never)
  expect(await says()).toEqual(main)
  // A dialog of an agent stands in front, and goes when it is answered
  const dialog = $.tool.call({ tool: 'AskUserQuestion', agentId: 'a1', questions: [{ question: 'Which size?' }] } as never)
  await wait(80)
  expect(await says()).toContain('Which size?')
  answer()
  await dialog
  expect([await says(), isKept(w)]).toEqual([main, 'Which colour?'])
  await click(ui, 'ask')
  const open = await says()
  expect(open.slice(0, 2)).toEqual(['ask', 'Which colour?'])
  await $.turn.start({ text: 'look', turnId: 't1', agentId: 'a1' } as never)
  expect(await says()).toEqual(open)
  // The chat itself: its turn ends the question
  await $.turn.start({ text: 'blue', turnId: 't2' } as never)
  expect([(await says()).includes('Which colour?'), await faceOf(ui), isKept(w)]).toEqual([false, 'main', ''])
  await ui.unmount()
})

test('an agent that starts while a question dialog waits does not end it', async ($, on) => {
  world(on)
  let answer = () => {}
  on('tool.call', async () => (await new Promise<void>(done => { answer = done }), { result: {} }) as never)
  const ui = await band($, { isWorking: true })
  const says = async () => { await ui.redraw(); return (await sourceOf(ui)).includes('Your turn') }
  const dialog = $.tool.call({ tool: 'AskUserQuestion', questions: [{ question: 'Which colour?' }] } as never)
  await wait(80)
  await $.turn.start({ text: 'look', turnId: 't1', agentId: 'a1' } as never)
  expect(await says()).toBe(true)
  answer()
  await dialog
  expect(await says()).toBe(false)
  await ui.unmount()
})

test('a reload keeps the question, and one that is over does not come back', async ($, on) => {
  // What stood in the state before the load
  const w = world(on, { held: { 'savvy-progress.question': 'Which colour?' } })
  await start($)
  const ui = await band($)
  const says = async () => { await ui.redraw(); return (await sourceOf(ui)).includes('Which colour?') }
  expect(await says()).toBe(true)
  await $.turn.start({ text: 'blue', turnId: 't2' } as never)
  expect([await says(), isKept(w)]).toEqual([false, ''])
  // The next load finds nothing
  await start($)
  expect(await says()).toBe(false)
  await ui.unmount()
})

test('a message sent after a reload, before the first drawing, ends the question from before it', async ($, on) => {
  world(on, { held: { 'savvy-progress.question': 'Which colour?' } })
  await start($)
  await $.turn.start({ text: 'blue', turnId: 't1' } as never)
  const ui = await band($, { isWorking: true })
  expect((await sourceOf(ui)).includes('Which colour?')).toBe(false)
  await ui.unmount()
})

test('a question dialog that was open at a reload is over once the copy before ends it, on the face of the question too', async ($, on) => {
  const w = world(on, { held: { 'savvy-progress.question': 'Which colour?' } })
  await start($)
  const ui = await band($, { isWorking: true })
  await lay(ui)
  const says = async () => { await ui.redraw(); return [await faceOf(ui), (await sourceOf(ui)).includes('Which colour?')] }
  // Whose hook still runs, and ends the question with a write of its own
  for (const [open, face] of [['', 'main'], ['ask', 'ask']] as const) {
    w.held['savvy-progress.question'] = 'Which colour?'
    await ui.redraw()
    if (open) await click(ui, open)
    expect(await says()).toEqual([face, true])
    w.held['savvy-progress.question'] = ''
    expect(await says()).toEqual(['main', false])
  }
  await ui.unmount()
})

test('a question asked while a drawing still reads the one from before a reload is not lost to it', async ($, on) => {
  const w = world(on, { held: { 'savvy-progress.question': 'Which size?' } })
  let late: Promise<void> | undefined, go = () => {}
  // As the host has it: a late answer tells what stood there when the drawing began
  on('state.get', { plugin: 'savvy-progress', key: 'question' }, async (_$, e, next) => (late ? (await late, { value: { value: 'Which size?', version: 0 } } as never) : next(e)))
  on('tool.call', () => ({ result: {} }) as never)
  await start($)
  const ui = await band($)
  const says = async () => /Which \w+/.exec(await labelOf(ui))?.[0]
  expect(await says()).toBe('Which size')
  late = new Promise<void>(done => { go = done })
  const drawing = ui.redraw()
  await wait(80)
  await $.tool.call({ tool: WRAP_UP, ask: 'Which colour?' } as never)
  go()
  await drawing
  await w.clock.settle()
  await ui.redraw()
  expect(await says()).toBe('Which colour')
  await ui.unmount()
})

for (const isOld of [false, true]) test(`the question of a chat${isOld ? ', from before a reload,' : ''} is not asked in the one that takes its place in the same process, whether the state is empty by then or not`, async ($, on) => {
  const w = world(on, isOld ? { held: { 'savvy-progress.question': 'Which colour?' } } : {})
  on('tool.call', () => ({ result: {} }) as never)
  await start($)
  const ui = await band($)
  await lay(ui)
  if (!isOld) await $.tool.call({ tool: WRAP_UP, ask: 'Which colour?' } as never)
  await ui.redraw()
  await click(ui, 'ask')
  expect([await faceOf(ui), (await sourceOf(ui)).includes('Which colour?')]).toEqual(['ask', true])
  await leave($, 'resume')
  for (const empty of [() => {}, w.wipe]) {
    empty()
    await enter($, 'resume')
    await ui.redraw()
    expect([await faceOf(ui), (await sourceOf(ui)).includes('Which colour?')]).toEqual(['main', false])
  }
  await ui.unmount()
})

for (const source of SOURCES) test(`a new chat in the same process, by ${source}, takes the question and leaves the skin and its tab, though the state is empty then and no start follows`, async ($, on) => {
  const w = world(on)
  on('tool.call', () => ({ result: {} }) as never)
  await start($)
  const ui = await band($)
  await $.tool.call({ tool: WRAP_UP, ask: 'Which colour?' } as never)
  await ui.redraw()
  await lay(ui)
  await click(ui, 'ask')
  expect([await faceOf(ui), (await sourceOf(ui)).includes('Which colour?')]).toEqual(['ask', true])
  const before = w.wrote.length
  await leave($, source)
  // The end of a session is short, and its state goes anyway
  expect(w.wrote.slice(before).filter(([key]) => ['question', 'bell', 'skin'].includes(key))).toEqual([])
  w.wipe()
  const wrote = w.wrote.length
  await enter($, source)
  await ui.redraw()
  expect([await faceOf(ui), (await sourceOf(ui)).includes('Which colour?'), w.wrote.slice(wrote).filter(([key]) => key === 'skin')]).toEqual(['main', false, [['skin', 'ferris']]])
  // Turned off, the mod takes its tab along
  await $.session.end({ reason: 'unload' } as never)
  expect(w.wrote.at(-1)).toEqual(['skin', ''])
  await ui.unmount()
})

// ---- What goes wrong

// Out of a terminal, or cut in the middle of a letter: the app refuses a picture whose label holds such a character, and the whole band with it
const ODD = '  Your turn: \u001b[31mDraw\u0000  it\ud83d now\n', CLEAN = '[31mDraw it now'
test('a step or a question with control characters keeps the band', async ($, on) => {
  world(on)
  let answer = () => {}
  on('tool.call', async (_$, e) => { if (e.tool === 'AskUserQuestion') await new Promise<void>(done => { answer = done }); return { result: {} } as never })
  const odd = planOf(`Trial: 2 of 5 tasks done, next: ${ODD}`)
  expect(planIn([odd])).toMatchObject({ next: CLEAN })
  const ui = await band($, { isWorking: true, rows: [CACHE, odd] })
  const says = async () => { await ui.redraw(); return labelOf(ui) }
  expect(await says()).toContain(`Working on task 3 of 5, ${CLEAN}, `)
  await $.tool.call({ tool: WRAP_UP, ask: ODD } as never)
  expect(await says()).toContain(`Your turn, ${CLEAN}, `)
  await lay(ui)
  await click(ui, 'ask')
  expect([await faceOf(ui), (await sourceOf(ui)).includes('Draw')]).toEqual(['ask', true])
  await $.turn.start({ text: 'go on', turnId: 't1' } as never)
  const dialog = $.tool.call({ tool: 'AskUserQuestion', questions: [{ question: ODD }] } as never)
  await wait(80)
  expect(await says()).toContain(`Your turn, ${CLEAN}, `)
  answer()
  await dialog
  await ui.unmount()
})

test('a display that throws: the first one stands in and works, it is said once, and the choice stays', async ($, on) => {
  // No number of tokens: the alarm clock has no segments for the letters of NaN
  const w = world(on, { tokens: 'none', skin: 'lcd' })
  const ui = await band($)
  await lay(ui)
  const standIn = await sourceOf(ui)
  await click(ui, 'cache')
  expect([await faceOf(ui), await namesOf(ui).then(all => all.every(n => n.endsWith('-lcd')))]).toEqual(['cache', true])
  await click(ui, 'back')
  expect([w.toasts.length, w.toasts[0]!.startsWith('The display Alarm clock failed: '), w.store.skin]).toEqual([1, true, 'lcd'])
  // The first one chosen in another chat: the same picture, and its things answer
  w.store.skin = 'ferris'
  await w.clock.advance(6000)
  await ui.redraw()
  await w.clock.settle()
  expect(await sourceOf(ui) === standIn).toBe(true)
  await click(ui, 'cache')
  expect([await faceOf(ui), await nameOf(ui, 'back')]).toEqual(['cache', 'z-cache-back'])
  await ui.unmount()
})

test('settings that cannot be read for once change nothing', async ($, on) => {
  const w = world(on)
  const ui = await band($)
  w.areSettingsBroken = true
  await w.clock.advance(6000)
  await ui.redraw()
  await w.clock.settle()
  expect([await labelOf(ui), await nameOf(ui, 'offerAt')]).toEqual([expect.stringContaining('To handoff 110k'), 'z-main-offerAt'])
  await ui.unmount()
})

// Stands above the mod: writes down the height of each picture beside the one it is drawn at
const HEIGHTS = { name: 'heights', tier: 'prepend' as const, register(on: any) {
  const all: number[][] = []
  on('ui.render', { component: 'AbovePromptList' }, async ($: any, e: any, next: any) => {
    const tree = await next(e)
    const [, high, px] = /viewBox="0 0 \d+ (\d+).*?"height":(\d+)/.exec(JSON.stringify(tree).replaceAll('\\"', '"'))!
    all.push([Number(high), Number(px)])
    await $.fs.write('heights.json', JSON.stringify(all))
    return tree
  })
} }
test('a drawing that waits for the rows of others keeps the height of its own picture', { plugins: [HEIGHTS] }, async ($, on) => {
  const w = world(on)
  let hold: Promise<void> | undefined
  on('ui.render', { component: 'AbovePromptList' }, async ($, e) => { await hold; const { Text } = $.ui.resolve(e); return <Text>others</Text> })
  const ui = await band($)
  await lay(ui)
  let go = () => {}
  hold = new Promise<void>(done => { go = done })
  const waiting = [ui.redraw()] as Promise<unknown>[]
  await wait(80)
  for (const type of ['down', 'up'] as const) waiting.push(ui.pointer({ in: 'z-main-size', x: 1, y: 0, type, button: 'left' }))
  await wait(80)
  go()
  await Promise.all(waiting)
  await w.clock.settle()
  const heights = JSON.parse(w.files['heights.json']!) as number[][]
  expect([heights.some(([high]) => high! < 145), heights.filter(([high, px]) => high !== px)]).toEqual([true, []])
  await ui.unmount()
})

test('the rows of others are asked for beside the drawing, and a display closed meanwhile leaves the old rows', async ($, on) => {
  const w = world(on)
  const rows: number[] = []
  on('ui.render', { component: 'AbovePromptList' }, ($, e) => { rows.push(e.props.rows.length); const { Text } = $.ui.resolve(e); return <Text>old band</Text> })
  const ui = await band($)
  await lay(ui)
  await click(ui, 'wheel')
  const before = rows.length
  let go = () => {}
  w.hold = new Promise<void>(done => { go = done })
  const waiting = [ui.redraw()] as Promise<unknown>[]
  await wait(80)
  expect(rows.slice(before)).toEqual([1])
  waiting.push(click(ui, 'close'))
  await wait(80)
  go()
  w.hold = undefined
  await Promise.all(waiting)
  await w.clock.settle()
  await ui.redraw()
  expect([await ui.find({ key: 'glass' }), rows.at(-1), w.toasts]).toEqual([undefined, 3, []])
  await ui.unmount()
})

const kindsIn = async (ui: Ui) => (await picturesOf(ui)).map(p => (p.isFrame ? 'frame' : 'picture')).join(' ')
test('back after a close, a card, a survey or no skin the whole picture lies over the frame, which has to load again', async ($, on) => {
  const w = world(on), out: string[] = []
  const ui = await band($, { isWorking: true })
  const rest = async () => { await w.clock.advance(5000); await ui.redraw() }
  await lay(ui); await rest(); out.push(await kindsIn(ui))
  await click(ui, 'close'); await w.clock.advance(5000); await ui.press({ key: 'open' }); out.push(await kindsIn(ui)); await rest()
  for (const props of [{ rows: [CARD, PLAN, PONY] }, { hasSurvey: true }]) {
    await ui.redraw({ ...BAND, isWorking: true, rows: ROWS, ...props } as never); await w.clock.advance(5000)
    await ui.redraw({ ...BAND, isWorking: true, rows: ROWS } as never); out.push(await kindsIn(ui)); await rest()
  }
  // Another chat chose no skin; this one hears of a skin again when it is chosen here
  w.store.skin = 'none'; await w.clock.advance(6000); await ui.redraw(); await w.clock.settle()
  expect(await ui.find({ key: 'glass' })).toBeUndefined()
  const tiles = await pane($)
  await tiles.press({ plugin: 'savvy-progress', key: 'skin-ferris' }); out.push(await kindsIn(ui))
  await tiles.unmount()
  await ui.unmount()
  expect(out).toEqual(['picture frame picture', ...Array(4).fill('picture frame picture picture')])
})


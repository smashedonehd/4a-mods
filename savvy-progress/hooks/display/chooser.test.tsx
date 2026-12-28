import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { chooser, NO_SKIN, PICTURE } from './chooser'
import { stateOf } from './facts'
import { planIn } from './look'
import { SKINS, THUMB } from './skins.mjs'
import { HARD, PAGE } from './states.mjs'
import { WORDS } from './words'
import { band, click, drawable, faceOf, GATE, MIN, nameOf, namesOf, pane, pause, PLAN, sourceOf, start, T0, wait, world } from './world'
import type { PaneUi, Ui } from './world'

type Tree = { type: string; props?: Record<string, any>; children?: (Tree | string)[] }
const all = (t: Tree | string, type: string): Tree[] => (typeof t === 'string' ? [] : [...(t.type === type ? [t] : []), ...(t.children ?? []).flatMap(c => all(c, type))])

// ---- The choice by itself

const UI = { Box: 'Box', Button: 'Button', Svg: 'Svg', Text: 'Text' }
const svgOf = (size: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 56">${' '.repeat(size - 67)}</svg>`
const many = (size: number) => Array.from({ length: 26 }, (_, i) => ({ id: `s${i}`, name: `Display number ${i}`, draw: SKINS[0]!.draw, thumb: () => svgOf(size) }))
const drawn = (skins: typeof SKINS, columns = 37, state = PAGE.now!, lang: keyof typeof WORDS = 'en') => chooser(UI, { skins, chosen: skins[1]!.id, state, columns, cell: 7.5, words: WORDS[lang], isRtl: lang === 'he', choose: () => {} }) as unknown as Tree
// The most a state can say: a trouble, and a question of 400 characters
const LOUD = { ...HARD.stuck!, ask: 'x'.repeat(400) }

test('the displays stand in a grid that fits a narrow pane and fills a wide one', () => {
  const grid = (columns: number) => {
    const tiles = all(drawn(many(PICTURE), columns), 'Button')
    const wide = Number((tiles[0]!.children![0] as Tree).props!.width)
    const across = Math.floor((columns - 1) / (wide + 1)) // each tile and its gap, the pane's own room on both sides
    // As wide as the tile lets it, and in its own proportions
    const high = ((wide * 7.5 - 10) * THUMB[1]) / THUMB[0]
    return [tiles.length, across, wide >= 13, Math.abs(all(tiles[0]!, 'Svg')[0]!.props!.height - high) <= 0.5]
  }
  expect([30, 37, 60, 100, 160].map(grid)).toEqual([2, 2, 3, 5, 8].map(across => [26, across, true, true]))
})

test('a picture of the largest size in every tile keeps inside what the app takes of a pane', () => {
  // JSON writes each quote with a character more: an eighth on top in the real pictures
  expect([drawable(drawn(many(PICTURE))), JSON.stringify(drawn(many(PICTURE))).length + (26 * PICTURE) / 8 < 262_144]).toEqual(['ok', true])
})

test('a picture that fails or is too large costs itself alone', () => {
  const skins = many(400).map((k, i) => ({ ...k, thumb: i === 3 ? () => { throw new Error('no') } : i === 4 ? () => svgOf(PICTURE + 1) : k.thumb }))
  const section = drawn(skins)
  expect([all(section, 'Button').length, all(section, 'Svg').length]).toEqual([26, 24])
})

test('every display has its name, in each language of the mod, and a small still picture in every state', () => {
  const bad: string[] = []
  for (const k of SKINS) for (const [id, s] of Object.entries({ ...PAGE, ...HARD, loud: LOUD, asked: { ...PAGE.now!, ask: LOUD.ask } })) {
    const svg = k.thumb(s)
    if (svg.length > PICTURE || !svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ') || !svg.endsWith('</svg>') || /NaN|undefined|Infinity|\[object|animat|@keyframes/.test(svg)) bad.push(`${k.id} ${id}: ${svg.length}`)
  }
  expect(bad).toEqual([])
  expect([new Set(SKINS.map(k => k.id)).size, SKINS.every(k => k.name), SKINS[0]!.id]).toEqual([SKINS.length, true, 'ferris'])
  for (const lang of ['ru', 'he'] as const) expect([lang, Object.keys(WORDS[lang].skins).sort(), new Set(Object.values(WORDS[lang].skins)).size]).toEqual([lang, SKINS.map(k => k.id).sort(), SKINS.length])
})

test('the choice speaks the language of the mod, and stands at the right in Hebrew', () => {
  const says = (lang: keyof typeof WORDS) => {
    const section = drawn([NO_SKIN as never, SKINS[0]!, SKINS.at(-1)!], 37, PAGE.now!, lang)
    return [(section.children![0] as Tree).children![0], ...all(section, 'Button').map(b => b.props!.label), section.props!.alignItems, (section.children![1] as Tree).props!.flexDirection]
  }
  expect(says('en')).toEqual(['The look of the band above the prompt.', 'No skin', 'Ferris wheel, chosen', 'Constellation', undefined, 'row'])
  expect(says('ru')).toEqual(['Вид полосы над полем ввода.', 'Без скина', 'Колесо обозрения, выбрано', 'Созвездие', undefined, 'row'])
  expect(says('he')).toEqual(['המראה של הרצועה שמעל שורת ההקלדה.', 'ללא עיצוב', 'גלגל ענק, נבחר', 'קבוצת כוכבים', 'flex-end', 'row-reverse'])
})

// ---- On the tab Skins of the Toggles pane

// The part of plugin-toggles that this mod meets: its tabs, one of them Skins while `skin` has a value, whose place it fills with what
// answers from beneath, and `togglesTab`, which opens the pane on a tab. From the marketplace it stands above this mod, and a folder of
// mods puts this one above it. An inline plugin takes nothing from outside itself, so it stands here twice
const ABOVE = { name: 'plugin-toggles', tier: 'prepend' as const, register(on: any) {
  on('state.set', { key: 'togglesTab' }, async ($: any, e: any, next: any) => { const r = await next(e); await $.state.set({ plugin: 'plugin-toggles', key: 'tab' }, { shape: 'tab-1', value: e.value }); await $.ui.open({ id: 'plugin-toggles', title: 'Toggles' }); return r })
  on('ui.render', { component: 'Pane', requestId: 'plugin-toggles' }, async ($: any, e: any, next: any) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const [{ value }, { value: skin }] = await Promise.all([$.state.get({ plugin: 'plugin-toggles', key: 'tab' }), $.state.get({ plugin: 'savvy-progress', key: 'skin' })])
    const open = value?.value ?? 'plugins', drawn = open === 'skins' ? await next(e) : undefined
    return (
      <Box flexDirection="column" gap={1} padding={1}>
        <Box gap={1}>{['plugins', 'skills', ...(skin ? ['skins'] : [])].map(t => <Button key={`tab-${t}`} label={t} variant={t === open ? 'primary' : 'secondary'} onPress={() => $.state.set({ plugin: 'plugin-toggles', key: 'tab' }, { shape: 'tab-1', value: t })} />)}</Box>
        {open === 'skins' ? <Box key="skins-slot" flexDirection="column">{drawn?.type === 'engine' ? <Text>no answer</Text> : drawn}</Box> : <Text>{`rows of ${open}`}</Text>}
      </Box>
    )
  })
} }
const BENEATH = { ...ABOVE, tier: 'append' as const }
const ORDERS = [['above this mod', ABOVE], ['beneath it', BENEATH]] as const

const rootOf = async (ui: PaneUi) => (await ui.find({ type: 'Box' })) as unknown as Tree
// Which displays the pane offers, the chosen one with its mark
const offered = async (ui: PaneUi) => (await ui.findAll({ type: 'Button' })).map(b => [String(b.key ?? b.props.key), String(b.props.label)]).filter(([key]) => key!.startsWith('skin-'))
const labels = (chosen: string) => [NO_SKIN, ...SKINS].map(k => [`skin-${k.id}`, k.id === chosen ? `${k.name}, chosen` : k.name])
const FIRST = SKINS[0]!, OTHER = SKINS.at(-1)!
const tab = (ui: PaneUi, to: string) => ui.press({ plugin: 'plugin-toggles', key: `tab-${to}` })
const choose = (ui: PaneUi, id: string) => ui.press({ plugin: 'savvy-progress', key: `skin-${id}` })
const skinsPane = async ($: Engine) => {
  const ui = await pane($)
  await tab(ui, 'skins')
  return ui
}
// Without the delays of what moves: they tell the time, and some displays move on the person's turn too
const picture = async (ui: Ui) => (await sourceOf(ui)).replace(/-[\d.]+s/g, '')

for (const [where, TOGGLES] of ORDERS) {
  test(`plugin-toggles ${where}: its tab Skins holds the choice, the other tabs stay as they are`, { plugins: [TOGGLES] }, async ($, on) => {
    world(on)
    const ui = await pane($)
    const seen = async () => {
      const [tabs, body, ...more] = (await rootOf(ui)).children as Tree[]
      return [all(tabs!, 'Button').map(b => `${b.props!.label}${b.props!.variant === 'primary' ? ' <' : ''}`), body!.children?.[0], more.length, (await offered(ui)).length]
    }
    expect(await seen()).toEqual([['plugins <', 'skills', 'skins'], 'rows of plugins', 0, 0])
    for (const to of ['skills', 'plugins']) {
      await tab(ui, 'skins')
      expect([(await seen())[0], await offered(ui), all(await rootOf(ui), 'Svg').length]).toEqual([['plugins', 'skills', 'skins <'], labels(FIRST.id), SKINS.length + 1])
      await tab(ui, to)
      expect(await seen()).toEqual([['plugins', 'skills', 'skins'].map(l => (l === to ? `${l} <` : l)), `rows of ${to}`, 0, 0])
    }
    await tab(ui, 'skins')
    await ui.unmount()
    for (const [surface, placement] of [['terminal', 'dock'], ['desktop', 'widget']] as const) {
      const other = await pane($, surface, placement)
      expect([await offered(other), all(await rootOf(other), 'Button').length]).toEqual([[], 3])
      await other.unmount()
    }
  })

  test(`plugin-toggles ${where}: one click chooses: the band changes at once, the mark moves, the store keeps it`, { plugins: [TOGGLES] }, async ($, on) => {
    const w = world(on)
    const [above, ui] = [await band($), await skinsPane($)]
    const was = await picture(above)
    await choose(ui, OTHER.id)
    expect([await picture(above) === was, w.store.skin, await offered(ui)]).toEqual([false, OTHER.id, labels(OTHER.id)])
    await choose(ui, FIRST.id)
    expect([await picture(above) === was, w.store.skin]).toEqual([true, FIRST.id])
    await above.unmount()
    await ui.unmount()
  })

  test(`plugin-toggles ${where}: when the choice fails, the pane stands without it`, { plugins: [TOGGLES] }, async ($, on) => {
    world(on, { hasUsage: false })
    const ui = await skinsPane($)
    expect([await offered(ui), all(await rootOf(ui), 'Text').map(t => t.children![0])]).toEqual([[], ['no answer']])
    await tab(ui, 'skills')
    expect(((await rootOf(ui)).children as Tree[])[1]!.children![0]).toBe('rows of skills')
    await ui.unmount()
  })

  // The desktop app keeps its old picture without a word when a pane is too large
  test(`plugin-toggles ${where}: the open tab with every tile stays inside what the app draws, in the most crowded state and at every width`, { plugins: [TOGGLES], timeoutMs: 30_000 }, async ($, on) => {
    world(on, { held: { 'cache-keeper.shared': { waiting: 12, warmUntil: 0 } } })
    on('tool.call', () => ({ result: {} }) as never)
    // The small pictures show the state of the band: a question of 400 characters, a cache that cools, an agent that is stuck
    await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', ask: 'x'.repeat(400) } as never)
    const above = await band($)
    const ui = await skinsPane($)
    for (const columns of [30, 37, 160]) {
      await ui.redraw({ title: 'Toggles', isFocused: false, bodyColumns: columns, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as never)
      const root = await rootOf(ui)
      expect([columns, all(root, 'Svg').length, drawable(root)]).toEqual([columns, SKINS.length + 1, 'ok'])
    }
    await above.unmount()
    await ui.unmount()
  })
}

test('after a start with nothing chosen the tab is there, with No skin marked, and a choice puts the display above the prompt', { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on, { skin: null })
  on('ui.render', { component: 'AbovePromptList' }, ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>as it was</Text> })
  const [above, ui] = [await band($), await pane($)]
  const tabs = async () => all(await rootOf(ui), 'Button').map(b => b.props!.label)
  expect(await tabs()).toEqual(['plugins', 'skills'])
  await start($)
  expect(await tabs()).toEqual(['plugins', 'skills', 'skins'])
  await tab(ui, 'skins')
  expect([await offered(ui), await above.find({ type: 'Svg' }), w.store.skin]).toEqual([labels('none'), undefined, undefined])
  await choose(ui, FIRST.id)
  const was = await picture(above)
  expect([was.length > 1000, w.store.skin]).toEqual([true, FIRST.id])
  // And back
  await choose(ui, 'none')
  expect([await above.find({ type: 'Svg' }), (await above.find({ type: 'Text' }))?.children, w.store.skin, await offered(ui)]).toEqual([undefined, ['as it was'], 'none', labels('none')])
  await w.clock.advance(6000)
  await above.redraw()
  await w.clock.settle()
  expect([await above.find({ type: 'Svg' }), await offered(ui)]).toEqual([undefined, labels('none')])
  await choose(ui, FIRST.id)
  expect(await picture(above) === was).toBe(true)
  await above.unmount()
  await ui.unmount()
})

test('a click draws the band again and not the pane, whichever tab is open, also when its write is refused', { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on), read: string[] = []
  let deny = false
  w.onRead = e => read.push(e.key)
  on('state.set', { plugin: 'savvy-progress', key: 'bell' }, (_$, e, next) => (deny ? { deny: 'no' } as never : next(e)))
  const [above, ui] = [await band($), await pane($)]
  for (const [open, key, face] of [['plugins', 'cache', 'cache'], ['skins', 'back', 'main'], ['skins', 'cache', 'cache']] as const) {
    await tab(ui, open)
    read.length = 0
    await click(above, key)
    expect([open, await faceOf(above), read.includes('bell'), read.includes('tab')]).toEqual([open, face, true, false])
  }
  deny = true
  await click(above, 'back')
  expect(await faceOf(above)).toBe('main')
  await above.unmount()
  await ui.unmount()
})

for (const late of ['bell', 'skin']) test(`two choices one after the other, while another mod answers the read of ${late} late: the mark moves with both`, { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on)
  // Once this copy of the mod knows the question, the band does not read it, and no write of it draws the band
  on('tool.call', () => ({ result: {} }) as never)
  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', ask: 'Which colour?' } as never)
  w.onRead = e => (e.key === late ? wait(30) : undefined)
  const [above, ui] = [await band($), await skinsPane($)]
  await wait(100)
  for (const id of [OTHER.id, FIRST.id]) {
    await choose(ui, id)
    await w.clock.settle()
    await wait(250)
    expect([await offered(ui), (await namesOf(above)).some(n => n.endsWith(`-${OTHER.id}`))]).toEqual([labels(id), id === OTHER.id])
  }
  await above.unmount()
  await ui.unmount()
})

test('the open tab has its small pictures as high as they are wide for, also when the band tells the size of a cell after it, and then rests', { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on), read: string[] = []
  w.onRead = e => read.push(e.key)
  const ui = await skinsPane($), above = await band($, { isWorking: true })
  // The first reading of the store tells the choice, which draws the tab as well
  await w.clock.settle()
  const highs = async () => [...new Set(all(await rootOf(ui), 'Svg').map(s => Number(s.props!.height)))]
  const at = (cell: number) => [Math.round(((17 * cell - 10) * THUMB[1]) / THUMB[0])]
  expect(await highs()).toEqual(at(7.56))
  // Larger letters in the app
  await above.resize({ in: 'ruler', columns: 225, rows: 9 })
  await w.clock.settle()
  expect(await highs()).toEqual(at(12))
  read.length = 0
  // A new frame loses its cover, and another figure comes
  await w.clock.advance(5000)
  await above.redraw()
  expect([read.includes('bell'), read.includes('tab')]).toEqual([true, false])
  await above.unmount()
  await ui.unmount()
})

test('a choice in the pane while no band is drawn: the band comes back with the figures of that time, not with the last ones', { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on)
  await (await band($)).unmount()
  const ui = await skinsPane($)
  await choose(ui, OTHER.id)
  let go = () => {}
  w.hold = new Promise<void>(done => { go = done })
  const again = band($)
  expect(await Promise.race([again.then(() => 'drawn'), wait(400).then(() => 'waits for the figures')])).toBe('waits for the figures')
  go()
  await (await again).unmount()
  await ui.unmount()
})

test('a choice that cannot be kept changes nothing and says so', { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on, { isStoreFull: true })
  const ui = await skinsPane($)
  await choose(ui, OTHER.id)
  expect([await offered(ui), w.toasts.length, w.toasts[0]!.startsWith('The display was not changed: ')]).toEqual([labels(FIRST.id), 1, true])
  await ui.unmount()
})

test('a chat starts with the choice and takes one made elsewhere with its next reading; an id nobody knows is no skin', { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on, { skin: OTHER.id })
  const [above, ui] = [await band($), await skinsPane($)]
  expect(await offered(ui)).toEqual(labels(OTHER.id))
  const other = await picture(above)
  const reread = async () => { await w.clock.advance(6000); await above.redraw(); await w.clock.settle() }
  for (const id of [FIRST.id, OTHER.id]) {
    w.store.skin = id
    await reread()
    expect([await picture(above) === other, await offered(ui)]).toEqual([id === OTHER.id, labels(id)])
  }
  w.store.skin = 'gone'
  await reread()
  expect([await above.find({ key: 'glass' }), await offered(ui)]).toEqual([undefined, labels('none')])
  await above.unmount()
  await ui.unmount()
})

test('a reading that began before a choice does not take it back', { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on)
  const [above, ui] = [await band($), await skinsPane($)]
  let go = () => {}
  w.slowStore = new Promise<void>(done => { go = done })
  await w.clock.advance(6000)
  await above.redraw()
  await w.clock.advance(1)
  await choose(ui, OTHER.id)
  go()
  await w.clock.settle()
  expect(await offered(ui)).toEqual(labels(OTHER.id))
  await above.unmount()
  await ui.unmount()
})

// ---- The settings button

const LOOK = 2000 // ms after a press: by then it is known whether the pane was drawn
const BEHIND = 'The skins are open in the side panel: click its tab Toggles'

for (const k of SKINS) test(`${k.name}: the settings button of the bar, large and compact, opens the pane on Skins in a running turn, and no command is sent`, { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on, { skin: k.id })
  const above = await band($, { isWorking: true })
  const ui = await pane($)
  expect(await offered(ui)).toEqual([])
  for (const press of ['settings', 'size', 'settings']) {
    expect([k.id, await nameOf(above, press)]).toEqual([k.id, `z-main-${press}${k === FIRST ? '' : `-${k.id}`}`])
    await click(above, press)
    // Long enough to be told that the pane is behind, which it is not
    await w.clock.advance(LOOK)
  }
  expect([w.opened, w.ran, w.toasts, w.store.compact, await offered(ui)]).toEqual([['plugin-toggles', 'plugin-toggles'], [], [], true, labels(k.id)])
  await above.unmount()
  await ui.unmount()
})

for (const [where, TOGGLES] of ORDERS) test(`the settings button, plugin-toggles ${where}: a toast tells where the pane is when nothing draws it, once for two quick presses, and never when it is drawn`, { plugins: [TOGGLES], timeoutMs: 20_000 }, async ($, on) => {
  const w = world(on)
  const above = await band($)
  const press = async () => { await click(above, 'settings'); await w.clock.settle() }
  await press()
  await w.clock.advance(1000)
  await pause()
  await press()
  expect([w.opened.length, w.toasts]).toEqual([2, []])
  await w.clock.advance(LOOK)
  expect(w.toasts).toEqual([BEHIND])
  await pause()
  // A pane that was closed is drawn for the first time a moment later
  await press()
  await w.clock.advance(1000)
  const ui = await pane($)
  await w.clock.advance(LOOK)
  await pause()
  // On screen before the press
  await press()
  await w.clock.advance(LOOK)
  expect([w.opened.length, w.toasts]).toEqual([4, [BEHIND]])
  await ui.unmount()
  await pause()
  await press()
  await w.clock.advance(LOOK)
  expect(w.toasts).toEqual([BEHIND, BEHIND])
  await above.unmount()
})

test('a drawing of the pane that began before the press and ends after it does not hide that the pane is behind', { plugins: [ABOVE] }, async ($, on) => {
  const w = world(on)
  let hold: Promise<void> | undefined
  let held = 0
  // The second read of the choice is that of this mod's part of the pane: plugin-toggles, above it, has done its own by then
  w.onRead = async e => {
    if (e.key === 'skin' && hold && ++held === 2) await hold
  }
  const above = await band($)
  const ui = await skinsPane($)
  let go = () => {}
  hold = new Promise<void>(done => { go = done })
  const drawing = ui.redraw().catch(() => {})
  await wait(80)
  const gone = ui.unmount()
  hold = undefined
  await click(above, 'settings')
  go()
  await Promise.all([drawing, gone])
  await w.clock.advance(LOOK)
  expect([held, w.opened, w.toasts]).toEqual([2, ['plugin-toggles'], [BEHIND]])
  await above.unmount()
})

test('a click meant for the last picture does nothing in the next one', { plugins: [ABOVE, GATE] }, async ($, on) => {
  const w = world(on)
  const [above, ui] = [await band($), await skinsPane($)]
  // Chosen, and the band not drawn yet
  let go = () => {}
  w.stop = new Promise<void>(done => { go = done })
  const both = [choose(ui, OTHER.id)] as Promise<unknown>[]
  await wait(80)
  for (const type of ['down', 'up'] as const) {
    both.push(above.pointer({ in: 'z-main-cache', x: 1, y: 0, type, button: 'left' }))
    await wait(40)
  }
  go()
  await Promise.all(both)
  const names = await namesOf(above)
  expect([names.length > 4, names.every(n => n.endsWith(`-${OTHER.id}`)), names.includes(`z-main-cache-${OTHER.id}`)]).toEqual([true, true, true])
  await above.unmount()
  await ui.unmount()
})

const picturesIn = async (ui: PaneUi) => all(await rootOf(ui), 'Svg').map(s => String(s.props!.source))

test('a pane opened before the band shows the stored choice', { plugins: [ABOVE] }, async ($, on) => {
  world(on, { skin: OTHER.id })
  const ui = await skinsPane($)
  expect(await offered(ui)).toEqual(labels(OTHER.id))
  await ui.unmount()
})

test('the small pictures show what the band shows', { plugins: [ABOVE] }, async ($, on) => {
  world(on)
  for (const isWorking of [true, false]) {
    const [above, ui] = [await band($, { isWorking }), await skinsPane($)]
    const state = stateOf({ usage: { context: { tokens: 140_000, window: 1e6 }, rateLimits: [], promptCache: { isWarm: true, expiresAt: T0 + 47 * MIN, ttl: '1h' } } as never, now: T0, offerAt: 250_000, isWorking, ask: '', plan: planIn([PLAN]), agents: { row: null, runs: [] } })
    expect((await picturesIn(ui)).slice(1).map((svg, i) => svg === SKINS[i]!.thumb(state))).toEqual(SKINS.map(() => true))
    await above.unmount()
    await ui.unmount()
  }
})

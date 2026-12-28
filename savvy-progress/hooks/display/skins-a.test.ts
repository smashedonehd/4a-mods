import { expect, test } from 'claude-code/testing'

import type { State } from './facts'
import { bodyOf, checkSkins, LONG, movesOf, SET, STATES } from './skins.checks'
import { SKINS, skinOf } from './skins.mjs'
import type { Draw, Settings } from './skins.mjs'
import { HARD, PAGE } from './states.mjs'

checkSkins(0, 8)

test('numbers: a figure that goes on by one, a narrow 1 in it or not, leaves the frame alone', () => {
  const { draw } = SKINS.find(k => k.id === 'numbers')!, seen: Record<string, number> = {}
  for (const [name, state] of Object.entries({ work: PAGE.work!, plain: HARD.plain!, long: HARD.long! })) for (const w of [440, 744, 1100])
    seen[`${name} ${w}`] = new Set(Array.from({ length: 20 }, (_, i) => draw({ ...state, context: { ...state.context, value: `${110 + i}k` } }, w, { clock: 0 }).parts()!.frame)).size
  expect(Object.entries(seen).filter(([, frames]) => frames > 1)).toEqual([])
})

test('a pulse goes on without a pause while the work does; outside of it, it goes once and rests for the rest of 8 or 16 seconds, on the stage of 32', () => {
  const pulse = (id: string, name: string, s: State) => { const m = movesOf(skinOf(id).draw(s, 744, { set: SET }).svg).find(m => m.name === name)!; return [m.s, m.rests] }
  expect([pulse('cockpit', 'dn', PAGE.work!), pulse('cockpit', 'dn', HARD.busy!), pulse('hero', 'dg', PAGE.need!)]).toEqual([[3, 0], [16, 13], [8, 6]])
  expect([pulse('stage', 'dn', PAGE.work!), pulse('stage', 'dn', HARD.busy!)]).toEqual([[3, 0], [32, 29]])
  // What blinks rests too: the mark of the step at work on the lcd, and the sparks of the wheel, which go for 2.2 s
  expect([pulse('lcd', 'db', PAGE.work!)[0], pulse('lcd', 'db', HARD.busy!)[0], pulse('ferris', 'ds', PAGE.need!)[0]]).toEqual([2, 8, 8])
  const sparks = /@keyframes ds\{(.*?)\}\}/.exec(skinOf('ferris').draw(PAGE.need!, 744, { set: SET }).svg)![1]!
  expect([...sparks.matchAll(/([\d.]+)%/g)].map(m => Math.round(Number(m[1]) * 80) / 1000)).toEqual([0, 0.836, 0.924, 1.012, 1.54, 1.628, 1.848, 2.2, 8])
})

test('three pictures only where much moves: at work, and what runs on while the app waits', () => {
  const three = (s: State, low = false) => SKINS.filter(k => k.draw(s, 744, { set: SET, low }).parts()).map(k => k.id).sort()
  // The flaps turn for a second in six
  expect(three(PAGE.work!)).toEqual(SKINS.map(k => k.id).filter(id => id !== 'flaps').sort())
  // Two blinks and one tick of a hand in the time of eight images
  expect(three(PAGE.work!, true)).toEqual(SKINS.map(k => k.id).filter(id => !['flaps', 'lcd', 'chessClock'].includes(id)).sort())
  expect([three(PAGE.need!), three(PAGE.now!), three(PAGE.done!)]).toEqual([['hourglass', 'tide'], ['hourglass'], []])
})

test('the one picture of a chat that waits holds everything that moves', LONG, () => {
  const bad: string[] = []
  for (const { id, draw } of SKINS) for (const [state, s] of STATES) for (const low of [false, true]) {
    const { svg, parts } = draw(s, 744, { set: SET, low })
    if (parts() || !movesOf(svg).length) continue
    // A rule for each movement and something drawn that wears it, and the next drawing goes on from there
    for (const { name } of movesOf(svg)) if (!new RegExp(`\\.${name}\\b[^{}]*\\{animation:${name} `).test(svg) || !new RegExp(` class="${name}[" ]`).test(bodyOf(svg))) bad.push(`${id} ${state}: ${name} moves nothing`)
    if (movesOf(draw(s, 744, { set: SET, low, clock: 40_375 }).svg).every((m, i) => m.delay === movesOf(svg)[i]!.delay)) bad.push(`${id} ${state}: it begins anew`)
  }
  expect(bad).toEqual([])
})

// Measured at every size of letter, a question of 2,000 characters took seconds
test('of a long question the main face measures the beginning alone, and the face of the question has all of it', () => {
  const [begins, ends] = [`${'Shall the list stay under the display? '.repeat(12)}`, ['One. '.repeat(300), 'Two. '.repeat(300)]]
  for (const id of ['ferris', 'hero', 'flaps']) for (const low of [false, true]) {
    const { draw } = skinOf(id), of = (ask: string) => draw({ ...PAGE.now!, ask }, 744, { set: SET, low }).svg
    expect([id, low, of(begins + ends[0]) === of(begins + ends[1])]).toEqual([id, low, true])
  }
  const whole = quick(PAGE.now!, 744, { face: 'ask', set: { ...SET, question: `${begins}${ends[0]}end` } })
  expect([whole.svg.includes('…'), / ?end<\/text>/.test(whole.svg), whole.zones.find(z => z.key === 'back')!.y < 40]).toEqual([false, true, true])
})

test('the registry: each id once, the wheel first, and for an id nobody knows', () => {
  expect(new Set(SKINS.map(k => k.id)).size).toBe(SKINS.length)
  expect([SKINS[0]!.id, skinOf('nothing').id, skinOf(undefined).id, skinOf(SKINS.at(-1)!.id).id]).toEqual(['ferris', 'ferris', 'ferris', SKINS.at(-1)!.id])
})

// ---- The bar, which is the same in every skin

const barOf = (draw: Draw, w: number, set: Settings, low: boolean) => draw(PAGE.work!, w, { set, low }).zones.slice(1, 10)
// The quickest to draw: that the bar stands in the same place in all is asked of each skin above
const quick = skinOf('wayfinding').draw

test('the bar stands on one line from 704 px up and on two below, with the longest words too', () => {
  const lines = (w: number, set: Settings, low: boolean) => new Set(barOf(SKINS[0]!.draw, w, set, low).map(z => z.y)).size
  const sets = [SET, { ...SET, until: '', auto: false }, { ...SET, auto: false, offer: '600k' }, { ...SET, until: undefined, auto: undefined }]
  for (const low of [false, true]) for (const set of sets) expect([704, 744, 1100, 440, 600].map(w => lines(w, set, low))).toEqual([1, 1, 1, 2, 2])
})

test('at every width the bar is as high whatever is set, on two lines at most and its buttons apart', LONG, () => {
  const sets = [SET, { ...SET, until: '' }, { ...SET, auto: false }, { ...SET, until: '', offer: 'off' }, { ...SET, auto: false, offer: '600k', cli: false }, { ...SET, until: undefined, auto: undefined }]
  const bad: string[] = []
  for (const low of [false, true]) for (let w = 440; w <= 1100; w += 5) {
    // Of another height, the picture would jump at a click on the bar
    const all = sets.map(set => quick(PAGE.empty!, w, { set, low })), highs = all.map(p => p.high)
    if (new Set(highs).size > 1) bad.push(`${w}${low ? ' compact' : ''}: ${highs.join()} high`)
    for (const { zones } of all) {
      const bar = zones.slice(1, 10)
      if (new Set(bar.map(z => z.y)).size > 2) bad.push(`${w}${low ? ' compact' : ''}: more than two lines`)
      bar.forEach((a, i) => { for (const b of bar.slice(i + 1)) if (a.y === b.y && a.x < b.x + b.w && b.x < a.x + a.w) bad.push(`${w}${low ? ' compact' : ''}: ${a.key} lies over ${b.key}`) })
    }
  }
  expect(bad).toEqual([])
})

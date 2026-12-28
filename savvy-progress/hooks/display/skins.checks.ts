import { expect, test } from 'claude-code/testing'

import type { State } from './facts'
import { SKINS, THUMB } from './skins.mjs'
import type { Draw, Face, Settings, Skin } from './skins.mjs'
import { HARD, PAGE } from './states.mjs'

// What holds for the drawing of every skin: a new one is tested as soon as it stands in the registry. The skins are shared out among
// `skins-a.test.ts` to `skins-c.test.ts`, as one file with all of them runs for minutes

export const SET: Settings = { options: ['off', '150k', '200k', '250k', '300k', '400k', '500k', '600k'], offer: '250k', auto: true, until: '23:45', hours: 4, cli: true, rows: false, question: HARD.asking!.ask! }
const OTHER: Settings = { ...SET, offer: 'off', auto: false, until: '', cli: false, rows: true, question: `${SET.question} `.repeat(2) + 'x'.repeat(200) }
// Nobody tells how keep warm and auto stand
const UNTOLD: Settings = { ...SET, auto: undefined, until: undefined }
const SETS = [SET, OTHER, UNTOLD]
const FACE_ZONES: Record<string, string[]> = {
  handoff: ['back', ...SET.options.map(o => `offer:${o}`)],
  cache: ['back', 'warm:1', 'warm:2', 'warm:4', 'warm:8', 'warm:off'],
  more: ['back', 'plan', 'agents', 'rows'],
  ask: ['back'],
}
// The bar is on every face
const BAR = ({ auto, until }: Settings) => [until ? 'keep:off' : 'keep:4', 'offerAt', `auto:${auto ? 'off' : 'on'}`, 'handoff', 'cliAgents', 'cli', 'size', 'settings', 'close']
const FORMS: { face: Face; low?: boolean }[] = [{ face: 'main' }, { face: 'main', low: true }, { face: 'handoff' }, { face: 'cache' }, { face: 'more' }, { face: 'ask' }]
const nameOf = (o: { face: Face; low?: boolean }) => (o.low ? 'compact' : o.face)
const NO_PLAN = { value: '0', p: 0, steps: 0, note: '' }
export const STATES = Object.entries({ ...PAGE, ...HARD })
// Three figures in trouble at once, the same under a trouble of its own that waits for the person, and that with an agent's name of 60 characters
const THREE: State = { ...HARD.long!, cache: { ...HARD.long!.cache, value: '3m', p: 0.05 } }
// Two and three warnings that go by their longer names
const near = (s: State): State => ({ ...s, context: { ...s.context, value: '14k', p: 14 / 250 }, week: { ...s.week, value: '92%', p: 0.92 } })
const TWO_NEAR = near(HARD.long!), NEAR = near(THREE)
// One warning beside a wide figure, and two under a trouble with a question whose first word just fits or is too long
const ONE: State = { ...HARD.long!, context: PAGE.work!.context, week: { ...HARD.long!.week!, value: '92%', p: 0.92 } }
const ASKED = ['Smazat nepoužívané obrázky?', 'Nejproblematičtější obrázky smazat?'].map((ask): State => ({ ...HARD.long!, ask, alert: HARD.stuck!.alert! }))
const BOTH: State = { ...THREE, ask: HARD.asking!.ask!, alert: HARD.stuck!.alert! }
const NAMED: State = { ...HARD.stuck!, ask: HARD.asking!.ask!, alert: { say: 'Zkontrolovat vyhledávání a opravit nadpisy v malém okně ihned is quiet for 14 min', sub: 'it may be stuck' } }
const planned = (s: State, done: number, n: number, value = `${done}/${n}`): State => ({ ...s, plan: { ...s.plan, value, p: done / n, steps: n } })
// Plans with more steps than there is room for marks
const MANY = [[6, 12], [30, 60], [50, 100], [399, 400]].map(([done, n]): [string, State] => [`${done} of ${n} steps`, planned(PAGE.work!, done!, n!)])
const ALL = STATES.flatMap(([id, s]): [string, State][] => [[id, s], [`${id} without a plan`, { ...s, plan: NO_PLAN }]])
const wheel = SKINS[0]!.draw
// Of the wheel only the height and the bar are asked for, and they are the same in every state
const seen = new Map<string, Pick<ReturnType<Draw>, 'high' | 'zones'>>()
const wheelAt = (w: number, o: { face: Face; low?: boolean }, set: Settings) => {
  const key = `${nameOf(o)} ${w} ${SETS.indexOf(set)}`
  if (!seen.has(key)) seen.set(key, wheel(PAGE.now!, w, { ...o, set }))
  return seen.get(key)!
}
export const LONG = { timeoutMs: 120_000 }

// A valid picture that the app takes: one svg of its size, nothing undefined in it, every name it uses there, and no filter
const faultOf = (svg: string, w: number, high: number, most: number) => {
  const hit = /NaN|undefined|Infinity|\[object|<filter|<script|<image|<foreignObject|<animate/.exec(svg)?.[0]
  if (hit) return hit
  if (!svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${high}"`) || !svg.endsWith('</svg>')) return `no picture of ${w} by ${high}`
  if (svg.length > most) return `${svg.length} characters`
  const less = / (?:width|height|rx|ry|r)="-[^"]*"/.exec(svg)?.[0]
  if (less) return `less than nothing:${less}`
  const lost = [...svg.matchAll(/url\(#(\w+)\)|href="#(\w+)"/g)].map(m => m[1] ?? m[2]).find(n => !svg.includes(`id="${n}"`))
  return lost && `no ${lost}`
}

const shapes = ({ id, draw }: Skin) => test(`${id}: at every width and in every state a valid picture, as high as the wheel's, its zones inside it and apart`, LONG, () => {
  const bad: string[] = []
  const look = (o: (typeof FORMS)[number], w: number, state: string, s: State, set: Settings) => {
    const { svg, high, zones } = draw(s, w, { ...o, set, clock: 1.7e12 }), same = wheelAt(w, o, set)
    const fault = (t: string | undefined) => { if (t) bad.push(`${nameOf(o)} ${w} ${state}: ${t}`) }
    fault(faultOf(svg, w, high, 131_072))
    // A face or a skin of another height would move the picture under the pointer
    if (o.face !== 'ask' && high !== same.high) fault(`${high} high, the wheel ${same.high}`)
    if (o.face === 'ask' && svg.includes('…')) fault('the question is cut')
    if (o.face === 'handoff' && !/(by itself|starts no handoff|offers the handoff)<\/text>/.test(svg.replaceAll('\u00a0', ' '))) fault('what is said of auto is cut')
    const small = [...svg.matchAll(/font-size="([\d.]+)"/g)].map(m => Number(m[1])).find(n => n < (o.low ? 12.5 : 13))
    if (small) fault(`letters of ${small} px`)
    const keys = zones.map(z => z.key)
    if (keys.slice(0, 10).join() !== ['wheel', ...BAR(set)].join()) fault(keys.join())
    if (o.face !== 'ask' && JSON.stringify(zones.slice(1, 10)) !== JSON.stringify(same.zones.slice(1, 10))) fault('the bar stands elsewhere')
    if (o.face !== 'main' && keys.slice(10).join() !== FACE_ZONES[o.face]!.filter(k => set.until || k !== 'warm:off').join()) fault(keys.join())
    if (o.face === 'main' && !keys.slice(10).every(k => ['ask', 'plan', 'agents', 'cache', 'context'].includes(k))) fault(keys.join())
    zones.forEach((a, k) => {
      if (a.x < 0 || a.y < 0 || a.x + a.w > w || a.y + a.h > high || a.h < 26 || a.w < 26) fault(`${a.key} is out or small: ${JSON.stringify(a)}`)
      for (const b of zones.slice(k + 1)) if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) fault(`${a.key} lies over ${b.key}`)
    })
  }
  for (const o of FORMS) for (const w of [440, 600, 744, 1100]) ALL.forEach(([state, s], i) => look(o, w, state, s, SETS[(i + w) % 3]!))
  // Where a sweep over every tenth pixel found places over each other or too small letters
  for (const o of FORMS.slice(0, 2)) for (const w of [440, 450, 460, 500, 520, 560, 600]) for (const [state, s] of [['three', THREE], ['near', NEAR], ['both', BOTH], ['named', NAMED]] as const) look(o, w, state, s, SET)
  for (const o of FORMS) for (const w of o.face === 'main' ? [440, 744] : [744]) for (const [state, s] of MANY) look(o, w, state, s, SET)
  expect(bad).toEqual([])
})

const opens = ({ id, draw }: Skin) => test(`${id}: the main face opens what is there, a question, a plan and agents only when there are any`, LONG, () => {
  for (const low of [false, true]) for (const w of [600, 744, 1100]) {
    const keys = (s: State) => draw(s, w, { set: SET, low }).zones.slice(10).map(z => z.key).sort()
    // Between 540 and 700 px the compact form leaves out what is needed least
    const isTight = low && w < 744
    expect([w, low, keys(PAGE.now!)]).toEqual([w, low, isTight ? expect.arrayContaining(['ask', 'plan', 'cache']) : ['ask', 'cache', 'context', 'plan']])
    expect(keys(PAGE.work!)).toEqual(isTight ? expect.arrayContaining(['agents', 'plan']) : ['agents', 'cache', 'context', 'plan'])
    expect(keys(PAGE.empty!)).toEqual(['cache', 'context'])
    expect(keys(PAGE.done!)).toEqual(['cache', 'context', 'plan'])
  }
})

const told = ({ id, draw }: Skin) => test(`${id}: at no width the minutes of what is wrong are cut or a figure in trouble is left out`, LONG, () => {
  const bad: string[] = []
  // Letters drawn as shapes carry their text in an aria-label of their group
  const says = (svg: string, t: string) => new RegExp(`${t.replaceAll(' ', '(?:\\s|&#160;)')}[^<",]*[<"]`, 'i').test(svg)
  for (let w = 440; w <= 1100; w += 20) for (const low of [false, true]) {
    const at = `${w}${low ? ' compact' : ''}`
    const { svg } = draw(HARD.stuck!, w, { set: SET, low })
    if (!says(svg, '14 min')) bad.push(`${at}: the minutes`)
    // Where there is no room for both, it is the cache that goes. At 440 px the board has none for the longer name at all
    if (w > 440 && says(svg, 'Cache') && !says(svg, 'To handoff')) bad.push(`${at}: Cache in place of To handoff`)
    if ([440, 460, 520, 540, 640, 780].includes(w) && !says(draw(NAMED, w, { set: SET, low }).svg, '14 min')) bad.push(`${at}: the minutes under a long name`)
    if (!says(draw(PAGE.need!, w, { set: SET, low }).svg, 'Handoff soon')) bad.push(`${at}: Handoff soon`)
    // The compact form has room for two tags
    const loud = draw(low ? HARD.long! : THREE, w, { set: SET, low }).svg
    for (const t of [...(low ? [] : ['Cache cools']), 'Handoff now', 'Week used up']) if (!says(loud, t)) bad.push(`${at}: ${t}`)
    if (!low) for (const [s, names] of [[TWO_NEAR, ['Handoff soon', 'Week nearly out']], [NEAR, ['Cache cools', 'Handoff soon', 'Week nearly out']], [{ ...NEAR, plan: NO_PLAN }, ['Cache cools', 'Handoff soon', 'Week nearly out']]] as const) {
      const { svg } = draw(s, w, { set: SET })
      for (const t of names) if (!says(svg, t)) bad.push(`${at}, ${names.length} warnings${s.plan.steps ? '' : ', no plan'}: ${t}`)
    }
    if (low && !says(draw(ONE, w, { set: SET, low }).svg, 'Week nearly out')) bad.push(`${at}: Week nearly out`)
    if (low && ASKED.some(s => !says(draw(s, w, { set: SET, low }).svg, 'Your turn:'))) bad.push(`${at}: Your turn, cut without its question`)
  }
  expect(bad).toEqual([])
})

// With hundreds of steps a mark stands for several of them; up to 100 these have one for each
const EACH = /^(stage|lighthouse|constellation|pinball|radio|ferris|neon|hourglass|metro)$/
const long = ({ id, draw }: Skin) => test(`${id}: of a plan of hundreds of steps the last one looks last, more steps leave no more marks, and the words count every one`, LONG, () => {
  const bad: string[] = []
  for (const low of [false, true]) for (const w of [440, 744, 1100]) {
    const fault = (t: string) => bad.push(`${w}${low ? ' compact' : ''}: ${t}`)
    const at = (...a: Parameters<typeof planned>) => draw(planned(...a), w, { set: SET, low, clock: 1.7e12 }).svg
    // On the person's turn, and with a figure of its own, nothing but the marks tells one plan from another
    const marks = (done: number, n: number) => at(PAGE.now!, done, n, '1/1'), isAtWork = (done: number, n: number) => at(PAGE.work!, done, n).includes(' class="dn"')
    if (marks(9, 10) !== marks(10, 10) && marks(399, 400) === marks(400, 400)) fault('the last step looks done')
    // Where the stained glass has fewer leaves than the plan has steps, its last leaf stands for the last two
    for (const [done, n] of [[399, 400], [23, 25]] as const) if (isAtWork(9, 10) !== isAtWork(done, n)) fault(`nothing looks at work at ${done} of ${n}`)
    if (EACH.test(id) && w === 1100 && !low && marks(0, 100) === marks(1, 100)) fault('no mark for each of 100 steps')
    if (marks(0, 101) !== marks(2, 101)) fault('more than 50 marks for 101 steps')
    if (marks(399, 400) !== marks(999, 1000)) fault('more steps, more marks')
    // What is drawn, letters drawn as shapes too, but not the label of the whole
    const seen = [...at(PAGE.work!, 399, 400).replace(/^<svg[^>]*>/, '').matchAll(/ aria-label="([^"]*)"|>([^<]+)</g)].map(m => m[1] ?? m[2]).join('').replaceAll('\u00a0', ' ')
    if (!/task 400 of 400|399\/400/i.test(seen) || /(of |\/)(50|100)\b/.test(seen)) fault('the words count other steps')
  }
  expect(bad).toEqual([])
})

// The words of a picture and where they stand, by the end they hang on; an arrow behind them does not count
const wordsIn = (svg: string) => {
  const out: { t: string; x: number; y: number; anchor?: string }[] = [], groups = [[0, 0, 1, 1]]
  for (const [, close, tag, attrs = '', inner = ''] of svg.replace(/<(defs|style)>.*?<\/\1>/g, '').matchAll(/<(\/?)(g|text)\b([^>]*)>([^<]*)/g)) {
    if (close) { if (tag === 'g') groups.pop(); continue }
    let [x, y, kx, ky] = groups.at(-1) as [number, number, number, number]
    for (const [, how, v] of attrs.matchAll(/(translate|scale)\(([^)]*)\)/g)) {
      const [a, b] = v!.split(/[ ,]+/).map(Number) as [number, number?]
      if (how === 'translate') [x, y] = [x + a * kx, y + (b ?? 0) * ky]
      else [kx, ky] = [kx * a, ky * (b ?? a)]
    }
    const at = (name: string) => Number(new RegExp(` ${name}="([^"]*)"`).exec(attrs)?.[1] ?? 0)
    if (tag === 'g') groups.push([x, y, kx, ky])
    else out.push({ t: inner.replace(/ ›$/, ''), x: x + at('x') * kx, y: y + at('y') * ky, anchor: / text-anchor="(\w+)"/.exec(attrs)?.[1] })
  }
  return out
}
// These light their letters as shapes
const isShaped = (id: string, key: string) => key === 'settings' || (id === 'board' && !/:/.test(key)) || (id === 'flaps' && key === 'ask')

const lights = ({ id, draw }: Skin) => test(`${id}: the light of every zone is a valid picture in which nothing moves, its words stand where the picture has them and in the zone, and it leaves the drawing as it was`, LONG, () => {
  const bad: string[] = []
  for (const o of FORMS) for (const w of [440, 600, 744]) for (const [state, s] of STATES) {
    const p = draw(s, w, { ...o, set: SET }), there = wordsIn(p.svg)
    for (const z of p.zones) {
      const svg = p.light(z.key)
      const fault = faultOf(svg, w, p.high, 5_000) ?? (/animat|@keyframes|<use/.test(svg) ? 'it moves' : !/<(text|rect|circle|path)/.test(svg) ? 'it is empty' : undefined)
      if (fault) bad.push(`${nameOf(o)} ${w} ${state} ${z.key}: ${fault}`)
      if (z.key === 'wheel') continue // its light says what a click does
      const lit = wordsIn(svg).filter(l => l.t !== '›')
      if (!lit.length && !isShaped(id, z.key)) bad.push(`${nameOf(o)} ${w} ${state} ${z.key}: no word is lit`)
      for (const l of lit) {
        // The tag of a trouble hangs on another end in the light
        if (!there.some(t => t.t === l.t && Math.abs(t.y - l.y) < 1 && (t.anchor !== l.anchor || Math.abs(t.x - l.x) < 1))) bad.push(`${nameOf(o)} ${w} ${state} ${z.key}: "${l.t}" stands elsewhere`)
        if (l.x < z.x - 1 || l.x > z.x + z.w + 1 || l.y < z.y || l.y > z.y + z.h + 1) bad.push(`${nameOf(o)} ${w} ${state} ${z.key}: "${l.t}" is out of the zone`)
      }
    }
    if (draw(s, w, { ...o, set: SET }).svg !== p.svg) bad.push(`${nameOf(o)} ${w} ${state}: the drawing changed`)
  }
  expect(bad).toEqual([])
})

// ---- What moves, apart from what stands still

const PARTS = ['under', 'frame', 'over'] as const
export const bodyOf = (svg: string) => svg.slice(svg.indexOf('</style>') + 8, -6)
// The groups that are open at the end of a piece of a drawing
const openAt = (t: string) => { const open: string[] = []; for (const [tag, close, self] of t.matchAll(/<(\/?)g\b[^>]*?(\/?)>/g)) { if (close) open.pop(); else if (!self) open.push(tag) } return open }
// A figure that is itself what moves, as a needle or sand, and words the scene makes room for
const IN_FRAME: Record<string, RegExp> = { cockpit: /^(cache|context)/, hourglass: /^cache/, flaps: /^note/, daylight: /^note/, radio: /^note/, constellation: /^note/ }
const other = (v: string) => v.replace(/[2-7]/, d => String(Number(d) === 7 ? 6 : Number(d) + 1))
const CHANGES: [string, (s: State) => State | undefined][] = [
  ...(['cache', 'context', 'week', 'fable', 'agents'] as const).map((k): [string, (s: State) => State | undefined] => [k, s => (s[k] ? { ...s, [k]: { ...s[k]!, value: other(s[k]!.value) } } : undefined)]),
  ['chats', s => (s.chats ? { ...s, chats: s.chats + 1 } : undefined)],
  ['note', s => (s.plan.note ? { ...s, plan: { ...s.plan, note: `${s.plan.note} ab` } } : undefined)],
]
const parts = ({ id, draw }: Skin) => test(`${id}: a picture with more than 3 new images a second, and no other, comes as three, which are the whole one cut in two places; what moves lies in one of them, and no other figure changes it`, LONG, () => {
  const bad: string[] = []
  for (const o of FORMS) for (const w of [440, 744]) for (const [state, s] of [...STATES, ['three', THREE], ['both', BOTH]] as [string, State][]) {
    const at = (clock: number, of = s) => draw(of, w, { ...o, set: SET, clock }), whole = at(0), cut = whole.parts(), later = at(1.7e12 + 1234).parts()
    const fault = (t: string | undefined) => { if (t) bad.push(`${nameOf(o)} ${w} ${state}: ${t}`) }
    const pace = paceOf(whole.svg)
    if (Boolean(cut) !== pace > 3 || !cut !== !later) fault(`${pace} images a second, at one time ${cut ? 'three pictures' : 'one'}, at another ${later ? 'three' : 'one'}`)
    if (!cut || !later) continue
    for (const part of PARTS) { const t = faultOf(cut[part], w, whole.high, 131_072); if (t) fault(`${part}: ${t}`) }
    // A class without a rule may stay on something that stands still in this state
    const names = [...new Set([.../<style>(.*?)<\/style>/.exec(whole.svg)![1]!.matchAll(/\.([a-z]\w*)/g)].map(m => `class="${m[1]}"`))], still = cut.under + cut.over
    if (still.includes('animation') || names.some(n => still.includes(n))) fault('something moves outside the frame')
    if (cut.under !== later.under || cut.over !== later.over) fault('a picture that stands still knows the time')
    // A group that lies across a cut is closed there and opened again behind it: without that the three are the whole
    const body = bodyOf(whole.svg), ends = [bodyOf(cut.under), bodyOf(cut.frame), bodyOf(cut.over)] as [string, string, string]
    const wraps = [...Array(9).keys()].map(k => ends[0].slice(0, ends[0].length - 4 * k)).filter(t => body.startsWith(t)).map(openAt).find(tags => ends[0].endsWith('</g>'.repeat(tags.length)) && ends[1].startsWith(tags.join('')))
    const tail = [...Array(9).keys()].map(k => openAt(body.slice(0, body.length - ends[2].length + (ends[2].match(new RegExp(`^(?:<g\\b[^>]*>){${k}}`))?.[0].length ?? NaN)))).find((tags, k) => tags?.length === k && ends[2].startsWith(tags.join('')))
    if (!wraps || !tail) fault('a group lost its place at a cut')
    else if (ends[0].slice(0, ends[0].length - 4 * wraps.length) + ends[1].slice(wraps.join('').length, ends[1].length - 4 * tail.length) + ends[2].slice(tail.join('').length) !== body) fault('the three are not the whole')
    for (const [what, change] of CHANGES) { const next = change(s); if (next && !IN_FRAME[id]?.test(what) && at(0, next).parts()?.frame !== cut.frame) fault(`${what} changes the frame`) }
  }
  expect(bad).toEqual([])
})

// Names and questions are other people's texts
const ODD = 'Is 1 <2 & "so"?', ROCKETS = `${'🚀'.repeat(80)}?`
const named = (note: string): State => ({ ...PAGE.work!, plan: { ...PAGE.work!.plan, note } })
const ODDS: [string, State][] = [['a step', named(ODD)], ['a question', { ...PAGE.now!, ask: ODD }], ['a trouble', { ...HARD.stuck!, ask: ODD, alert: { say: `${ODD} is quiet for 14 min`, sub: ODD } }], ['a step of rockets', named(ROCKETS)], ['a question of rockets', { ...PAGE.now!, ask: ROCKETS }]]
const escaped = ({ id, draw }: Skin) => test(`${id}: markup in a name or a question comes out escaped, and no letter in halves`, LONG, () => {
  const bad: string[] = []
  // What is left without the tags and the escaped letters
  const rest = (svg: string) => /[<&]|\p{Cs}/u.exec(svg.replace(/<\/?\w+(?:\s+[\w:-]+="[^"<&]*(?:&#\d+;[^"<&]*)*")*\s*\/?>|&#\d+;/g, ''))?.[0]
  for (const o of [FORMS[0]!, FORMS[1]!, FORMS[5]!]) for (const w of [440, 744]) for (const [state, s] of ODDS) {
    const p = draw(s, w, { ...o, set: { ...SET, question: s.ask ?? ODD } })
    for (const [what, svg] of [['picture', p.svg], ...p.zones.map(z => [`light of ${z.key}`, p.light(z.key)])]) { const hit = rest(svg!); if (hit) bad.push(`${nameOf(o)} ${w} ${state}, ${what}: ${JSON.stringify(hit)}`) }
  }
  expect(bad).toEqual([])
})

// The movements of a picture: how long each is, its delay, and how far its steps are apart, in beats of an eighth of a second
export const movesOf = (svg: string) => {
  const css = /<style>(.*?)<\/style>/.exec(svg)![1]!
  return [...css.matchAll(/animation:(\w+) ([\d.]+)s steps\((\d+)\) -([\d.]+)s infinite/g)].map(([, name, s, steps, delay]) => {
    const frames = new RegExp(`@keyframes ${name}\\{((?:[^{}]*\\{[^{}]*\\})*)\\}`).exec(css)![1]!
    const marks = [...new Set([0, 100, ...[...frames.matchAll(/([\d.]+)%/g)].map(m => Number(m[1]))])].sort((a, b) => a - b)
    // Between two marks of the same look nothing moves
    const looks = new Map([...frames.matchAll(/([\d.]+)%\{([^{}]*)\}/g)].map(([, at, look]) => [Number(at), look])), isRest = (a: number, b: number) => looks.has(a) && looks.get(a) === looks.get(b)
    const spans = marks.slice(1).map((m, i) => ({ beats: ((m - marks[i]!) / 100) * Number(s) * 8 / Number(steps), isRest: isRest(marks[i]!, m) }))
    return { name, s: Number(s), delay: Number(delay) * 8, steps: spans.filter(a => !a.isRest).map(a => a.beats), rests: spans.filter(a => a.isRest).reduce((sum, a) => sum + a.beats * Number(steps) / 8, 0) }
  })
}
// New images a second as they are seen: from beat to beat, does anything that is drawn look other than before? With the copies that start later
const paceOf = (svg: string) => {
  const css = /<style>(.*?)<\/style>/.exec(svg)![1]!, late = new Map([...css.matchAll(/\.(\w+)\{animation-delay:-([\d.]+)s\}/g)].map(m => [m[1]!, m[2]!]))
  const rules = new Map([...css.matchAll(/((?:\.\w+,?)+)\{animation:(\w+) ([\d.]+)s steps\((\d+)\) -([\d.]+)s infinite/g)].flatMap(([, names, name, s, steps, delay]) => {
    const frames = new RegExp(`@keyframes ${name}\\{((?:[^{}]*\\{[^{}]*\\})*)\\}`).exec(css)![1]!
    const looks = new Map([...frames.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, marks, look]) => marks!.split(',').map((k): [number, string] => [k === 'to' ? 100 : parseFloat(k), look!])))
    for (const [k, of] of [[0, 100], [100, 0]] as const) if (!looks.has(k)) looks.set(k, k ? looks.get(of)! : 'as it is')
    return names!.split(',').map((n): [string, { s: number; steps: number; delay: string; looks: [number, string][] }] => [n.slice(1), { s: Number(s), steps: Number(steps), delay: delay!, looks: [...looks].sort((a, b) => a[0] - b[0]) }])
  }))
  const drawn = new Map([...svg.matchAll(/ class="(\w+)(?: (\w+))?"(?: style="animation-delay:-([\d.]+)s")?/g)].filter(m => rules.has(m[1]!)).map(([, name, more, own]) => { const rule = rules.get(name!)!, delay = Number(own ?? late.get(more!) ?? late.get(name!) ?? rule.delay); return [`${name} ${delay}`, { ...rule, delay }] }))
  const at = (beat: number) => [...drawn.values()].map(({ s, steps, delay, looks }) => {
    const k = ((beat / 8 + delay + 0.001) % s) / s * 100, i = looks.findIndex((_, i) => k < looks[i + 1]![0]), [[from, look], [to, next]] = [looks[i]!, looks[i + 1]!]
    const step = look === next ? 0 : Math.floor((k - from) / (to - from) * steps)
    return step ? `${i} ${step}` : look
  }).join('|')
  // 48 seconds hold whole rounds of all that rests
  let [count, was] = [0, at(-1)]
  for (let beat = 0; beat < 384; beat++) { const is = at(beat); if (is !== was) count++; was = is }
  return count / 48
}
const isWhole = (n: number) => Math.abs(n - Math.round(n)) < 0.001

const moves = ({ id, draw }: Skin) => test(`${id}: it moves while the work goes on, all on one beat, goes on where the last drawing was, and rests on the person's turn`, LONG, () => {
  const bad: string[] = []
  for (const o of FORMS) for (const [state, s] of STATES) {
    const at = (clock: number) => draw(s, 744, { ...o, set: SET, clock }).svg
    const svg = at(1_766_700_001_234), list = movesOf(svg), css = /<style>(.*?)<\/style>/.exec(svg)![1]!
    const fault = (t: string) => bad.push(`${nameOf(o)} ${state}: ${t}`)
    // "steps" is the only timing, and a delay of its own is only for a second thing that moves like the first
    if (/ease|linear|cubic-bezier|alternate/.test(css) || (css.match(/animation:/g) ?? []).length !== list.length + (list.length ? 1 : 0)) fault('a movement of another make')
    // Off the beat it would redraw the picture many times more. The sparks of the wheel are older than this rule
    if (!(id === 'ferris' && s.alert)) for (const m of list) if (!isWhole(m.delay) || !m.steps.every(n => n > 0.999 && isWhole(n))) fault(`${m.name} is off the beat: ${m.steps.join(' ')}`)
    if (!s.ask && !s.done && !s.alert && !list.length) fault('nothing moves')
    if (((s.ask && !s.alert) || s.done) && list.length > 2) fault(`${list.length} movements where it should rest`)
    // While the app waits or something is wrong a picture moves for a third of the time at most: what is at rest costs the graphics card nothing.
    // Not what only blinks (rests by itself) or would freeze: water, sand, a band that runs on
    const FLOWS: Record<string, RegExp> = { tide: /./, hourglass: /./, board: /busy|stuck/, sentence: /busy|stuck/, chessClock: /./ }
    if ((s.ask || s.done || s.alert) && !FLOWS[id]?.test(state)) for (const m of list) if (m.rests < m.s * 0.6) fault(`${m.name} never rests: ${m.rests} of ${m.s} s`)
    // Only the delays tell one time from another, else every redraw would start anew
    const still = (t: string) => t.replace(/-[\d.]+s/g, '')
    if (still(at(0)) !== still(svg)) fault('it knows the time beyond its delays')
    const [a, b] = [movesOf(at(40_000)), movesOf(at(43_000))]
    if (!a.every((m, i) => isWhole((b[i]!.delay - m.delay - 24) / (m.s * 8)))) fault('it does not go on')
    // Who asked for less motion gets none
    if (list.length && !css.includes('@media (prefers-reduced-motion:reduce)')) fault('it moves for everyone')
  }
  expect(bad).toEqual([])
})

// In a tile of a list, with the name of the skin under it
const small = ({ id, thumb }: Skin) => test(`${id}: the picture for the list is still and small, has its colours from the state, and tells no words and no figures`, () => {
  const bad: string[] = []
  // What one sees: the words are in the label for those who do not
  const seen = (s: State) => thumb(s).replace(/ aria-label="[^"]*"/, '')
  for (const [state, s] of [...ALL, ['300 steps', { ...PAGE.work!, plan: { value: '150/300', p: 0.5, steps: 300, note: 'One' } }]] as [string, State][]) {
    const svg = thumb(s), texts = [...svg.matchAll(/<text[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</g)]
    const fault = (t: string | undefined) => { if (t) bad.push(`${state}: ${t}`) }
    fault(faultOf(svg, THUMB[0], THUMB[1], 6_000))
    if (/animat|@keyframes/.test(svg)) fault('it moves')
    if (texts.some(t => Number(t[1]) < 13) || texts.map(t => t[2]).join('').length > 6) fault(`it has letters to read: ${texts.map(t => t[2]).join(' ')}`)
    const other = { ...s, ...(s.ask && { ask: 'Another question' }), ...(s.alert && { alert: { say: 'Another trouble' } }), chats: 9, plan: { ...s.plan, note: 'Another step' }, cache: { ...s.cache, value: '7m' }, context: { ...s.context, value: '7k' }, week: { ...s.week, value: '7%' } } as State
    if (seen(other) !== seen(s)) fault('other words or figures change it')
  }
  if (new Set([PAGE.work!, PAGE.now!, PAGE.need!, PAGE.done!].map(seen)).size < 4) bad.push('two modes look alike')
  expect(bad).toEqual([])
})

export const checkSkins = (from: number, to?: number) => { for (const skin of SKINS.slice(from, to)) for (const about of [shapes, opens, told, long, lights, parts, escaped, moves, small]) about(skin) }

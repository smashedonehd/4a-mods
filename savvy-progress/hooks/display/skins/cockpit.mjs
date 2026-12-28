// 8: the car's cluster at night. Two gauges, what is left of the cache and to the handoff, and the lit screen between them. While the work
// goes on the engine runs: the needles tremble and a light goes along the finished steps. He clicks a gauge to set what it shows
import { flat, line, many, marksOf, oval, rect, skin, u } from '../base.mjs'
import { block, f1, figuresOf, fit, glow, grad, isLongAsk, modeOf, text, widthOf, wordsOf } from '../kit.mjs'

const LOOK = {
  work: { house: '#0a0c10', screenA: '#142233', screenB: '#0a1018', shine: 0.08, slot: '#04070b', light: '#8fdcff', core: '#ffffff', faceA: '#0d1219', faceB: '#1b2a3a', num: '#d5e6f5', scale: '#7fb4d6', needle: '#eaf8ff', glow: '#59c3ff',
    ink: '#ffffff', soft: '#a9bccf', name: '#a9bccf', value: '#ffffff', hot: '#dd2029', hotInk: '#ffffff', dark: '#040507', edge: '#dcebf7', bulb: '#c4ecff', halo: '#59c3ff' },
  ask: { house: '#1b1206', screenA: '#ffdc6e', screenB: '#ffae22', shine: 0.3, slot: '#2a1a03', light: '#ffc742', core: '#fff6d8', faceA: '#1f1404', faceB: '#6b4205', num: '#ffdf9a', scale: '#ffb52e', needle: '#fff2cc', glow: '#ffab1f',
    ink: '#201300', soft: '#4a2e00', name: '#ffd486', value: '#fff2cc', hot: '#c1121c', hotInk: '#ffffff', dark: '#0b0702', edge: '#ffd486', bulb: '#fffbe6', halo: '#ffe08a' },
  alert: { house: '#190406', screenA: '#c91620', screenB: '#900811', shine: 0.06, slot: '#3d0206', light: '#ffc9c4', core: '#ffffff', faceA: '#1a0507', faceB: '#460a10', num: '#ffc9c5', scale: '#c4636a', needle: '#ffffff', glow: '#ff5a55',
    ink: '#ffffff', soft: '#ffeceb', name: '#ffc9c5', value: '#ffffff', hot: '#ffffff', hotInk: '#a90d16', dark: '#0a0102', edge: '#ffd5d2', bulb: '#ffd9d4', halo: '#ff8a80' },
  done: { house: '#04130c', screenA: '#0a7a4c', screenB: '#055433', shine: 0.08, slot: '#02281a', light: '#8dffc6', core: '#ffffff', faceA: '#04170f', faceB: '#0d4a31', num: '#c5f5dd', scale: '#5fd69e', needle: '#f0fff7', glow: '#3fe598',
    ink: '#ffffff', soft: '#d9f7e8', name: '#c5f5dd', value: '#ffffff', hot: '#ffffff', hotInk: '#a90d16', dark: '#010805', edge: '#c5f5dd', bulb: '#e6fff2', halo: '#7fe0b4' },
}
const RED = '#e23a40'

// ---- Shared by the four devices (rings, lcd and player take them from here)

// Degrees clockwise from the top; the arc in two halves, so that a whole circle works too
export const spot = (r, deg) => [f1(r * Math.sin(deg * Math.PI / 180)), f1(-r * Math.cos(deg * Math.PI / 180))]
export const arc = (r, a, b) => `M${spot(r, a).join(' ')}A${f1(r)} ${f1(r)} 0 0 1 ${spot(r, (a + b) / 2).join(' ')}A${f1(r)} ${f1(r)} 0 0 1 ${spot(r, b).join(' ')}`
// A soft light around a line, without a filter
export const halo = (d, width, color, k = 1, soft = [[22, 0.03], [17, 0.035], [12, 0.045], [8, 0.06], [4, 0.09]]) => soft.map(([more, o]) => line(d, color, f1(width + more), `stroke-linecap="round" stroke-opacity="${f1(o * k * 100) / 100}"`)).join('')
export const breath = (least, k) => `opacity:${((1 + least) / 2 + (1 - least) / 2 * Math.cos(2 * Math.PI * k)).toFixed(3)}`

// A trouble whose headline needs more than one line
const isTall = (s, font, room) => Boolean(s.alert) && widthOf(s.alert.say, font, 22) > room
// The words with a giant "Your turn" and the question under it. A long question is the big line itself, under a small "Your turn" (under a
// small "All done" only when two lines cannot hold it); a tall trouble leaves room for one small line; a long name of a step goes down to
// three lines of 13 px before it is cut. `side`: the room something at the right end of the first line takes
export const tell = (s, { x, y, room, height, font, font2 = 'segoe600', ink, soft, max = 40, most = 56, next = 24, small: least = 18, anchor, track = 0, side = 0, keep, draw = block }) => {
  const mode = modeOf(s), { label, head, sub } = wordsOf(s)
  const isLong = isLongAsk(s)
  const isQuestion = isLong && (mode === 'ask' || (mode === 'done' && fit(sub, font2, { width: room, max: 15, min: 15 }).lines.at(-1).endsWith('…')))
  const isBig = (mode === 'ask' || mode === 'done') && !isQuestion
  const tall = isTall(s, font, room)
  const [over, main, under] = isQuestion ? [label || head, s.ask, '']
    : isBig ? (mode === 'ask' ? ['', label, head] : ['', head, sub])
      : !tall ? [label, head, sub]
        : s.ask ? [label, head, ''] : ['', head, sub]
  const small = under && fit(under, font2, { width: room, max: isBig ? next : least, min: 15, lines: isBig && !isLong ? 1 : 2, height: 40, lead: 1.2, keep: isBig ? 0.9 : undefined })
  const top = over ? (isQuestion ? 24 : 20) : 0
  const left = height - top - (small ? small.lines.length * small.lead + 6 : 0)
  const isLine = isBig || (under && !tall)
  const usual = fit(main, font, { width: room - (isBig ? side : 0), max: isBig ? most : max, min: isQuestion || tall ? 15 : 19, lines: isLine ? 1 : isQuestion || tall ? 3 : 2, height: isLine ? left / 0.78 : tall ? left : left * 1.1, lead: 1.16, keep: isQuestion ? 0.9 : tall ? 1 : keep })
  const big = mode === 'work' && usual.isCut ? fit(main, font, { width: room, max: 19, min: 13, lines: 3, height: left - 2, lead: 1.16, keep: 0.96 }) : usual
  const base = y + top + big.size * 0.74 + Math.max(0, left - big.size * 0.74 - (big.lines.length - 1) * big.lead) * 0.4
  const last = base + (big.lines.length - 1) * big.lead
  const first = isQuestion ? { size: 18, font: font2.replace('600', '700'), fill: ink } : { size: big.size < 17 ? 13 : 15, font: font2, fill: soft }
  const said = over && fit(over, first.font, { width: room - side - (mode === 'alert' && s.ask ? 7 : 0), max: first.size, min: 13, lines: 1 })
  const down = small && last + small.size * (isBig ? 1.38 : 1.5)
  const part = anchor ? 0.5 : 0, wide = Math.max(big.width, small ? small.width : 0, said ? said.width : 0)
  const turn = (t, y, size, font) => ({ x, y, t, size, font, anchor })
  return {
    svg: (said ? block(x, y + Math.round(first.size * 0.74), said, { ...first, anchor }) : '') +
      draw(x, base, big, { font, fill: ink, anchor, track: isQuestion ? 0 : track }) + (small ? block(x, down, small, { font: font2, fill: ink, anchor }) : ''),
    left: x - wide * part, end: x + wide * (1 - part), y: y - 7, h: height + 10,
    // The line that gets the arrow under the pointer: the question under the giant "Your turn", else the small line over it
    turn: isBig ? small && turn(small.lines.at(-1), down + (small.lines.length - 1) * small.lead, small.size, font2)
      : mode === 'done' ? turn(big.lines.at(-1), last, big.size, font) : said && turn(said.lines[0], y + Math.round(first.size * 0.74), said.size, first.font),
  }
}

// `rowOf` for figures that are not two lines of text: `size` says how wide one is
export const spread = (s, x, room, size, [least, most], { skip = [], extra = [], max = 9 } = {}) => {
  const tries = [extra, extra.filter(e => e !== 'minor'), extra.filter(e => e !== 'chats'), []].map(e => figuresOf(s, 9, e))
    .concat([5, 4, 3, 2, 1].map(n => figuresOf(s, n))).map(l => l.filter(i => i.key !== 'plan' && !skip.includes(i.key))).filter(l => l.length <= max)
  const sum = l => l.reduce((a, i) => a + size(i), 0)
  const list = tries.find(l => sum(l) + (l.length - 1) * least <= room) ?? tries.at(-1)
  const between = Math.min(most, (room - sum(list)) / Math.max(1, list.length - 1))
  let left = x
  return list.map(i => { const got = { ...i, left, width: size(i) }; left += size(i) + between; return got })
}
// How many figures in trouble a row holds: none of them may be lost, rather the row gets tighter
export const loud = list => list.filter(i => i.isHot).length

// What a click on the thing opens, on a pill in its foot
export const key = ({ c }, x, y, label, ground, wide = 66, tall = 23) => rect(x - wide / 2, y - tall / 2, wide, tall, ground, `rx="${tall / 2}" stroke="${c.bulb}" stroke-width="1.500"`) + text(x, y + 5, label, { size: 14, font: 'segoe700', fill: '#fff', anchor: 'middle' })

// ---- The gauges

// Where a scale ends. A cache lives 60 minutes or 5, and he may set the handoff anywhere from 150k to 1M: the end follows from the value and
// its part. shortcut: under 5k the value is too round to tell the end, then it is 250k; better once the state says where the handoff is
const scaleOf = it => {
  const v = parseInt(it.value)
  if (it.key === 'cache') { const max = !it.p || Math.ceil(it.p * 60 - 1e-6) === v ? 60 : 5; return { max, step: max / 3 > 2 ? 20 : 1 } }
  const max = it.p && v >= 5 ? [150, 200, 250, 300, 400, 500, 600, 1000].reduce((a, b) => Math.abs(b * it.p - v) < Math.abs(a * it.p - v) ? b : a) : 250
  return { max, step: max <= 200 ? 50 : max <= 500 ? 100 : 200 }
}
// The value and the name in the foot of a gauge
const lettersOf = (it, R, isPlain, value, name, draw = (x, y, t, o, fill) => text(x, y, t, { ...o, fill })) =>
  text(0, isPlain ? 55 : R * 0.808 + 4, it.value, { size: R < 78 ? 21 : 27, font: 'din700', fill: value, anchor: 'middle' }) + draw(0, isPlain ? 36 : R * 0.513 + 5, it.name, { size: 13, font: 'din700', anchor: 'middle' }, name)
// One gauge around 0 0. `isPlain`: without the numbers, `isBare`: without any letters. The numbers stand outside the scale, so the needle
// never covers one. `quiver` goes on the needle, `beat` on the ring of one in trouble
const dial = (p, it, R, { isPlain, isBare, quiver = '', beat = '' } = {}) => {
  const { c, url } = p, { max, step } = scaleOf(it)
  const isOff = it.value === 'off', isLoud = it.isHot, k = R / 78
  const turn = v => -120 + 240 * v / max
  // From the figure that is told, not from its part: the needle and the number move together, and the same figure is the same picture
  const value = Math.min(max, parseInt(it.value) || 0), zone = max / (it.key === 'cache' ? 12 : 10)
  const lit = isPlain || isBare ? R - 8 : R - 31 * k
  const ink = isLoud ? '#ffffff' : c.num, white = isLoud || c.ink === '#ffffff' ? '#ffffff' : c.needle
  const ticks = many(max / step * 4 + 1, i => {
    const isMain = i % 4 === 0 || i === max / step * 4
    if ((isPlain || isBare) && i % 2) return ''
    return line(`M${spot(lit - 6 * k, turn(i * step / 4)).join(' ')}L${spot(lit - (isMain ? 13 : i % 2 ? 9 : 11) * k, turn(i * step / 4)).join(' ')}`, ink, isMain ? 2.4 : 1.2, isMain ? '' : `stroke-opacity="${i % 2 ? 0.55 : 0.8}"`)
  })
  const needle = (a, b, tail) => `M${-a} 0L${-b} ${f1(-lit + 1)}H${b}L${a} 0${tail ? `L1.200 ${f1(tail * k)}H-1.200` : ''}Z`
  const lamp = isLoud ? '#ffffff' : c.glow, hub = 9 * k
  const way = value > zone && arc(lit, turn(zone) + 2.5, turn(value))
  return `<circle r="${R + 6}" fill="${c.house}"/>` + (isLoud || (it.isTold && beat) ? `<circle r="${R + 4}" fill="none" stroke="#ff4d4d" stroke-opacity=".75" stroke-width="4" ${beat}/>` : '') +
    `<circle r="${R}" fill="${url(isLoud ? 'F' : 'f')}" stroke="${url('b')}" stroke-width="3"/>` +
    // The glass over the face catches the light from above
    line(arc(R - 3, -62, 62), '#fff', 1, 'stroke-opacity=".16"') + line(arc(lit, -120, 120), c.scale, f1(3.5 * k), 'stroke-opacity=".22"') +
    (isOff ? '' : line(arc(lit, -120, turn(zone)), isLoud ? '#ffffff' : RED, f1(7 * k))) + (way ? halo(way, 2, c.glow, 0.7) + line(way, c.scale, f1(3.5 * k)) : '') + ticks +
    (isPlain || isBare ? '' : many(Math.floor(Math.min(max, 999) / step) + 1, i => { const [x, y] = spot(R - 14.5 * k, turn(i * step)); return text(x, y + 5.2 * k, i * step, { size: Math.max(13, 15 * k), font: 'din700', fill: ink, anchor: 'middle' }) })) +
    (isBare ? '' : lettersOf(it, R, isPlain, white, isLoud ? '#ffffff' : c.name)) +
    `<path d="${needle(3, 1.2, 16)}" fill="#000" fill-opacity=".5" transform="translate(2 3.500) rotate(${f1(turn(value))})"/>` +
    `<g transform="rotate(${f1(turn(value))})"><g ${quiver}><path d="${needle(8, 5)}" fill="${lamp}" fill-opacity=".12"/><path d="${needle(5.5, 3)}" fill="${lamp}" fill-opacity=".2"/><path d="${needle(2.8, 1.1, 16)}" fill="${c.needle}"/></g></g>` +
    oval(1, 3, hub + 1.5, hub + 1.5, '#000', 'fill-opacity=".5"') + oval(0, 0, hub, hub, url('h'), `stroke="${isLoud ? '#ffffff' : c.scale}" stroke-opacity=".7"`) + oval(0, 0, hub * 0.36, hub * 0.36, c.house)
}
// Under the pointer a gauge is lit from its rim; the needle, which may tremble, is not drawn again
const lit = (p, cx, cy, R, more = '') => ({
  defs: glow(`${u}i`, [[0.4, p.c.halo, 0], [0.8, p.c.halo, 0.16], [1, p.c.halo, 0.5]]),
  body: `<g transform="translate(${f1(cx)} ${cy})">${oval(0, 0, R + 1, R + 1, p.url('i'))}<circle r="${R + 4.5}" fill="none" stroke="${p.c.halo}" stroke-opacity=".35" stroke-width="5"/><circle r="${R + 1}" fill="none" stroke="${p.c.bulb}" stroke-width="2.500"/>${more}</g>`,
})
const facesOf = c => glow(`${u}f`, [[0, c.faceA], [0.62, c.faceA], [1, c.faceB]]) + glow(`${u}F`, [[0, '#98060f'], [0.6, '#b90f19'], [1, '#da262b']]) + grad(`${u}b`, [[0, '#ffffff', 0.75], [0.3, '#8b94a0', 0.6], [0.65, '#3a3f47'], [1, '#6d747e', 0.8]]) +
  glow(`${u}h`, [[0, '#5b636d'], [0.55, '#2b3037'], [1, '#0d0f12']], 'cx=".38" cy=".26" r=".8"')
const screenOf = c => grad(`${u}s`, [[0, c.screenA], [1, c.screenB]]) + glow(`${u}w`, [[0, '#fff', c.shine], [1, '#fff', 0]], 'cx=".5" cy="0" r=".7"')

// ---- The picture

// The gauge at the left stands in one place on every face; on that of the cache and of the handoff it shows the one that is being set
// Narrow, the three buttons of More need more room than the others: the base sets their words in one size.
// The gauge is too small for letters there and goes without, as in the compact form
const sizeOf = ({ w, face }) => (w < 600 ? (w < 520 && face === 'more' ? 52 : 62) : w < 700 ? 68 : 78)
const CY = 88

const scene = p => {
  const { s, w, face, low, c, n, high, url, move } = p
  const isMain = face === 'main' && !low
  // Two gauges leave too little room for the words sooner than in other displays. Narrow: the one in trouble or with less left stays
  const isOne = !isMain || w < 600
  const all = figuresOf(s, 9), [cache, context] = ['cache', 'context'].map(key => all.find(i => i.key === key))
  const tight = cache.isHot || cache.isTold || (!context.isHot && cache.p <= context.p) ? cache : context
  const dials = face === 'handoff' ? [context] : face === 'cache' ? [cache] : low || w < 600 ? [tight] : isMain ? [cache, context] : [cache]
  const R = low ? 27 : sizeOf(p), cx = low ? 36 : 14 + R, cy = low ? 34 : CY

  // The engine runs while the work does, in a trouble as well
  const isOn = !s.ask && !s.done, wide = low ? 2.6 : 1
  const quiver = isOn ? move('q', 4, 32, k => `transform:rotate(${(wide * (0.7 * Math.sin(6 * Math.PI * k) + 0.6 * Math.sin(14 * Math.PI * k + 1) + 0.4 * Math.sin(26 * Math.PI * k))).toFixed(2)}deg)`) : ''
  const beat = p.mode !== 'done' && (isOn || s.alert) && dials.some(d => d.isHot || (d.isTold && s.alert)) ? move('h', 2, 8, k => breath(0.25, k)) : ''
  const gauge = (it, x) => low ? `<g transform="translate(${x} ${cy}) scale(.54)">${dial(p, it, 50, { isBare: true, quiver, beat })}</g>` : `<g transform="translate(${x} ${cy})">${dial(p, it, R, { isPlain: w < 600, isBare: R < 62, quiver, beat })}</g>`

  // The lit screen leaves the ring of each gauge in a soft shoulder. On the other faces it ends where the ground of the buttons begins,
  // under a question where its sheet does
  const q = low ? 0.4 : 1, a = cx + 30 * q, lo = f1(cy - Math.sqrt((R + (low ? 2 : 6)) ** 2 - (30 * q) ** 2)), hi = low ? -2 : 6
  const foot = low ? 63 : isMain ? 2 * CY - hi : face === 'ask' ? p.words.high - 8 : 122, isEven = low || isMain || face === 'ask', lb = f1(2 * cy - lo)
  const right = isMain && !isOne
    ? `H${f1(w - a - 58)}C${f1(w - a - 30)} ${hi} ${f1(w - a - 26)} ${lo} ${f1(w - a)} ${lo}V${lb}C${f1(w - a - 26)} ${lb} ${f1(w - a - 30)} ${foot} ${f1(w - a - 58)} ${foot}`
    : low ? `H${w + 2}V${foot}` : `H${w - 20}Q${w - 8} ${hi} ${w - 8} ${hi + 12}V${foot - 12}Q${w - 8} ${foot} ${w - 20} ${foot}`
  const screen = `M${f1(a)} ${lo}C${f1(a + 26 * q)} ${lo} ${f1(a + 30 * q)} ${hi} ${f1(a + 58 * q)} ${hi}${right}${isEven ? `H${f1(a + 58 * q)}C${f1(a + 30 * q)} ${foot} ${f1(a + 26 * q)} ${lb} ${f1(a)} ${lb}Z` : `H${f1(a)}Z`}`
  const back = rect(0, 0, w, high, url('a')) + rect(0, 0, w, 1, '#fff', 'fill-opacity=".2"') + `<path d="${screen}" fill="${url('s')}"/><path d="${screen}" fill="${url('w')}" stroke="#fff" stroke-opacity=".16"/>`
  const drawn = {
    defs: flat(`${u}a`, [[0, c.house], [1, c.dark]], 0, 184) + facesOf(c) + screenOf(c),
    svg: back + dials.map((it, i) => gauge(it, i ? w - cx : cx)).join(''),
  }
  if (!isMain) {
    return { ...drawn, emblem: low ? [6, 5, 57, 57] : [cx - R, cy - R, R * 2, R * 2], lights: { wheel: () => lit(p, cx, cy, R, low ? '' : key(p, 0, R * (w < 600 ? 0.637 : 0.66), '‹ Back', c.house, 84, 36)) } }
  }

  const x0 = cx + R + 6 + (isOne ? 16 : 14), x1 = isOne ? w - 22 : w - x0, room = x1 - x0, middle = (x0 + x1) / 2

  // The steps: shift lights in a dark slot, and at its end the key that opens More. Without a plan the key alone
  const keyWide = 34, slot = n ? [x0, room] : [isOne ? x0 : middle - 24, 48]
  const long = room - keyWide - 9, { n: marks, done: full, now: live } = marksOf(p, long, 6), gap = marks > 12 ? 3 : 7, cell = (long - gap * (marks - 1)) / marks
  const lamp = (i, fill, more = '', d = 0) => rect(x0 + 6 + i * (cell + gap) + d, 16 + d, cell - d * 2, 7 - d * 2, fill, `rx="${f1(Math.min(3.5, cell / 2) - d)}" ${more}`)
  const lights = rect(slot[0], 11, slot[1], 17, c.slot, 'rx="8.500"') + line(`M${f1(slot[0] + 8)} 28H${f1(slot[0] + slot[1] - 8)}`, '#fff', 1, 'stroke-opacity=".22"') +
    many(marks, i => i < full ? lamp(i, 'none', `stroke="${c.light}" stroke-opacity=".28" stroke-width="3"`) + lamp(i, url('k'))
      : i === live ? lamp(i, c.light, `fill-opacity=".55" ${move('n', 3, 8, k => breath(0.1, k))}`) + lamp(i, 'none', `stroke="${c.light}" stroke-width="1.200"`, 0.6) : lamp(i, c.light, 'fill-opacity=".16"')) +
    (live > 0 ? `<clipPath id="${u}c">${many(full, i => lamp(i, '#000'))}</clipPath><g clip-path="${url('c')}"><rect ${move('m', 3, 1, k => `transform:translateX(${Math.round(k * (live * (cell + gap) + 100))}px)`)} x="${f1(x0 - 90)}" y="13" width="90" height="13" fill="${url('r')}"/></g>` : '')
  const kx = slot[0] + slot[1] - (n ? keyWide / 2 + 1 : 24)
  const dots = rect(kx - (n ? 15.5 : 22), 13, n ? 31 : 44, 13, c.light, 'rx="6.500" fill-opacity=".2"') + many(3, i => oval(kx + (i - 1) * 7, 19.5, 1.7, 1.7, c.light))

  // Under the words: Tasks large, the others small, values on one line and names on another
  const other = isOne ? 19 : 20
  const rowIn = (size, between, least, pad) => {
    const taskWidth = n ? Math.max(widthOf(s.plan.value, 'din700', size), widthOf('Tasks', 'din700', 14)) : 0, start = n ? taskWidth + between : 0
    const wide = i => Math.max(widthOf(i.name, 'din700', 13), widthOf(i.value, 'din700', other)) + (i.isHot ? pad * 2 : 0)
    return { size, taskWidth, figures: spread(s, x0 + start, room - start, wide, [least, 30], { skip: dials.map(d => d.key), extra: isOne ? [] : w < 700 ? ['minor'] : ['minor', 'chats'] }).map(i => ({ ...i, pad: i.isHot ? pad : 0 })) }
  }
  const rows = [isOne ? rowIn(30, 22, 12, 8) : rowIn(34, 34, 16, 8), rowIn(isOne ? 30 : 34, 12, 12, 3), rowIn(22, 12, 12, 2), rowIn(22, 9, 6, 2)]
  const { size, taskWidth, figures } = rows.find(r => loud(r.figures) + loud(dials) === loud(all)) ?? rows[2]
  const total = figures.length ? figures.at(-1).left + figures.at(-1).width - x0 : taskWidth
  const shift = isOne ? 0 : (room - total) / 2
  const put = (x, i, big, ink, soft, name = (x, y, t, o, fill) => text(x, y, t, { ...o, fill })) => text(x, 144, i.value, { size: big, font: 'din700', fill: ink }) + name(x, 160, i.name, { size: big === size ? 14 : 13, font: 'din700' }, soft)
  const figure = (i, left, width, big, pad = 0) => {
    const tag = (more = 0, o = '') => rect(left, 125.5, width + more, 41, o ? (s.alert ? c.hotInk : '#fff') : c.hot, `rx="6" ${o}`)
    return {
      key: i.key, left, width, y: 122, h: 46,
      svg: (i.isHot ? tag() : '') + put(left + pad, i, big, i.isHot ? c.hotInk : c.ink, i.isHot ? c.hotInk : c.soft),
      light: () => i.isHot ? tag(12 - pad) + tag(12 - pad, `fill-opacity="${s.alert ? 0.1 : 0.2}"`) + put(left + pad, i, big, c.hotInk, c.hotInk, p.arrow)
        : p.shine(left + width / 2, 146, width / 2 + 24, 30, 0.42) + put(left, i, big, c.ink, c.ink, p.arrow) + p.glint(left, 165.5, width, c.ink),
    }
  }
  const things = [
    ...dials.map((it, i) => ({ key: it.key, left: (i ? w - cx : cx) - R, width: R * 2, y: CY - R - 6, h: R * 2 + 12, svg: '', light: () => lit(p, i ? w - cx : cx, cy, R, lettersOf(it, R, w < 600, '#ffffff', '#ffffff', p.arrow)) })),
    ...(n ? [figure({ key: 'plan', name: 'Tasks', value: s.plan.value }, x0 + shift, taskWidth, size)] : []), ...figures.map(i => figure(i, i.left + shift, i.width, other, i.pad)),
  ]

  const isLong = isLongAsk(s) && p.mode !== 'alert'
  const words = tell(s, { x: isOne ? x0 : middle, y: n ? (isLong ? 34 : 36) : figures.length ? 34 : 48, room: isOne || isLong ? room : room - 28, height: !n ? 80 : isLong ? 75 : 73, font: 'din700', font2: 'din700', ink: c.ink, soft: c.soft, max: 34, most: isOne ? 46 : 56, anchor: isOne ? undefined : 'middle', keep: 0.92 })
  return {
    ...drawn, svg: drawn.svg + lights + dots, words: { ...words, y: 35, h: 84 }, things,
    defs: drawn.defs + grad(`${u}k`, [[0, c.core], [0.45, c.light], [1, c.light]]) + grad(`${u}r`, [[0, c.core, 0], [0.75, c.core, 0.9], [1, c.core, 0]], { x2: 1, y2: 0 }),
    emblem: [slot[0], 6, slot[1], 27],
    lights: { wheel: () => {
      const kx = n ? x1 - 30 : slot[0] + (isOne ? 32 : 24)
      return p.shine(kx, 19.5, 90, 24, 0.6) + (n ? rect(x0 - 1, 10, room + 2, 19, 'none', `rx="9.500" stroke="${c.bulb}" stroke-opacity=".75" stroke-width="1.500"`) : '') +
        key(p, kx, 19.5, 'More ›', c.slot)
    } },
  }
}

// The upper half of one gauge, close, before the lit screen
const thumb = p => {
  const { c, mode, url } = p
  const at = { work: 0.62, ask: 0.8, alert: 0.09, done: 0.8 }[mode]
  return '<defs>' + screenOf(c) + facesOf(c) + '</defs>' + rect(0, 0, 160, 72, url('s')) + rect(0, 0, 160, 72, url('w')) +
    `<g transform="translate(80 61)">${dial(p, { key: 'cache', value: `${Math.ceil(at * 60 - 1e-6)}m`, p: at, isHot: mode === 'alert' }, 55, { isBare: true })}</g>`
}

export const cockpit = skin({ look: LOOK, font: ['din700', 'din700'], scene, thumb, place: p => ({ x: 14 + sizeOf(p) * 2 + (p.isSmall && p.face !== 'ask' ? 12 : 22), end: p.w - (!p.isSmall ? 22 : p.face === 'more' ? 14 : 18) }) })

// 1: big numbers. The figures are plates of one glass pane, side by side; while the work goes on a light glides over the plate it is counted on
import { ease, many, oval, rect, skin, u } from '../base.mjs'
import { block, chatsOf, f1, figuresOf, fit, glow, grad, isLongAsk, text, widthOf, wordsOf } from '../kit.mjs'

const GLASS = {
  work: { pane: ['#16323f', '#0c1c26', '#060f16'], lit: '#4fa6c9', much: 0.3, low: '#cbe1ea', lip: 0.34, plate: 0.1, hot: '#d8202b', hotB: '#a50d17', hotInk: '#ffffff', hotLow: '#ffe1df',
    ink: '#ffffff', soft: '#b3c9d4', name: '#b3c9d4', value: '#ffffff', dark: '#050c12', edge: '#d9e8ef', bulb: '#d6f3ff', halo: '#7fd0f0' },
  ask: { pane: ['#ffd766', '#ffc53a', '#f2a71b'], lit: '#fff8dc', much: 1, low: '#4a3000', lip: 0.8, plate: 0.42, hot: '#d8202b', hotB: '#a50d17', hotInk: '#ffffff', hotLow: '#ffe1df',
    ink: '#1f1400', soft: '#4a3000', name: '#4a3000', value: '#1f1400', dark: '#d98f0e', edge: '#1f1400', bulb: '#ffffff', halo: '#fff6d2' },
  alert: { pane: ['#c9141f', '#ad0b15', '#7f040c'], lit: '#ff6a5c', much: 0.4, low: '#ffd9d5', lip: 0.5, plate: 0.12, hot: '#ffffff', hotB: '#ffe4df', hotInk: '#9d0812', hotLow: '#c0111c',
    ink: '#ffffff', soft: '#ffffff', name: '#ffffff', value: '#ffffff', dark: '#5c0208', edge: '#ffe4e1', bulb: '#ffe2dc', halo: '#ff9a8c' },
  done: { pane: ['#0a7a4c', '#066039', '#033d24'], lit: '#4fe0a2', much: 0.32, low: '#c9f2dd', lip: 0.45, plate: 0.12, hot: '#ffffff', hotB: '#ffe4df', hotInk: '#9d0812', hotLow: '#c0111c',
    ink: '#ffffff', soft: '#e0f7eb', name: '#e0f7eb', value: '#ffffff', dark: '#022c1a', edge: '#d3f3e2', bulb: '#e4fff2', halo: '#8ff0c4' },
}
const [REG, SEMI, BOLD] = ['segoep400', 'segoep600', 'segoep700']
// Large figures stand at their own widths, a wide "1" would tear a number apart
const OWN = { more: 'style="font-variant-numeric:proportional-nums lining-nums"' }
// The minutes of a trouble are never cut: rather smaller letters and a line more
const whole = (t, font, o) => { const got = fit(t, font, o); return got.isCut ? fit(t, font, { ...o, min: 15, lines: 3 }) : got }
const own = (x, y, t, o) => text(x, y, t, { ...o, ...OWN })

// The steps as a line of parts; the one at work is an outline, too narrow for an outline it is half full
const stepLine = ({ n, done, now }, x, y, wide, h, ink, moving = '') => {
  const gapOf = m => (m > 12 ? 1.5 : 3), cellOf = m => (wide - gapOf(m) * (m - 1)) / m
  // Where a step gets less than a pixel one mark stands for several, and all are full only when all steps are done
  let marks = n
  while (marks > 1 && cellOf(marks) < 1) marks--
  const gap = gapOf(marks), cell = cellOf(marks), full = Math.floor((done * marks) / n), at = now < 0 ? -1 : full
  return many(marks, i => i === at && cell >= 7
    ? rect(x + i * (cell + gap) + 0.5, y + 0.5, cell - 1, h - 1, 'none', `stroke="${ink}" ${moving}`)
    : rect(x + i * (cell + gap), y, cell, h, ink, i < full ? '' : i === at ? `fill-opacity=".6" ${moving}` : 'fill-opacity=".24"'))
}
const breath = p => p.now < 0 ? '' : p.move('n', 3, 8, k => `opacity:${(0.675 + 0.325 * Math.cos(2 * Math.PI * k)).toFixed(3)}`)

// One plate of glass: light falls on its upper part and its upper edge
const plate = (x, y, w, h, c) => rect(x, y, w, h, `url(#${u}q)`, 'rx="7"') + rect(x + 7, y, w - 14, 1, '#fff', `fill-opacity="${c.lip * 0.7}"`)
const plateFill = c => grad(`${u}q`, [[0, '#fff', c.plate], [0.6, '#fff', c.plate * 0.25], [1, '#fff', c.plate * 0.4]])
// The light that glides over a plate, from its left edge to its right one, and rests
const gleam = (p, x, y, w, h) => {
  if (p.mode !== 'work') return ''
  const wide = 52, over = h * 0.36 // the band leans, its lower end comes first
  return `<clipPath id="${u}c">${rect(x, y, w, h, '#000', 'rx="7"')}</clipPath><linearGradient id="${u}w"><stop stop-color="${p.c.bulb}" stop-opacity="0"/><stop offset=".5" stop-color="${p.c.bulb}" stop-opacity=".34"/><stop offset="1" stop-color="${p.c.bulb}" stop-opacity="0"/></linearGradient>` +
    `<g clip-path="${p.url('c')}"><g ${p.move('m', 6, 24, k => `transform:translateX(${f1((w + wide + over) * ease(k / 0.7))}px)`)}><g transform="translate(${f1(x - wide)} ${f1(y)}) skewX(-20)">${rect(0, 0, wide, h, p.url('w'))}</g></g></g>`
}

// The sign of the display: a plate with the number sign, and under it the steps
const sign = (p, isBare) => {
  const { c, n } = p, isLined = n > 0 && !isBare
  const glyph = fill => own(0, isLined ? 22 : 30, '#', { size: isLined ? 84 : 92, font: SEMI, fill, anchor: 'middle' })
  return {
    svg: plate(-50, -50, 100, 100, c) + (p.face === 'main' && !p.low ? '' : gleam(p, -50, -50, 100, 100)) + glyph(`url(#${u}i)`) + (isLined ? stepLine(p, -34, 32, 68, 6, c.ink, breath(p)) : ''),
    lit: rect(-52, -52, 104, 104, c.bulb, `rx="9" fill-opacity="${p.mode === 'ask' ? 0.6 : 0.24}" stroke="${c.ink}" stroke-opacity=".7" stroke-width="2"`) + glyph(c.ink) + (isLined ? stepLine(p, -34, 32, 68, 6, c.ink) : ''),
  }
}

const scene = p => {
  const { w, high, face, low, mode, c, isSmall, url } = p
  const isMain = face === 'main' && !low
  const M = isSmall ? 18 : 24
  // The pane ends 8 px above the buttons
  const TALL = low ? 66 : (p.words?.high ?? 184) - 8
  const [ex, ey, size] = low ? [38, 33, 48] : isMain ? [w - (isSmall ? 24 : 27), isSmall ? 26 : 29, isSmall ? 32 : 38] : isSmall ? [58, 74, 80] : [w < 700 ? 82 : 90, 82, w < 700 ? 100 : 116]
  const [gx, gy, rx, ry] = !isMain ? [ex, ey + size * 0.4, size * 2.4, size * 1.2] : mode === 'work' ? [M + 50, 150, 260, 130] : mode === 'ask' ? [w * 0.36, 40, w * 0.8, 190] : [w * 0.22, 0, w * 0.55, 120]
  const got = isMain ? main(p, M, ex - size / 2 - 22) : {}
  const thing = sign(p, isMain || low), put = svg => `<g transform="translate(${f1(ex)} ${f1(ey)}) scale(${size / 100})">${svg}</g>`
  return {
    ...got, emblem: [ex - size / 2 - 2, ey - size / 2 - 2, size + 4, size + 4],
    defs: grad(`${u}b`, [[0, c.pane[0]], [0.5, c.pane[1]], [1, c.pane[2]]]) + glow(`${u}g`, [[0, c.lit, c.much], [0.5, c.lit, c.much * 0.35], [1, c.lit, 0]]) + plateFill(c) + (mode === 'alert' ? grad(`${u}t`, [[0, '#fff', 0.05], [1, '#fff', 0.26]]) : '') +
      grad(`${u}i`, [[0.28, c.ink], [0.82, c.low]]) + grad(`${u}k`, [[0.28, c.hotInk], [0.82, c.hotLow]]) + grad(`${u}h`, [[0, c.hot], [1, c.hotB]]) + `<clipPath id="${u}y">${rect(0, 0, w, TALL, '#000')}</clipPath>`,
    svg: rect(0, 0, w, TALL, url('b')) + `<g clip-path="${url('y')}">${oval(gx, gy, rx, ry, url('g'))}${mode === 'work' ? oval(w * 0.3, 0, w * 0.6, 96, url('g')) : ''}</g>` +
      rect(0, 0, w, 1, '#fff', `fill-opacity="${c.lip}"`) + rect(0, TALL, w, high - TALL, c.dark) + rect(0, TALL - 1, w, 1, '#000', 'fill-opacity=".25"') +
      (got.under ?? '') + put(thing.svg),
    lights: { ...got.lights, wheel: () => p.shine(ex, ey, size, size, 0.8) + put(thing.lit) + (face === 'main' ? '' : text(ex, ey + size / 2 + 20, '‹ Back', { size: 15, font: 'segoe700', fill: c.ink, anchor: 'middle' })) },
  }
}

// The words and the plates of the main face; the words end at `right`, where the sign of the display stands
const main = (p, M, right) => {
  const { s, w, mode, c, isSmall, n, url } = p
  const BASE = 128, room = w - 2 * M, wide = right - M

  // The headline: his turn and "all done" with what follows in the same line; the small notes stand at the right end
  const { label, head, sub } = wordsOf(s)
  const [strong, light] = { ask: [label, head], done: [head, sub] }[mode] ?? [head, '']
  const note = { size: 15, font: SEMI, fill: c.soft }
  // A question too long for the right end of a trouble gets a line of its own over the headline
  const isOver = mode === 'alert' && s.ask && !isSmall && widthOf(label, SEMI, 15) > wide * 0.46
  const isNew = mode === 'ask' && !n // nothing to count yet: what he has to do is larger than the figures
  const cut = (t, width) => fit(t, SEMI, { width, max: 15, min: 15, lines: 1 }).lines[0]
  let notes = (mode === 'alert' ? [!isOver && label, sub] : [mode === 'work' && !isSmall && label, chatsOf(s)]).filter(Boolean).map(t => cut(t, isSmall ? wide : wide * 0.46))
  // `low`: where the words end, the figures take the room under it. `turn`: the line that gets the arrow
  let svg, low, turn, end = right
  if (light && isLongAsk(s)) {
    // A long question is the big line itself, under a small "Your turn" or "All done"
    const y = 27, z = isSmall ? 19 : 20
    const big = fit(light, SEMI, { width: wide, max: 25, min: 15, lines: isSmall ? 3 : 2, height: isSmall ? 62 : 58, keep: 1 })
    const from = y + 6 + big.size * 0.85
    svg = own(M, y, strong, { size: z, font: BOLD, fill: c.ink }) + notes.map(t => own(right, y, t, { ...note, anchor: 'end' })).join('') + block(M, from, big, { font: SEMI, fill: c.ink, ...OWN })
    low = from + (big.lines.length - 1) * big.lead + big.size * 0.22
    turn = { x: M, y, t: strong, size: z, font: BOLD }
    end = M + big.width
  } else {
    const side = isSmall || !notes.length ? 0 : Math.max(...notes.map(t => widthOf(t, SEMI, 15))) + 28
    const big = (mode === 'alert' ? whole : fit)(light ? `${strong}  ${light}` : strong, BOLD, { width: wide - side, max: n ? (light ? 36 : 32) : isNew ? 46 : isSmall ? 36 : 42, min: w < 600 ? 20 : 24, lines: light ? 1 : 2, height: 56 })
    const isTwo = big.lines.length > 1
    if (isTwo && isSmall) notes = s.ask ? notes.slice(0, 1) : notes.slice(-1) // room for one: his question, else what follows, for Tasks say which one it is
    const y = isTwo ? (isOver ? 52 : isSmall ? 30 : 33) : isOver ? 58 : isSmall ? 38 : isNew ? 60 : 47
    const last = y + (big.lines.length - 1) * big.lead
    const o = { size: big.size, fill: c.ink, track: -0.4 }
    const isStacked = light && big.size < 30 // too long for one line at a real size: what is wanted goes under it
    const under = isStacked && fit(light, SEMI, { width: isNew ? room : wide - side, max: isNew ? 34 : 24, min: 18, lines: 1 })
    const yy = isStacked ? (isNew ? 78 : 65) : last
    const noteY = yy + (mode === 'alert' && s.ask ? 23 : isStacked && !isNew ? 19 : 21) // the tag keeps off the letters that hang down
    const at = M + widthOf(`${strong}  `, BOLD, big.size)
    svg = (isOver ? text(M, 22, cut(label, wide), note) : '') +
      (isStacked ? own(M, 40, strong, { ...o, size: 34, font: BOLD }) + block(M, yy, under, { font: SEMI, fill: c.ink, ...OWN })
        : light ? own(M, y, strong, { ...o, font: BOLD }) + own(at, y, light, { ...o, font: REG }) : block(M, y, big, { ...o, font: BOLD, ...OWN })) +
      notes.map((t, i) => (isSmall ? own(M, noteY + i * (mode === 'alert' ? 20 : 17), t, note) : own(right, last - (notes.length - 1 - i) * 20, t, { ...note, anchor: 'end' }))).join('')
    low = Math.max(yy + (under || big).size * 0.22, isSmall && notes.length ? noteY + 4 + (notes.length - 1) * 20 : 0)
    turn = isStacked ? { x: M, y: yy, t: under.lines[0], size: under.size, font: SEMI } : light ? { ...o, x: at, y, t: light, font: REG }
      : isOver ? { x: M, y: 22, t: cut(label, wide), size: 15, font: SEMI } : isSmall ? { x: M, y: noteY, t: notes[0], size: 15, font: SEMI }
        : { x: right, y: last - (notes.length - 1) * 20, t: notes[0], size: 15, font: SEMI, anchor: 'end' }
    if (isSmall || !s.ask || mode !== 'alert') end = M + (isStacked ? under.width : big.width)
  }

  // The figures: tasks clearly the largest, all others of one size. First as many as fit at the smallest size, then as large as they go
  const pane = Math.max(isSmall ? 78 : 62, low + 3), tall = 170 - pane
  const free = (BASE - 8 - pane) / 0.71
  const top = Math.min(isSmall ? 58 : 86, free)
  const unitOf = z => Math.max(15, z * 0.44)
  const sizeOf = (i, z) => (i.key === 'plan' ? top : z)
  const wideOf = z => i => Math.max(widthOf(i.name, SEMI, 14), widthOf(i.big, SEMI, sizeOf(i, z)) + widthOf(i.unit, REG, unitOf(sizeOf(i, z))))
  const rowAt = z => {
    const wideAt = wideOf(z), sum = l => l.reduce((a, i) => a + wideAt(i), 0), least = isSmall ? 24 : 30
    const hot = figuresOf(s).filter(i => i.isHot)
    // Where not even the figures in trouble fit beside Tasks, they stand alone: a warning never drops out
    const got = [figuresOf(s, 9, ['minor']), ...[9, 5, 4, 3, 2].map(k => figuresOf(s, k))].find(l => l.length <= (isSmall ? 4 : 6) && sum(l) + (l.length - 1) * least <= room && hot.every(h => l.some(i => i.key === h.key))) ?? hot
    const between = Math.min(140, (room - sum(got)) / Math.max(1, got.length - 1))
    let at = M
    return Object.assign(got.map(i => { const o = { ...i, x: at, wide: wideAt(i) }; at += o.wide + between; return o }), { between })
  }
  const most = isNew ? Math.min(free, isSmall ? 30 : w * 0.048) : n ? Math.min(top * 0.75, isSmall ? 42 : 58) : Math.min(free, isSmall ? 58 : 76)
  let size = Math.min(most, isSmall ? 36 : 50)
  let row = rowAt(size)
  for (let next; size < most && (next = rowAt(size + 1)).length === row.length; size++) row = next
  const half = Math.min(row.between / 2, 70)
  let under = '', gleams = '', seam = 8
  const lit = (x, y, t, { fill, ...o }) => p.arrow(x, y, t, { ...o, ...OWN }, fill)
  const things = row.map((i, k) => {
    const z = sizeOf(i, size), isPlan = i.key === 'plan'
    const level = Math.round(i.p * 60) / 60 // the cache runs by the second: not a new picture for each of them
    const from = seam, next = i.x + i.wide + half - 2, isLit = mode === 'work' && k === Math.max(0, row.findIndex(q => q.key === 'plan'))
    // The last plate ends with the pane, unless there is hardly a figure; the one with the light goes in steps of 12, and its neighbour begins where
    // it ends: a figure that gets a little wider (a 1 is narrow) leaves what moves as it is
    const to = k < row.length - 1 ? (isLit ? from + Math.round((next - from) / 12) * 12 : next) : w - next > 70 ? next : w - 8
    seam = to + 4
    const left = i.x - (i.big[0] === '1' ? 0 : z * 0.04) // the side bearing of a large figure: its edge stands over the edge of its name
    const draw = (big, ink, soft, name = own, moving = '') => own(left, BASE, i.big, { size: z, font: SEMI, fill: big }) +
      (i.unit ? own(left + widthOf(i.big, SEMI, z) + 1, BASE, i.unit, { size: unitOf(z), font: REG, fill: soft }) : '') +
      (isPlan ? stepLine(p, i.x, 139, i.wide, 5, ink, moving) : rect(i.x, 140, i.wide, 3, ink, 'rx="1.500" fill-opacity=".2"') + rect(i.x, 140, i.p > 0 ? Math.max(3, i.wide * level) : 0, 3, ink, 'rx="1.500"')) + name(i.x, 161, i.name, { size: 14, fill: soft })
    const card = (fill, more = '') => rect(from, pane, to - from, tall, fill, `rx="7" ${more}`)
    if (i.isHot) under += card(url('h')) + rect(from + 7, pane, to - from - 14, 1, '#fff', 'fill-opacity=".7"')
    else under += plate(from, pane, to - from, tall, c)
    // The trouble the headline tells of: a light behind its plate comes and goes
    if (i.isTold) under += `<g ${p.move('l', 2, 8, q => `opacity:${(0.5 + 0.5 * Math.cos(2 * Math.PI * q)).toFixed(3)}`)}>${card(url('t'))}</g>`
    // Over all plates, so that these stay out of the frame
    if (isLit) gleams = gleam(p, from, pane, to - from, tall)
    return {
      key: i.key, left: from + 6, width: to - from - 12, y: pane, h: tall,
      svg: i.isHot ? draw(url('k'), c.hotInk, c.hotInk) : draw(url('i'), c.ink, c.soft, own, isPlan ? breath(p) : ''),
      light: () => i.isHot
        ? card(c.hot) + card(mode === 'alert' ? c.hotInk : '#fff', `fill-opacity="${mode === 'alert' ? 0.1 : 0.2}"`) + draw(c.hotInk, c.hotInk, c.hotInk, lit)
        : { defs: grad(`${u}z`, [[0, c.bulb, mode === 'ask' ? 0.85 : 0.42], [1, c.bulb, mode === 'ask' ? 0.35 : 0.08]]), body: card(`url(#${u}z)`, `stroke="${c.ink}" stroke-opacity=".55"`) + draw(c.ink, c.ink, c.ink, lit) },
    }
  })
  return {
    things, under: under + gleams, words: { svg, left: M, end: Math.min(end, right - 1), y: 6, h: Math.min(pane - 8, low), turn },
    lights: { ask: () => {
      const { x, y, t, anchor, ...o } = turn
      const on = p.arrow(x, y, t, { ...o, anchor, ...OWN }, mode === 'alert' ? '#fff' : c.ink)
      return mode === 'alert' ? on.replace('#ffd23c', '#ffe88f') : p.shine(x + widthOf(t, o.font, o.size) / 2, y - o.size * 0.36, Math.min(200, widthOf(t, o.font, o.size) * 0.7), 26, 0.9) + on
    } },
  }
}

// Two plates and the seam between them, as close as they go
const thumb = p => {
  const { c, mode, url, n } = p
  const figure = (x, t, wide, line) => own(x - 2, 52, t, { size: 58, font: SEMI, fill: url('i') }) + line(x + 1, wide - 3)
  return `<defs>${grad(`${u}b`, [[0, c.pane[0]], [0.5, c.pane[1]], [1, c.pane[2]]])}${glow(`${u}g`, [[0, c.lit, c.much], [0.5, c.lit, c.much * 0.35], [1, c.lit, 0]])}${plateFill(c)}${grad(`${u}i`, [[0.28, c.ink], [0.82, c.low]])}</defs>` +
    rect(0, 0, 160, 72, url('b')) + oval(mode === 'work' ? 34 : 60, mode === 'work' ? 56 : 0, 110, 66, url('g')) + plate(5, 5, 56, 62, c) + plate(64, 5, 91, 62, c) +
    figure(16, '5', 33, (x, wide) => (n ? stepLine(p, x, 58, wide, 4, c.ink) : rect(x, 58, wide, 4, c.ink))) +
    figure(76, '38', 66, (x, wide) => rect(x, 59, wide, 3, c.ink, 'rx="1.500" fill-opacity=".24"') + rect(x, 59, wide * 0.62, 3, c.ink, 'rx="1.500"'))
}

export const numbers = skin({ look: GLASS, scene, thumb, place: p => (p.isSmall ? { x: 114 } : { x: p.w < 700 ? 156 : 176 }) })

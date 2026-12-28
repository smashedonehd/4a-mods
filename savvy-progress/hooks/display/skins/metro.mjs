// 3: the screen over the door of a metro train. The train rolls between two stops while the work goes on, stands with open doors when it is his
// turn, and before a red signal in a trouble. The line is the plan
import { flat, many, oval, pairs, rect, skin, u } from '../base.mjs'
import { block, f1, figuresOf, fit, glow, grad, isLongAsk, rowOf, text, widthOf, wordsOf } from '../kit.mjs'

const LOOK = {
  work: { a: '#15398f', b: '#061a4d', light: '#3f7dff', ink: '#fff', soft: '#ccd8f6', name: '#ccd8f6', value: '#fff', line: '#3f93ff', rim: '#3f93ff', off: '#fff', offA: 0.17, hot: '#d81e27', hotInk: '#fff', dark: '#04123a', edge: '#e4ebf5', bulb: '#fff', halo: '#9cc4ff' },
  ask: { a: '#ffd35c', b: '#f3a01f', light: '#fff6d6', ink: '#141a38', soft: '#4d3606', name: '#4d3606', value: '#141a38', line: '#1b3aa0', rim: '#1b3aa0', off: '#141a38', offA: 0.22, hot: '#c1121c', hotInk: '#fff', dark: '#141a38', edge: '#ffe08a', bulb: '#fffbe6', halo: '#fff1b8' },
  alert: { a: '#c5161f', b: '#8a0710', light: '#ff5a52', ink: '#fff', soft: '#fff0ee', name: '#fff0ee', value: '#fff', line: '#fff', rim: '#a50f18', off: '#fff', offA: 0.24, hot: '#fff', hotInk: '#a90d16', dark: '#570309', edge: '#ffe9e7', bulb: '#ffd9d4', halo: '#ff8a80' },
  done: { a: '#0b8050', b: '#045233', light: '#7dffc4', ink: '#fff', soft: '#eafaf2', name: '#eafaf2', value: '#fff', line: '#fff', rim: '#06673f', off: '#fff', offA: 0.24, hot: '#fff', hotInk: '#a90d16', dark: '#033520', edge: '#dff5ea', bulb: '#e6fff2', halo: '#7fe0b4' },
}
const TRAIN = 108
const DOORS = [15, 43, 71]
// The train from the side, 108 x 30, its nose to the right; 0 0 is the rail under its middle
const train = isOpen => {
  const doors = DOORS.map(x => isOpen
    ? `<rect x="${x - 1}" y="3.500" width="14" height="22" fill="url(#${u}i)" stroke="#1c2740" stroke-width="1.200"/><path d="M${x + 6} 4v21.500" stroke="#c98a1c" stroke-opacity=".55" stroke-width=".9"/><rect x="${x - 5.5}" y="4" width="5.500" height="21.500" fill="url(#${u}b)" stroke="#8793a3" stroke-width=".6"/><rect x="${x + 12}" y="4" width="5.500" height="21.500" fill="url(#${u}b)" stroke="#8793a3" stroke-width=".6"/><path d="M${x - 4.3} 7h3v7h-3zM${x + 13.3} 7h3v7h-3z" fill="#23304a"/>`
    : `<rect x="${x}" y="4" width="12" height="21.500" rx=".8" fill="url(#${u}b)" stroke="#7c8899" stroke-width=".7"/><path d="M${x + 6} 4v21.500" stroke="#7c8899" stroke-width=".8"/><path d="M${x + 1.6} 6.500h3.200v8h-3.200zM${x + 7.2} 6.500h3.200v8h-3.200z" fill="url(#${u}w)"/>`).join('')
  return `<g transform="translate(${-TRAIN / 2} -30)">` +
    // Roof boxes, wheels, body, the dark band of glass with the lit windows, the stripe of the line, the skirt
    `<path d="M10 0v-2q0-1 1-1h20q1 0 1 1v2zM52 0v-2q0-1 1-1h20q1 0 1 1v2z" fill="#6d7888"/>` +
    `<path d="M12 25h20v3.500h-20zM70 25h20v3.500h-20z" fill="#1a2130"/><g fill="#0d121c" stroke="#59667a" stroke-width=".9"><circle cx="16" cy="27.200" r="2.600"/><circle cx="28" cy="27.200" r="2.600"/><circle cx="74" cy="27.200" r="2.600"/><circle cx="86" cy="27.200" r="2.600"/></g>` +
    `<path d="M3.500 0H82C95 0 101.500 6 105.500 15.500L107.500 21Q108.600 26 104 26H2.500Q0 26 0 23.500V3.500Q0 0 3.500 0Z" fill="url(#${u}b)" stroke="#101a33" stroke-opacity=".4" stroke-width=".8"/>` +
    `<path d="M3 5H92.500C97 7 100 10.500 102 15H3Z" fill="#141d31"/>` +
    `<path d="M5 6.500h8v7h-8zM30 6.500h11v7h-11zM58 6.500h11v7h-11z" fill="url(#${u}w)"/>` +
    `<path d="M88 6.300h4C95.600 8 98 10.500 99.600 13.700H88Z" fill="#7fb4e8" fill-opacity=".55"/>` +
    `<path d="M0 17.200H103.500l1.100 2.800H0Z" fill="#2f7bff"/><path d="M0 23H107.700Q107.500 26 104 26H2.500Q0 26 0 23.500Z" fill="#76839a"/>` + doors +
    `<path d="M3.500 .6H82C90 .6 95 3 98.500 6.500" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.200"/><path d="M102.800 19.500l2.800 0 .9 2.300-3.700 0z" fill="#fffbe0"/><path d="M0 20.500h1.600v2.500h-1.600z" fill="#ff4a4a"/></g>`
}
const isOpenAt = mode => mode === 'ask' || mode === 'done'
const defsOf = ({ c, mode }, floor) => flat(`${u}a`, [[0, c.a], [1, c.b]], 0, floor) + glow(`${u}o`, [[0, c.light, mode === 'ask' ? 0.95 : mode === 'done' ? 0.34 : 0.5], [0.45, c.light, mode === 'ask' ? 0.5 : mode === 'done' ? 0.12 : 0.2], [1, c.light, 0]]) +
  grad(`${u}b`, [[0, '#fff'], [0.45, '#eef2f7'], [1, '#b3bfce']]) + grad(`${u}w`, [[0, '#fff3c4'], [1, '#ffd877']]) +
  (isOpenAt(mode) ? grad(`${u}i`, [[0, '#ffd35a'], [1, '#fff3bd']]) + grad(`${u}l`, [[0, '#fffbe6', 0.95], [1, '#fffbe6', 0]]) : '') + (mode === 'work' ? grad(`${u}h`, [[0, '#fff8dc', 0.75], [1, '#fff8dc', 0]], { x2: 1, y2: 0 }) : '') +
  (mode === 'alert' ? glow(`${u}c`, [[0, '#fff'], [0.5, '#ff8b80', 0.7], [1, '#ff2a2a', 0]]) : '')
const wave = k => (1 - Math.cos(2 * Math.PI * k)) / 2

// The train at `tx` on the rail Y, `k` times as large, with its light: the lamps in front at work, what falls out of the doors in a station.
// At work it runs up a little and falls back by `roll` px. `far`: how far the lamps shine, `up`: how high over the rail the light is there, `down`:
// how far the light of the doors falls
const trainAt = (p, tx, Y, k, roll, [far, up, down] = [96, 22 * k, 21 * k]) => {
  const { mode, move } = p, isOpen = isOpenAt(mode), nose = (TRAIN / 2) * k
  const beam = `<path d="M${f1(nose - 3)} ${f1(-9 * k)}L${f1(nose + far)} ${f1(-up)}V${f1(6 * k)}L${f1(nose - 3)} ${f1(-5 * k)}Z" fill="url(#${u}h)"/>`
  const spill = () => DOORS.map(x => { const a = (x + 6 - TRAIN / 2) * k; return `<path d="M${f1(a - 6 * k)} ${f1(-5 * k)}H${f1(a + 6 * k)}L${f1(a + 15 * k)} ${f1(down)}H${f1(a - 15 * k)}Z" fill="url(#${u}l)"/>` }).join('')
  const body = `<g transform="scale(${k})">${train(isOpen)}</g>`
  return `<g transform="translate(${f1(tx)} ${Y})">${mode === 'work' ? `<g ${move('t', 8, 32, q => `transform:translateX(${f1(roll * wave(q))}px)`)}>${beam}${body}</g>` : body + (isOpen ? spill() : '')}</g>`
}
// The lamps of the tunnel go by from `from` to `to` at the height y, fading at both ends
const lampsAt = (p, from, to, y, size = 1) => {
  const step = 60 * size
  return `<mask id="${u}m" maskUnits="userSpaceOnUse" x="${f1(from)}" y="${f1(y - 4)}" width="${f1(to - from)}" height="8"><rect x="${f1(from)}" y="${f1(y - 4)}" width="${f1(to - from)}" height="8" fill="url(#${u}f)"/></mask>` + grad(`${u}f`, [[0, '#fff', 0], [0.3, '#fff'], [0.7, '#fff'], [1, '#fff', 0]], { x2: 1, y2: 0 }) +
    `<g mask="url(#${u}m)"><path ${p.move('p', 2, 1, k => `transform:translateX(${f1(-step * k)}px)`)} d="${many((to - from) / step + 2, i => `M${f1(from + i * step)} ${f1(y)}h${f1(16 * size)}`)}" stroke="#d7e6ff" stroke-width="2.400" stroke-linecap="round" stroke-opacity=".75"/></g>`
}
// The line from the left edge to x1, `L` px thick, lit up to `lit`, with the stops at `at(i)`; many of them are only ticks
const lineOf = (p, Y, L, end, lit, at, { isBar } = {}) => {
  const { c, mode, n, done, now, move } = p, cy = Y + L / 2, r = L * 0.68
  const breath = now < 0 || mode === 'alert' ? '' : move('n', 2.5, 10, k => `opacity:${(1 - 0.6 * wave(k)).toFixed(3)}`)
  return rect(0, Y, end, L, c.off, `fill-opacity="${c.offA}"`) + (lit > 0 ? rect(0, Y, lit, L, c.line) + rect(0, Y, lit, 1.2, '#fff', 'fill-opacity=".45"') : '') + many(isBar ? 0 : n, i => {
    const x = f1(at(i)), live = i === now ? breath : ''
    if (n > 12) return i < done ? '' : `<path d="M${x} ${Y + 1.5}v${L - 3}" stroke="${c.off}" stroke-width="2.500" stroke-opacity="${i === now ? 1 : 0.6}" ${live}/>`
    if (i < done) return `<circle cx="${x}" cy="${cy}" r="${f1(r * 1.18)}" fill="${c.rim}"/><circle cx="${x}" cy="${cy}" r="${f1(r * (c.rim === c.line ? 0.66 : 0.88))}" fill="#fff"/>`
    return `<circle cx="${x}" cy="${cy}" r="${f1(r)}" fill="${c.b}"/><circle cx="${x}" cy="${cy}" r="${f1(r)}" fill="none" stroke="${c.off}" stroke-width="2.400" stroke-opacity="${i === now ? 1 : 0.5}" ${live}/>`
  })
}

// Under the pointer the train carries the word on a lit sign on its side, as its last stop
const signAt = (p, x, y, t, size) => {
  const wide = widthOf(t, 'segoe700', size) + size * 1.1
  return p.shine(x, y, wide * 1.4, size * 3, 0.7) + rect(x - wide / 2, y - size * 0.74, wide, size * 1.48, '#0a0f1c', 'rx="3" stroke="#ffd35a" stroke-width="1.200"') + text(x, y + size * 0.36, t, { size, font: 'segoe700', fill: '#ffd35a', anchor: 'middle' })
}

// The compact form and the other faces: the head of the train at the left, large, on the line that goes on under the words
const station = p => {
  const { w, face, low, mode, c, isSmall, edge, n, done, high, url } = p
  const [k, nose, Y, L] = low ? [1.2, 66, 53, 8] : isSmall ? [1.8, 100, 116, 10] : [2.5, w < 700 ? 150 : 164, 116, 10]
  const floor = Y + L, tx = nose - (TRAIN / 2) * k, isAsk = face === 'ask'
  const x0 = nose + (low ? 18 : 28), x1 = w - edge - 8, at = i => (n === 1 ? x1 : x0 + (i * (x1 - x0)) / (n - 1))
  const end = isAsk ? p.words.left - 12 : n ? x1 : w
  return {
    emblem: low ? [6, 4, 60, 56] : [4, Y - 33 * k - 2, nose - 2, 33 * k + 8],
    lights: low ? {} : { wheel: () => signAt(p, nose - 32 * k, Y - 20 * k, '‹ Back', isSmall ? 15 : 17) },
    defs: defsOf(p, floor),
    svg: rect(0, 0, w, floor, url('a')) + oval(nose - 30, Y - 20 * k, low ? 90 : 190, low ? 50 : 100, url('o')) + rect(0, 0, w, 1, '#fff', 'fill-opacity=".3"') + rect(0, floor, w, high - floor, c.dark) +
      lineOf(p, Y, L, end, isAsk ? end : done === n && n ? x1 : done ? at(done - 1) : n ? nose : 0, at, { isBar: isAsk }) + (mode === 'work' ? lampsAt(p, 0, nose + 6, low ? 8 : Y - 33 * k - 8, low ? 0.6 : 1) : '') + trainAt(p, tx, Y, k, low ? 2 : 4, low ? [10, 14, 14] : [isSmall ? 60 : 110, 5, 26]),
  }
}

const scene = p => {
  if (p.low || p.face !== 'main') return station(p)
  const { s, w, mode, c, isSmall, edge: M, high, n, done, move, url } = p
  const Y = 119 // the upper edge of the line, on which the train stands
  const L = 10, k = isSmall ? 0.86 : 1, half = (TRAIN / 2) * k, isOpen = isOpenAt(mode)

  // The line: the first stop leaves room for the train before it, the last one for its nose
  const x0 = M + half + (isSmall ? 0 : 14), x1 = w - M - half, gap = (x1 - x0) / Math.max(1, n - 1)
  const at = i => (n === 1 ? x1 : x0 + i * gap)
  const last = done ? at(done - 1) : Math.max(half * 0.7, at(0) - gap), next = at(Math.min(done, n - 1))
  const tx = !n ? w - M - half - (isSmall ? (mode === 'alert' ? 24 : 0) : w * 0.12) : isOpen ? (done ? last : at(0)) : mode === 'alert' ? Math.min((last + next) / 2, x1 - 30) : (last + next) / 2
  const lit = !n ? 0 : done === n ? x1 : isOpen ? (done ? last : 0) : tx
  const signal = () => `<g transform="translate(${f1(tx + half + 16)} ${Y})"><circle cy="-29" r="34" fill="${url('o')}"/><path d="M-1.500 -18h3v18h-3z" fill="#1b0305"/><rect x="-8" y="-39" width="16" height="25" rx="5" fill="#1b0305" stroke="#fff" stroke-opacity=".35"/><g ${move('s', 1.5, 6, k => `opacity:${(1 - 0.65 * wave(k)).toFixed(3)}`)}><circle cy="-31" r="5" fill="#ff2a2a"/><circle cy="-31" r="5" fill="${url('c')}"/></g><circle cy="-20" r="3.600" fill="#43151a"/></g>`

  // The words, and the tasks at the right
  const { label, head, sub } = wordsOf(s)
  const tasks = n ? figuresOf(s)[0] : null
  const big = isSmall ? 38 : 50
  // All digits are as wide as a zero here, the kit counts a 1 as narrower
  const tw = tasks ? Math.max(widthOf(tasks.value.replace(/\d/g, '0'), 'segoe700', big, -1), 38) : 0
  const room = w - 2 * M - (tw ? tw + (isSmall ? 14 : 26) : 0)
  const roof = Y - 33 * k - 3 // the words end above the train, wherever it stands
  const isLong = isOpen && isLongAsk(s) // the question is the big line then, "Your turn" the small one
  const isTurn = isLong && mode === 'ask'
  const main = mode === 'ask' && !isLong ? label : head
  const under = isTurn ? '' : mode === 'ask' ? head : sub
  // [the small line's baseline, where the big line begins]
  const [yl, top] = isTurn ? [23, isSmall ? 30 : 33] : isOpen ? [0, isLong ? 9 : 11] : mode === 'alert' ? [18, 26] : [25, 31]
  let h1 = fit(main, 'segoe700', isTurn ? { width: room, max: 32, min: 15, lines: 3, height: roof - top, keep: 0.95 }
    : isOpen ? { width: room, max: isLong ? (isSmall ? 28 : 34) : isSmall ? 40 : 52, min: 28, lines: 1 }
      : { width: room, max: isSmall ? 30 : under ? 38 : 40, min: isSmall ? 18 : 22, lines: under ? 1 : 2, height: under ? 44 : 53, lead: 1.1, keep: 0.8 })
  // The long name of an agent: two lines, and what follows from it close under them
  if (mode === 'alert' && h1.isCut) h1 = fit(main, 'segoe700', { width: room, max: 22, min: 15, height: roof - top - 17, lead: 1.1, keep: 0.9 })
  const y1 = isTurn ? top + h1.size * 0.76 : isOpen ? top + h1.size * 0.72 : under ? top + h1.size * 0.74 : h1.lines.length > 1 ? top + h1.size * 0.78 : 36 + h1.size * 0.76
  const low = y1 + (h1.lines.length - 1) * h1.lead
  const h2 = under && fit(under, 'segoe600', isLong ? { width: room, max: 24, min: 15, lines: 3, height: roof - low - 6, keep: 0.9 } : { width: room, max: isOpen ? 24 : 17, min: 15, lines: 1 })
  // The kit's tag is 7 px wider on each side
  const h0 = !isOpen && fit(label, 'segoe600', { width: room - 14, max: isSmall ? 15 : 16, min: 14, lines: 1 })
  const y2 = h2 && low + h2.size * 1.34
  const small = isTurn ? { x: M, y: yl, t: label, size: isSmall ? 18 : 20, font: 'segoe700' } : isOpen ? h2 && { x: M, y: y2 + (h2.lines.length - 1) * h2.lead, t: h2.lines.at(-1), size: h2.size, font: 'segoe600' } : { x: M, y: yl, t: h0.lines[0], size: h0.size, font: 'segoe600' }
  // Where the last line ends, with what hangs under it
  const foot = h2 ? y2 + (h2.lines.length - 1) * h2.lead + h2.size * 0.24 : low + h1.size * 0.24
  const words = {
    left: M, end: M + Math.max(h1.width, h2 ? h2.width : 0, h0 ? h0.width : 0), y: 3, h: Math.max(80, foot - 3), turn: small,
    svg: (isTurn ? text(M, yl, label, { size: small.size, font: 'segoe700', fill: c.ink }) : isOpen ? '' : block(M, yl, h0, { fill: c.soft })) +
      block(M - (h1.size > 40 ? 2 : 1), y1, h1, { font: 'segoe700', fill: c.ink, track: h1.size > 36 ? -0.6 : 0 }) + (h2 ? block(M, y2, h2, { font: 'segoe600', fill: c.ink }) : ''),
  }
  const name = { font: 'segoe600', size: 14 }, tl = w - M - tw, title = { size: isSmall ? 15 : 16 }
  const count = tasks && text(tl - 1, 31 + big * 0.76, tasks.value, { size: big, font: 'segoe700', fill: c.ink, track: -1 })
  const things = [
    // The lower row stands as close as in the compact form, else its tags would touch the line
    ...pairs({ ...p, low: true }, rowOf(s, M, w - 2 * M, { name, value: { font: 'segoe700', size: isSmall ? 20 : 21 }, skip: ['plan'], gap: [isSmall ? 14 : 20, 64], pad: 8 }), 167, { name, value: { font: 'segoe700', size: isSmall ? 20 : 21 } }),
    ...(tasks ? [{ key: 'plan', left: tl, width: tw, y: 6, h: 72, svg: text(tl, 25, 'Tasks', { ...title, fill: c.soft }) + count,
      light: () => p.shine(tl + tw / 2, 44, tw / 2 + 30, 44, 0.42) + p.arrow(tl, 25, 'Tasks', title, c.ink) + count + p.glint(tl, 39 + big * 0.76, tw) }] : []),
  ]
  // A question over the train takes the place of its roof
  const from = Math.max(0, tx - half - 2), roofAt = s.ask && from < words.end + 10 ? Math.max(Y - 34, foot + 1) : Y - 34
  return {
    emblem: [from, roofAt, Math.min(w, tx + half + 4) - from, Y + 12 - roofAt], words, things, lights: { wheel: () => signAt(p, tx, Y - 20 * k, 'More ›', 14) },
    defs: defsOf(p, 176) + grad(`${u}v`, [[0, '#fff', 0.1], [1, '#fff', 0]], { x2: 0.5, y2: 1 }),
    svg: rect(0, 0, w, 176, url('a')) + `<g clip-path="${url('e')}">${oval(tx, Y - 12, isOpen ? 230 : 190, isOpen ? 96 : 70, url('o'))}</g><clipPath id="${u}e">${rect(0, 0, w, 176, '#000')}</clipPath>` + rect(0, 0, w, 1, '#fff', 'fill-opacity=".3"') + rect(0, 176, w, high - 176, c.dark) +
      (mode === 'work' ? lampsAt(p, tx - 190, tx + 190, Y - 21) : '') + lineOf(p, Y, L, n ? x1 + (n > 12 ? 1.5 : 0) : w, lit, at) + (mode === 'alert' ? signal() : '') + trainAt(p, tx, Y, k, Math.min(12, Math.max(3, gap * 0.12))) +
      `<path d="M0 0H${f1(w * 0.44)}L${f1(w * 0.3)} 176H0Z" fill="${url('v')}"/>`,
  }
}

// The head of the train at the platform, as many stops behind it as steps are done
const thumb = p => {
  const { c, url } = p
  return `<defs>${defsOf(p, 72)}</defs>` + rect(0, 0, 160, 72, url('a')) + oval(96, 34, 100, 56, url('o')) + rect(0, 60, 160, 7, c.line) + rect(0, 67, 160, 5, c.dark) + trainAt(p, 142 - (TRAIN / 2) * 1.6, 60, 1.6, 0) + rect(0, 0, 160, 1, '#fff', 'fill-opacity=".3"')
}

export const metro = skin({ look: LOOK, scene, thumb })

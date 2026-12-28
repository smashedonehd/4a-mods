// 10: the lit sign over an airport walkway. The arrow says whose turn it is
import { ease, many, marksOf, pairs, rect, skin, u } from '../base.mjs'
import { block, f1, figuresOf, fit, grad, H, isLongAsk, rowOf, text, widthOf, wordsOf } from '../kit.mjs'

const LOOK = {
  work: { a: '#2a2f37', b: '#1b1f25', tileA: '#363c46', tileB: '#23282f', ink: '#fff', soft: '#b9c1cc', name: '#b9c1cc', value: '#fff', mark: '#fff', plate: '#0f1216', plateInk: '#fff', plateSoft: '#b9c1cc', hot: '#d81e27', hotInk: '#fff', dark: '#14171b', edge: '#eef1f5', bulb: '#fff', halo: '#aab3bf', ground: ['#1b1f25', '#2a2f37', '#1b1f25'] },
  ask: { a: '#ffd83a', b: '#ffbe00', tileA: '#26241c', tileB: '#0f0e0a', ink: '#16130a', soft: '#4a3b00', name: '#4a3b00', value: '#16130a', mark: '#ffcf1a', plate: '#16130a', plateInk: '#ffcf1a', plateSoft: '#e8d9a0', hot: '#c1121c', hotInk: '#fff', dark: '#16130a', edge: '#ffe48a', bulb: '#fffbe0', halo: '#fff3b0', ground: ['#ffbe00', '#ffd83a', '#ffbe00'] },
  alert: { a: '#cb1822', b: '#a70c15', tileA: '#fff', tileB: '#f0e9e8', ink: '#fff', soft: '#ffeceb', name: '#ffeceb', value: '#fff', mark: '#cc1720', plate: '#7c060d', plateInk: '#fff', plateSoft: '#ffcfcc', hot: '#fff', hotInk: '#a90d16', dark: '#5c0409', edge: '#ffe9e7', bulb: '#ffd9d4', halo: '#ff8a80', ground: ['#a70c15', '#cb1822', '#a70c15'] },
  done: { a: '#0a7d4d', b: '#065f39', tileA: '#fff', tileB: '#e6f1eb', ink: '#fff', soft: '#e0f5ea', name: '#e0f5ea', value: '#fff', mark: '#0a7a4b', plate: '#034428', plateInk: '#fff', plateSoft: '#bfe6d3', hot: '#fff', hotInk: '#a90d16', dark: '#03371f', edge: '#dff5ea', bulb: '#e6fff2', halo: '#7fe0b4', ground: ['#065f39', '#0a7d4d', '#065f39'] },
}
const ARROW = 'M-58 -11H16L-16 -43L0 -59L59 0L0 59L-16 43L16 11H-58Z'
// The pictogram, drawn on a 184 px tile
const markOf = ({ mode, c, url, move }) => ({
  work: () => `<clipPath id="${u}c"><path d="${ARROW}"/></clipPath><linearGradient id="${u}s"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".7" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><path d="${ARROW}" fill="#aab3bf"/><g clip-path="${url('c')}"><rect ${move('m', 2.5, 10, k => `transform:translateX(${f1(200 * ease(k))}px)`)} x="-128" y="-64" width="70" height="128" fill="${url('s')}"/></g>`,
  ask: () => `<path d="${ARROW}" fill="${c.mark}" transform="rotate(90)"/>`,
  alert: () => `<path d="M0 -50L58 50H-58Z" fill="${c.mark}" stroke="${c.mark}" stroke-width="18" stroke-linejoin="round"/><path d="M-8.500 -22h17l-3 42h-11Z" fill="#fff"/><circle cy="35" r="8.500" fill="#fff"/>`,
  done: () => `<path d="M-52 4L-18 38L52 -34" fill="none" stroke="${c.mark}" stroke-width="22"/>`,
})[mode]()

// The sign ends 8 px above the buttons, so that they do not hang on its edge
const TALL = 176

const scene = p => {
  if (p.low || p.face !== 'main') return
  const { s, w, mode, c, n, high, url, move } = p
  const isSmall = w < 600
  const T = isSmall ? 112 : w < 700 ? 150 : TALL
  const x = T + (isSmall ? 16 : 26), right = w - (isSmall ? 16 : 22)
  const plate = n && !isSmall ? (w < 700 ? 112 : 132) : 0
  const room = (plate ? w - 14 - plate - 20 : right) - x

  // The words: his turn and "all done" as large as they go, the step in up to two lines. A long question is the big line itself, under a
  // small "Your turn"
  const { label, head, sub } = wordsOf(s)
  const isLong = isLongAsk(s), isQuestion = mode === 'ask' && isLong, isBig = mode === 'done' || (mode === 'ask' && !isLong)
  const isTall = mode === 'alert' && widthOf(head, 'segoe700', 22) > room
  const main = mode === 'ask' && isBig ? label : head, under = mode === 'ask' && isBig ? head : sub
  const line = !isBig && fit(label, isQuestion ? 'segoe700' : 'segoe600', { width: room, max: isQuestion ? 18 : 16, min: 15, lines: 1 })
  const small = under && fit(under, 'segoe600', { width: room, max: !isBig ? 20 : isLong ? 22 : 26, min: 15, lines: !isBig ? 2 : isLong ? 3 : 1, height: isBig ? 56 : 40 })
  const big = fit(main, 'segoe700', isBig
    ? { width: room, max: Math.min(isSmall ? 54 : 66, isLong ? (78 - small.lines.length * small.lead) / 0.72 : 66), min: 30, lines: 1 }
    : isQuestion || isTall ? { width: room, max: 30, min: 15, lines: 3, height: isTall ? 48 : 74, lead: 1.14, keep: 0.9 }
    : { width: room, max: isSmall ? 34 : 42, min: isSmall ? 19 : 20, height: under ? 44 : isSmall ? 62 : 74, lines: under ? 1 : 2, lead: 1.14 })
  const top = isBig ? 0 : label ? 32 : under ? 18 : 30
  const y = isBig ? 26 + big.size * 0.72 : big.lines.length > 1 || under ? top + 8 + big.size * 0.8 : top + 46
  const next = small && y + (big.lines.length - 1) * big.lead + small.size * 1.42
  const words = {
    left: x, end: x + Math.max(big.width, line ? line.width : 0, small ? small.width : 0), y: 10, h: 108,
    turn: isBig ? small && { x, y: next + (small.lines.length - 1) * small.lead, t: small.lines.at(-1), size: small.size, font: 'segoe600' } : label && { x, y: top, t: line.lines[0], size: line.size, font: isQuestion ? 'segoe700' : 'segoe600' },
    svg: (!isBig && label ? block(x, top, line, { font: isQuestion ? 'segoe700' : 'segoe600', fill: isQuestion ? c.ink : c.soft }) : '') +
      block(x, y, big, { font: 'segoe700', fill: c.ink, track: big.size > 40 ? -0.6 : 0 }) + (small ? block(x, next, small, { font: 'segoe600', fill: c.ink }) : ''),
  }

  const name = { font: 'segoe600', size: 14 }, value = { font: 'segoe700', size: isSmall ? 21 : 23 }
  const rowIn = (least, pad, skip, more = 0) => rowOf(s, x, right - x - (plate ? plate + 12 : 0) + more, { name, value, skip, gap: [least, 44], pad })
  // No figure in trouble may be lost: rather the row gets tighter, at last without Tasks (the squares still tell them)
  const loud = list => list.filter(i => i.isHot).length
  const rows = [rowIn(isSmall ? 14 : 18, 8, isSmall ? [] : ['plan']), rowIn(6, 3, isSmall ? [] : ['plan']), rowIn(6, 3, ['plan']), rowIn(3, 2, ['plan'], plate && 8)]
  const row = pairs(p, rows.find(l => loud(l) === loud(figuresOf(s))) ?? rows[2], 158, { name, value })

  // One square for each step, the one at work an empty square that breathes
  const squares = (left, top, wide, ink) => {
    const { n, done, now } = marksOf(p, wide, 3), gap = n > 12 ? 1.5 : 4, cell = (wide - gap * (n - 1)) / n
    return many(n, i => i === now
      ? `<rect ${move('n', 2.5, 10, k => `opacity:${(0.675 + 0.325 * Math.cos(2 * Math.PI * k)).toFixed(3)}`)} x="${f1(left + i * (cell + gap) + (n > 12 ? 0 : 1))}" y="${n > 12 ? top : top + 1}" width="${f1(cell - (n > 12 ? 0 : 2))}" height="${n > 12 ? 10 : 8}" fill="${n > 12 ? ink : 'none'}" ${n > 12 ? '' : `stroke="${ink}" stroke-width="2"`}/>`
      : rect(left + i * (cell + gap), top, cell, 10, ink, i < done ? '' : 'fill-opacity=".24"'))
  }
  // The plate: tasks and the squares. Narrow: the figure goes into the row and the squares under the pictogram
  const px = w - 14 - plate
  const tasks = plate && figuresOf(s)[0]
  const count = tasks && fit(tasks.value, 'segoe700', { width: plate - 24, max: 50, lines: 1 })
  const told = (soft, draw = (x, y, t, o, fill) => text(x, y, t, { ...o, fill })) => draw(px + plate / 2, 46, 'Tasks', { size: 17, anchor: 'middle' }, soft) + text(px + plate / 2, 90 + count.size * 0.36, tasks.value, { size: count.size, font: 'segoe700', fill: c.plateInk, anchor: 'middle', track: -0.5 })
  const things = plate ? [...row, { key: 'plan', left: px + 6, width: plate - 12, y: 14, h: TALL - 28,
    svg: rect(px, 14, plate, TALL - 28, c.plate, 'rx="4"') + `<rect x="${px + 0.5}" y="14.500" width="${plate - 1}" height="${TALL - 29}" rx="3.500" fill="none" stroke="#fff" stroke-opacity=".12"/>` + told(c.plateSoft) + squares(px + 14, 138, plate - 28, c.plateInk),
    light: () => rect(px + 1, 15, plate - 2, TALL - 30, c.plateInk, `rx="4" fill-opacity=".1" stroke="${c.plateInk}" stroke-width="1.500"`) + told(c.plateInk, p.arrow) }] : row

  return {
    emblem: [8, 8, T - 16, plate ? TALL - 16 : 126], words, things,
    defs: grad(`${u}p`, [[0, c.b], [0.18, c.a], [0.55, c.a], [1, c.b]]) + grad(`${u}t`, [[0, c.tileB], [0.3, c.tileA], [1, c.tileB]]),
    svg: rect(0, 0, w, TALL, url('p')) + rect(0, 0, T, TALL, url('t')) + rect(0, TALL, w, high - TALL, c.dark) +
      // The seam between the two panels and the light on the upper edge
      rect(T, 0, 1.5, TALL, '#000', 'fill-opacity=".45"') + rect(T + 1.5, 0, 1, TALL, '#fff', 'fill-opacity=".22"') + rect(0, 0, w, 1, '#fff', 'fill-opacity=".3"') +
      `<g transform="translate(${f1(T / 2)} ${TALL / 2}) scale(${f1((T / H) * 100) / 100})">${markOf(p)}</g>` + (plate ? '' : squares(14, 142, T - 28, c.mark)),
  }
}

const emblem = p => rect(-46, -46, 92, 92, p.c.tileA, 'rx="10"') + rect(-38, -46, 76, 1.5, '#fff', 'opacity=".3"') + `<g transform="scale(.54)">${markOf(p)}</g>`

// The pictogram and a gate, as close as one stands under the sign
const thumb = p => {
  const { c, url } = p
  return '<defs>' + grad(`${u}p`, [[0, c.b], [0.2, c.a], [0.6, c.a], [1, c.b]]) + grad(`${u}t`, [[0, c.tileB], [0.3, c.tileA], [1, c.tileB]]) + '</defs>' +
    rect(0, 0, 160, 72, url('p')) + rect(0, 0, 78, 72, url('t')) + rect(78, 0, 1.5, 72, '#000', 'fill-opacity=".45"') + rect(0, 0, 160, 1, '#fff', 'fill-opacity=".3"') +
    `<g transform="translate(39 36) scale(.46)">${markOf(p)}</g>` + rect(92, 10, 56, 52, c.plate, 'rx="4"') + text(120, 52, 'A', { size: 46, font: 'segoe700', fill: c.plateInk, anchor: 'middle' })
}

export const wayfinding = skin({ look: LOOK, scene, emblem, thumb })

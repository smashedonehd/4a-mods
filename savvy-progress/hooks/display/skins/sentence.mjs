// 2: the display writes it to him: one sentence, its letters pressed into the paper. The caret blinks only when it waits for his typing
import { ease, inline, many, marksOf, rect, skin, u } from '../base.mjs'
import { block, f1, fit, glow, grad, isLongAsk, text, widthOf, wordsOf } from '../kit.mjs'

const PAGE = {
  work: { a: '#263c86', b: '#0d1639', step: '#93a9ea', mark: '#b9c6ef', lip: 0.25, deep: ['#000', 0.32, -1.5],
    ink: '#ffffff', soft: '#b9c6ef', name: '#b9c6ef', value: '#ffffff', hot: '#d81e2b', hotInk: '#ffffff', dark: '#080f28', edge: '#dbe3fb', bulb: '#e6ecff', halo: '#93a9ea' },
  ask: { a: '#fffef6', b: '#fccb62', step: '#1d1503', mark: '#1d1503', lip: 0.9, deep: ['#fff', 0.85, 1.5],
    ink: '#1d1503', soft: '#5a4410', name: '#5a4410', value: '#1d1503', hot: '#cf1a26', hotInk: '#ffffff', dark: '#eeb548', edge: '#1d1503', bulb: '#ffffff', halo: '#fff6da' },
  alert: { a: '#d01b26', b: '#8a0610', step: '#ffc4be', mark: '#ffd6d1', lip: 0.25, deep: ['#000', 0.32, -1.5],
    ink: '#ffffff', soft: '#ffecea', name: '#ffecea', value: '#ffffff', hot: '#ffffff', hotInk: '#a00a13', dark: '#610309', edge: '#ffe6e3', bulb: '#ffe2dd', halo: '#ff9a8e' },
  done: { a: '#0a7d4d', b: '#03462a', step: '#ffffff', mark: '#d6f5e5', lip: 0.25, deep: ['#000', 0.32, -1.5],
    ink: '#ffffff', soft: '#dcf6e8', name: '#dcf6e8', value: '#ffffff', hot: '#ffffff', hotInk: '#a00a13', dark: '#022e1b', edge: '#dcf6e8', bulb: '#e4fff1', halo: '#7fe6b4' },
}
const FONT = 'segoep600'
// Large figures stand at their own widths, a wide "1" would tear a number apart
const OWN = { more: 'style="font-variant-numeric:proportional-nums lining-nums"' }
// The minutes of a trouble are never cut: rather smaller letters and a line more
const whole = (t, font, o) => { const got = fit(t, font, o); return got.isCut ? fit(t, font, { ...o, min: 15, lines: 3 }) : got }
// The px a line goes down for the accent of a capital, so that it does not run into what stands above
const hat = (t, px) => (/[A-Z]\p{M}/u.test(t.normalize('NFD')) ? px : 0)
const blink = p => p.move('c', 1, 8, k => `opacity:${k < 0.6 ? 1 : 0}`)

// The letters are pressed into the paper: their lower edge catches the light, on dark paper the upper one lies in shadow
const pressed = (c, draw, by = 1) => `<g aria-hidden="true" transform="translate(0 ${c.deep[2] * by})" fill-opacity="${c.deep[1]}">${draw(c.deep[0])}</g>${draw(c.ink)}`
// An opening quotation mark, 64 by 45 around 0 0
const quote = fill => `<path d="${[-19, 19].map(x => `M${x + 11} -23C${x - 6} -18 ${x - 14} -6 ${x - 14} 8A13 13 0 1 0 ${x - 1} -5C${x} -11 ${x + 5} -16 ${x + 13} -19Z`).join('')}" fill="${fill}"/>`

// The sign of the display: a quotation mark and the lines after it, the last one is being written
const sign = (p, isBare) => {
  const { c, mode } = p, wide = 58, isAsk = mode === 'ask' && !isBare
  const on = k => ease(k / 0.72), out = k => (k > 0.92 ? 1 - (k - 0.92) / 0.08 : 1).toFixed(2)
  const [pen, tip] = mode === 'work' || p.now >= 0 ? [p.move('w', 4, 32, k => `transform:scaleX(${on(k).toFixed(3)});opacity:${out(k)}`), p.move('v', 4, 32, k => `transform:translateX(${f1(wide * on(k))}px);opacity:${out(k)}`)] : ['', '']
  return `<g transform="translate(-6 -22) scale(1.050)">${pressed({ ...c, ink: c.mark }, quote)}</g>` + rect(-42, 16, 84, 7, c.mark, 'rx="1" fill-opacity=".5"') +
    `<g transform="translate(-42 33)"><g ${pen}>${rect(0, 0, wide, 7, c.mark, 'rx="1" fill-opacity=".5"')}</g>${pen || isAsk ? `<g ${pen ? tip : ''}>${rect(pen ? 3 : wide + 5, -5, 4, 17, c.mark, isAsk ? blink(p) : '')}</g>` : ''}</g>`
}

const scene = p => {
  const { w, high, face, low, mode, c, isSmall, url } = p
  const isMain = face === 'main' && !low, M = isSmall ? 18 : 28
  // The page ends 8 px above the buttons
  const TALL = low ? 66 : (p.words?.high ?? 184) - 8
  const [x, y, size] = low ? [38, 34, 50] : isMain ? [w - M - 17, 29, 38] : isSmall ? [58, 72, 84] : [w < 700 ? 82 : 90, 80, w < 700 ? 98 : 112]
  const got = isMain ? main(p, M, x - 34) : {}
  const half = size / 2 + 3, put = svg => `<g transform="translate(${f1(x)} ${y}) scale(${size / 100})">${svg}</g>`
  return {
    ...got, emblem: [x - half, y - half, half * 2, half * 2],
    defs: glow(`${u}b`, [[0, c.a], [1, c.b]], 'cx=".22" cy="0" r="1.050"') + grad(`${u}s`, [[0, '#fff', 0], [0.8, '#fff'], [1, '#fff', 0]], { x2: 1, y2: 0 }) + (got.defs ?? ''),
    svg: rect(0, 0, w, TALL, url('b')) + rect(0, 0, w, 1, '#fff', `fill-opacity="${c.lip}"`) + rect(0, TALL, w, high - TALL, c.dark) + rect(0, TALL - 1, w, 1, '#000', 'fill-opacity=".12"') + put(sign(p, isMain)) + (got.line ?? ''),
    lights: { ...got.lights, wheel: () => p.shine(x, y, size, size, 0.8) + rect(x - half, y - half, half * 2, half * 2, c.bulb, `rx="8" fill-opacity="${mode === 'ask' ? 0.55 : 0.2}" stroke="${c.ink}" stroke-opacity=".7"`) + put(`<g transform="translate(-6 -22) scale(1.050)">${quote(c.ink)}</g>`) +
      (face === 'main' ? '' : text(x, y + half + 17, '‹ Back', { size: 15, font: 'segoe700', fill: c.ink, anchor: 'middle' })) },
  }
}

// The words and the figures of the main face; the small line on top ends at `right`, before the sign of the display
const main = (p, M, right) => {
  const { s, w, mode, c, isSmall, url } = p
  const room = w - 2 * M, { label, head, sub } = wordsOf(s), { n, done, now } = marksOf(p, room, 4)
  // His turn and "all done" are two short lines of one size; the work and a trouble are one sentence under a small line
  const pair = mode === 'ask' ? [`${label}:`, head] : mode === 'done' && sub ? [head, sub] : null
  // A long question is the sentence, under a small "Your turn:" or "All done"
  const isLong = pair && isLongAsk(s), over = isLong ? pair[0] : pair ? '' : label
  // Two short lines go under the sign at the right, a sentence that begins beside it ends before it
  const wide = room - Math.max(pair && !isLong ? 0 : 38, mode !== 'ask' ? 0 : isSmall ? 14 : 20), bottom = n ? 118 : 128
  let big
  if (isLong) big = fit(pair[1], FONT, { width: wide, max: 35, min: 15, lines: isSmall ? 3 : 2, height: 68, lead: 1.12, keep: 1 })
  else if (pair) {
    const got = fit(pair[1], FONT, { width: wide, max: isSmall ? 43 : n ? 51 : 56, min: 24, lines: 2, height: 65, lead: 1.08, keep: 0.5 })
    big = { ...got, lines: [pair[0], ...got.lines] }
  } else big = (mode === 'alert' ? whole : fit)(head, FONT, { width: wide, max: isSmall ? 46 : sub ? 52 : 62, min: isSmall ? 20 : 23, lines: sub ? 2 : 3, height: sub ? 54 : 74, lead: 1.1, keep: 0.8 })
  const small = !pair && sub && fit(sub, 'segoe400', { width: room, max: isSmall ? 18 : 22, min: 15, lines: 1 })
  const from = over ? 43 + hat(big.lines[0], 6) : 18
  const tall = big.size * 0.72 + (big.lines.length - 1) * big.lead + (small ? small.size * 1.5 : 0)
  const y = from + (bottom - from - tall) / 2 + big.size * 0.72, last = y + (big.lines.length - 1) * big.lead
  const o = { font: FONT, track: f1(-big.size * 0.018), ...OWN }, left = M - big.size * 0.05
  const endOf = t => left + widthOf(t, FONT, big.size, o.track)
  const caret = mode !== 'ask' ? '' : rect(endOf(big.lines.at(-1)) + big.size * 0.12, last - big.size * 0.78, Math.max(3, big.size * 0.075), big.size * 0.96, c.ink, blink(p))
  const line1 = over && fit(over, isLong ? 'segoe700' : 'segoe600', { width: right - M, max: isLong ? 20 : 17, min: 15, lines: 1 })
  const svg = (line1 ? text(M, 34, line1.lines[0], { size: line1.size, font: isLong ? 'segoe700' : 'segoe600', fill: isLong ? c.ink : c.soft }) : '') +
    pressed(c, fill => block(left, y, big, { ...o, fill })) + caret + (small ? text(M, last + small.size * 1.5, small.lines[0], { size: small.size, font: 'segoe400', fill: c.ink }) : '')
  // The arrow stands behind "Your turn", or behind the question that follows "All done"
  const turn = mode === 'done' ? { ...o, x: left, y: last, t: big.lines.at(-1), size: big.size } : line1 ? { x: M, y: 34, t: line1.lines[0], size: line1.size, font: isLong ? 'segoe700' : 'segoe600' } : { ...o, x: left, y, t: big.lines[0], size: big.size }

  // The line of steps: while the work goes on, a light runs over the finished ones into the one at work
  const gap = n > 12 ? 2 : 4, cell = (room - gap * (n - 1)) / Math.max(1, n), edge = (now + 1) * (cell + gap) - gap
  const steps = many(n, i => rect(M + i * (cell + gap), 130, cell, 3, c.step, i < done ? '' : 'fill-opacity=".26"')) +
    (now < 0 ? '' : `<g clip-path="${url('k')}"><g transform="translate(${M} 129)"><g ${p.move('r', 8, 32, k => `transform:translateX(${f1((edge + 40) * ease(k / 0.8) - 200)}px);opacity:${(k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1).toFixed(2)}`)}>${rect(0, 0, 200, 5, url('s'))}</g></g></g>`)
  const reach = Math.max(...big.lines.map(endOf), small ? M + small.width : 0, line1 ? M + line1.width + (mode === 'alert' ? 7 : 0) : 0)
  return {
    line: steps, defs: now < 0 ? '' : `<clipPath id="${u}k">${many(now + 1, i => rect(M + i * (cell + gap), 129, cell, 5, '#000'))}</clipPath>`,
    words: { svg, left: M, end: Math.min(reach, right), y: 8, h: 116, turn },
    things: inline(p, { x: M, y: n ? 159 : 155, room, font: ['segoe400', 'segoe700'], size: 17, gap: [isSmall ? 15 : 18, isSmall ? 24 : 32], pad: 6 }),
    lights: { ask: () => {
      const { x, y, t, ...o } = turn, wide = widthOf(t, o.font, o.size)
      if (mode === 'alert') return p.arrow(x, y, t, o, '#fff').replace('#ffd23c', '#ffe88f')
      // The arrow stands alone: "Your turn:" with anything behind it would come on the tag of a trouble
      return p.shine(x + wide / 2, y - o.size * 0.36, wide * 0.7 + 10, o.size * 0.6 + 14, 0.8) + text(x, y, t, { ...o, fill: c.ink }) + text(x + widthOf(t, o.font, o.size, o.track ?? 0) + o.size * 0.24, y, '›', { ...o, fill: c.ink })
    } },
  }
}

// The quotation mark and the lines after it, as close as they go
const thumb = p => {
  const { c, url } = p
  const line = (y, wide) => rect(80, y, wide, 5, c.mark, 'rx="1" fill-opacity=".5"')
  return `<defs>${glow(`${u}b`, [[0, c.a], [1, c.b]], 'cx=".22" cy="0" r="1.050"')}</defs>` + rect(0, 0, 160, 72, url('b')) + rect(0, 0, 160, 1, '#fff', `fill-opacity="${c.lip}"`) +
    `<g transform="translate(41 37) scale(.96)">${pressed(c, quote)}</g>` + line(19, 64) + line(33, 64) + line(47, 36) + rect(121, 42, 3.5, 15, c.ink)
}

export const sentence = skin({ look: PAGE, scene, thumb, place: p => (p.isSmall ? { x: 114 } : { x: p.w < 700 ? 156 : 176 }) })

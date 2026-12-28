// 6: the alarm clock. A glass with letters and digits as liquid crystal draws them, lit from behind when it is his turn. The symbol says
// whose turn it is: a clock that ticks while the work goes on, the bell, a warning, a tick
import { blend, flat, line, many, marksOf, rect, skin, u } from '../base.mjs'
import { block, f1, figuresOf, glow, grad, isLongAsk, text, widthOf } from '../kit.mjs'
import { arc, key, loud, spread, tell } from './cockpit.mjs'

const LOOK = {
  work: { hi: '#bfc9b3', lo: '#a3ae97', bezel: '#3c423d', ink: '#161d18', soft: '#2b352c', name: '#2b352c', value: '#161d18', hot: '#161d18', hotInk: '#cfd9c3', dark: '#1f2420', edge: '#dfe6da', bulb: '#f6ffe8', halo: '#e4efd2' },
  ask: { hi: '#ffe58c', lo: '#ffb01f', bezel: '#4a3a1c', ink: '#1d1200', soft: '#3b2500', name: '#3b2500', value: '#1d1200', hot: '#1d1200', hotInk: '#ffe58c', dark: '#241a08', edge: '#ffe39a', bulb: '#fffdf0', halo: '#fff3b8' },
  // The tag of a figure and a lit button are of one colour in the base, and one lies on the bright glass, the other on the dark bezel
  alert: { hi: '#ff7261', lo: '#f43f31', bezel: '#5a1c1a', ink: '#1c0201', soft: '#2e0403', name: '#2e0403', value: '#1c0201', hot: '#ffe6e0', hotInk: '#5a0805', dark: '#2b0807', edge: '#ffdcd6', bulb: '#fff1ec', halo: '#ffc2b5' },
  done: { hi: '#a6f7bf', lo: '#4fd784', bezel: '#1c4a33', ink: '#03200f', soft: '#07341b', name: '#07341b', value: '#03200f', hot: '#03200f', hotInk: '#a6f7bf', dark: '#0a2417', edge: '#cdf7dc', bulb: '#f4fff7', halo: '#dbffe6' },
}

// Seven segments; "cold" and "off" are words they can write
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abfgcd', c: 'deg', o: 'cdeg', l: 'def', d: 'bcdeg', f: 'aefg' }
const digit = (ch, x, h) => {
  const [W, t, g] = [h * 0.52, h * 0.135, Math.max(0.4, h * 0.014)]
  const p = pts => `M${pts.map(([a, b]) => `${f1(x + a)} ${f1(b - h)}`).join('L')}Z`
  const hor = y => p([[t / 2 + g, y], [t + g, y - t / 2], [W - t - g, y - t / 2], [W - t / 2 - g, y], [W - t - g, y + t / 2], [t + g, y + t / 2]])
  const ver = (c, a, b) => p([[c, a + g], [c + t / 2, a + t / 2 + g], [c + t / 2, b - t / 2 - g], [c, b - g], [c - t / 2, b - t / 2 - g], [c - t / 2, a + t / 2 + g]])
  const [top, mid, low, l, r] = [t / 2, h / 2, h - t / 2, t / 2, W - t / 2]
  const all = { a: hor(top), g: hor(mid), d: hor(low), f: ver(l, top, mid), b: ver(r, top, mid), e: ver(l, mid, low), c: ver(r, mid, low) }
  return { on: [...SEG[ch]].map(k => all[k]).join(''), off: Object.keys(all).filter(k => !SEG[ch].includes(k)).map(k => all[k]).join('') }
}
// How far one takes the next one on, in heights. A 1 takes half a cell, or "110" would read "1 10"; `digitsWidth` keeps the whole one, so that
// nothing beside it moves as the minutes pass
const STEP = { '/': 0.4, ':': 0.34, 1: 0.36 }
const unitOf = v => (/\d/.test(v) ? /[a-z%]*$/.exec(v)[0] : '')
const unitSize = h => Math.max(13, h * 0.55)
const digitsWidth = (v, h) => [...v.slice(0, v.length - unitOf(v).length)].reduce((a, ch) => a + (ch === '/' ? 0.4 : 0.65) * h, 0) - 0.03 * h + (unitOf(v) ? widthOf(unitOf(v), 'din700', unitSize(h)) : 0)
// A value on the baseline y: the unlit segments, the shadow the lit ones throw on the glass behind, the lit ones
const digits = (v, x, y, h, ink, isPlain) => {
  const unit = unitOf(v)
  let [on, off, cx] = ['', '', 0]
  for (const ch of v.slice(0, v.length - unit.length)) {
    if (ch === '/') on += `M${f1(cx - h * 0.03)} 0h${f1(h * 0.11)}L${f1(cx + h * 0.27)} ${-h}h${f1(-h * 0.11)}Z`
    else if (ch === ':') on += [0.3, 0.7].map(q => `M${f1(cx + h * 0.05)} ${f1(-h * (q - 0.065))}h${f1(h * 0.13)}v${f1(-h * 0.13)}h${f1(-h * 0.13)}Z`).join('')
    else if (ch === '1') on += digit(ch, cx - h * 0.33, h).on
    else { const d = digit(ch, cx, h); on += d.on; off += d.off }
    cx += (STEP[ch] ?? 0.65) * h
  }
  const put = (d, more) => `<path d="${d}" fill="${ink}" ${more}/>`
  return `<g aria-label="${v}" transform="translate(${f1(x)} ${f1(y)}) skewX(-5)">${isPlain ? '' : put(off, 'fill-opacity=".055"') + put(on, `fill-opacity=".17" transform="translate(${f1(1 + h * 0.02)} ${f1(1.4 + h * 0.028)})"`)}${put(on, '')}</g>` +
    (unit ? text(x + cx + h * 0.02, y, unit, { size: unitSize(h), font: 'din700', fill: ink }) : '')
}

// The symbol around 0 0, some 58 by 50, with its shadow on the glass. The hand of the clock has twelve printed places, eleven of them unlit
const BELL = 'M-19 13C-13 8 -13 1 -13 -5C-13 -13 -8 -18 -2.500 -19V-22H2.500V-19C8 -18 13 -13 13 -5C13 1 13 8 19 13ZM-6 16H6A6 6 0 0 1 -6 16Z'
const RINGING = 'M-18 -19A20 20 0 0 0 -21 -5M-25 -24A29 29 0 0 0 -29 -4M18 -19A20 20 0 0 1 21 -5M25 -24A29 29 0 0 1 29 -4'
const HAND = 'M-1.900 -4L-1.300 -13H1.300L1.900 -4Z'
const symbol = ({ mode, c, move }, isPlain) => {
  // It stands still for half a second and jumps: crystal knows no way between
  const tick = mode === 'work' ? move('k', 6, 48, k => `transform:rotate(${30 * Math.floor(k * 12 + 0.001)}deg)`) : ''
  const one = {
    work: () => line('M20 1A20 20 0 1 1 -20 1A20 20 0 1 1 20 1Z', c.ink, 4) + line(`${arc(27.5, -57, -21)}${arc(27.5, 21, 57)}M-13 17.500L-17.500 23.500M13 17.500L17.500 23.500`, c.ink, 5) + `<g transform="translate(0 1)"><path d="M-1.900 2.500V-9H1.900V2.500Z" fill="${c.ink}" transform="rotate(-60)"/><g ${tick}><path d="${HAND}" fill="${c.ink}"/></g><circle r="3" fill="${c.ink}"/></g>`,
    ask: () => `<path d="${BELL}" fill="${c.ink}"/>${line(RINGING, c.ink, 3.5)}`,
    alert: () => line('M0 -21L25 21H-25Z', c.ink, 5.5, 'stroke-linejoin="round"') + `<path d="M-3 -8H3L2 7H-2ZM-2.600 10.500H2.600V15.500H-2.600Z" fill="${c.ink}"/>`,
    done: () => line('M-21 2L-7 16L22 -15', c.ink, 8.5),
  }[mode]()
  const unlit = mode === 'work' && !isPlain ? `<g transform="translate(0 1)" fill="${c.ink}" fill-opacity=".09">${many(12, i => `<path d="${HAND}" transform="rotate(${i * 30})"/>`)}</g>` : ''
  return `${unlit}<use href="#${u}y" opacity=".17" transform="translate(1.800 2.800)"/><g id="${u}y">${one}</g>`
}

// The glass under its bezel, which throws a shadow on it from above and from the left. `swell`: what moves the light behind it
const glassOf = (p, x, y, wide, tall, rx, swell = '') => {
  const { c, url } = p, box = (fill, more = '') => rect(x, y, wide, tall, fill, `rx="${rx}" ${more}`)
  return box(url('m')) + (swell ? box('#ff9a86', `fill-opacity=".35" ${swell}`) : '') + box(url('r')) + box(url('s')) + rect(x, y, 16, tall, url('i'), 'rx="8"') +
    rect(x + 0.5, y + 0.5, wide - 1, tall - 1, 'none', `rx="${rx - 0.5}" stroke="#000" stroke-opacity=".45"`) + line(`M${x + 12} ${y + tall + 0.5}H${f1(x + wide - 12)}`, '#fff', 1, 'stroke-opacity=".16"')
}
const lightsOf = ({ mode, c }) => (mode === 'work' ? grad(`${u}m`, [[0, c.hi], [1, c.lo]]) : glow(`${u}m`, [[0, c.hi], [0.55, blend(c.hi, c.lo, 0.5)], [1, c.lo]], 'cx=".5" cy=".42" r=".66"')) +
  grad(`${u}s`, [[0, '#000', 0.34], [0.05, '#000', 0.12], [0.11, '#000', 0]]) + grad(`${u}i`, [[0, '#000', 0.26], [0.35, '#000', 0.07], [1, '#000', 0]], { x2: 1, y2: 0 }) +
  grad(`${u}r`, [[0.36, '#fff', 0], [0.47, '#fff', 0.13], [0.52, '#fff', 0.13], [0.66, '#fff', 0]], { x2: 1, y2: 0.35 })

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, n, high, url, move } = p
  const isMain = face === 'main' && !low
  // A trouble: the light behind the glass swells and falls, slowly
  const swell = mode === 'alert' ? move('a', 4, 16, k => `opacity:${(0.5 + 0.5 * Math.cos(2 * Math.PI * k)).toFixed(3)}`) : ''
  // On the other faces the glass ends where the ground of the buttons begins; the compact one runs out over the upper edge
  const [top, foot] = low ? [-8, 63] : [6, isMain ? 172 : face === 'ask' ? p.words.high - 8 : 122]
  const glass = rect(0, 0, w, high, url('z')) + rect(0, 0, w, 1, '#fff', 'fill-opacity=".22"') + glassOf(p, 6, top, w - 12, foot - top, 12, swell)
  const defs = flat(`${u}z`, [[0, c.bezel], [1, c.dark]], 0, 176) + lightsOf(p)
  const put = (x, y, k) => `<g transform="translate(${f1(x)} ${f1(y)}) scale(${k})">${symbol(p)}</g>`
  // Under the pointer the symbol gets a frame, as crystal marks what is chosen: a light over it would bleach its ink
  const lit = (x, y, wide, tall, pill) => p.shine(x, y, wide * 0.9, tall * 0.9, 0.22) + rect(x - wide / 2, y - tall / 2, wide, tall, 'none', `rx="8" stroke="${c.ink}" stroke-width="2"`) + (pill ? key(p, ...pill, c.ink, wide < 44 ? 56 : 66) : '')
  if (!isMain) {
    const [x, y, k, wide] = low ? [38, 32, 0.86, 54] : isSmall ? [55, 64, 1.2, 82] : w < 700 ? [76, 64, 1.65, 112] : [88, 64, 1.75, 118]
    return { defs, svg: glass + put(x, y, k), emblem: [x - wide / 2, low ? 5 : y - 50, wide, low ? 54 : 100], lights: { wheel: () => lit(x, y, wide, low ? 54 : 100, !low && [x, 106, '‹ Back']) } }
  }

  // Tasks stand where the time stands on a clock, under them a block for each step: the one at work blinks as what is being set does
  const x = isSmall ? 20 : 28, right = w - x
  const h = n && Math.min(isSmall ? 40 : w < 700 ? 52 : 60, (isSmall ? 100 : w < 700 ? 134 : 156) / digitsWidth(s.plan.value, 1))
  const wide = n && digitsWidth(s.plan.value, h) + h * 0.09, px = right - wide
  const marks = marksOf(p, wide, 3), gap = marks.n > 12 ? 1.5 : isSmall ? 3 : 5, cell = (wide - gap * (marks.n - 1)) / marks.n
  const [stepY, stepH] = isSmall ? [92, 10] : [138, 22]
  const box = (i, more, d = 0) => rect(px + i * (cell + gap) + d, stepY + d, cell - d * 2, stepH - d * 2, c.ink, more)
  const steps = many(marks.n, i => {
    if (i === marks.now) { const blink = move('b', 2, 8, k => `opacity:${k > 0.56 && k < 0.94 ? 0.12 : 1}`); return marks.n > 12 ? box(i, blink) : box(i, `${blink} fill-opacity="0" stroke="${c.ink}" stroke-width="2"`, 1) }
    return i < marks.done ? `<g transform="translate(1.500 2.200)">${box(i, 'fill-opacity=".17"')}</g>${box(i)}` : box(i, 'fill-opacity=".09"')
  })
  const count = (ink, draw = (x, y, t, o, fill) => text(x, y, t, { ...o, fill }), isPlain) => draw(px, isSmall ? 28 : 31, 'Tasks', { size: isSmall ? 14 : 15, font: 'din700' }, ink) + digits(s.plan.value, px, h + (isSmall ? 40 : 46), h, c.ink, isPlain)

  // The symbol keeps one place between the words and the time; without a plan it stands where the time would
  const [sx, sy, k] = n ? (w < 600 ? [px - 31, 52, 0.62] : [px - 62, 56, 1.05]) : isSmall ? [right - 34, 56, 1.1] : [right - 62, 88, 2.1]
  const [half, tall] = n ? (w < 600 ? [20, 44] : [34, 62]) : [30 * k, 58 * k]

  // The other figures in one row; one in trouble stands in a lit block, as a clock shows what is being set
  const hs = isSmall ? 24 : 29, end = n ? (isSmall ? right : px - 34) : isSmall ? right : right - 140
  const rowIn = (least, pad) => spread(s, x, end - x, i => Math.max(widthOf(i.name, 'din700', 14), digitsWidth(i.value, hs) + hs * 0.09) + (i.isHot ? pad * 2 : 0), [least, 46], { extra: isSmall ? [] : ['minor', 'chats'] }).map(i => ({ ...i, pad: i.isHot ? pad : 0 }))
  const rows = [rowIn(isSmall ? 14 : 18, 8), rowIn(12, 4), rowIn(6, 2)]
  const row = (rows.find(l => loud(l) === loud(figuresOf(s))) ?? rows[1]).map(i => {
    const tile = (more = 0) => rect(i.left, 109, i.width + more, 56, c.ink, 'rx="3"')
    const put = (ink, draw, isPlain) => draw(i.left + i.pad, 124, i.name, { size: 14, font: 'din700' }, ink) + digits(i.value, i.left + i.pad, 160, hs, i.isHot ? c.hi : c.ink, isPlain)
    return {
      key: i.key, left: i.left, width: i.width, y: 108, h: 58,
      svg: (i.isHot ? rect(i.left + 1.5, 111.5, i.width, 56, c.ink, 'rx="3" fill-opacity=".17"') + tile() : '') + put(i.isHot ? c.hi : c.soft, (x, y, t, o, fill) => text(x, y, t, { ...o, fill }), i.isHot),
      light: () => i.isHot ? tile(12 - i.pad) + rect(i.left, 109, i.width + 12 - i.pad, 56, c.hi, 'rx="3" fill-opacity=".16"') + put('#fff', p.arrow, true)
        : p.shine(i.left + i.width / 2, 138, i.width / 2 + 30, 40, 0.95) + put(c.ink, p.arrow, true) + p.glint(i.left, 165, i.width, c.ink),
    }
  })
  const things = n ? [...row, {
    key: 'plan', left: px, width: wide, y: 12, h: isSmall ? 94 : 154,
    svg: count(c.soft) + steps,
    light: () => p.shine(px + wide / 2, h * 0.5 + 44, wide * 0.8, 62, 0.95) + count(c.ink, p.arrow, true) + p.glint(px, stepY + stepH + 3, wide, c.ink),
  }] : row

  const shade = (sx, sy, got, o) => `<g aria-hidden="true" fill-opacity=".17">${block(sx + 0.4 + got.size * 0.032, sy + 0.6 + got.size * 0.05, got, o)}</g>${block(sx, sy, got, o)}`
  const isLong = mode === 'ask' && isLongAsk(s)
  const words = tell(s, { x, y: isSmall ? (isLong ? 15 : 17) : isLong ? 18 : 19, room: sx - half - 18 - x, height: loud(figuresOf(s)) ? 79 : 82, font: 'din700', font2: 'din700', ink: c.ink, soft: c.soft, max: isSmall ? 34 : mode === 'alert' ? 40 : 44, most: isSmall ? 48 : 64, draw: shade })
  return {
    defs, svg: glass + put(sx, sy, k), emblem: [sx - half, sy - tall / 2, half * 2, tall], words: { ...words, y: 12, h: 92 }, things,
    lights: { wheel: () => lit(sx, sy, half * 2, tall, [sx - (half < 24 ? 4 : 0), sy + tall / 2 + (n ? 2 : -8), 'More ›']) },
  }
}

// A corner of the clock: the symbol and huge digits that tell no figure of the state
const thumb = p => '<defs>' + grad(`${u}z`, [[0, p.c.bezel], [1, p.c.dark]]) + lightsOf(p) + '</defs>' + rect(0, 0, 160, 72, p.url('z')) + glassOf(p, 5, 5, 172, 62, 9) +
  `<g transform="translate(32 36) scale(.72)">${symbol(p, true)}</g>` + digits('7:30', 60, 56, 40, p.c.ink)

export const lcd = skin({ look: LOOK, font: ['din700', 'din700'], scene, thumb, place: p => ({ x: p.isSmall ? 116 : p.w < 700 ? 152 : 168, end: p.w - (p.isSmall ? 18 : 22) }) })

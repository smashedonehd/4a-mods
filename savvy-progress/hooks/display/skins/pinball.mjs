// 23: the pinball table. The ball is in play while they work, and lies on the raised flipper when the shot is his. The inserts up the
// print are the plan
import { flat, many, mix, oval, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, glow, grad, H, text, widthOf } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const TABLE = {
  work: { wood: ['#4a1a63', '#2c0f45', '#180726'], print: ['#6a2684', '#a2429c', '#2f7f9c'], cap: ['#e9fdff', '#6fd6e6', '#1f6f92'], star: '#f4feff', rubber: '#3fb4cc', bezel: '#eaffff', lamp: ['#f2ffff', '#7ce6f2'], apron: ['#1c1026', '#0a0510'],
    ink: '#fff', soft: '#e7d3f2', name: '#cdb8dc', value: '#fff6e4', ...CHIP, dark: '#0a0510', edge: '#efe0f8', bulb: '#f2ffff', halo: '#7ce6f2' },
  ask: { wood: ['#fff8e0', '#fbd68e', '#c67c31'], print: ['#2f7fb8', '#fff8e4', '#f08a24'], cap: ['#bfe8ff', '#3d9bd6', '#1c5c94'], lit: ['#ffffff', '#ffe27a', '#f0982c'], star: '#fffdf2', rubber: '#2c6f9e', bezel: '#8a4a0c', lens: ['#ffd84a', '#ff8a00'], lamp: ['#fffef2', '#ffd23c'], apron: ['#2b1a10', '#120a06'],
    ink: '#2a1606', soft: '#4a2a0a', name: '#e6cfae', value: '#fff6e4', ...CHIP, dark: '#120a06', edge: '#ffe3ae', bulb: '#fffef2', halo: '#ffd23c' },
  alert: { wood: ['#8d0f19', '#5a0810', '#240307'], print: ['#a81822', '#c4323a', '#6d0b13'], cap: ['#5a0b12', '#3a060c', '#1c0306'], star: '#8d2a30', rubber: '#3a060c', bezel: '#ffe6de', lamp: ['#fff0e8', '#ffb09a'], apron: ['#200408', '#0b0103'],
    ink: '#fff', soft: '#ffe4e0', name: '#f0c4c1', value: '#fff6f2', hot: '#fff', hotInk: '#a90d16', dark: '#0b0103', edge: '#ffe4e0', bulb: '#fff0e8', halo: '#ff8a70' },
  done: { wood: ['#e6fff0', '#97e6bd', '#2c9a6c'], print: ['#0f9a66', '#f6fff0', '#0b6a48'], cap: ['#c9ffe0', '#1fae74', '#0b6a48'], lit: ['#ffffff', '#c9ffd9', '#3fbf86'], star: '#ffffff', rubber: '#0b6a48', bezel: '#0b6a48', lens: ['#3fe09a', '#0a9a5c'], lamp: ['#ffffff', '#e2ffd0'], apron: ['#06402c', '#021f16'],
    ink: '#04382a', soft: '#0b4a39', name: '#c6ead9', value: '#f4fff6', ...CHIP, dark: '#021f16', edge: '#d5f0e4', bulb: '#fff', halo: '#e2ffd0' },
}
const put = (x, y, more, inner) => `<g transform="translate(${f1(x)} ${f1(y)})${more ? ` ${more}` : ''}">${inner}</g>`
const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`

// ---- The way of the ball: beat, place, how it gets there. A kick up to the slingshot, over to the bumper, down on the flipper, along it, a
// kick against the bumper from below, over to the other flipper; then the same mirrored. In the compact form there are no slingshots
const up = t => t * (1.6 - 0.6 * t), down = t => t * (0.5 + 0.5 * t)
const START = [0, 74.8, 80.3], END = [133.2, 80.3]
const playOf = (half, hits) => {
  const beats = half.at(-1)[0] * 2, way = [START, ...half, ...half.map(([b, x, y, e]) => [b + beats / 2, 208 - x, y, e])]
  return { ...hits, beats, at: b => {
    const i = Math.max(1, way.findIndex(q => q[0] >= b)), [a, x1, y1] = way[i - 1], [z, x2, y2, e] = way[i], k = e((b - a) / (z - a))
    return [mix(x1, x2, k), mix(y1, y2, k)]
  } }
}
const WHOLE = playOf([[7, 46, 38, up], [10, 63, 41, t => t], [16, 57.6, 70, down], [25, 85, 86.5, down], [28, 100, 73.7, up], [32, ...END, down]], { bump: [10, 28, 42, 60], left: [0, 25], right: [32, 57] })
const LOW = playOf([[4, 97, 73.4, up], [9, 141.8, 75.1, down], [16, ...END, down]], { bump: [4, 20], left: [0], right: [16] })
// What a hit sets off, beat by beat after it
const FLASH = [1, 0.85, 0.66, 0.48, 0.32, 0.18, 0.08], KICK = [0, -20, -28, -14]

// ---- The things on the table, each around its 0 0
const BAT = 'M0 -10.500L60 -6.500A6.500 6.500 0 0 1 60 6.500L0 10.500A10.500 10.500 0 0 1 0 -10.500Z'
const SLING = 'M10 14L10 48L34 64Z'
const STAR = 'M' + Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, q = i % 2 ? 7.5 : 17; return `${f1(Math.cos(a) * q)} ${f1(Math.sin(a) * q)}` }).join('L') + 'Z'
const thingsOf = ({ mode, c, url }) => ({
  defs: grad(`${u}f`, [[0, '#fffdf5'], [0.55, '#efe6d2'], [1, '#b9a98c']]) + grad(`${u}c`, [[0, '#ffffff'], [0.4, '#aeb8c6'], [0.55, '#4d5666'], [1, '#d5dde8']]) +
    grad(`${u}b`, [[0, '#ffffff'], [0.32, '#cfd8e4'], [0.5, '#6d788a'], [0.57, '#20252f'], [0.72, '#5d6675'], [1, '#dfe7f0']]) + glow(`${u}r`, [[0, '#000', 0], [0.72, '#000', 0], [1, '#05070d', 0.6]]) +
    glow(`${u}k`, [[0, c.cap[0]], [0.55, c.cap[1]], [1, c.cap[2]]]) + glow(`${u}l`, [[0, c.lamp[0], 0.7], [0.4, c.lamp[1], 0.32], [1, c.lamp[1], 0]]) + glow(`${u}s`, (c.lit ?? c.cap).map((v, i) => [[0, 0.55, 1][i], v])),
  // Polished steel: the light of the table above, the dark of the room at the horizon
  ball: () => oval(4, 7, 15, 14.3, '#000', 'fill-opacity=".34"') + oval(0, 0, 15, 15, url('b')) + oval(0, 0, 15, 15, url('r')) + oval(-4.5, -6.5, 4.2, 2.6, '#fff', 'transform="rotate(-32 -4.500 -6.500)"') + oval(5.5, 7, 3, 1.4, '#fff', 'fill-opacity=".45" transform="rotate(-40 5.500 7)"'),
  // A cap with a star on it; `flash` is what lies over the cap when the ball hits
  bumper: (flash = '') => oval(5, 9, 27, 26, '#000', 'fill-opacity=".3"') + oval(0, 0, 27, 27, url('c')) + oval(0, 0, 23.5, 23.5, url('k')) + flash + path(STAR, c.star, `stroke="${c.cap[2]}" stroke-width="1.200" stroke-linejoin="round"`) +
    '<path d="M-17 -11A20.500 20.500 0 0 1 5 -19.500" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.200" stroke-linecap="round"/>',
  // A tapered bat with a rubber band round it, on a bolt. The right one is mirrored, its shadow is not
  flipper: (turn, side = 1, moving = '') => `<g transform="translate(${3 * side} 6) rotate(${turn})"><path ${moving} d="${BAT}" fill="#000" fill-opacity=".32"/></g><g transform="rotate(${turn})"><g ${moving}><path d="${BAT}" fill="${url('f')}" stroke="${c.rubber}" stroke-width="3.500"/><path d="M2 -6.500L59 -3.600" stroke="#fff" stroke-opacity=".85" stroke-width="1.600" stroke-linecap="round"/></g></g>${oval(0, 0, 5.4, 5.4, url('c'))}<path d="M-3 0H3" stroke="#222" stroke-opacity=".7" stroke-width="1.400"/>`,
  // A slingshot: a lit plastic on three posts with a rubber round them
  sling: (side = 1, flash = '') => path(SLING, '#000', `transform="translate(${3 * side} 6)" stroke="#000" stroke-width="13" stroke-linejoin="round" opacity=".28"`) + path(SLING, 'none', `stroke="${c.rubber}" stroke-width="13" stroke-linejoin="round"`) +
    path(SLING, url('s'), `stroke="${url('s')}" stroke-width="8" stroke-linejoin="round"`) + (flash && path(SLING, c.lamp[0], `stroke="${c.lamp[0]}" stroke-width="8" stroke-linejoin="round" ${flash}`)) + (mode === 'alert' ? '' : '<path d="M7.500 13V46" stroke="#fff" stroke-opacity=".7" stroke-width="1.600" stroke-linecap="round"/>'),
})

// ---- The figures on score reels: names in print, each value on drums of its own. One in trouble lies with its reel on a chip
const reels = (p, y) => {
  const { s, w, c, mode, isSmall, font: [semi, bold], url } = p
  const edge = isSmall ? 16 : 22, room = w - edge * 2
  const lists = [...[['minor', 'chats'], ['chats'], ['minor'], []].map(e => figuresOf(s, 9, e)), ...[5, 4, 3, 2, 1].map(n => figuresOf(s, n))]
  const hot = lists[0].filter(i => i.isHot)
  const lay = (k, list) => {
    const name = Math.max(13, 14 * k), pad = 8 * k
    const px = i => (i.key === 'plan' ? (isSmall ? 20 : 24) : isSmall ? 17 : 19) * k
    const nameOf = i => widthOf(i.name, semi, name) + 7 * k
    const reelOf = i => widthOf(i.value, bold, px(i)) + 12 * k
    const wide = i => nameOf(i) + reelOf(i) + (i.isHot ? pad * 2 - 4 : 0)
    const between = (room - list.reduce((a, i) => a + wide(i), 0)) / Math.max(1, list.length - 1)
    return { k, name, pad, px, nameOf, reelOf, wide, list, between: Math.min(40, between), isGood: between >= (isSmall && !hot.length ? 20 : 14) && hot.every(h => list.some(i => i.key === h.key)) }
  }
  const o = [1, 0.95, 0.9].flatMap(k => lists.map(l => lay(k, l))).find(l => l.isGood) ?? lay(0.85, hot.length ? hot : lists.at(-1))
  let to = edge
  return o.list.map(i => {
    const left = to, width = o.wide(i), size = o.px(i), x = left + (i.isHot ? o.pad : 0), rx = x + o.nameOf(i), rw = o.reelOf(i), inset = 6 * o.k
    const tall = i.key === 'plan' ? 32 : 27, top = y - tall / 2, ink = i.isHot ? c.hotInk : c.name
    to += width + o.between
    let cut = rx + inset
    const seams = [...i.value].slice(0, -1).map(ch => { cut += widthOf(ch, bold, size); return `M${f1(cut)} ${top}v${tall}` }).join('')
    const told = (fill, value) => text(x, y + 5, i.name, { size: o.name, font: semi, fill }) + value
    const value = text(rx + inset, y + size * 0.36, i.value, { size, font: bold, fill: c.value })
    const chip = (fill, more = 0, a = 1) => rect(left, y - 16.5, width + more, 33, fill, `rx="4" fill-opacity="${a}"`)
    return {
      key: i.key, left, width, y: y - 17, h: 34,
      svg: (i.isHot ? chip(c.hot) : '') + rect(rx, top, rw, tall, url('d'), 'rx="2"') + `<path d="${seams}" stroke="#000" stroke-opacity=".55"/><path d="M${f1(rx + 1)} ${top + tall + 0.6}h${f1(rw - 2)}" stroke="#fff" stroke-opacity=".28"/>` + told(ink, value),
      // Under the pointer the lamp behind the drums goes on
      light: () => {
        const reel = rect(rx, top, rw, tall, c.bulb, `rx="2" fill-opacity=".2" stroke="${c.bulb}" stroke-width="1.500"`) + value
        const arrow = fill => text(rx + rw + 3.5, y + 5, '›', { size: 15, font: 'segoe700', fill })
        return i.isHot ? rect(left + width - 5, y - 16.5, 14, 33, c.hot, 'rx="4"') + chip(mode === 'alert' ? c.hotInk : '#fff', 9, mode === 'alert' ? 0.1 : 0.2) + told(ink, reel) + arrow(ink)
          : p.shine(left + width / 2, y, width / 2 + 24, 24, 0.42) + told(c.value, reel) + arrow(c.value)
      },
    }
  })
}

const scene = p => {
  const { s, w, low, face, mode, c, isSmall, n, done, now, url, move, high } = p
  const isMain = face === 'main', isLit = mode === 'ask' || mode === 'done', isPlay = mode === 'work'
  const [EDGE, k, dx, dy] = low ? [66, 0.38, -3.5, 10] : [135, ...(isSmall ? (isMain ? [0.62, 0, 38] : [0.54, 0, 42]) : w < 700 ? [0.88, 0, 13] : [1, 0, 2])]
  const tx = isSmall ? 140 : w < 700 ? 200 : 228, right = w - (isSmall ? 36 : 70)
  const words = p.words ?? say(s, tx, 22, right - tx, 96, { font: p.font, max: isSmall ? 38 : 52, ink: c.ink, soft: c.soft, rows: 3 })
  const things = p.things ?? reels(p, 157.5)

  const { defs, ball, bumper, flipper, sling } = thingsOf(p)
  const run = low ? LOW : WHOLE
  const play = (name, hits, list, css) => (isPlay ? move(name, run.beats / 8, run.beats, t => css(list[Math.min(...hits.map(h => (Math.round(t * run.beats) - h + run.beats) % run.beats))] ?? 0)) : '')
  const flash = (name, hits) => isPlay && `${play(name, hits, FLASH, v => `opacity:${v}`)} opacity=".3"`
  const kick = (name, hits) => play(name, hits, KICK, v => `transform:rotate(${v}deg)`)
  // Where the ball lies: on the raised flipper, between them, or gone down the middle. In play it goes from the middle, where it stays for people who want no motion
  const spot = { ask: [53, 49], alert: [104, 126], done: [104, 88], work: [104, 77] }[mode]
  const bump = flash('h', run.bump)
  const table = put(dx, dy, `scale(${k})`, (mode === 'alert' ? '' : (low ? '' : oval(14, 40, 52, 58, url('l'), 'opacity=".8"') + oval(194, 40, 52, 58, url('l'), 'opacity=".8"')) + oval(104, 34, 66, 66, url('l'), 'opacity=".8"')) +
    (low ? '' : sling(1, flash('a', [7])) + put(208, 0, 'scale(-1 1)', sling(-1, flash('e', [39])))) + put(104, 32, '', (bump ? oval(0, 0, 50, 50, url('l'), bump) : '') + bumper(bump && oval(0, 0, 23.5, 23.5, c.lamp[0], bump))) +
    put(28, 84, '', flipper(mode === 'ask' ? -20 : 27, 1, kick('p', run.left))) + put(180, 84, 'scale(-1 1)', flipper(27, -1, kick('q', run.right))) +
    put(...spot, '', isPlay ? `<g ${move('x', run.beats / 8, run.beats, t => { const [x, y] = run.at(t * run.beats); return `transform:translate(${f1(x - spot[0])}px,${f1(y - spot[1])}px)` })}>${ball()}</g>` : ball()))

  // The print on the wood: a narrow ring round the flippers, three broad ones far away, and the grain of the wood
  const cx = 104 * k + dx, cy = 32 * k + dy, out = w - 104 * k - 46
  const ring = (r, wide, fill, o) => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="none" stroke="${fill}" stroke-width="${wide}" stroke-opacity="${o}"/>`
  const print = (low ? '' : ring((isSmall && !isMain ? 105 : 112) * k, 4, c.print[1], 0.7)) + (isMain && !isSmall && !low ? c.print.map((v, i) => ring(out + i * 19, 14, v, 0.9)).join('') : '') +
    many(EDGE / 10.4, i => { const y = 6 + i * 10.4 + rnd(i) * 5, q = rnd(i + 30) * 7 - 3; return `<path d="M0 ${f1(y)}C${f1(w * 0.3)} ${f1(y + q)} ${f1(w * 0.6)} ${f1(y - q)} ${w} ${f1(y + q * 0.6)}" fill="none" stroke="${c.wood[2]}" stroke-opacity="${(0.07 + 0.13 * rnd(i + 60)).toFixed(2)}" stroke-width="${f1(0.6 + rnd(i + 90) * 1.4)}"/>` })
  // The rail with its round corner, the glass over the table, and the lamps on the rail: dark while the ball is in play, all lit when the table is his
  const Q = !isMain ? 16 : isSmall ? 40 : 64, count = Math.round((w - Q - 24) / 58)
  const inner = `M0 6H${w - 6 - Q}Q${w - 6} 6 ${w - 6} ${6 + Q}V${EDGE}`, rail = `${inner}H${w + 4}V-4H0Z`
  const glass = path(`M${f1(w * 0.62)} 5h74l${low ? -30 : -62} ${EDGE - 5}h-74ZM${f1(w * 0.62 + 88)} 5h13l${low ? -30 : -62} ${EDGE - 5}h-13Z`, '#fff', `fill-opacity="${isLit ? 0.16 : 0.045}"`)
  const wall = low ? '' : path(rail, '#000', 'fill-opacity=".3" transform="translate(-4 6)"') + path(rail, url('a')) + `<path d="${inner}" fill="none" stroke="#e8eef6" stroke-opacity=".8" stroke-width="1.400"/>` +
    many(count, i => put(16 + ((w - Q - 34) * i) / (count - 1), 5, '', isLit
      ? oval(0, 6, 40, 34, url('l')) + oval(0, 0, 7, 7, url('l')) + oval(0, 0, 2.8, 2.8, '#fff')
      : oval(0, 0, 2.6, 2.6, '#000', 'fill-opacity=".55"') + oval(-0.8, -0.9, 0.8, 0.8, '#fff', 'fill-opacity=".5"')))

  // One insert for each step, finished ones lit: a ladder up the print at the right, in the compact form a row under the words
  const apart = low ? Math.min(17, (w - 100) / Math.max(1, n - 1)) : Math.min(17, 90 / Math.max(1, n - 1))
  const half = low ? 3.6 : Math.min(6.5, apart / 2 - 0.4)
  const insert = !low && n > 12 ? `M-5.500 ${f1(-half)}h11v${f1(half * 1.5)}h-11Z` : `M${low ? -5 : -6} 0L0 ${f1(-half)}L${low ? 5 : 6} 0L0 ${f1(half)}Z`
  const lampAt = i => { const y = 123 - i * apart; return low ? [84 + i * apart, 60] : [isSmall ? w - 19 : cx + Math.sqrt((out + 19) ** 2 - (y - cy) ** 2), y] }
  const lamps = many(isMain ? n : 0, i => put(...lampAt(i), '', i < done
    ? oval(0, 0, low ? 10 : 15, low ? 8 : Math.max(9, half * 2.2), url('l')) + path(insert, url('i'), `stroke="${c.bezel}" stroke-width="${!low && n > 12 ? 0 : 1}" stroke-linejoin="round"`)
    : path(insert, c.apron[1], `fill-opacity="${isLit ? 0.08 : 0.3}"`) + path(insert, 'none', `stroke="${i === now ? c.lamp[0] : c.ink}" stroke-opacity="${i === now ? 1 : 0.5}" stroke-width="${!low && n > 12 ? 0.8 : i === now ? 1.8 : 1}" ${i === now ? move('n', 3, 8, t => `opacity:${(0.625 + 0.375 * Math.cos(2 * Math.PI * t)).toFixed(3)}`) : ''}`)))

  return {
    emblem: low ? [8, 5, 56, 56] : [4, dy + 2, 204 * k, 118 * k], words, things,
    defs: defs + glow(`${u}w`, [[0, c.wood[0]], [0.4, c.wood[1]], [1, c.wood[2]]], `gradientUnits="userSpaceOnUse" cx="${f1(isLit ? w * 0.46 : cx)}" cy="${isLit ? 86 : 46}" r="${f1(w * (isLit ? 0.6 : 0.68))}"`) + flat(`${u}a`, [[0, c.apron[0]], [1, c.apron[1]]], EDGE, low ? 90 : H) +
      glow(`${u}i`, (c.lens ?? c.lamp).map((v, i) => [i ? 0.9 : 0.15, v])) + grad(`${u}d`, [[0, '#000'], [0.14, '#0d0d11'], [0.34, '#36363f'], [0.5, '#57576a'], [0.66, '#36363f'], [0.86, '#0d0d11'], [1, '#000']]),
    svg: rect(0, 0, w, EDGE, url('w')) + print + glass + wall + lamps + table +
      rect(0, EDGE - 5, w, 5, '#000', 'fill-opacity=".22"') + rect(0, EDGE, w, high - EDGE, url('a')) + rect(0, EDGE, w, low ? 2 : 3, url('c')) +
      // The edge of the apron must not run through a question, whose sheet lets it be seen
      (face === 'ask' ? rect(words.left - 12, EDGE - 9, w - p.edge + 20 - words.left, words.high + 1 - EDGE, url('w'), 'rx="10"') : ''),
  }
}

// The bumper, close, and the ball at the flipper
const thumb = p => {
  const { mode, c, url } = p
  const { defs, ball, bumper, flipper } = thingsOf(p)
  const isLit = mode === 'ask' || mode === 'done'
  const [x, y] = { ask: [104, 25], work: [92, 26], alert: [80, 66], done: [104, 25] }[mode]
  return `<defs>${defs}${glow(`${u}w`, [[0, c.wood[0]], [0.5, c.wood[1]], [1, c.wood[2]]], 'cx=".3" cy=".4" r=".8"')}</defs>` + rect(0, 0, 160, 72, url('w')) +
    `<circle cx="44" cy="35" r="62" fill="none" stroke="${c.print[1]}" stroke-width="5" stroke-opacity=".7"/>` + (mode === 'alert' ? '' : oval(44, 35, 70, 60, url('l'))) +
    put(44, 35, 'scale(1.12)', bumper(mode === 'work' ? oval(0, 0, 23.5, 23.5, c.lamp[0], 'opacity=".45"') : '')) + put(146, 40, 'scale(-1 1)', flipper(isLit ? -4 : 27, -1)) + put(x, y, '', ball())
}

export const pinball = skin({ look: TABLE, font: ['din400', 'din700'], scene, thumb, place: ({ isSmall, w }) => (isSmall ? { x: 116, drop: 4 } : { x: w < 700 ? 194 : 220, drop: 4 }) })

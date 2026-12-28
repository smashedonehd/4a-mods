// 16: the lift. The cabin climbs with the tasks; when it is his turn its door stands open and the light falls on the question
import { at, ease, feather, many, marksOf, mix, oval, pairs, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, fit, glow, grad, isLongAsk, rowOf, text, widthOf } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const LIFT = {
  work: { wall: ['#0b3a48', '#0a2e3b'], build: ['#0d3542', '#07212b'], shaft: ['#03141b', '#06222c'], slab: '#1d5060', steel: ['#5f8d9b', '#b9d7de', '#4a7482'], room: ['#e6f7f8', '#a5d3da'], on: '#07303c', lamp: '#bdf0f5', win: '#bfe9ee', dim: '#134250',
    ink: '#fff', soft: '#c0dce3', name: '#b2d1d9', value: '#fff', ...CHIP, dark: '#051a22', edge: '#dcecf0', bulb: '#e2fbff', halo: '#7fd3de' },
  ask: { wall: ['#ffe9a6', '#ffcb4d'], build: ['#3b2a10', '#1f1505'], shaft: ['#1a1104', '#2a1c08'], slab: '#5d4419', steel: ['#a98a4a', '#fff0c2', '#8a6c32'], room: ['#fffef4', '#ffeeb4'], on: '#2c1c02', lamp: '#fff3c4', win: '#ffdf8a', dim: '#54401a',
    ink: '#241703', soft: '#453006', name: '#4d3708', value: '#241703', ...CHIP, dark: '#1f1505', edge: '#ffe6ad', bulb: '#fffef0', halo: '#fff3c4' },
  alert: { wall: ['#bd1721', '#8f0b14'], build: ['#3a070c', '#1e0306'], shaft: ['#140203', '#250407'], slab: '#611219', steel: ['#8a3a3e', '#e6a19c', '#6d2529'], room: ['#d3323a', '#7d0c14'], on: '#fff', lamp: '#ff5a4c', win: '#ffb3aa', dim: '#5a1218',
    ink: '#fff', soft: '#ffe3e0', name: '#ffd3cf', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#1e0306', edge: '#ffe3df', bulb: '#ffd0ca', halo: '#ff6a5c' },
  done: { wall: ['#dff7e6', '#a3e2bd'], build: ['#0a4a35', '#043022'], shaft: ['#02241a', '#05382a'], slab: '#1d7355', steel: ['#5aa386', '#d8f5e6', '#3f8a6d'], room: ['#fbfff6', '#c9f3d6'], on: '#04382a', lamp: '#d9ffe6', win: '#c5f5d8', dim: '#0f5a42',
    ink: '#04382a', soft: '#0b4a39', name: '#0d4d3b', value: '#04382a', ...CHIP, dark: '#043022', edge: '#dcf7ec', bulb: '#f4fff8', halo: '#c5f5d8' },
}

// The cabin: a steel frame, a lit room, the lamp under its roof, the shoes that run on the rails. `to`: where the landing begins when the door
// is open; the room has no right side then and runs on to it. `isBare`: nobody has written on its back wall, one sees what is in there
const cabinOf = ({ c, mode, url, move }, { bx, floor, wide, tall, to, inset: [ix, iy, id], isBare }) => {
  const isOpen = mode === 'ask' || mode === 'done', isStuck = mode === 'alert'
  const by = floor - tall, mid = bx + wide / 2, z = tall / 96
  const [x1, y1, x2, y2] = [bx + 4 * z, by + 6 * z, isOpen ? to + 1 : bx + wide - 4 * z, floor - 6 * z]
  const xe = isOpen ? x2 : x2 - ix
  const face = (d, dark) => `<path d="${d}Z" fill="#000" fill-opacity="${dark}"/>`
  // Panelled walls, a handrail around them, a tiled floor in the light, the buttons
  const bare = () => {
    const [bl, back, rail] = [x1 + ix, y2 - id, floor - tall * 0.4]
    const [ph, pw] = [tall * 0.36, 8 * z]
    const px = Math.min(bx + wide - 4 * z, xe - 4 * z) - pw // on the back wall, also when the cabin is shut
    const seam = x => rect(x, y1 + iy, 1, back - y1 - iy, '#000', 'fill-opacity=".13"') + rect(x + 1, y1 + iy, 1, back - y1 - iy, '#fff', 'fill-opacity=".6"')
    const end = px - 9 * z
    return seam(mid - wide * 0.28) + seam(mid + wide * 0.28) + rect(bl, back - 5 * z, xe - bl, 5 * z, '#000', 'fill-opacity=".1"') +
      `<path d="${many(6, i => `M${f1(mix(bl, xe, (i + 1) / 7))} ${f1(back)}L${f1(mix(x1, x2, (i + 1) / 7))} ${f1(y2)}`)}M${f1(x1 + ix * 0.55)} ${f1(y2 - id * 0.55)}H${f1(x2)}" stroke="#000" stroke-opacity=".16"/>` + oval(mid, y2 - id * 0.5, wide * 0.36, id * 0.36, '#fff', 'opacity=".45"') +
      rect(bl + 1, rail + 5 * z, end - bl - 1, 2 * z, '#000', 'fill-opacity=".1"') + [0.2, 0.8].map(k => rect(mix(bl, end, k) - 1, rail, 2 * z, 5.5 * z, c.steel[2])).join('') +
      `<path d="M${f1(x1 + 1)} ${f1(rail + 3 * z)}L${f1(bl)} ${f1(rail)}H${f1(end)}" fill="none" stroke="${c.steel[2]}" stroke-width="${f1(3 * z)}" stroke-linejoin="round"/><path d="M${f1(x1 + 1)} ${f1(rail + 2.2 * z)}L${f1(bl)} ${f1(rail - 0.8 * z)}H${f1(end)}" fill="none" stroke="${c.steel[1]}" stroke-width="${f1(z)}"/>` +
      rect(px, rail - ph * 0.8, pw, ph, c.steel[2], 'rx="1.500"') + rect(px, rail - ph * 0.8, 0.8, ph, c.steel[1]) + many(4, i => { const r = (i === 3 ? 2 : 1.3) * z; return oval(px + pw / 2, rail - ph * 0.8 + ph * (0.16 + i * 0.22), r, r, i === 3 ? c.lamp : c.build[0]) })
  }
  const inside = rect(x1, y1, x2 - x1, y2 - y1, url('r')) +
    face(`M${f1(x1)} ${f1(y1)}L${f1(x1 + ix)} ${f1(y1 + iy)}V${f1(y2 - id)}L${f1(x1)} ${f1(y2)}`, 0.13) + (isOpen ? '' : face(`M${f1(x2)} ${f1(y1)}L${f1(xe)} ${f1(y1 + iy)}V${f1(y2 - id)}L${f1(x2)} ${f1(y2)}`, 0.09)) +
    face(`M${f1(x1)} ${f1(y2)}L${f1(x1 + ix)} ${f1(y2 - id)}H${f1(xe)}L${f1(x2)} ${f1(y2)}`, isOpen ? 0.17 : 0.24) + face(`M${f1(x1)} ${f1(y1)}L${f1(x1 + ix)} ${f1(y1 + iy)}H${f1(xe)}L${f1(x2)} ${f1(y1)}`, isOpen ? 0.04 : 0.07) +
    // The two leaves of the door on the far side
    rect(mid - 0.6, y1 + iy, 1.2, y2 - y1 - iy - id, '#000', 'fill-opacity=".1"') + rect(mid + 0.6, y1 + iy, 0.8, y2 - y1 - iy - id, '#fff', 'fill-opacity=".35"') +
    `<path d="M${f1(mid - wide * 0.27)} ${f1(y1 + 2.5 * z)}H${f1(mid + wide * 0.27)}L${f1(mid + wide * 0.23)} ${f1(y1 + iy - 2 * z)}H${f1(mid - wide * 0.23)}Z" fill="${isStuck ? c.lamp : '#fff'}" ${isStuck ? move('e', 1.5, 6, k => `opacity:${(0.625 + 0.375 * Math.cos(2 * Math.PI * k)).toFixed(3)}`) : ''}/>` + (isBare ? bare() : '')
  const frame = isOpen ? to - bx + 1 : wide + 2, shoe = 5 * z
  return [[bx - shoe, by + 8 * z], [bx - shoe, floor - 18 * z], ...(isOpen ? [] : [[bx + wide, by + 8 * z], [bx + wide, floor - 18 * z]])].map(([x, y]) => rect(x, y, shoe, 10 * z, c.steel[2], 'rx="1"')).join('') +
    rect(mid - 16 * z, by - 8 * z, 32 * z, 8 * z, url('m'), 'rx="1.500"') + rect(bx - 1, by, frame, tall, url('m'), 'rx="2"') + inside +
    rect(bx - 1, by, frame, 1, '#fff', 'fill-opacity=".55"') + rect(bx - 1, floor - 1.5, frame, 1.5, '#000', 'fill-opacity=".35"')
}
const metal = (c, defs = '') => grad(`${u}m`, [[0, c.steel[0]], [0.35, c.steel[1]], [1, c.steel[2]]], { x2: 1, y2: 0.2 }) + grad(`${u}r`, [[0, c.room[0]], [1, c.room[1]]]) + grad(`${u}s`, [[0, c.shaft[0]], [0.5, c.shaft[1]], [1, c.shaft[0]]], { x2: 1, y2: 0 }) +
  glow(`${u}l`, [[0, c.lamp, 0.7], [0.4, c.lamp, 0.25], [1, c.lamp, 0]]) + defs
// One floor of the shaft: its slab, and a lamp on each side above it
const storey = (c, url, left, right, y, z) => rect(left, y, right - left, 6 * z, c.slab) + rect(left, y, right - left, 1, c.lamp, 'fill-opacity=".35"') +
  [left + 3 * z, right - 3 * z].map(x => oval(x, y - 34 * z, 16 * z, 26 * z, url('l'), 'opacity=".5"') + rect(x - 1.2 * z, y - 44 * z, 2.4 * z, 20 * z, c.lamp, 'rx="1.200"')).join('')

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, edge, n, done, high, url, move } = p
  const isMain = face === 'main' && !low
  const isOpen = mode === 'ask' || mode === 'done', isStuck = mode === 'alert'
  // The building ends at x = P, there the landing begins. FOOT: where the building ends, GROUND: where the wall of the landing does
  const [P, WALL, left, tall, gap] = low ? [66, 5, 13, 42, 4] : isSmall ? [118, 8, 20, 84, 9] : [w < 700 ? 176 : 184, 14, 38, 96, 11]
  const FOOT = low ? 62 : face === 'ask' ? p.words.high - 8 : 176, GROUND = isMain || low || face === 'ask' ? FOOT : 134
  const z = low ? 0.45 : 1
  const right = P - WALL, wide = right - left - gap * 2, bx = left + gap, mid = bx + wide / 2

  // The cabin stands at the floor of the last finished step; where it is stuck, half a floor higher
  const floor = Math.min(mix(low ? 59 : 170, tall + (low ? 9 : 14), n ? done / n : 0), GROUND - 3)
  const by = floor - tall

  // The shaft: while the work goes on the floors pass by, slower at each of them, so the cabin climbs from one to the next
  const F = low ? 54 : 118
  const first = ((floor + (isStuck ? F / 2 : 0)) % F) - F * 2
  const floors = many(5, i => storey(c, url, left, right, first + i * F, z))
  const rails = [left + 6 * z, right - 8 * z].map(x => rect(x, 0, 2 * z, FOOT, c.steel[0]) + rect(x, 0, 0.7, FOOT, c.steel[1], 'fill-opacity=".7"')).join('')
  const cables = [-5, 0, 5].map(d => rect(mid + (d - 0.6) * z, 0, 1.2 * z, Math.max(0, by - 7 * z), c.steel[0])).join('') +
    // At the top floor the wheel comes into sight that the cables run over
    (n && done === n && !low ? oval(mid, 1, 11, 11, c.steel[2]) + oval(mid, 1, 7.5, 7.5, c.shaft[0]) + oval(mid, 1, 3, 3, c.steel[1]) : '')

  // The building's own windows, one for each step, lit where it is finished
  const [W1, WH] = low ? [6, 50] : [16, 146]
  const marks = marksOf(p, WH, 3 * z), apart = (marks.n > 12 ? 1.5 : 4) * z, tallest = (WH - apart * (marks.n - 1)) / marks.n
  const ww = low ? 5 : isSmall ? 8 : 14, wx = (left - ww) / 2
  const windows = many(marks.n, i => {
    const y = W1 + (marks.n - 1 - i) * (tallest + apart), isFine = marks.n > 12 || low
    if (i === marks.now) return `<rect ${move('n', 3, 8, k => `opacity:${(0.65 + 0.35 * Math.cos(2 * Math.PI * k)).toFixed(3)}`)} x="${f1(wx + 0.7)}" y="${f1(y + (isFine ? 0 : 0.7))}" width="${f1(ww - 1.4)}" height="${f1(tallest - (isFine ? 0 : 1.4))}" fill="${marks.n > 12 ? c.win : 'none'}" stroke="${c.win}" stroke-width="${marks.n > 12 ? 0 : low ? 1 : 1.4}"/>`
    const isLit = i < marks.done
    return (isLit && !isFine ? oval(left / 2, y + tallest / 2, ww * 1.5, tallest * 0.95, url('l'), 'opacity=".45"') : '') + rect(wx, y, ww, tallest, isLit ? c.win : c.dim) +
      (tallest > 9 && !low ? rect(wx + ww / 2 - 0.5, y, 1, tallest, c.build[0], 'fill-opacity=".55"') + rect(wx, y + tallest * 0.42, ww, 1, c.build[0], 'fill-opacity=".55"') + rect(wx - 1.5, y + tallest, ww + 3, 1.2, c.steel[0], 'fill-opacity=".5"') : '')
  })

  // On the main face Tasks stand on the back wall of the cabin
  const plan = isMain && n ? figuresOf(s)[0] : null
  const tilted = body => (isStuck ? `<g transform="rotate(-5 ${f1(mid)} ${f1(floor - tall / 2)})">${body}</g>` : body)
  const count = plan && fit(plan.value, 'din700', { width: wide - (isSmall ? 20 : 31), max: isSmall ? 29 : 42, lines: 1 })
  const told = (draw = (x, y, t, o, fill) => text(x, y, t, { ...o, fill })) => draw(mid, by + (isSmall ? 26 : 30), 'Tasks', { size: isSmall ? 14 : 15, font: 'din400', anchor: 'middle' }, c.on) + text(mid, floor - (isSmall ? 20 : 24), plan.value, { size: count.size, font: 'din700', fill: c.on, anchor: 'middle' })
  const inset = low ? [3.5, 3.5, 5] : isSmall ? [5, 6, 8] : [9, 9, 12]
  const cabin = cabinOf(p, { bx, floor, wide, tall, to: P, inset, isBare: !plan })

  // Shut, a leaf of steel stands in the wall between shaft and landing. Beside the opening the landing lies in the shadow of the wall
  const top = by + 6 * z
  const door = isOpen || isStuck ? '' : rect(right + WALL * 0.3, top, WALL * 0.4, tall - 12 * z, url('m')) + rect(right + 1, top - 3 * z, WALL - 2, 3 * z, c.steel[2]) + rect(right + 1, floor - 6 * z, WALL - 2, 3 * z, c.steel[2])
  const reach = low ? 7 : isSmall ? 14 : 24
  const shade = (y, end) => feather(12, 0.92, (e, o) => `<path d="M${P} ${f1(y)}L${f1(P + mix(5 * z, reach, e) * 1.25)} ${end}H${P}Z" fill="${c.build[1]}" fill-opacity="${o}"/>`)
  const landing = isOpen ? shade(top, 0) + (floor - 6 * z < GROUND ? shade(floor - 6 * z, GROUND) : '') : rect(P, 0, 16 * z, GROUND, url('k'))

  const tx = P + (isSmall ? 18 : 32), room = w - edge - tx
  const words = p.words ?? say(s, tx, 17, room, 94, { font: p.font, max: isSmall ? 38 : 52, ink: c.ink, soft: c.soft, rows: 3 })
  // Three troubles at once stand closer, none may drop out
  const loud = list => list.filter(i => i.isHot).length, hot = loud(figuresOf(s))
  const rowIn = isFull => {
    const name = { font: 'din400', size: isFull ? 13 : 14 }, value = { font: 'din700', size: isSmall ? 20 : 23 }
    return { name, value, list: isMain && rowOf(s, tx, room, { name, value, skip: ['plan'], gap: [isFull ? 5 : isSmall ? 14 : 18, 44], pad: isFull ? 4 : 8 }) }
  }
  const loose = rowIn(false), { name, value, list } = isMain && hot > 2 && (room < 330 || loud(loose.list) < hot) ? rowIn(true) : loose
  const things = p.things ?? [...pairs(p, list, 159, { name, value }), ...(plan ? [{ key: 'plan', left: bx + 6, width: wide - 12, y: by, h: tall, svg: tilted(told()),
    // The room is as bright as light can be: under the pointer it gets a shade darker and its frame shines
    light: () => tilted(rect(bx + 4, by + 6, (isOpen ? P - bx + 1 : wide) - 4, tall - 12, c.on, 'fill-opacity=".09"') + rect(bx - 1.5, by - 0.5, isOpen ? P - bx + 2 : wide + 3, tall + 1, 'none', `rx="2.500" stroke="${c.bulb}" stroke-width="2.500"`) + told(p.arrow) + rect(mid - 25, floor - (isSmall ? 13 : 15), 50, 2, c.on, 'rx="1"')) }] : [])]

  // The roof garden behind the last door: grass along the edge, and tall in the corner where no figure stands
  const free = isMain ? w - 24 - (list.length ? list.at(-1).left + list.at(-1).width : 0) : 0
  const blade = (x, tall, lean, half) => `M${f1(x - half)} ${GROUND}Q${f1(x + lean * 0.25 - half * 0.6)} ${f1(GROUND - tall * 0.6)} ${f1(x + lean)} ${f1(GROUND - tall)}Q${f1(x + lean * 0.25 + half)} ${f1(GROUND - tall * 0.5)} ${f1(x + half)} ${GROUND}Z`
  const tuft = (n, from, fill, k) => `<path d="${many(n, i => { const a = rnd(i + from) ** 1.4; return blade(w + 2 - a * Math.min(165, free), (118 - a * 84) * k * (isLongAsk(s) ? 0.55 : 1) * (0.65 + 0.35 * rnd(i + from + 40)), (rnd(i + from + 80) - 0.62) * 60, 4) })}" fill="${fill}"/>`
  const garden = mode !== 'done' || face === 'ask' ? '' : (free > 90 ? tuft(20, 3, '#a5e0bf', 1) + tuft(18, 200, '#74cc9d', 0.8) + tuft(17, 400, '#3fa679', 0.55) : '') +
    ['#6fc798', '#2c9263'].map((fill, k) => `<path d="${many((w - P) / 6, i => blade(P + i * 6 + rnd(i + k * 90) * 5, ((k ? 6 : 8) + rnd(i + 300 + k * 90) * 3) * (low ? 0.6 : 1), (rnd(i + 600) - 0.5) * 9, 3))}" fill="${fill}"/>`).join('')

  // More: with Tasks in the cabin the larger free part of the shaft, above or under it, where the light goes on; else the cabin
  const [sy, sh] = by - 10 > FOOT - floor - 4 ? [2, by - 12] : [floor + 6, FOOT - floor - 8]
  return {
    emblem: low ? [6, 3, 58, 57] : plan ? [left, sy, right - left, sh] : [bx, by, wide, tall], words, things,
    lights: plan ? { wheel: () => rect(left, sy, right - left, sh, c.lamp, 'fill-opacity=".16"') + p.shine(mid, sy + sh / 2, 74, sh * 0.6, 0.9) + text(mid, sy + sh / 2 + 6, 'More ›', { size: 17, font: 'din700', fill: '#fff', anchor: 'middle', more: `stroke="${c.shaft[0]}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"` }) } : {},
    defs: (isOpen ? glow(`${u}w`, [[0, c.room[0]], [0.3, c.wall[0]], [1, c.wall[1]]], `${at} cx="${P}" cy="${f1(by + tall / 2)}" r="${f1((w - P) * 1.05)}"`) : grad(`${u}w`, [[0, c.wall[0]], [1, c.wall[1]]])) + grad(`${u}b`, [[0, c.build[0]], [1, c.build[1]]]) +
      metal(c, grad(`${u}k`, [[0, '#000', 0.4], [1, '#000', 0]], { x2: 1, y2: 0 })) + `<clipPath id="${u}c"><rect x="${left}" width="${right - left}" height="${FOOT}"/></clipPath>`,
    svg: rect(0, FOOT, w, high - FOOT, c.dark) + rect(P, 0, w - P, GROUND, url('w')) + (isOpen ? '' : `<clipPath id="${u}g">${rect(P, 0, w - P, GROUND, '#000')}</clipPath><g clip-path="${url('g')}">${oval(mix(P, w, 0.6), -10, (w - P) * 0.55, low ? 40 : 90, url('l'), 'opacity=".22"')}</g>`) + garden + landing +
      (GROUND < FOOT ? rect(P, GROUND, w - P, FOOT - GROUND, c.dark) : '') + rect(0, 0, P, FOOT, url('b')) + rect(P - 1, 0, 1, GROUND, c.lamp, 'fill-opacity=".25"') + rect(GROUND < FOOT ? P : 0, GROUND, w, 1, c.edge, 'fill-opacity=".35"') +
      `<g clip-path="${url('c')}">${rect(left, 0, right - left, FOOT, url('s'))}<g ${mode === 'work' ? move('f', 6, 48, k => `transform:translateY(${f1(F * mix(k, ease(k), 0.85))}px)`) : ''}>${floors}</g>${rails}${rect(left, 0, 5 * z, FOOT, '#000', 'fill-opacity=".35"')}${cables}</g>` +
      door + tilted(cabin) + windows,
  }
}

// The cabin at a floor, close, with its door to the landing
const thumb = p => {
  const { c, mode, url } = p
  const isOpen = mode === 'ask' || mode === 'done'
  return '<defs>' + metal(c, isOpen ? glow(`${u}w`, [[0, c.room[0]], [0.4, c.wall[0]], [1, c.wall[1]]], `${at} cx="98" cy="38" r="74"`) : grad(`${u}w`, [[0, c.wall[0]], [1, c.wall[1]]])) + '</defs>' +
    rect(0, 0, 160, 72, c.build[1]) + rect(98, 0, 62, 72, url('w')) + rect(8, 0, 84, 72, url('s')) + storey(c, url, 8, 92, 67, 0.9) + [13, 86].map(x => rect(x, 0, 1.8, 72, c.steel[0])).join('') + [-4, 0, 4].map(d => rect(49.5 + d, 0, 1.1, 10, c.steel[0])).join('') +
    (isOpen ? feather(6, 0.9, (e, o) => `<path d="M98 11L${f1(98 + mix(2, 8, e))} 0H98ZM98 62L${f1(98 + mix(2, 8, e))} 72H98Z" fill="${c.build[1]}" fill-opacity="${o}"/>`) : mode === 'alert' ? '' : rect(93.5, 13, 3, 47, url('m'))) +
    `<g ${mode === 'alert' ? 'transform="rotate(-6 50 38)"' : ''}>${cabinOf(p, { bx: 19, floor: 67, wide: 62, tall: 58, to: 98, inset: [6, 6, 8], isBare: true })}</g>` +
    // The arrows beside the door: up is lit
    rect(118, 21, 20, 34, c.build[1], 'rx="4"') + `<path d="M122 35.500L128 27L134 35.500Z" fill="${c.lamp}"/><path d="M122 41L128 49.500L134 41Z" fill="${mode === 'alert' ? c.lamp : c.dim}"/>`
}

export const lift = skin({ look: LIFT, font: ['din400', 'din700'], scene, thumb, place: p => ({ x: p.isSmall ? 131 : p.w < 700 ? 200 : 210, drop: 4 }) })

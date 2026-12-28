// 17: the music player. On the cover the bars play while the work goes on, and stand as "pause" when it is his turn. The timeline has a
// chapter for each step and the playhead where the running one begins
import { at, blend, ease, flat, line, many, marksOf, mix, oval, pairs, rect, skin, u } from '../base.mjs'
import { chatsOf, f1, figuresOf, glow, grad, isLongAsk, rowOf, text, widthOf } from '../kit.mjs'
import { breath, key, loud, tell } from './cockpit.mjs'

const LOOK = {
  work: { a: '#47235f', b: '#17163f', artA: '#b48bff', artB: '#5a37d6', artC: '#22125c', spill: '#a06bff', spillO: 0.34, mark: '#ffffff', markB: '#cdb6ff', bar: '#e9deff',
    ink: '#ffffff', soft: '#cdbfe6', name: '#cdbfe6', value: '#ffffff', hot: '#dd2029', hotInk: '#ffffff', dark: '#120f2c', edge: '#ebe3fa', bulb: '#f1e8ff', halo: '#b48bff' },
  ask: { a: '#ffe6a8', b: '#ffbf5e', artA: '#ffe28c', artB: '#ffb233', artC: '#ee8a10', spill: '#fff6dc', spillO: 0.8, mark: '#ffffff', markB: '#fff1d2', bar: '#5a2d00',
    ink: '#2c1500', soft: '#5f3400', name: '#5f3400', value: '#2c1500', hot: '#c1121c', hotInk: '#ffffff', dark: '#3a1c00', edge: '#ffe3b0', bulb: '#ffffff', halo: '#fff6dc' },
  alert: { a: '#b8141f', b: '#7a070f', artA: '#ff8078', artB: '#e2222d', artC: '#7d0610', spill: '#ff4a45', spillO: 0.2, mark: '#ffffff', markB: '#ffe1de', bar: '#ffffff',
    ink: '#ffffff', soft: '#ffe7e4', name: '#ffe7e4', value: '#ffffff', hot: '#ffffff', hotInk: '#a90d16', dark: '#560309', edge: '#ffe5e2', bulb: '#ffe1de', halo: '#ff9a92' },
  done: { a: '#0a6f45', b: '#04412a', artA: '#8df5bd', artB: '#1fb873', artC: '#056039', spill: '#2fc583', spillO: 0.2, mark: '#ffffff', markB: '#dcfbea', bar: '#eafff4',
    ink: '#ffffff', soft: '#d6f6e6', name: '#d6f6e6', value: '#ffffff', hot: '#ffffff', hotInk: '#a90d16', dark: '#033521', edge: '#d9f7e7', bulb: '#eafff4', halo: '#8df5bd' },
}

// How far each bar falls at four moments of its own beat, in px, and how many seconds that beat is; no two are equally long
const BEAT = [[0, 30, 8, 38], [0, 44, 18, 60], [0, 16, 52, 6], [0, 56, 26, 40], [0, 20, 4, 28]]
const LONG = [3, 2.5, 3.5, 2.75, 3.25]
const FLOOR = 132

// What stands on the cover, drawn on 184 px around 92 92: the bars on a floor that mirrors them, pause, a call, a tick
const markOf = ({ mode, c, url, move }) => ({
  work: () => {
    const bars = many(5, i => `<rect ${move(`q${i}`, LONG[i], LONG[i] * 8, k => { const n = Math.min(3, Math.floor(k * 4)); return `transform:translateY(${f1(mix(BEAT[i][n], BEAT[i][(n + 1) % 4], ease(k * 4 - n)))}px)` })} x="${27 + i * 27}" y="${[74, 40, 58, 30, 82][i]}" width="22" height="150" rx="11" fill="${url('m')}"/>`)
    return `<clipPath id="${u}c"><rect x="-60" width="304" height="${FLOOR}"/></clipPath><g clip-path="${url('c')}">${bars}</g><g transform="matrix(1 0 0 -1 0 ${FLOOR * 2 + 4})" opacity=".3"><g clip-path="${url('c')}">${bars}</g></g>`
  },
  ask: () => ['#7a3500', url('m')].map((fill, i) => `<g fill="${fill}" ${i ? '' : 'fill-opacity=".28" transform="translate(3 6)"'}><rect x="38" y="34" width="42" height="116" rx="9"/><rect x="104" y="34" width="42" height="116" rx="9"/></g>`).join(''),
  alert: () => ['#3d0004', url('m')].map((fill, i) => `<g fill="${fill}" ${i ? '' : 'fill-opacity=".35" transform="translate(3 6)"'}><path d="M77 30H107A7 7 0 0 1 114 38L106 108A7 7 0 0 1 99 114H85A7 7 0 0 1 78 108L70 38A7 7 0 0 1 77 30Z"/><circle cx="92" cy="138" r="16"/></g>`).join(''),
  done: () => ['#02301c', c.mark].map((color, i) => line('M42 96L78 130L144 56', color, 24, `stroke-linecap="round" stroke-linejoin="round" ${i ? '' : 'stroke-opacity=".3" transform="translate(3 6)"'}`)).join(''),
})[mode]()

// The cover, `wide` by `tall` from the corner; its picture `k` times as large as drawn
const cover = (p, wide, tall, k) => {
  const { url, mode } = p, floor = tall / 2 + (FLOOR - 88) * k
  return rect(0, 0, wide, tall, url('t')) + rect(0, 0, wide, tall, url('o')) + `<clipPath id="${u}v"><rect width="${wide}" height="${tall}"/></clipPath><g clip-path="${url('v')}"><g transform="translate(${f1(wide / 2)} ${f1(tall / 2)}) scale(${k}) translate(-92 -92)">${markOf(p)}</g></g>` +
    (mode === 'work' ? rect(0, floor, wide, tall - floor, url('r')) : '')
}
const artOf = ({ c, mode }) => grad(`${u}t`, [[0, c.artA], [0.45, c.artB], [1, c.artC]], { x2: 0.55 }) + glow(`${u}o`, [[0, '#fff', 0.42], [0.5, '#fff', 0.08], [1, '#fff', 0]], 'cx=".22" cy=".08" r=".8"') +
  grad(`${u}m`, [[0, c.mark], [1, c.markB]], mode === 'work' ? { y1: 30, y2: FLOOR, more: at } : {}) + grad(`${u}r`, [[0, c.artC, 0.1], [1, c.artC, 0.95]])
const knobOf = c => glow(`${u}k`, [[0, '#ffffff'], [0.7, '#ffffff'], [1, blend('#ffffff', c.artB, 0.35)]], 'cx=".4" cy=".3" r=".8"')

// The timeline around `y`: full where a step is finished, an outline that breathes where the work is
const timeline = (p, x, long, y, tall, gap, ink, isRound = true) => {
  const { n, done, now } = marksOf(p, long, gap * 2.5)
  const cell = (long - gap * (n - 1)) / n, breathe = now < 0 ? '' : p.move('n', 3, 8, k => breath(0.15, k))
  const box = (i, fill, more = '', d = 0) => rect(x + i * (cell + gap) + d, y - tall / 2 + d, cell - d * 2, tall - d * 2, fill, `${isRound ? `rx="${f1(Math.min(tall, cell) / 2 - d)}" ` : ''}${more}`)
  return many(n, i => i < done ? box(i, ink) : i > now || now < 0 ? box(i, ink, 'fill-opacity=".24"')
    : box(i, ink, `fill-opacity=".5" ${breathe}`) + (tall > 4 ? box(i, 'none', `stroke="${ink}" stroke-width="1.400"`, 0.7) : box(i, ink, 'fill-opacity=".24"')))
}

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, n, done, high, url } = p
  const isMain = face === 'main' && !low
  // The cover keeps its place on every face; what is beside it ends there where the ground of the buttons begins, under a question where its sheet does
  const T = low ? 62 : isSmall ? 112 : w < 700 ? 152 : 176, foot = low ? 62 : face === 'ask' ? p.words.high - 8 : 176, end = isMain || face === 'ask' ? foot : low ? 62 : 122
  const drawn = {
    defs: grad(`${u}a`, [[0, c.a], [1, c.b]], { x2: 1, y2: 0.35 }) + glow(`${u}l`, [[0, c.spill, c.spillO], [1, c.spill, 0]], `${at} cx="${T}" cy="${low ? 20 : 58}" r="${low ? 150 : isSmall ? 190 : 330}"`) + artOf(p) + knobOf(c) + grad(`${u}e`, [[0, '#000', 0.3], [0.3, '#000', 0.1], [1, '#000', 0]], { x2: 1, y2: 0 }),
    svg: rect(0, 0, w, high, c.dark) + rect(0, 0, w, end, url('a')) + rect(0, 0, w, end, url('l')) + cover(p, T, foot, f1((low ? 0.36 : T / 184) * 100) / 100) +
      rect(T - 1, 0, 1, foot, '#fff', 'fill-opacity=".3"') + rect(T, 0, low ? 12 : 26, end, url('e')) + rect(0, 0, w, 1, '#fff', 'fill-opacity=".34"') +
      // As in a small player the timeline runs along the lower edge
      (isMain || face === 'ask' || !n ? '' : timeline(p, T, w - T, end + 1.5, 3, n > 12 ? 1 : 2, c.edge, false)),
  }
  const lit = label => p.shine(T / 2, foot / 2, T * 0.75, foot * 0.7, 0.55) + rect(5, 5, T - 10, foot - 10, 'none', `rx="8" stroke="${c.bulb}" stroke-width="2.500"`) + key(p, T / 2, foot - 20, label, c.dark)
  if (!isMain) return { ...drawn, emblem: low ? [4, 4, 56, 56] : [6, 6, T - 12, foot - 12], ...(low ? {} : { lights: { wheel: () => lit('‹ Back') } }) }

  const x = T + (isSmall ? 18 : 28), right = w - (isSmall ? 16 : 26), room = right - x
  const plain = (x, y, t, o, fill) => text(x, y, t, { ...o, fill })

  // The timeline with the playhead, Tasks at its end
  const size = isSmall ? 28 : w < 700 ? 32 : 40, gap = n > 12 ? 2 : 4
  const count = n ? widthOf(s.plan.value, 'franklin400', size) : 0
  const long = room - (n ? count + widthOf('Tasks', 'segoe600', 15) + 16 : 0) - (isSmall ? 14 : 22)
  const head = n && x + Math.min(long, done * ((long - gap * (n - 1)) / n + gap) - gap / 2)
  const tasks = (soft, draw = plain) => text(right, y + size * 0.34, s.plan.value, { size, font: 'franklin400', fill: c.ink, anchor: 'end' }) + draw(right - count - 16, y + size * 0.34, 'Tasks', { size: 15, font: 'segoe600', anchor: 'end' }, soft)
  const knob = r => oval(head + 1, y + 2.5, r, r, '#000', 'fill-opacity=".28"') + oval(head, y, r, r, url('k'))

  const name = { font: 'segoe600', size: 14 }, value = { font: 'segoe700', size: isSmall ? 18 : 20 }
  // The row keeps to the length of the timeline, unless a figure in trouble or one he can click would be lost
  const rowIn = (wide, least = isSmall ? 12 : 16, pad = 8) => rowOf(s, x, wide, { name, value, skip: ['plan'], extra: isSmall ? [] : ['minor'], gap: [least, 52], max: isSmall ? 4 : 9, pad })
  const under = n && !isSmall ? long : room
  const rows = [rowIn(under), rowIn(under, 12, 4), rowIn(room), rowIn(room, 12, 3)]
  const isLoud = l => loud(l) === loud(figuresOf(s)), isWhole = l => isLoud(l) && ['cache', 'context'].every(key => l.some(i => i.key === key))
  const row = rows.find(isWhole) ?? rows.find(isLoud) ?? rowIn(room, 5, 2)
  // The tag of a trouble under the large count keeps off it
  const isTight = n && row.some(i => i.isHot && i.left + i.width > right - count), y = isTight ? 105 : 110
  const things = pairs(p, row, isTight ? 166 : 164, { name, value })
  if (n) things.unshift({
    key: 'plan', left: x, width: room, y: y - 14, h: 28, svg: timeline(p, x, long, y, 8, gap, c.bar) + knob(9) + tasks(c.soft),
    light: () => p.shine(head, y, 46, 26, 0.8) + rect(x - 5, y - 9, long + 10, 18, 'none', `rx="9" stroke="${c.ink}" stroke-opacity=".75" stroke-width="1.500"`) + `<circle cx="${f1(head)}" cy="${y}" r="10.500" fill="#fff" stroke="${c.ink === '#ffffff' ? c.artB : c.ink}" stroke-width="2"/>` + tasks(c.ink, p.arrow),
  })

  // The other chats give their line to a tall trouble
  const isTall = Boolean(s.alert) && widthOf(s.alert.say, 'franklin400', 22) > room * 0.97
  const chats = w < 600 || (isTall && !s.ask) ? '' : chatsOf(s)
  const words = tell(s, { x, y: mode === 'ask' && isLongAsk(s) ? 14 : 16, room: room * 0.97, side: chats ? widthOf(chats, 'segoe600', 14) + 24 : 0, height: n ? 74 : 94, font: 'franklin400', ink: c.ink, soft: c.soft, max: isSmall ? 34 : 42, most: isSmall ? 46 : 60, keep: 0.84 })
  return { ...drawn, emblem: [6, 6, T - 12, foot - 12], words: { ...words, svg: words.svg + (chats ? text(right, 27, chats, { size: 14, fill: c.soft, anchor: 'end' }) : ''), y: 9, h: isTight ? 82 : 86 }, things, lights: { wheel: () => lit('More ›') } }
}

// The cover over the timeline, as a phone shows it
const thumb = p => {
  const { c, n, done } = p, to = 12 + 136 * (n ? done / n : 0.5)
  return '<defs>' + artOf(p) + knobOf(c) + flat(`${u}s`, [[0, c.dark, 0], [1, c.dark, 0.75]], 38, 72) + '</defs>' + `<g transform="translate(0 -6)">${cover(p, 160, 72, 0.46)}</g>` + rect(0, 38, 160, 34, p.url('s')) +
    rect(12, 60, 136, 4, '#fff', 'rx="2" fill-opacity=".35"') + rect(12, 60, to - 12, 4, '#fff', 'rx="2"') + oval(to, 62, 5.5, 5.5, p.url('k'))
}

export const player = skin({ look: LOOK, font: ['segoe600', 'franklin400'], scene, thumb, place: p => ({ x: p.isSmall ? 128 : p.w < 700 ? 172 : 200 }) })

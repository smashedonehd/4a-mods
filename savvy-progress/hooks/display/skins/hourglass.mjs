// 21: the hourglass. While the work goes on it rocks on its side in the ring and no time runs; when it is his turn it stands and the sand
// falls: the upper half holds what is left of the cache. The studs on the ring are the plan
import { at, ease, feather, flat, line, many, oval, pairs, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, glow, grad, rowOf, widthOf } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const HOUR = {
  work: { wall: ['#0c1230', '#1a2759', '#2f4686'], lit: '#7f9fff', outline: '#dfe9ff', wood: ['#30437c', '#141d42'], rim: '#9db7ff', brass: ['#141c3c', '#4d62a0', '#a9bdf2', '#f2f6ff'], glass: '#d5e3ff', sand: ['#fff0c9', '#d9bd88', '#8d7a68'],
    ink: '#fff', soft: '#dbe4ff', name: '#b9c6ea', value: '#fff', ...CHIP, dark: '#090d23', edge: '#e6ecff', bulb: '#eaf0ff', halo: '#7f9fff' },
  ask: { wall: ['#f6a82a', '#f9b43c', '#ffcf66'], lit: '#fff6cf', outline: '#8a4c08', wood: ['#b3661a', '#5a2c0b'], rim: '#fff0b8', brass: ['#5a2f06', '#b06a12', '#ffd061', '#fffbe0'], glass: '#fffdf2', sand: ['#ffc53a', '#ee8f12', '#b85a06'],
    ink: '#241202', soft: '#432505', name: '#f3d9b4', value: '#fff', ...CHIP, dark: '#271104', edge: '#ffe2a0', bulb: '#fffbe0', halo: '#ffd98a' },
  alert: { wall: ['#9c0f18', '#ab121b', '#7c0911'], lit: '#ff4a2e', outline: '#ffc4b4', wood: ['#7a1015', '#36060a'], rim: '#ff9c86', brass: ['#2a0406', '#8a1f1c', '#f08a6c', '#ffe4d6'], glass: '#ffd9cf', sand: ['#fff3c0', '#ffc04a', '#f0701e'],
    ink: '#fff', soft: '#ffe9e4', name: '#f7cbc6', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#150203', edge: '#ffe3df', bulb: '#ffe4d6', halo: '#ff8a70' },
  done: { wall: ['#86d9b8', '#a5e6c8', '#c9f3dc'], lit: '#ffffff', outline: '#1f7a5b', wood: ['#1f8a66', '#0a4f3a'], rim: '#e2fff1', brass: ['#0c4f3a', '#2f9a76', '#a9ecd0', '#ffffff'], glass: '#ffffff', sand: ['#c9f7dd', '#5cc79b', '#1c8662'],
    ink: '#04382a', soft: '#0b4a39', name: '#cdeedd', value: '#fff', ...CHIP, dark: '#042f22', edge: '#d8f6e8', bulb: '#fff', halo: '#c9f7dd' },
}
const across = (id, stops, x1, x2) => grad(id, stops, { x1: f1(x1), x2: f1(x2), y2: 0, more: at })
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// ---- The glass, 112 px high around its neck. `rad` is its half width at a distance from the neck, 0 to 1
const BULB = 56, R = 81
const rad = t => 2 + 30 * (t < 0.6 ? ease(t / 0.6) : Math.sqrt(1 - 0.6 * ((t - 0.6) / 0.4) ** 2))
const areaOf = half => { let a = 0; for (let y = 0.5; y < BULB; y++) a += half(rad(y / BULB), y); return a }
// Where the edge of the sand has to be so that it covers the area `want`; `half` grows with v
const edgeFor = (want, half) => { let a = -80, b = 80; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (areaOf((r, y) => half(r, y, m)) < want) a = m; else b = m } return (a + b) / 2 }
const SAND = areaOf(r => 2 * r) * 0.8
const side = (n, sign, inset) => Array.from({ length: n + 1 }, (_, i) => `${f1(sign * (rad(i / n) - inset))} ${f1((i / n) * BULB)}`)
const bulb = (n, inset) => `M${side(n, -1, inset).join('L')}Q${f1(-rad(1) * 0.7)} ${BULB + 2.5} 0 ${BULB + 2.5}T${side(n, 1, inset).reverse().join('L')}Z`
// A line along the glass from `a` to `b`, `part` of its width out
const along = (n, a, b, part) => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return `${f1(rad(t) * part(i / n))} ${f1(t * BULB)}` }).join('L')

// The whole glass around 0 0. Standing (`isUp`) with a cone of sand under the stream, or lying on its side at `angle`, where the sand is level.
// `turn` and `level` move the glass and, against it, its sand; `fall` and `roll` the grains. `n`: how finely it is drawn
const glassOf = ({ s, c, low, url }, { isUp, isRunning, angle = 0, turn = '', level = '', fall = '', roll = '', n = 26 }) => {
  const isFine = n > 12, p = s.cache.p, upside = '<g transform="scale(1 -1)">'
  const both = id => `<use href="#${u}${id}"/><use href="#${u}${id}" transform="scale(1 -1)"/>`
  const inside = (id, body) => `<g clip-path="${url(id)}">${body}</g>`
  // Both halves are measured by their area
  const top = edgeFor(SAND * p, (r, y, v) => 2 * r * clamp(v - y + 0.5, 0, 1)), heap = Math.min(BULB + 1, -edgeFor(SAND * (1 - p), (r, y, v) => 2 * clamp((y + v) / 0.6, 0, r)))
  const lying = part => -edgeFor(SAND * part, (r, y, v) => clamp(r + v, 0, 2 * r))
  const bowl = `M-40 ${f1(top + 1)}Q0 ${f1(top - (isRunning ? 3 : 1))} 40 ${f1(top + 1)}`, cone = `M-60 ${f1(heap + 35.4)}L-3 ${f1(heap + 1.2)}Q0 ${f1(heap)} 3 ${f1(heap + 1.2)}L60 ${f1(heap + 35.4)}`
  const sand = isUp
    ? inside('t', `${upside}<path d="${bowl}V-1H-40Z" fill="${url('s')}"/>${line(bowl, c.sand[0], 1.6)}</g>`) + inside('b', `<path d="${cone}V60H-60Z" fill="${url('s')}"/>${line(cone, c.sand[0], 1.4)}`)
    : [['t', -1, p], ['b', 1, 1 - p]].map(([id, dir, part]) => part > 0.005 ? inside(id, `<g transform="translate(0 ${dir * 33})"><g ${level} transform="rotate(${-angle})">${rect(-60, lying(part), 120, 90, url('z'))}${rect(-60, lying(part), 120, 1.4, c.sand[0])}</g></g>`) : '').join('')
  // The stream; and where it lands, grains that run down both sides of the heap
  const stream = !isRunning ? '' : inside('f', rect(-1.1, -3, 2.2, heap + 5, c.sand[1]) + (fall && `<g ${fall}>${many(16, i => oval((rnd(i % 4) - 0.5) * 1.8, -26 + i * 6, 1, 1.8, c.sand[0]))}</g>`)) +
    (roll && inside('b', `<g transform="translate(0 ${f1(heap)})"><g ${roll}>${[[-17, 1], [-9, 0.8], [-3, 0.7], [5, 0.8], [12, 1], [20, 0.9]].map(([x, r]) => oval(x, Math.abs(x) * 0.6 - 2, r * 1.7, r * 1.5, c.sand[0], `stroke="${c.sand[2]}" stroke-width=".5"`)).join('')}</g></g>`))
  return {
    defs: `<path id="${u}B" d="${bulb(n, 0)}"/>` +
      // Glass, then what it mirrors: a long light on the side of the lamp, a thin one opposite, the bright rims
      `<g id="${u}F"><use href="#${u}B" fill="none" stroke="${c.outline}" stroke-width="1.500" stroke-opacity=".85"/>${isFine ? line(bulb(n, 1.6), '#fff', 1.2, 'stroke-opacity=".7"') : ''}<path d="M${along(n >> 1, 0.4, 0.895, () => -0.8)}L${along(n >> 1, 0.895, 0.4, q => -0.8 + 0.2 * Math.sin(q * Math.PI))}Z" fill="#fff" fill-opacity=".72"/>${line(`M${along(n >> 1, 0.3, 0.924, () => 0.86)}`, '#fff', 1.2, 'stroke-opacity=".6" stroke-linecap="round"')}</g>` +
      `<g id="${u}C">${rect(-26, 56.5, 52, 3.5, url('m'), 'rx="1"')}${rect(-37, 59.5, 74, 6, url('m'), 'rx="2.500"')}${rect(-31, 65.5, 62, 3.5, url('m'), 'rx="1.500"')}${rect(-35, 60, 70, 0.8, c.brass[3], 'opacity=".7"')}${rect(-36, 64.9, 72, 0.8, c.brass[0], 'opacity=".6"')}</g>` +
      grad(`${u}m`, [[0, c.brass[0]], [0.14, c.brass[1]], [0.3, c.brass[3]], [0.42, c.brass[2]], [0.72, c.brass[1]], [0.93, c.brass[0]], [1, c.brass[1]]], { x2: 1, y2: 0 }) + grad(`${u}n`, [[0, c.brass[0]], [0.35, c.brass[3]], [0.6, c.brass[1]], [1, c.brass[0]]], { x2: 1, y2: 0 }) +
      grad(`${u}g`, [[0, c.glass, 0.7], [0.16, c.glass, 0.2], [0.5, c.glass, 0.1], [0.84, c.glass, 0.18], [1, c.glass, 0.6]], { x2: 1, y2: 0 }) + (isUp ? across(`${u}s`, [[0, c.sand[2]], [0.35, c.sand[1]], [0.6, c.sand[0]], [1, c.sand[2]]], -30, 30) : grad(`${u}z`, [[0, c.sand[1]], [0.5, c.sand[2]], [1, c.sand[2]]])) +
      [['b', ''], ['t', ' transform="scale(1 -1)"']].map(([id, turned]) => `<clipPath id="${u}${id}">${isFine ? `<path d="${bulb(n, 2)}"${turned}/>` : `<use href="#${u}B"${turned}/>`}</clipPath>`).join('') + (isRunning ? `<clipPath id="${u}f">${rect(-3, -3, 6, Math.max(0, heap + 4), '#000')}</clipPath>` : ''),
    svg: `<g ${turn} transform="rotate(${angle})">${[-35, 35].map(v => rect(v - 1.6, -60, 3.2, 120, low ? c.brass[2] : url('n')) + [[0, 3, 4.5], [-40, 2.4, 3], [40, 2.4, 3]].map(([y, a, b]) => oval(v, y, a, b, url('n'))).join('')).join('')}` +
      `<g fill="${url('g')}">${both('B')}</g>${sand}${stream}${both('F')}${rect(-5.5, -3, 11, 6, url('m'), 'rx="2"')}${both('C')}</g>`,
  }
}

// The ring it hangs in
const ringOf = ({ c, url }) => `<circle r="${R}" fill="none" stroke="${c.brass[0]}" stroke-width="5.500"/><circle r="${R}" fill="none" stroke="${url('i')}" stroke-width="4"/><circle r="${R + 1.6}" fill="none" stroke="${c.brass[3]}" stroke-width=".7" stroke-opacity=".7"/>`
const ringDefs = c => grad(`${u}i`, [[0, c.brass[3]], [0.3, c.brass[2]], [0.7, c.brass[1]], [1, c.brass[2]]], { x2: 0.6, y2: 1 })

// Where the hourglass stands: at the right of the words, in the compact form at their left. Smaller beside the settings of a narrow band, whose chips need the room
const standsAt = ({ w, low, face, isSmall }) => low ? [36, 31, 0.33] : isSmall ? (face === 'main' ? [w - 64, 61, 0.66] : [w - 55, 70, 0.56]) : w < 700 ? [w - 92, 82, 0.92] : [w - 102, 83, 0.96]
const leftOf = p => (p.isSmall ? 16 : 26)
const endOf = p => { const [cx, , k] = standsAt(p); return cx - R * k - (p.isSmall ? 15 : 20) }

// Tasks first and larger, the others beside it. No trouble may be lost: rather the row gets tighter, at last without Tasks (the studs still tell them)
const figures = (p, y) => {
  const { s, w, isSmall } = p, x = leftOf(p), end = isSmall ? w - 16 : endOf(p) + 6
  const name = { font: 'segoe600', size: 14 }, value = { font: 'segoe700', size: 21 }, big = { font: 'segoe700', size: 25 }
  const [first] = figuresOf(s), plan = first.key === 'plan' && { ...first, x, left: x, width: Math.max(widthOf(first.name, name.font, 14), widthOf(first.value, big.font, 27)) }
  const loud = list => list.filter(i => i.isHot).length
  const rowIn = (isWith, least, pad) => { const from = plan && isWith ? x + plan.width + least + 6 : x; return { plan: isWith && plan, row: rowOf(s, from, end - from, { name, value, skip: ['plan'], gap: [least, 40], pad }) } }
  const rows = [[true, 17, 8], [true, 12, 5], [false, 12, 6], [false, 12, 3]].map(a => rowIn(...a)), got = rows.find(r => loud(r.row) === loud(figuresOf(s))) ?? rows[3]
  return [...(got.plan ? pairs(p, [got.plan], y, { name, value: big }) : []), ...pairs(p, got.row, y, { name, value })]
}

const scene = p => {
  const { s, w, low, face, mode, c, isSmall, n, done, now, url, move, high } = p
  const [cx, cy, k] = standsAt(p), HZ = low ? 54 : 116, x = leftOf(p)
  const isUp = mode === 'ask' || mode === 'done' || Boolean(s.ask), isRunning = isUp && mode !== 'done' && s.cache.p > 0 // it stands when the time that runs is his
  const words = p.words ?? say(s, x, 18, endOf(p) - x, 90, { font: p.font, max: isSmall ? 38 : 54, ink: c.ink, soft: c.soft, rows: 3 })
  const things = p.things ?? figures(p, 163)

  // It rocks about lying and never stands: standing is the sign of his turn. In a trouble it has stopped
  const rock = sign => t => `transform:rotate(${(sign * (90 + 20 * Math.sin(2 * Math.PI * t))).toFixed(2)}deg)`
  const glass = glassOf(p, { isUp, isRunning, angle: isUp ? 0 : mode === 'work' ? 90 : 74,
    ...(mode === 'work' && { turn: move('t', 9, 36, rock(1)), level: move('l', 9, 36, rock(-1)) }),
    ...(isRunning && { fall: move('r', 1.5, 1, t => `transform:translateY(${24 * t}px)`, true) }),
    ...(isRunning && mode === 'ask' && { roll: move('h', 1.5, 6, t => `transform:scale(${(0.12 + 0.88 * t).toFixed(3)});opacity:${(1 - t * t).toFixed(3)}`, true) }),
  })

  // The ring it hangs in, with a stud for each step of the plan, on its foot
  const breath = now < 0 ? '' : move('n', 3, 8, t => `opacity:${(0.625 + 0.375 * Math.cos(2 * Math.PI * t)).toFixed(3)}`)
  const studs = many(n, i => {
    const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2, r = n > 12 ? 2.7 : low ? 4.4 : 3.4, q = `cx="${f1(Math.cos(a) * R)}" cy="${f1(Math.sin(a) * R)}"`
    return `<circle ${q} r="${i < done || i === now ? r + 1 : f1(r * 0.62)}" fill="${c.brass[0]}"/>` + (i < done ? `<circle ${q} r="${r}" fill="${url('v')}"/>` : i === now ? `<circle ${breath} ${q} r="${r}" fill="none" stroke="${c.brass[3]}" stroke-width="1.600"/>` : '')
  })
  const stand = `<path d="M-13 ${R - 3}Q-15 ${R + 7} -30 ${R + 10}V${R + 13}H30V${R + 10}Q15 ${R + 7} 13 ${R - 3}Z" fill="${url('m')}"/>${rect(-30, R + 10, 60, 0.9, c.brass[3], 'opacity=".75"')}` +
    ringOf(p)

  // Light through the glass: a soft beam from the full bulb over the words. Two halves, each softer towards its own edge, because it is drawn anew
  // with every beat of the sand; where they meet nothing may be smoothed, or a line would show
  const isLit = mode === 'ask' || mode === 'done', far = low ? w + 20 : -20, soft = low ? 0.3 : 1
  const edges = [[cy - 46 * k - 8 * soft, (low ? -8 : -10) - 46 * soft, 30, 1], [cy - 22 * k + 6 * soft, (low ? 50 : 96) + 34 * soft, 23, -1]]
  const [near, away] = [0, 1].map(i => (edges[0][i] + edges[1][i]) / 2)
  const rays = !isLit ? '' : edges.map(([a, b], i) => `<path d="M${f1(cx)} ${f1(a)}L${far} ${f1(b)}V${f1(away)}L${f1(cx)} ${f1(near)}Z" fill="${url(`j${i}`)}" shape-rendering="crispEdges"/>`).join('')
  const rayDefs = !isLit ? '' : edges.map(([a, b, deep, into], i) => {
    const long = Math.hypot(far - cx, b - a), [x, y] = [(b - a) * Math.sign(cx - far), Math.abs(cx - far)].map(v => (v * into) / long)
    return grad(`${u}j${i}`, [0, 0.25, 0.5, 0.75, 1].map(q => [q, c.lit, +(0.86 * ease(q)).toFixed(3)]), { x1: f1(cx), y1: f1(a), x2: f1(cx + x * deep * soft), y2: f1(a + y * deep * soft), more: at })
  }).join('')
  const dust = many(low ? 0 : 18, i => { const r = 0.6 + rnd(i + 63) * 0.9; return oval(cx - (R + 6 + rnd(i + 3) * 130) * k, 8 + rnd(i + 33) * 100, r, r, '#fff', `opacity="${((0.4 + rnd(i + 93) * 0.5) * (isLit ? 1 : 0.4)).toFixed(2)}"`) })
  const grain = many(low ? 5 : 14, i => line(`M${f1(rnd(i + 210) * w * 0.9)} ${f1(HZ + 5 + i * 4.4)}h${f1(60 + rnd(i + 230) * 260)}`, c.rim, 0.8, `stroke-opacity="${(0.04 + rnd(i + 250) * 0.06).toFixed(2)}"`))

  return {
    emblem: low ? [8, 5, 56, 56] : [cx - (R + 4) * k, cy - (R + 1) * k, (R + 4) * 2 * k, (R * 2 + 14) * k], words, things,
    defs: glass.defs + across(`${u}a`, [[0, c.wall[0]], [0.5, c.wall[1]], [1, c.wall[2]]], low ? w : 0, low ? 0 : w) + flat(`${u}d`, [[0, c.wood[0]], [0.3, c.wood[1]], [1, c.dark]], HZ, low ? 84 : 190) +
      glow(`${u}h`, [[0, c.lit], [0.3, c.lit, 0.75], [0.62, c.lit, 0.25], [1, c.lit, 0]]) + rayDefs +
      glow(`${u}v`, [[0, '#fff'], [0.45, c.brass[3]], [1, c.brass[2]]], 'cx=".35" cy=".3" r=".8"') + ringDefs(c) + `<clipPath id="${u}x">${rect(0, HZ, w, 90, '#000')}</clipPath>`,
    svg: rect(0, 0, w, HZ + 1, url('a')) + rays + oval(cx, cy, 200 * k, 150 * k, url('h'), `opacity="${{ work: 0.6, alert: 0.75 }[mode] ?? 1}"`) + dust +
      rect(0, HZ, w, high - HZ, url('d')) + `<g clip-path="${url('x')}">${oval(cx, HZ, 210 * k, low ? 14 : 30, url('h'), `opacity="${mode === 'ask' && !isSmall ? 0.6 : 0.3}"`)}</g>` + grain + rect(0, HZ - 0.5, w, 1.2, c.rim, 'opacity=".8"') +
      // Its sheet lets the scene be seen, but the edge of the table must not run through a question
      (face === 'ask' ? rect(words.left - 12, 8, endOf(p) + 20 - words.left, words.high - 16, c.wall[1], 'rx="10"') : '') +
      oval(cx, cy + (R + 13) * k, 44 * k, 5 * k, '#000', 'opacity=".4"') + `<g transform="translate(${f1(cx)} ${cy}) scale(${k})">${stand}${studs}${glass.svg}</g>`,
  }
}

// Standing in its ring and its light, or lying on its side as large as the picture
const thumb = p => {
  const { s, mode, c, url } = p
  const isUp = mode !== 'work', cx = isUp ? 116 : 80
  const glass = glassOf({ ...p, s: { ...s, cache: { p: mode === 'alert' ? 0.12 : 0.6 } } }, { isUp, isRunning: mode === 'ask' || mode === 'alert', angle: isUp ? 0 : 82, n: 10 })
  return `<defs>${glass.defs}${grad(`${u}a`, [[0, c.wall[0]], [0.5, c.wall[1]], [1, c.wall[2]]], { x2: 1, y2: 0 })}${glow(`${u}h`, [[0, c.lit], [0.3, c.lit, 0.75], [0.62, c.lit, 0.25], [1, c.lit, 0]])}${isUp ? ringDefs(c) : ''}</defs>` + rect(0, 0, 160, 72, url('a')) +
    (mode === 'ask' || mode === 'done' ? feather(5, 0.9, (e, o) => `<path d="M116 ${f1(14 - 5 * e)}L0 ${f1(4 - 22 * e)}V${f1(52 + 16 * e)}L116 ${f1(26 + 4 * e)}Z" fill="${c.lit}" fill-opacity="${o}"/>`) : '') + oval(cx, 36, 76, 56, url('h'), `opacity="${isUp ? 0.9 : 0.6}"`) +
    (isUp ? rect(0, 62, 160, 10, c.wood[1]) : '') + `<g transform="translate(${cx} 36) scale(${isUp ? 0.41 : 0.74})">${isUp ? ringOf(p) : ''}${glass.svg}</g>`
}

export const hourglass = skin({ look: HOUR, scene, thumb, place: p => ({ x: leftOf(p), end: endOf(p) }) })

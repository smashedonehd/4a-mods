// 22: the theatre. The curtain is closed while they build behind it and a follow spot wanders over it; it is drawn aside when the stage is his.
// The footlights are the plan
import { blend, feather, flat, inline, many, mix, oval, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, fit, glow, grad, H, isLongAsk, text, wordsOf } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
// velvet: hollow, body, lit side, sheen. gold: dark, body, light
const STAGE = {
  work: { velvet: ['#050826', '#172180', '#3450cc', '#6c87f0'], gold: ['#4a3212', '#b98a3c', '#ffe3a0'], floor: ['#4a3550', '#17102c'], front: ['#0d1136', '#060818'], lamp: ['#fff2c4', '#ffc766'],
    ink: '#fff', soft: '#d9def8', name: '#b9c0e6', value: '#fff', ...CHIP, dark: '#060818', edge: '#dfe4fb', bulb: '#fff2c4', halo: '#ffc766' },
  ask: { velvet: ['#04061f', '#141d6c', '#2f46b8', '#6d88f2'], gold: ['#6b4310', '#d79a35', '#fff0bd'], back: ['#ffd98a', '#f9c052', '#e08d26', '#7c3a0e'], light: '#fffdf0', floor: ['#ffdf95', '#a45f22'], front: ['#3a1a0e', '#1a0a06'], lamp: ['#fffdf0', '#ffe3a0'],
    ink: '#26140a', soft: '#4a2a08', name: '#e6cba6', value: '#fff', ...CHIP, dark: '#1a0a06', edge: '#ffe3ae', bulb: '#fffdf0', halo: '#ffe3a0' },
  alert: { velvet: ['#0d0104', '#3a060d', '#7a0f19', '#c0303a'], gold: ['#2e1210', '#8a4436', '#f0b9a0'], back: ['#c41b26', '#ab121c', '#6f0811', '#2c0307'], floor: ['#7c1118', '#21040a'], front: ['#270409', '#0e0103'], lamp: ['#fff0d8', '#ff9a6a'],
    ink: '#fff', soft: '#ffe4e0', name: '#f0c4c1', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#0e0103', edge: '#ffe4e0', bulb: '#ffe0d4', halo: '#ff7a5e' },
  done: { velvet: ['#021a12', '#075238', '#12855a', '#54d09c'], gold: ['#4a3a12', '#c39a44', '#fff0bd'], back: ['#bff0d2', '#8fdeb9', '#4db48b', '#136a4b'], light: '#ffffff', floor: ['#c9f2d2', '#2b8a63'], front: ['#06442f', '#02241a'], lamp: ['#ffffff', '#f2ffd0'],
    ink: '#04382a', soft: '#0b4a39', name: '#c6ead9', value: '#fff', ...CHIP, dark: '#02241a', edge: '#d5f0e4', bulb: '#fff', halo: '#e4ffd8' },
}
const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`
const stroke = (d, ink, wide, more = '') => path(d, 'none', `stroke="${ink}" stroke-width="${wide}" ${more}`)
const NIGHT = '#02030f'

// ---- Velvet. How a fold takes the light from hollow to hollow
const FOLD = [[0, 0], [0.13, 1], [0.29, 2], [0.37, 3], [0.47, 2], [0.68, 1], [0.88, 0.45], [1, 0]]
const shade = (colors, k) => { const i = Math.min(colors.length - 2, Math.floor(k)); return blend(colors[i], colors[i + 1], k - i) }
const shadeAt = (colors, p) => { const i = Math.max(1, FOLD.findIndex(([o]) => o >= p)), [a, ka] = FOLD[i - 1], [b, kb] = FOLD[i]; return shade(colors, mix(ka, kb, (p - a) / (b - a))) }
// Three folds as gradients: one lit from the left, one from the right, a double one
const foldsOf = (key, colors) => [FOLD, FOLD.map(([o, k]) => [1 - o, k]).reverse(), [[0, 0], [0.1, 1], [0.2, 2], [0.26, 2.6], [0.36, 1.2], [0.5, 0.8], [0.62, 1.7], [0.74, 2.2], [0.86, 1], [1, 0]]]
  .map((f, i) => grad(`${u}${key}${i}`, f.map(([o, k]) => [o, shade(colors, k)]), { x2: 1, y2: 0 })).join('')
const cutsOf = (n, seed, loose) => Array.from({ length: n + 1 }, (_, i) => (i + (i && i < n ? (rnd(i + seed) - 0.5) * loose : 0)) / n)

// The closed curtain down to `hem`: two halves of uneven folds, a gold hem and a fringe
const curtain = (c, w, hem, folds) => [0, 1].map(side => {
  const cuts = cutsOf(folds, side * 40, 0.62)
  const at = (i, isLow) => { const t = cuts[i] + (i > 0 && i < folds && isLow ? ((rnd(i + 9 + side * 40) - 0.5) * 0.3) / folds : 0); return side ? w - t * w / 2 : t * w / 2 }
  const draw = (from, to, y0) => many(folds, i => {
    const a = at(i, 1), b = at(i + 1, 1), m = f1((a + b) / 2), bend = hem - 12
    const top = y0 ? `M${f1(a)} ${y0}V${to}` : `M${f1(at(i))} 0C${f1(at(i))} ${bend} ${f1(a)} ${bend + 2} ${f1(a)} ${to}`
    const up = y0 ? `V${y0}Q${m} ${y0 + 4} ${f1(a)} ${y0}Z` : `C${f1(b)} ${bend + 2} ${f1(at(i + 1))} ${bend} ${f1(at(i + 1))} 0Z`
    return path(`${top}Q${m} ${to + 4} ${f1(b)} ${to}${up}`, `url(#${u}${from}${Math.floor(rnd(i + 70 + side * 9) * 3)})`)
  })
  return draw('v', hem) + draw('h', hem, hem - (hem > 80 ? 6 : 4)) + stroke(`M${f1(at(0, 1))} ${hem}` + many(folds, i => `Q${f1((at(i, 1) + at(i + 1, 1)) / 2)} ${hem + 4} ${f1(at(i + 1, 1))} ${hem}`), c.gold[1], hem > 80 ? 3 : 2, 'transform="translate(0 1.200)" stroke-dasharray="1.300 .9"')
}).join('')

// One half drawn aside, hanging from 0 0: a bundle of curves from the rail to the cord at T and down to the floor. W wide at the rail, G at the cord.
// `fine`: shades in one fold; few of them, for the list, leave out the smallest things too
const T = 88, FOOT = 120
const lineOf = (W, G) => t => {
  const x = (a, b) => f1(mix(a, b, t))
  return `M${x(-14, W)} 0C${x(-14, W * 0.86)} 40 ${x(-16, G + W * 0.1)} ${f1(mix(60, 66, t))} ${x(-16, G)} ${f1(mix(T - 8, T, t))}C${x(-16, G * 0.94)} ${T + 10} ${x(-14, G * 1.3)} ${T + 16} ${x(-14, G * 1.36)} ${FOOT}`
}
const cord = (G, a, b, more, d, ink, wide) => stroke(`M-4 ${T - a}Q${f1(G * 0.5)} ${T + b} ${f1(G + more)} ${T - d}`, ink, wide, 'stroke-linecap="round"')
const drape = ({ c, url }, [W, G], seed, bends, fine = 9) => {
  const line = lineOf(W, G), cuts = cutsOf(bends, seed, 0.6)
  return path(`${line(1)}H-20V0Z`, '#000', 'transform="translate(7 2)" fill-opacity=".13"') + `<g clip-path="${url('d')}">${many(bends, i => many(fine, k => path(`${line(mix(cuts[i], cuts[i + 1], k / fine))}H400V0Z`, shadeAt(c.velvet, (k + 0.5) / fine))))}` +
    rect(0, 0, W, FOOT + 4, url('o')) + rect(-16, FOOT - 6, G * 1.36 + 16, 7, url('e')) + '</g>' + stroke(line(1), c.gold[1], 2.6) + stroke(line(1), c.gold[2], 0.9) +
    // The cord, and the tassel at its end
    cord(G, 9, 4, 2, 0, c.gold[0], 7.5) + cord(G, 9.6, 3, 2, 0.6, c.gold[1], 5) + (fine < 9 ? '' : cord(G, 11, 1.6, 1, 2, c.gold[2], 1.2)) +
    path(`M${f1(G + 1)} ${T + 6}h3l2.500 13h-8Z`, c.gold[1]) + (fine < 9 ? '' : stroke(`M${f1(G + 1)} ${T + 8}l-1 11M${f1(G + 2.5)} ${T + 8}v11M${f1(G + 4)} ${T + 8}l1 11`, c.gold[0], 0.8) + oval(G + 2.5, T + 4, 3, 3.4, c.gold[1]) + oval(G + 1.7, T + 3, 1, 1.2, c.gold[2]))
}
const drapeDefs = (c, mode, [W, G]) => grad(`${u}o`, [[0, '#000', 0.55], [0.5, '#000', 0.12], [1, '#000', 0]], { x2: 1, y2: 0 }) + `<clipPath id="${u}d"><path d="${lineOf(W, G)(1)}H-20V0Z"/></clipPath>` +
  grad(`${u}e`, [[0, shade(c.gold, 0.4)], [0.3, c.gold[1]], [0.45, shade(c.gold, mode === 'alert' ? 1.2 : 1.8)], [0.6, c.gold[1]], [1, shade(c.gold, 0.4)]], { x2: 11, y2: 0, more: 'gradientUnits="userSpaceOnUse" spreadMethod="repeat"' })

// The short swagged border under the rail, with a fringe
const valance = (c, url, w, top, swags) => {
  const P = w / swags, border = many(swags, i => `Q${f1((i + 0.5) * P)} ${top + 8} ${f1((i + 1) * P)} ${top - 5}`), edge = `M0 ${top - 5}${border}`
  return path(`M0 0V${top - 5}${border}V0Z`, '#000', 'fill-opacity=".28" transform="translate(0 4)"') + path(`M0 0V${top - 5}${border}V0Z`, url('n')) +
    stroke(many(top < 9 ? 0 : swags, i => `M${f1(i * P + 2)} 0Q${f1((i + 0.5) * P)} ${top + 1} ${f1((i + 1) * P - 2)} 0M${f1(i * P + 1)} 4Q${f1((i + 0.5) * P)} ${top + 5} ${f1((i + 1) * P - 1)} 4`), c.velvet[0], 1.4, 'stroke-opacity=".75"') +
    stroke(edge, c.gold[1], 3.2, 'stroke-dasharray="1.300 .9"') + stroke(edge, c.gold[2], 1, 'transform="translate(0 -2)" stroke-opacity=".8"')
}
// A footlight on 0 0, R half its width
const footlight = ({ c, url }, R, isOn, breath) => {
  const dome = `M${f1(-R)} -2C${f1(-R)} ${f1(-R * 1.25)} ${f1(R)} ${f1(-R * 1.25)} ${f1(R)} -2Z`, socket = rect(-R - 1.5, -2.6, R * 2 + 3, 3, c.gold[1], 'rx="1"') + rect(-R - 1.5, -2.6, R * 2 + 3, 1, c.gold[2], 'rx=".5"')
  return (isOn ? oval(0, -6, R * 3.4, R * 2.8, url('l')) + path(dome, url('s'))
    : path(dome, c.front[1], 'fill-opacity=".82"') + stroke(dome, breath == null ? c.gold[1] : c.gold[2], breath == null ? 1 : 1.8, breath ?? 'stroke-opacity=".55"')) + socket
}
const lampDefs = c => glow(`${u}l`, [[0, c.lamp[0], 0.95], [0.35, c.lamp[1], 0.5], [1, c.lamp[1], 0]]) + glow(`${u}s`, [[0, '#fffdf0'], [0.6, '#ffe59a'], [1, '#f3a836']], 'cx=".5" cy="1" r="1"')
// The iron curtain: plates with rivets
const iron = (cx, w, low, rows) => {
  const each = draw => many(w / 90 + 1, i => draw(f1(cx + (i - Math.ceil(w / 180)) * 90 - 45)))
  return stroke(each(x => `M${x} 0V${low}`), '#000', 1.4, 'stroke-opacity=".3"') + stroke(each(x => `M${f1(x + 1.4)} 0V${low}`), '#ff9a90', 1, 'stroke-opacity=".25"') +
    (rows && stroke(each(x => many(rows, k => `M${f1(x + 8)} ${low - 9 - k * 14}h.1M${f1(x - 7)} ${low - 9 - k * 14}h.1`)), '#ff9a90', 3, 'stroke-opacity=".35" stroke-linecap="round"') || '')
}
const HAZARD = y => `<pattern id="${u}z" width="15" height="5" patternUnits="userSpaceOnUse" y="${y}"><rect width="15" height="5" fill="#1d0305"/><path d="M0 5L5 0H12L7 5Z" fill="#e79a8e"/></pattern>`

const scene = p => {
  const { s, w, low, face, mode, c, isSmall, edge, n, done, now, url, move, high } = p
  const isMain = face === 'main' && !low, isOpen = mode !== 'work', isWide = isLongAsk(s)
  const [BACK, HEM, EDGE] = low ? [56, 56, 65] : [mode === 'alert' ? 117 : 107, 112, 131]
  // Only on the main face both halves are to be seen; for the settings and in the compact form one stands at the left of the words, which begin
  // in the same place however wide the window is
  const size = low ? [128, 30] : isWide || !isMain ? (isSmall ? [60, 16] : [isMain ? w * 0.17 : Math.min(126, w * 0.17), w < 700 ? 28 : 36]) : isSmall ? [92, 26] : [w * 0.27, w < 700 ? 44 : 56]
  const cx = isMain ? w / 2 : (w + size[1]) / 2

  // The opening at the height of the headline; the small line above it has less room, for there the halves come nearer
  const room = w - (isOpen ? 2 * (0.355 * size[0] + 0.648 * size[1] + 9) : isSmall ? 44 : 84)
  const { label, head } = wordsOf(s)
  const told = mode === 'alert' && s.ask ? { ...s, ask: fit(label, 'georgia400', { width: room - (isSmall ? 64 : 124), max: 16, min: 15, lines: 1 }).lines[0].replace('Your turn: ', '') } : s
  const words = p.words ?? say(told, cx, isOpen ? 25 : 27, room, 78, { font: p.font, max: isSmall ? 34 : 46, ink: c.ink, soft: c.soft, anchor: 'middle', rows: 3 })
  const things = p.things ?? inline(p, { x: isSmall ? 16 : 22, y: 162, room: w - (isSmall ? 32 : 44), size: 19, first: isSmall ? 22 : 25, gap: [isSmall && figuresOf(s).some(i => i.isHot) ? 13 : 20, 46], pad: isSmall ? 6 : 8, anchor: 'middle' })

  // The boards run towards a point behind the stage
  const VP = low ? 0 : -60
  const lines = many(w / 34 + 9, i => { const x = (i - 4) * 34; return `M${f1(cx + ((x - cx) * (BACK - VP)) / (EDGE - VP))} ${BACK}L${f1(x)} ${EDGE}` })
  const floor = rect(0, BACK, w, EDGE - BACK, url('f')) + stroke(lines, '#000', 0.9, `stroke-opacity="${isOpen ? 0.22 : 0.4}"`)

  // Open: a lit back wall with the cone of the spot on it, or the iron curtain in red light
  const wide = (isMain ? [isSmall ? 0.15 : 0.1, (isSmall ? 0.37 : 0.35) + (isWide ? 0.06 : 0)] : [0.34, 0.46]).map(k => w * k)
  const open = () => rect(0, 0, w, BACK, url('b')) + (mode === 'alert' ? iron(cx, w, BACK, low ? 3 : 7) + rect(0, BACK - 5, w, 5, url('z'))
    : `<g clip-path="${url('w')}">${feather(12, mode === 'ask' ? 0.9 : 0.6, (e, o) => path(`M${f1(cx - wide[0] - 34 * e)} 0H${f1(cx + wide[0] + 34 * e)}L${f1(cx + wide[1] + 60 * e)} ${BACK + 8}H${f1(cx - wide[1] - 60 * e)}Z`, c.light, `fill-opacity="${o}"`))}</g>` +
      many(low ? 0 : 34, i => { const a = rnd(i + 51) * 2 - 1, y = 22 + rnd(i + 88) * 76, r = 0.5 + rnd(i + 5) * 0.8; return oval(cx + a * (wide[0] + 60 + y * 2.4), y, r, r, '#fff', `opacity="${(0.35 + 0.5 * rnd(i + 17)).toFixed(2)}"`) })) +
    rect(0, BACK - 1, w, 2, '#000', 'fill-opacity=".18"') + floor + (mode === 'alert' ? '' : feather(8, 0.85, (e, o) => oval(cx, BACK + (low ? 5 : 10), wide[1] + 50 * e - 4, (low ? 2.5 : 5.5) + 4 * e, c.light, `fill-opacity="${o}"`))) +
    `<g transform="scale(${low ? 0.5 : 1})">${drape(p, size, 21, isSmall || low ? 5 : 8)}</g>` + (isMain ? `<g transform="translate(${w} 0) scale(-1 1)">${drape(p, size, 33, isSmall ? 5 : 8)}</g>` : '')

  // Closed: the velvet lies in the dark, a little lighter over the lamps that burn. The spot is a hole in that dark: the velvet once more without it,
  // cut to a circle. The circle goes its way and the velvet in it goes back by as much, so that only the light moves
  const R = low ? 20 : isMain ? 42 : Math.min(42, words.left / 2 - 7), [x0, y0, dx, dy] = low ? [36, 30, 13, 5] : isMain ? [w / 2, 80, w * 0.36, 6] : [words.left / 2, 62, Math.max(8, words.left / 2 - 34), 16]
  const way = sign => t => `transform:translate(${f1(sign * dx * Math.sin(2 * Math.PI * t))}px,${f1(sign * dy * Math.sin(4 * Math.PI * t))}px)`
  const spot = () => `<g clip-path="${url('w')}"><g transform="translate(${f1(x0)} ${y0})"><g ${move('m', 16, 64, way(1))}><g clip-path="${url('q')}"><g ${move('o', 16, 64, way(-1))}><use href="#${u}V" transform="translate(${f1(-x0)} ${-y0})"/></g>${oval(0, 0, R, R, url('k'))}</g></g></g></g>`
  // Under the hem it is light behind the curtain, and now and then somebody walks past there
  const walker = () => `<g transform="translate(-40 ${HEM + (low ? 4 : 8)}) scale(${low ? 0.5 : 1})"><g ${move('p', 32, 32, t => `transform:translateX(${f1(Math.min(1, t / 0.62) * (w + 80) / (low ? 0.5 : 1))}px)`)}>${oval(0, 0, 30, 20, url('x'), 'opacity=".55"') + oval(-8, 2, 8, 16, url('x')) + oval(9, 2, 8, 16, url('x'))}</g></g>`
  const closed = () => rect(0, HEM - 10, w, 14 + (low ? 0 : 5), '#e0a24c') + rect(0, HEM + (low ? 4 : 7), w, EDGE - HEM - (low ? 4 : 7), url('j')) + oval(w / 2, HEM + (low ? 2 : 5), w * 0.42, low ? 9 : 17, url('i')) + stroke(lines, '#000', 0.9, 'stroke-opacity=".3"') + walker() +
    `<g id="${u}V">${curtain(c, w, HEM, Math.round(w / 52))}${rect(w / 2 - 1, 0, 2, HEM, '#000', 'fill-opacity=".5"')}</g>` + rect(0, 0, w, HEM + 1, url('t')) + rect(0, 0, w, HEM + 1, url('y')) + spot()

  // One footlight for each step along the edge of the stage: finished ones burn, the one at work is an outline that breathes
  const far = isSmall ? 30 : 60, from = 86
  const pitch = n > 1 ? (low ? Math.min(28, (w - edge - from) / (n - 1)) : Math.min(110, (w - far * 2) / (n - 1))) : 0
  const lampX = i => (low ? from + i * pitch : w / 2 + (i - (n - 1) / 2) * pitch), size2 = low ? Math.min(5.5, pitch * 0.4 || 5.5) : Math.min(11, Math.max(6, pitch * 0.4 || 11))
  const lamps = many(face === 'ask' ? 0 : n, i => `<g transform="translate(${f1(lampX(i))} ${EDGE + 1})">${footlight(p, size2, i < done, i === now ? move('n', 3, 8, t => `opacity:${(0.625 + 0.375 * Math.cos(2 * Math.PI * t)).toFixed(3)}`, false, 32) : undefined)}</g>`)
  const lit = done ? Math.min(1, (lampX(done - 1) + pitch) / w) : 0

  // The half at the left is what one clicks; beside a long question little of it is to be seen
  const emblem = low ? [8, 5, 56, 56] : [3, 18, isMain ? (s.ask ? Math.min(104, words.left - 14) : 104) : words.left - 16, 108]
  return {
    emblem, words, things,
    lights: low ? {} : { wheel: () => ({
      // The velvet in its own light, not under a white one, and the gold along its edge
      defs: glow(`${u}j`, [[0, c.dark, 0.95], [0.6, c.dark, 0.8], [1, c.dark, 0]]) + glow(`${u}s`, [[0, c.velvet[3], 0.75], [0.5, c.velvet[3], 0.32], [1, c.velvet[3], 0]]) + `<clipPath id="${u}w"><rect y="${isMain ? 17 : 9}" width="${w}" height="${FOOT}"/></clipPath>`,
      body: oval(size[1] * 0.7 + 10, 62, isSmall ? 56 : 84, 62, url('s')) + (isOpen ? stroke(lineOf(...size)(1), c.gold[2], 2, `clip-path="${url('w')}"`) + cord(size[1], 10, 3, 2, 1, c.gold[2], 3.5) : '') + (isMain ? words.svg : '') + oval(40, 115, 52, 17, url('j')) + text(14, 120, face === 'main' ? 'More ›' : '‹ Back', { size: 15, font: 'segoe700' }),
    }) },
    defs: flat(`${u}f`, [[0, c.floor[0]], [1, c.floor[1]]], BACK, EDGE) + flat(`${u}g`, [[0, c.front[0]], [1, c.front[1]]], EDGE, low ? 84 : H) + flat(`${u}n`, [[0, c.velvet[0]], [0.5, c.velvet[1]], [1, c.velvet[2]]], 0, low ? 3 : isMain ? 15 : 7) + lampDefs(c) + `<clipPath id="${u}w"><rect width="${w}" height="${isOpen ? BACK : HEM}"/></clipPath>` +
      (isOpen ? glow(`${u}b`, c.back.map((k, i) => [[0, 0.45, 0.8, 1][i], k]), `gradientUnits="userSpaceOnUse" cx="${f1(cx)}" cy="50" r="${f1(w * (isMain ? 0.52 : 0.8))}"`) + drapeDefs(c, mode, size) + (mode === 'alert' ? HAZARD(BACK - 5) : '')
        : foldsOf('v', c.velvet) + foldsOf('h', [c.gold[0], c.gold[0], c.gold[1], c.gold[2]]) + flat(`${u}t`, [[0, NIGHT, 0.84], [0.5, NIGHT, 0.62], [1, NIGHT, 0.3]], 0, HEM) + grad(`${u}y`, [[0, NIGHT, 0], [lit, NIGHT, 0.02], [Math.min(1, lit + 0.22), NIGHT, 0.42], [1, NIGHT, 0.5]], { x2: 1, y2: 0 }) +
          `<clipPath id="${u}q"><circle r="${R}"/></clipPath>` + glow(`${u}k`, [[0, '#ffe9b8', 0.24], [0.7, '#ffe9b8', 0.12], [0.88, NIGHT, 0.12], [1, NIGHT, 0.45]]) + glow(`${u}x`, [[0, '#2e1408', 0.9], [0.45, '#2e1408', 0.6], [1, '#2e1408', 0]]) + flat(`${u}j`, [[0, '#d89a46'], [1, '#3a2434']], HEM + 4, EDGE) + glow(`${u}i`, [[0, '#fff0c4', 0.95], [0.5, '#ffd98a', 0.6], [1, '#ffc65e', 0]])),
    svg: (isOpen ? open() : closed()) + (low ? rect(0, 0, w, 2, url('n')) + rect(0, 2, w, 1, c.gold[1]) : valance(c, url, w, isMain ? 15 : 6, Math.max(4, Math.round(w / 95)))) + lamps +
      rect(0, EDGE, w, high - EDGE, url('g')) + rect(0, EDGE, w, low ? 2.5 : 3.5, c.gold[1]) + rect(0, EDGE, w, 1, c.gold[2]) + rect(0, EDGE + (low ? 2.5 : 3.5), w, 2, '#000', 'fill-opacity=".45"') +
      // Its sheet lets the scene be seen, but nothing may run through a question
      (face === 'ask' ? rect(words.left - 12, 8, w - edge + 20 - words.left, words.high - 16, isOpen ? c.back[1] : c.front[0], 'rx="10"') : ''),
  }
}

// The whole stage, small: both halves of the curtain and the light between them, or the spot on the closed velvet
const thumb = p => {
  const { mode, c, url } = p, size = [122, 34]
  const isOpen = mode !== 'work', isRed = mode === 'alert'
  // Few characters: the closed velvet is one gradient again and again, what is there twice is drawn once
  const folds = (key, colors) => grad(`${u}${key}`, FOLD.map(([o, k]) => [o * 0.6, shade(colors, k)]).concat(FOLD.slice(1).map(([o, k]) => [1 - o * 0.4, shade(colors, k)]).reverse()), { x1: 0, x2: 32, y2: 0, more: 'gradientUnits="userSpaceOnUse" spreadMethod="repeat"' })
  const velvet = `<g id="${u}V">${rect(0, 0, 160, 55, url('v'))}${rect(0, 55, 160, 5, url('h'))}</g>`
  const defs = lampDefs(c) + flat(`${u}n`, [[0, c.velvet[0]], [0.5, c.velvet[1]], [1, c.velvet[2]]], 0, 9) + (isRed ? HAZARD(53) : '') +
    (isOpen ? flat(`${u}f`, [[0, c.floor[0]], [1, c.floor[1]]], 56, 72) + glow(`${u}b`, c.back.map((k, i) => [[0, 0.45, 0.8, 1][i], k]), 'cx=".5" cy=".4" r=".62"') + drapeDefs(c, mode, size)
      : folds('v', c.velvet) + folds('h', c.gold) + `<clipPath id="${u}q"><circle cx="80" cy="34" r="25"/></clipPath>` + glow(`${u}k`, [[0, '#ffe9b8', 0.3], [0.7, '#ffe9b8', 0.12], [1, NIGHT, 0.5]]))
  return `<defs>${defs}</defs>` + (isOpen
    ? rect(0, 0, 160, 58, url('b')) + (isRed ? iron(80, 160, 58, 0) + rect(0, 53, 160, 5, url('z')) : feather(6, mode === 'ask' ? 0.95 : 0.7, (e, o) => path(`M${f1(66 - 12 * e)} 0H${f1(94 + 12 * e)}L${f1(120 + 18 * e)} 60H${f1(40 - 18 * e)}Z`, c.light, `fill-opacity="${o}"`))) +
      rect(0, 58, 160, 14, url('f')) + `<g id="${u}D"><g transform="scale(.52)">${drape(p, size, 21, 3, 3)}</g></g><use href="#${u}D" transform="translate(160 0) scale(-1 1)"/>`
    : rect(0, 56, 160, 16, '#c98a3a') + velvet + rect(0, 0, 160, 60, NIGHT, 'fill-opacity=".55"') + `<g clip-path="${url('q')}"><use href="#${u}V"/>${oval(80, 34, 25, 25, url('k'))}</g>`) +
    valance(c, url, 160, 10, 4) + `<g id="${u}L" transform="translate(35 69)">${footlight(p, 7, !isRed)}</g>` + many(3, i => `<use href="#${u}L" x="${30 + i * 30}"/>`) + rect(0, 68, 160, 4, c.gold[1]) + rect(0, 68, 160, 1, c.gold[2])
}

export const stage = skin({ look: STAGE, font: ['georgia400', 'georgia700'], scene, thumb, place: ({ isSmall, w }) => ({ x: isSmall ? 88 : w < 700 ? 124 : 148, drop: 5 }) })

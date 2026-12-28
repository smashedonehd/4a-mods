// 24: a valve radio. While the work goes on the needle looks for the next station on the dial, the knob turns with it and the magic eye closes
// when it comes near one; on his turn the station is found and lights the whole glass
import { at, blend, ease, flat, inline, line, many, mix, oval, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, glow, grad, text } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const LOOK = {
  work: { wood: ['#4a2d1c', '#2b180e', '#1c0f08'], vein: '#0e0603', shine: '#b98457', glass: ['#123440', '#0c232c', '#081820'], lamp: ['#8fe3ea', '#3fa3b4'], print: '#9fd3da', needle: '#fdf6e3', brass: 0.62,
    ink: '#f4fcfb', soft: '#c2dcdf', name: '#c2dcdf', value: '#f4fcfb', ...CHIP, dark: '#180d07', edge: '#e9dcc4', bulb: '#e9fdff', halo: '#8fe3ea' },
  ask: { wood: ['#a5663a', '#74401f', '#4c2712'], vein: '#2f1507', shine: '#f0b67c', glass: ['#fff3c4', '#ffdc80', '#fdba45', '#dc8420'], lamp: ['#fffdf0', '#ffe394'], fall: '#ffca62', print: '#6b4310', needle: '#2a1606', brass: 1,
    ink: '#201205', soft: '#4a2d0a', name: '#4f3210', value: '#201205', ...CHIP, dark: '#3d1f0e', edge: '#ffe9b8', bulb: '#fffdf0', halo: '#fff0bd' },
  alert: { wood: ['#5a2217', '#35100b', '#1f0705'], vein: '#120302', shine: '#d06a4c', glass: ['#cf1f29', '#bd1620', '#8d0c15', '#52050b'], lamp: ['#ff8a78', '#e2323a'], print: '#ffb9b0', needle: '#fff3ee', brass: 0.8,
    ink: '#fff', soft: '#ffe6e2', name: '#ffe0dc', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#1b0504', edge: '#ffe3df', bulb: '#ffd9d2', halo: '#ff8a78' },
  done: { wood: ['#5f4128', '#3a2415', '#24150b'], vein: '#130a04', shine: '#c79b66', glass: ['#11714d', '#0e6642', '#095035', '#043524'], lamp: ['#9ff5cd', '#35c48c'], print: '#a6ecca', needle: '#fdf6e3', brass: 0.85,
    ink: '#fff', soft: '#e6faf0', name: '#e6faf0', value: '#fff', ...CHIP, dark: '#1d1109', edge: '#dcf7ea', bulb: '#eafff5', halo: '#9ff5cd' },
}

// ---- The search, for all that moves: 1 beside the station at work, -1 beside the last one, with a rest at both
const TIME = 12
const WAY = [[0, 0], [0.2, 1], [0.3, 1], [0.44, 0.35], [0.7, -1], [0.78, -1], [1, 0]]
const seek = k => { const i = Math.max(1, WAY.findIndex(([t]) => k <= t)), [a, from] = WAY[i - 1], [b, to] = WAY[i]; return mix(from, to, ease((k - a) / (b - a))) }

const brassOf = B => grad(`${u}b`, [[0, blend('#4a3413', '#fff0c2', B)], [0.12, blend('#3a270c', '#e2bd6c', B)], [0.5, blend('#2a1a07', '#9a6d2a', B)], [0.88, blend('#1c1105', '#6b4617', B)], [1, blend('#3a270c', '#e8c67a', B)]])
// One vein of the wood, number `i` at `y0`; it bends around the knob at `kx`. `k`: how strongly
const veinOf = (w, kx, k) => (i, y0) => {
  const n = Math.round(w / 56) + 1, a = 3 + 5 * rnd(i), b = rnd(i + 50)
  const wave = v => y0 + k * (a * Math.sin(v / 120 + y0 * 0.024 + b * 0.3) + 11 * Math.exp(-(((v - kx - 20) / 62) ** 2)) * Math.sin(y0 * 0.075))
  return 'M' + many(n, q => { const v = (q * (w + 6)) / (n - 1); return `${q ? ' ' : ''}${f1(v)} ${f1(wave(v))}` })
}
// Broad soft bands and fine veins over them
const woodOf = (c, w, high, kx, k) => {
  const vein = veinOf(w, kx, k)
  const paint = (d, isDark, alpha, wide) => `<path d="${d}" stroke="${isDark ? c.vein : c.shine}" stroke-opacity="${alpha.toFixed(2)}" stroke-width="${f1(wide)}"/>`
  return rect(0, 0, w, high, `url(#${u}w)`) + '<g fill="none" stroke-linejoin="round">' + many(high / 21, i => paint(vein(i + 80, 8 + i * 21), i % 2, i % 2 ? 0.16 : 0.07, k * (7 + 7 * rnd(i)))) +
    many(high / 5.2, i => paint(vein(i, 1 + i * 5.2), i % 4, i % 4 ? 0.14 + 0.32 * rnd(i + 9) : 0.12 + 0.12 * rnd(i + 4), 0.5 + 1.2 * rnd(i + 20))) + '</g>'
}
// Fluted bakelite with a spun brass plate, around 0 0; it turns, the light on it does not
const knobOf = ({ c, mode, url, move }, R, turn, cuts = 60) => {
  const flutes = R < 40 ? 30 : 44, wide = (2 * Math.PI * R * 0.93) / flutes, rim = f1(R * 0.14), r = R * 0.55
  const spun = many(cuts, i => {
    const a = (i * 2 * Math.PI) / cuts, b = ((i + 1.25) * 2 * Math.PI) / cuts
    const shine = Math.max(0, Math.cos(2 * (a - 0.95))) ** 3 * 0.85 + Math.max(0, Math.cos(2 * (a + 0.35))) ** 8 * 0.35 + 0.12 * Math.sin(a * 9) ** 2
    return `<path d="M0 0L${f1(r * Math.cos(a))} ${f1(r * Math.sin(a))}L${f1(r * Math.cos(b))} ${f1(r * Math.sin(b))}Z" fill="${blend(blend('#2a1a08', '#7a5420', c.brass), blend('#6b4c22', '#ffefc0', c.brass), Math.min(1, shine))}"/>`
  })
  const ring = (at, more) => `<circle r="${f1(at)}" fill="none" ${more}/>`
  return oval(R * 0.06, R * 0.2, R * 1.28, R * 1.24, url('o')) + `<circle r="${R + 3}" fill="#000" fill-opacity=".45"/>${ring(R + 1.5, `stroke="${url('b')}" stroke-width="2"`)}<circle r="${R}" fill="${url('j')}"/>` +
    `<g transform="rotate(${f1(turn)})"><g ${mode === 'work' ? move('t', TIME, 24, k => `transform:rotate(${f1(14 * seek(k))}deg)`) : ''}>${ring(R * 0.93, `stroke="#000" stroke-opacity=".5" stroke-width="${rim}" stroke-dasharray="${(wide / 2).toFixed(3)}"`)}` +
    `${ring(R * 0.93, `stroke="#fff" stroke-opacity=".13" stroke-width="${rim}" stroke-dasharray="1.200 ${(wide - 1.2).toFixed(3)}" stroke-dashoffset="${(-wide / 2).toFixed(3)}"`)}${rect(-1.6, -R * 0.86, 3.2, R * 0.25, '#f6ead0', 'rx="1.600"')}</g></g>` +
    ring(R * 0.88, 'stroke="#fff" stroke-opacity=".14"') + `<circle r="${R}" fill="${url('l')}"/><circle r="${f1(R * 0.59)}" fill="#000" fill-opacity=".55"/>${spun}` +
    ring(r, `stroke="#fff3cf" stroke-opacity="${f1(0.7 * c.brass)}"`) + (cuts > 20 ? ring(R * 0.38, 'stroke="#000" stroke-opacity=".14"') + ring(R * 0.2, 'stroke="#000" stroke-opacity=".12"') : '') +
    // The light of the dial on the near side of the knob
    `<path d="M${f1(-R * 0.42)} ${f1(-R * 0.9)}A${R} ${R} 0 0 0 ${f1(-R * 0.42)} ${f1(R * 0.9)}" fill="none" stroke="${c.lamp[mode === 'work' ? 0 : 1]}" stroke-opacity="${mode === 'work' ? 0.35 : 0.75}" stroke-width="1.600" stroke-linecap="round"/>`
}
const knobDefs = glow(`${u}o`, [[0, '#000', 0.75], [0.7, '#000', 0.55], [1, '#000', 0]]) + glow(`${u}j`, [[0, '#6e3a22'], [0.5, '#44200f'], [1, '#1f0d06']], 'cx=".36" cy=".26" r=".85"') +
  grad(`${u}l`, [[0, '#fff', 0.3], [0.35, '#fff', 0], [1, '#000', 0.45]], { x1: 0.3, x2: 0.7 })

// The glass G with its brass frame: `lit` light around the pointer at `start`, `dy` down
const glassOf = ({ c, mode, url }, G, inside) => {
  const box = (d, more) => `<rect x="${f1(G.x - d)}" y="${f1(G.y - d)}" width="${f1(G.w + d * 2)}" height="${f1(G.h + d * 2)}" rx="${f1(G.r + d)}" ${more}/>`
  return `<clipPath id="${u}x">${box(0, '')}</clipPath>` + box(5, 'fill="#000" fill-opacity=".4"') + `<path d="M${f1(G.x + 8)} ${f1(G.y + G.h + 5.5)}H${f1(G.x + G.w - 8)}" stroke="#fff" stroke-opacity=".16"/>` + box(3, `fill="${url('b')}"`) + box(0.8, 'fill="#1a0f06"') +
    `<g clip-path="${url('x')}">${rect(G.x, G.y, G.w, G.h, url(mode === 'work' ? 'g' : 'p'))}${inside}${rect(G.x, G.y, G.w, 16, url('k'))}${rect(G.x, G.y + G.h - 22, G.w, 22, url('e'))}` +
    `<rect x="${G.x + 2.5}" y="${G.y + 2.5}" width="${f1(G.w - 5)}" height="${G.h - 5}" rx="${G.r - 2.5}" fill="none" stroke="${url('i')}" stroke-width="1.200"/></g>`
}
const glassDefs = ({ c, mode }, G, start, dy) => brassOf(c.brass) +
  (mode === 'work' ? flat(`${u}g`, [[0, c.glass[2]], [0.6, c.glass[1]], [1, c.glass[0]]], G.y, G.y + G.h) + glow(`${u}p`, [[0, c.lamp[1], 0.75], [0.25, c.lamp[1], 0.5], [0.6, c.lamp[1], 0.16], [1, c.lamp[1], 0]])
    : glow(`${u}p`, [[0, c.glass[0]], [0.3, c.glass[1]], [0.66, c.glass[2]], [1, c.glass[3]]], `cx="${start}" cy="0" r="${f1(G.w * 0.9)}" ${at} gradientTransform="translate(0 ${dy}) scale(1 .42)"`)) +
  grad(`${u}k`, [[0, '#000', mode === 'ask' ? 0.3 : 0.55], [1, '#000', 0]]) + grad(`${u}e`, [[0, c.lamp[0], 0], [1, c.lamp[0], mode === 'ask' ? 0.6 : 0.2]]) + grad(`${u}i`, [[0, '#000', 0.35], [0.4, '#fff', 0.08], [1, c.lamp[0], 0.85]])
// Where the station is found, rings of light go out from it
const ringsDefs = (mode, x, y, r) => glow(`${u}q`, [[0, '#fff', 0], [0.5, '#fff', mode === 'ask' ? 0.16 : 0.03], [0.93, '#fff', mode === 'ask' ? 0.62 : 0.13], [1, '#fff', 0]], `cx="${x}" cy="${y}" r="${r}" spreadMethod="repeat" ${at}`)

// The words on the glass from x to `right`, whose distance is a multiple of 6 so that the lines of the scale fall on whole pixels, and the
// knob (R) and the eye (E) in the wood beside it
const planOf = ({ w, low, edge }) => {
  const [left, pad, side, R, E] = low ? [64, 14, edge - 14, 21, 0] : w < 520 ? [11, 14, 62, 23, 11] : w < 700 ? [13, 20, 100, 37, 15] : [13, 24, 147, 50, 17]
  const x = left + pad, right = x + Math.floor((w - left - side - pad * 2) / 6) * 6
  return { left, pad, x, right, R, E, kx: low ? 31 : (right + pad + 3 + w) / 2, ky: low ? 33 : 116 }
}

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, high, n, done, now, url, move } = p
  const { left, pad, x, right, R, E, kx, ky } = planOf(p)
  const isFound = mode === 'ask' || mode === 'done', isDial = low || face === 'main'
  // Compact the glass goes on over the upper and the right edge of the picture. For a question it is the very sheet the base lays on it
  const G = low ? { x: left, y: -16, w: w - left + 16, h: 82, r: 12 } : face === 'ask' ? { x: x - 11, y: 9, w: right - x + 18, h: p.words.high - 18, r: 9 }
    : { x: left, y: isDial ? 11 : 4, w: right + pad - left, h: isDial ? 162 : 113, r: 13 }

  // ---- the dial: rail, up to the stations (compact they are beads on the rail, clear of the words), their height and width. The pointer stands on the last finished one; while it searches, or when a
  // trouble took the station away, it is on its way to the next
  const [rail, up, tall, slit, foot] = low ? [57, 3, 6, 3, 65] : [126, 15, 12, n > 12 ? 3 : 5, 139]
  const station = i => Math.round(mix(x, right, (i + 0.5) / Math.max(1, n)))
  const from = !n ? mix(x, right, mode === 'ask' ? 0.5 : 0.3) : done ? station(done - 1) : x + 5
  const to = n && done < n && !isFound ? station(done) : from
  const start = Math.round((from + to) / 2), swing = to > from ? Math.min(40, (to - from) * 0.4) : 26
  const wide = low ? 60 : 84, high1 = low ? 0.5 : 1
  const isNoise = v => mode === 'alert' && Math.abs(v - start) < wide
  const ticks = many((right - x) / 6 + 1, i => (isNoise(x + i * 6) ? '' : `M${x + i * 6 + (i ? -0.5 : 0.5)} ${rail + 2}v${(i % 10 ? (i % 5 ? 4 : 6) : 8) * high1}`))
  // In a trouble the line of the scale breaks into static around the pointer that lost its station; it keeps below the words
  const noise = many(wide / 2 + 1, i => { const v = i * 4 - wide; if (start + v < x || start + v > right) return ''; const k = Math.cos((v / wide) * (Math.PI / 2)) ** 1.3 * (0.35 + 0.65 * rnd(i + 11)) * high1; return `L${start + v} ${f1(0.5 + (i % 2 ? -13 : 8) * k)}` })
  const ink = mode === 'ask' ? c.ink : c.lamp[0], mid = rail - up + tall / 2
  const stations = many(n, i => {
    const X = station(i) - slit / 2
    if (i < done) return (mode === 'ask' ? '' : oval(station(i), mid, low || n > 12 ? 8 : 13, low ? 8 : 13, url('h'))) + rect(X, rail - up, slit, tall, ink, `rx="${slit / 2}"`)
    if (i === now) return rect(X + 0.6, rail - up + 0.6, slit - 1.2, tall - 1.2, 'none', `rx="${slit / 2 - 0.6}" stroke="${ink}" stroke-width="1.500" ${mode === 'work' ? move('n', TIME, 24, k => `opacity:${(0.55 + 0.45 * Math.max(0, seek(k))).toFixed(3)}`) : ''}`)
    return rect(X, rail - up, slit, tall, c.print, `rx="${slit / 2}" fill-opacity=".28"`)
  })
  const scale = mode === 'alert' ? `M${x} ${rail + 0.5}H${Math.max(x, start - wide)}M${Math.min(right, start + wide)} ${rail + 0.5}H${right}` : `M${x} ${rail + 0.5}H${right}`

  const words = p.words ?? say(s, x, 22, right - x, 84, { font: p.font, max: isSmall ? 40 : 50, ink: c.ink, soft: c.soft })
  // How far down the letters reach: the pointer begins under them
  const deep = Math.max(...[...words.svg.matchAll(/ y="([\d.]+)" font-size="([\d.]+)"/g)].map(m => +m[1] + m[2] * 0.22))
  const tip = low ? 51 : Math.max(90, Math.ceil(deep) + 3)
  // The largest letters with the most figures; what is wrong and Tasks have to stand there, on a narrow glass at last in smaller ones
  const rows = (isSmall ? [[20, 25, 7], [18, 23, 6], [16, 20, 4], [15.4, 20, 2.4]] : w < 700 ? [[19, 26, 8], [18, 24, 7], [17, 22, 5]] : [[20, 28, 9], [19, 26, 8], [18, 24, 7]])
    .map(([size, first, pad]) => inline(p, { x, y: 161, room: right - x, size, first, gap: [13.5, 54], pad }))
  const isApart = l => l.every((i, j) => !j || i.left - l[j - 1].left - l[j - 1].width > 5)
  const isWhole = l => (!n || l[0].key === 'plan') && isApart(l)
  const [one, two, ...least] = rows
  const things = p.things ?? (isWhole(one) && one.length >= two.length ? one : [two, one].find(isWhole) ?? least.find(isApart) ?? least.at(-1))

  const needle = `<g ${mode === 'work' ? move('m', TIME, 24, k => `transform:translateX(${f1(swing * seek(k))}px)`) : ''}>${mode === 'work' ? oval(start, mid, low ? 26 : 44, low ? 20 : 44, url('h')) : ''}${rect(start + 3, tip + 4, 2, foot - 3 - tip, url('d'))}${rect(start - 1, tip, 2, foot - tip, url('v'))}</g>`
  const dial = !isDial ? '' : (isFound ? rect(G.x, G.y, G.w, G.h, url('q'), `mask="${url('n')}"`) + oval(start, rail - 9, (mode === 'ask' ? 70 : 34) * high1, (mode === 'ask' ? 70 : 34) * high1, url('h')) : '') +
    `<path d="${scale}" stroke="${c.print}" stroke-opacity=".8"/><path d="${ticks}" stroke="${c.print}" stroke-opacity=".62"/>` +
    (mode === 'alert' ? `<g transform="translate(0 ${rail})"><path d="${noise.replace('L', 'M')}" fill="none" stroke="${c.needle}" stroke-width="1.300" stroke-linejoin="round" ${move('b', 1.5, 6, k => `transform:scaleY(${[1, 0.55, 0.85, 0.4, 0.95, 0.6, 1][Math.round(k * 6)]})`)}/></g>` : '') + stations + needle
  const pool = mode === 'work' ? oval(start, rail - 18, low ? 150 : 200, low ? 60 : 104, url('p')) : ''

  // ---- the magic eye: a ring of light with a shadow across it, which closes to a line when the station is found
  const shut = { work: 1, alert: 1.5 }[mode] ?? 0.07
  const wedge = () => `<path ${mode === 'work' ? move('a', TIME, 24, k => `transform:scaleX(${(0.95 - 0.7 * Math.abs(seek(k))).toFixed(3)})`) : ''} d="M0 0L${-E} ${-E * 1.2}H${E}ZM0 0L${-E} ${E * 1.2}H${E}Z" fill="#071013"/>`
  const eye = !E ? '' : `<g transform="translate(${f1(kx)} 33)">${oval(0, 0, E * 2.3, E * 2.3, url('h'), 'opacity=".7"')}<circle r="${E + 3.5}" fill="#000" fill-opacity=".45"/><circle r="${E + 2.5}" fill="${url('b')}"/><circle r="${E + 0.6}" fill="#050403"/><circle r="${E}" fill="${url('y')}"/>` +
    `<g clip-path="${url('c')}"><g transform="scale(${shut} 1)">${wedge()}</g></g><circle r="${E}" fill="none" stroke="#000" stroke-opacity=".35"/><circle r="${f1(E * 0.27)}" fill="#0b0806"/>` +
    `<path d="M${f1(-E * 0.72)} ${f1(-E * 0.4)}A${f1(E * 0.83)} ${f1(E * 0.83)} 0 0 1 ${f1(-E * 0.3)} ${f1(-E * 0.77)}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.400" stroke-linecap="round"/></g>`

  // Under the pointer the brass around the knob and the eye shines. The word stands on the large knob, under a small one
  const bright = (x, y, r) => `<g transform="translate(${f1(x)} ${y})" fill="none" stroke="${c.bulb}"><circle r="${r + 4}" stroke-width="7" stroke-opacity=".22"/><circle r="${r + 1.5}" stroke-width="2.500"/></g>`
  const wheel = () => ({
    defs: glow(`${u}j`, [[0, '#000', 0.9], [0.55, '#000', 0.7], [1, '#000', 0]]),
    body: bright(kx, ky, R) + (E ? bright(kx, 33, E) : '') + (low ? '' : (R < 50 ? '' : oval(kx, ky + R - 13, 46, 15, url('j'))) + text(kx, ky + R + (R < 50 ? 21 : -8), face === 'main' ? 'More ›' : '‹ Back', { size: 15, font: 'segoe700', fill: '#fff', anchor: 'middle' })),
  })
  const fall = c.fall ?? c.lamp[1]
  return {
    words, lights: { wheel }, emblem: low ? [6, 8, 50, 50] : [kx - R - 5, 10, R * 2 + 10, ky + R - 4],
    // With Tasks the finished stations light up
    things: things.map(i => (i.key === 'plan' ? { ...i, light: () => i.light() + many(done, k => p.shine(station(k), mid, n > 12 ? 11 : 20, n > 12 ? 16 : 20, 0.9) + rect(station(k) - slit / 2 - 0.5, rail - up - 1, slit + 1, tall + 2, mode === 'ask' ? c.ink : c.bulb, `rx="${slit / 2}"`)) } : i)),
    defs: grad(`${u}w`, [[0, c.wood[0]], [0.42, c.wood[1]], [0.8, c.wood[2]], [1, c.dark]]) + glassDefs(p, G, start, low ? 44 : 100) + knobDefs +
      (isFound && isDial ? ringsDefs(mode, start, rail - 9, low ? 30 : 46) + `<mask id="${u}n">${rect(0, 0, w, 184, url('m'))}</mask>` + glow(`${u}m`, [[0, '#fff'], [0.45, '#fff', 0.8], [1, '#fff', 0.12]], `cx="${start}" cy="${rail - 9}" r="${f1(G.w * 0.62)}" ${at}`) : '') +
      glow(`${u}h`, [[0, c.lamp[0], mode === 'ask' ? 1 : 0.6], [0.4, c.lamp[0], 0.2], [1, c.lamp[0], 0]]) + flat(`${u}v`, [[0, c.needle, 0], [0.2, c.needle]], tip, foot) + flat(`${u}d`, [[0, '#000', 0], [0.3, '#000', mode === 'ask' ? 0.2 : 0.32]], tip + 4, foot) +
      glow(`${u}y`, [[0.3, c.lamp[1]], [0.75, c.lamp[0]], [1, c.lamp[1]]], `cx="0" cy="0" r="${E}" ${at}`) + `<clipPath id="${u}c"><circle r="${E}"/></clipPath>` +
      glow(`${u}f`, [[0, fall, mode === 'ask' ? 0.6 : 0.34], [0.5, fall, mode === 'ask' ? 0.22 : 0.1], [1, fall, 0]]),
    svg: woodOf(c, w, high, kx, low ? 0.4 : 1) + (low ? oval(left + 4, 30, 60, 60, url('f')) : oval(G.x + G.w - 6, 92, (w - right - pad) * 0.9, 128, url('f'))) + rect(0, 0, w, 1.2, '#fff', 'fill-opacity=".28"') +
      glassOf(p, G, pool + dial) + eye + `<g transform="translate(${f1(kx)} ${ky})">${knobOf(p, R, -130 + 260 * (n ? done / n : 0.5), R < 40 ? 36 : 60)}</g>`,
  }
}

// The knob and the pointer on its station, close
const thumb = p => {
  const { c, mode, n, done, url } = p
  const G = { x: -16, y: 7, w: 104, h: 48, r: 9 }, isFound = mode === 'ask' || mode === 'done'
  return '<defs>' + grad(`${u}w`, [[0, c.wood[0]], [0.5, c.wood[1]], [1, c.wood[2]]]) + glassDefs(p, G, 44, 30) + knobDefs + '</defs>' +
    rect(0, 0, 160, 72, url('w')) + line(many(5, i => veinOf(160, 122, 0.5)(i, 4 + i * 15)), c.vein, 1, 'stroke-opacity=".45"') + glassOf(p, G, (mode === 'work' ? oval(44, 32, 60, 40, url('p')) : isFound ? many(3, i => `<circle cx="44" cy="32" r="${18 + i * 16}" fill="none" stroke="#fff" stroke-opacity="${mode === 'ask' ? 0.4 : 0.1}" stroke-width="6"/>`) : line(many(27, i => `L${i * 3.5 - 2} ${f1(34 + (i % 2 ? -19 : 12) * Math.max(0.06, 1 - Math.abs(i - 13) / 9) * (0.4 + 0.6 * rnd(i + 11)))}`).replace('L', 'M'), c.needle, 1.4, 'stroke-linejoin="round" opacity=".85"')) +
      `<path d="M0 41.500H88M${many(15, i => `M${i * 6 - 0.5} 43v${i % 5 ? 3 : 6}`).slice(1)}" stroke="${c.print}" stroke-opacity=".8"/>` + rect(43, 15, 2.4, 36, c.needle)) +
    `<g transform="translate(124 36)">${knobOf(p, 27, -130 + 260 * (n ? done / n : 0.5), 16)}</g>`
}

export const radio = skin({ look: LOOK, font: ['franklin400', 'franklin400'], scene, thumb, place: p => { const { x, right } = planOf(p); return { x, end: right } } })

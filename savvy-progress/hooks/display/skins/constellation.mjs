// 25: the night sky over the mountains. The plan is the Big Dipper: a star for each step, joined as they are finished; a light runs along the line
// to the star at work. His turn the milky way burns gold, in a trouble the line is torn, and when all is done the northern lights stand in the sky
import { blend, ease, flat, inline, line, many, mix, oval, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, glow, grad, H, text } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const SKY = {
  work: { sky: ['#040a1d', '#0b1d44', '#1f4f78'], far: ['#2c5a83', '#1c3d62'], mid: ['#152c4b', '#0a172b'], snow: '#a9cbe8', land: ['#081120', '#04080f'], star: '#eaf3ff', aura: '#8fc0ff',
    ink: '#fff', soft: '#d3e0f2', name: '#b9c9e0', value: '#fff', ...CHIP, dark: '#04080f', edge: '#dbe6f5', bulb: '#f4f9ff', halo: '#8fc0ff' },
  ask: { sky: ['#150f38', '#3a1f55', '#8a4560'], far: ['#c98253', '#8c4f55'], mid: ['#5a3150', '#27163a'], snow: '#ffe2a6', land: ['#1b1029', '#0d0716'], star: '#fffdf2', aura: '#ffd37a',
    ink: '#21102a', soft: '#331628', name: '#dccfe0', value: '#fff', ...CHIP, dark: '#0d0716', edge: '#ffe9b5', bulb: '#fffbe6', halo: '#ffd37a' },
  alert: { sky: ['#4a0509', '#990f19', '#c4232a'], far: ['#8a1720', '#5f0d16'], mid: ['#43090f', '#200407'], snow: '#ff9a8c', land: ['#170306', '#0a0102'], star: '#fff1ec', aura: '#ff9d8c',
    ink: '#fff', soft: '#ffe7e3', name: '#f3c9c5', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#0a0102', edge: '#ffe3df', bulb: '#ffd9d2', halo: '#ff8d7d' },
  done: { sky: ['#03141d', '#053435', '#0d6e5c'], far: ['#1b7a68', '#0e5149'], mid: ['#0b3c38', '#05201f'], snow: '#b5f5d8', land: ['#04191a', '#020c0d'], star: '#f3fff9', aura: '#8dffcb',
    ink: '#fff', soft: '#ddf9ec', name: '#b9dfd0', value: '#fff', ...CHIP, dark: '#020c0d', edge: '#dcf7ec', bulb: '#eafff5', halo: '#8dffcb' },
}

// ---- The figure: the seven stars as they stand in the sky, handle first (from their real coordinates, turned by 45 degrees)
const DIPPER = [[-13, -6.2], [-6.2, -5.9], [-2.8, -3.1], [1.6, 0.1], [1.7, 4.7], [9.5, 6.6], [11.8, 1.6]]
const along = v => { const i = Math.min(5, Math.floor(v)); return [0, 1].map(a => mix(DIPPER[i][a], DIPPER[i + 1][a], v - i)) }
// Where on that line the steps stand (0 to 6): the corners first, further ones between them where the gap is widest
const placesOf = n => {
  if (n < 7) return [[], [6], [0, 6], [0, 3, 6], [0, 2, 4, 6], [0, 1, 3, 5, 6], [0, 1, 3, 4, 5, 6]][n]
  const parts = DIPPER.slice(1).map(([x, y], i) => ({ long: Math.hypot(x - DIPPER[i][0], y - DIPPER[i][1]), k: 1 }))
  for (let i = 7; i < n; i++) parts.reduce((a, b) => (b.long / b.k > a.long / a.k ? b : a)).k++
  return [0, ...parts.flatMap(({ k }, i) => Array.from({ length: k }, (_, j) => i + (j + 1) / k))]
}
const spark = (L, fill) => `<path d="M0 ${f1(-L)}Q0 0 ${f1(L)} 0Q0 0 0 ${f1(L)}Q0 0 ${f1(-L)} 0Q0 0 0 ${f1(-L)}Z" fill="${fill}"/>`
const haloOf = c => glow(`${u}h`, [[0, c.aura, 0.85], [0.25, c.aura, 0.4], [0.6, c.aura, 0.1], [1, c.aura, 0]])

// Drawn with its middle at ox, oy and `k` px for a unit; answers also what lies over it under the pointer
const figureOf = ({ mode, c, n, done, now, url, move, isSmall, low }, ox, oy, k) => {
  const pt = ([a, b]) => `${f1(ox + a * k)} ${f1(oy + b * k)}`
  const places = placesOf(n)
  // The part of its line between two places, over the corners that lie between them
  const way = (a, b) => `M${[a, ...[1, 2, 3, 4, 5].filter(v => v > a && v < b), b].map(v => pt(along(v))).join('L')}`
  const bow = `M${pt(DIPPER[6])}L${pt(DIPPER[3])}`, isFlare = mode === 'ask'
  const r = (n > 12 ? 2 : n > 7 ? 2.3 : 2.9) * (low ? 0.5 : isSmall ? 0.82 : 1), thin = low ? 0.75 : 1
  const put = (v, body) => `<g transform="translate(${pt(along(v))})">${body}</g>`
  // At work: the light goes to the next star, the line behind it lights up, the star flares when it comes, and all fades
  const [from, to] = [places[done - 1], places[done]]
  const isOne = mode === 'work' && now > 0, isAll = mode === 'work' && now < 0
  const flare = mode !== 'work' ? '' : now > 0 ? move('t', 5, 20, q => { const f = ease((q - 0.4) / 0.15) * (1 - ease((q - 0.6) / 0.4)); return `opacity:${(0.35 + 0.65 * f).toFixed(3)};transform:scale(${(0.75 + 0.45 * f).toFixed(3)})` })
    : move('t', 2.5, 10, q => `opacity:${(0.65 + 0.35 * Math.cos(2 * Math.PI * q)).toFixed(3)}`)
  const star = (v, i) => {
    // On a long plan the seven corners stay the big stars, the steps between them are small ones
    const [halo, ray] = v % 1 === 0 ? (isFlare ? [8, 5.6] : [5.5, 4.4]) : isFlare ? [5, 2.6] : [4, 2]
    return put(v, i < done ? oval(0, 0, r * halo, r * halo, url('h')) + spark(r * ray, c.star) + oval(0, 0, r, r, c.star)
      : i === now ? `<g ${flare}>${oval(0, 0, r * 5, r * 5, url('h'))}${spark(r * 3.8, c.star)}</g>` + oval(0, 0, r + 1.2 * thin, r + 1.2 * thin, c.sky[1], `stroke="${c.star}" stroke-width="${1.3 * thin}"`)
        : oval(0, 0, r * 0.7, r * 0.7, c.star, 'opacity=".7"'))
  }
  // The light: on its way until `end` of the time, then it goes out and is back at the start before it is seen again
  const [time, points, end] = isOne ? [5, 20, 0.55] : [16, 32, 0.75]
  const lightAt = q => { const [x, y] = along(q > end + 0.12 ? (isOne ? from : 0) : isOne ? mix(from, to, ease(q / end)) : Math.min(6, (6 * q) / end)); return `transform:translate(${f1(ox + x * k)}px,${f1(oy + y * k)}px);opacity:${+(Math.min(1, q / 0.05) * Math.min(1, Math.max(0, (end + 0.1 - q) / 0.1))).toFixed(3)}` }
  // The attributes beside `move` are the still picture, for whoever wants less motion
  const [hx, hy] = along(isOne ? mix(from, to, 0.55) : 3)
  const light = !isOne && !isAll ? '' : (isOne ? line(way(from, to), c.star, 1.5 * thin, 'stroke-opacity=".3"') + line(way(from, to), c.star, 1.5 * thin, move('l', 5, 20, q => `opacity:${(ease(q / 0.5) * (1 - ease((q - 0.65) / 0.35))).toFixed(3)}`) + ' opacity=".3"') : '') +
    `<g ${move('p', time, points, lightAt)} transform="translate(${pt([hx, hy])})">${oval(0, 0, 11 * thin, 11 * thin, url('h'))}${oval(0, 0, 2 * thin, 2 * thin, '#fff')}</g>`

  const isBroken = mode === 'alert' && to !== undefined
  // Trouble: the line is torn, and what was still to come hangs down from it and sways
  const torn = () => {
    const [px, py] = along(done ? mix(from, to, 0.68) : to)
    return (done ? line(way(from, mix(from, to, 0.4)), c.star, 1.5 * thin) : '') +
      `<g transform="translate(${f1(ox + px * k + 0.7 * k)} ${f1(oy + py * k + (low ? 0.8 : 1.6) * k)})"><g ${move('b', 4, 16, q => `transform:rotate(${f1(14 + 4 * Math.sin(2 * Math.PI * q))}deg)`)} transform="rotate(14)"><g transform="translate(${f1(-ox - px * k)} ${f1(-oy - py * k)})" opacity=".85">` +
      `${done ? line(way(mix(from, to, 0.68), to), c.star, 1.5 * thin) : ''}${line(way(to, 6), c.star, thin, 'stroke-opacity=".8"')}${places.slice(done).map((v, i) => star(v, i + n)).join('')}</g></g></g>`
  }
  // What lights up under the pointer: the stars at `list` with their line, small ones as points
  const lit = (list, size, isLarge) => list.length ? line(list.length > 1 ? way(list[0], list.at(-1)) : '', c.bulb, 2 * thin, 'stroke-linejoin="round"') + [[7.5, 0.16], [4.6, 0.24], [2.4, 1]].map(([wide, alpha]) => line(list.map(v => `M${pt(along(v))}h.1`).join(''), alpha < 1 ? c.bulb : '#fff', f1(size * wide), `stroke-linecap="round" stroke-opacity="${alpha}"`)).join('') +
    (isLarge ? list.map(v => put(v, spark(size * (isFlare ? 6.4 : 5.4), '#fff'))).join('') : '') : ''
  return {
    svg: line(way(0, 6) + `L${pt(DIPPER[3])}`, c.star, thin, `stroke-opacity="${isBroken ? 0.22 : 0.42}" stroke-dasharray="1.500 3"`) +
      // Without a plan the whole figure shines
      (n ? '' : line(way(0, 6) + bow, c.star, 1.2 * thin, 'stroke-opacity=".6"') + DIPPER.map((_, v) => put(v, oval(0, 0, r * 6, r * 6, url('h')) + spark(r * 4.4, c.star) + oval(0, 0, r, r, c.star))).join('')) +
      (done > 1 ? line(way(places[0], from), c.star, (isFlare ? 2 : 1.5) * thin, 'stroke-opacity=".85" stroke-linejoin="round"') : '') + (n && done === n ? line(bow, c.star, 1.5 * thin, 'stroke-opacity=".85"') : '') +
      places.slice(0, isBroken ? done : n).map(star).join('') + light + (isBroken ? torn() : ''),
    steps: () => lit(places.slice(0, done), r, n < 8),
    all: () => isBroken ? lit(places.slice(0, done), r, n < 8) : line(bow, c.bulb, 2 * thin) + lit([0, 1, 2, 3, 4, 5, 6], (low ? 1.2 : isSmall ? 1.9 : 2.9), true),
  }
}

// ---- The mountains: valleys and peaks by turns, each peak with a shaded side and snow. `Y`: where the height y of the large picture stands
const range = (c, high, list, m, Y, fill, snow, shade, rim) => {
  const P = list.map(([a, b]) => [a * m, Y(b)]), edge = P.map(q => q.map(f1).join(' ')).join('L')
  return `<path d="M0 ${high}L${edge}V${high}Z" fill="${fill}"/>` + P.map(([a, b], i) => {
    if (i % 2 === 0) return ''
    const [la, lb] = P[i - 1], [ra, rb] = P[i + 1], drop = Math.max(lb, rb) - b
    const to = (x2, y2, v) => `L${f1(mix(a, x2, v))} ${f1(mix(b, y2, v))}`
    const inner = (x2, v, down) => `L${f1(mix(a, x2, v))} ${f1(b + drop * down)}`
    const top = `M${f1(a)} ${f1(b)}`
    return `<path d="${top}${to(ra, rb, 0.5)}${inner(ra, 0.3, 0.42)}${inner(ra, 0.2, 0.7)}${inner(ra, 0.06, 0.5)}${inner(la, 0.1, 0.72)}${inner(la, 0.24, 0.5)}${inner(la, 0.36, 0.76)}${to(la, lb, 0.5)}Z" fill="${c.snow}" fill-opacity="${snow}"/>` +
      `<path d="${top}L${f1(ra)} ${f1(rb)}${inner(ra, 0.4, 1.3)}${inner(ra, 0.26, 0.8)}${inner(ra, 0.08, 0.5)}Z" fill="${c.mid[1]}" fill-opacity="${shade}"/>`
  }).join('') + line(`M${edge}`, c.snow, 0.8, `stroke-opacity="${rim}"`)
}
const FAR = [[0, 124], [34, 114], [70, 125], [118, 110], [166, 126], [214, 116], [262, 127], [318, 119], [372, 128], [430, 118], [478, 127], [528, 113], [566, 124], [614, 110], [656, 122], [704, 105], [748, 119], [790, 111], [830, 122]]
const MID = [[0, 134], [22, 126], [58, 138], [92, 129], [140, 141], [196, 134], [250, 143], [330, 138], [410, 143], [486, 133], [540, 140], [590, 127], [634, 138], [668, 122], [716, 136], [756, 124], [800, 138]]

// Soft from the middle to the edge; `a` is how thick it is in the middle
const puff = (id, col, a) => glow(`${u}${id}`, [[0, col, a], [0.4, col, a * 0.9], [0.68, col, a * 0.46], [0.86, col, a * 0.13], [1, col, 0]])
const curtains = (a, b, d) => grad(`${u}a`, [[0, a, 0], [0.34, a, 0.44], [0.72, b, 0.72], [0.87, b, 0.9], [0.955, d], [0.98, d, 0.6], [1, d, 0]]) + grad(`${u}b`, [[0, d, 0], [0.55, d, 0.05], [0.8, d, 0.14], [1, d, 0.6]])
const LIGHT = {
  work: () => puff('a', '#5a74d8', 0.36) + puff('d', '#cfc6ff', 0.32) + puff('e', '#0a1536', 0.42), ask: () => puff('a', '#c8587a', 0.8) + puff('d', '#fff8dc', 1),
  alert: () => curtains('#8c0d2a', '#bb1a25', '#ff5f4c'), done: () => curtains('#1a6f8a', '#10805b', '#62ffb4'),
}
const GOLD = ['#53305f', '#8a3f6a', '#c25a62', '#ea8650', '#ffb055', '#ffcb72', '#ffdf98', '#fff0c4', '#fff8de']

const leftOf = p => (p.low ? 78 : p.isSmall ? 118 : 190)
const scene = p => {
  const { s, w, face, low, mode, c, isSmall, edge, high, url, move } = p
  const isMain = !low && face === 'main', tx = leftOf(p), room = w - edge - tx, q = low ? 0.5 : 1
  // The land of the other faces lies a little higher, so that the sentence there stands on it
  const Y = low ? y => 70 + (y - 146) * 0.42 : isMain ? y => y : y => y - 4
  const words = p.words ?? say(s, tx, 20, room, 88, { font: p.font, max: isSmall ? 38 : 52, ink: c.ink, soft: c.soft })
  const row = p.things ?? inline(p, { x: edge, y: 170, room: w - edge * 2, size: 20, first: isSmall ? 25 : 28, gap: [isSmall ? (figuresOf(s).some(i => i.isHot) ? 14 : 16) : 18, 62], pad: isSmall ? 7 : 9 })

  // ---- the sky: small stars, dim where the figure stands. At work the larger ones twinkle, by turns
  const turns = {}, large = [] // the larger ones keep apart, or they look like a row of dots
  const twinkle = i => (turns[i] ??= move('ku'[i], 4, 16, k => `opacity:${(0.6 + 0.4 * Math.cos(2 * Math.PI * (k + i / 2))).toFixed(3)}`))
  // Beside small letters one would look like a dot of the text
  const isByText = (X, y) => X > tx - 14 && (low ? X < words.end + 20 || X > row[0].left - 12 : X < Math.min(words.end + 20, tx + 340) && y > 10 && y < 38)
  const stars = many(120, i => {
    const X = rnd(i) * w, y = 3 + rnd(i + 200) * 112 * q, isQuiet = X < tx - 6 && y > 16 * q
    if (isByText(X, y)) return ''
    const isBehind = !low && X > tx - 14 && X < words.end + 14 && y > 13
    if (i % 3 === 0 && !isQuiet && !isBehind && mode === 'work' && large.every(([a, b]) => Math.hypot(a - X, b - y) > 24)) { large.push([X, y]); return oval(X, y, 1.2, 1.2, '#fff', twinkle(large.length % 2)) }
    const r = isQuiet ? 0.45 : 0.4 + 0.8 * rnd(i + 400) ** 4
    return oval(X, y, r, r, '#fff', `opacity="${(isQuiet ? 0.35 : 0.3 + 0.6 * rnd(i + 600)).toFixed(2)}"`)
  })
  // The milky way: a wide haze, two brighter ones in it, and dust before them
  const cx = tx + room * 0.5
  const cloud = (dust, layers, lanes) => `<g transform="scale(1 ${q}) rotate(-7 ${f1(cx)} 60)">` + Object.entries(layers).map(([id, list]) => list.map(([a, y, rx, ry]) => oval(cx + a * room, y, rx * room, ry, url(id))).join('')).join('') +
    lanes.map(([a, y, rx, ry, turn]) => oval(cx + a * room, y, rx * room, ry, url('e'), `transform="rotate(${turn} ${f1(cx + a * room)} ${y})"`)).join('') +
    many(dust, i => { const X = cx + (rnd(i + 800) - 0.5) * room * 1.5, y = 8 + ((rnd(i + 900) + rnd(i + 950) + rnd(i + 990)) / 3) * 108; return isByText(X, y - (X - cx) * 0.122) ? '' : oval(X, y, 0.45, 0.45, '#f4f1ff', `opacity="${(0.35 + 0.5 * rnd(i + 850)).toFixed(2)}"`) }) + '</g>'
  // The aurora: a curtain with an uneven hem, brightest there, just above the mountains, and loose rays in it. Right of the words, where there
  // is room, it swings up into the sky
  const rise = v => (isMain ? ease((v - words.end - 24) / 130) : 0)
  const hem = v => Y(119) + q * (4 * Math.sin(v / 88 + 0.8) + 2 * Math.sin(v / 37)) - rise(v) * (24 - 17 * Math.sin((v - words.end) / 34 - 1.4))
  // Each ray lies over its neighbours, so that no seam between them shows at any screen scale. In a trouble something moves and all is painted
  // anew with every beat: there they are fewer and wider, they were half of what it cost
  const [apart, wide, thick] = mode === 'alert' ? [20, 40, 0.66] : [5, 15, 0.5]
  const aurora = () => many((w + 50) / apart, k => {
    const a = k * apart - 40, i = (k * apart) / 5, up = hem(a) - q * (104 + 16 * Math.sin(i * 0.17) + 9 * Math.sin(i * 0.53))
    return `<path d="M${a} ${f1(hem(a))}L${a + wide / 2} ${f1(hem(a + wide / 2))}L${a + wide} ${f1(hem(a + wide))}L${a + wide + 17} ${f1(up)}H${a + 17}Z" fill="${url('a')}" opacity="${(thick + 0.1 * Math.sin(i * 0.41) + 0.08 * Math.sin(i * 1.13 + 1)).toFixed(2)}"/>`
  }) + many(w / 24, i => {
    const X = rnd(i + 5) * (w + 60) - 50, wide = 3 + 13 * rnd(i + 40) ** 2
    return `<path d="M${f1(X)} ${f1(hem(X))}L${f1(X + wide)} ${f1(hem(X + wide))}L${f1(X + wide * 1.3 + 16)} ${f1(q * (-10 + 60 * rnd(i + 80)))}H${f1(X + 13)}Z" fill="${url('b')}" opacity="${(0.4 + 0.6 * rnd(i + 120)).toFixed(2)}"/>`
  })
  // His turn: the milky way burns gold. It rises from behind the ridge and bends to the right; everything in it follows that bend. Its foot
  // stands right of the figure, whose stars need the dark sky. `v` is the way along it (0 to 1), `a` the way across (-1 its upper edge, 1 the lower one)
  const UP = low ? [[tx - 20, 70], [tx - 32, -16], [tx - 16, -36], [w + 20, -40]] : [[tx - 34, 140], [tx - (isMain ? 56 : 66), isMain ? -6 : -26], [tx + (isMain ? 30 : 10), isMain ? -50 : -64], [w + 20, -34]]
  const LOW = low ? [[tx + 31, 82], [tx + 25, 62], [tx + room * 0.48, 84], [w + 60, 76]] : [[tx + 62, 158], [tx + 50, 110], [tx + room * 0.48, 124], [w + 60, isMain ? 86 : 110]]
  const across = a => UP.map((b, i) => b.map((z, j) => mix(z, LOW[i][j], (a + 1) / 2))) // the four points of the curve that runs at a
  const bend = (v, a) => { const [b, d, e, g] = across(a); return [0, 1].map(j => (1 - v) ** 3 * b[j] + 3 * v * (1 - v) ** 2 * d[j] + 3 * v * v * (1 - v) * e[j] + v ** 3 * g[j]) }
  const stream = () => many(32, i => {
    const t = i / 31, k = mix(1.46, 0.34, t ** 0.85), a = t * (GOLD.length - 1), j = Math.min(GOLD.length - 2, Math.floor(a))
    const [up, down] = [across(-k), across(k * 0.94).reverse()].map(l => l.map(b => b.map(f1).join(' ')))
    return `<path d="M${up[0]}C${up.slice(1).join(' ')}L${down[0]}C${down.slice(1).join(' ')}Z" fill="${blend(GOLD[j], GOLD[j + 1], a - j)}" fill-opacity="${mix(0.1, 0.34, Math.min(1, t * 2)).toFixed(2)}"/>`
  }) + many(34, i => {
    // Threads of light and of dust in it, thin at both ends
    const c0 = mix(-1.02, 1.02, (i + 0.5 * rnd(i + 3)) / 33), v1 = 0.04 + 0.62 * rnd(i + 13), v2 = Math.min(1, v1 + 0.22 + 0.26 * rnd(i + 23)), h = 0.015 + 0.04 * rnd(i + 33)
    const isDust = i % 3 === 0, isRim = Math.abs(c0) > 0.6
    const side = dir => many(9, k => { const t = (dir < 0 ? k : 8 - k) / 8; return `L${bend(mix(v1, v2, t), c0 + dir * h * Math.sin(Math.PI * t)).map(f1).join(' ')}` })
    return `<path d="${(side(-1) + side(1)).replace('L', 'M')}Z" fill="${isDust ? '#9c3d5c' : isRim ? '#ffc987' : '#fffbea'}" fill-opacity="${isDust ? (isRim ? 0.3 : 0.1) : isRim ? 0.32 : 0.5}"/>`
  }) + (low ? '' : many(70, i => { const [X, y] = bend(0.05 + 0.95 * rnd(i + 700), (rnd(i + 740) < 0.5 ? -1 : 1) * (0.62 + 0.6 * rnd(i + 780))), r = 0.4 + 0.7 * rnd(i + 820) ** 3; return oval(X, y, r, r, '#fffdf0', `opacity="${(0.5 + 0.5 * rnd(i + 860)).toFixed(2)}"`) }))
  const haze = {
    work: () => cloud(low ? 0 : 80, { a: [[0, 60, 0.9, 74], [0.2, 54, 0.5, 44]], d: [[-0.16, 60, 0.42, 22], [0.24, 50, 0.4, 26]] }, [[-0.02, 40, 0.2, 9, 5], [0.24, 64, 0.24, 11, -3], [0.5, 34, 0.18, 9, 3]]),
    ask: () => oval(cx, 96 * q, room * 0.95, 84 * q, url('a')) + stream() +
      // Stars that burn through it
      (isMain ? [[w - 28, 21, 7], [w - 74, 12, 4], [cx + 20, 13, 4.5]] : []).map(([X, y, L]) => `<g transform="translate(${f1(X)} ${y})">${oval(0, 0, L * 1.7, L * 1.7, url('d'))}${spark(L, '#fff')}</g>`).join(''),
    alert: aurora, done: aurora,
  }[mode]()

  // ---- the figure, and the land
  const [ox, oy, k] = low ? [37, 32, 2.15] : isSmall ? [55.5, 60, 3.2] : [97, 62, 5.4]
  const figure = figureOf(p, ox, oy, k)
  const m = Math.max(0.84, w / 760), isDay = mode === 'ask'
  const ground = X => Y(146) + q * (2.4 * Math.sin(X / 90 + 2) + 1.2 * Math.sin(X / 31))
  const tree = (X, h) => `M${f1(X)} ${f1(ground(X) + 2 - h)}` + [[0.16, 0.36], [-0.06], [0.13, 0.3], [-0.06], [0.13, 0.4], [-0.6], [0.13, -0.4], [-0.06], [0.13, -0.3], [-0.06]].map(([a, b]) => (b ? `l${f1(a * h)} ${f1(b * h)}` : `h${f1(a * h)}`)).join('') + 'Z'
  const trees = many(34, i => (i < 14 ? tree(4 + i * 9.5 + 5 * rnd(i), q * (17 - i * 0.5) * (0.7 + 0.5 * rnd(i + 70))) : tree(w - 4 - (i - 14) * 10 - 5 * rnd(i), q * (20 - (i - 14) * 0.6) * (0.7 + 0.5 * rnd(i + 70)))))

  const told = isSmall ? 107 : 121
  return {
    words, emblem: low ? [6, 6, 56, 54] : isSmall ? [4, 26, 100, 86] : [16, 14, 160, 112],
    things: row.map(i => (i.key === 'plan' ? { ...i, light: () => i.light() + figure.steps() } : i)),
    lights: { wheel: () => ({
      defs: glow(`${u}j`, [[0, c.dark, 0.95], [0.55, c.dark, 0.8], [1, c.dark, 0]]),
      body: figure.all() + (low ? '' : oval(ox, told - 5, 46, 15, url('j')) + text(ox, told, face === 'main' ? 'More ›' : '‹ Back', { size: 15, font: 'segoe700', fill: '#fff', anchor: 'middle' })),
    }) },
    defs: LIGHT[mode]() + haloOf(c) + flat(`${u}s`, [[0, c.sky[0]], [0.55, c.sky[1]], [1, c.sky[2]]], 0, Y(126)) +
      flat(`${u}f`, [[0, c.far[0]], [1, c.far[1]]], Y(102), Y(132)) + flat(`${u}m`, [[0, c.mid[0]], [1, c.mid[1]]], Y(122), Y(148)) + flat(`${u}g`, [[0, c.land[0]], [1, c.land[1]]], Y(140), low ? 84 : H),
    svg: rect(0, 0, w, high, url('s')) + (isDay ? haze + stars : stars + haze) + figure.svg +
      range(c, high, FAR, m, Y, url('f'), isDay ? 0.9 : 0.62, 0.5, isDay ? 0.9 : 0.45) + range(c, high, MID, m, Y, url('m'), isDay ? 0.4 : 0.26, 0.55, 0.3) +
      `<path d="${trees}M0 ${high}${many(w / 24 + 1, i => `L${i * 24} ${f1(ground(i * 24))}`)}V${high}Z" fill="${url('g')}"/>`,
  }
}

// The figure over the ridge, close; as much of it shines as is finished
const thumb = p => {
  const { mode, c, n, done, url } = p
  const pt = v => `${f1(78 + DIPPER[v][0] * 4.6)} ${f1(32 + DIPPER[v][1] * 3.3)}`
  const lit = n ? Math.round((7 * done) / n) : 7
  const path = (a, b) => 'M' + many(b - a + 1, i => `${i ? 'L' : ''}${pt(a + i)}`)
  const sky = mode === 'ask' ? ['#4a2163', '#d9586a', '#ffc25e'] : c.sky
  // The northern lights: one hem, and wide soft lines over it
  const curtain = mode === 'alert' || mode === 'done' ? many(6, i => line(`M-9 ${54 - i * i * 1.4}Q36 ${44 - i * i * 1.4} 80 ${53 - i * i * 1.4}T169 ${48 - i * i * 1.4}`, c.aura, 3 + i * 5, `stroke-opacity="${[0.75, 0.3, 0.17, 0.11, 0.08, 0.06][i]}"`)) : ''
  return '<defs>' + flat(`${u}s`, [[0, sky[0]], [0.55, sky[1]], [1, sky[2]]], 0, 62) + haloOf(c) + flat(`${u}f`, [[0, c.far[0]], [1, c.far[1]]], 52, 72) + '</defs>' + rect(0, 0, 160, 72, url('s')) +
    line(many(22, i => `M${f1(rnd(i) * 160)} ${f1(rnd(i + 200) * 50)}h.1`), '#fff', 1.1, 'stroke-linecap="round" stroke-opacity=".5"') + curtain +
    line(`${path(0, 6)}L${pt(3)}`, c.star, 1.1, 'stroke-opacity=".5" stroke-dasharray="1.500 3"') + (lit > 1 ? line(path(0, lit - 1) + (lit === 7 ? `L${pt(3)}` : ''), c.star, 1.8, 'stroke-linejoin="round"') : '') +
    many(7, i => `<g transform="translate(${pt(i)})">${i < lit ? oval(0, 0, 15, 15, url('h')) + spark(10.5, c.star) : ''}${oval(0, 0, i < lit ? 2.8 : 1.7, i < lit ? 2.8 : 1.7, c.star, i < lit ? '' : 'opacity=".75"')}</g>`) +
    range(c, 72, [[0, 68], [16, 60], [36, 69], [60, 61], [84, 70], [98, 64], [122, 71], [146, 59], [172, 70]], 1, y => y, url('f'), 0.8, 0.5, 0.6)
}

export const constellation = skin({ look: SKY, scene, thumb, place: p => ({ x: leftOf(p), drop: p.isSmall ? 6 : 9 }) })

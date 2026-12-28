// 20: a Ferris wheel at night by the water. It turns while the work goes on; when it is his turn it stands, a cabin is open at the
// bottom, and the ring of its bulbs floods the evening over the words. The plan is the light in the wheel, a sector for each step
import { at, flat, line, many, mix, oval, pairs, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, glow, grad, H, rowOf, text, widthOf } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const FAIR = {
  work: {
    sky: ['#070a24', '#17235c', '#6872c4'], cloud: '#a3a8ee', far: ['#4d5eab', '#36478a'], near: ['#1d2a5e', '#121a40'], town: '#0b1130', win: '#cfe0ff', water: ['#2c3f86', '#101a45', '#060a20'], quay: ['#26366f', '#0a0f2a'],
    halo: '#6f8dff', steel: '#7f95dc', dark: '#0a1030', edge: '#d5e2ff', bulb: '#b9f0ff', bulbs: '#c9a8ff', tint: '#7a3dff', light: ['#e4f8ff', '#59c4ff'], cab: [['#2f62c9', '#a9d2ff'], ['#6b4fd0', '#d0c2ff']], pane: '#f0faff',
    ink: '#fff', soft: '#d5def8', name: '#b7c3ea', value: '#fff', ...CHIP,
  },
  ask: {
    sky: ['#1c1244', '#51264f', '#a9573f'], cloud: '#ff9d5c', far: ['#c9793f', '#8d4a3c'], near: ['#5a2c3c', '#2f1731'], town: '#1d0d24', win: '#fff0b0', water: ['#f0ad4e', '#4a2338', '#150a1c'], quay: ['#7a4426', '#1b0c1c'],
    halo: '#ffa63a', glow: ['#ffb84d', '#fff4cc', '#ffe198', '#ffbf5e'], steel: '#c07a3c', dark: '#1f0d25', edge: '#ffe6a6', bulb: '#fffbe6', glint: '#fffbe6', tint: '#ff5a2a', light: ['#fffbe0', '#ffc23f'], cab: [['#7c2f1a', '#ffc46a'], ['#4d2145', '#f0a05a']], pane: '#fff6cf',
    ink: '#26102f', soft: '#3a1c3d', name: '#e3cfdb', value: '#fff', ...CHIP,
  },
  alert: {
    sky: ['#1c0105', '#4a060d', '#8a1018'], cloud: '#c4302c', far: ['#7a1118', '#560b12'], near: ['#3d060b', '#210306'], town: '#120203', win: '#ff9a88', water: ['#8a141b', '#2f0509', '#0d0102'], quay: ['#541016', '#120203'],
    halo: '#ff3b30', glow: ['#a3121a', '#cb1f29', '#b41720', '#860b13'], steel: '#a13a38', dark: '#1a0205', edge: '#ffb6a6', bulb: '#ffe3da', tint: '#4a0010', light: ['#ffb7a4', '#ff4a36'], cab: [['#5c0d12', '#e0584c'], ['#3d070c', '#b83c36']], pane: '#ffc9ba',
    ink: '#fff', soft: '#fff0ed', name: '#f3c9c5', value: '#fff', hot: '#fff', hotInk: '#a90d16',
  },
  done: {
    sky: ['#03161d', '#06403c', '#147258'], cloud: '#2fae86', far: ['#1f7f69', '#125a4d'], near: ['#0c423b', '#062523'], town: '#031614', win: '#d6ffe9', water: ['#178063', '#07322e', '#021112'], quay: ['#14594a', '#03191a'],
    halo: '#38d69a', glow: ['#15775a', '#1a8460', '#0c4f45', '#05292b'], steel: '#4fb595', dark: '#042320', edge: '#d6ffec', bulb: '#eafff5', tint: '#0a86a0', light: ['#effff8', '#3fe0a0'], cab: [['#0f8a60', '#a6ffd8'], ['#0b6a66', '#9cf0e4']], pane: '#f4fffa',
    ink: '#fff', soft: '#ddf9ec', name: '#b9dfd0', value: '#fff', ...CHIP,
  },
}

// ---- The wheel, in its own measure: the hub is 0 0, the rim has the radius R, angles run clockwise from the top
const R = 62
const FOOT = R + 14.6 // where a cabin at the bottom ends, there the quay is
const polar = (r, deg) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)]
const P = (r, deg) => polar(r, deg).map(f1).join(' ')
const wedge = (r0, r1, a, b) => `M${P(r1, a)}A${r1} ${r1} 0 ${b - a > 180 ? 1 : 0} 1 ${P(r1, b)}L${P(r0, b)}A${r0} ${r0} 0 ${b - a > 180 ? 1 : 0} 0 ${P(r0, a)}Z`
const SPOKES = many(24, i => `M${P(7, i * 15)}L${P(R - 6, i * 15)}`)
const TRUSS = many(36, i => `M${P(R - 6, i * 10)}L${P(R, i * 10 + 5)}L${P(R - 6, i * 10 + 10)}`)
const BULBS = 48, INNER = 31

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, edge, n, done, now, url, beat, lag, high } = p
  const [QUAY, SHORE] = low ? [65, 57] : [146, 122]
  const [k, cx, tx] = low ? [0.41, 36, 78] : isSmall ? [0.67, 58, 116] : w < 700 ? [0.92, 79, 168] : [1, 86, 186]
  const cy = QUAY - FOOT * k
  // The words of the main face over the water, the figures on it. The base has those of the compact form and of the other faces
  const name = { font: 'segoe600', size: 13.5 }, value = { font: 'segoe700', size: 20 }
  const planW = n ? Math.max(widthOf('Tasks', name.font, name.size), widthOf(`${done}/${n}`, value.font, 26)) + (isSmall ? 16 : 26) : 0
  const count = fill => text(tx, 170, s.plan.value, { font: value.font, size: 26, fill })
  const words = p.words ?? say(s, tx, 18, w - edge - tx, 88, { font: p.font, max: isSmall ? 38 : 52, ink: c.ink, soft: c.soft })
  // Where a warning would have to go the row gets closer, then Tasks stand in it as a figure like the others, and at last they give way
  const rowIn = (from, least, pad) => rowOf(s, from, w - edge - from, { name, value, skip: ['plan'], gap: [least, 40], pad }), hot = figuresOf(s).filter(i => i.isHot)
  const row = p.things ? [] : [rowIn(tx + planW, isSmall ? 13 : 18, 7), rowIn(tx + planW, 8, 5), rowOf(s, tx, w - edge - tx, { name, value, gap: [8, 40], pad: 5 })].find(l => hot.every(h => l.some(i => i.key === h.key))) ?? rowIn(tx, 8, 5)
  const things = p.things ?? [
    ...(n && row[0]?.left !== tx ? [{ key: 'plan', left: tx, width: planW - (isSmall ? 16 : 26), y: 129, h: 48, svg: text(tx, 145, 'Tasks', { ...name, fill: c.name }) + count(c.value),
      light: () => p.shine(tx + 24, 156, 52, 30, 0.42) + p.arrow(tx, 145, 'Tasks', name, '#fff') + count('#fff') + p.glint(tx, 175.5, widthOf(s.plan.value, value.font, 26)) }] : []),
    ...pairs(p, row, 168, { name, value }),
  ]

  // ---- the distance, lower in the low form
  const rise = low ? 0.4 : 1
  // Evenly strewn and none behind the words, where one would look like a dot of the text
  const stars = many(mode === 'ask' || mode === 'alert' ? 0 : 80, i => { const x = ((i * 0.618034) % 1) * w, r = 0.4 + 0.7 * rnd(i + 400) ** 4; return x > tx - 12 && (x < words.end + 24 || (low && x > things[0].left - 12)) ? '' : oval(x, 2 + rnd(i + 200) * (SHORE - (low ? 14 : 38)), r, r, '#fff', `opacity="${(0.25 + 0.5 * rnd(i + 600)).toFixed(2)}"`) })
  const clouds = many(9, i => oval(rnd(i + 30) * w, SHORE - 38 * rise + rnd(i + 40) * 26 * rise, 60 + rnd(i + 50) * 120, 3 + rnd(i + 60) * 5, url('c')))
  const ridge = (y, a, seed) => `M0 ${SHORE + 2}` + many(w / 12 + 1, i => `L${i * 12} ${f1(SHORE - rise * y + rise * a * (Math.sin(i * 0.21 + seed) + 0.5 * Math.sin(i * 0.47 + seed * 2) + 0.25 * Math.sin(i * 1.1 + seed)))}`) + `L${w + 12} ${SHORE + 2}Z`
  // The town along the far shore: houses, a church, windows, lamps and their light on the water
  const houses = [], panes = [], lamps = []
  for (let x = -3, i = 0; x < w; i++) {
    const wide = 5 + rnd(i + 70) * 9, tall = 2.5 + 7 * rise * rnd(i + 90) * (0.45 + 0.55 * Math.sin(x / 70 + 1) ** 2), top = SHORE - tall
    houses.push(i % 3 ? `M${f1(x)} ${SHORE + 1}V${f1(top)}L${f1(x + wide / 2)} ${f1(top - 2.2)}L${f1(x + wide)} ${f1(top)}V${SHORE + 1}Z` : `M${f1(x)} ${SHORE + 1}V${f1(top)}H${f1(x + wide)}V${SHORE + 1}Z`)
    for (let y = top + 1.4, j = 0; y < SHORE - 1.5; y += 2.6, j++) for (let q = x + 1.4; q < x + wide - 1.6; q += 2.7) if (rnd(q * 3.1 + j * 17) > 0.52) panes.push(`M${f1(q)} ${f1(y)}h1.200v1.300h-1.200z`)
    if (rnd(i + 130) > 0.35) lamps.push(x + wide)
    x += wide + (rnd(i + 110) > 0.72 ? 5 : 0.6)
  }
  const spire = f1(w * 0.83)
  const town = `<path d="${houses.join('')}M${spire} ${SHORE}v${f1(-7 * rise)}l2.200 ${f1(-7 * rise)}l2.200 ${f1(7 * rise)}v${f1(7 * rise)}z" fill="${c.town}"/><path d="${panes.join('')}" fill="${c.win}" fill-opacity=".85"/>` +
    line(lamps.map(x => `M${f1(x)} ${SHORE - 0.3}h.1`).join(''), c.win, 5, 'stroke-linecap="round" stroke-opacity=".22"') + line(lamps.map(x => `M${f1(x)} ${SHORE - 0.3}h.1`).join(''), c.win, 1.7, 'stroke-linecap="round"') +
    line(lamps.map((x, i) => [2.6, 4.4, 6.6].map((d, j) => `M${f1(x - 1.6 + rnd(i * 3 + j) * 1.4)} ${f1(SHORE + d)}h${f1(1.4 + j * 0.6)}`).join('')).join(''), c.win, 0.9, 'stroke-linecap="round" stroke-opacity=".6"')

  // ---- the light: a glow around the ring of bulbs, and out of it a fan with soft edges that falls on the words, in rays from the hub
  const near = R * k, far = w - cx, around = near + (mode === 'work' ? 150 : 60)
  const from = (Math.atan2(tx - 8 - cx, cy - 8) * 180) / Math.PI // the fan is full from the first letters on
  const beam = (a, b, more) => `<path d="M0 0L${P(9999, a)}L${P(9999, b)}Z" transform="translate(${cx} ${f1(cy)})" ${more}/>`
  const box = `x="0" y="0" width="${w}" height="${SHORE + 2}"`
  const fan = mode === 'work' ? '' : `<mask id="${u}m" maskUnits="userSpaceOnUse" ${box}>` +
    many(14, i => { const e = 1 - i / 13, a = (i + 1) / 14, b = i / 14, soft = v => v * v * (3 - 2 * v); return beam(from - 34 * e, 150, `fill="#fff" fill-opacity="${((soft(a) - soft(b)) / (1.001 - soft(b))).toFixed(3)}"`) }) +
    `<circle cx="${cx}" cy="${f1(cy)}" r="${f1(near + 5)}" fill="${url('d')}"/></mask>${mode === 'ask' ? `<g transform="rotate(-13 ${cx} ${f1(cy)})"><g mask="${url('m')}">${rect(0, 0, w, SHORE + 2, '#f58a3c')}</g></g>` : ''}<g mask="${url('m')}">${rect(0, 0, w, SHORE + 2, url('f'))}` +
    many(9, i => many(4, j => { const a = from - 22 + i * 13 + 5 * rnd(i + 5), b = (2.6 + 3 * rnd(i + 15)) * (1 - j * 0.22); return beam(a - b, a + b, `fill="${c.glow[1]}" fill-opacity="${mode === 'ask' ? 0.17 : 0.07}"`) })) + '</g>'
  const flood = oval(cx, cy, around, around, url('n')) + fan

  // ---- the wheel
  const span = 360 / Math.max(1, n), pad = Math.min(2.2, span * 0.12)
  const sector = (r0, r1, i, p = pad) => wedge(r0, r1, i * span + p, (i + 1) * span - p)
  // How far round the light goes: without a plan the whole wheel shines, in a trouble a part of it stays dark
  const lightTo = n ? done * span : mode === 'alert' ? 200 : 360
  const isFull = lightTo > 359.9
  const lit = isFull ? `<circle r="${R - 8}"/>` : n ? many(done, i => `<path d="${sector(9, R - 8, i)}"/>`) : `<path d="${wedge(9, R - 8, 0, lightTo)}"/>`
  const clip = isFull ? `<circle r="${R + 4}"/>` : `<path d="${lightTo ? wedge(0.1, R + 4, 0, lightTo) : 'M0 0'}"/>`
  const dots = (r, m, more) => `<circle r="${r}" fill="none" stroke-linecap="round" stroke-dasharray="0 ${((2 * Math.PI * r) / m).toFixed(4)}" ${more}/>`
  const bright = dots(R, BULBS, `stroke="${url('p')}" stroke-width="6" stroke-opacity=".34"`) + dots(R, BULBS, `stroke="${url('p')}" stroke-width="2.600"`)
  const ring = r => `<circle r="${r}" fill="none"/>`
  const leg = (x, d) => `<path d="M${d - 1.3} 0L${d + x - 2} ${FOOT}h4L${d + 1.3} 0Z"/>`
  const back = `<g transform="translate(-5 -1)" opacity=".7"><g stroke="${c.steel}" stroke-opacity=".7">${ring(R)}${ring(R - 6)}<path d="${many(BULBS, i => `M${P(R, i * 7.5)}l5 1`)}"/></g><g fill="${c.dark}">${leg(-29, 0)}${leg(29, 0)}</g></g>`
  const frame = `<g fill="${c.dark}">${leg(-31, 0)}${leg(31, 0)}<path d="M-15 36H15V38H-15Z"/></g>` + line(`M1 1L32.500 ${FOOT}M-1 3L-29.500 ${FOOT}`, c.edge, 0.7, 'stroke-opacity=".75"')
  const cabin = ([body, roof], isOn = true) => line('M-4 5.500L0 .5L4 5.500', c.steel, 0.9) + (isOn ? oval(0, 8.4, 10, 9, url('h'), 'opacity=".55"') : '') +
    `<path d="M-5.800 6.400H5.800L5 13.200Q4.800 14.600 3.400 14.600H-3.400Q-4.800 14.600 -5 13.200Z" fill="${body}"/>${rect(-4.7, 6.6, 9.4, 4, isOn ? c.pane : c.dark)}<path d="M-1.600 6.600v4M1.600 6.600v4" stroke="${body}" stroke-width=".8"/>` +
    `<path d="M-6.600 6.800Q-5.600 3.600 0 3.400Q5.600 3.600 6.600 6.800Z" fill="${roof}"/>` + line('M4.800 11L4.300 13.600', roof, 0.8)
  const cabins = many(12, i => {
    const isOut = mode === 'alert' && i * 30 >= lightTo
    const isOpen = mode === 'ask' && i === 6
    return `<g transform="rotate(${i * 30}) translate(0 ${-R}) rotate(${-i * 30})"><g class="${u}k">${isOpen ? '' : `<use href="#${u}${isOut ? 'z' : 'xy'[i % 2]}"/>`}</g></g>`
  })
  const cabinDefs = `<g id="${u}x">${cabin(c.cab[0])}</g><g id="${u}y">${cabin(c.cab[1])}</g>${mode === 'alert' ? `<g id="${u}z">${cabin(c.cab[1], false)}</g>` : ''}`
  const turning = body => `<g class="${u}r">${body}</g>`
  const wheel = `<g transform="translate(${cx} ${f1(cy)}) scale(${k})">` + back +
    `<g fill="${url('l')}">${lit}</g><g fill="${url('b')}">${lit}</g>` +
    (now >= 0 ? `<path class="${u}n" d="${sector(10, R - 9, now, pad + 0.6)}" fill="${c.light[1]}" fill-opacity=".14" stroke="${c.light[0]}" stroke-width="1.500" stroke-linejoin="round"/>` : '') +
    turning(line(SPOKES, c.steel, 0.7, 'stroke-opacity=".7"') + line(TRUSS, c.steel, 0.6, 'stroke-opacity=".8"') + dots(R, BULBS, `stroke="${mode === 'alert' ? c.dark : c.bulb}" stroke-width="1.800" stroke-opacity="${mode === 'alert' ? 1 : 0.75}"`)) +
    `<g stroke="${c.edge}" stroke-opacity=".8" stroke-width=".9">${ring(R)}${ring(R - 6)}<circle r="${INNER}" fill="none" stroke-width=".6" stroke-opacity=".5"/></g>` +
    `<clipPath id="${u}w">${clip}</clipPath><g clip-path="${url('w')}">${turning(line(SPOKES, url('i'), 1.1) + dots(INNER, 24, `stroke="${c.bulb}" stroke-width="1.900"`) + (mode === 'ask' ? '' : bright))}</g>${mode === 'ask' ? bright : ''}` +
    turning(cabins) + frame +
    oval(0, 0, 18, 18, url('h')) + `<circle r="6.500" fill="${c.dark}" stroke="${c.edge}" stroke-width=".9"/><circle r="4.200" fill="none" stroke="${c.bulb}" stroke-width="1.500" stroke-linecap="round" stroke-dasharray="0 ${(4.2 * Math.PI / 4).toFixed(4)}"/><circle r="1.500" fill="${c.edge}"/>` + '</g>'

  // In a trouble sparks fly high up in the dark part
  const [bx, by] = polar(R, Math.max(315, 180 + lightTo / 2))
  const spark = mode === 'alert' ? `<g class="${u}s" transform="translate(${f1(cx + bx * k)} ${f1(cy + by * k)})${low ? ' scale(.6)' : ''}">${oval(0, 0, 17, 17, url('h'))}${line(many(12, i => { const a = i * 30 + 16 * rnd(i + 3); return `M${P(3, a)}L${P(6 + 9 * rnd(i + 8), a)}` }), '#fff3ec', 1.2, 'stroke-linecap="round"')}${oval(0, 0, 2.4, 2.4, '#fff')}` +
    line(many(5, i => { const x = (i - 1.6) * 4.6, y = 13 + 9 * rnd(i + 25); return `M${f1(x)} ${f1(y)}q${f1(x * 0.16)} ${f1(2 + i % 2)} ${f1(x * 0.2)} ${f1(5 + 3 * rnd(i + 28))}` }), c.light[0], 1.3, 'stroke-linecap="round"') + '</g>' : ''

  // ---- the water and the wheel in it, in strokes of light; in the low form the buttons stand there
  const strokes = [[], [], [], []]
  const dash = (row, a, b, y) => { if (b - a > 1) strokes[row].push(`M${f1(cx + a * k)} ${f1(y)}H${f1(cx + b * k)}`) }
  for (let j = 0; j < (low ? 0 : 10); j++) {
    const y = QUAY + 7.4 + j * 3.2, v = mix(R + 9, -R * 0.8, j / 10)
    const half = Math.sqrt(Math.max(0, R * R - v * v)), slip = (rnd(j + 7) - 0.5) * 7
    const long = 7 + 16 * Math.abs(v / R) ** 5
    for (const q of [-1, 1]) dash(j % 2, q * half + slip - long / 2, q * half + slip + long / 2, y)
    // Between them the light of the finished steps, broken by the waves
    for (let q = -half + long / 2 + 3; q < half - long / 2 - 3;) {
      const to = Math.min(q + 5 + 15 * rnd(q * 3 + j), half - long / 2 - 3), a = ((Math.atan2((q + to) / 2, -v) * 180) / Math.PI + 360) % 360
      if (isFull || a < lightTo) dash(2 + (j % 2), q + slip, to + slip, y + (rnd(q + j) - 0.5))
      q = to + 3 + 5 * rnd(q + j * 5)
    }
  }
  const mirror = oval(cx, QUAY + 12, R * k * 1.1, 20, url('h'), `opacity="${mode === 'alert' ? 0.3 : 0.45}"`) + strokes.map((d, i) => (d.length ? line(d.join(''), url(i < 2 ? 'o' : 'q'), 1.5, `stroke-linecap="round" class="${u}${'ab'[i % 2]}"`) : '')).join('')
  const ripples = line(many(w / 14, i => `M${f1(rnd(i + 310) * w)} ${f1(SHORE + 4 + rnd(i + 330) ** 2 * (high - SHORE - 6))}h${f1(8 + rnd(i + 350) * 40)}`), c.edge, 0.8, 'stroke-opacity=".1"')
  const glitter = mode === 'work' ? '' : line(many(w / 7, i => `M${f1(cx + 20 + rnd(i + 410) * (w - cx))} ${f1(SHORE + 1.6 + rnd(i + 430) ** 1.6 * 7)}h${f1(4 + rnd(i + 450) * 18)}`), c.glow[1], 1, `stroke-linecap="round" stroke-opacity="${mode === 'ask' ? 0.75 : 0.3}"`)

  // ---- the quay
  const end = Math.min(cx + (R + 12) * k, tx - 10)
  const quay = many(low ? 0 : 6, i => rect(8 + (i * (end - 22)) / 5, QUAY + 4, 3, 9, c.quay[1], 'opacity=".85"')) +
    `<path d="M0 ${QUAY}H${f1(end)}L${f1(end - 5)} ${QUAY + 6}H0Z" fill="${url('u')}"/>` + rect(0, QUAY - 0.4, end, 1.1, c.edge, 'opacity=".8"') +
    line(many(9, i => { const x = f1(4 + (i * (end - 8)) / 8); return `M${x} ${QUAY}v-6` }) + `M4 ${QUAY - 6}H${f1(end - 4)}`, c.dark, 1, 'stroke-opacity=".8"')
  const door = mode === 'ask' ? `<g transform="translate(${cx} ${f1(cy + R * k)}) scale(${f1(k * 1.3)}) translate(0 -3.400)">${oval(0, 10, 24, 15, url('h'))}<use href="#${u}x"/>${rect(-3, 5.8, 6, 8.8, '#fffef4')}<path d="M3 5.800L8 4.800V16L3 14.600Z" fill="${c.cab[0][0]}" stroke="${c.edge}" stroke-width=".7"/></g>` : ''

  // ---- all done: a firework where there is room for it
  const burst = (x, y, r, m) => `<g transform="translate(${f1(x)} ${f1(y)}) scale(${(r / 40).toFixed(3)})">${oval(0, 0, 52, 52, url('g'))}` + [[1, m, 1.3], [0.62, m - 5, 1]].map(([size, count, thick]) => {
    const tips = Array.from({ length: count }, (_, i) => polar(40 * size * (0.84 + 0.16 * rnd(i + 60 + m)), (i / count) * 360 + 8 * rnd(i + m)))
    return line(tips.map(([a, b]) => `M${f1(a * 0.2)} ${f1(b * 0.2)}Q${f1(a * 0.8)} ${f1(b * 0.8 - 2)} ${f1(a)} ${f1(b + 5 * size)}`).join(''), url('j'), thick, 'stroke-linecap="round"') + line(tips.map(([a, b]) => `M${f1(a)} ${f1(b + 5 * size)}h.1`).join(''), c.bulb, 2.6 * size, 'stroke-linecap="round"')
  }).join('') + '</g>'
  const wide = w - words.end, room = w - words.head
  const free = low ? things[0].left - words.end : 0
  const bursts = mode !== 'done' ? [] : low ? (free > 70 ? [[words.end + free / 2, 24, 16, 15]] : []) : wide > 260 ? [[words.end + wide * 0.54, 46, 38, 22], [words.end + wide * 0.28, 76, 21, 15], [words.end + wide * 0.82, 72, 25, 17]] : wide > 130 ? [[words.end + wide * 0.52, 48, 32, 20]]
    // A question under it leaves room only beside the headline
    : room > 250 ? [[words.head + room * 0.42, 32, 21, 17], [words.head + room * 0.72, 27, 16, 13]] : room > 130 ? [[words.head + room * 0.5, 31, 18, 15]] : []
  const show = bursts.map(b => burst(...b)).join('') +
    line(bursts.map(([x, , r]) => many(4, i => { const long = r * (0.9 - 0.16 * i) * (0.6 + 0.4 * rnd(i * 5 + r)); return `M${f1(x - long / 2 + (rnd(i * 3 + r) - 0.5) * r * 0.3)} ${f1(SHORE + 2.4 + i * 2)}h${f1(long)}` })).join(''), c.light[1], 1.1, 'stroke-linecap="round" stroke-opacity=".6"')

  const turn = `.${u}r{animation:${u}r 18s ${beat(18)} ${lag(18)} infinite}@keyframes ${u}r{to{transform:rotate(60deg)}}.${u}k{animation:${u}k 18s ${beat(18)} ${lag(18)} infinite}@keyframes ${u}k{to{transform:rotate(-60deg)}}` +
    `.${u}n{animation:${u}n 2.500s ${beat(1.25)} ${lag(2.5)} infinite}@keyframes ${u}n{50%{opacity:.62}}.${u}a,.${u}b{animation:${u}a 3.500s ${beat(1.75)} ${lag(3.5)} infinite}.${u}b{animation-delay:${lag(3.5, 1.75)}}@keyframes ${u}a{50%{opacity:.5}}`
  const defs = flat(`${u}s`, [[0, c.sky[0]], [0.55, c.sky[1]], [1, c.sky[2]]], 0, SHORE) + flat(`${u}v`, [[0, c.far[0]], [1, c.far[1]]], SHORE - 24 * rise, SHORE) + flat(`${u}e`, [[0, c.near[0]], [1, c.near[1]]], SHORE - 14 * rise, SHORE) +
    flat(`${u}t`, [[0, c.water[0]], [0.16, c.water[1]], [1, c.water[2]]], SHORE, high) + flat(`${u}u`, [[0, c.quay[0]], [1, c.quay[1]]], QUAY, QUAY + 6) +
    glow(`${u}d`, [[0, '#000', 0.96], [0.55, '#000', 0.9], [0.86, '#000', 0.5], [1, '#000', 0]]) +
    glow(`${u}c`, [[0, c.cloud, 0.5], [0.5, c.cloud, 0.2], [1, c.cloud, 0]]) + glow(`${u}h`, [[0, c.bulb, 0.8], [0.3, c.halo, 0.4], [1, c.halo, 0]]) +
    glow(`${u}n`, [[0, 0.06], [near * 0.6, 0.1], [near * 0.94, 0.42], [near + 3, 0.46], [near + 14, 0.24], [mix(near, around, 0.55), 0.08], [around, 0]].map(([d, a]) => [(d / around).toFixed(4), c.halo, a])) +
    (fan && glow(`${u}f`, [[near / far, c.glow[0]], [(tx + 8 - cx) / far, c.glow[1]], [0.6, c.glow[2]], [1, c.glow[3]]].map(([o, q]) => [o.toFixed(4), q]), `cx="${cx}" cy="${f1(cy)}" r="${far}" ${at}`)) +
    grad(`${u}b`, [[0.25, c.tint, 0], [1, c.tint, 0.6]], { x1: 40, y1: -46, x2: -40, y2: 46, more: at }) + grad(`${u}p`, [[0.2, c.bulb], [1, c.bulbs ?? c.bulb]], { x1: 40, y1: -46, x2: -40, y2: 46, more: at }) +
    glow(`${u}l`, [[0.1, c.light[1], 0.4], [0.55, c.light[1], 0.55], [0.84, c.light[1], 0.78], [1, c.light[0], 0.95]], `cx="0" cy="0" r="${R - 8}" ${at}`) + glow(`${u}i`, [[0.1, c.light[0], 0.5], [1, '#fff']], `cx="0" cy="0" r="${R - 6}" ${at}`) +
    flat(`${u}o`, [[0, c.bulb, 0.95], [1, c.bulb, 0.25]], QUAY + 6, QUAY + 38) + flat(`${u}q`, [[0, c.light[1], 0.75], [1, c.light[1], 0.2]], QUAY + 6, QUAY + 38) +
    (show ? glow(`${u}g`, [[0, c.halo, 0.5], [0.5, c.halo, 0.17], [1, c.halo, 0]]) + glow(`${u}j`, [[0.15, c.light[1], 0], [0.6, c.light[1], 0.8], [1, c.light[0]]], `cx="0" cy="0" r="42" ${at}`) : '') +
    cabinDefs
  // The sparks go once in 2.2 seconds and rest for the remainder of 8, near the three times as long that `move` rests
  const SPARKS = [[0, 1], [38, 1], [42, 0.75], [46, 1], [70, 1], [74, 0.75], [84, 0.75], [100, 1], [800 / 2.2, 1]].map(([k, o]) => `${+(k * 2.2 / 8).toFixed(4)}%{opacity:${o}}`).join('')
  const css = mode === 'work' ? turn : mode === 'alert' ? `.${u}s{animation:${u}s 8s steps(2) ${lag(8)} infinite}@keyframes ${u}s{${SPARKS}}` : ''
  const svg = rect(0, 0, w, SHORE + 1, url('s')) + (mode === 'ask' ? flood + clouds : clouds + flood) + stars + `<path d="${ridge(10.5, 4.6, 1.3)}" fill="${url('v')}" stroke="${c.edge}" stroke-opacity="${mode === 'ask' ? 0.4 : 0.14}" stroke-width=".8"/><path d="${ridge(6, 3.2, 4.1)}" fill="${url('e')}"/>` + town +
    rect(0, SHORE, w, high - SHORE, url('t')) + ripples + glitter + mirror + quay + wheel + spark + door + show

  // Under the pointer the rim shines, softly: the cabins of the picture under it hang there, wherever they are
  const lights = { wheel: () => ({
    defs: glow(`${u}j`, [[0, c.water[2], 0.95], [0.55, c.water[2], 0.8], [1, c.water[2], 0]]) +
      glow(`${u}w`, [[0.4, c.halo, 0], [(R - 7) / (R + 40), c.halo, 0.25], [R / (R + 40), c.bulb, 0.75], [(R + 8) / (R + 40), c.halo, 0.5], [(R + 20) / (R + 40), c.halo, 0.18], [1, c.halo, 0]].map(([o, ...q]) => [o.toFixed(3), ...q]), `cx="0" cy="0" r="${R + 40}" ${at}`),
    body: `<g transform="translate(${cx} ${f1(cy)}) scale(${k})"><circle r="${R + 40}" fill="${url('w')}"/><circle r="${R - 8}" fill="${c.light[0]}" fill-opacity=".1"/><g stroke="#fff" stroke-width="1.300" stroke-opacity=".7">${ring(R)}${ring(R - 6)}</g></g>` +
      (low ? '' : oval(cx, 167, 46, 15, url('j')) + text(cx, 172, face === 'main' ? 'More ›' : '‹ Back', { size: 15, font: 'segoe700', fill: '#fff', anchor: 'middle' })),
  }) }
  return { defs, css, svg, emblem: [cx - (R + 6) * k, cy - (R + 6) * k, 2 * (R + 6) * k, 2 * (R + 6) * k], words, things, lights }
}

// The upper part of the wheel, close
const thumb = p => {
  const { c, mode, n, done, url } = p
  const span = 360 / Math.max(1, n), to = n ? done * span : mode === 'alert' ? 200 : 360
  const lit = to > 359.9 ? `<circle r="${R - 8}"/>` : to ? `<path d="${wedge(0.1, R - 8, 0, to)}"/>` : ''
  const cabins = many(12, i => {
    const [x, y] = polar(R, i * 30), isOut = mode === 'alert' && i * 30 >= to, [body, roof] = c.cab[i % 2]
    return `<g transform="translate(${f1(x)} ${f1(y)})">${rect(-6, 5, 12, 10, body, 'rx="2"')}${rect(-4.8, 6.5, 9.6, 4.5, isOut ? c.dark : c.pane)}<path d="M-7.500 6.500Q-6 1 0 .5Q6 1 7.500 6.500Z" fill="${roof}"/></g>`
  })
  const rays = mode === 'ask' ? many(12, i => `<path d="M0 0L${P(200, i * 30 + 9)}L${P(200, i * 30 + 21)}Z" fill="${c.glow[1]}" fill-opacity=".3"/>`) : ''
  const stars = mode === 'work' ? line(many(16, i => `M${f1(rnd(i + 3) * 160)} ${f1(rnd(i + 40) * 58)}h.1`), '#fff', 1.4, 'stroke-linecap="round" stroke-opacity=".6"') : ''
  const [bx, by] = polar(R, 320)
  const burst = (x, y, r) => line(many(14, i => { const [a, b] = polar(r, i * 26); return `M${f1(x + a * 0.3)} ${f1(y + b * 0.3)}L${f1(x + a)} ${f1(y + b)}` }), c.light[0], 1.6, 'stroke-linecap="round"')
  return '<defs>' + (mode === 'work' || !c.glow ? flat(`${u}s`, [[0, c.sky[0]], [0.6, c.sky[1]], [1, c.sky[2]]], 0, 72) : glow(`${u}s`, [[0.2, c.glow[1]], [0.6, c.glow[0]], [1, c.sky[mode === 'ask' ? 2 : 1]]], `cx="80" cy="48" r="96" ${at}`)) +
    glow(`${u}l`, [[0.1, c.light[1], 0.55], [0.84, c.light[1], 0.85], [1, c.light[0]]], `cx="0" cy="0" r="${R - 8}" ${at}`) + glow(`${u}h`, [[0.6, c.halo, 0.45], [1, c.halo, 0]]) + '</defs>' +
    rect(0, 0, 160, 72, url('s')) + stars + `<g transform="translate(80 49) scale(.66)">${rays}${oval(0, 0, 92, 92, url('h'))}<circle r="${R - 8}" fill="${c.dark}" fill-opacity=".45"/><g fill="${url('l')}">${lit}</g>` +
    line(many(24, i => `M0 0L${P(R - 6, i * 15)}`), c.edge, 0.9, 'stroke-opacity=".7"') + `<path d="M-4 0L-36 80H36L4 0Z" fill="${c.dark}" fill-opacity=".35"/>` + line('M0 0L-34 80M0 0L34 80', c.dark, 4.5) +
    `<g fill="none" stroke="${c.edge}"><circle r="${R}" stroke-width="2.200"/><circle r="${R - 6}"/></g><circle r="${R}" fill="none" stroke="${c.bulb}" stroke-width="4.500" stroke-linecap="round" stroke-dasharray="0 ${(2 * Math.PI * R / 36).toFixed(4)}"/>` +
    cabins + `<circle r="7" fill="${c.dark}" stroke="${c.edge}" stroke-width="1.800"/>` + (mode === 'alert' ? burst(bx, by, 17) : '') + '</g>' + (mode === 'done' ? burst(18, 22, 13) + burst(142, 17, 11) : '')
}

// The wheel stays as it was first drawn; the other skins cover more
export const ferris = skin({ look: FAIR, scene, thumb, sheet: 0.82 })

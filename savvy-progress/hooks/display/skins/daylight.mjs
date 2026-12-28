// 13: day and night. At night the others work and the moon grows with the tasks, by day it is his turn, a trouble is an eclipse
import { at, blend, curve, ease, flat, line, many, mix, oval, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, fit, glow, H, text, widthOf } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const DAY = {
  work: { sky: ['#0c0a29', '#231c5b', '#5b4b97'], disc: ['#fbf4de', '#f3e8c9', '#e2d3ab'], halo: '#cfc3ff', fir: '#120d38', back: ['#2c2468', '#1c1750'], front: ['#1a1548', '#080621'],
    ink: '#fbf5e6', soft: '#ddd5f2', on: '#191240', name: '#cdc6e6', value: '#fbf5e6', ...CHIP, dark: '#07051c', edge: '#e9e3f7', bulb: '#fffaf0' },
  ask: { sky: ['#79c1ee', '#bfe5f8', '#fff0c6'], disc: ['#fffbe0', '#ffdc5e', '#ffbe2c'], halo: '#fff6cf', fir: '#b9842a', back: ['#aebcd8', '#e3cb98'], front: ['#f4cd62', '#dc9a30'],
    ink: '#14223c', soft: '#22324f', on: '#33220a', name: '#33260c', value: '#221705', ...CHIP, dark: '#3a2608', edge: '#ffe9b5', bulb: '#fffef0' },
  alert: { sky: ['#2c0307', '#850c14', '#d63a2b'], disc: ['#080102', '#0b0203', '#140304'], halo: '#ffb27a', fir: '#1b0306', back: ['#5a0c12', '#30060a'], front: ['#2c0509', '#0d0102'],
    ink: '#fff', soft: '#ffe2dc', on: '#ffe9dc', name: '#f3c6c0', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#0b0102', edge: '#ffe3df', bulb: '#ffd9b8' },
  done: { sky: ['#92dcd0', '#cdf3e0', '#f8fee6'], disc: ['#fffef2', '#fff2a8', '#ffe27c'], halo: '#fffbd0', fir: '#0d5c3b', back: ['#7ccfa0', '#4fb184'], front: ['#157f50', '#064a30'],
    ink: '#04382a', soft: '#0b4a39', on: '#0a3a26', name: '#d6f3e4', value: '#fff', ...CHIP, dark: '#053d28', edge: '#dcf7ec', bulb: '#ffffff' },
}
const [ROMAN, BOLD] = ['georgia400', 'georgia700']
const round = (a, r) => `${f1(r * Math.cos((a * Math.PI) / 180))} ${f1(r * Math.sin((a * Math.PI) / 180))}`
const wave = k => Math.cos(2 * Math.PI * k)

// The disc around 0 0. The lit part of the moon is the finished part of the plan, the share of the step at work comes and goes beside it. Its
// dark side is light too and the edge between them soft: the count lies over both
const discOf = ({ mode, n, done, now, url, move }, R) => {
  if (mode !== 'work') return `<circle r="${R}" fill="${url('d')}"/>`
  const f = n ? done / n : 1
  const edge = k => [Math.abs(1 - 2 * k) * R, k > 0.5 ? 1 : 0]
  const lit = k => { const [rx, s] = edge(k); return `<path d="M0 ${-R}A${R} ${R} 0 0 1 0 ${R}A${f1(rx)} ${R} 0 0 ${s} 0 ${-R}Z" fill="${url('d')}" fill-opacity=".36"/>` }
  const [r1, s1] = edge(f), [r2, s2] = edge(Math.min(1, f + 1 / n))
  return `<circle r="${R}" fill="#b8b0d6" stroke="#fff" stroke-opacity=".35"/>` + (f >= 1 ? `<circle r="${R}" fill="${url('d')}"/>` : f > 0 ? many(7, i => lit(Math.min(1, Math.max(0, f + (i - 3) * 0.025)))) : '') +
    (now >= 0 ? `<path ${move('n', 4, 16, k => `opacity:${(0.45 - 0.45 * wave(k)).toFixed(3)}`)} d="M0 ${-R}A${f1(r1)} ${R} 0 0 ${1 - s1} 0 ${R}A${f1(r2)} ${R} 0 0 ${s2} 0 ${-R}Z" fill="${url('d')}"/>` : '') +
    [[-0.6, -0.42, 0.13], [0.62, -0.4, 0.1], [0.2, -0.86, 0.07], [-0.3, -0.8, 0.05], [0.74, -0.14, 0.06]].map(([a, b, r]) => oval(a * R, b * R, r * R, r * R * 0.9, '#5d5488', 'opacity=".13"')).join('')
}
// What shines around it, in the same place: the rays of the day, or the fire around the dark sun, which reaches far to the sides and stays low
const raysOf = (url, far, n = 12) => [8, 6.4, 4.8, 3.2, 1.6].map(half => `<path d="${many(n, i => `M0 0L${round((i * 360) / n + 15 - half, far)}L${round((i * 360) / n + 15 + half, far)}Z`)}" fill="${url('y')}" fill-opacity=".17"/>`).join('')
const fireOf = (url, R, n = 72) => `<path d="${many(n, i => {
  const deg = (i * 360) / n + rnd(i) * 4, half = 3 + rnd(i + 9) * 4, side = Math.abs(Math.cos((deg * Math.PI) / 180)), z = R / 68
  return `M${round(deg - half, R - 2)}Q${round(deg, R + 6 * z)} ${round(deg + (rnd(i + 80) - 0.5) * 5, R + (7 + rnd(i + 50) * 9 + side ** 2 * (16 + rnd(i + 70) * 74)) * z)}Q${round(deg, R + 6 * z)} ${round(deg + half, R - 2)}Z`
})}" fill="${url('y')}" fill-opacity=".85"/><circle r="${R + 1.5}" fill="#ffd9a8"/>`
const lightOf = (c, mode, R, far) => glow(`${u}d`, [[0, c.disc[0]], [0.6, c.disc[1]], [1, c.disc[2]]], `${at} cx="${f1(R * 0.2)}" cy="${f1(-R * 0.4)}" r="${f1(R * 1.5)}"`) + glow(`${u}h`, [[0, c.halo, 0.9], [0.36, c.halo, 0.55], [0.65, c.halo, 0.16], [1, c.halo, 0]]) +
  (mode === 'ask' ? glow(`${u}y`, [[0, '#fff'], [0.3, '#fffbe6', 0.8], [1, '#fff', 0]], `${at} cx="0" cy="0" r="${far}"`) : mode === 'alert' ? glow(`${u}y`, [[0, '#fff0cf'], [0.42, '#ffcf8f', 0.9], [0.62, '#ff7a3c', 0.5], [1, '#ff4a2a', 0]], `${at} cx="0" cy="0" r="${f1(R * 2.4)}"`) : '')

// The figures of the main face in columns on the hills, one half of them on each side of the disc, the value over its name
const columns = (p, cx, valley) => {
  const { s, w, c, mode, isSmall } = p
  const edge = isSmall ? 12 : 22, room = cx - valley - 24 - edge, V = isSmall ? 20 : 23
  const lists = [...[['minor', 'chats'], ['chats'], ['minor'], []].map(e => figuresOf(s, 9, e)), ...[5, 4, 3, 2, 1].map(k => figuresOf(s, k))].map(l => l.filter(i => i.key !== 'plan'))
  const hot = lists[0].filter(i => i.isHot), pad = hot.length > 2 ? 5 : 8
  const wide = i => Math.max(widthOf(i.name, ROMAN, 14), widthOf(i.value, BOLD, V)) + (i.isHot ? pad * 2 : 0)
  const halves = l => { const h = Math.ceil(l.length / 2); return [l.slice(0, h), l.slice(h)] }
  const sum = l => l.reduce((a, i) => a + wide(i), 0)
  const list = lists.find(l => hot.every(h => l.some(i => i.key === h.key)) && halves(l).every(part => sum(part) + (part.length - 1) * (pad < 8 ? 6 : 14) <= room))
  const tag = (x, y, wd, h, more = '') => rect(x, y, wd, h, c.hot, 'rx="4"') + more
  const shade = mode === 'alert' ? c.hotInk : '#fff'
  // `row`: 0 or 1 when two tags stand one over the other, each with its name before the value
  const one = (i, left, width, trim, row, side = pad) => {
    const mid = left + width / 2, [y, h] = row === undefined ? [123, 46] : [121.5 + row * 26, 24]
    const draw = (soft, ink) => row === undefined ? text(mid, 145, i.value, { size: V, font: BOLD, fill: ink, anchor: 'middle' }) + text(mid, 163, i.name, { size: 14, font: ROMAN, fill: soft, anchor: 'middle' })
      : text(left + side, y + 17, i.name, { size: 14, font: ROMAN, fill: soft }) + text(left + width - side, y + 17.5, i.value, { size: 16, font: BOLD, fill: ink, anchor: 'end' })
    const mark = fill => text(row === undefined ? mid + widthOf(i.name, ROMAN, 14) / 2 + 3 : left + width + 1, row === undefined ? 163 : y + 17, '›', { size: 15, font: 'segoe700', fill })
    return {
      key: i.key, left: left + trim, width: width - trim * 2, y: row === undefined ? 121 : y - 1, h: row === undefined ? 50 : 26,
      svg: (i.isHot ? tag(left, y, width, h) : '') + (i.isHot ? draw(c.hotInk, c.hotInk) : draw(c.name, c.value)),
      light: () => i.isHot ? tag(left - 3, y, width + (row === undefined ? 6 : 12), h, rect(left - 3, y, width + (row === undefined ? 6 : 12), h, shade, `rx="4" fill-opacity="${mode === 'alert' ? 0.1 : 0.2}"`)) + draw(c.hotInk, c.hotInk) + mark(c.hotInk)
        : p.shine(mid, 146, width / 2 + 24, 32, 0.42) + draw(c.value, c.value) + mark(c.value) + p.glint(left, 168, width, c.value),
    }
  }
  if (!list) {
    // Three troubles at once in a narrow picture: two of them one over the other, and none drops out
    const long = (i, side, gap) => widthOf(i.name, ROMAN, 14) + gap + widthOf(i.value, BOLD, 16) + side * 2, two = hot.slice(0, 2)
    // A long name draws its tag closer round it, or that would lie on the moon
    const [side, gap] = two.every(i => long(i, pad, 7) <= room) ? [pad, 7] : [2.5, 5]
    const got = two.map((i, row) => one(i, edge, long(i, side, gap), 0, row, side))
    return [...got, ...hot.slice(2).map(i => one(i, w - edge - (room + wide(i)) / 2, wide(i), 0))]
  }
  return halves(list).flatMap((part, k) => {
    const gap = Math.min(34, (room - sum(part)) / Math.max(1, part.length - 1))
    let to = (k ? w - edge - room : edge) + (room - sum(part) - gap * (part.length - 1)) / 2
    return part.map(i => { const left = to; to += wide(i) + gap; return one(i, left, wide(i), part.length > 1 ? Math.max(0, (12.2 - gap) / 2) : 0) })
  })
}

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, n, high, url, move } = p
  const isMain = face === 'main' && !low, isMoon = mode === 'work'
  // The sun stands half risen in the valley, the moon is smaller and higher, so that one sees it round, with sky on both sides. On the other
  // faces the valley lies at the left, higher, beside the settings
  const [cx, FLOOR, VALLEY] = low ? [36, 63, isMoon ? 50 : 36] : isMain ? [w / 2, 170, isSmall ? 60 : 68] : isSmall ? [58, 152, 46] : [w < 700 ? 82 : 90, 156, w < 700 ? 58 : 64]
  const R = low ? (isMoon ? 21 : 32) : isMoon ? VALLEY - (isMain ? 20 : 14) : VALLEY
  const top = FLOOR - (low && !isMoon ? 32 : VALLEY), cy = top + R
  const disc = body => `<g transform="translate(${cx} ${cy})">${body}</g>`

  // The hills open into a valley where the disc rises; beside it they are high enough to carry the figures or the sentence
  const HILL = low ? [60, 55] : isMain ? [122, 108] : [129, 117]
  const z = low ? 0.35 : 1
  const hill = (tall, from, to, roll) => x => { const t = Math.abs(x - cx); return mix(FLOOR + (low ? 5 : isMoon ? 7 : 16), tall + roll(x) * z, ease((t - from) / (to - from))) }
  const front = low ? hill(HILL[0], isMoon ? 12 : 16, 40, x => 2.5 * Math.sin(x / 71 + 1)) : hill(HILL[0], isMoon ? R - 6 : R * 0.3, VALLEY + 24, x => 2.5 * Math.sin(x / 71 + 1))
  const back = hill(HILL[1], VALLEY * (low ? 0.4 : 0.8), VALLEY + (low ? 26 : 74), x => 4.5 * Math.sin(x / 43) + 2 * Math.sin(x / 19 + 2))
  const ridge = (fn, id) => { const d = curve(fn, 0, w, 10); return `<path d="${d}V${high}H0Z" fill="${url(id)}"/>${line(d, url('r'), 1.2)}` }
  const near = x => FLOOR + (low ? 3 : 6) - (isMoon || low ? 1 : 5) * Math.exp(-(((x - cx) / (VALLEY * 1.1)) ** 2)) + (low ? 0.4 : 1.2) * Math.sin(x / 37)
  // Firs on the ridge, a few and small
  const firs = low || face === 'ask' ? '' : [[-61, 9], [-53, 13], [-46, 8], [-37, 10], [92, 8], [99, 12], [106, 15], [114, 9]].map(([d, h]) => [d + Math.sign(d) * VALLEY, h]).filter(([d]) => cx + d > 12 && cx + d < w - 12)
    .map(([d, h]) => { const x = cx + d, y = front(x) + 1; return `<path d="M${f1(x)} ${f1(y - h)}L${f1(x + h * 0.3)} ${f1(y)}H${f1(x - h * 0.3)}Z" fill="${c.fir}"/>` }).join('')

  // At night the sky turns slowly around the moon. In the compact form only the stars close to it, none runs through the letters
  const far = low ? 41 : Math.hypot(Math.max(cx, w - cx), cy) + 10
  const stars = () => {
    const list = Array.from({ length: low ? 22 : 190 }, (_, i) => { const r = low ? mix(R + 5, far, rnd(i)) : 74 + Math.sqrt(rnd(i)) * (far - 74), a = rnd(i + 500) * 360; return [round(a, r), rnd(i + 900) ** 3 * (low ? 0.7 : 1)] })
    return `<g ${move('m', 420, 1, k => `transform:rotate(${360 * k}deg)`)} stroke-linecap="round">${[[0, 0.12, 1, 0.45], [0.12, 0.5, 1.7, 0.65], [0.5, 9, 2.4, 0.9]].map(([a, b, size, o]) => line(list.filter(([, k]) => k >= a && k < b).map(([q]) => `M${q}h.1`).join(''), '#fff', size, `stroke-opacity="${o}"`)).join('')}</g>`
  }
  const words = p.words ?? say(s, cx, 13, w - 44, top - (mode === 'alert' ? 27 : 21), { font: p.font, max: isSmall ? 34 : 42, ink: c.ink, soft: c.soft, anchor: 'middle' })
  const halo = (rx, ry, y = 0) => oval(0, y, rx, ry, url('h'))
  const sky = {
    // Around the words the sky once more, without stars: one before a line looks like a dot of the text
    work: () => disc(stars()) + (isMain ? rect(words.left - 14, words.y, words.end - words.left + 28, words.h, url('s')) : '') + (low ? '' : oval(isMain ? cx : (p.words.left + w) / 2, 50, w * (isMain ? 0.46 : 0.4), 62, url('q'))) + disc(halo(VALLEY * (low ? 0.9 : 2.7), VALLEY * (low ? 0.8 : 2.1), VALLEY - R)),
    ask: () => disc(raysOf(url, low ? 190 : 460) + halo(R * 3.2, R * 2.2)),
    alert: () => disc(halo(R * 2.6, R * 1.75) + `<g ${move('m', 3, 12, k => `opacity:${(0.78 + 0.22 * wave(k)).toFixed(3)}`)}>${fireOf(url, R, low ? 40 : 72)}</g>`),
    done: () => disc(halo(R * 4, R * 2.4)),
  }[mode]()

  const plan = isMain && n ? figuresOf(s)[0] : null
  const count = plan && fit(plan.value, BOLD, { width: VALLEY * (isMoon ? 1.1 : 1.34), max: isSmall ? 33 : 39, lines: 1 })
  const told = more => text(cx, top + 22, 'Tasks', { size: 14, font: ROMAN, fill: c.on, anchor: 'middle' }) + text(cx, top + (isSmall ? 40 : 43) + count.size * 0.36, plan.value, { size: count.size, font: BOLD, fill: c.on, anchor: 'middle' }) + more
  // The disc is one place to click for two things: its middle with the count is the plan, the slope of the valley at its left opens More
  const slope = cx - VALLEY - 16, mid = cx - slope - 36
  const things = p.things ?? [...columns(p, cx, VALLEY), ...(plan ? [{ key: 'plan', left: cx - mid + 6, width: mid * 2 - 12, y: top, h: 70, svg: told(''),
    light: () => `<path d="M${cx + R * Math.cos(2.75)} ${f1(cy - R * Math.sin(2.75))}A${R} ${R} 0 0 1 ${cx - R * Math.cos(2.75)} ${f1(cy - R * Math.sin(2.75))}" fill="none" stroke="${c.bulb}" stroke-width="3" stroke-linecap="round"/>` + told(text(cx + 21, top + 22, '›', { size: 15, font: 'segoe700', fill: c.on })) + rect(cx - 24, top + (isSmall ? 58 : 66), 48, 2, c.on, 'rx="1"') }] : [])]

  // Under the sentences of a face the near hill is as dark as the bar, also by day
  const ground = isMain || low ? c.front : [blend(c.front[0], c.dark, mode === 'ask' ? 0.62 : 0.3), c.dark]
  return {
    emblem: low ? [8, 5, 56, 56] : plan ? [slope, top, 36, 70] : [cx - R, top, R * 2, FLOOR - top], words, things,
    lights: plan ? { wheel: () => p.shine(slope + 14, top + 34, 52, 46, 0.9) + `<path d="M${f1(cx - R * 0.93)} ${f1(cy - R * 0.36)}A${R} ${R} 0 0 1 ${f1(cx - R * 0.3)} ${f1(cy - R * 0.954)}" fill="none" stroke="${c.bulb}" stroke-width="3" stroke-linecap="round"/>` +
      // Over the lip of the valley, where there is room between the figures and the headline
      text(slope + 4, top + (isSmall ? 10 : 13), 'More ›', { size: 16, font: 'segoe700', fill: '#fff', anchor: 'middle', more: `stroke="${c.dark}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"` }) } : {},
    defs: flat(`${u}s`, [[0, c.sky[0]], [0.5, c.sky[1]], [1, c.sky[2]]], 0, low ? 60 : 150) + flat(`${u}a`, [[0, c.back[0]], [1, c.back[1]]], HILL[1] - 5, HILL[1] + (low ? 12 : 41)) + flat(`${u}f`, [[0, ground[0]], [1, ground[1]]], HILL[0] - 3, HILL[0] + (low ? 14 : isMain ? 61 : 22)) +
      lightOf(c, mode, R, low ? 170 : 420) + (isMoon ? glow(`${u}q`, [[0, c.sky[0], 0.8], [0.6, c.sky[0], 0.5], [1, c.sky[0], 0]]) : '') +
      // The light of the disc on the edges of the hills
      glow(`${u}r`, [[0, c.halo, 0.95], [0.3, c.halo, 0.8], [0.55, c.halo, 0.3], [1, c.halo, 0.12]], `${at} cx="${cx}" cy="${FLOOR - (low ? 6 : 20)}" r="${VALLEY * 4}"`),
    svg: rect(0, 0, w, low ? 74 : H, url('s')) + sky + disc(discOf(p, R)) + ridge(back, 'a') + firs + ridge(front, 'f') + `<path d="${curve(near, 0, w, 10)}V${high}H0Z" fill="${c.dark}"/>`,
  }
}

// The disc between the hills, as large as it goes
const thumb = p => {
  const { c, mode, url } = p
  const isMoon = mode === 'work', R = isMoon ? 27 : 36, cy = isMoon ? 33 : 58
  const hill = (tall, from, to, roll) => curve(x => mix(74, tall + roll(x), ease((Math.abs(x - 80) - from) / (to - from))), 0, 160, 8) + 'V72H0Z'
  return '<defs>' + flat(`${u}s`, [[0, c.sky[0]], [0.5, c.sky[1]], [1, c.sky[2]]], 0, 66) + lightOf(c, mode, R, 110) + flat(`${u}a`, [[0, c.back[0]], [1, c.back[1]]], 40, 66) + flat(`${u}f`, [[0, c.front[0]], [1, c.front[1]]], 48, 72) + '</defs>' + rect(0, 0, 160, 72, url('s')) +
    (isMoon ? line(many(20, i => `M${f1(rnd(i + 3) * 160)} ${f1(2 + rnd(i + 40) * 40)}h.1`), '#fff', 1.5, 'stroke-linecap="round" stroke-opacity=".75"') : '') +
    `<g transform="translate(80 ${cy})">${mode === 'ask' ? raysOf(url, 130) : ''}${oval(0, 0, R * 2.3, R * 1.7, url('h'))}${mode === 'alert' ? fireOf(url, R, 26) : ''}${discOf(p, R)}</g>` +
    `<path d="${hill(42, 24, 62, x => 2.5 * Math.sin(x / 13))}" fill="${url('a')}"/><path d="${hill(52, isMoon ? 14 : 20, 56, x => 1.5 * Math.sin(x / 23 + 1))}" fill="${url('f')}" stroke="${c.halo}" stroke-opacity=".6"/>`
}

export const daylight = skin({ look: DAY, font: [ROMAN, BOLD], scene, thumb, place: p => ({ x: p.isSmall ? 116 : p.w < 700 ? 168 : 186, drop: 4 }) })

// 4: the rings. The big one is the plan, a tube of light for each step; while the work goes on a light runs through the empty groove of the
// step at work. The small ones run full or empty with what they tell
import { at, blend, ease, flat, line, many, oval, rect, skin, u } from '../base.mjs'
import { chatsOf, f1, fit, glow, grad, isLongAsk, text, widthOf } from '../kit.mjs'
import { arc, breath, halo, key, loud, spot, spread, tell } from './cockpit.mjs'

const LOOK = {
  work: { a: '#1b1738', b: '#090813', lamp: '#6d55ff', lampO: 0.42, groove: '#06050d', shine: '#8f86d8', tail: '#7455ff', head: '#79e6ff', ring: '#a7a1e6', track: '#ffffff', trackO: 0.11, hotName: '#ff9ea1', rim: '#d3f6ff', ground: ['#1b1738', '#0f0d20'],
    ink: '#ffffff', soft: '#b9b5dc', name: '#b9b5dc', value: '#ffffff', hot: '#dd2029', hotInk: '#ffffff', dark: '#0d0b1a', edge: '#e9e7fb', bulb: '#d3f6ff', halo: '#79a8ff' },
  ask: { a: '#ffcb45', b: '#ffae24', lamp: '#ffe9a6', lampO: 0.8, groove: '#efa933', shine: '#fff3cf', tail: '#fffaec', head: '#ffffff', ring: '#5e3500', track: '#7a4300', trackO: 0.24, hotName: '#8f0710', rim: '#2b1700', ground: ['#ffcb45', '#ffae24'],
    ink: '#2b1700', soft: '#573000', name: '#573000', value: '#2b1700', hot: '#c1121c', hotInk: '#ffffff', dark: '#2b1700', edge: '#ffe3a1', bulb: '#ffffff', halo: '#fff6d8' },
  alert: { a: '#c4161f', b: '#7a060e', lamp: '#f0393c', lampO: 0.34, groove: '#5c0409', shine: '#ff9a95', tail: '#ffb1a8', head: '#ffffff', ring: '#ffc6c1', track: '#ffffff', trackO: 0.2, hotName: '#ffffff', rim: '#ffffff', ground: ['#c4161f', '#8d0912'],
    ink: '#ffffff', soft: '#ffe6e3', name: '#ffe6e3', value: '#ffffff', hot: '#ffffff', hotInk: '#a90d16', dark: '#4f0308', edge: '#ffe7e4', bulb: '#ffe1dd', halo: '#ff9a90' },
  done: { a: '#0a7046', b: '#033c26', lamp: '#22b877', lampO: 0.34, groove: '#023220', shine: '#8ff0c2', tail: '#5fe8a6', head: '#eafff3', ring: '#a5ecc8', track: '#ffffff', trackO: 0.18, hotName: '#ffffff', rim: '#eafff3', ground: ['#0a7046', '#054f32'],
    ink: '#ffffff', soft: '#d6f6e6', name: '#d6f6e6', value: '#ffffff', hot: '#ffffff', hotInk: '#a90d16', dark: '#023220', edge: '#dff8ea', bulb: '#eafff3', halo: '#7fe8b4' },
}
const ROUND = 'stroke-linecap="round"'
const defsOf = ({ c, mode }) => glow(`${u}d`, { work: [[0, c.lamp, 0.16], [1, c.groove, 0.55]], ask: [[0, '#fff6d8', 0.9], [1, '#fff6d8', 0.15]] }[mode] ?? [[0, c.groove, 0.5], [0.75, c.groove, 0.28], [1, c.lamp, 0.3]]) + glow(`${u}h`, [[0, c.head, 0.9], [0.4, c.head, 0.35], [1, c.head, 0]]) +
  grad(`${u}e`, [[0, '#000', 0.35], [0.5, c.shine, 0.12], [1, c.shine, 0.7]]) + grad(`${u}f`, [[0, c.shine, 0.6], [0.5, c.shine, 0.1], [1, '#000', 0.3]])

// The big ring around 0 0 without its letters: a tube of light for each step, from 13 steps on one tube
const plan = ({ c, mode, n, done, now, url, move }, R, band, soft) => {
  const r = R - band / 2, isSmooth = n > 12, whole = arc(r, 0, 360), part = 360 / n
  const gap = n > 1 ? band * 1.36 / r * 90 / Math.PI : 0
  const span = i => arc(r, i * part + gap, (i + 1) * part - gap)
  const color = t => blend(c.tail, c.head, t)
  const bits = Math.ceil(done * part / 15) // the colours along the one tube
  const tube = isSmooth && done ? arc(r, 0, done * part) : ''
  const lit = isSmooth
    ? (tube && halo(tube, band, color(0.4), 1, soft)) + many(bits, i => line(arc(r, i * done * part / bits, (i + 1) * done * part / bits + (i < bits - 1 ? 0.7 : 0)), color(i / bits), f1(band), i ? '' : ROUND)) + (tube && line(tube, '#fff', f1(band * 0.36), `${ROUND} stroke-opacity=".6"`))
    : many(done, i => halo(span(i), band, color(i / n), mode === 'ask' ? 1.6 : 1, soft) + line(span(i), color(done > 1 ? i / (done - 1) : 1), f1(band), ROUND) + line(span(i), '#fff', f1(band * 0.36), `${ROUND} stroke-opacity=".7"`))
  // The light that runs: through the groove of the step at work, over the one tube up to its end, without a plan all the way round
  const from = isSmooth ? 0 : now * part + gap, way = isSmooth ? Math.max(1, done) * part : part - 2 * gap, long = Math.min(16, way * 0.4)
  const run = !n && mode === 'work' ? move('m', 6, 12, k => `transform:rotate(${360 * k}deg)`)
    : now < 0 ? '' : move('m', 3, 24, k => `transform:rotate(${(ease(k) * (way - long)).toFixed(1)}deg);opacity:${Math.sqrt(Math.sin(Math.PI * k) + 1e-9).toFixed(2)}`)
  const comet = (a, long, fill) => `<g ${run}>${line(arc(r, a, a + long), fill, f1(band + 5), `${ROUND} stroke-opacity=".22"`)}${line(arc(r, a, a + long), fill, f1(band - 4 * band / 13), ROUND)}${oval(...spot(r, a + long), band * 1.5, band * 1.5, url('h'))}</g>`
  const next = now < 0 ? '' : isSmooth
    ? comet(from, long, '#fff') + `<g transform="translate(${spot(r, done * part).join(' ')})">${oval(0, 0, band * 1.5, band * 1.5, url('h'))}${oval(0, 0, band * 0.6, band * 0.6, '#fff')}</g>`
    : line(span(now), c.head, f1(band), `${ROUND} stroke-opacity=".8"`) + line(span(now), c.groove, f1(band * 0.77), ROUND) + comet(from, long, c.head)
  return `<circle r="${f1(r)}" fill="${url('d')}" stroke="${c.groove}" stroke-width="${f1(band * 1.38)}"/><circle r="${f1(R + band * 0.19)}" fill="none" stroke="${url('e')}"/><circle r="${f1(R - band * 1.19)}" fill="none" stroke="${url('f')}"/>` +
    // His turn: the ring is closed by a warm light, the finished steps stand out of it. Without a plan nothing is counted, the whole ring is lit
    (n && mode === 'ask' ? line(whole, c.shine, 2, 'stroke-opacity=".8"') : '') +
    (n ? lit + next : halo(whole, band, c.head, 1.3, soft) + line(whole, color(0.5), f1(band), `stroke-opacity="${mode === 'work' ? 0.45 : 0.8}"`) + line(whole, '#fff', f1(band * 0.36), `stroke-opacity="${mode === 'work' ? 0.35 : 0.7}"`) + (mode === 'work' ? comet(0, 34, c.head) : ''))
}

const scene = p => {
  if (p.low || p.face !== 'main') return
  const { s, w, mode, c, isSmall, n, high, url, move } = p
  const R = isSmall ? 54 : w < 700 ? 68 : 76, band = isSmall ? 10 : 13, cx = (isSmall ? 14 : 20) + R, cy = 88
  const x = cx + R + (isSmall ? 18 : 30), right = w - (isSmall ? 14 : 24), room = right - x
  const plain = (x, y, t, o, fill) => text(x, y, t, { ...o, fill })

  const value = n && fit(s.plan.value, 'segoe600', { width: (R - band) * 2 - 18, max: isSmall ? 30 : w < 700 ? 40 : 45, min: 13, lines: 1 })
  const count = (ink, soft, draw = plain) => text(cx, cy + value.size * 0.24, s.plan.value, { size: value.size, fill: ink, anchor: 'middle', track: -0.5 }) + draw(cx, cy + value.size * 0.24 + (isSmall ? 18 : 23), 'Tasks', { size: isSmall ? 14 : 16, font: 'segoe600', anchor: 'middle' }, soft)

  // The small ones. Tasks fill up from the top; cache and handoff run down, so what is left ends at the top
  const my = 119, radius = i => Math.max(26, widthOf(i.value, 'segoe600', 13) / 2 + 7.5)
  const row = spread(s, x, room, i => Math.max(radius(i) * 2, widthOf(i.name, 'segoe600', 14)), [10, isSmall ? 84 : 180], { max: isSmall ? 3 : 5, extra: isSmall ? [] : ['minor'] })
  const beat = mode === 'alert' && loud(row) ? move('h', 2, 8, k => breath(0.2, k)) : ''
  // Apart from the figure that stands on it: that one may change without the light
  const lamps = row.filter(i => i.isHot).map(i => `<circle cx="${f1(i.left + i.width / 2)}" cy="${my}" r="${f1(radius(i) + 4)}" fill="${c.hot}" fill-opacity=".4" ${beat}/>`).join('')
  const things = row.map(i => {
    const mx = i.left + i.width / 2, q = radius(i), isLeft = i.key === 'cache' || i.key === 'context'
    // In sixtieths, so that the ring moves on when the minutes do and not at every drawing
    const part = i.value === 'off' ? 0 : Math.round(Math.min(1, i.p) * 60) / 60
    const [from, to] = isLeft ? [360 * (1 - part), 360] : [0, 360 * part]
    const size = Math.max(13, Math.min(17, (q * 2 - 15) / widthOf(i.value, 'segoe600', 1)))
    const letters = (ink, soft, draw = plain) => text(mx, my + size * 0.35, i.value, { size, fill: ink, anchor: 'middle' }) + draw(mx, 163, i.name, { size: 14, font: 'segoe600', anchor: 'middle' }, soft)
    const ring = (track, tone, wide = 4) => `<g transform="translate(${f1(mx)} ${my})">${track}${part > 0 ? line(arc(q - 2, from, to), tone, wide, ROUND) + oval(...spot(q - 2, from || to), wide * 0.6, wide * 0.6, i.isHot ? c.hotInk : c.ink) : ''}</g>`
    const plate = `<circle r="${f1(q + 1)}" fill="${c.hot}"/>`
    return {
      key: i.key, left: i.left, width: i.width, y: my - 35, h: 84,
      svg: ring(i.isHot ? plate : `<circle r="${f1(q - 2)}" fill="none" stroke="${c.track}" stroke-opacity="${c.trackO}" stroke-width="4"/>`, i.isHot ? c.hotInk : c.ring) + letters(i.isHot ? c.hotInk : c.ink, i.isHot ? c.hotName : c.soft),
      light: () => p.shine(mx, my, q * 2.1, q * 2.1, 0.75) + ring((i.isHot ? plate + `<circle r="${f1(q + 1)}" fill="${mode === 'alert' ? c.hotInk : '#fff'}" fill-opacity=".12"/>` : '') + `<circle r="${f1(q + 4.5)}" fill="none" stroke="${c.rim}" stroke-width="2"/>`, i.isHot ? c.hotInk : c.ring, 5) + letters(i.isHot ? c.hotInk : c.ink, i.isHot ? c.hotName : c.ink, p.arrow),
    }
  })
  if (n) things.unshift({
    key: 'plan', left: cx - R, width: R * 2, y: cy - R - 4, h: R * 2 + 8, svg: count(c.ink, c.soft),
    light: () => p.shine(cx, cy, R * 1.5, R * 1.5, 0.5) + `<g transform="translate(${cx} ${cy})">${halo(arc(R + 5, 0, 360), 2, c.bulb, 1.4)}<circle r="${R + 5}" fill="none" stroke="${c.rim}" stroke-width="2.200"/></g>` + count(c.ink, c.ink, p.arrow),
  })

  // More: a small ring in the corner. The other chats stand beside it and give their line to a trouble that needs two
  const [mx, more] = [right - 13, 20], isTall = Boolean(s.alert) && !s.ask && widthOf(s.alert.say, 'segoe700', 22) > room
  const chats = w < 600 || isTall ? '' : chatsOf(s)
  const isLong = isLongAsk(s)
  const words = tell(s, { x, y: mode === 'ask' && isLong ? 11 : 13, room: room - (isTall ? 36 : 0), height: mode === 'alert' || isLong ? 73 : 70, next: 21, small: 16, font: 'segoe700', ink: c.ink, soft: c.soft, max: mode === 'alert' ? 32 : 34, most: isSmall ? 44 : 54, side: 38 + (chats ? widthOf(chats, 'segoe600', 14) + 20 : 0), track: -0.3 })
  return {
    emblem: [mx - 15, more - 15, 30, 30], words: { ...words, end: Math.min(words.end, mx - 25), y: 6, h: 77 }, things,
    defs: grad(`${u}a`, [[0, c.a], [1, c.b]], { x2: 0.35 }) + glow(`${u}l`, [[0, c.lamp, c.lampO], [0.45, c.lamp, c.lampO * 0.42], [1, c.lamp, 0]], `${at} cx="${cx}" cy="${cy}" r="${isSmall ? 200 : 290}"`) + defsOf(p),
    svg: rect(0, 0, w, 176, url('a')) + rect(0, 0, w, 176, url('l')) + rect(0, 176, w, high - 176, c.dark) + rect(0, 0, w, 1, '#fff', 'fill-opacity=".28"') +
      (chats ? text(mx - 22, 25, chats, { size: 14, fill: c.soft, anchor: 'end' }) : '') +
      `<circle cx="${mx}" cy="${more}" r="12" fill="${c.track}" fill-opacity=".08" stroke="${c.ring}" stroke-width="2" stroke-opacity=".75"/>` + many(3, i => oval(mx - 5 + i * 5, more, 1.6, 1.6, c.ink)) +
      `<g transform="translate(${cx} ${cy})">${plan(p, R, band)}</g>` + lamps,
    // Of the other chats the key covers the last word, whole
    lights: { wheel: () => { const wide = chats ? widthOf(chats.split(' ').at(-1), 'segoe600', 14) + 36 : 66; return p.shine(mx, more, 60, 30, 0.7) + key(p, right - wide / 2, more, 'More ›', c.dark, wide) } },
  }
}

// The ring alone, with the light it throws on what is around it
const emblem = p => `<defs>${defsOf(p)}${glow(`${u}l`, [[0, p.c.lamp, p.c.lampO], [0.45, p.c.lamp, p.c.lampO * 0.42], [1, p.c.lamp, 0]])}</defs>${oval(0, 0, 150, 150, p.url('l'))}${plan(p, 46, 8)}`

// The ring as close as it goes, and one of the small ones
const thumb = p => {
  const { c, mode, url } = p, left = { work: 0.7, ask: 1, alert: 0.08, done: 1 }[mode]
  return '<defs>' + flat(`${u}a`, [[0, c.a], [1, c.b]], 0, 72) + glow(`${u}l`, [[0, c.lamp, c.lampO], [0.45, c.lamp, c.lampO * 0.42], [1, c.lamp, 0]]) + defsOf(p) + '</defs>' + rect(0, 0, 160, 72, url('a')) + oval(56, 40, 130, 130, url('l')) +
    `<g transform="translate(56 40)">${plan(p, 44, 9, [[9, 0.16]])}</g><g transform="translate(131 40)"><circle r="17" fill="none" stroke="${c.track}" stroke-opacity="${c.trackO}" stroke-width="5"/>${line(arc(17, 360 * (1 - left), 360), c.ring, 5, ROUND)}</g>`
}

export const rings = skin({ look: LOOK, scene, emblem, thumb })

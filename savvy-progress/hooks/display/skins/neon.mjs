// 18: the neon sign on a brick wall. The bubble says who is writing; when it is his turn the big handwriting is switched on
import { feather, flat, inline, many, mix, oval, rect, rnd, skin, u } from '../base.mjs'
import { block, f1, figuresOf, fit, glow, grad, isLongAsk, text, widthOf, wordsOf } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const NEON = {
  work: { wall: ['#111a33', '#0a0f20'], air: '#2c5fc4', far: '#2a6be0', near: '#35a4ff', tube: '#63cdff', core: '#f3fdff', glass: '#8fa3c4', bar: ['#0d1428', '#050812'], power: 0.3,
    ink: '#fff', soft: '#c3d6f2', name: '#aebfdc', value: '#fff', ...CHIP, dark: '#04060e', edge: '#dbe8fb', bulb: '#c4ecff', halo: '#35a4ff' },
  ask: { wall: ['#5e3f0e', '#3a2406'], air: '#f0a21c', far: '#e8950e', near: '#ffb820', tube: '#ffd44e', core: '#fffef2', glass: '#d9b98a', bar: ['#2a1606', '#0f0702'], power: 0.8,
    ink: '#fffbea', soft: '#fff0c9', name: '#f0d5a4', value: '#fff', ...CHIP, dark: '#0d0602', edge: '#ffe7b0', bulb: '#fff3c0', halo: '#ffb820' },
  alert: { wall: ['#3b0a10', '#1c0407'], air: '#e0141f', far: '#e8121d', near: '#ff2a30', tube: '#ff5a55', core: '#fff4f1', glass: '#b98a8a', bar: ['#1f0508', '#0a0102'], power: 0.55,
    ink: '#fff', soft: '#ffdcd8', name: '#f0bfbc', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#080102', edge: '#ffe3df', bulb: '#ffc9c2', halo: '#ff2a30' },
  done: { wall: ['#07301f', '#031a10'], air: '#1fc474', far: '#17b868', near: '#25d97f', tube: '#5df0a4', core: '#f4fff8', glass: '#8fbfa6', bar: ['#04200f', '#010d06'], power: 0.55,
    ink: '#fff', soft: '#cdf5e0', name: '#a9dcc2', value: '#fff', ...CHIP, dark: '#010b05', edge: '#dcf7ea', bulb: '#d6ffe8', halo: '#25d97f' },
}
// The handwriting, one bent tube for each word: baseline at 0, small letters 40 high
const YOUR = 'M4 -72C4 -52 10 -38 24 -38C40 -38 50 -56 53 -76C50 -40 48 2 36 17C29 27 12 27 13 16C14 4 40 -3 62 -16M88 -37C78 -44 62 -36 62 -18C62 -6 69 1 78 1C91 1 99 -11 99 -23C99 -33 93 -40 85 -40C88 -30 104 -28 118 -38C113 -24 110 1 123 1C136 1 145 -18 149 -40C145 -22 143 1 154 1C163 1 172 -18 179 -44C183 -35 193 -34 201 -37C194 -22 192 1 203 1C211 1 217 -5 222 -12'
const TURN = 'M22 -72C18 -48 10 1 24 1C36 1 46 -20 51 -40C47 -22 45 1 57 1C69 1 79 -18 83 -40C79 -22 77 1 88 1C97 1 106 -18 113 -44C117 -35 127 -34 135 -37C128 -22 126 1 137 1C146 1 154 -18 158 -40C156 -26 154 -12 152 1C156 -18 166 -40 178 -40C190 -40 184 -20 183 -10C182 -2 186 1 191 1C199 1 206 -6 211 -13M2 -46L40 -46'
const ALL = 'M2 0C20 -10 38 -48 48 -78C48 -50 50 1 62 1C74 1 96 -42 94 -68C93 -82 82 -78 80 -60C78 -38 74 1 88 1C100 1 122 -42 120 -68C119 -82 108 -78 106 -60C104 -38 100 1 113 1C121 1 127 -5 132 -12M14 -26L58 -26'
const DONE = 'M38 -35C30 -44 8 -38 8 -17C8 -5 14 1 22 1C36 1 50 -40 56 -78C52 -50 44 1 58 1C66 1 72 -6 78 -14M100 -37C90 -44 76 -36 76 -18C76 -6 82 1 91 1C104 1 112 -11 112 -23C112 -33 106 -40 98 -40C101 -30 117 -28 131 -38C128 -26 126 -12 124 1C128 -18 138 -40 150 -40C162 -40 156 -20 155 -10C154 -2 158 1 163 1C175 1 200 -18 199 -31C198 -43 176 -42 176 -19C176 -5 184 1 194 1C205 1 213 -6 219 -14'
// The bubble on a field of 124 x 112, and what can be lit in it
const BUBBLE = 'M58 90H92C110 90 121 78 121 62V32C121 14 110 3 92 3H32C14 3 3 14 3 32V62C3 76 11 86 22 89L15 110L49 90.500'
const MARK = { ask: 'M44 33C44 21 52 15 62 15C73 15 80 22 80 32C80 45 62 45 62 59M62 74h.01', alert: 'M62 16V54M62 73h.01', done: 'M38 47L55 64L88 29' }
const DOTS = [33, 62, 91]
// How bright the sign burns in a trouble, beat by beat over 8 s: it stutters twice and burns on
const STUTTER = { 41: 0.35, 43: 0.2, 44: 0.7, 57: 0.3, 59: 0.12, 60: 0.12, 61: 0.75 }

// Tubes out of shapes that lie in the defs. Lit: a halo close to the glass, the coloured glass, the white-hot gas; the light on the wall apart.
// How opaque a line is belongs to its colour: as the opacity of the whole thing it would cost a picture of its own for each line and beat. Only
// the handwriting is two shapes that would shine twice where they meet, and nothing moves then
const tubesOf = c => {
  const lines = (id, wide, stroke, o, more = '') => `<use href="#${u}${id}" stroke="${stroke}" stroke-width="${f1(wide)}" ${id === 'w' ? 'opacity' : 'stroke-opacity'}="${o}" ${more}/>`
  return {
    onWall: (id, reach, top, n = 14) => feather(n, top, (e, o) => lines(id, mix(6, reach, e), c.far, o)),
    lit: (id, wide, reach = wide * 4.6, n = 9) => feather(n, 0.85, (e, o) => lines(id, mix(wide, reach, e), c.near, o)) + lines(id, wide, c.tube, 1) + lines(id, wide * 0.72, c.core, 0.45) + lines(id, wide * 0.42, c.core, 1),
    // Dark glass: its shadow on the wall, the body, and the light it catches along the upper side
    dark: (id, wide) => lines(id, wide, '#000', 0.4, 'transform="translate(2.500 4)"') + lines(id, wide, c.glass, 0.34) + lines(id, wide * 0.5, '#000', 0.22) + lines(id, wide * 0.2, '#fff', 0.5, `transform="translate(${f1(-wide * 0.22)} ${f1(-wide * 0.22)})"`),
  }
}
const ROUND = 'fill="none" stroke-linecap="round" stroke-linejoin="round"'
const bricksOf = k => `<pattern id="${u}p" width="208" height="68" patternUnits="userSpaceOnUse" x="-14" y="-9" patternTransform="scale(${k})">` + many(16, i => {
  const r = Math.floor(i / 4), bx = (i % 4) * 52 + (r % 2) * 26, by = r * 17
  return [bx, bx - 208].filter(v => v > -52).map(v => rect(v + 1, by + 1, 50, 15, '#000', `fill-opacity="${(rnd(i + 3) * 0.2).toFixed(2)}" rx="1.500"`) + rect(v + 2, by + 1, 48, 1, '#fff', 'fill-opacity=".13"') + rect(v + 2, by + 15, 48, 1.4, '#000', 'fill-opacity=".22"')).join('')
}) + many(4, r => rect(0, r * 17 - 1, 208, 2, '#000', 'fill-opacity=".34"') + many(4, i => rect(i * 52 + (r % 2) * 26 - 1, r * 17, 2, 17, '#000', 'fill-opacity=".3"'))) + '</pattern>'

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, edge, n, done, now, high, url, move, lag } = p
  const isMid = !isSmall && w < 700, isMain = face === 'main' && !low
  const { onWall, lit, dark } = tubesOf(c)
  // The counter, higher where the sentences of a face are written on it
  const BAR = low ? 62 : isMain ? 146 : 138
  const [k, bx, by] = low ? [0.42, 10, 6] : isSmall ? [0.66, edge, 26] : isMid ? [0.86, edge, 18] : [1, edge, 16]
  const x = low ? 78 : isSmall ? 114 : isMid ? 152 : 176

  const defs = {}
  const inBubble = d => `<path d="${d}" transform="translate(${bx} ${by}) scale(${k})"/>`
  defs.b = inBubble(BUBBLE)
  if (MARK[mode]) defs.m = inBubble(MARK[mode])
  else DOTS.forEach((cx, i) => { defs[`o${i}`] = inBubble(`M${cx} 47h.01`) })

  // The steps are upright tubes at the right, the count under them; in the narrow form short ones under the bubble, the count in the row
  const right = w - edge
  const plan = isMain && !isSmall && n ? figuresOf(s)[0] : null
  const isShown = n && !low && (plan || isSmall)
  const pitch = Math.min(isSmall ? 13 : isMid ? 15 : 20, (isSmall ? 78 : isMid ? 100 : 122) / Math.max(1, n))
  const thick = Math.min(isSmall ? 3.4 : 4.6, pitch * 0.42)
  const stand = plan ? Math.max(pitch * (n - 1) + thick, widthOf('Tasks', 'din400', 14) + 6 + widthOf(plan.value, 'din700', 30)) : 0
  const room = (plan ? right - stand - (isMid ? 20 : 28) : right) - x
  const [t1, t2] = isSmall ? [110, 131] : [20, 90]
  const tx = i => (isSmall ? edge + 4 + pitch * i : right - thick / 2 - pitch * (n - 1 - i))
  let tubes = '', tubeLight = '', burning = ''
  if (isShown) {
    const upright = (from, to) => `<path d="${many(to - from, i => `M${f1(tx(from + i))} ${t1}V${t2}`)}"/>`
    const [end, socket] = isSmall ? [4, 4] : [11, 7]
    // Under the pointer the lit ones burn brighter and the dark ones catch their light
    burning = `<g fill="none" stroke="${c.core}"><g opacity=".3" stroke-width="${f1(thick * 2.6)}">${upright(0, done)}</g><g stroke-width="${f1(thick)}">${upright(0, done)}</g><g opacity=".5" stroke-width="${f1(thick * 0.6)}">${upright(done, n)}</g></g>`
    if (done) { defs.s = upright(0, done); tubeLight = onWall('s', isSmall ? 30 : 70, 0.5, 10) }
    if (done < n) defs.r = upright(done, n)
    if (now >= 0) { defs.n = `<path d="M${f1(tx(now))} ${t1}v${end}M${f1(tx(now))} ${t2}v-${end}"/>`; defs.z = upright(now, now + 1) }
    tubes = (done < n ? dark('r', thick) : '') + (done ? lit('s', thick, thick * (n > 12 ? 1.9 : 3.6), 6) : '') +
      // The one at work glows at its two ends, and now and then the gas in it tries to catch; in a trouble the bubble stutters instead
      (now >= 0 ? `<g ${move('n', 3, 8, k => `opacity:${(0.65 + 0.35 * Math.cos(2 * Math.PI * k)).toFixed(3)}`)}>${lit('n', thick, thick * 4, 6)}</g>${mode === 'alert' ? '' : `<g ${move('z', 6, 48, k => `opacity:${{ 30: 0.5, 32: 0.75, 33: 0.4, 36: 0.6, 37: 0.25 }[Math.round(k * 48)] ?? 0}`)}>${lit('z', thick * 0.7, thick * 3, 4)}</g>`}` : '') +
      // Each tube sits in two black sockets
      many(n, i => [t1 + 1 - socket, t2 - 1].map(y => rect(tx(i) - thick / 2 - 1.2, y, thick + 2.4, socket, url('h'), 'rx="1"')).join(''))
  }
  const told = (soft, more = '') => text(right, 126, plan.value, { size: 30, font: 'din700', fill: c.ink, anchor: 'end' }) + text(right - widthOf(plan.value, 'din700', 30) - 6, 126, 'Tasks', { size: 14, font: 'din400', fill: soft, anchor: 'end' }) + more

  // ---- the words
  const { label, head, sub } = wordsOf(s)
  const isSign = isMain && (mode === 'ask' || mode === 'done')
  // The light close to letters `size` px large: only their edge, for the letters themselves stand over the rest of it
  const glowing = (letters, size, top) => `<g aria-hidden="true" fill-opacity="0" stroke="${c.near}" stroke-linejoin="round">${feather(6, top, (e, o) => `<g stroke-opacity="${o}" stroke-width="${f1(mix(1.5, size * 0.38, e))}">${letters}</g>`)}</g>`
  let words = p.words, wordLight = '', askLight
  if (isSign) {
    const [first, second, at, wide] = mode === 'ask' ? [YOUR, TURN, 238, 462] : [ALL, DONE, 144, 372]
    const under = mode === 'ask' ? head : sub
    const isLong = isLongAsk(s)
    const z = isLong ? (mode === 'ask' ? 0.44 : 0.5) : Math.min(room / wide, 0.84)
    // How far the script reaches under its baseline: the question starts below the tail of the "Y", at the same left edge
    const tail = mode === 'ask' ? 25 * z + 9 : 20 * z + 6
    const small = under && fit(under, 'din700', isLong ? { width: room, max: 30, min: 15, lines: 3, height: 126 - 76 * z - tail, lead: 1.16, keep: 0.9 } : { width: room, max: isSmall ? 23 : 27, min: 15, lines: 1 })
    const tall = 76 * z + (small ? tail + small.size * 0.92 + (small.lines.length - 1) * small.lead : 0)
    const base = Math.max(isLong ? 14 : 16, (BAR - tall) / 2) + 76 * z
    const below = base + tail + (small ? small.size * 0.72 : 0)
    defs.w = `<g transform="translate(${f1(x - 6 * z)} ${f1(base)}) scale(${z.toFixed(3)}) skewX(-11.300)"><path d="${first}"/><path d="${second}" transform="translate(${at} 0)"/></g>`
    // Widths of the tube and its light are scaled with the handwriting
    wordLight = onWall('w', (isSmall ? 90 : 130) / (isLong ? z : 1), 0.8, 18)
    const turn = small && { x, y: below + (small.lines.length - 1) * small.lead, t: small.lines.at(-1), size: small.size, font: 'din700' }
    words = {
      left: x, end: x + Math.max(wide * z, small ? small.width : 0), y: 8, h: BAR - 12, turn,
      // The question's soft shadow lies under the handwriting
      svg: (small ? `<g aria-hidden="true">${feather(6, 0.5, (e, o) => `<g opacity="${o}" stroke="${c.wall[1]}" stroke-width="${f1(2 + 20 * e)}" stroke-linejoin="round">${block(x, below, small, { font: 'din700', fill: c.wall[1] })}</g>`)}</g>` : '') +
        `<g ${ROUND} aria-label="${mode === 'ask' ? 'Your turn' : 'All done'}">${lit('w', isLong ? 8 : isSmall ? 5 : 6.4, undefined, 11)}</g>` + (small ? block(x, below, small, { font: 'din700', fill: c.ink }) : ''),
    }
    // Under the pointer the handwriting burns brighter
    if (turn) askLight = () => `<g ${ROUND} stroke="${c.core}" opacity=".5">${[7, 15].map((v, i) => defs.w.replace('<g', `<g stroke-width="${v}" opacity="${i ? 0.35 : 0.9}"`)).join('')}</g>` + p.arrow(turn.x, turn.y, turn.t, turn, c.core)
  } else if (isMain) {
    const small = label && fit(label, 'din400', { width: room - 8, max: 17, min: 14, lines: 1 })
    const top = small ? 40 : 18
    const size = { width: room, max: isSmall ? 38 : 52, min: 20, height: (sub ? 116 : 134) - top, lines: sub ? 2 : 3, lead: 1.16 }
    // Thin letters look like bent glass only while they are large
    const font = fit(head, 'din400', size).size < 27 ? 'din700' : 'din400'
    const got = fit(head, font, size)
    const soft = font === 'din700' ? 0.6 : 1
    const free = (sub ? 114 : 134) - top - got.lines.length * got.lead
    const y = top + Math.max(0, free) * 0.4 + got.size * 0.86
    const next = sub && fit(sub, 'din400', { width: room, max: 19, min: 14, lines: 1 })
    // The light of the words on the wall, one soft oval for each line: letters with an edge as wide as this light were most of what a beat cost
    wordLight = got.lines.map((l, i) => oval(x + widthOf(l, font, got.size) / 2, y + i * got.lead - got.size * 0.34, widthOf(l, font, got.size) / 2 + got.size * 1.1, got.size * 1.25, url('l'), `opacity="${mode === 'work' ? 0.9 : 1}"`)).join('')
    words = {
      left: x, end: x + Math.max(got.width, small ? small.width : 0, next ? next.width : 0), y: 8, h: BAR - 12, turn: small && { x, y: 30, t: small.lines[0], size: small.size, font: 'din400' },
      svg: glowing(block(x, y, got, { font }), got.size, 0.75 * soft) +
        block(x, y, got, { font, fill: c.core, more: `stroke="${c.tube}" stroke-width="${f1(got.size * 0.05 * soft)}" stroke-linejoin="round" paint-order="stroke"` }) +
        (small ? text(x, 30, small.lines[0], { size: small.size, font: 'din400', fill: c.soft }) : '') + (next ? block(x, y + (got.lines.length - 1) * got.lead + got.size * 0.2 + 20, next, { font: 'din400', fill: c.soft }) : ''),
    }
  } else if (face !== 'ask') {
    // The big line of the compact form and the title of a face glow too: the base draws them, here is their light
    const { big } = p.words
    words = { ...p.words, svg: glowing(big.svg, big.size, big.size < 18 ? 0.3 : 0.6) + p.words.svg }
  }
  const things = p.things ?? [...inline(p, { x: edge, y: 170, room: right - edge, size: 21, first: 26, skip: plan ? ['plan'] : [], gap: [isSmall ? 14 : 22, 62], pad: isSmall ? 7 : 9 }),
    ...(plan ? [{ key: 'plan', left: right - stand, width: stand, y: 10, h: 126, svg: told(c.soft), light: () => burning + told(c.ink, text(right + 4, 126, '›', { size: 15, font: 'segoe700', fill: c.ink })) + p.glint(right - stand, 132, stand, c.ink) }] : [])]

  // In the small bubble the tubes are thicker for its size
  const glass = k * (low ? 1.35 : 1)
  // Somebody writes: the three dots light up one after the other
  const inner = mode === 'work' ? DOTS.map((_, i) => dark(`o${i}`, 13 * glass) + `<g ${i ? `class="${u}o"` : move('o', 3, 12, k => `opacity:${(0.14 + 0.86 * Math.max(0, Math.cos(2 * Math.PI * k)) ** 0.7).toFixed(3)}`)} style="animation-delay:${lag(3, 3 - i * 0.75)}">${lit(`o${i}`, 13 * glass, 40 * k)}</g>`).join('') : lit('m', (mode === 'ask' ? 7.5 : 7) * glass)
  const sign = dark('b', 5.6 * glass) + `<g ${mode === 'alert' ? move('k', 8, 64, k => `opacity:${STUTTER[Math.round(k * 64)] ?? 1}`) : ''}>${lit('b', 5.6 * glass)}</g>`

  // The cable of the bubble goes down behind the counter, which mirrors the light above it
  const cable = `M${f1(bx + 53 * k)} ${f1(by + 90 * k)}C${f1(bx + 56 * k)} ${f1(by + 108 * k)} ${f1(bx + 78 * k)} ${f1(by + 108 * k)} ${f1(bx + 76 * k)} ${BAR + 4}`
  const lead = low || isSmall && n ? '' : `<path d="${cable}" stroke="#000" stroke-width="2.600" stroke-opacity=".35" transform="translate(2 3)"/><path d="${cable}" stroke="${c.bar[1]}" stroke-width="2.600"/><path d="${cable}" stroke="${c.tube}" stroke-width=".7" stroke-opacity=".4" transform="translate(-.6 -.6)"/>`
  // On the face of the question its sheet lies over the counter, which must not shine through
  const shown = face === 'ask' ? p.words.left - 12 : w
  const pool = (cx, rx, o) => oval(cx, BAR, rx, low ? 14 : 26, url('l'), `opacity="${o}"`)
  const counter = rect(0, BAR, w, high - BAR, url('f')) + `<g clip-path="${url('c')}">${pool(bx + 60 * k, 90 * k, 0.6)}${pool(x + room * 0.42, room * 0.62, isSign || (low && mode === 'ask') ? 0.9 : 0.4)}${plan ? pool(right - 50, 90, 0.4) : ''}</g>` + rect(0, BAR, shown, 1.4, url('e'))

  return {
    emblem: low ? [8, 4, 56, 54] : [bx - 4, by - 6, 130 * k + 4, 116 * k + 6], words, things,
    defs: Object.entries(defs).map(([id, d]) => `<g id="${u}${id}">${d}</g>`).join('') + bricksOf(low ? 0.6 : 1) + flat(`${u}a`, [[0, c.wall[0]], [1, c.wall[1]]], 0, BAR) + flat(`${u}f`, [[0, c.bar[0]], [1, c.dark]], BAR, BAR + 40) +
      glow(`${u}g`, [[0, c.air, c.power], [0.45, c.air, c.power * 0.55], [1, c.air, 0]]) + grad(`${u}e`, [[0, c.tube, 0.2], [0.35, c.tube, 0.9], [0.7, c.tube, 0.7], [1, c.tube, 0.25]], { x2: 1, y2: 0 }) +
      glow(`${u}l`, [[0, c.near, 0.5], [0.4, c.far, 0.24], [1, c.far, 0]]) + grad(`${u}h`, [[0, '#16181d'], [0.3, '#4a4f5a'], [1, '#08090c']], { x2: 1, y2: 0 }) + `<clipPath id="${u}c">${rect(0, BAR, shown, high - BAR, '#000')}</clipPath>`,
    svg: rect(0, 0, w, BAR, url('a')) + oval(w * 0.46, BAR * 0.44, w * (mode === 'ask' ? 0.8 : 0.62), BAR * 1.3, url('g')) +
      `<g ${ROUND}>${onWall('b', (isSmall ? 70 : 100) * (low ? 0.5 : 1), 0.55)}${tubeLight}${isSign ? wordLight : ''}</g>${isSign ? '' : wordLight}` + rect(0, 0, w, BAR, url('p')) + `<g ${ROUND}>${lead}${sign}${inner}${tubes}</g>` + counter,
    lights: {
      // The bubble itself says what a click does
      wheel: () => ({
        body: `<g transform="translate(${bx} ${by}) scale(${k})" ${ROUND}><path d="${BUBBLE}" stroke="${c.near}" stroke-width="18" opacity=".4"/><path d="${BUBBLE}Z" fill="${c.dark}" fill-opacity="${low ? 0 : 0.93}" stroke="none"/><path d="${BUBBLE}" stroke="${c.tube}" stroke-width="${low ? 9 : 7}"/><path d="${BUBBLE}" stroke="${c.core}" stroke-width="${low ? 6 : 4}"/></g>` +
          (low ? '' : text(bx + 62 * k, by + 47 * k + 6, face === 'main' ? 'More ›' : '‹ Back', { size: isSmall ? 15 : 18, font: 'din700', fill: c.core, anchor: 'middle' })),
      }),
      ...(askLight && { ask: askLight }),
    },
  }
}

// The bubble alone, as close as it goes, and its light on the bricks
const thumb = p => {
  const { c, mode, url } = p
  const { onWall, lit, dark } = tubesOf(c)
  const put = d => `<path d="${d}" transform="translate(45 4) scale(.57)"/>`
  return `<defs><g id="${u}b">${put(BUBBLE)}</g><g id="${u}m">${put(MARK[mode] ?? 'M33 47h.01M62 47h.01M91 47h.01')}</g>` + flat(`${u}a`, [[0, c.wall[0]], [1, c.wall[1]]], 0, 72) + glow(`${u}g`, [[0, c.air, 0.9], [0.45, c.air, 0.5], [1, c.air, 0]]) + '</defs>' +
    rect(0, 0, 160, 72, url('a')) + oval(80, 34, 104, 62, url('g')) + `<g ${ROUND}>${onWall('b', 40, 0.6, 6)}` +
    `<path d="${many(6, r => `M0 ${2 + r * 13}H160` + many(5, i => `M${i * 38 + (r % 2) * 19 - 8} ${2 + r * 13}v13`))}" stroke="#000" stroke-width="1.600" stroke-opacity=".4"/>` +
    lit('b', 4, 17, 5) + (mode === 'work' ? dark('m', 7.4) : '') + lit('m', mode === 'work' ? 7 : 4.6, 17, 5) + '</g>'
}

export const neon = skin({ look: NEON, font: ['din400', 'din700'], scene, thumb, place: p => ({ x: p.isSmall ? 114 : p.w < 700 ? 152 : 176, drop: 6 }) })

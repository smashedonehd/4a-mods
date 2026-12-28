// 9: the board of lamps over a platform. While the work goes on, a dot runs through the step that is being done and the arrows in the corner
// light up one after another
import { flat, many, skin, u } from '../base.mjs'
import { esc, f1, figuresOf, glow, isLongAsk, keepMinutes, wordsOf } from '../kit.mjs'
import { fold, pick, THIN } from './flaps.mjs'

// a, b: the dark board; unlit, lit, core, mid: a lamp that is off, on, its heart, half lit; base: the light between lit lamps
const LOOK = {
  work: { a: '#11151b', b: '#06080b', unlit: '#1d232b', lit: '#cfe6ff', core: '#fff', mid: '#a9c6e6', faint: '#3d5570', base: '#566a80', ink: '#f2f8ff', soft: '#b4cdea', name: '#b4cdea', value: '#f2f8ff', hot: '#d11f28', hotInk: '#fff', dark: '#0b0e12', edge: '#e4ebf5', bulb: '#fff', halo: '#cfe6ff' },
  ask: { a: '#2b1d06', b: '#1a1103', unlit: '#33240a', lit: '#ffb31f', core: '#fff3c0', mid: '#c98a1a', base: '#ea9d12', ink: '#1f1402', soft: '#3f2a03', name: '#3f2a03', value: '#1f1402', hot: '#b3101a', hotInk: '#fff', dark: '#1a1103', edge: '#ffe08a', bulb: '#fff8dc', halo: '#ffe9a0' },
  alert: { a: '#2a0407', b: '#1a0204', unlit: '#36090c', lit: '#ff3d3a', core: '#ffc0b4', mid: '#b8383a', base: '#d01c23', ink: '#1c0204', soft: '#2c0306', name: '#2c0306', value: '#1c0204', hot: '#fff', hotInk: '#8f0c14', dark: '#1a0204', edge: '#ffe9e7', bulb: '#fff', halo: '#ffc0b4' },
  done: { a: '#032315', b: '#02150c', unlit: '#07301e', lit: '#35dd88', core: '#e2fff0', mid: '#1f9a60', base: '#17a865', ink: '#021a0e', soft: '#04331d', name: '#04331d', value: '#021a0e', hot: '#fff', hotInk: '#a90d16', dark: '#02150c', edge: '#dff5ea', bulb: '#fff', halo: '#c8ffe2' },
}

// ---- The letters of dots, my own drawing: L 11 high with strokes of two dots, M 7 high, S 5 high. width:rows, a row is a hex number
const glyphs = t => Object.fromEntries(Object.entries(t).map(([k, v]) => { const [wide, rows] = v.split(':'); return [k, { w: +wide, rows: rows.split(',').map(r => parseInt(r, 16)) }] }))
const DOTS = {
  L: glyphs({
    '0': '7:3e,7f,63,63,6b,6b,6b,63,63,7f,3e', '1': '4:3,7,f,3,3,3,3,3,3,3,3', '2': '7:3e,7f,63,3,7,e,1c,38,70,7f,7f', '3': '7:3e,7f,63,3,1e,1e,3,3,63,7f,3e', '4': '7:6,e,1e,36,66,66,7f,7f,6,6,6',
    '5': '7:7f,7f,60,60,7e,7f,3,3,63,7f,3e', '6': '7:3e,7f,63,60,7e,7f,63,63,63,7f,3e', '7': '7:7f,7f,3,6,6,c,c,18,18,18,18', '8': '7:3e,7f,63,63,3e,3e,63,63,63,7f,3e', '9': '7:3e,7f,63,63,63,7f,3f,3,63,7f,3e',
    A: '7:1c,3e,63,63,63,7f,7f,63,63,63,63', B: '7:7e,7f,63,63,7e,7e,63,63,63,7f,7e', C: '7:3e,7f,63,60,60,60,60,60,63,7f,3e', D: '7:7e,7f,63,63,63,63,63,63,63,7f,7e', E: '6:3f,3f,30,30,3e,3e,30,30,30,3f,3f',
    F: '6:3f,3f,30,30,3e,3e,30,30,30,30,30', G: '7:3e,7f,63,60,60,67,67,63,63,7f,3e', H: '7:63,63,63,63,7f,7f,63,63,63,63,63', I: '2:3,3,3,3,3,3,3,3,3,3,3', J: '6:3,3,3,3,3,3,3,3,33,3f,1e', K: '7:63,67,6e,7c,78,78,7c,6e,67,63,63',
    L: '6:30,30,30,30,30,30,30,30,30,3f,3f', M: '9:183,1c7,1ef,1ff,1bb,193,183,183,183,183,183', N: '8:c3,e3,e3,f3,db,db,cf,c7,c7,c3,c3', O: '7:3e,7f,63,63,63,63,63,63,63,7f,3e', P: '7:7e,7f,63,63,63,7f,7e,60,60,60,60',
    Q: '7:3e,7f,63,63,63,63,63,6b,6f,7e,3b', R: '7:7e,7f,63,63,63,7f,7e,6c,6e,67,63', S: '7:3e,7f,63,60,7e,3f,3,3,63,7f,3e', T: '6:3f,3f,c,c,c,c,c,c,c,c,c', U: '7:63,63,63,63,63,63,63,63,63,7f,3e',
    V: '7:63,63,63,63,36,36,36,36,1c,1c,8', W: '9:183,183,183,183,183,193,1bb,1ff,1ef,1c7,183', X: '7:63,63,36,36,1c,1c,1c,36,36,63,63', Y: '8:c3,c3,c3,66,7e,3c,18,18,18,18,18', Z: '7:7f,7f,3,6,6,c,18,30,60,7f,7f',
    ' ': '3:0,0,0,0,0,0,0,0,0,0,0', '-': '5:0,0,0,0,0,1f,1f,0,0,0,0', '/': '7:3,3,6,6,c,c,18,30,30,60,60', '%': '8:63,f3,f6,66,c,18,30,66,6f,cf,c6', ',': '2:0,0,0,0,0,0,0,0,3,3,2', '.': '2:0,0,0,0,0,0,0,0,0,3,3',
    ':': '2:0,0,0,3,3,0,0,0,3,3,0', '!': '2:3,3,3,3,3,3,3,3,0,3,3', '?': '7:3e,7f,63,3,7,e,18,18,0,18,18', "'": '2:3,3,2,0,0,0,0,0,0,0,0', '(': '3:3,6,6,6,6,6,6,6,6,6,3', ')': '3:6,3,3,3,3,3,3,3,3,3,6',
    '+': '6:0,0,0,c,c,3f,3f,c,c,0,0', '_': '6:0,0,0,0,0,0,0,0,0,3f,3f', '#': '8:66,66,ff,ff,66,66,66,ff,ff,66,66', '=': '6:0,0,0,3f,3f,0,0,3f,3f,0,0', '>': '6:0,30,38,1c,e,7,e,1c,38,30,0', '<': '6:0,3,7,e,1c,38,1c,e,7,3,0', '&': '7:38,6c,6c,38,38,7d,6f,66,66,7f,3b', '…': '8:0,0,0,0,0,0,0,0,0,db,db',
  }),
  M: glyphs({
    A: '5:e,11,11,1f,11,11,11', B: '5:1e,11,11,1e,11,11,1e', C: '5:e,11,10,10,10,11,e', D: '5:1e,11,11,11,11,11,1e', E: '5:1f,10,10,1e,10,10,1f', F: '5:1f,10,10,1e,10,10,10', G: '5:e,11,10,17,11,11,f', H: '5:11,11,11,1f,11,11,11', I: '3:7,2,2,2,2,2,7',
    J: '5:7,2,2,2,2,12,c', K: '5:11,12,14,18,14,12,11', L: '5:10,10,10,10,10,10,1f', M: '5:11,1b,15,15,11,11,11', N: '5:11,19,15,13,11,11,11', O: '5:e,11,11,11,11,11,e', P: '5:1e,11,11,1e,10,10,10', Q: '5:e,11,11,11,15,12,d', R: '5:1e,11,11,1e,14,12,11',
    S: '5:f,10,10,e,1,1,1e', T: '5:1f,4,4,4,4,4,4', U: '5:11,11,11,11,11,11,e', V: '5:11,11,11,a,a,a,4', W: '5:11,11,11,15,15,1b,11', X: '5:11,11,a,4,a,11,11', Y: '5:11,11,a,4,4,4,4', Z: '5:1f,1,2,4,8,10,1f',
    0: '5:e,11,13,15,19,11,e', 1: '3:2,6,2,2,2,2,7', 2: '5:e,11,1,6,8,10,1f', 3: '5:1e,1,1,e,1,1,1e', 4: '5:2,6,a,12,1f,2,2', 5: '5:1f,10,1e,1,1,11,e', 6: '5:6,8,10,1e,11,11,e', 7: '5:1f,1,2,4,8,8,8', 8: '5:e,11,11,e,11,11,e', 9: '5:e,11,11,f,1,2,c',
    '/': '5:1,1,2,4,8,10,10', '%': '5:18,19,2,4,8,13,3', ',': '2:0,0,0,0,3,1,2', '.': '2:0,0,0,0,0,3,3', ':': '2:0,3,3,0,3,3,0', '-': '4:0,0,0,f,0,0,0', '+': '5:0,4,4,1f,4,4,0', '?': '5:e,11,1,2,4,0,4', '!': '1:1,1,1,1,1,0,1', "'": '2:1,1,2,0,0,0,0', '(': '3:1,2,4,4,4,2,1', ')': '3:4,2,1,1,1,2,4', ' ': '3:0,0,0,0,0,0,0', [THIN]: '1:0,0,0,0,0,0,0', '…': '5:0,0,0,0,0,0,15', _: '5:0,0,0,0,0,0,1f', '#': '5:a,a,1f,a,1f,a,a', '=': '4:0,0,f,0,f,0,0', '>': '4:8,4,2,1,2,4,8', '›': '4:8,4,2,1,2,4,8', '<': '4:1,2,4,8,4,2,1', '&': '5:c,12,14,8,15,12,d',
  }),
  S: glyphs({
    '0': '3:7,5,5,5,7', '1': '2:1,3,1,1,1', '2': '3:7,1,7,4,7', '3': '3:7,1,3,1,7', '4': '3:5,5,7,1,1', '5': '3:7,4,7,1,7', '6': '3:7,4,7,5,7', '7': '3:7,1,2,2,2', '8': '3:7,5,7,5,7', '9': '3:7,5,7,1,7', A: '4:6,9,f,9,9',
    B: '4:e,9,e,9,e', C: '4:7,8,8,8,7', D: '4:e,9,9,9,e', E: '3:7,4,6,4,7', F: '3:7,4,6,4,4', G: '4:7,8,b,9,7', H: '4:9,9,f,9,9', I: '1:1,1,1,1,1', J: '4:1,1,1,9,6', K: '4:9,a,c,a,9', L: '3:4,4,4,4,7', M: '5:11,1b,15,11,11',
    N: '4:9,d,b,9,9', O: '4:6,9,9,9,6', P: '4:e,9,e,8,8', Q: '4:6,9,9,6,1', R: '4:e,9,e,a,9', S: '4:7,8,6,1,e', T: '3:7,2,2,2,2', U: '4:9,9,9,9,6', V: '3:5,5,5,5,2', W: '5:11,11,15,1b,11', X: '4:9,9,6,9,9', Y: '3:5,5,2,2,2',
    Z: '4:f,1,6,8,f', ' ': '2:0,0,0,0,0', '/': '3:1,1,2,4,4', '%': '3:5,1,2,4,5', ',': '1:0,0,0,1,1', '.': '1:0,0,0,0,1', ':': '1:0,1,0,1,0', '-': '3:0,0,7,0,0', '…': '5:0,0,0,0,15', "'": '1:1,1,0,0,0', '?': '3:7,1,3,0,2',
    '!': '1:1,1,1,0,1', '(': '2:1,2,2,2,1', ')': '2:2,1,1,1,2', '+': '3:0,2,7,2,0', '›': '3:4,2,1,2,4',
  }),
}
// Acute, caron, ring, two dots; the first row stands three above the letter
const MARKS = {
  L: { '\u0301': [3, [3, 6]], '\u030c': [5, [27, 14]], '\u030a': [4, [6, 9, 6]], '\u0308': [5, [27, 27]] },
  M: { '\u0301': [3, [1, 2]], '\u030c': [3, [5, 2]], '\u030a': [3, [2, 5, 2]], '\u0308': [3, [5]] },
  S: { '\u0301': [2, [1, 2]], '\u030c': [3, [5, 2]], '\u030a': [3, [2, 5, 2]], '\u0308': [3, [5]] },
}
const PLAIN = { '–': '-', '—': '-', '’': "'", '‘': "'", '„': "'", '“': "'", '”': "'", '"': "'", '`': "'" }
const lettersOf = (font, t) => [...t.toUpperCase().replace(/\u00a0/g, ' ')].map(l => { const [base, mark] = (PLAIN[l] ?? l).normalize('NFD'); return [DOTS[font][base] ?? DOTS[font]['?'], MARKS[font][mark]] })
const wideOf = (font, t, k = 1) => lettersOf(font, t).reduce((a, [g]) => a + (g.w + 1) * k, -k)

// ---- The lamps. Everything is counted in lamps of P px from the left margin; drawn larger, the group is
const P = 3
const box = (x, y, a, b) => (a > 0 ? `M${x * P} ${y * P}h${a * P}v${b * P}h${-a * P}z` : '')
// The lamps of `rows`, `wide` bits each, as squares, each row in runs
const bits = (rows, wide, x, y, k = 1) => rows.map((r, i) => {
  let d = ''
  for (let j = 0; j < wide; j++) {
    let run = 0
    while (j + run < wide && r & (1 << (wide - 1 - j - run))) run++
    d += box(x + j * k, y + i * k, run * k, k)
    j += run
  }
  return d
}).join('')
const put = (font, t, x, y, k = 1) => {
  let to = x
  return lettersOf(font, t).map(([g, mark]) => {
    const d = bits(g.rows, g.w, to, y, k) + (mark ? bits(mark[1], mark[0], to + Math.floor((g.w - mark[0]) / 2) * k, y - 3 * k, k) : '')
    to += (g.w + 1) * k
    return d
  }).join('')
}
// One lamp and what is between them: a bright core, the colour round it, softer at the rim
const tile = (id, color, core, back) => glow(`${u}${id}c`, [[0, core], [0.35, core], [0.7, color], [1, color, 0.45]]) + `<pattern id="${u}${id}" width="${P}" height="${P}" patternUnits="userSpaceOnUse">${back ? `<rect width="${P}" height="${P}" fill="${back}"/>` : ''}<circle cx="1.500" cy="1.500" r="1.450" fill="url(#${u}${id}c)"/></pattern>`
// x off, o on, m half, n faint, w white, h red, t the warm light of his turn; v off without a ground of its own, for the board at work
const tileOf = (c, id) => ({
  x: () => tile('x', c.unlit, c.unlit, c.b), v: () => tile('v', c.unlit, c.unlit), o: () => tile('o', c.lit, c.core, c.base), m: () => tile('m', c.mid, c.mid, c.b), n: () => tile('n', c.faint ?? c.mid, c.faint ?? c.mid, c.b),
  w: () => tile('w', '#fff', '#fff', '#cfd3d8'), h: () => tile('h', '#ff2f36', '#ff8a80', '#8f0c14'), t: () => tile('t', '#ffc21a', '#ffe58a', '#e0a80c'),
})[id]()
const on = (d, id) => (d ? `<path d="${d}" fill="url(#${u}${id})"/>` : '')

// ---- The signs, 17 x 17 lamps, as over the lanes of a motorway
const SIGN = 17
const plot = is => bits(Array.from({ length: SIGN }, (_, y) => Array.from({ length: SIGN }, (_, x) => +is(x, y)).reduce((a, b) => a * 2 + b, 0)), SIGN, 0, 0)
const SIGNS = {
  ask: plot((x, y) => (y < 8 ? Math.abs(x - 8) < 3 : Math.abs(x - 8) <= 16 - y)),
  alert: plot((x, y) => Math.abs(x - 8) < 3 && (y < 11 || y > 12)),
  done: plot((x, y) => { const d = y - (x < 6 ? 8 + x : 18 - x); return d >= 0 && d < 4 }),
}
const CHEVRONS = [0, 1, 2].map(j => plot((x, y) => { const d = x - 5 * j - 5 + Math.abs(y - 8); return Math.abs(y - 8) < 6 && d >= 0 && d < 2 }))
// At work the arrows light up one after another; the first one never goes out, so that the sign is always there
const signOf = p => p.mode !== 'work' ? on(SIGNS[p.mode], 'x')
  : CHEVRONS.map((d, j) => j ? on(d, 'n') + `<g ${p.move(`c${j}`, 2, 4, k => `opacity:${k < 1 && k * 4 >= j ? 1 : 0}`)}>${on(d, 'o')}</g>` : on(d, 'o')).join('')

const scene = p => {
  const { s, w, mode, c, low, face, isSmall, edge: X, high, n, done, now, move, url } = p
  const isLit = mode !== 'work' // all lamps on, the letters are dark
  const isMain = face === 'main' && !low
  const floor = low ? 63 : isMain ? 177 : 123
  const need = new Set(isLit ? ['x', 'o'] : ['v', 'o', 'm', 'n'])
  const left = low ? 10 : X
  const field = (x, y, wide, tall) => `<rect x="${x}" y="${y}" width="${wide}" height="${tall}" fill="url(#${u}${isLit ? 'o' : 'v'})"/>`
  // Behind small letters the lamps are dimmed, so that they do not look like a part of them
  const calm = isLit && !isMain ? p.words.left - 14 : 0
  const shown = (inside, over = '') => ({
    defs: (calm ? `<linearGradient id="${u}q" gradientUnits="userSpaceOnUse" x1="${calm - 20}" x2="${calm + 40}"><stop stop-color="${c.lit}" stop-opacity="0"/><stop offset="1" stop-color="${c.lit}" stop-opacity=".55"/></linearGradient>` : '') + [...need].map(id => tileOf(c, id)).join('') + (isLit ? glow(`${u}y`, [[0, '#fff', 0.3], [0.7, '#fff', 0], [0.71, '#000', 0], [1, '#000', 0.12]], 'cx=".5" cy=".4" r=".7"') : '') + flat(`${u}a`, [[0, c.a], [1, c.b]], 0, floor) + `<linearGradient id="${u}g" x2=".6" y2="1"><stop stop-color="#fff" stop-opacity=".09"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
    svg: (isLit ? '' : `<rect width="${w}" height="${floor}" fill="${url('a')}"/>`) + `<g transform="translate(${left} 0)">${field(-left, 0, w, floor)}</g>` + (isLit ? `<rect width="${w}" height="${floor}" fill="${url('y')}"/>` : '') + (calm ? `<rect x="${calm - 20}" width="${w - calm + 20}" height="${floor}" fill="${url('q')}"/>` : '') + `<path d="M0 0H${f1(w * 0.46)}L${f1(w * 0.3)} ${floor}H0Z" fill="${url('g')}"/><path d="M0 .5H${w}" stroke="#fff" stroke-opacity=".22"/>` +
      `<rect y="${floor}" width="${w}" height="${high - floor}" fill="${c.dark}"/><path d="M0 ${floor + 0.5}H${face === 'ask' ? p.words.left - 12 : w}" stroke="${c.edge}" stroke-opacity=".28"/>` + `<g transform="translate(${left} 0)">${inside}</g>` + over,
  })
  if (low) return { emblem: [7, 3, 57, 57], ...shown(`<g transform="translate(0 6)">${signOf(p)}</g>`) }
  if (!isMain) {
    // A module of its own with larger lamps
    const [x, y, size] = isSmall ? [14, 29, 86] : [w < 700 ? 26 : 33, 9, 105], edge = SIGN + 2
    return { emblem: [x, y, size, size], ...shown('', `<rect x="${x - 3}" y="${y - 3}" width="${size + 6}" height="${size + 6}" rx="5" fill="${c.dark}"/><path d="M${x} ${y + size + 2.5}h${size}" stroke="#fff" stroke-opacity=".25"/>${isLit ? '' : `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${url('a')}"/>`}<g transform="translate(${x} ${y}) scale(${(size / edge / P).toFixed(4)})">${field(0, 0, edge * P, edge * P)}<g transform="translate(${P} ${P})">${signOf(p)}</g></g>`) }
  }

  const cols = Math.floor((w - 2 * X) / P)
  // The words: [font, text, row, size, first dot]. An accent needs three rows over its letter and an empty one over that.
  // His turn and "all done" twice as large, a step or a trouble in up to two lines
  const { label, head, sub } = wordsOf(s)
  const lay = (t, font, max, room = cols) => fold(t, room, l => wideOf(font, l), max)
  const isMarked = (font, t) => lettersOf(font, t).some(([, mark]) => mark)
  // The largest of the fonts in which the sentence stands whole: [font, most lines]
  const whole = (t, ...tries) => {
    const got = tries.map(([font, max]) => ({ font, max, lines: lay(t, font, max) })), last = got.at(-1)
    return got.find(g => g.lines.join(' ').length >= t.length) ?? { ...last, lines: keepMinutes(t, q => lay(q, last.font, last.max)) ?? last.lines }
  }
  const down = ({ font, lines }, y, step) => lines.map((l, i) => [font, l, y + i * step])
  let plate // "Your turn" over a long question: dark lamps, lit letters
  const says = () => {
    if (mode === 'ask' || mode === 'done') {
      const [top, under] = mode === 'ask' ? [label, head] : [head, sub]
      // `top` on a plate in front of the first line, when the question then stands whole
      const before = (font, max, y, step) => {
        const run = `${top.replace(' ', '\u00a0')} ${under}`
        const lines = fold(run, cols - 3, l => wideOf(font, l), max)
        if (lines.join(' ').length < run.length) return
        plate = [font, top, y]
        return [[font, lines[0].slice(top.length + 1), y, 1, wideOf(font, top) + 7], ...down({ font, lines: lines.slice(1) }, y + step, step)]
      }
      const got = whole(under, ['M', 2], ['S', 3])
      const isAll = got.lines.join(' ').length >= under.length
      if (mode === 'ask' && isLongAsk(s)) {
        const first = before('M', 2, 8, 15) ?? before('M', 3, 4, 12)
        if (first) return first
        if (isAll) { plate = ['S', top, 2]; return down(got, 12, got.font === 'M' ? 12 : 9) }
      }
      if (!isAll) { const small = before('S', 4, 4, 10); if (small) return small }
      if (got.font === 'M' && got.lines.length < 2 && wideOf('L', top, 2) <= cols) return [['L', top, 3, 2], ['M', got.lines[0], isMarked('M', under) ? 29 : 28]]
      if (got.lines.length > 2) return [['L', top, 1], ...down(got, 16, 9)]
      return [['L', top, 2], ...down(got, 17, got.font === 'M' ? 11 : 10)]
    }
    const lines = lay(head, 'L', 2)
    // Under the pointer the tag of his turn gets an arrow at its end
    const small = ['S', lay(label, 'S', 1, cols - (s.ask ? 8 : 0))[0]]
    if (mode === 'work') {
      if (wideOf('L', head, 2) <= cols) return [[...small, 3], ['L', head, 13, 2]]
      return lines.length > 1 ? [['L', lines[0], 7], ['L', lines[1], 23]] : [[...small, 4], ['L', lines[0], 17]]
    }
    // An accent in the warm tag makes it two rows higher
    const more = s.ask && isMarked('S', small[1]) ? 2 : 0
    if (lines.length > 1) {
      const got = whole(head, ['L', 2], s.ask ? ['S', 3] : ['M', 3])
      const step = got.font === 'S' ? 9 : got.font === 'M' ? 11 : isMarked('L', lines[1]) ? 15 : 13
      if (s.ask) return [[...small, 3 + more], ...down(got, 14 + more, step)]
      return [...down(got, 4, step), ['S', lay(sub, 'S', 1)[0], 4 + (got.lines.length - 1) * step + DOTS[got.font].A.rows.length + 2]]
    }
    const y = more && isMarked('L', head) ? 15 : 13
    return wideOf('M', sub) <= cols ? [[...small, 3 + more], ['L', lines[0], y], ['M', sub, 28]] : [[...small, 3 + more], ['L', lines[0], 11 + more], ...lay(sub, 'S', 2).map((l, i) => ['S', l, 25 + more + i * 7])]
  }
  const lines = says(), last = Math.max(...lines.map(([font, , y, k = 1]) => y + DOTS[font].A.rows.length * k - 1))
  // Letters on the board: dark lamps in the lit field, or lit ones with a halo
  const ink = (d, isSoft) => isLit ? on(d, 'x') : isSoft ? on(d, 'm') : `<path d="${d}" stroke="${c.lit}" stroke-width="5" stroke-opacity=".13" stroke-linejoin="round" fill="none"/>` + on(d, 'o')
  // A trouble that also waits for him: the kit's warm tag, in lamps: [text, row, first row of the tag, its height]
  const tagged = mode === 'alert' && s.ask && lines.shift(), up = tagged && isMarked('S', tagged[1]) ? 4 : 1
  const tag = tagged && [tagged[1], tagged[2], tagged[2] - up, up + 6]
  if (tag) need.add('t')
  const told = [plate?.[1], tag?.[0], ...lines.map(l => l[1])].filter(Boolean).join(' ')
  const words = {
    left: X, end: X + cols * P, y: 2, h: 109,
    svg: `<g role="img" aria-label="${esc(told)}" transform="translate(${X} 0)">` + (tag ? on(box(-2, tag[2], wideOf('S', tag[0]) + 4, tag[3]), 't') + on(put('S', tag[0], 0, tag[1]), 'x') : '') +
      (plate ? on(box(-2, plate[2] - 1, wideOf(plate[0], plate[1]) + 4, DOTS[plate[0]].A.rows.length + 2), 'x') + on(put(plate[0], plate[1], 0, plate[2]), 'o') : '') +
      lines.map(([font, t, y, k = 1, x = 0]) => ink(put(font, t, x, y, k), font === 'S')).join('') + '</g>',
  }

  // The steps: one bar each, two lamps high; at work a light with a tail runs through the one that is being done. Words that need its room
  // come first, the tasks still say the number
  const between = n > 12 ? 1 : 2, ROW = 37
  const edge = i => Math.round((i * (cols + between)) / n)
  let full = '', rest = '', bar
  for (let i = 0; i < n && last < ROW - 1; i++) {
    const [a, b] = [edge(i), edge(i + 1) - between]
    if (i < done) full += box(a, ROW, b - a, 2)
    else rest += box(a, ROW, b - a, 2)
    if (i === now) bar = [a, b - a]
  }
  if (isLit && rest) need.add('m')
  const TAIL = 7
  let run = ''
  if (bar) {
    // One lamp at each beat, two where the way is long
    const pace = bar[1] > 60 ? 2 : 1, beats = Math.ceil((bar[1] + TAIL) / pace)
    if (isLit) need.add('w')
    run = `<clipPath id="${u}k"><path d="${box(bar[0], ROW, bar[1], 2)}"/></clipPath><g clip-path="${url('k')}"><g ${move('r', beats / 8, 1, k => `transform:translateX(${k * beats * pace * P}px)`)}>${[0.25, 0.5, 0.75, 1].map((a, i) => `<path d="${box(bar[0] - TAIL + (i < 3 ? i : 3), ROW, i < 3 ? 1 : TAIL - 3, 2)}" fill="url(#${u}${isLit ? 'w' : 'o'})" opacity="${a}"/>`).join('')}</g></g>`
  }

  // The figures: the tasks larger with their name beside them, the others under their names. Where they would not all fit, the tasks stand like
  // the others and a warning has its name in two lines, the value beside the second; three
  // warnings in the narrow form have three small lines each. In the corner the sign that opens More
  const cut = i => [i.name.slice(0, i.name.lastIndexOf(' ')), i.name.slice(i.name.lastIndexOf(' ') + 1)]
  const under = i => Math.max(wideOf('S', i.name), wideOf('M', i.value)) + (i.isHot ? 4 : 0)
  const usual = i => i.key === 'plan' ? wideOf('L', i.value) + 3 + wideOf('S', i.name) : under(i)
  const close = i => i.isHot ? Math.max(wideOf('S', cut(i)[0]), wideOf('S', cut(i)[1]) + 4 + wideOf('M', i.value)) + 4 : under(i)
  const thin = i => { const at = i.name.indexOf(' '); return [i.name.slice(0, at), i.name.slice(at + 1), i.value.replace(THIN, ' ')] }
  const tight = i => i.isHot ? Math.max(...thin(i).map(t => wideOf('S', t))) + 4 : under(i)
  const least = isSmall ? 5 : 7, room = cols - SIGN - 8
  // What a form of the row holds: the warnings first, then the figures of `keys`; the cache counts least, or it would take turns with the handoff
  // from one width to the next
  const held = (size, keys) => pick(s, room, size, least).reduce((a, i) => a + (i.isHot ? 9 : keys.includes(i.key) * (i.key === 'cache' ? 0.5 : 1)), 0)
  let isTight = held(close, ['plan']) < held(tight, ['plan']), isClose = isTight || held(usual, ['plan', 'agents', 'cache', 'context']) < held(close, ['plan', 'agents', 'cache', 'context'])
  let size = isTight ? tight : isClose ? close : usual
  // Three warnings with long names stand closer, and nearer to the sign: none may drop out
  const loud = list => list.filter(i => i.isHot).length
  let long = room, list = pick(s, long, size, least)
  if (loud(list) < loud(figuresOf(s))) {
    isTight = isClose = true
    ;[size, long] = [tight, room + 4]
    list = pick(s, long, size, 3)
  }
  const gap = Math.min(20, Math.floor((long - list.reduce((a, i) => a + size(i), 0)) / Math.max(1, list.length - 1)))
  const [NAME, VALUE, TOP, TALL] = [42, 49, 40, isTight ? 19 : 17]
  // On a red or green board a trouble is a white patch with dark letters, else a red one with white letters
  const [patch, onPatch] = mode === 'alert' || mode === 'done' ? ['w', 'x'] : ['h', 'w']
  // Under the pointer a thing is shown inverted, as such boards do it
  const invert = (back, fore, area, letters) => ({ defs: tileOf(c, back) + tileOf(c, fore), body: `<g transform="translate(${X} 0)">${on(area, back)}${on(letters, fore)}</g>` })
  let to = 0
  const things = list.map(i => {
    const x = to, wide = size(i), at = x + (i.isHot ? 2 : 0), [s1, s2] = cut(i), nw = wideOf('S', i.name), vw = wideOf('M', i.value)
    const isBig = i.key === 'plan' && !isClose, isCut = isClose && i.isHot
    const name = isTight && i.isHot ? put('S', thin(i)[0], at, 41) + put('S', thin(i)[1], at, 47) : isCut ? put('S', s1, at, NAME) + put('S', s2, at, 51) : isBig ? put('S', i.name, x + wideOf('L', i.value) + 3, 51) : put('S', i.name, at, NAME)
    const value = isTight && i.isHot ? put('S', thin(i)[2], at, 53) : isCut ? put('M', i.value, at + wideOf('S', s2) + 4, VALUE) : isBig ? put('L', i.value, x, 45) : put('M', i.value, at, VALUE)
    if (i.isHot) { need.add(patch); need.add(onPatch) }
    to += wide + gap
    // The arrow stands where the thing leaves room for it: beside the shorter one of its two lines
    const [ax, ay] = isBig ? [x + wideOf('L', i.value) + 3, 44] : isCut ? [at + wide - 7, isTight ? 53 : NAME] : nw < vw ? [at + nw + 2, NAME] : [at + vw + 2, VALUE + 1]
    const all = name + value + put('S', '›', ax, ay), from = i.isHot ? x : x - 2, area = box(from, TOP, Math.max(wide + (i.isHot ? 0 : 4), ax + 4 - from), TALL)
    return {
      key: i.key, left: X + x * P, width: wide * P, y: 117, h: 56,
      svg: `<g role="img" aria-label="${esc(`${i.name} ${i.value.replace(THIN, ' ')}`)}" transform="translate(${X} 0)">${i.isHot ? on(box(x, TOP, wide, TALL), patch) + on(name + value, onPatch) : ink(name, true) + ink(value)}</g>`,
      light: () => i.isHot ? invert(...(onPatch === 'x' ? ['x', 'w'] : ['w', 'x']), area, all) : invert(...(isLit ? ['x', 'o'] : ['o', 'x']), area, all),
    }
  })

  // The light on a question: "Your turn" inverted, or an edge round the warm tag, and an arrow behind the last word where there is room
  const ask = () => {
    if (tag) { const wide = wideOf('S', tag[0]); return { defs: tileOf(c, 't') + tileOf(c, 'x') + tileOf(c, 'w'), body: `<g transform="translate(${X} 0)">${on(box(wide + 2, tag[2], 6, tag[3]), 't')}${on(put('S', '›', wide + 3, tag[1]), 'x')}${on(box(-3, tag[2] - 1, wide + 12, 1) + box(-3, tag[2] + tag[3], wide + 12, 1) + box(-3, tag[2], 1, tag[3]) + box(wide + 8, tag[2], 1, tag[3]), 'w')}</g>` } }
    const [font, t, y, k = 1] = plate ?? lines[0], tall = DOTS[font].A.rows.length * k, [f, end, ly, , lx = 0] = lines.at(-1)
    const got = invert(...(plate ? ['w', 'x'] : ['x', 'o']), box(-2, y - k, wideOf(font, t, k) + 4, tall + 2 * k), put(font, t, 0, y, k)), x = lx + wideOf(f, end) + 4
    return x + 4 > cols ? got : { ...got, body: got.body.replace('</g>', `${on(put(f, '›', x, ly), 'x')}</g>`) }
  }
  const more = () => invert(...(isLit ? ['x', 'o'] : ['o', 'x']), box(cols - 20, TOP, 23, TALL), put('S', 'More', cols - 18, NAME) + put('M', '›', cols - 10, VALUE))

  return {
    emblem: [X + (cols - SIGN) * P - 4, 117, SIGN * P + 8, 56], words, things, lights: { wheel: more, ...(s.ask && { ask }) },
    ...shown(ink(full) + (rest && on(rest, isLit ? 'm' : 'n')) + run + `<g transform="translate(${(cols - SIGN) * P} ${TOP * P})">${signOf(p)}</g>`),
  }
}

// The sign as large as it goes; at work a row of arrows, as many lit as steps are done
const thumb = p => {
  const { mode, c, n, done } = p, isLit = mode !== 'work', q = 4 / P
  const arrows = j => many(15, y => box(7 * j + 8 - Math.abs(y - 7), y + 1, 3, 1))
  return `<defs>${['x', 'o', 'n'].map(id => tileOf(c, id)).join('')}${glow(`${u}y`, [[0, '#fff', 0.34], [0.7, '#fff', 0], [1, '#000', 0.22]], 'cx=".5" cy=".4" r=".75"')}</defs><g transform="scale(${q.toFixed(4)})"><rect width="120" height="54" fill="url(#${u}${isLit ? 'o' : 'x'})"/></g><rect width="160" height="72" fill="url(#${u}y)"${isLit ? '' : ' opacity=".25"'}/><g transform="scale(${q.toFixed(4)})">` +
    (isLit ? `<g transform="translate(${11.5 * P} ${P / 2})">${on(SIGNS[mode], 'x')}</g>` : [0, 1, 2, 3, 4].map(j => on(arrows(j), j < Math.max(1, n ? Math.floor((done / n) * 5) : 3) ? 'o' : 'n')).join('')) + '</g>'
}

export const board = skin({ look: LOOK, scene, thumb })

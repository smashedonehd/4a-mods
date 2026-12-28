// 5: the split-flap board of a station. While the work goes on, the blank flaps at the end of the first row and the one in the corner turn
// through a few letters, as if the next line were on its way
import { flat, many, rect, skin, u } from '../base.mjs'
import { chatsOf, css, esc, f1, figuresOf, fit, glow, grad, isLongAsk, text, widthOf, wordsOf } from '../kit.mjs'

// Upper half from t1 to t2, lower half from b1 to b2, letters, the light on the upper edge
const FLAP = {
  dark: ['#4a4d54', '#33363c', '#26282d', '#33363c', '#fdfaf1', 0.3],
  yellow: ['#ffe04a', '#ffcd1c', '#eab000', '#fbc417', '#17130a', 0.75],
  red: ['#ec3a41', '#d11f28', '#ad1019', '#c71b25', '#fff', 0.4],
  green: ['#1fa76c', '#0d8a55', '#056b3f', '#0a7f4e', '#fff', 0.4],
  ivory: ['#fdf9ec', '#efe9d8', '#d5cfbd', '#ebe5d4', '#17160f', 0.9],
}
// a, b: the frame; print: what is printed on it. The other faces stand on one wide flap (`ground`)
const LOOK = {
  work: { flap: 'dark', a: '#303339', b: '#141518', print: '#d5d9df', ground: ['#4a4d54', '#33363c', '#26282d'], ink: '#fdfaf1', soft: '#d5d9df', name: '#d5d9df', value: '#fdfaf1', hot: '#d11f28', hotInk: '#fff', dark: '#0e0f11', edge: '#e4ebf5', bulb: '#fff', halo: '#c3cad6' },
  ask: { flap: 'yellow', a: '#5b4a1d', b: '#221a07', print: '#ffeaa6', ground: ['#ffe04a', '#ffcd1c', '#f2b908'], ink: '#17130a', soft: '#4a3a02', name: '#ffeaa6', value: '#fdfaf1', hot: '#c1121c', hotInk: '#fff', dark: '#171204', edge: '#ffe08a', bulb: '#fffbe0', halo: '#ffe98f' },
  alert: { flap: 'red', a: '#54191d', b: '#210709', print: '#ffe0de', ground: ['#e0323a', '#cf1f28', '#ad1019'], ink: '#fff', soft: '#ffeceb', name: '#ffe0de', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#170506', edge: '#ffe9e7', bulb: '#ffd9d4', halo: '#ff8a80' },
  done: { flap: 'green', a: '#1c4a35', b: '#081d13', print: '#d6f5e5', ground: ['#1b9c65', '#0b8351', '#056b3f'], ink: '#fff', soft: '#e0f5ea', name: '#d6f5e5', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#05140d', edge: '#dff5ea', bulb: '#e6fff2', halo: '#7fe0b4' },
}

// ---- What the two boards share: they measure their letters in cells and in dots, not in ems
// Lines at most `room` wide by the measure `size`, at most `max`, about equally long; the rest is cut after a whole word
export const fold = (words, room, size, max) => {
  const all = words.replace(/(^| )(\p{L}) (?=\S)/gu, '$1$2\u00a0').replace(/(^|\s)(\d+) (?=\p{L})/gu, '$1$2\u00a0').split(' ')
  const into = most => all.reduce((lines, word) => {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    return !lines.at(-1) || size(next) <= most ? [...lines.slice(0, -1), next] : [...lines, word]
  }, [''])
  const cut = l => {
    if (size(l) <= room) return l
    let t = l
    while (t.includes(' ') && size(`${t}…`) > room) t = t.slice(0, t.lastIndexOf(' '))
    while (t && size(`${t}…`) > room) t = [...t].slice(0, -1).join('')
    return `${t.replace(/[\s,.:]+$/, '')}…`
  }
  let best = into(room)
  if (best.length > max) return [...best.slice(0, max - 1), best.slice(max - 1).join(' ')].map(cut)
  for (let r = room - 1; r > 0; r--) {
    const next = into(r)
    if (next.length > best.length || next.some(l => size(l) > r)) break
    best = next
  }
  return best.map(cut)
}
// The figures that go into `room`, a warning before all others, then the most needed first; `size` is the room one needs, `gap` the least room
// between two. Both boards have only capitals, and "60M" beside "110K" would read as sixty million: minutes are "60 MIN" here, with a thin space
export const THIN = '\u2009'
export const pick = (s, room, size, gap, extra = ['minor', 'chats']) => {
  const all = figuresOf(s, 9, extra).map(i => ({ ...i, value: i.value.replace(/^(\d+)m$/, `$1${THIN}min`) }))
  const order = all.map((_, n) => all.find(i => figuresOf(s, n + 1, extra).some(j => j.key === i.key) && !figuresOf(s, n, extra).some(j => j.key === i.key)))
  const kept = []
  let left = room + gap
  for (const next of [...order.filter(i => i.isHot), ...order.filter(i => !i.isHot)]) {
    if (next.key === 'minor' && !kept.includes('week')) continue // never the weekly limit further from its end alone
    if (size(next) + gap <= left) { kept.push(next.key); left -= size(next) + gap }
  }
  return all.filter(i => kept.includes(i.key))
}

// ---- The flaps
const SLIT = 2.8 // the frame between two flaps
const sizeIn = (cw, h) => Math.min(h * 0.85, cw * 1.43)
// A flap, or `n` side by side: two halves, light on the upper edge, the split behind the letter. `lid` lies over the letter: of the split only a
// hair, else it would strike the letter out, and the axle at both sides. What is alike on all flaps of a row is one path: the whole board is
// painted anew with every beat, and one by one they were most of it
const flapOf = (kind, cw, h, n = 1) => {
  const id = `${u}${kind}${Math.round(cw * 10)}h${h}n${n}`, [t1, t2, b1, b2, , edge] = FLAP[kind], m = h / 2, isBig = h > 40
  const row = draw => many(n, i => draw(i * (cw + SLIT)))
  const box = (d, tall, r) => row(x => `M${f1(x + r - d)} ${-d}h${f1(cw + 2 * (d - r))}a${r} ${r} 0 0 1 ${r} ${r}v${tall - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h${f1(2 * (r - d) - cw)}a${r} ${r} 0 0 1 -${r} -${r}v${2 * r - tall}a${r} ${r} 0 0 1 ${r} -${r}z`)
  const across = (y, d = 0) => row(x => `M${f1(x + d)} ${y}h${f1(cw - 2 * d)}`)
  const pins = (y, d, wide) => row(x => [x - d, x + cw + d - wide].map(v => `M${f1(v)} ${m - y}h${wide}v${2 * y}h${-wide}z`).join(''))
  return {
    id, lid: `${id}l`,
    defs: grad(`${id}g`, [[0, t1], [0.5, t2], [0.5, b1], [1, b2]]) + `<g id="${id}"><path d="${box(1, h + 2, 4)}" fill="#000" fill-opacity=".55"/><path d="${box(0, h, 3)}" fill="url(#${id}g)"/><path d="${across(0.6, 3)}" stroke="#fff" stroke-opacity="${edge}" stroke-width="1.200"/>` +
      `<path d="${row(x => { const tall = f1(h * (isBig ? 0.16 : 0.1)); return `M${f1(x)} ${m}h${f1(cw)}v${tall}h${f1(-cw)}z` })}" fill="url(#${u}s)"/><path d="${across(m)}" stroke="#08080a" stroke-width="${isBig ? 1.5 : 1}" stroke-opacity="${isBig ? 1 : 0.4}"/><path d="${across(m + 1.1, 1)}" stroke="#fff" stroke-opacity=".16" stroke-width=".7"/></g>` +
      `<g id="${id}l"><path d="${across(m)}" stroke="#08080a" stroke-width="${isBig ? 1 : 0.8}" stroke-opacity=".3"/>` +
      (isBig ? `<path d="${pins(4, 1, 2.6)}" fill="#0b0b0d"/><path d="${pins(2.2, 0.6, 1.3)}" fill="#7a7f87"/>` : '') + '</g>',
  }
}
const SHADE = grad(`${u}s`, [[0, '#000', 0.38], [1, '#000', 0]])
// The letters of a row, one in the middle of each flap; made narrower as on the real ones, M and W the most
const lettersOf = (words, x, y, pitch, h, ink) => {
  const cw = pitch - SLIT, size = sizeIn(cw, h), usual = Math.min(1, (cw - 5) / (0.655 * size))
  return `<g font-size="${f1(size)}" ${css('din700')} text-anchor="middle" fill="${ink}">` + [...words.toUpperCase().replace(/\u00a0/g, ' ')].map((l, i) => l === ' ' ? ''
    : `<text transform="translate(${f1(x + i * pitch + cw / 2)} ${f1(y + h / 2 + size * 0.375)}) scale(${Math.round(Math.min(usual, (cw - 4.5) / widthOf(l, 'din700', size)) * 100) / 100} 1)">${esc(l)}</text>`).join('') + '</g>'
}
// The faces of `n` flaps as one path, for the light over them
const facesOf = (x, y, n, pitch, h) => `<path d="${many(n, i => `M${f1(x + i * pitch + 1)} ${y + 1}h${f1(pitch - SLIT - 2)}v${h - 2}h${f1(SLIT + 2 - pitch)}z`)}"`

// ---- The turning. All flaps share these rules: from the letter i of a run to the next one in a quarter of a second, the upper leaf falls
// and the lower one opens, then they rest for the remainder of the TURN seconds. A leaf that cannot be seen is 0 high, so at rest
// a flap that turns costs what a still one does
const TURN = 6, FIRST = 36
const turnRules = p => {
  const pc = beat => `${+(beat / (TURN * 8) * 100).toFixed(4)}%`
  const rule = (name, ...marks) => `.${u}${name}{animation:${u}${name} ${TURN}s steps(1) ${p.lag(TURN)} infinite}@keyframes ${u}${name}{${marks.map(([at, k]) => `${pc(at)}{transform:scaleY(${k})}`).join('')}}`
  const at = i => FIRST + 2 * i
  p.css.push(many(5, i => rule(`t${i}`, ...(i ? [[0, 0], [at(i - 1), 1]] : [[0, 1]]), ...(i < 4 ? [[at(i), 0.5], [at(i) + 1, 0]] : [])) +
    rule(`b${i}`, ...(i ? [[0, 0], [at(i - 1) + 1, 0.5], [at(i - 1) + 2, 1]] : [[0, 1]]), ...(i < 4 ? [[at(i) + 2, 0]] : []))) +
    many(3, i => `.${u}x${i + 1}{animation-delay:${p.lag(TURN, TURN - (i + 1) / 4)}}`))
}
// One flap around 0 0 that turns through the five drawings of `run`, the last like the first; `late` quarters of a second after the others
const turning = (f, cw, h, run, late) => {
  const half = (i, isTop) => `<g class="${u}${isTop ? 't' : 'b'}${i}${late ? ` ${u}x${late}` : ''}"><g clip-path="url(#${f.id}${isTop ? 'u' : 'd'})"><use href="#${f.id}" x="${f1(-cw / 2)}" y="${-h / 2}"/>${run[i]}</g></g>`
  return { defs: `<clipPath id="${f.id}u"><path d="M${f1(-cw / 2 - 2)} ${-h / 2 - 2}h${f1(cw + 4)}v${h / 2 + 2}h${f1(-cw - 4)}z"/></clipPath><clipPath id="${f.id}d"><path d="M${f1(-cw / 2 - 2)} 0h${f1(cw + 4)}v${h / 2 + 2}h${f1(-cw - 4)}z"/></clipPath>`,
    svg: `<g aria-hidden="true">${many(5, i => half(i, false))}${many(5, i => half(4 - i, true))}<use href="#${f.lid}" x="${f1(-cw / 2)}" y="${-h / 2}"/></g>` }
}

// ---- The flap in the corner, for the compact form and the other faces too: a plane as long as the work goes on
const PLANE = '<path d="M0 -31C4 -31 5.500 -26 5.500 -21V-9L31 8V15L5.500 7V19L13 25.500V31L0 27L-13 31V25.500L-5.500 19V7L-31 15V8L-5.500 -9V-21C-5.500 -26 -4 -31 0 -31Z" transform="rotate(45)" fill="#fdfaf1"/>'
const TICK = '<path d="M-22 3L-7 18L23 -16" fill="none" stroke="#fff" stroke-width="10"/>'
const [CW, CH] = [80, 84]
const sign = (l, ink) => l === 'plane' ? PLANE : l === 'tick' ? TICK : `<text y="26" font-size="70" ${css('din700')} text-anchor="middle" fill="${ink}">${l}</text>`
const emblem = p => {
  const { mode, c } = p, f = flapOf(c.flap, CW, CH), ink = FLAP[c.flap][4]
  const housing = rect(-46, -48, 92, 95, '#08080a', 'rx="9"') + `<path d="M-38 46.500H38" stroke="#fff" stroke-opacity=".25"/>`
  const still = l => `<use href="#${f.id}" x="${-CW / 2}" y="${-CH / 2}"/>${sign(l, ink)}<use href="#${f.lid}" x="${-CW / 2}" y="${-CH / 2}"/>`
  if (mode !== 'work') return `<defs>${SHADE}${f.defs}</defs>${housing}${still({ ask: '?', alert: '!', done: 'tick' }[mode])}`
  turnRules(p)
  const t = turning(f, CW, CH, ['plane', 'K', '7', 'R', 'plane'].map(l => sign(l, ink)), p.low || p.face !== 'main' ? 0 : 3)
  return `<defs>${SHADE}${f.defs}${t.defs}</defs>${housing}${t.svg}`
}

const scene = p => {
  if (p.low || p.face !== 'main') return
  const { s, w, mode, c, isSmall, edge: M, high, url } = p
  const W = w - 2 * M
  const defs = {}
  const flap = (...a) => { const f = flapOf(...a); defs[f.id] = f.defs; return f }
  // `words` in `cells` flaps from x
  const row = (words, kind, x, y, cells, pitch, h) => {
    const f = flap(kind, pitch - SLIT, h, cells), all = ref => `<use href="#${ref}" x="${f1(x)}" y="${y}"/>`
    return all(f.id) + lettersOf(words, x, y, pitch, h, FLAP[kind][4]) + all(f.lid)
  }

  const { label, head, sub } = wordsOf(s)
  const count = t => t.length
  const wide = cols => (W + SLIT) / cols
  const END = 112 // the lowest edge of the words
  // One sentence over rows alike in `tall` px: two, three or four of them, whichever gives the largest letters
  const even = (t, tall) => [2, 3, 4].map(n => {
    const h = Math.floor((tall - (n - 1) * 3) / n)
    let cols = 12
    while (cols < W / 13 && fold(t, cols, count, n).join(' ').length < t.length) cols++
    return { h, cols, lines: fold(t, cols, count, n), size: sizeIn(wide(cols) - SLIT, h) }
  }).sort((a, b) => b.size - a.size)[0]

  // The words: the first row large, the second one in smaller flaps; a long line in two rows alike
  const isLong = (mode === 'ask' || mode === 'done') && (isLongAsk(s) || (s.ask ?? '').length > W / 17)
  const main = mode === 'ask' ? label : head
  // More and smaller flaps when the line then stands in one row, else when it then stands in two without a cut
  const [usualCols, most, far] = [isSmall ? 14 : Math.max(20, Math.round(W / 36.4)), Math.floor(W / 27.5), Math.floor(W / 20)]
  const from = Array.from({ length: far - usualCols + 1 }, (_, i) => usualCols + i)
  const cols = from.find(n => n <= most && main.length <= n) ?? from.find(n => !fold(main, n, count, 2).at(-1).endsWith('…')) ?? most
  const lines = fold(main, cols, count, 2)
  const under = { ask: head, work: label }[mode] ?? sub
  const isOne = lines.length === 1
  // What follows from a trouble goes to the print under the flaps when it would need too small ones
  const isPrint = mode === 'alert' && sub && (!isOne || sub.length > far)
  const second = !isOne ? lines[1] : isPrint ? '' : fold(under, Math.floor(W / 17), count, 1)[0]
  const more = isOne ? Math.max(Math.round(W / 30), second.length) : cols
  // Over a long question "All done" keeps a row of its own (h0 high) as long as the question then still stands whole, else it goes on a
  // plate on the frame, where "Your turn" always is. Without other chats the frame over that row is empty: it moves up
  const tall = isSmall ? 26 : 36
  const up = s.chats ? 22 : 13
  const h0 = isLong && mode === 'done' && even(s.ask, END - up - tall - 4).lines.join(' ').length >= s.ask.length ? tall : 0
  const top = h0 ? up : 22
  const [h1, h2] = isOne ? (isPrint ? [68, 0] : [49, 37]) : isPrint ? [35, 35] : [43, 43]
  const y2 = top + h1 + (isPrint ? 3 : 4)
  // A long question and the long name of an agent take the rows for themselves
  const isCut = mode === 'alert' && lines.at(-1).endsWith('…')
  const y0 = h0 ? top + h0 + 4 : isLong ? top + 2 : top
  const alike = isLong ? even(s.ask, END - y0) : isCut && even(head, 73)
  // [words, first line, flaps, height] of each row
  const rows = alike ? [...(h0 ? [[head, top, usualCols, h0]] : []), ...alike.lines.map((l, i) => [l, y0 + i * (alike.h + 3), alike.cols, alike.h])]
    : [[lines[0], top, cols, h1], ...(h2 ? [[second, y2, more, h2]] : [])]
  // The words as they stand there, for those who do not see them: one label for each sentence
  const told = [...(h0 ? [rows.slice(0, 1), rows.slice(1)] : alike || !isOne ? [rows] : rows.map(r => [r]))]
  const big = told.map(part => `<g role="img" aria-label="${esc(part.map(r => r[0]).join(' '))}">${part.map(([t, y, n, h]) => row(t, c.flap, M, y, n, wide(n), h)).join('')}</g>`).join('')

  const print = (x, y, t, more = {}) => text(x, y, t, { size: 14, fill: c.print, ...more })
  const short = t => fit(t, 'segoe600', { width: W - 14, max: 14, min: 14, lines: 1 }).lines[0]
  const said = mode === 'alert' || (mode === 'work' && !isOne) ? short(label) : ''
  const isTag = Boolean(said && s.ask) // the kit puts it on a tag, 7 px wider on each side
  const chats = widthOf(said, 'segoe600', 14) + widthOf(chatsOf(s), 'segoe600', 14) + 40 < W ? chatsOf(s) : ''
  const plate = (t, more = '') => rect(M, 2, widthOf(t, 'segoe700', 16) + 16, 19, url('p'), 'rx="3"') + more + text(M + 8, 17, t, { size: 16, font: 'segoe700', fill: FLAP.yellow[4] })
  const hasPlate = isLong && !h0
  const prints = (hasPlate ? plate(main) : '') + (said ? print(M + (isTag ? 7 : 0), 16, said) : '') + (chats ? print(w - M, 16, chats, { anchor: 'end' }) : '') + (isPrint ? print(M, rows.at(-1)[1] + rows.at(-1)[3] + 14, short(sub)) : '')

  // The light on a question: an edge round its rows (white over the dark letters on yellow would only grey them), and the arrow on the next blank flap, on the plate where that is
  const isAsk = Boolean(s.ask) && mode !== 'alert'
  const asked = isLong ? rows.slice(h0 ? 1 : 0) : rows.slice(1)
  const lit = () => {
    const free = [asked.at(-1), rows[0]].find(r => r && r[0].length + 1 < r[2]) ?? [], [t, y, n, h] = free
    const [a, b] = [asked[0], asked.at(-1)]
    const edge = rect(M - 4, a[1] - 3.5, W + 8, b[1] + b[3] - a[1] + 6.5, 'none', `rx="6" stroke="${c.bulb}" stroke-width="2"`) + (mode === 'ask' ? '' : many(asked.length, i => `${facesOf(M, asked[i][1], asked[i][2], wide(asked[i][2]), asked[i][3])} fill="#fff" fill-opacity=".2"/>`))
    return edge + (hasPlate ? rect(M, 2, widthOf(`${main} ›`, 'segoe700', 16) + 16, 19, '#fffbe0', 'rx="3"') + text(M + 8, 17, `${main} ›`, { size: 16, font: 'segoe700', fill: FLAP.yellow[4] })
      : t === undefined ? '' : lettersOf(`${' '.repeat(t.length + 1)}›`, M, y - h * 0.04, wide(n), h, FLAP[c.flap][4]))
  }
  const words = { svg: big + prints, left: M, end: w - M, y: 1, h: 113, turn: { x: M + 7, y: 16, t: said, size: 14, font: 'segoe600' } }

  // The figures: exactly the flaps the value needs, its name on the frame above; the tasks on larger flaps than the rest. In the corner the
  // flap that opens More
  const [yn, yc] = [128, 132]
  const [ex, ey, ek] = [w - M - 23, 144, 0.5]
  const sizeOf = i => i.key === 'plan' ? [isSmall ? 24 : 30, 36] : [isSmall ? 17 : 20, 28]
  const SPACE = 6 // between the number and "MIN"
  const long = i => Math.max(i.value.replace(THIN, '').length * sizeOf(i)[0] - SLIT + (i.value.includes(THIN) ? SPACE : 0), widthOf(i.name, i.isHot ? 'segoe700' : 'segoe600', 14))
  const room = W - 46 - (isSmall ? 14 : 22)
  const list = pick(s, room, long, isSmall ? 13 : 16, chats ? ['minor'] : ['minor', 'chats'])
  const between = Math.min(48, (room - list.reduce((a, i) => a + long(i), 0)) / Math.max(1, list.length - 1))
  let x = M
  const things = list.map(i => {
    const [pitch, h] = sizeOf(i), left = x, width = long(i)
    const kind = i.isHot ? 'red' : i.key === 'plan' ? 'ivory' : 'dark'
    const [value, after = ''] = i.value.split(THIN), x2 = left + value.length * pitch + SPACE
    const name = { size: 14, font: i.isHot ? 'segoe700' : 'segoe600' }
    x += width + between
    return {
      key: i.key, left, width, y: 116, h: 57,
      svg: print(left, yn, i.name, { ...name, ...(i.isHot && { fill: '#fff' }) }) + `<g role="img" aria-label="${esc(i.value.replace(THIN, ' '))}">${row(value, kind, left, yc, value.length, pitch, h)}${after && row(after, kind, x2, yc, after.length, pitch, h)}</g>`,
      light: () => [[value, left], [after, x2]].map(([t, x]) => t && `${facesOf(x, yc, t.length, pitch, h)} fill="#fff" fill-opacity="${kind === 'ivory' ? 0.6 : 0.24}"/>` + lettersOf(t, x, yc, pitch, h, FLAP[kind][4])).join('') +
        p.arrow(left, yn, i.name, name, '#fff') + p.glint(left, yc + h + 2, value.length * pitch - SLIT + (after ? SPACE + after.length * pitch : 0), '#fff'),
    }
  })

  // At work the blank flaps at the end of the first row turn, one after another, and the corner last
  const [t1, , n1] = rows[0], pitch = wide(n1), f1st = flap(c.flap, pitch - SLIT, rows[0][3])
  let tail = '', clips = ''
  if (mode === 'work') for (const [j, run] of ['K7R', 'T4B', 'E9M'].entries()) {
    const i = n1 - 3 + j
    if (i <= t1.length) continue // never beside the last letter
    const got = turning(f1st, pitch - SLIT, rows[0][3], ['', ...run, ''].map(l => l && lettersOf(l, (SLIT - pitch) / 2, -rows[0][3] / 2, pitch, rows[0][3], FLAP[c.flap][4])), j)
    clips = got.defs
    tail += `<g transform="translate(${f1(M + i * pitch + (pitch - SLIT) / 2)} ${rows[0][1] + rows[0][3] / 2})">${got.svg}</g>`
  }

  return {
    emblem: [ex - 23, ey - 25, 46, 50], words: { ...words, svg: big + tail + prints }, things,
    lights: { wheel: () => rect(ex - 21, ey - 22, 42, 44, FLAP[c.flap][0], `rx="3" stroke="${c.bulb}" stroke-width="2"`) + text(ex, ey - 4, 'More', { size: 14, font: 'segoe700', fill: FLAP[c.flap][4], anchor: 'middle' }) + text(ex, ey + 14, '›', { size: 20, font: 'segoe700', fill: FLAP[c.flap][4], anchor: 'middle' }) + rect(ex - 21, ey, 42, 1, '#000', 'fill-opacity=".45"'), ...(isAsk && { ask: lit }) },
    defs: SHADE + flat(`${u}a`, [[0, c.a], [0.5, c.b], [1, c.b]], 0, 184) + glow(`${u}w`, [[0, '#fff', 0.09], [1, '#fff', 0]]) + clips + Object.values(defs).join('') +
      (hasPlate ? grad(`${u}p`, mode === 'ask' ? [[0, '#fff3b0'], [1, '#ffd21f']] : [[0, '#c9ffe4'], [1, '#5fe0a5']]) : ''),
    svg: rect(0, 0, w, 176, url('a')) + rect(0, 176, w, high - 176, c.dark) + `<path d="M0 .5H${w}" stroke="#fff" stroke-opacity=".28"/><path d="M0 176H${w}" stroke="#000" stroke-opacity=".5" stroke-width="2"/>` +
      `<ellipse cx="${f1(w * 0.3)}" cy="0" rx="${f1(w * 0.5)}" ry="110" fill="${url('w')}"/><g transform="translate(${ex} ${ey}) scale(${ek})">${emblem(p)}</g>`,
  }
}

// Two flaps as close as one stands under the board, the second one just turning
const thumb = p => {
  const { mode, c } = p, [cw, h] = [46, 60], f = flapOf(c.flap, cw, h), ink = FLAP[c.flap][4]
  const at = (i, body) => `<g transform="translate(${29 + i * 51} 36)">${body}</g>`
  const base = `<use href="#${f.id}" x="${-cw / 2}" y="${-h / 2}"/>`, lid = `<use href="#${f.lid}" x="${-cw / 2}" y="${-h / 2}"/>`
  const letter = l => `<text y="19.500" font-size="52" ${css('din700')} text-anchor="middle" fill="${ink}">${l}</text>`
  const mark = { work: PLANE, ask: letter('?'), alert: letter('!'), done: TICK }[mode]
  return `<defs>${SHADE}${f.defs}${flat(`${u}a`, [[0, c.a], [1, c.b]], 0, 72)}<clipPath id="${u}u"><path d="M-25 -32h50v32h-50z"/></clipPath><clipPath id="${u}d"><path d="M-25 0h50v32h-50z"/></clipPath></defs>${rect(0, 0, 160, 72, `url(#${u}a)`)}` +
    at(0, base + letter('K') + lid) +
    at(1, `${base}<g clip-path="url(#${u}u)">${letter('5')}</g><g clip-path="url(#${u}d)">${letter('4')}<path d="M-23 0h46v9h-46z" fill="#000" fill-opacity=".25"/></g><g transform="scale(1 .4)"><g clip-path="url(#${u}u)">${base}${letter('4')}</g><path d="M-23 -30h46v30h-46z" fill="#fff" fill-opacity=".16"/><path d="M-23 -30h46" stroke="#fff" stroke-opacity=".7" stroke-width="3"/></g>${lid}`) +
    at(2, base + (mode === 'work' || mode === 'done' ? `<g transform="scale(.7)">${mark}</g>` : mark) + lid) + rect(0, 0, 160, 1, '#fff', 'fill-opacity=".28"')
}

export const flaps = skin({ look: LOOK, scene, emblem, thumb })

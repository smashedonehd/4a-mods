// What all skins of the display share: the clock and the beat, the sizes, the words and the figures, the bar, the other faces, the compact
// form, what can be clicked and its light. A skin gives its colours for the four modes, its scene and a small picture
import { barOf, faceOf, isBright } from './faces.mjs'
import { block, f1, figuresOf, fit, glow, grad, H, isLongAsk, isNarrow, isTag, listsOf, modeOf, open, rect, rowOf, stepsOf, style, text, widthOf, wordsOf } from './kit.mjs'

// A figure in trouble in the skins whose red is the usual one
export const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
// Words in the colour a light gives them, in the shape of `p.arrow`, which stands in for it under the pointer
export const inked = (x, y, t, o, fill) => text(x, y, t, { ...o, fill })
// The tag of a trouble, lit
export const litTag = svg => svg.replace('#ffd23c', '#ffe88f')
// The same "chance" every time: the picture is drawn anew at every change of a figure, and nothing may jump
export const rnd = i => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }
export const mix = (a, b, k) => a + (b - a) * k
export const many = (n, draw) => Array.from({ length: Math.max(0, Math.ceil(n)) }, (_, i) => draw(i)).join('')
export { rect }
export const oval = (x, y, rx, ry, fill, more = '') => `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${fill}" ${more}/>`
export const line = (d, stroke, width, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${more}/>`
export const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`
export const at = 'gradientUnits="userSpaceOnUse"'
export const flat = (id, stops, y1, y2) => grad(id, stops, { y1: f1(y1), x2: 0, y2: f1(y2), more: at })
export const ease = k => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t) }
// Two colours like #1a2b3c mixed
export const blend = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), k)).toString(16).padStart(2, '0')).join('')
// `n` shapes one inside the other whose opacities add up to a soft edge: draw(size 1 to 0, opacity)
export const feather = (n, top, draw) => many(n, i => {
  const a = top * ease((i + 1) / n), b = top * ease(i / n)
  return draw(1 - i / (n - 1), ((a - b) / (1 - b)).toFixed(3))
})
// A smooth line through y = fn(x); `lean` pushes a point aside by its height
export const curve = (fn, from, to, step, lean = () => 0) => {
  const n = Math.round(Math.abs(to - from) / step)
  const at = i => { const x = mix(from, to, Math.min(1, i / n)), y = fn(x); return [x + lean(y), y] }
  return `M${at(0).map(f1).join(' ')}` + many(n, i => {
    const [x, y] = at(i + 1), [nx, ny] = at(i + 2)
    return `Q${f1(x)} ${f1(y)} ${f1((x + nx) / 2)} ${f1((y + ny) / 2)}`
  })
}

// The steps of the plan as marks in `wide` px: where one would have less than `least` px with its gap, a mark stands for several steps and is full
// only when all of them are done
// An opacity that goes from 1 down to `least` and back over a movement, `k` 0 to 1
export const breath = (least, k) => `opacity:${((1 + least) / 2 + (1 - least) / 2 * Math.cos(2 * Math.PI * k)).toFixed(3)}`

export const marksOf = ({ n, done, now }, wide, least) => {
  const all = Math.min(n, Math.floor(wide / least)), full = Math.floor((done / n) * all)
  return all === n ? { n, done, now } : { n: all, done: full, now: now < 0 ? -1 : full }
}

// The marks of the steps as a line of parts; the one at work is an outline, too narrow for an outline it is half full
export const stepCells = ({ n, done, now }, x, y, wide, h, ink, moving = '') => {
  const gap = n > 12 ? 1.5 : 3, cell = (wide - gap * (n - 1)) / n
  return many(n, i => i === now && cell >= 7
    ? rect(x + i * (cell + gap) + 0.5, y + 0.5, cell - 1, h - 1, 'none', `stroke="${ink}" ${moving}`)
    : rect(x + i * (cell + gap), y, cell, h, ink, i < done ? '' : i === now ? `fill-opacity=".6" ${moving}` : 'fill-opacity=".24"'))
}

// Large figures stand at their own widths, a wide "1" would tear a number apart
export const OWN = { more: 'style="font-variant-numeric:proportional-nums lining-nums"' }
export const own = (x, y, t, o) => text(x, y, t, { ...o, ...OWN })
// The minutes of a trouble are never cut: rather smaller letters and a line more
export const whole = (t, font, o) => { const got = fit(t, font, o); return got.isCut ? fit(t, font, { ...o, min: 15, lines: 3 }) : got }
// The px a line goes down for the accent of a capital, so that it does not run into what stands above
export const hat = (t, px) => (/[A-Z]\p{M}/u.test(t.normalize('NFD')) ? px : 0)
// Where the words of the other faces begin for a skin whose sign stands at their left
export const besideSign = p => ({ x: p.isSmall ? 114 : p.w < 700 ? 156 : 176 })

// Before every id and class. The app draws each picture alone, so its names need not differ from another's
export const u = 'd'
// Redraws a second while something moves: the wheel's rim goes about one screen pixel a step, 60 looked the same and cost four times as much
const FPS = 8

// The words from `top` down over `height` px: the small line, the big one, and what follows from it.
// A long question of his turn takes up to three lines, one that waits after "All done" two, and so does the name of a stuck agent.
// With `anchor` "middle" `x` is their middle. `rows`: how many lines the long name of a step may take, in smaller letters, before it is cut.
// `big` is the big line alone, for a skin that lets it glow
export const say = (s, x, top, room, height, { font: [semi, bold], max, ink, soft, anchor, rows = 2 }) => {
  const { label, head, sub } = wordsOf(s)
  const mode = modeOf(s)
  const isLong = isLongAsk(s)
  const isQuestion = isLong && mode === 'ask'
  const isLongHead = isQuestion || (mode === 'alert' && head.length > 36)
  const small = label && fit(label, semi, { width: room - (mode === 'alert' ? 7 : 0), max: isQuestion ? 17 : mode === 'ask' ? 20 : 16, min: 15, lines: 1 })
  const under = sub && fit(sub, semi, { width: room, max: isLongHead ? 15 : label ? 18 : isLong ? 20 : 22, min: 15, lines: isLong && mode === 'done' ? 2 : 1 })
  // The tag of "Your turn" in a trouble needs a little more room under it
  const up = small ? small.size * 0.74 + (mode === 'alert' && s.ask ? 11 : 7) : 0
  const down = under ? under.size * 1.3 + (under.lines.length - 1) * under.lead : 0
  const set = o => fit(head, bold, { width: room, max, height: height - up - down, lead: 1.14, ...o })
  const usual = set({ min: isQuestion || mode === 'alert' ? 15 : room > 380 ? 24 : 20, lines: isQuestion ? 3 : mode === 'done' ? 1 : 2, keep: isLongHead ? 0.92 : 0.72 })
  const big = rows > 2 && mode === 'work' && usual.isCut ? set({ min: 14, lines: rows, keep: 0.9 }) : usual
  const free = Math.max(0, height - up - down - big.lines.length * big.lead)
  const y = top + up + free * 0.4 + big.size * 0.84
  const last = y + (big.lines.length - 1) * big.lead
  const next = last + big.size * 0.16 + (under ? under.size * 1.12 : 0)
  const part = anchor === 'middle' ? 0.5 : 1
  const wide = Math.max(big.width, under ? under.width : 0, small ? small.width : 0)
  const told = block(x, y, big, { font: bold, fill: ink, track: big.size > 40 ? -0.5 : 0, anchor })
  const turn = mode === 'done' ? under && { y: next + (under.lines.length - 1) * under.lead, t: under.lines.at(-1), size: under.size } : small && { y: top + small.size * 0.74, t: small.lines[0], size: small.size }
  return {
    svg: (small ? text(x, top + small.size * 0.74, small.lines[0], { size: small.size, font: semi, fill: soft, anchor }) : '') +
      told +
      (under ? block(x, next, under, { font: semi, fill: soft, anchor }) : ''),
    left: x - wide * (1 - part), end: x + wide * part, y: top - 7, h: height + 10,
    head: x + big.width * part, big: { svg: told, size: big.size },
    // The line that says whose turn it is: there the arrow comes while the pointer is on the question
    turn: turn && { ...turn, x, anchor, font: semi },
  }
}

// The compact form: one small line and the big one in `height` px, beside the figures
const sayLow = (s, x, top, room, height, { font: [semi, bold], ink, soft }) => {
  const { label, head, sub } = wordsOf(s)
  const isUnder = !label && Boolean(sub)
  const lineOf = t => t && fit(t, semi, { width: room - 14, max: 14, min: 12.5, lines: 1 }), line = lineOf(label || sub)
  // Rather "Task 14 of 24" than "Working on task…": the figure may have given way to a warning
  const small = line?.isCut ? lineOf((label || sub).replace(/^Working on task/, 'Task')) : line
  const up = small ? 18 : 0
  const set = min => fit(head, bold, { width: room, max: 24, min, lines: 2, height: height - up, lead: 1.12, keep: 0.8 })
  // What is wrong stands in smaller letters before anything of it is cut
  const usual = set(14), big = usual.isCut && modeOf(s) === 'alert' ? set(12.5) : usual
  const y = top + (isUnder ? 0 : up) + (height - up - big.lines.length * big.lead) * 0.5 + big.size * 0.84
  const at = isUnder ? top + height - 3 : top + 12
  const told = block(x, y, big, { font: bold, fill: ink })
  return {
    svg: (small ? text(x, at, small.lines[0], { size: small.size, font: semi, fill: soft }) : '') + told,
    left: x, end: x + Math.max(big.width, small ? small.width : 0), y: top, h: height,
    head: x + big.width, big: { svg: told, size: big.size },
    turn: small && { x, y: at, t: small.lines[0], size: small.size, font: semi },
  }
}

// ---- The figures: things that can be shown and clicked, `{ key, left, width, y, h, svg, light }`. `y` and `h` are of the zone, `light` draws
// what lies over the thing while the pointer is on it

// The figures of `rowOf` with the name over the value, whose letters stand on `y`; one in trouble on a tag
export const pairs = (p, items, y, { name, value, fill = p.c.value, soft = p.c.name }) => {
  const { c, mode, low } = p
  const F = low ? { tag: y - 33, tall: 40, name: y - 20, mark: y + 5, zone: [y - 35, 46] } : { tag: y - 37, tall: 44, name: y - 23, mark: y + 7.5, zone: [y - 39, 48] }
  return items.map(i => ({
    key: i.key, left: i.left, width: i.width, y: F.zone[0], h: F.zone[1],
    svg: (i.isHot ? rect(i.left, F.tag, i.width, F.tall, c.hot, 'rx="4"') : '') + text(i.x, F.name, i.name, { ...name, fill: i.isHot ? c.hotInk : soft }) + text(i.x, y, i.value, { ...value, fill: i.isHot ? c.hotInk : fill }),
    light: () => i.isHot
      // A figure in trouble stands on a tag of its own: the tag gets lighter, and wide enough for the arrow
      ? rect(i.left, F.tag, i.width + 6, F.tall, c.hot, 'rx="4"') + rect(i.left, F.tag, i.width + 6, F.tall, mode === 'alert' ? c.hotInk : '#fff', `rx="4" fill-opacity="${mode === 'alert' ? 0.1 : 0.2}"`) + p.arrow(i.x, F.name, i.name, name, c.hotInk) + text(i.x, y, i.value, { ...value, fill: c.hotInk })
      : p.shine(i.left + i.width / 2, F.name + 11, i.width / 2 + 24, 30, 0.42) + p.arrow(i.x, F.name, i.name, name, fill) + text(i.x, y, i.value, { ...value, fill }) + p.glint(i.left, F.mark, i.width, fill),
  }))
}

// The figures in one line, each name before its value, as many as `room` takes; one in trouble lies on a chip and is never left out: when it
// does not fit, the whole line is set a little smaller, and at last only the troubles stay. `first`: the size of Tasks
export const inline = (p, { x, y, room, font: [semi, bold] = p.font, size, first = size, skip = [], gap = [18, 44], pad = 9, anchor }) => {
  const { s, c, mode } = p
  const all = listsOf(s).map(l => l.filter(i => !skip.includes(i.key)))
  const hot = all[0].filter(i => i.isHot)
  const lay = (k, list, chip = pad) => {
    const name = Math.max(13, 14 * k)
    const px = i => (i.key === 'plan' ? first : size) * k
    const nameOf = i => widthOf(i.name, semi, name) + 6 * k
    const wide = i => nameOf(i) + widthOf(i.value, bold, px(i)) + (i.isHot ? chip * k * 2 : 0)
    const sum = list.reduce((a, i) => a + wide(i), 0)
    const between = (room - sum) / Math.max(1, list.length - 1)
    return { name, px, nameOf, wide, list, sum, pad: chip * k, between: Math.min(gap[1], between), isGood: between >= gap[0] * k && hot.every(h => list.some(i => i.key === h.key)) }
  }
  const o = [1, 0.95, 0.9].flatMap(k => all.map(l => lay(k, l))).find(l => l.isGood) ?? [pad, 2.5].map(chip => lay(0.85, hot.length ? hot : all.at(-1), chip)).find((l, i) => i || l.between >= 1) // chips that would touch get closer round their words
  let to = anchor === 'middle' ? x + (room - o.sum - o.between * (o.list.length - 1)) / 2 : x
  return o.list.map(i => {
    const width = o.wide(i), left = to, from = left + (i.isHot ? o.pad : 0), px = o.px(i), top = y - size * 0.36 - 14
    to += width + o.between
    const draw = (name, value) => text(from, y, i.name, { size: o.name, font: semi, fill: name }) + text(from + o.nameOf(i), y, i.value, { size: px, font: bold, fill: value })
    const mark = fill => text(left + width - (i.isHot ? o.pad : 0) + 4, y, '›', { size: 15, font: 'segoe700', fill })
    return {
      key: i.key, left, width, y: top - 1, h: 30,
      svg: (i.isHot ? rect(left, top, width, 28, c.hot, 'rx="4"') : '') + draw(i.isHot ? c.hotInk : c.name, i.isHot ? c.hotInk : c.value),
      light: () => i.isHot
        ? rect(left, top, width + 6, 28, c.hot, 'rx="4"') + rect(left, top, width + 6, 28, mode === 'alert' ? c.hotInk : '#fff', `rx="4" fill-opacity="${mode === 'alert' ? 0.1 : 0.2}"`) + draw(c.hotInk, c.hotInk) + mark(c.hotInk)
        : p.shine(left + width / 2, y - size * 0.36, width / 2 + 24, 24, 0.42) + draw(c.value, c.value) + mark(c.value) + p.glint(left, y + 6, width, c.value),
    }
  })
}

// ---- The picture

// What a click on a figure of the main face opens; the rest cannot be clicked
const OPENS = { plan: 'Open the plan', agents: 'Open the agents', cache: 'Keep the cache warm', context: 'Set the handoff' }
// These stand in the headline when there is no question to read
const NO_QUESTION = /^(Read the answer|Write the first message)$/

// The ground of the compact form and of the other faces for a skin that draws none of its own: its colours over the dark of the bar, with the
// emblem standing on it at the left. The emblem is drawn around 0 0 in a circle of the radius 50, so the dark begins at its 50
const plain = (p, emblem) => {
  const { c, w, high, low, isSmall } = p
  const [floor, x, y, size] = low ? [62, 36, 34, 56] : [122, ...(isSmall ? [58, 76, 92] : [w < 700 ? 79 : 86, 65, 114])]
  // The edge of the dark must not run through a question, whose sheet lets it be seen
  const wide = p.face === 'ask' ? p.words.left - 12 : w
  return {
    emblem: [x - size / 2, y - size / 2, size, size],
    defs: flat(`${u}v`, c.ground.map((q, i) => [+(i / (c.ground.length - 1)).toFixed(2), q]), 0, floor) + flat(`${u}t`, [[0, c.edge, 0.16], [1, c.edge, 0]], floor, floor + 26),
    svg: rect(0, 0, w, floor, p.url('v')) + rect(0, floor, w, high - floor, c.dark) + rect(0, floor, wide, 26, p.url('t')) + rect(0, floor, wide, 1, c.edge, 'opacity=".4"') +
      `<g transform="translate(${x} ${y}) scale(${size / 100})">${emblem(p)}</g>`,
  }
}

// Up to so many steps of a plan have a mark each. With some hundred marks the app takes the picture no more, and the display stands still without
// a word. Beyond it a mark stands for several steps anyway, and half as many have room in every skin
const MARKS = 100
const marksFor = steps => marksOf(steps, steps.n > MARKS ? MARKS / 2 : MARKS, 1)

// What a scene is drawn from. `n`, `done` and `now` are its marks, the words and the figures count the steps themselves. `move` is a still one for a picture in which nothing moves
const start = (s, w, { font, look }, { face, low, clock, isStill }) => {
  const mode = modeOf(s), c = look[mode], isSmall = isNarrow(w)
  const css = []
  const url = id => `url(#${u}${id})`
  // The timing of a stretch of `s` seconds, and the delay that puts a movement of `d` seconds where it is at `clock`
  const beat = s => `steps(${s * FPS})`
  const lag = (d, more = 0) => `-${((Math.round(clock / 1000 * FPS) / FPS + more) % d).toFixed(3)}s`
  // One movement, all on the one beat because each step is a new image for the graphics card, whatever moves in it: `at(k)` is the css at the part k
  // (0 to 1) of its `s` seconds, asked at `n` + 1 points; between two of them it goes in even steps. Answers the attribute for what moves.
  // Outside of the work a movement goes once and rests for three times as long, all of a picture in the same moments: a picture that never
  // pauses keeps the graphics card at nearly 1 %, whatever moves in it. Not one that pauses by itself, nor one that would freeze (`isFlow`).
  // `round`: how often it goes then; a picture that is dear to paint takes a longer one
  const move = (name, s, n, at, isFlow = s > 4, round = s > 2 ? 16 : 8) => {
    if (isStill) return ''
    const marks = Array.from({ length: n + 1 }, (_, i) => at(i / n))
    const isResting = mode !== 'work' && !isFlow && marks.filter((m, i) => i && m !== marks[i - 1]).length >= n / 4, whole = isResting ? round : s
    css.push(`.${u}${name}{animation:${u}${name} ${whole}s ${beat(s / n)} ${lag(whole)} infinite}@keyframes ${u}${name}{${marks.map((m, i) => `${+((i / n) * (s / whole) * 100).toFixed(4)}%{${m}}`).join('')}${isResting ? `100%{${marks[n]}}` : ''}}`)
    return `class="${u}${name}"`
  }
  const shine = (x, y, rx, ry, a) => oval(x, y, rx, ry, url('g'), `opacity="${a}"`)
  return {
    s, w, face, low, mode, c, isSmall, font, edge: isSmall ? 14 : 22, ...marksFor(stepsOf(s)), css, url, beat, lag, move, shine,
    // The line under a figure: light, but on a bright ground, where the letters are dark, like them
    glint: (x, y, wide, ink = c.value) => rect(x, y, wide, 2, c.glint ?? (isBright(ink) ? c.bulb : ink), 'rx="1"') + shine(x + wide / 2, y + 1, wide * 0.7, 7, 0.8),
    // The same words lit and with an arrow, in the same place: a text that hangs on its middle or its end keeps hanging there and the arrow
    // stands apart, for the letters are set closer than the table of widths says. The tag of a trouble hides what is under it and grows
    arrow: (x, y, t, { anchor, ...o }, fill) => {
      const wide = anchor ? widthOf(t, o.font ?? 'segoe600', o.size, o.track) * (anchor === 'middle' ? 0.5 : 1) : 0
      if (!anchor || isTag(t)) return text(x - wide, y, `${t} ›`, { ...o, fill })
      return text(x, y, t, { ...o, anchor, fill }) + text(x + (anchor === 'middle' ? wide : 0) + o.size * 0.22, y, '›', { ...o, fill })
    },
  }
}

// Every size of letter measures the whole text, so a long one would take seconds: no display shows more than this. The face of the question
// has all of it from `set`
const brief = t => {
  const all = [...(t ?? '')]
  return all.length > 400 ? `${all.slice(0, 400).join('').replace(/\s\S{0,40}$/, '')}…` : t
}

// ---- What moves, apart from what stands still

// Every scale of a screen times every zoom of the app, 1.2 ** (n / 2), reckoned in 32 bits as the browser does: the two must meet in the last digit.
// Only in a picture that takes its scale back does the graphics card move the parts by itself; else each step is painted anew.
// shortcut: seven of the 104 have no such factor or none at 1 / x, and 2.1 fails for a reason unknown; there it costs the processor what it did as one picture and more
const UNZOOM = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3].map(s => many(13, n => {
  const x = Math.fround(s * Math.fround(1.2 ** ((n - 6) / 2)))
  return `@media (resolution:${x}dppx){:root>body>svg{zoom:calc(1/${x})}}`
})).join('')

// Does it show more than 3 new images a second, by its css: the beats at which any of its movements steps, of all beats until they come round
// together; between two marks that look alike nothing steps. Else the one picture is cheaper: a frame with a movement in it makes the browser
// tick at the pace of the screen, in a pause too. The clock only shifts all of it, so the answer is the same at any time.
// shortcut: a copy that starts later (`animation-delay`) is not counted; the tests reckon with it and tell when that turns an answer
const gcd = (a, b) => (b ? gcd(b, a % b) : a)
const isLively = css => {
  const frames = new Map([...css.matchAll(/@keyframes (\w+)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].map(m => m.slice(1)))
  const moves = [...css.matchAll(/animation:(\w+) ([\d.]+)s steps\((\d+)\) -([\d.]+)s/g)].map(([, name, s, n, lag]) => {
    const looks = new Map([[0, '']]), long = Math.round(s * FPS), beats = new Set()
    for (const [, marks, look] of frames.get(name).matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const k of marks.split(',')) looks.set(k === 'to' ? 100 : parseFloat(k), look)
    if (!looks.has(100)) looks.set(100, looks.get(0))
    const marks = [...looks].sort((a, b) => a[0] - b[0])
    for (const [i, [to, look]] of marks.entries()) if (i && look !== marks[i - 1][1]) for (let j = 1; j <= n; j++) beats.add((Math.round((mix(marks[i - 1][0], to, j / n) / 100 * s - lag) * FPS) + long) % long)
    return { long, beats }
  })
  const isMany = (count, long) => count / long * FPS > 3
  if (moves.some(m => isMany(m.beats.size, m.long))) return true
  const whole = moves.reduce((a, m) => a * m.long / gcd(a, m.long), 1)
  return isMany(Array.from({ length: whole }, (_, t) => moves.some(m => m.beats.has(t % m.long))).filter(Boolean).length, whole)
}

// The picture as three of the same size, one over the other: `under`, all before the first part that moves; `frame`, from there to the end of
// the last one; `over`, all after it. A group that lies across a border is closed there and opened again behind it, but one whose opacity or
// mask counts for all of it at once stays whole, and so does one with an id, which is there once. Nothing when nothing moves
const cut = (svg, css, moving, [first, rest]) => {
  const all = [], open = []
  for (const m of svg.matchAll(/<(\/?)\w+[^>]*?(\/?)>/g)) {
    if (m[1]) { open.pop().to = m.index + m[0].length; continue }
    const e = { tag: m[0], id: / id="(\w+)"/.exec(m[0])?.[1], from: m.index, to: m.index + m[0].length, up: open.slice(1) }
    all.push(e)
    if (!m[2]) open.push(e)
  }
  const own = all.filter(e => / class="([^"]*)"/.exec(e.tag)?.[1].split(' ').some(name => moving.includes(name)))
  if (!own.length) return
  // A copy of something that moves moves with it
  const copied = own.flatMap(e => [e, ...e.up]).map(e => e.id && `href="#${e.id}"`).filter(Boolean)
  const parts = all.filter(e => own.includes(e) || copied.some(c => e.tag.includes(c))).map(e => e.up.find(g => / (id|opacity|mask|filter)="/.test(g.tag)) ?? e)
  const from = parts[0], to = parts.reduce((a, b) => (b.to > a.to ? b : a))
  const opened = e => e.up.map(g => g.tag).join(''), closed = e => '</g>'.repeat(e.up.length)

  const sources = new Map(all.filter(e => e.id).map(e => [e.id, svg.slice(e.from, e.to)]))
  const usedIn = (body, got = new Set()) => {
    for (const [, a, b] of body.matchAll(/url\(#(\w+)\)|href="#(\w+)"/g)) if (!got.has(a ?? b)) usedIn(sources.get(a ?? b) ?? '', got.add(a ?? b))
    return got
  }
  const picture = (head, rules, body) => `${head}<defs>${[...usedIn(body)].filter(id => !body.includes(` id="${id}"`)).map(id => sources.get(id)).join('')}</defs>${rules}${body}</svg>`
  return {
    under: picture(first, style(''), svg.slice(svg.indexOf('</style>') + 8, from.from) + closed(from)),
    frame: picture(rest, style(UNZOOM + css, moving), opened(from) + svg.slice(from.from, to.to) + closed(to)),
    over: picture(rest, style(''), opened(to) + svg.slice(to.to, -6)),
  }
}

// `look`: the colours of each mode. `scene(p)`: `{ defs, css, svg, emblem, lights }` behind the words, and for the whole main face `words` and
// `things` too; for the compact form and the other faces it may answer nothing. `emblem(p)`: the thing alone, for where the scene does so.
// `thumb(p)`: the still picture for the list of skins, 160 by 72. `place(p)`: where the words of the other faces begin and end, and how far
// under 128 the ground of the bar begins (`drop`). `sheet`: how much a dark sheet under a question covers
export const skin = ({ look, font = ['segoe600', 'segoe700'], scene, emblem, thumb, place, sheet = 0.94 }) => {
  const def = { look, font }
  // `face`: main, or the settings of one thing in place of the words and the figures. `set`: what is set now. `clock`: the time in ms, so that
  // a new drawing goes on where the last one was. The zones are what can be clicked, in the units of the drawing; `light(key)` is the picture
  // that lies over this one while the pointer is on a zone: only what shines, so this one stays as it is and goes on turning. It is drawn long
  // before it shows and has a clock of its own, so nothing in it moves. `parts()`: the same picture with what moves apart, see `cut`, when much moves
  // `low`: the compact form, of the main face only
  const draw = (state, w = 760, { face = 'main', set = {}, clock = 0, low: isCompact = false } = {}) => {
    const s = { ...state, ask: brief(state.ask), plan: { ...state.plan, note: brief(state.plan.note) } }
    const p = start(s, w, def, { face, low: isCompact && face === 'main', clock })
    const { low, mode, c, isSmall, edge, url } = p
    if (low) {
      const x = 78, name = { font: font[0], size: 12.5 }, value = { font: font[1], size: 18 }
      const rowIn = (part, o) => rowOf(s, 0, (w - edge - x) * part, { name, value, gap: [isSmall ? 12 : 16, 24], pad: 6, ...o }), all = figuresOf(s, 9, ['minor', 'chats'])
      let row = rowIn(w < 540 ? 0.46 : 0.56)
      // Where a warning would have to go, the warnings stand alone, closer, and take a little of the room of the words
      const hot = all.filter(i => i.isHot)
      if (!hot.every(i => row.some(o => o.key === i.key))) row = rowIn(0.6, { skip: all.filter(i => !i.isHot).map(i => i.key), gap: [12, 12], pad: 5 })
      const shift = w - edge - row.at(-1).left - row.at(-1).width
      p.things = pairs(p, row.map(i => ({ ...i, x: i.x + shift, left: i.left + shift })), 41, { name, value, fill: c.ink, soft: c.soft })
      p.words = sayLow(s, x, 4, p.things[0].left - 20 - x, 46, { font, ink: c.ink, soft: c.soft })
    } else if (face !== 'main') {
      const { x = isSmall ? 116 : w < 700 ? 168 : 186, end = w - edge, drop = 0 } = place?.(p) ?? {}
      p.words = { ...faceOf(s, face, set, { x, room: end - x, drop, isSmall, c, mode, font, sheet }), left: x, head: w, end: w }
      p.things = []
    }
    const bar = barOf(set, face, { c, mode, w, edge, top: low ? 74 : (p.words?.high ?? H) - 1, low })
    const high = p.high = bar.high
    const drawn = scene(p) ?? plain(p, emblem)
    const { words = p.words, things = p.things } = drawn

    const zone = (key, label, x, y, wide, tall) => ({ key, label, x: +x.toFixed(2), y: +y.toFixed(2), w: +wide.toFixed(2), h: +tall.toFixed(2) })
    const zones = [zone('wheel', low ? 'Full size' : face === 'main' ? 'More' : 'Back', ...drawn.emblem), ...[...bar.zones, ...(words.zones ?? [])].map(z => zone(z.key, z.label, z.x, z.y, z.w, z.h))]
    if (face === 'main') {
      const places = things.filter(i => OPENS[i.key]).map(i => ({ ...i, label: OPENS[i.key], wish: 6 }))
      if (s.ask && !NO_QUESTION.test(s.ask)) places.unshift({ ...words, key: 'ask', label: 'Read the question', wish: 9, width: Math.min(words.end, w - 13) - words.left })
      for (const i of places) {
        // A place reaches a little beyond its letters, but not over the half of the way to its neighbour in the same line
        const beside = places.filter(o => o !== i && o.y < i.y + i.h && i.y < o.y + o.h)
        const reach = gaps => Math.max(0, Math.min(i.wish, ...gaps.map(gap => gap / 2 - 0.01)))
        const [left, right] = [reach(beside.filter(o => o.left < i.left).map(o => i.left - o.left - o.width)), reach(beside.filter(o => o.left > i.left).map(o => o.left - i.left - i.width))]
        zones.push(zone(i.key, i.label, i.left - left, i.y, i.width + (left + right), i.h))
      }
    }

    const css = (drawn.css ?? '') + p.css.join('')
    const moving = [...css.matchAll(/((?:\.\w+,?)+)\{animation:/g)].flatMap(m => m[1].split(',')).map(name => name.slice(1))
    // A figure with something that moves in it comes before the words and the others, so that none of them lies between two moving parts
    const figures = isMoving => things.map(i => i.svg).filter(t => moving.some(name => t.includes(`class="${name}"`)) === isMoving).join('')
    const head = open(s, w, high)
    const svg = head + `<defs>${drawn.defs ?? ''}</defs>` + style(css, moving) + drawn.svg + figures(true) + words.svg + figures(false) + bar.svg + '</svg>'

    // ---- the light under the pointer
    const lights = {
      wheel: () => {
        const [x, y, wide, tall] = drawn.emblem, cx = x + wide / 2, ground = y + tall - 10
        return {
          defs: glow(`${u}j`, [[0, c.dark, 0.95], [0.55, c.dark, 0.8], [1, c.dark, 0]]),
          body: p.shine(cx, y + tall / 2, wide * 0.7, tall * 0.7, 0.6) + (low ? rect(x, y, wide, tall, '#fff', `rx="8" fill-opacity=".12" stroke="${c.ink}" stroke-opacity=".5"`) : oval(cx, ground - 5, 46, 15, url('j')) + text(cx, ground, face === 'main' ? 'More ›' : '‹ Back', { size: 15, font: 'segoe700', fill: isBright(c.dark) ? c.edge : '#fff', anchor: 'middle' })),
        }
      },
      ask: () => {
        const { x, y, t, size, font, anchor } = words.turn
        return mode === 'alert' ? litTag(p.arrow(x, y, t, { size, font, anchor }, '#fff')) : p.shine(anchor ? x : x + 44, y - size * 0.36, 78, 17, mode === 'ask' ? 0.9 : 0.35) + p.arrow(x, y, t, { size, font, anchor }, c.ink)
      },
      ...Object.fromEntries(things.map(i => [i.key, i.light])), ...drawn.lights, ...words.lights, ...bar.lights,
    }
    const light = key => {
      const got = lights[key]?.() ?? ''
      const { defs = '', body } = typeof got === 'string' ? { body: got } : got
      const shines = body.includes(url('g')) ? glow(`${u}g`, [[0, c.bulb, mode === 'ask' ? 0.75 : 0.55], [0.5, c.halo, 0.22], [1, c.halo, 0]]) : ''
      return `${open(null, w, high)}<defs>${shines}${defs}</defs>${style('')}${body}</svg>`
    }
    return { svg, high, zones, light, parts: () => isLively(css) ? cut(svg, css, moving, [head, open(null, w, high)]) : undefined }
  }
  // The still picture for a list of skins: what makes the display known at a glance, in the colours of the state, without words and figures
  const small = s => {
    const [w, high] = THUMB
    return open(null, w, high) + style('') + thumb({ ...start(s, w, def, { face: 'main', low: true, clock: 0, isStill: true }), high }) + '</svg>'
  }
  return { draw, thumb: small }
}
// The size of the still picture
export const THUMB = [160, 72]

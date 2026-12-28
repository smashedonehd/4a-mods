// 15: the chess clock. The lever stands up and the hand ticks on the side of the one who is on turn, his at the left, the other one at the right
import { flat, many, oval, rect, skin, u } from '../base.mjs'
import { block, f1, figuresOf, fit, glow, grad, isLongAsk, text, widthOf, wordsOf } from '../kit.mjs'

const F = 'franklin400'
// left, right: the two faces [upper colour, lower colour, letters, soft letters]; body: the case; key: the lit end of the lever; chip: a figure in trouble
const DARK = ['#1b2027', '#0c0f13', '#eef2f6', '#a4aeba']
const LOOK = {
  work: { left: DARK, right: ['#1f58b8', '#113a87', '#fff', '#eaf2ff'], body: ['#454b55', '#1c1f25'], back: ['#0c1119', '#1a2230'], key: '#5aa2ff', chip: ['#d81e27', '#fff'],
    ground: ['#2460c4', '#1a4fa8', '#113a87'], ink: '#fff', soft: '#dbe7fb', name: '#a4aeba', value: '#eef2f6', hot: '#d81e27', hotInk: '#fff', dark: '#14171b', edge: '#e4ebf5', bulb: '#fff', halo: '#a9cbff' },
  ask: { left: ['#fffdf4', '#ffe9b0', '#1c1709', '#5b4a1c'], right: DARK, body: ['#5e523c', '#2a2417'], back: ['#17120a', '#3a2d14'], key: '#ffc93a', chip: ['#d81e27', '#fff'],
    ground: ['#fffdf4', '#fff4d4', '#ffe9b0'], ink: '#1c1709', soft: '#5b4a1c', name: '#a4aeba', value: '#eef2f6', hot: '#c1121c', hotInk: '#fff', dark: '#1f1a10', edge: '#ffe08a', bulb: '#ffd75e', halo: '#ffe9a8' },
  alert: { left: ['#cd1b25', '#9c0b15', '#fff', '#fff3f2'], right: DARK, body: ['#5a2b2e', '#271012'], back: ['#170506', '#34090c'], key: '#ff5a55', chip: ['#fff', '#a90d16'],
    ground: ['#cd1b25', '#b8131d', '#9c0b15'], ink: '#fff', soft: '#fff3f2', name: '#a4aeba', value: '#eef2f6', hot: '#fff', hotInk: '#a90d16', dark: '#1d0b0d', edge: '#ffe9e7', bulb: '#ffd9d4', halo: '#ff8a80' },
  done: { left: ['#12965e', '#066540', '#fff', '#dcf7ea'], right: ['#0b6a45', '#054a2e', '#fff', '#cdeedd'], body: ['#2b5140', '#10241a'], back: ['#04140d', '#0a2f1f'], key: '#3ddc97', chip: ['#fff', '#a90d16'],
    ground: ['#12965e', '#0c7e4f', '#066540'], ink: '#fff', soft: '#dcf7ea', name: '#cdeedd', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#0b1a13', edge: '#dff5ea', bulb: '#e6fff2', halo: '#7fe0b4' },
}
// Whose clock runs: his when all is done or a question waits, a trouble at work is on the other side
const isHis = ({ s, mode }) => mode === 'done' || Boolean(s.ask)
const STEEL = grad(`${u}m`, [[0, '#f4f6f8'], [0.5, '#b9c0c9'], [1, '#6d7580']])
const DIAL = glow(`${u}d`, [[0, '#fff'], [0.75, '#f3efe6'], [1, '#d9d3c6']])

// A dial of the radius r around 0 0. The one that runs is lit and its hand ticks once a second; in a trouble it is four minutes to twelve:
// the flag is lifted already and falls at the full hour
const dialOf = (p, r, isOn, isRunning) => {
  const { mode } = p, isAlert = mode === 'alert' && isOn, ink = isOn ? '#1a1c20' : '#7d8794'
  const hand = (deg, long, wide) => `<path d="M0 0V${-long}" transform="rotate(${deg})" stroke="${ink}" stroke-width="${wide}" stroke-linecap="round"/>`
  if (isRunning) p.css.push(`.${u}h{animation:${u}h 60s steps(60) ${p.lag(60)} infinite}@keyframes ${u}h{to{transform:rotate(360deg)}}`)
  return `<g transform="scale(${f1((r / 23) * 100) / 100})">${oval(0, 1.8, 25.5, 25.5, '#000', 'fill-opacity=".32"')}${oval(0, 0, 24.6, 24.6, `url(#${u}m)`)}${oval(0, 0, 22.4, 22.4, isOn ? `url(#${u}d)` : '#1a1f26')}` +
    `<path d="${many(12, i => { const [x, y] = [Math.sin(i * Math.PI / 6), -Math.cos(i * Math.PI / 6)], a = i % 3 ? 18.6 : 16.4; return `M${f1(x * a)} ${f1(y * a)}L${f1(x * 20.6)} ${f1(y * 20.6)}` })}" stroke="${ink}" stroke-width="1.700"/>` +
    (isAlert ? hand(-24, 17.5, 2.4) + hand(-2, 10, 3.2) : hand(54, 16.5, 2.4) + hand(-56, 10.5, 3.2)) +
    (isAlert ? `<path d="M1.500 -18.500L16.500 -13.500 12.500 -4.500Z" fill="#e0222c" stroke="#8c0911" stroke-width=".9" stroke-linejoin="round"/>${oval(1.5, -18.5, 2, 2, '#1a1c20')}` : '') +
    (isOn ? `<g ${isRunning ? `class="${u}h"` : ''}><path d="M0 5.500V-18.500" stroke="${mode === 'done' ? '#0a7a4b' : '#d81e27'}" stroke-width="1.300" stroke-linecap="round"/></g>` : '') + oval(0, 0, 2.6, 2.6, ink) +
    // The light on the glass
    `<path d="M-17.500 -10A20.200 20.200 0 0 1 -4 -19.700" fill="none" stroke="#fff" stroke-opacity="${isOn ? 0.9 : 0.35}" stroke-width="1.500" stroke-linecap="round"/></g>`
}
const isRunningAt = mode => mode !== 'done'

// The whole clock, small: two dials in a case and the lever, up on the side that is on turn. `dx`: how far the dials stand from the middle
const clockOf = (p, dx, r, [top, y, foot], half) => {
  const { mode, c } = p, his = isHis(p), isOver = mode === 'done'
  const tilt = isOver ? 0 : (his ? 1 : -1) * 4.5
  const end = (x, isOn) => rect(x - 12, top - 5, 24, 8, isOn ? c.key : '#6f7783', 'rx="3.500"') + `<path d="M${x - 9} ${top - 4}h18" stroke="#fff" stroke-opacity=".6"/>`
  return rect(-dx - 3, top, 6, y - top, `url(#${u}m)`) + rect(dx - 3, top, 6, y - top, `url(#${u}m)`) + `<path d="M-9 ${y - 5}L-4 ${top - 1}H4L9 ${y - 5}Z" fill="${c.body[0]}"/>` +
    `<g transform="rotate(${tilt} 0 ${top})">${rect(-dx - 8, top - 2.5, dx * 2 + 16, 4.5, `url(#${u}m)`, 'rx="2"')}${end(-dx, isOver || his)}${end(dx, isOver || !his)}</g>` + oval(0, top, 3, 3, '#22262c', 'stroke="#c9ced6"') +
    `<rect x="${-half}" y="${y - 6}" width="${half * 2}" height="${foot - y + 6}" rx="7" fill="url(#${u}b)" stroke="#fff" stroke-opacity=".28"/>` +
    [-1, 1].map(side => { const isOn = isOver || (side < 0) === his; return `<g transform="translate(${side * dx} ${(y - 6 + foot) / 2})">${dialOf(p, r, isOn, isOn && isRunningAt(mode))}</g>` }).join('')
}
const caseOf = c => grad(`${u}b`, [[0, c.body[0]], [0.12, c.body[0]], [1, c.body[1]]])
const emblem = p => `<defs>${STEEL}${DIAL}${caseOf(p.c)}</defs>${clockOf(p, 24, 19.5, [-31, -13, 48], 49)}`

const scene = p => {
  if (p.low || p.face !== 'main') return
  const { s, w, mode, c, isSmall, high, move, url } = p
  const his = isHis(p)
  const [left, right] = mode === 'alert' && !his ? [c.right, c.left] : [c.left, c.right]
  const [T, B] = [42, 168] // the faces, from top to bottom
  const E = isSmall ? 6 : 10, pad = isSmall ? 8 : 12, lean = isSmall ? 10 : 15
  const hasTasks = s.plan.steps > 0
  const isLong = mode !== 'alert' && isLongAsk(s)
  const J = Math.round(w * (his ? (isSmall ? (isLong ? 0.64 : 0.6) : hasTasks ? 0.65 : w < 560 ? 0.64 : w < 700 ? 0.68 : 0.72) : isSmall ? 0.39 : w < 700 ? 0.34 : 0.3))
  const faceL = `M${E + 8} ${T}H${J + lean - 3}L${J - lean - 3} ${B}H${E + 8}Q${E} ${B} ${E} ${B - 8}V${T + 8}Q${E} ${T} ${E + 8} ${T}Z`
  const faceR = `M${J + lean + 3} ${T}H${w - E - 8}Q${w - E} ${T} ${w - E} ${T + 8}V${B - 8}Q${w - E} ${B} ${w - E - 8} ${B}H${J - lean + 3}Z`
  const L = [E + pad, J - lean - 3 - (isSmall ? 6 : 12)], R = [J + lean + 3 + (isSmall ? 8 : 14), w - E - pad]

  // The figures as a list in the quiet face, name at the left, value at the right. A row is 26 px high, of five those that cannot be clicked a little less
  const S = isSmall ? 14 : 16
  const plate = (x, y, wide, tall, ink) => rect(x, y, wide, tall, ink, 'rx="3" fill-opacity=".2"')
  const named = (x, y, t, size, fill) => text(x, y, t, { size, font: F, fill }) + text(x + widthOf(t, F, size) + 5, y, '›', { size: size * 1.15, font: 'segoe700', fill })
  const list = (items, [a, b], f) => {
    const tall = i => items.length > 4 && ['week', 'minor', 'chats'].includes(i.key) ? 24 : 26
    const all = items.reduce((sum, i) => sum + tall(i), 0)
    // The longest warning and its value stand apart in a narrow face too
    const Z = Math.max(13, Math.min(S, ...items.map(i => (S * (b - a - 6)) / (widthOf(i.name, F, S) + widthOf(i.value, F, S)))))
    // Under them stand the tasks, else they stand in the middle of the face
    let to = his && hasTasks ? T + 3 : (T + B - all) / 2
    return items.map(i => {
      const top = to, y = top + tall(i) / 2 + Z * 0.36, chip = more => rect(a - 6, top + tall(i) / 2 - 9.5, b - a + 12, 19, more, 'rx="3"')
      to += tall(i)
      const value = fill => text(b, y, i.value, { size: Z, font: F, fill, anchor: 'end' })
      return {
        key: i.key, left: a, width: b - a, y: top, h: tall(i),
        svg: (i.isHot ? chip(c.chip[0]) : '') + text(a, y, i.name, { size: Z, font: F, fill: i.isHot ? c.chip[1] : f[3] }) + value(i.isHot ? c.chip[1] : f[2]),
        light: () => (i.isHot ? chip(c.chip[0]) + rect(a - 6, top + tall(i) / 2 - 9.5, b - a + 12, 19, 'none', `rx="3" stroke="${c.key}" stroke-width="2"`) : plate(a - 6, top + tall(i) / 2 - 11, b - a + 12, 22, f[2])) + named(a, y, i.name, Z, i.isHot ? c.chip[1] : f[2]) + value(i.isHot ? c.chip[1] : f[2]),
      }
    })
  }
  const { label, head, sub } = wordsOf(s)
  const LOW = B - 11 // the last line in both faces
  const tasks = figuresOf(s).find(i => i.key === 'plan')
  const big = tasks && fit(tasks.value, F, { width: his ? R[1] - R[0] - widthOf('Tasks', F, S) - 22 : 150, max: isSmall ? 36 : his ? 40 : 44, min: 18, lines: 1 }).size
  const wideBig = tasks ? widthOf(tasks.value, F, big) : 0
  // Their name at the left edge of the quiet face, over the number in the lit one, beside it where that is narrow, with room for the arrow
  const [nx, ny] = his ? [R[0], LOW] : isSmall ? [R[1] - wideBig - 17 - widthOf('Tasks', F, S), LOW] : [R[1] - wideBig + 1, LOW - big * 0.72 - 9]
  const number = tasks && text(R[1], LOW, tasks.value, { size: big, font: F, fill: right[2], anchor: 'end' })
  const count = tasks && {
    key: 'plan', left: nx, width: R[1] - nx, ...(his || isSmall ? { y: B - 45, h: 44 } : { y: ny - S, h: B - 2 - ny + S }),
    svg: number + text(nx, ny, 'Tasks', { size: S, font: F, fill: right[3] }),
    light: () => { const top = (his || isSmall ? LOW - big * 0.72 : ny - S * 0.72) - 7; return plate(nx - 6, top, R[1] - nx + 12, LOW + 7 - top, right[2]) + number + named(nx, ny, 'Tasks', S, right[2]) },
  }
  const others = (max, extra) => figuresOf(s, max, extra).filter(i => i.key !== 'plan')

  // The words in the lit face, in its corner the dial that runs; small over a long question
  const [a, b] = his ? L : R
  const f = his ? left : right
  const isBig = mode === 'ask' || mode === 'done', isAsked = isLong && mode === 'ask'
  const r = isAsked ? (isSmall ? 12 : 14) : isSmall ? 14 : 22
  const [fx, fy] = [his ? J + lean - r - (isSmall ? 14 : 22) - (isAsked ? 4 : 0) : w - E - r - (isSmall ? 9 : 14), T + r + (isSmall && !isAsked ? 5 : 7)]
  let words, turn, wide
  if (isAsked) {
    // The question is the big line then, "Your turn" stands small over it
    const h1 = fit(head, F, { width: b - a, max: 34, min: 15, lines: isSmall ? 4 : 3, height: 82, keep: 0.95 })
    turn = { x: a, y: T + 24, t: label, size: isSmall ? 18 : 21, font: F }
    words = text(a, turn.y, label, { size: turn.size, font: F, fill: f[2] }) + block(a - 1, T + 36 + h1.size * 0.76 + (82 - h1.lines.length * h1.lead) / 2, h1, { font: F, fill: f[2] })
    wide = h1.width
  } else if (isBig) {
    const h1 = fit(mode === 'ask' ? label : head, F, { width: fx - r - 8 - a, max: (isSmall ? 46 : 70) * (isLong ? 0.72 : 1), min: 26, lines: 1 })
    const h2 = fit(mode === 'ask' ? head : sub, F, { width: b - a, max: isSmall ? 21 : 27, min: isLong ? 15 : 16, lines: isLong ? 3 : 2, height: isLong ? 62 : 52, keep: isLong ? 0.95 : 0.72 })
    const y = 105 + (h1.size * 0.72 - h2.lines.length * h2.lead - 6) / 2
    words = block(a - 2, y, h1, { font: F, fill: f[2], track: -0.5 }) + block(a, y + 8 + h2.size, h2, { font: F, fill: f[2] })
    turn = { x: a, y: y + 8 + h2.size + (h2.lines.length - 1) * h2.lead, t: h2.lines.at(-1), size: h2.size, font: F }
    wide = Math.max(h1.width, h2.width)
  } else {
    const isAlert = mode === 'alert'
    // Whose face it is, where there is room for it beside the label
    const own = his || isSmall ? 0 : widthOf('Claude', F, S) + 12
    const line = fit(label, F, { width: fx - r - 16 - a - own, max: S, min: 14, lines: 1 })
    const side = !his && tasks && !isSmall ? Math.max(wideBig, widthOf('Tasks', F, S)) + 32 : 0
    let low = his || side ? LOW : 123 // the last line the words may stand on
    const h2 = isAlert && fit(sub, F, { width: b - a - side, max: isSmall ? 15 : 18, min: 14, lines: 1 })
    let h1 = fit(head, F, { width: b - a - side, max: isSmall ? 30 : isAlert ? 42 : 46, min: isSmall ? 18 : 22, lines: side && !isAlert ? 3 : 2, height: low - 76 - (h2 ? 22 : 0), lead: 1.1 })
    // The long name of an agent goes on beside the number of the tasks, which leaves the room of one line more
    if (isAlert && (h1.isCut || (low < LOW && h1.lines.length > 1))) {
      low = Math.max(low, 136)
      h1 = fit(head, F, { width: b - a - side, max: 30, min: 15, lines: 3, height: low - 100, lead: 1.1, keep: 0.9 })
    }
    // A trouble stands at the bottom under the dial, a step in the middle of its room
    const y = low - (h2 ? 24 : (low - 72 - h1.lines.length * h1.lead) / 2 + h1.size * 0.24) - (h1.lines.length - 1) * h1.lead
    words = (own ? text(a, T + 23, 'Claude', { size: S, font: F, fill: f[2] }) : '') + block(a + own, T + 23, line, { font: F, fill: f[3] }) + block(a - 1, y, h1, { font: F, fill: f[2] }) + (h2 ? block(a, low, h2, { font: F, fill: f[2] }) : '')
    turn = { x: a + own, y: T + 23, t: line.lines[0], size: line.size, font: F }
    wide = Math.max(h1.width, line.width)
  }
  const things = [...(his ? list(others(hasTasks ? 4 : 5, []).slice(0, hasTasks ? 3 : 4), R, right) : list(others(5, ['chats']), L, left)), ...(count ? [count] : [])]

  // The lever: down on the side that waits, for it was pressed there, level when the game is over
  const half = w * (isSmall ? 0.4 : 0.43), far = half - 34, mid = w / 2
  const tilt = mode === 'done' ? 0 : ((his ? 1 : -1) * Math.asin(8 / half) * 180) / Math.PI
  const post = (x, isUp) => rect(x - 7, isUp ? 12 : 20, 14, 24, url('m'))
  const end = (x, isOn) => rect(x - 34, 10.5, 68, 13, isOn ? c.key : '#6f7783', 'rx="5"') + `<path d="M${f1(x - 29)} 11.600h58" stroke="#fff" stroke-opacity=".6" stroke-width="1.200"/><path d="M${f1(x - 30)} 22.800h60" stroke="#000" stroke-opacity=".35" stroke-width="1.400"/>`
  const lever = post(mid - far, mode !== 'done' && his) + post(mid + far, mode !== 'done' && !his) + `<path d="M${mid - 24} 35L${mid - 11} 15h22L${mid + 24} 35z" fill="${url('b')}" stroke="#fff" stroke-opacity=".22"/><g transform="rotate(${Math.round(tilt * 100) / 100} ${mid} 18)">${rect(mid - half, 13, half * 2, 8.5, url('m'), 'rx="4"')}${end(mid - far, mode === 'done' || his)}${end(mid + far, mode === 'done' || !his)}</g>${oval(mid, 18, 5, 5, '#22262c', 'stroke="#c9ced6" stroke-width="1.500"')}`
  const press = () => {
    const wide = widthOf('More ›', 'segoe700', 14) + 22
    return `<g transform="rotate(${Math.round(tilt * 100) / 100} ${mid} 18)">${rect(mid - half, 13, half * 2, 8.5, '#fff', 'rx="4" fill-opacity=".55"')}${[-far, far].map(x => rect(mid + x - 34, 10.5, 68, 13, '#fff', `rx="5" fill-opacity=".3" stroke="${c.bulb}" stroke-width="1.500"`)).join('')}</g>` +
      rect(mid - wide / 2, 6, wide, 23, c.dark, `rx="6" stroke="${c.key}" stroke-width="1.500"`) + text(mid, 22.5, 'More ›', { size: 14, font: 'segoe700', fill: '#fff', anchor: 'middle' })
  }

  // The line that says whose turn it is: a line under it, for light alone is lost on the cream
  const ask = () => p.shine(a + 50, turn.y - turn.size * 0.36, 90, 20, 0.6) + named(a, turn.y, turn.t, turn.size, f[2]) + rect(a, turn.y + turn.size * 0.3, widthOf(turn.t, F, turn.size), 2.5, mode === 'ask' ? '#d99a00' : f[2], 'rx="1.200"')

  // Slanted light goes over the right face as long as the work goes on
  const run = 96, slope = (2 * lean) / (B - T)
  const bars = many((w - J) / run + 3, i => `M${f1(J - lean + (i - 2) * run)} ${B}h38l${f1(slope * (B - T) * 1.6)} ${T - B}h-38z`)
  const inset = (d, k) => `<g clip-path="${url(k)}"><path d="${d}" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="5"/><path d="M0 ${T}H${w}V${T + 9}H0Z" fill="${url('t')}"/><path d="M0 ${T}H${w * 0.5}L${w * 0.3} ${B}H0Z" fill="#fff" fill-opacity=".04"/></g><path d="${d}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="1.500"/>`
  return {
    emblem: [mid - half, 2, half * 2, 32], things, lights: { wheel: press, ...(isBig && turn && { ask }) },
    words: { left: a, end: Math.min(b, a + wide), y: T + 2, h: B - T - 4, turn, svg: words },
    defs: STEEL + DIAL + caseOf(c) + flat(`${u}k`, [[0, c.back[0]], [1, c.back[1]]], 0, 40) + grad(`${u}l`, [[0, left[0]], [1, left[1]]]) + grad(`${u}r`, [[0, right[0]], [1, right[1]]]) + grad(`${u}t`, [[0, '#000', 0.35], [1, '#000', 0]]) +
      `<clipPath id="${u}x"><path d="${faceL}"/></clipPath><clipPath id="${u}y"><path d="${faceR}"/></clipPath>`,
    svg: rect(0, 0, w, 60, url('k')) + rect(0, 176, w, high - 176, c.dark) + lever + `<path d="M0 176V44Q0 34 10 34H${w - 10}Q${w} 34 ${w} 44V176Z" fill="${url('b')}"/><path d="M6 34.700H${w - 6}" stroke="#fff" stroke-opacity=".38" stroke-width="1.400"/><path d="M0 176.500H${w}" stroke="#000" stroke-opacity=".5"/>` +
      `<path d="${faceL}" fill="${url('l')}"/><path d="${faceR}" fill="${url('r')}"/>` + (mode === 'work' ? `<g clip-path="${url('y')}"><path ${move('s', 8, 1, k => `transform:translateX(${run * k}px)`)} d="${bars}" fill="#8fc0ff" fill-opacity=".12"/></g>` : '') +
      inset(faceL, 'x') + inset(faceR, 'y') + `<path d="M0 ${B + 1.5}H${w}" stroke="#fff" stroke-opacity=".1"/><g transform="translate(${f1(fx)} ${fy})">${dialOf(p, r, true, isRunningAt(mode))}</g>`,
  }
}

// The two dials as close as one sits before them
const thumb = p => {
  const { c } = p
  return `<defs>${STEEL}${DIAL}${caseOf(c)}${flat(`${u}k`, [[0, c.back[0]], [1, c.back[1]]], 0, 30)}</defs>` + rect(0, 0, 160, 72, `url(#${u}k)`) + `<g transform="translate(80 0)">${clockOf(p, 38, 23, [9, 20, 80], 90)}</g>`
}

export const chessClock = skin({ look: LOOK, font: [F, F], scene, emblem, thumb })

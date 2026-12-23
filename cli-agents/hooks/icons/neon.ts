import type { Subject } from '../../types'
import type { IconStyle } from './index'

// Neon signs: the finished share is how much of the outline glows, the rest is unlit glass.

// halo, tube and its hot middle
type Glow = [string, string, string]
type Sign = {
  main: Glow
  accent: Glow
  back: string
  seams: string
  /** The outline in the order it lights up: a tube, where in the whole share it starts, and its own share. */
  outline: [path: string, start: number, share: number][]
  /** The tube of `outline` that comes loose in `fail`, how it hangs, and where it sparks. */
  loose: { tube: number; hang: string; x: number; y: number }
  /** Accent tubes that stay lit. */
  steady: string[]
  /** Accent tubes that switch, each by its own class. */
  moving: [name: string, path: string][]
  clips: [x: number, y: number, angle: number][]
  /** What still glows in `quiet`. */
  ember: [x: number, y: number]
}

const heart = (r: number) =>
  `M48 ${54 + r * 0.95}C${48 - r * 0.75} ${54 + r * 0.3} ${48 - r} 54 ${48 - r} ${54 - r * 0.35}a${r / 2} ${r / 2} 0 0 1 ${r}-${r * 0.12}a${r / 2} ${r / 2} 0 0 1 ${r} ${r * 0.12}C${48 + r} 54 ${48 + r * 0.75} ${54 + r * 0.3} 48 ${54 + r * 0.95}Z`

// both wheels' three spokes, turned by `deg`
const spokes = (deg: number) => {
  const spoke = (x: number, turn: number) => {
    const angle = ((deg + turn) * Math.PI) / 180
    return `M${x} 72l${(6 * Math.sin(angle)).toFixed(1)} ${(-6 * Math.cos(angle)).toFixed(1)}`
  }
  return [25, 71].map(x => [0, 120, 240].map(turn => spoke(x, turn)).join('')).join('')
}

const SIGNS: Record<Subject, Sign> = {
  cabin: {
    main: ['#0fd35c', '#22ec78', '#a6ffca'],
    accent: ['#ff1467', '#ff3d8a', '#ffb3d1'],
    back: 'M24 34 48 14 72 34V82q0 5-5 5H29q-5 0-5-5Z',
    seams: 'M36 26V86M48 16V86M60 26V86',
    // the roof goes on where the walls end, over the right eave, so the lit part stays in one piece
    outline: [['M24 40V82q0 5 5 5H67q5 0 5-5V40', 0, 0.56], ['M82 35 50 10', 0.56, 0.22], ['M50 10q-2-1.500-4 0L14 35', 0.78, 0.22]],
    loose: { tube: 1, hang: 'rotate(32 50 10)', x: 66, y: 50 },
    steady: ['M62 70V77'],
    moving: [['heart-small', heart(4.5)], ['heart-big', heart(11)]],
    clips: [[24, 64, 90], [72, 64, 90], [29, 23.3, -38], [67, 23.3, 38]],
    ember: [48, 58],
  },
  van: {
    main: ['#ff8400', '#ff9d12', '#ffd98f'],
    accent: ['#00b4e0', '#12d4f2', '#b0f4ff'],
    back: 'M13 70q-4 0-4-4V32q0-8 8-8H66q4.500 0 6.500 4L79.500 43q1 2 3 3.200 4.500 2.300 4.500 7.300V66q0 4-4 4Z',
    seams: '',
    outline: [
      ['M13 70q-4 0-4-4V32q0-8 8-8H19', 0, 0.24],
      ['M19 24H58M24 15H52', 0.24, 0.33],
      ['M58 24H66q4.500 0 6.500 4L79.500 43q1 2 3 3.200 4.500 2.300 4.500 7.300V66q0 4-4 4', 0.57, 0.35],
      ['M39 70H57', 0.92, 0.08],
    ],
    loose: { tube: 1, hang: 'rotate(19 19 24)', x: 58, y: 36 },
    steady: [
      'M22 36H46q2.500 0 2.500 2.500v6.500q0 2.500-2.500 2.500H22q-2.500 0-2.500-2.500v-6.500q0-2.500 2.500-2.500ZM60 36h4q1.800 0 2.600 1.600l3.700 7.200q1.200 2.700-1.800 2.700H60q-2 0-2-2v-7.500q0-2 2-2Z',
      'M16 72a9 9 0 1 0 18 0a9 9 0 1 0-18 0M62 72a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
    ],
    moving: [['spokes-0', spokes(0)], ['spokes-1', spokes(40)], ['spokes-2', spokes(80)]],
    clips: [[9, 50, 90], [30, 19.5, 0], [46, 19.5, 0], [87, 59, 90]],
    ember: [25, 72],
  },
  sheet: {
    main: ['#1670ff', '#3390ff', '#b0d6ff'],
    accent: ['#ffa53d', '#ffdca0', '#fff8ea'],
    back: 'M58 9H25Q18 9 18 16V80Q18 87 25 87H71Q78 87 78 80V29Z',
    seams: '',
    outline: [
      ['M48 87H25Q18 87 18 80V48', 0, 0.23],
      ['M18 48V16Q18 9 25 9H58L78 29', 0.23, 0.35],
      ['M78 29V80Q78 87 71 87H48', 0.58, 0.29],
      ['M58 9V24Q58 29 63 29H78', 0.87, 0.13],
    ],
    loose: { tube: 2, hang: 'rotate(-13 48 87)', x: 66, y: 33 },
    steady: ['M30 26H45'],
    moving: [['line-0', 'M30 40H66'], ['line-1', 'M30 52H60'], ['total', 'M43 70H64']],
    clips: [[18, 32, 90], [18, 64, 90], [78, 46, 90], [78, 70, 90]],
    ember: [64, 70],
  },
  terminal: {
    main: ['#7f2bff', '#9d52ff', '#d8bbff'],
    accent: ['#0fd35c', '#22ec78', '#b9ffd6'],
    back: 'M17 16H79Q87 16 87 24V72Q87 80 79 80H17Q9 80 9 72V24Q9 16 17 16Z',
    seams: '',
    outline: [
      ['M9 33V72Q9 80 17 80H48', 0, 0.235],
      ['M48 80H79Q87 80 87 72V33', 0.235, 0.235],
      ['M87 33V24Q87 16 79 16H17Q9 16 9 24V33', 0.47, 0.3],
      ['M9 33H87', 0.77, 0.23],
    ],
    loose: { tube: 3, hang: 'rotate(17 9 33)', x: 83, y: 57 },
    steady: ['M24 45 38 56.500 24 68'],
    moving: [['cursor', 'M49 68H68']],
    clips: [[9, 56, 90], [87, 56, 90], [30, 80, 0], [66, 80, 0]],
    ember: [68, 68],
  },
}

const TUBE = 5.6
// The glow is a stack of wide faint strokes: how much wider than the tube, and how strong
const HALO: [wider: number, opacity: number][] = [
  [13, 0.025], [12, 0.03], [11, 0.035], [10, 0.035], [9, 0.04], [8, 0.045], [7, 0.05], [6, 0.06], [5, 0.07], [4, 0.09], [3, 0.12], [1.8, 0.2],
]

// Tubes have pathLength 100. `before` draws a tube's share lit up to --from, `now` the piece from there to --to.
const css = `
svg{fill:none;stroke-linecap:round;stroke-linejoin:round}
.before{stroke-dasharray:101px 400px;stroke-dashoffset:calc(102px*(1 - clamp(0,(var(--from) - var(--start))/var(--share),1)))}
.now{--f:clamp(0,(var(--from) - var(--start))/var(--share),1);--g:clamp(0,(var(--to) - var(--start))/var(--share),1);stroke-dasharray:calc((var(--g) - var(--f))*100px) 400px;stroke-dashoffset:calc(var(--f)*-100px);opacity:calc((var(--g) - var(--f))*999)}
.main{--1:var(--main1);--2:var(--main2);--3:var(--main3)}
.accent{--1:var(--accent1);--2:var(--accent2);--3:var(--accent3)}
.halo{stroke:var(--1)}
.tube{stroke:var(--2)}
.middle{stroke:var(--3)}
.off{opacity:0}
.strike{animation:strike .9s linear both}
.run .halo{animation:hum 2.7s ease-in-out infinite}
.heart-big{fill:var(--1)}
.run .heart-small{animation:heart-small 1.5s linear infinite}
.run .heart-big{animation:heart-big 1.5s linear infinite}
.run .spokes-0,.run .spokes-1,.run .spokes-2{animation:spokes 1.2s linear infinite}
.run .spokes-1{animation-delay:-.8s}
.run .spokes-2{animation-delay:-.4s}
.run .line-0{animation:line-0 3.9s linear infinite}
.run .line-1{animation:line-1 3.9s linear infinite}
.run .total{animation:total 3.9s linear infinite}
.run .cursor{animation:cursor 1.2s linear -.6s infinite}
.ember{animation:ember 6s ease-in-out infinite}
.sweep{transform:translate(130px,0);animation:sweep 2s ease-in-out .5s both}
.failing{opacity:.6;animation:failing 4.2s linear infinite}
.spark{animation:spark 4.2s linear infinite}
@keyframes strike{0%{opacity:0}9%{opacity:.8}16%{opacity:.12}34%{opacity:.9}44%{opacity:.4}62%,to{opacity:1}}
@keyframes hum{0%,to{opacity:1}35%{opacity:.68}60%{opacity:.92}78%{opacity:.76}}
@keyframes heart-small{0%,50%{opacity:0}55%,95%{opacity:1}to{opacity:0}}
@keyframes heart-big{0%,52%{opacity:1}57%,95%{opacity:0}to{opacity:1}}
@keyframes spokes{0%,30%{opacity:1}36%,96%{opacity:0}to{opacity:1}}
@keyframes line-0{0%,7%{opacity:0}10%,94%{opacity:1}97%,to{opacity:0}}
@keyframes line-1{0%,22%{opacity:0}25%,94%{opacity:1}97%,to{opacity:0}}
@keyframes total{0%,38%{opacity:0}41%,94%{opacity:1}97%,to{opacity:0}}
@keyframes cursor{0%,52%{opacity:1}58%,94%{opacity:0}to{opacity:1}}
@keyframes ember{0%,to{opacity:1}50%{opacity:.35}}
@keyframes sweep{0%{transform:translate(-40px,0)}to{transform:translate(130px,0)}}
@keyframes failing{0%,20%{opacity:.6}23%{opacity:.2}27%,46%{opacity:.55}49%{opacity:.25}53%{opacity:.5}64%{opacity:.18}72%,to{opacity:.6}}
@keyframes spark{0%,22%{opacity:0}23%,25%{opacity:1}28%,58%{opacity:0}59%{opacity:.8}61%,73%{opacity:0}75%,80%{opacity:1}84%,to{opacity:0}}
`

const round = (v: number, digits: number) => +v.toFixed(digits)
const group = (id: string, content: string) => `<g id="${id}">${content}</g>`

// Each draws the tubes of one id in `defs`, `width` wide
const use = (id: string, width: number, rest = '') => `<use href="#${id}" stroke-width="${round(width, 2)}"${rest}/>`
const lit = (id: string, width: number) => use(id, width, ' class="tube"') + use(id, width * 0.56, ' class="middle" opacity=".8"') + use(id, width * 0.27, ' stroke="#fff"')
const unlit = (id: string, width: number) =>
  use(id, width - 0.1, ' stroke="#5f687b"') + use(id, width - 1.2, ' stroke="#434b5b"') + `<g transform="translate(-.8 -.8)">${use(id, 1.3, ' stroke="#b9c3d8" opacity=".6"')}</g>`

const STAR = 'M0-9 1.500-1.500 8 0 1.500 1.500 0 9-1.500 1.500-8 0-1.500-1.500Z'

export const neon: IconStyle = {
  css,
  icon: ({ subject, state, from, to }) => {
    const sign = SIGNS[subject]
    const isRun = state === 'run'
    const isQuiet = state === 'quiet'
    const isDone = state === 'done'
    const isFail = state === 'fail'
    const { loose } = sign

    const outlineTubes = (name = '') =>
      sign.outline
        .map(([path, start, share], i) => {
          const isLoose = isFail && i === loose.tube
          // a start past 1 keeps the loose tube unlit
          return `<path${name && ` class="${name}"`} d="${path}" pathLength="100" style="--start:${isLoose ? 9 : start};--share:${share}"${isLoose ? ` transform="${loose.hang}"` : ''}/>`
        })
        .join('')
    const moving = sign.moving.map(([name, path], i) => ({
      name,
      path,
      id: `moving${i}`,
      width: name.startsWith('spokes') ? 2.8 : name === 'total' ? 8.4 : TUBE,
      // the other frames of the same thing, which only `run` shows
      isHidden: name === 'heart-small' || name === 'spokes-1' || name === 'spokes-2',
    }))
    const glass: [id: string, width: number][] = [['outline', TUBE], ['steady', TUBE], ...moving.filter(m => !m.isHidden).map((m): [string, number] => [m.id, m.width])]

    type Draw = (id: string, width: number) => string
    const halo: Draw = (id, width) =>
      `<g class="halo">${HALO.map(([wider, opacity]) => use(id, round(width + wider * Math.min(1, width / TUBE), 1), ` opacity="${round(opacity * (isDone ? 1.5 : 1), 3)}"`)).join('')}</g>`
    const outline = (draw: Draw) => `<g class="main${isFail ? ' failing' : ''}">${draw('before', TUBE)}<g class="strike">${draw('now', TUBE)}</g></g>`
    const accents = (draw: Draw) =>
      isRun || isDone ? `<g class="accent">${draw('steady', TUBE)}${moving.map(m => `<g class="${m.name}${m.isHidden ? ' off' : ''}">${draw(m.id, m.width)}</g>`).join('')}</g>` : ''

    const colors = [...sign.main.map((c, i) => `--main${i + 1}:${c}`), ...sign.accent.map((c, i) => `--accent${i + 1}:${c}`)].join(';')
    const [backTop, backBottom] = isDone ? [0.6, 0.3] : isRun ? [0.3, 0.12] : [0.12, 0.05]
    const [dot, dotEdge] = isQuiet ? [sign.accent[1], sign.accent[0]] : ['#ffe27a', '#ff9a1f']
    const defs =
      group('outline', outlineTubes()) +
      group('before', outlineTubes('before')) +
      group('now', outlineTubes('now')) +
      group('steady', sign.steady.map(d => `<path d="${d}"/>`).join('')) +
      moving.map(m => group(m.id, `<path d="${m.path}"/>`)).join('') +
      `<linearGradient id="back" x2="0" y2="1"><stop stop-color="${sign.main[0]}" stop-opacity="${backTop}"/><stop offset="1" stop-color="${sign.main[0]}" stop-opacity="${backBottom}"/></linearGradient>` +
      '<linearGradient id="clip" x2="0" y2="1"><stop stop-color="#c3cad8"/><stop offset="1" stop-color="#4a5060"/></linearGradient>' +
      (isDone
        ? '<linearGradient id="sheen"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
          `<mask id="tubes" maskUnits="userSpaceOnUse" x="0" y="0" width="96" height="96"><g stroke="#fff">${glass.map(([id]) => use(id, TUBE + 2)).join('')}</g></mask>`
        : '') +
      (isQuiet || isFail
        ? `<radialGradient id="dot"><stop stop-color="#fff"/><stop offset=".2" stop-color="${dot}"/><stop offset=".45" stop-color="${dotEdge}" stop-opacity=".5"/><stop offset="1" stop-color="${dotEdge}" stop-opacity="0"/></radialGradient>`
        : '')

    return (
      `<svg xmlns="http://www.w3.org/2000/svg" class="${state}" viewBox="0 0 96 96" style="--from:${isQuiet ? to : Math.min(from, to)};--to:${isDone ? 1 : to};${colors}"><defs>${defs}</defs>` +
      `<path d="${sign.back}" fill="url(#back)"/>${sign.seams && `<path d="${sign.seams}" stroke="#0a0f0c" stroke-width="1.4" opacity=".45"/>`}` +
      (isQuiet ? '' : outline(halo)) +
      accents(halo) +
      glass.map(([id, width]) => unlit(id, width)).join('') +
      // in `run` the unlit glass keeps a breath of its colour, so that it reads as still to light up and not as broken
      (isRun ? use('outline', TUBE - 1.2, ` stroke="${sign.main[0]}" opacity=".25"`) : '') +
      (isQuiet ? `<g opacity=".4">${use('before', TUBE, ` stroke="${sign.main[0]}"`)}</g>` : outline(lit)) +
      accents(lit) +
      sign.clips.map(([x, y, angle]) => `<rect x="-1.5" y="-4.3" width="3" height="8.6" rx="1.2" fill="url(#clip)" transform="translate(${x} ${y})rotate(${angle})"/>`).join('') +
      (isQuiet ? `<circle class="ember" cx="${sign.ember[0]}" cy="${sign.ember[1]}" r="7" fill="url(#dot)"/>` : '') +
      (isFail
        ? `<g transform="translate(${loose.x} ${loose.y})"><circle r="2.7" fill="#0a0c10" stroke="#5f687b" stroke-width=".8"/><g class="spark"><circle r="10" fill="url(#dot)"/><path d="${STAR}" fill="#fff"/></g></g>`
        : '') +
      (isDone ? '<g mask="url(#tubes)"><rect class="sweep" x="-14" y="0" width="28" height="96" fill="url(#sheen)"/></g>' : '') +
      '</svg>'
    )
  },
}

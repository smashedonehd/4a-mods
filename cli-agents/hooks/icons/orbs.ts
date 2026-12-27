import type { Subject } from '../../types'
import { moves } from './beat'
import type { IconStyle } from './index'

// Glass orbs: the light inside grows with the finished share. The figure of light tells the subject,
// not a picture of it.

type Palette = { deep: string; main: string; accent: string; bright: string; white: string; tint: string; flood: string }

const PALETTES: Record<Subject, Palette> = {
  cabin: { deep: '#064a34', main: '#22d36e', accent: '#0fb5a0', bright: '#b9ff63', white: '#f3ffdc', tint: '#04332c', flood: '#0db45a' },
  van: { deep: '#7a1f14', main: '#ff8a1c', accent: '#ff4238', bright: '#ffc444', white: '#fff3cf', tint: '#36141a', flood: '#f8590a' },
  sheet: { deep: '#0a2a86', main: '#2b86ff', accent: '#5a4dff', bright: '#67dcff', white: '#eefaff', tint: '#0a1f63', flood: '#3358ff' },
  terminal: { deep: '#4a0f63', main: '#ff4fa8', accent: '#7d4dff', bright: '#ff9be0', white: '#fff0fb', tint: '#33104f', flood: '#7d4dff' },
}

// --time, --beats and --phase are one part's length, the same in beats, and start: see `loopAt`
const css = `
.glow,.tumble,.ring,.spin{mix-blend-mode:screen}
.grow{transform:scale(calc(.16 + .86*var(--to)));animation:grow .95s cubic-bezier(.3,.05,.25,1) both}
@keyframes grow{from{transform:scale(calc(.16 + .86*var(--from)))}}
.lit{opacity:calc(.25 + .75*var(--to));animation:lit .95s both}
@keyframes lit{from{opacity:calc(.25 + .75*var(--from))}}
.flood{opacity:calc(1.4*var(--to) - .8);animation:flood .95s both}
@keyframes flood{from{opacity:calc(1.4*var(--from) - .8)}}
.pulse{opacity:0;animation:pulse 1.1s cubic-bezier(.2,.6,.4,1) both}
@keyframes pulse{0%{transform:scale(.1);opacity:0}25%{opacity:.9}100%{transform:scale(1.15);opacity:0}}
.spin{animation:spin var(--time) steps(var(--beats)) var(--phase) infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.sway{animation:sway var(--time) steps(var(--beats),jump-none) var(--phase) infinite alternate}
@keyframes sway{from{transform:skewX(-9deg) scaleY(.84)}to{transform:skewX(9deg) scaleY(1.08)}}
.rise{opacity:.8;animation:rise var(--time) steps(var(--beats)) var(--phase) infinite}
@keyframes rise{0%{transform:translateY(34px) scale(.6,.5);opacity:0}25%{transform:translateY(17px) scale(.7,.725);opacity:1}50%{transform:translateY(0) scale(.8,.95);opacity:.94}75%{transform:translateY(-17px) scale(.9,1.175);opacity:.64}100%{transform:translateY(-34px) scale(1,1.4);opacity:0}}
.stream{animation:stream var(--time) steps(var(--beats)) var(--phase) infinite}
@keyframes stream{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}
.page{transform:scaleX(var(--rest));animation:page var(--time) steps(var(--beats),jump-none) var(--phase) infinite alternate}
@keyframes page{from{transform:scaleX(1.25)}to{transform:scaleX(.08)}}
.tumble{animation:tumble var(--time) steps(var(--beats),jump-none) var(--phase) infinite alternate}
@keyframes tumble{from{transform:rotate(-9deg) scaleY(.7)}to{transform:rotate(10deg) scaleY(1.3)}}
.core{opacity:calc(1 - .5*var(--to));animation:core 3.125s steps(25,jump-none) infinite alternate}
@keyframes core{from{transform:scale(.8)}to{transform:scale(1.3)}}
.quiet .core{opacity:.7;animation:ember 5.625s steps(45,jump-none) -1s infinite alternate}
@keyframes ember{from{opacity:.35;transform:scale(.6)}to{opacity:.95;transform:scale(.95)}}
.quiet .figure{opacity:.2}
.quiet .figure *{animation-play-state:paused}
.quiet .grow{animation-play-state:running}
.quiet .lit{opacity:.14;animation:none}
.done .orb{transform:translate(48px,45px) scale(.91) translate(-48px,-45px)}
.ring{animation:ring 1.3s cubic-bezier(.2,.8,.2,1) both}
@keyframes ring{from{transform:scale(.8);opacity:0}}
.fail .orb{transform:translate(-.5px,4px) scale(.92)}
.fail .figure{opacity:.75}
.leak{opacity:.9}
${moves('.fail .figure,.leak', 'flicker', { 0: 'opacity:.85', 16: 'opacity:.85', 17: 'opacity:.4', 18: 'opacity:.85', 20: 'opacity:.55', 22: 'opacity:.85', 30: 'opacity:.85' })}
.drift{animation:drift 5.25s steps(42,jump-none) infinite alternate}
@keyframes drift{to{transform:translate(1.2px,-1.6px)}}
`

const round = (v: number) => +v.toFixed(1)
// A loop's length, in quarters of a second or it is no whole number of beats, and how far in it starts. `parts`: its keyframes cut it into as many equal ones
type Loop = (seconds: number, phase: number, parts?: number) => string
const loopAt = (slow: number, fps: number): Loop => (seconds, phase, parts = 1) => `--time:${seconds * slow}s;--beats:${(seconds * slow * fps) / parts};--phase:-${phase}s`

const stop = (offset: number, color: string, opacity: number) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`
type Stop = Parameters<typeof stop>
const radial = (id: string, stops: Stop[], place = '') => `<radialGradient id="${id}" ${place}>${stops.map(s => stop(...s)).join('')}</radialGradient>`

// A gradient across the figure's own space, its three stops spread evenly
type Shade = [color: string, opacity: number]
const beam = (id: string, [x1, y1, x2, y2]: [number, number, number, number], ...shades: [Shade, Shade, Shade]) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${shades.map(([color, opacity], i) => stop(i / 2, color, opacity)).join('')}</linearGradient>`

// `a` to `c` are the bodies of light, `h` the highlights
const BEAMS: Record<Subject, (p: Palette) => string> = {
  cabin: p =>
    beam('a', [0, 0, 0, -84], [p.deep, 0], [p.main, 0.95], [p.bright, 0.3]) +
    beam('b', [0, 0, 0, -76], [p.main, 0], [p.bright, 0.9], [p.white, 0.35]) +
    beam('c', [0, 0, 0, -64], [p.deep, 0], [p.accent, 1], [p.main, 0.15]) +
    beam('h', [0, 0, 0, -40], [p.bright, 0], [p.white, 0.7], [p.white, 0]),
  van: p =>
    beam('a', [-52, 0, 53, 0], [p.accent, 0], [p.main, 1], [p.bright, 0]) +
    beam('b', [-52, 0, 53, 0], [p.deep, 0], [p.accent, 0.95], [p.main, 0]) +
    beam('h', [-48, 0, 50, 0], [p.bright, 0], [p.white, 1], [p.bright, 0]),
  sheet: p =>
    beam('h', [0, -50, 0, 50], [p.bright, 0.2], [p.white, 1], [p.bright, 0.2]) +
    radial('a', [[0, p.bright, 0.95], [0.35, p.main, 0.7], [0.75, p.accent, 0.28], [1, p.accent, 0]], 'gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(5 0) scale(32 50)"'),
  terminal: p =>
    beam('a', [-40, -10, 40, 16], [p.bright, 0.95], [p.main, 0.95], [p.deep, 0.6]) +
    beam('b', [-40, 12, 40, -12], [p.accent, 0.6], [p.accent, 1], ['#b9a2ff', 0.95]) +
    beam('h', [-40, 0, 40, 0], [p.white, 0.2], [p.white, 1], [p.white, 0.2]),
}

// The figures are drawn around 0 0, the middle of the orb
const FIGURES: Record<Subject, (loop: Loop) => string> = {
  // aurora: tall currents that rise and bend like young leaves
  cabin: loop => {
    const wisp = (h: number, w: number, bend: number) =>
      `M${round(-w * 0.3)} 0C${round(-w - bend)} ${round(-h * 0.3)} ${round(bend - w * 0.2)} ${round(-h * 0.55)} ${bend} ${-h}C${round(bend + w * 1.1)} ${round(-h * 0.62)} ${round(w - bend * 0.7)} ${round(-h * 0.34)} ${round(w * 0.3)} 0Z`
    const currents: [x: number, h: number, w: number, bend: number, fill: string, seconds: number, phase: number][] = [
      [-25, 72, 14, -13, 'c', 7.25, 2],
      [25, 64, 15, 15, 'c', 9, 6],
      [-12, 90, 16, 12, 'a', 8.25, 1],
      [15, 84, 15, -12, 'a', 11, 4],
      [1, 80, 10, 13, 'b', 6, 3],
    ]
    const sparks: [x: number, h: number, w: number, seconds: number, phase: number][] = [[-20, 34, 5, 5, 1], [3, 42, 6, 7, 4.5], [21, 30, 5, 8, 4]]
    return (
      currents.map(([x, h, w, bend, fill, seconds, phase]) => `<g transform="translate(${x} 42)"><path class="sway glow" style="${loop(seconds, phase)}" d="${wisp(h, w, bend)}" fill="url(#${fill})"/></g>`).join('') +
      sparks.map(([x, h, w, seconds, phase]) => `<g transform="translate(${x} 16)"><path class="rise glow" style="${loop(seconds, phase, 4)}" d="${wisp(h, w, round(x / -5))}" fill="url(#h)"/></g>`).join('')
    )
  },
  // long-exposure light trails that sweep to the right, from height `a` to height `b`
  van: loop => {
    const trails: [a: number, b: number, widthA: number, widthB: number][] = [[-36, -24, 11, 4], [-19, -14, 7, 3], [0, -4, 13, 5], [19, 7, 7, 3], [35, 19, 11, 4]]
    const lights: [a: number, b: number, width: number, length: number, seconds: number, phase: number][] = [
      [-36, -24, 3, 36, 3, 1],
      [-19, -14, 2, 24, 4.25, 3],
      [0, -4, 4.6, 44, 3.75, 1.5],
      [19, 7, 2.2, 30, 2.75, 2],
      [35, 19, 3, 36, 5.25, 1],
    ]
    return (
      trails.map(([a, b, w, v], i) => `<path class="glow" d="M-54 ${a - w / 2}C-24 ${a - 13 - w / 2} 4 ${b + 15 - v / 2} 54 ${b - v / 2}V${b + v / 2}C4 ${b + 15 + v / 2} -24 ${a - 13 + w / 2} -54 ${a + w / 2}Z" fill="url(#${i % 2 ? 'b' : 'a'})"/>`).join('') +
      lights.map(([a, b, width, length, seconds, phase]) => `<path class="stream glow" style="${loop(seconds, phase)}" d="M-54 ${a}C-24 ${a - 13} 4 ${b + 15} 54 ${b}" pathLength="100" stroke-dasharray="${length} ${100 - length}" stroke-width="${width}" stroke-linecap="round" stroke="url(#h)" fill="none"/>`).join('')
    )
  },
  // parallel sheets of light that turn one after another
  sheet: loop => {
    const pages: [x: number, rest: number][] = [[-34, 0.9], [-21, 0.5], [-8, 0.2], [6, 0.4], [20, 0.9], [34, 0.6]]
    const page = ([x, rest]: [number, number], i: number) =>
      `<g transform="translate(${x} 0) scale(1 ${round(Math.sqrt(50 * 50 - x * x)) / 50})"><g class="page glow" style="--rest:${rest};${loop(4.75, i * 1.25)}"><path d="M5 -50V50H-28V-50Z" fill="url(#a)"/><path d="M5 -50Q7 0 5 50Q3 0 5 -50Z" fill="url(#h)"/></g></g>`
    return `<g transform="rotate(16)">${pages.map(page).join('')}</g>`
  },
  // two interlocked ribbons
  terminal: loop => {
    const ribbons: [angle: number, fill: string, seconds: number, phase: number][] = [[38, 'a', 6, 1], [-46, 'b', 7.75, 5]]
    const ribbon = ([angle, fill, seconds, phase]: [number, string, number, number]) =>
      `<g transform="rotate(${angle})"><g class="tumble" style="${loop(seconds, phase)}"><path class="glow" fill-rule="evenodd" d="M-46 0A46 21 0 1 0 46 0A46 21 0 1 0 -46 0ZM-41 -4A41 13 0 1 1 41 -4A41 13 0 1 1 -41 -4Z" fill="url(#${fill})"/><path class="stream glow" style="${loop(Math.round(seconds * 3.2) / 4, phase)}" d="M-43 -1A43 17 0 1 0 43 -1A43 17 0 1 0 -43 -1Z" pathLength="100" stroke-dasharray="26 74" stroke-width="2.4" stroke-linecap="round" stroke="url(#h)" fill="none"/></g></g>`
    return `<g class="spin" style="${loop(23, 2)}">${ribbons.map(ribbon).join('')}</g>`
  },
}

// Broken: a jagged split from top to bottom. The light stays in the left piece, the right one has gone dark and slid away
const CRACK = 'M59 4.5L49 23L58 33L43 49L52 62L42 86.6'
const PIECE = `${CRACK}A42 42 0 0 0 59 4.5Z`

const brokenPiece = (p: Palette) =>
  `<path class="leak" d="${CRACK}" fill="none" stroke="${p.bright}" stroke-width="3.4" stroke-opacity=".35"/>` +
  `<path class="leak" d="${CRACK}" fill="none" stroke="${p.white}" stroke-width="1" stroke-linejoin="round"/>` +
  `<path d="M43 49L31 53L25 48M31 53L28 62M49 23L38 25" fill="none" stroke="${p.white}" stroke-width=".9" opacity=".6"/>` +
  '<g transform="translate(5 3.5) rotate(9 48 87)"><g class="drift">' +
  `<path d="${PIECE}" fill="#0a0c12"/><path d="${PIECE}" fill="${p.tint}" fill-opacity=".4"/><path d="${PIECE}" fill="url(#shard)"/>` +
  `<path d="${PIECE}" fill="none" stroke="#9aa3b5" stroke-opacity=".5" stroke-width="1.2" stroke-linejoin="round"/>` +
  `<path class="leak" d="${CRACK}" fill="none" stroke="${p.bright}" stroke-width="1.2" stroke-opacity=".6"/></g></g>`

export const orbs: IconStyle = {
  css,
  icon: ({ subject, state, from, to }) => {
    const p = PALETTES[subject]
    const isQuiet = state === 'quiet'
    const isFail = state === 'fail'
    const isStep = from !== to
    // The trails and ribbons travel, in a done orb slowly and in a quiet one not at all
    const isFast = (state === 'run' || isFail) && (subject === 'van' || subject === 'terminal')
    const loop = loopAt(state === 'done' ? 2.5 : 1, isFast ? 16 : 8)
    const glass = isFail ? `<path d="${CRACK}A42 42 0 1 1 59 4.5Z"` : '<circle cx="48" cy="45" r="42"'
    const defs =
      `<clipPath id="glass">${glass}/></clipPath>` +
      BEAMS[subject](p) +
      radial('mist', [[0, p.bright, 0.85], [0.22, p.main, 0.75], [0.55, p.main, 0.42], [0.8, p.accent, 0.36], [0.92, p.accent, 0.16], [1, p.accent, 0]]) +
      radial('vignette', [[0, p.deep, 0], [0.76, '#04060a', 0], [0.9, '#04060a', 0.4], [1, '#04060a', 0.75]]) +
      radial('floor', [[0, p.main, 0.85], [0.5, p.main, 0.3], [1, p.main, 0]]) +
      radial('core', [[0, p.white, 1], [0.3, p.bright, 0.85], [0.6, p.main, 0.4], [1, p.main, 0]]) +
      (isFail ? radial('shard', [[0.55, '#aeb8cc', 0], [0.85, '#aeb8cc', 0.1], [1, '#aeb8cc', 0.34]], 'gradientUnits="userSpaceOnUse" cx="46" cy="47" r="44"') : '') +
      (isStep ? radial('pulse', [[0, p.bright, 0], [0.55, p.main, 0], [0.88, p.bright, 0.8], [1, p.main, 0]]) : '') +
      `<linearGradient id="rim" x1=".15" y1=".1" x2=".85" y2=".95">${stop(0, '#fff', 0.95)}${stop(0.3, p.bright, 0.3)}${stop(0.6, p.main, 0.2)}${stop(1, p.bright, 0.8)}</linearGradient>` +
      `<linearGradient id="shine" x1="0" y1=".9" x2="1" y2=".1">${stop(0, '#fff', 0.05)}${stop(0.55, '#fff', 0.75)}${stop(1, '#fff', 0.1)}</linearGradient>` +
      `<linearGradient id="caustic" x1="0" y1="0" x2="1" y2="0">${stop(0, p.main, 0)}${stop(0.6, p.bright, 1)}${stop(1, p.main, 0)}</linearGradient>`
    const figure =
      `<g class="figure"><circle class="flood" r="42" fill="${p.flood}"/><g class="grow">` +
      `<g class="spin" style="${loop(17, 3)}"><ellipse cx="2" cy="-1.5" rx="46" ry="40" fill="url(#mist)"/></g>${FIGURES[subject](loop)}</g></g>`
    const inside =
      `<circle cx="48" cy="45" r="42" fill="#07090e"/><circle cx="48" cy="45" r="42" fill="${p.tint}" opacity=".5"/>` +
      '<g transform="translate(48 45)">' +
      `<g class="spin" style="${loop(13, 5)}"><ellipse cx="17" cy="9" rx="26" ry="32" fill="url(#floor)" opacity="${isQuiet ? 0.12 : 0.22}"/></g>` +
      figure +
      `<circle class="core glow" r="12" fill="url(#core)"/>${isStep ? '<circle class="pulse glow" r="42" fill="url(#pulse)"/>' : ''}</g>` +
      '<circle cx="48" cy="45" r="42" fill="url(#vignette)"/><path class="lit glow" d="M24 74A38 38 0 0 0 81 64.5C71 79 43 84.5 24 74Z" fill="url(#caustic)"/>'
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" class="${state}" viewBox="0 0 96 96" style="--from:${from};--to:${to}"><defs>${defs}</defs>` +
      `<ellipse class="lit" cx="${isFail ? 34 : 48}" cy="88.5" rx="${isFail ? 27 : 38}" ry="7" fill="url(#floor)"/><g class="orb">` +
      (isFail ? '<g opacity=".5"><ellipse class="leak" cx="58" cy="30" rx="15" ry="34" transform="rotate(12 58 30)" fill="url(#floor)"/></g>' : '') +
      `<g clip-path="url(#glass)">${inside}</g>` +
      `${glass} fill="none" stroke="url(#rim)" stroke-width="1.4"${isQuiet ? ' opacity=".55"' : ''}/>` +
      `<path d="M13.5 38A35.5 35.5 0 0 1 43 9.5C46.5 9 46.5 12 43 13.5C31 18 22 25 17 38C15.5 41 13 41 13.5 38Z" fill="url(#shine)" opacity="${isQuiet ? 0.4 : 0.9}"/>` +
      `${isFail ? brokenPiece(p) : ''}</g>` +
      (state === 'done' ? `<g transform="translate(48 45)"><g class="ring" fill="none"><circle r="43" stroke="${p.main}" stroke-width="4" opacity=".35"/><circle r="43" stroke="${p.white}" stroke-width="1.6"/></g></g>` : '') +
      '</svg>'
    )
  },
}

import type { IconState, Subject } from '../../types'
import { moves } from './beat'
import type { IconStyle } from './index'

// Solid signs on a coloured tile, the finished share fills them from the bottom.
// The sign is a mask (white is solid, black is cut out), so every moving part and cut-out stays one
// flat shape; behind it lie two off-white sheets, a faint one and the one that rises.

type Tile = [top: string, bottom: string]
const TILES: Record<Subject, Record<IconState, Tile>> = {
  cabin: { run: ['#68d25f', '#147d40'], done: ['#7fe070', '#1b9149'], quiet: ['#3d4f3e', '#26332a'], fail: ['#2b322c', '#171b18'] },
  van: { run: ['#f9a41c', '#c64f08'], done: ['#ffb72e', '#dc5f0a'], quiet: ['#574835', '#362b20'], fail: ['#35302a', '#1c1917'] },
  sheet: { run: ['#4fabfb', '#1a51d4'], done: ['#6cc0ff', '#2563ee'], quiet: ['#3b4b60', '#252f3e'], fail: ['#2b3038', '#17191e'] },
  terminal: { run: ['#ee74d2', '#8a31cb'], done: ['#ff90e2', '#a03ee6'], quiet: ['#544059', '#342838'], fail: ['#342b36', '#1b171d'] },
}

// 88-unit squircle with continuous corners
const TILE =
  'M35.3 4L60.7 4C69.7 4 74.2 4 79.1 5.5C84.4 7.5 88.5 11.6 90.5 16.9C92 21.8 92 26.3 92 35.3L92 60.7C92 69.7 92 74.2 90.5 79.1C88.5 84.4 84.4 88.5 79.1 90.5C74.2 92 69.7 92 60.7 92L35.3 92C26.3 92 21.8 92 16.9 90.5C11.6 88.5 7.5 84.4 5.5 79.1C4 74.2 4 69.7 4 60.7L4 35.3C4 26.3 4 21.8 5.5 16.9C7.5 11.6 11.6 7.5 16.9 5.5C21.8 4 26.3 4 35.3 4Z'

// What travels in these signs, wheels and lines of text, looks choppy at 8 a second
const FAST = { fps: 16 }
// `step`: the share has just changed. Without it the check is there from the first frame on: an
// image's clock starts when it is first painted, so a mark that waits is missing until then.
const css = `
.faint{opacity:.32}
.level{transform:translateY(calc((1 - var(--to))*var(--height)));animation:level .9s cubic-bezier(.3,.9,.3,1) .15s both}
@keyframes level{from{transform:translateY(calc((1 - var(--from))*var(--height)))}}
.bad{fill:#ff7a66}
.fail .faint{opacity:.5}
.road{stroke-dasharray:11 8 5 10;opacity:.5}
.key-1,.key-2{opacity:0}
.cabin{transform-origin:48px 80px}
.door{transform-origin:34.5px 80px}
.heart{transform-origin:48px 60px}
.total{transform-origin:52px 57px}
.van{transform-origin:29px 65px}

${moves('.run .door', 'door', { 0: 'transform:none', 7: 'transform:none', 13: 'transform:scaleX(.36) skewY(15deg)', 16: 'transform:scaleX(.42) skewY(13deg)', 20: 'transform:none', 28: 'transform:none' })}
${moves('.run .cabin', 'cabin', { 0: 'transform:none', 20: 'transform:none', 21: 'transform:rotate(1.6deg)', 22: 'transform:rotate(-1deg)', 23: 'transform:rotate(.5deg)', 24: 'transform:none', 28: 'transform:none' })}
${moves('.run .heart', 'heart', { 0: 'transform:none', 1: 'transform:none', 3: 'transform:scale(1.16)', 6: 'transform:none', 28: 'transform:none' })}

.run .wheel{animation:wheel 1.5s steps(24) infinite}
@keyframes wheel{to{transform:rotate(360deg)}}
${moves('.run .van', 'van', { 0: 'transform:none', 5: 'transform:translateY(-1.6px) rotate(-.6deg)', 12: 'transform:translateY(.4px) rotate(.7deg)', 17: 'transform:translateY(-.8px) rotate(.1deg)', 24: 'transform:none' }, FAST)}
.run .road{animation:road .8125s steps(13) infinite}
@keyframes road{to{stroke-dashoffset:34}}

${moves('.run .feed', 'feed', { 0: 'transform:none', 5: 'transform:translateY(-12.5px)', 28: 'transform:translateY(-12.5px)', 33: 'transform:translateY(-25px)', 56: 'transform:translateY(-25px)' }, FAST)}
${moves('.run .print-1', 'print-1', { 0: 'transform:translateX(-34px)', 6: 'transform:translateX(-34px)', 17: 'transform:none', 56: 'transform:none' }, FAST)}
${moves('.run .print-2', 'print-2', { 0: 'transform:translateX(-34px)', 34: 'transform:translateX(-34px)', 49: 'transform:none', 56: 'transform:none' }, FAST)}
${moves('.run .sheet', 'sheet', { 0: 'transform:none', 2: 'transform:translateY(-1.8px)', 5: 'transform:none', 28: 'transform:none' }, FAST)}
${moves('.run .total', 'total', { 0: 'transform:none', 49: 'transform:none', 52: 'transform:scale(1.12)', 56: 'transform:none' }, FAST)}

${moves('.run .cursor', 'cursor', { 0: 'opacity:1;transform:none', 6: 'opacity:0;transform:none', 11: 'opacity:1;transform:none', 17: 'opacity:0;transform:none', 22: 'opacity:1;transform:none', 28: 'opacity:1;transform:translateX(8.5px)', 34: 'opacity:1;transform:translateX(17px)', 40: 'opacity:0;transform:translateX(17px)', 56: 'opacity:0;transform:translateX(17px)' }, { fps: 16, isHeld: true })}
${moves('.run .key-1', 'key-1', { 0: 'opacity:0', 28: 'opacity:1', 56: 'opacity:1' }, { fps: 16, isHeld: true })}
${moves('.run .key-2', 'key-2', { 0: 'opacity:0', 34: 'opacity:1', 56: 'opacity:1' }, { fps: 16, isHeld: true })}
${moves('.run .lines', 'lines', { 0: 'transform:none', 43: 'transform:none', 49: 'transform:translateY(-36px)', 56: 'transform:translateY(-36px)' }, FAST)}

.quiet .sign{opacity:.7;animation:breathe 6s steps(24) infinite}
@keyframes breathe{50%{opacity:.5}}
${moves('.quiet .cursor', 'doze', { 0: 'opacity:1', 19: 'opacity:1', 29: 'opacity:0', 38: 'opacity:0', 48: 'opacity:1' })}

.done .sign{transform-origin:48px 48px;animation:pop .7s cubic-bezier(.3,1.5,.5,1) .5s both}
@keyframes pop{0%{transform:none}40%{transform:scale(1.06)}100%{transform:none}}
.check{stroke-dasharray:10 20}
.step .check{animation:check .45s cubic-bezier(.4,0,.2,1) .55s both}
@keyframes check{0%{stroke-dashoffset:10;opacity:0}8%{opacity:1}100%{stroke-dashoffset:0}}
.done .road{stroke-dasharray:none}

.off-door{transform-origin:35px 48px;transform:rotate(12deg)}
.off-sheet{transform-origin:72px 60px;transform:translate(1px,2.5px) rotate(-6deg)}
.off-screen{transform-origin:72px 76px;transform:translate(2.5px,3px) rotate(5deg)}
.off-van{transform-origin:29px 65px;transform:rotate(4.5deg)}
.off{animation:fall .7s cubic-bezier(.3,1.7,.5,1) .3s both}
@keyframes fall{from{transform:none}}
`

const SOLID = 'fill="#fff"'
const checkMark = (x: number, y: number) =>
  `<path class="check" pathLength="10" d="M${x} ${y}l5.5 5.5 11-11.5" fill="none" stroke="#000" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/>`

type Drawing = {
  /** Where the sign begins and how tall it is, for the level. */
  top: number
  height: number
  mask: (state: IconState) => string
  /** Parts with a colour of their own, painted over the tile. */
  over?: (state: IconState) => string
}

const HEART = 'M48 68.8C46.9 68.8 39.2 63.7 39.2 58 39.2 52.4 45.9 51.4 48 56 50.1 51.4 56.8 52.4 56.8 58 56.8 63.7 49.1 68.8 48 68.8Z'
const DOOR = 'M34.5 48a2 2 0 0 1 2-2H59.5a2 2 0 0 1 2 2V80H34.5Z'

const cabin: Drawing = {
  top: 14.5,
  height: 65.5,
  mask: state => {
    const walls = `<rect x="19.5" y="20.6" width="57" height="11" rx="3.4" transform="rotate(-13.5 48 26.1)" ${SOLID}/><path d="M24.7 34 71.3 23V76.5a3.5 3.5 0 0 1-3.5 3.5H28.2a3.5 3.5 0 0 1-3.5-3.5Z" ${SOLID}/><path d="M30.7 42.2H65.3V80.5H30.7Z"/>`
    if (state === 'fail') return `${walls}<path class="off off-door" d="${DOOR}" stroke="#000" stroke-width="8"/>`
    return `<g class="cabin">${walls}<g class="door"><path d="${DOOR}" ${SOLID}/>${state === 'done' ? checkMark(39.5, 65.5) : `<path class="heart" d="${HEART}"/>`}</g></g>`
  },
  over: state => (state === 'fail' ? `<path class="off off-door bad" fill-rule="evenodd" d="${DOOR}${HEART}"/>` : ''),
}

const van: Drawing = {
  top: 18,
  height: 55,
  mask: state => {
    const body =
      `<path d="M13 26a7 7 0 0 1 7-7H61.5a8 8 0 0 1 7 4.1L78 40.5l2.6 1.9A6 6 0 0 1 83 47.2V61a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4Z" ${SOLID}/>` +
      (state === 'done' ? checkMark(25.5, 35) : '<rect x="21" y="27.5" width="25" height="12" rx="3"/>') +
      '<path d="M54 27.5h6.5a3 3 0 0 1 2.6 1.5L69.5 39.5H57a3 3 0 0 1-3-3Z"/><circle cx="29" cy="65" r="12"/><circle cx="67" cy="65" r="12"/>'
    const wheel = (x: number) =>
      `<g transform="translate(${x} 65)"><g class="wheel"><circle r="7.8" ${SOLID}/><circle r="4" pathLength="3" fill="none" stroke="#000" stroke-width="2.4" stroke-dasharray=".7 .3"/></g></g>`
    return state === 'fail' ? `<g class="off off-van">${body}</g>${wheel(29)}` : `<g class="van">${body}</g>${wheel(29)}${wheel(67)}`
  },
  over: state =>
    '<path class="road" d="M15 79.2H81" fill="none" stroke="#fffdf7" stroke-width="3.6" stroke-linecap="round"/>' +
    (state === 'fail'
      ? '<path class="bad" d="M60.5 70.9A7.8 7.8 0 1 1 73.5 70.9H75a1.8 1.8 0 0 1 0 3.6H59a1.8 1.8 0 0 1 0-3.6Z"/><circle cx="67" cy="66.6" r="3.8" pathLength="3" fill="none" stroke="#25211d" stroke-width="2.4" stroke-dasharray=".7 .3"/>'
      : ''),
}

const sheet: Drawing = {
  top: 16,
  height: 64,
  mask: state => {
    const top = 'M24 23.5a6.5 6.5 0 0 1 6.5-6.5H65.5a6.5 6.5 0 0 1 6.5 6.5'
    const edge = `${SOLID} stroke="#fff" stroke-width="2" stroke-linejoin="round"`
    const row = (y: number, width: number, name = '') => `<rect class="${name}" x="32" y="${y}" width="${width}" height="6.4" rx="3.2"/>`
    if (state === 'fail') return `<path d="${top}V46L55 53 50 46.5 24 56Z" ${edge}/>${row(26, 19)}${row(37.5, 32)}`
    return (
      `<g class="sheet"><path d="${top}V78.5L64 72.5 56 78.5 48 72.5 40 78.5 32 72.5 24 78.5Z" ${edge}/>` +
      `<g clip-path="url(#rows)"><g class="feed">${row(26, 19)}${row(38.5, 32)}${row(51, 19, 'print-1')}${row(63.5, 32, 'print-2')}</g></g>` +
      `${state === 'done' ? checkMark(43, 59) : '<rect class="total" x="41" y="51" width="23" height="12" rx="3.5"/>'}</g>`
    )
  },
  over: state =>
    state === 'fail'
      ? '<path class="bad off off-sheet" d="M73 52.5V78.5L64 72.5 56 78.5 48 72.5 40 78.5 32 72.5 24 78.5V62.5L49.5 53 54.5 59.5Z"/>'
      : '<clipPath id="rows"><rect x="32" y="23" width="34" height="24.5"/></clipPath>',
}

const terminal: Drawing = {
  top: 20,
  height: 56,
  mask: state => {
    const prompt = (y: number) => `<path d="M28.5 ${y}l9.5 8.4-9.5 8.4" fill="none" stroke="#000" stroke-width="7.2" stroke-linecap="round" stroke-linejoin="round"/>`
    const cursor = (y: number, name = '') => `<rect class="${name}" x="46" y="${y}" width="13" height="7" rx="3.5"/>`
    const bar = `<path d="M27.5 21H68.5A10 10 0 0 1 78.5 31v.5H17.5V31A10 10 0 0 1 27.5 21Z" ${SOLID}/>`
    if (state === 'fail') return `${bar}<path d="M17.5 36.5H65L54.5 54.5H61L52 75H27.5A10 10 0 0 1 17.5 65Z" ${SOLID}/>${prompt(45.2)}`
    const typed = '<g><rect class="key-1" x="46" y="51" width="6" height="12" rx="2"/><rect class="key-2" x="54.5" y="51" width="6" height="12" rx="2"/></g>'
    return (
      `${bar}<path d="M17.5 36.5H78.5V65A10 10 0 0 1 68.5 75H27.5A10 10 0 0 1 17.5 65Z" ${SOLID}/>` +
      `<g clip-path="url(#screen)"><g class="lines">${prompt(45.5)}${state === 'done' ? checkMark(47.5, 57.5) : typed + cursor(58.5, 'cursor')}` +
      // the next line, scrolled in when this one is typed
      `${state === 'run' ? prompt(81.5) + cursor(94.5) : ''}</g></g>`
    )
  },
  over: state =>
    state === 'fail'
      ? '<path class="bad off off-screen" d="M69.5 36.5H78.5V65A10 10 0 0 1 68.5 75H56.5L67.5 50.5H61.4Z"/>'
      : '<clipPath id="screen"><rect x="17" y="38" width="62" height="36"/></clipPath>',
}

const DRAWINGS: Record<Subject, Drawing> = { cabin, van, sheet, terminal }

export const signs: IconStyle = {
  css,
  icon: ({ subject, state, from, to }) => {
    const { top, height, mask, over } = DRAWINGS[subject]
    const [light, dark] = TILES[subject][state]
    const edge = state === 'run' || state === 'done' ? 0.55 : 0.22
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" class="${state}${from === to ? '' : ' step'}" viewBox="0 0 96 96" style="--from:${from};--to:${to};--height:${height}px"><defs>` +
      `<linearGradient id="tile" x1=".25" y1="0" x2=".7" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient>` +
      `<linearGradient id="edge" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="${edge}"/><stop offset=".25" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
      `<mask id="sign" maskUnits="userSpaceOnUse" x="0" y="0" width="96" height="96">${mask(state)}</mask></defs>` +
      `<path d="${TILE}" fill="url(#tile)"/><path d="${TILE}" fill="none" stroke="url(#edge)" stroke-width="1.2" transform="translate(.65 .65) scale(.9865)"/>` +
      `<g class="sign"><g mask="url(#sign)" fill="#fffdf7"><rect class="faint" width="96" height="96"/><rect class="level" y="${top}" width="96" height="96"/></g>${over?.(state) ?? ''}</g></svg>`
    )
  },
}

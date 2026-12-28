// 12: the lighthouse. The beam goes round while the work does, and stops on what is wanted of him. The lamps on the shore are the plan
import { at, curve, ease, feather, flat, inline, line, many, mix, oval, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, glow, grad, H, isLongAsk } from '../kit.mjs'

const CHIP = { hot: '#cf1a24', hotInk: '#fff' }
const LAMP = {
  work: { sky: ['#0a1530', '#18305a', '#39638b'], sea: ['#2f587f', '#122a4b'], rock: ['#1d3150', '#0a1427'], land: ['#0d1b32', '#060d1b'], tower: ['#33455f', '#a3b5cc', '#42566f'], band: '#14233d', glass: '#fff0bd', beam: ['#ffe5ab', '#ffe9b0'],
    ink: '#fff', soft: '#dbe6f3', name: '#b9c9dd', value: '#fff', ...CHIP, dark: '#050b17', edge: '#dbe6f3', bulb: '#fff0bd', halo: '#ffe5ab' },
  ask: { sky: ['#0a1530', '#18305a', '#39638b'], sea: ['#2f587f', '#122a4b'], lit: ['#f2d692', '#b98f4e'], rock: ['#2b3a55', '#0c1628'], land: ['#121d33', '#070e1c'], tower: ['#4a546c', '#ded3b6', '#666873'], band: '#1b2740', glass: '#fffbe6', beam: ['#fffae6', '#ffe49c'],
    ink: '#1b1a28', soft: '#38301f', name: '#cfd6e0', value: '#fff', ...CHIP, dark: '#060c18', edge: '#ffeebf', bulb: '#fffbe6', halo: '#ffe49c' },
  alert: { sky: ['#16030a', '#300610', '#5e0d18'], sea: ['#4d0b13', '#1f0408'], lit: ['#8d1620', '#4a0910'], rock: ['#3a0b13', '#140206'], land: ['#1c0408', '#0b0103'], tower: ['#2c0a10', '#94393b', '#3c0d14'], band: '#1d0408', glass: '#ff8d7d', beam: ['#c41d27', '#960f19'],
    ink: '#fff', soft: '#ffe7e3', name: '#f0c4c1', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#090102', edge: '#ffe3df', bulb: '#ffc4b8', halo: '#ff5a48' },
  done: { sky: ['#8fd8bd', '#c9f0da', '#fbfde6'], sea: ['#8fd9c0', '#3f9f86'], rock: ['#3c8a6d', '#14533e'], land: ['#0f6a4b', '#053c2c'], tower: ['#c3ddd2', '#ffffff', '#a4cbbb'], band: '#1f7d5d', glass: '#d3e8e4', beam: ['#fff', '#fff'],
    ink: '#04382a', soft: '#0b4a39', name: '#d5f0e4', value: '#fff', ...CHIP, dark: '#043225', edge: '#dcf7ec', bulb: '#fff', halo: '#d8ffe9' },
}

// The tower with its lamp at 0 0, standing on `foot`
const towerOf = (c, mode, foot, body) => {
  const side = y => 10.5 + (6.5 * (y - 19)) / (foot - 19)
  const band = (a, b) => { const y1 = mix(19, foot, a), y2 = mix(19, foot, b); return `<path d="M${f1(-side(y1))} ${f1(y1)}H${f1(side(y1))}L${f1(side(y2))} ${f1(y2)}H${f1(-side(y2))}Z" fill="${c.band}" fill-opacity=".86"/>` }
  return `<path d="M-10.500 19H10.500L17 ${f1(foot)}H-17Z" fill="${body}"/>${band(0.16, 0.38)}${band(0.62, 0.84)}` +
    rect(-2.2, mix(19, foot, 0.46), 4.4, 7, mode === 'done' ? '#2c5a4c' : c.glass, 'rx="2.200"') + rect(-3.6, foot - 13, 7.2, 13, c.band, 'rx="3.600"') +
    `<path d="M-15 13.500H15L11 19H-11Z" fill="${body}"/>${rect(-18, 10.5, 36, 3, body)}` +
    `<path d="M-17 10.500V3.500H17V10.500M-11.500 3.500V10.500M11.500 3.500V10.500" fill="none" stroke="${c.tower[1]}" stroke-opacity=".7" stroke-width="1"/>` +
    rect(-8.5, -10, 17, 20.5, c.glass) + (mode === 'done' ? '' : oval(0, 0, 5.5, 8, '#fff', 'opacity=".9"')) +
    `<path d="M-8.500 -10V10.500M-3 -10V10.500M3 -10V10.500M8.500 -10V10.500" stroke="${c.band}" stroke-opacity=".75" stroke-width="1.200"/>` +
    `<path d="M-12 -10Q-10 -20 0 -22.500Q10 -20 12 -10Z" fill="${c.band}"/><path d="M-12.500 -10H12.500" stroke="${c.tower[1]}" stroke-opacity=".6" stroke-width="1.200"/>${oval(0, -24, 1.8, 1.8, c.band)}`
}

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, edge, n, done, now, url, move, high } = p
  const [SEA, FOOT, LAND] = low ? [54, 60, 66] : [122, 132, 144]
  const [k, lx, ly] = low ? [0.45, 36, 18] : isSmall ? [0.74, 36, 42] : [1, 74, 46]
  const tx = low ? 78 : isSmall ? 102 : 186
  const words = p.words ?? say(s, tx, 20, w - edge - tx, 92, { font: p.font, max: isSmall ? 40 : 54, ink: c.ink, soft: c.soft })
  const things = p.things ?? inline(p, { x: edge, y: 170, room: w - edge * 2, size: 21, first: isSmall ? 26 : 30, gap: [isSmall && figuresOf(s).some(i => i.isHot) ? 14 : 22, 62], pad: isSmall ? 7 : 9 })

  // The beam: many cones one in the other, so that it falls softly off towards its edges. The lamp is its 0 0
  const far = w * 6
  const beam = (up, down, spread, top) => feather(16, top, (e, o) =>
    `<path d="M0 0L${far} ${f1(far * (up - spread * e))}V${f1(far * (down + spread * e))}Z" fill="${e || mode === 'work' ? c.beam[0] : url('b')}" fill-opacity="${o}"/>`)
  // Its light on the sea, from the tower outwards
  const deep = low ? 9 : 17
  const shine = (n, alpha) => many(n, i => {
    const a = rnd(i + 7)
    return oval(tx - 20 - lx + a * (w - tx), SEA - ly + 2 + rnd(i + 60) * deep, 10 + rnd(i + 90) * 34, 0.5 + rnd(i + 20) * 0.6, c.beam[0], `opacity="${(alpha * (0.4 + 0.6 * rnd(i + 33))).toFixed(2)}"`)
  })
  const wave = k => Math.cos(2 * Math.PI * k)
  const from = body => `<g transform="translate(${lx} ${ly})">${body}</g>`
  // Lower where the words begin near the tower, and where a long question has three lines
  const down = low ? 1.1 : isSmall ? (mode === 'ask' && isLongAsk(s) ? 1.6 : 1.02) : 0.64
  // The light ends under the edge of the land: further down it would shine through at the round corner of the picture
  const light = mode === 'done' ? '' : mode === 'work' ? `<g mask="${url('q')}">${from(`<g ${move('m', 16, 32, k => `transform:scaleX(${wave(k).toFixed(3)});opacity:${(0.775 + 0.225 * wave(k)).toFixed(3)}`)}>${beam(-0.03, 0.1, 0.13, 0.34)}${shine(16, 0.55)}</g>`)}</g>`
    : `<g clip-path="${url('y')}">${from(beam(low || isSmall ? -0.42 : -0.27, down, 0.24, 1))}</g>`
  // The lamp flashes when the beam comes round to the eye, and blinks in a trouble
  const pulse = mode === 'work' ? move('l', 16, 32, k => `opacity:${(0.6 + 0.4 * ease(1 - Math.abs(k - 0.25) / 0.11)).toFixed(3)}`)
    : mode === 'alert' ? move('l', 1.5, 6, k => `opacity:${(0.675 + 0.325 * wave(k)).toFixed(3)}`) : ''
  const halo = mode === 'done' ? oval(w * 0.66, SEA, w * 0.4, low ? 40 : 70, url('h')) : oval(lx, ly, 62 * k, 62 * k, url('h'), pulse)
  const bloom = mode === 'done' ? '' : oval(lx, ly, 24 * k, 24 * k, url('h'), pulse)
  // Where the standing beam falls on the water, the sea is lit as well
  const lit = c.lit ? rect(0, SEA, w, LAND - SEA, url('x'), `mask="${url('q')}"`) + from(shine(26, mode === 'ask' ? 0.9 : 0.35)) : ''

  // A few stars, small and dim where the words stand
  const stars = mode === 'done' ? '' : many(46, i => {
    const x = rnd(i) * w, y = 5 + rnd(i + 100) * (SEA - 26)
    const isBehind = x > tx - 14 && (low || y > 12)
    // Beside small letters one would look like a dot of the text
    if (low && isBehind && (x < words.end + 24 || x > things[0].left - 12)) return ''
    const r = isBehind ? 0.5 : 0.5 + rnd(i + 200) * 0.7
    return oval(x, y, r, r, '#fff', `opacity="${(isBehind ? 0.3 : 0.45 + rnd(i + 300) * 0.5).toFixed(2)}"`)
  })

  const tower = `<g transform="translate(${lx} ${ly}) scale(${k})">${towerOf(c, mode, (FOOT - ly) / k, url('t'))}</g>`
  // The rock it stands on, the keeper's house, and the dark land in front where the figures lie; 0 0 is the foot of the tower
  const onRock = body => `<g transform="translate(${lx} ${FOOT}) scale(${k} ${low ? k : 1})">${body}</g>`
  const rock = onRock(`<path d="M-200 4L-44 -3L-28 -1L-20 -5.500H26L38 -3H66L82 2L100 6L140 16H-200Z" fill="${url('r')}"/>` +
    `<path d="M-20 -5.500H26L38 -3H66L82 2L100 6" fill="none" stroke="${c.tower[1]}" stroke-opacity=".4"/>` +
    `<path d="M26 -5.500L18 5L38 11L38 -3ZM66 -3L56 7L80 13L82 2Z" fill="#000" fill-opacity=".18"/>`)
  const pane = mode === 'done' ? '#2c5a4c' : c.glass
  const house = isSmall ? '' : onRock(`<path d="M38 -3V-12.500H62V-3Z" fill="${c.tower[0]}"/><path d="M35.500 -12L41 -19.500H59L64.500 -12Z" fill="${c.band}"/>` + rect(42.5, -10.3, 4.5, 4.5, pane) + rect(52.5, -10.3, 4.5, 4.5, pane))
  const shore = low ? v => 65 - 2 * ease(1 - v / (lx + 30)) + 0.6 * Math.sin(v / 47) : v => 142.5 - 3.5 * ease(1 - v / (lx + 60)) + Math.sin(v / 47)
  const land = curve(shore, 0, w, 24)
  // Harbour lamps along the shore, one for each step: lit where it is finished, breathing where the work is
  const apart = Math.min(low ? 24 : isSmall ? 30 : 40, (w - edge - tx - 6) / Math.max(1, n - 1))
  const size = (low ? 0.7 : 1) * Math.max(0.5, Math.min(1, apart / 18)) // many steps: smaller lamps, not a fence
  const lamps = many(face === 'ask' ? 0 : n, i => {
    const x = tx + 4 + i * apart, y = shore(x)
    const glass = more => `<path d="M-2.600 -14.500H2.600L1.900 -8.500H-1.900Z" ${more}/>`
    return `<g transform="translate(${f1(x)} ${f1(y)}) scale(${size.toFixed(2)})">${i < done && mode !== 'done' ? oval(0, -11.5, 11, 11, url('h'), 'opacity=".75"') : ''}` +
      `<path d="M-0.700 1V-8.500H0.700V1ZM-3.500 -14.500L0 -17.500L3.500 -14.500Z" fill="${c.land[1]}"/>${glass(`fill="${i >= done ? c.land[0] : mode === 'done' ? '#fffbe0' : c.glass}" stroke="${c.land[1]}" stroke-width=".8"`)}` +
      (i === now ? glass(`fill="none" stroke="${c.glass}" stroke-width="1.100" ${move('n', 3, 8, k => `opacity:${(0.625 + 0.375 * wave(k)).toFixed(3)}`)}`) : '') + '</g>'
  })

  return {
    emblem: low ? [8, 5, 56, 56] : [lx - 34 * k, ly - 28 * k, 68 * k, FOOT + 6 - ly + 28 * k], words, things,
    defs: flat(`${u}s`, [[0, c.sky[0]], [0.55, c.sky[1]], [1, c.sky[2]]], 0, SEA) + flat(`${u}w`, [[0, c.sea[0]], [1, c.sea[1]]], SEA, SEA + 24) + flat(`${u}r`, [[0, c.rock[0]], [1, c.rock[1]]], -6, 14) + flat(`${u}g`, [[0, c.land[0]], [1, c.land[1]]], low ? 63 : 139, low ? 84 : H) +
      grad(`${u}t`, [[0, c.tower[0]], [0.62, c.tower[1]], [1, c.tower[2]]], { x2: 1, y2: 0 }) +
      grad(`${u}b`, [[0, c.beam[0]], [0.35, c.beam[0]], [1.15, c.beam[1]]], { x2: w - lx, y2: 0, more: at }) +
      // Mask: while the beam turns it fades with the distance, on the standing one's sea it opens where the light falls
      `<mask id="${u}q" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${LAND}">${rect(0, 0, w, LAND, url('z'))}</mask><clipPath id="${u}y">${rect(0, 0, w, LAND, '#000')}</clipPath>` +
      grad(`${u}z`, mode === 'work' ? [[0, '#fff'], [1, '#fff', 0.35]] : [[0, '#fff', 0], [0.12, '#fff', 0], [0.26, '#fff'], [1, '#fff']], { x1: lx, x2: mode === 'work' ? w : lx + (low ? 160 : isSmall ? 330 : 620), y2: 0, more: at }) +
      (c.lit ? flat(`${u}x`, [[0, c.lit[0]], [1, c.lit[1]]], SEA, SEA + 24) : '') +
      glow(`${u}h`, [[0, c.beam[0], 0.95], [0.18, c.beam[0], 0.6], [0.5, c.beam[1], 0.18], [1, c.beam[1], 0]]),
    svg: rect(0, 0, w, SEA + 1, url('s')) + stars + rect(0, SEA, w, LAND - SEA, url('w')) + rect(0, SEA - 0.4, w, 0.8, '#fff', 'fill-opacity=".25"') +
      (mode === 'done' ? halo : '') + light + lit + (mode === 'done' ? '' : halo) + rock + house + tower + bloom +
      `<path d="${land}V${high}H0Z" fill="${url('g')}"/><path d="${land}" fill="none" stroke="#fff" stroke-opacity=".14"/>` + lamps,
  }
}

// The top of the tower, close, and its light
const thumb = p => {
  const { c, mode, url } = p
  const beam = (up, down, spread, top) => feather(7, top, (e, o) => `<path d="M0 0L200 ${f1(200 * (up - spread * e))}V${f1(200 * (down + spread * e))}Z" fill="${c.beam[0]}" fill-opacity="${o}"/>`)
  const stars = mode === 'done' ? '' : line(many(14, i => `M${f1(rnd(i + 5) * 160)} ${f1(3 + rnd(i + 60) * 44)}h.1`), '#fff', 1.4, 'stroke-linecap="round" stroke-opacity=".7"')
  return '<defs>' + flat(`${u}s`, [[0, c.sky[0]], [0.5, c.sky[1]], [1, c.sky[2]]], 0, 58) + flat(`${u}w`, [[0, (c.lit ?? c.sea)[0]], [1, (c.lit ?? c.sea)[1]]], 58, 72) + grad(`${u}t`, [[0, c.tower[0]], [0.62, c.tower[1]], [1, c.tower[2]]], { x2: 1, y2: 0 }) +
    glow(`${u}h`, [[0, c.beam[0], 0.95], [0.25, c.beam[0], 0.5], [1, c.beam[1], 0]]) + '</defs>' +
    rect(0, 0, 160, 59, url('s')) + stars + (mode === 'done' ? oval(112, 58, 62, 34, url('h')) : `<g transform="translate(44 24)">${mode === 'work' ? beam(-0.14, 0.16, 0.16, 0.6) : beam(-0.3, 0.5, 0.2, 1)}</g>`) +
    rect(0, 58, 160, 14, url('w'), mode === 'done' || mode === 'work' ? '' : 'opacity=".92"') + line(many(9, i => `M${f1(62 + rnd(i + 7) * 90)} ${f1(60.5 + rnd(i + 20) * 9)}h${f1(5 + rnd(i + 30) * 16)}`), c.beam[0], 1, 'stroke-linecap="round" stroke-opacity=".6"') +
    (mode === 'done' ? '' : oval(44, 24, 40, 40, url('h'))) + `<path d="M0 72V66Q20 58 44 61T92 72Z" fill="${c.rock[1]}"/><g transform="translate(44 24) scale(.74)">${towerOf(c, mode, 62, url('t'))}</g>`
}

export const lighthouse = skin({ look: LAMP, font: ['din400', 'din700'], scene, thumb, place: p => (p.isSmall ? { x: 102, drop: 6 } : { x: 186, drop: 9 }) })

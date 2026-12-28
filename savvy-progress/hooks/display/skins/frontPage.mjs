// 14: the front page: the more important the news, the larger the headline. While the work goes on the press runs
import { ease, many, marksOf, pairs, rect, skin, u } from '../base.mjs'
import { block, chatsOf, f1, figuresOf, fit, grad, isLongAsk, rowOf, text, widthOf, wordsOf } from '../kit.mjs'

const PAPER = {
  work: { bg: '#262b33', shade: '#000', laid: '#fff', steel: ['#4a525d', '#d5dae2', '#20242b'], sheet: '#ece5d4', print: '#262b33',
    ink: '#ece5d4', soft: '#bdb8ac', name: '#bdb8ac', value: '#ece5d4', hot: '#d3202c', hotInk: '#ffffff', dark: '#15181d', edge: '#e4ddcc', bulb: '#fff6df', halo: '#e9d9ae' },
  ask: { bg: '#ffd62e', shade: '#7a4b00', laid: '#7a4b00', steel: ['#3d300a', '#b39a4a', '#1c1503'], sheet: '#fffbe9', print: '#141005',
    ink: '#141005', soft: '#473800', name: '#473800', value: '#141005', hot: '#b80f1b', hotInk: '#ffffff', dark: '#e0b10f', edge: '#141005', bulb: '#fffdf0', halo: '#fff3b4' },
  alert: { bg: '#c4121e', shade: '#4a0006', laid: '#4a0006', steel: ['#5e0610', '#f0a2a5', '#3a0308'], sheet: '#ffffff', print: '#a50d17',
    ink: '#ffffff', soft: '#ffe7e3', name: '#ffe7e3', value: '#ffffff', hot: '#ffffff', hotInk: '#a50d17', dark: '#7d0710', edge: '#ffe7e3', bulb: '#ffe0da', halo: '#ff9a8e' },
  done: { bg: '#0a7347', shade: '#012c18', laid: '#012c18', steel: ['#064a2d', '#b4e2cb', '#033420'], sheet: '#ffffff', print: '#0a7347',
    ink: '#ffffff', soft: '#def5e9', name: '#def5e9', value: '#ffffff', hot: '#ffffff', hotInk: '#a50d17', dark: '#04462a', edge: '#def5e9', bulb: '#e6fff2', halo: '#8fe6bd' },
}
const [REG, BOLD] = ['georgiap400', 'georgiap700']
// Large figures stand at their own widths, a wide "1" would tear a number apart
const OWN = { more: 'style="font-variant-numeric:proportional-nums lining-nums"' }
// The minutes of a trouble are never cut: rather smaller letters and a line more
const whole = (t, font, o) => { const got = fit(t, font, o); return got.isCut ? fit(t, font, { ...o, min: 15, lines: 3 }) : got }
const own = (x, y, t, o) => text(x, y, t, { ...o, ...OWN })
// The px a line goes down for the accent of a capital, so that it does not run into what stands above
const hat = (t, px) => (/[A-Z]\p{M}/u.test(t.normalize('NFD')) ? px : 0)

// The steps as a line of parts; the one at work is an outline, too narrow for an outline it is half full
const stepLine = (p, x, y, wide, h, ink, moving = '') => {
  const { n, done, now } = marksOf(p, wide, 3)
  const gap = n > 12 ? 1.5 : 3, cell = (wide - gap * (n - 1)) / n
  return many(n, i => i === now && cell >= 7
    ? rect(x + i * (cell + gap) + 0.5, y + 0.5, cell - 1, h - 1, 'none', `stroke="${ink}" ${moving}`)
    : rect(x + i * (cell + gap), y, cell, h, ink, i < done ? '' : i === now ? `fill-opacity=".6" ${moving}` : 'fill-opacity=".24"'))
}

// The press: a steel cylinder and the paper that runs out of it down to `foot`, one front page after the other
const press = (p, x, y, wide, foot) => {
  const { c, url } = p
  const d = wide * 0.27, left = x - wide * 0.4, w = wide * 0.8, top = y + d * 0.6, page = w * 1.12
  const at = w * 0.1, room = w * 0.8, bar = (a, b, width, h) => rect(left + at + room * a, b * page, room * width, h * page, c.print)
  const one = k => `<g transform="translate(0 ${f1(top + page * (k - 0.86))})">` + bar(0, 0.1, 1, 0.13) + bar(0, 0.27, 1, 0.022) + rect(left + at, page * 0.35, room * 0.44, page * 0.3, c.print, 'fill-opacity=".5"') +
    many(4, i => bar(0.54, 0.36 + i * 0.09, i === 3 ? 0.3 : 0.46, 0.032)) + many(2, i => bar(0, 0.73 + i * 0.09, i ? 0.7 : 1, 0.032)) + rect(left, page * 0.995, w, Math.max(0.5, page * 0.01), c.print, 'fill-opacity=".35"') + '</g>'
  return `<clipPath id="${u}c">${rect(left, top, w, foot - top, '#000')}</clipPath>` + rect(left + w * 0.05, top, w, foot - top, '#000', 'fill-opacity=".22"') + rect(left, top, w, foot - top, c.sheet) +
    `<g clip-path="${url('c')}"><g ${p.mode === 'work' ? p.move('m', 5, 1, k => `transform:translateY(${f1(page * k)}px)`) : ''}>${many((foot - top) / page + 1.2, one)}</g></g>` +
    rect(left, top, w, wide * 0.3, url('s')) + rect(x - wide / 2, y + d * 0.3, wide, d * 0.4, c.steel[2], `rx="${f1(d * 0.1)}"`) + rect(x - wide * 0.46, y, wide * 0.92, d, url('r'), `rx="${f1(d * 0.16)}"`)
}

const scene = p => {
  const { s, w, high, face, low, mode, c, isSmall, url } = p
  const isMain = face === 'main' && !low
  // The page ends 8 px above the buttons
  const TALL = low ? 66 : (p.words?.high ?? 184) - 8
  const got = isMain ? main(p) : {}
  const [x, y, wide, foot] = low ? [38, 7, 54, TALL] : isMain ? got.press : isSmall ? [58, 24, 78, TALL] : [w < 700 ? 82 : 90, 24, w < 700 ? 96 : 112, TALL]
  return {
    ...got, emblem: [x - wide / 2 - 1, y - 2, wide + 2, foot - y + 2],
    defs: grad(`${u}f`, [[0, '#fff', 0.1], [0.3, '#fff', 0], [0.86, c.shade, 0], [1, c.shade, 0.34]]) + grad(`${u}r`, [[0, c.steel[0]], [0.3, c.steel[1]], [1, c.steel[2]]]) + grad(`${u}o`, [[0, '#000', 0], [0.22, '#000', 0.18], [0.42, '#fff', 0.04], [0.56, '#fff', 0.18], [0.7, '#fff', 0.04], [0.86, '#000', 0.22], [1, '#000', 0]]) + grad(`${u}s`, [[0, '#000', 0.5], [1, '#000', 0]]) +
      `<pattern id="${u}p" width="8" height="3" patternUnits="userSpaceOnUse"><rect width="8" height="1" fill="${c.laid}" fill-opacity=".045"/></pattern>`,
    svg: rect(0, 0, w, TALL, c.bg) + rect(0, 0, w, TALL, url('p')) + rect(0, 0, w, TALL, url('f')) + rect(0, TALL, w, high - TALL, c.dark) + (got.told ?? '') + press(p, x, y, wide, foot) + (got.under ?? ''),
    lights: { ...got.lights, ...(isMain && { wheel: () => p.shine(x, (y + foot) / 2, wide, foot - y, mode === 'ask' ? 0.35 : 0.7) + rect(x - wide / 2 - 4, y - 3, wide + 8, foot - y + 3, c.bulb, `rx="4" fill-opacity=".12" stroke="${c.ink}" stroke-width="2"`) }) },
  }
}

const main = p => {
  const { s, w, mode, c, isSmall, n, url } = p
  const M = isSmall ? 18 : 24, right = w - M, BOX = isSmall ? 0 : w < 700 ? 164 : 186
  const { label, head, sub } = wordsOf(s)
  const isExtra = mode === 'ask' || mode === 'done', isLong = isExtra && isLongAsk(s)
  const isQuote = isLong && mode === 'ask' // a long question is the headline itself, "Your turn" stands on top like the label of the work
  const isBare = isSmall && isExtra && !isQuote // no room for the line: the headline is worth more than "2 other chats wait"
  const strip = isBare ? 6 : isSmall ? 24 : 27
  // The press stands on the rule at the right end of the line on top, or under it where there is no line
  const wide = isSmall ? 28 : 30, px = right - wide / 2
  const end = right - wide - 14
  const col = isSmall ? end : right - BOX - 36

  // The table takes what can be clicked, each a line of 26 px; what is left stands in the line on top
  const all = figuresOf(s, 9, ['minor']), plan = all.find(i => i.key === 'plan')
  const rest = (all.length > 5 ? figuresOf(s, 5) : all).filter(i => i.key !== 'plan')
  const rows = isSmall ? [] : rest.slice(0, plan ? 3 : 4)
  const loose = isSmall ? [] : rest.slice(rows.length)

  // The narrow line on top and its double rule
  const chats = chatsOf(s), z1 = isQuote ? 18 : 14
  const first = (mode !== 'ask' || isQuote) && label
  const wideOf = i => widthOf(`${i.name}  `, REG, 14) + widthOf(i.value, BOLD, 14)
  let to = end, mast = ''
  const put = (width, draw) => { mast += draw(to - width); to -= width + 20 }
  for (const i of loose) if (i.isHot || to - wideOf(i) > M + 180) put(wideOf(i) + (i.isHot ? 7 : 0), x => (i.isHot ? rect(x - 7, strip - 16, wideOf(i) + 14, 22, c.hot) : '') + own(x, strip, i.name, { size: 14, font: REG, fill: i.isHot ? c.hotInk : c.ink }) + own(x + widthOf(`${i.name}  `, REG, 14), strip, i.value, { size: 14, font: BOLD, fill: i.isHot ? c.hotInk : c.ink }))
  const line = first && fit(first, BOLD, { width: to - M - 10, max: z1, min: z1, lines: 1 })
  const wants = widthOf(chats, REG, 14)
  if (chats && !first && !isBare) mast += own(M, strip, chats, { size: 14, font: REG, fill: c.ink })
  else if (chats && !isBare && widthOf(first, BOLD, z1) + wants + 20 < to - M) put(wants, x => own(x, strip, chats, { size: 14, font: REG, fill: c.ink }))
  if (first) mast += own(M, strip, line.lines[0], { size: z1, font: mode === 'alert' || isQuote ? BOLD : REG, fill: c.ink })
  const rules = rect(M, strip + 8, right - M, 2.5, c.ink) + rect(M, strip + 12.5, right - M, 1, c.ink)

  // The story
  const [big1, under] = mode === 'ask' && !isQuote ? [label, head] : [head, sub]
  const from = strip + (isBare ? 20 : 22) + hat(big1, 8)
  const down = isSmall ? (isLong ? 107 : under ? 107 : 105) : 161 // letters that hang down keep off the rule under them
  const small = under && fit(under, REG, { width: col - M, max: isExtra ? (isSmall ? 18 : 27) : isSmall ? 17 : 18, min: 15, lines: isExtra ? 2 : 1, height: isLong ? (isSmall ? 42 : 60) : isSmall ? 36 : 46, keep: isLong ? 1 : 0.72 })
  // The size of the headline is the news itself: his turn over a trouble, a trouble over work
  const isAlert = mode === 'alert', isTitle = isExtra && !isQuote
  const deck = small ? small.size * 1.42 + (small.lines.length - 1) * small.lead : 0
  const big = (isAlert ? whole : fit)(big1, BOLD, { width: col - M, max: isTitle ? (isLong ? (isSmall ? 46 : 64) : isSmall ? 74 : 100) : isAlert ? (isSmall ? 40 : 56) : isSmall ? 34 : 46, min: isQuote ? 15 : isSmall ? 20 : 24, lines: isTitle ? 1 : isSmall && !isQuote ? 2 : 3,
    height: isTitle ? (down - from - deck) / 0.7 : (down - from - deck) * (isSmall ? 1 : 1.17), lead: isSmall ? 1.12 : isQuote ? 1.14 : isAlert ? 1 : 1.06, keep: isQuote || (isAlert && !isSmall) ? 1 : isSmall ? 0.9 : 0.8 })
  const tall = big.size * 0.7 + (big.lines.length - 1) * big.lead + deck
  const y = from + (down - from - tall) / 2 + big.size * 0.7
  const deckY = y + (big.lines.length - 1) * big.lead + (small ? small.size * 1.42 : 0)
  const story = block(M - big.size * 0.02, y, big, { font: BOLD, fill: c.ink, track: f1(-big.size * 0.018), ...OWN }) + (small ? block(M, deckY, small, { font: REG, fill: c.ink, ...OWN }) : '')
  // At work the shadow and the shine of a roller go down over the story, as if it were just being printed
  const across = isSmall ? w : col + 18
  const roller = mode === 'work' ? `<clipPath id="${u}k">${rect(0, strip + 14, across, (isSmall ? 112 : 176) - strip - 14, '#000')}</clipPath><g clip-path="${url('k')}"><g ${p.move('o', 8, 32, k => `transform:translateY(${f1(((isSmall ? 112 : 176) - strip + 40) * ease(k / 0.75))}px)`)}>${rect(0, strip - 30, across, 44, url('o'))}</g></g>` : ''
  // The line that gets the arrow: the tag of a trouble, "Your turn" over a long question, else what stands under the giant line
  const turn = isAlert || isQuote ? first && { x: M, y: strip, t: line.lines[0], size: z1, font: BOLD } : small && { x: M, y: deckY + (small.lines.length - 1) * small.lead, t: small.lines.at(-1), size: small.size, font: REG }

  // The table of rates, tasks on top of it as the largest
  const lit = (x, y, t, { fill, ...o }) => p.arrow(x, y, t, { ...o, ...OWN }, fill)
  const card = (x, y, w, h) => rect(x, y, w, h, c.bulb, `fill-opacity="${mode === 'ask' ? 0.72 : 0.2}" stroke="${c.ink}" stroke-opacity=".6"`)
  let under2 = rules, things
  if (isSmall) {
    const o = { name: { font: 'georgia400', size: 14 }, value: { font: 'georgia700', size: 20 }, gap: [22, 60], extra: [], max: 4, pad: 7 }
    const [hot, calm] = [true, false].map(is => figuresOf(s).filter(i => i.isHot === is).map(i => i.key))
    let row = rowOf(s, M, right - M, o)
    // Where a figure in trouble would have to go, those that are in trouble stand alone
    if (!hot.every(k => row.some(i => i.key === k))) row = rowOf(s, M, right - M, { ...o, skip: calm, gap: [8, 60] })
    const between = row.length > 1 ? row[1].left - row[0].left - row[0].width : 0
    under2 += (n ? stepLine(p, M, 113, right - M, 5, c.ink, breath(p)) : rect(M, 114, right - M, 1, c.ink)) + row.map((i, k) => k && !i.isHot && !row[k - 1].isHot ? rect(i.left - between / 2, 124, 1, 40, c.ink, 'fill-opacity=".45"') : '').join('')
    things = pairs(p, row, 160, o)
  } else {
    const x = right - BOX
    under2 += rect(x - 18, from, 1, 170 - from, c.ink, 'fill-opacity=".5"')
    const z = plan ? 14.5 : 16, vz = plan ? 15.5 : Math.min(26, ...rows.map(i => (BOX - widthOf(i.name, REG, z) - 24) / widthOf(i.value, BOLD, 1)))
    const lead = plan ? 26 : Math.min(38, (170 - from) / rows.length), start = plan ? 92 : (from + 170 - rows.length * lead) / 2
    things = rows.map((i, k) => {
      const top = start + k * lead, yy = top + lead / 2 + vz * 0.35, tag = Math.min(lead - 2, vz * 1.5)
      const draw = (ink, name) => name(x, yy, i.name, { size: z, font: REG, fill: ink }) + own(right, yy, i.value, { size: vz, font: BOLD, fill: ink, anchor: 'end' }) +
        `<path d="M${f1(x + widthOf(i.name, REG, z) + 14)} ${f1(yy - 1)}H${f1(right - widthOf(i.value, BOLD, vz) - 6)}" stroke="${ink}" stroke-opacity=".55" stroke-width="1.300" stroke-linecap="round" stroke-dasharray="0 4.500"/>`
      const label = more => rect(x - 7, top + (lead - tag) / 2, BOX + 14, tag, c.hot, more)
      return {
        key: i.key, left: x - 1, width: BOX + 2, y: top, h: Math.max(26, lead - 0.01),
        svg: (i.isHot ? label('') : '') + draw(i.isHot ? c.hotInk : c.ink, own),
        light: () => (i.isHot ? label('') + label(`style="fill:${mode === 'alert' ? c.hotInk : '#fff'}" fill-opacity=".14"`) : card(x - 7, top + 1, BOX + 14, lead - 2)) + draw(i.isHot ? c.hotInk : c.ink, lit),
      }
    })
    if (plan) {
      // A plan of three digits beside its name
      const size = Math.min(37, 37 * (right - x - widthOf(plan.name, REG, 17) - 8) / widthOf(plan.value, BOLD, 37))
      const draw = name => name(x, 74, plan.name, { size: 17, font: REG, fill: c.ink }) + own(right, 74, plan.value, { size, font: BOLD, fill: c.ink, anchor: 'end', track: -0.8 })
      things.unshift({ key: 'plan', left: x - 1, width: BOX + 2, y: 44, h: 47, svg: draw(own) + stepLine(p, x, 85, BOX, 5, c.ink, breath(p)),
        light: () => card(x - 7, 43, BOX + 14, 48) + draw(lit) + stepLine(p, x, 85, BOX, 5, c.ink) })
    }
  }
  // A tag longer than the column of the story lies over the table: then only its own line can be clicked
  const reach = turn && isAlert ? M + widthOf(turn.t, BOLD, z1) + 7 : 0, isWide = reach > col, top = isAlert || isQuote ? 5 : from - 5
  return {
    // The letters come before all that moves, so that a changed figure leaves the moving picture alone
    things, told: mast + story, under: under2 + roller, press: isBare ? [px, strip + 21, wide, strip + 21 + 34] : [px, 4, wide, strip + 9],
    words: { svg: '', left: M, end: Math.max(M + big.width, small ? M + small.width : 0, reach), y: top, h: isWide ? 30 : (isSmall ? 111 : 172) - top, turn },
    lights: { ask: () => {
      const { x, y, t, size, font } = turn, on = p.arrow(x, y, t, { size, font, ...OWN }, mode === 'alert' ? '#fff' : c.ink)
      return mode === 'alert' ? on.replace('#ffd23c', '#ffe88f') : p.shine(x + widthOf(t, font, size) / 2, y - size * 0.36, widthOf(t, font, size) * 0.7 + 10, 24, 0.95) + on
    } },
  }
}
const breath = p => p.now < 0 ? '' : p.move('n', 3, 8, k => `opacity:${(0.675 + 0.325 * Math.cos(2 * Math.PI * k)).toFixed(3)}`)

// The corner of the page: its rule, a large initial, a picture and the columns
const thumb = p => {
  const { c, url } = p
  const col = (x, y, wide, n, last) => many(n, i => rect(x, y + i * 6, i === n - 1 ? wide * last : wide, 2.4, c.ink, 'fill-opacity=".62"'))
  return `<defs>${grad(`${u}f`, [[0, '#fff', 0.14], [0.35, '#fff', 0], [0.8, c.shade, 0], [1, c.shade, 0.34]])}</defs>` + rect(0, 0, 160, 72, c.bg) + many(24, i => rect(0, i * 3, 160, 1, c.laid, 'fill-opacity=".045"')) + rect(0, 0, 160, 72, url('f')) +
    rect(10, 8, 140, 3.4, c.ink) + rect(10, 13.4, 140, 1.2, c.ink) + own(8, 61, 'N', { size: 56, font: BOLD, fill: c.ink }) + rect(64, 22, 86, 9, c.ink) + col(64, 37, 40, 5, 0.6) + col(110, 37, 40, 5, 1)
}

export const frontPage = skin({ look: PAPER, font: ['georgia400', 'georgia700'], scene, thumb, place: p => (p.isSmall ? { x: 114 } : { x: p.w < 700 ? 156 : 176 }) })

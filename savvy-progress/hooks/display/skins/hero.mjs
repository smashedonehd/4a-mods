// 7: one huge thing before the sunrise. At work the light under the horizon breathes and grows with the tasks; on his turn the sun is up
import { at, many, oval, pairs, rnd, skin, u } from '../base.mjs'
import { block, f1, figuresOf, fit, glow, grad, isLongAsk, rowOf, text, widthOf, wordsOf } from '../kit.mjs'

const SKY = {
  work: { sky: [[0, '#0a0f2a'], [0.6, '#151a45'], [1, '#262560']], glow: [[0, '#f3cfe0'], [0.09, '#c9a2df', 0.95], [0.2, '#8a74cc', 0.72], [0.45, '#6257b4', 0.6], [1, '#3a3c94', 0]], rim: '#f6dcee', orb: '#fbeaf4', foot: '#f4dcf0',
    ink: '#ffffff', soft: '#d6d9f7', name: '#d6d9f7', value: '#ffffff', hot: '#d81e2b', hotInk: '#ffffff', dark: '#070a1c', edge: '#dfe2fb', bulb: '#fff0fa', halo: '#b9a4ee' },
  ask: { sky: [[0, '#ffb02a'], [0.5, '#ffcb58'], [1, '#ffe39c']], glow: [[0, '#fff1bd'], [0.25, '#ffecab', 0.95], [0.6, '#ffe08a', 0.6], [1, '#ffd36a', 0]], rim: '#ffffff', orb: '#fffdf0', foot: '#271502',
    ink: '#271502', soft: '#573706', name: '#573706', value: '#271502', hot: '#c91824', hotInk: '#ffffff', dark: '#4b2905', edge: '#ffe9ba', bulb: '#ffffff', halo: '#fff7d6' },
  alert: { sky: [[0, '#6d0410'], [0.6, '#a30b17'], [1, '#b8111c']], glow: [[0, '#ff9a7d'], [0.2, '#f2483f', 0.55], [1, '#d21d27', 0]], rim: '#ffd9cc', orb: '#ffc3b3', foot: '#ffd9cf',
    ink: '#ffffff', soft: '#ffe9e6', name: '#ffe9e6', value: '#ffffff', hot: '#ffffff', hotInk: '#a00a13', dark: '#3d0207', edge: '#ffe0dc', bulb: '#ffe0d8', halo: '#ff8d7c' },
  done: { sky: [[0, '#033d29'], [0.6, '#066444'], [1, '#076345']], glow: [[0, '#eafff1'], [0.09, '#a5f3c8', 0.8], [0.22, '#3fc98b', 0.29], [1, '#17a36c', 0]], rim: '#e4fff0', orb: '#f2fff7', foot: '#ffffff',
    ink: '#ffffff', soft: '#e0f8ec', name: '#e0f8ec', value: '#ffffff', hot: '#ffffff', hotInk: '#a00a13', dark: '#02291b', edge: '#d6f5e5', bulb: '#e6fff1', halo: '#7fe6b4' },
}
const THIN = 'segoep300', SEMI = 'segoe600'
// Large figures stand at their own widths, a wide "1" would tear a number apart
const OWN = { more: 'style="font-variant-numeric:proportional-nums lining-nums"' }
// The minutes of a trouble are never cut: rather smaller letters
const whole = (t, font, o) => { const got = fit(t, font, o); return got.isCut ? fit(t, font, { ...o, min: 18 }) : got }
// The px a line goes down for the accent of a capital, so that it does not run into what stands above
const hat = (t, px) => (/[A-Z]\p{M}/u.test(t.normalize('NFD')) ? px : 0)

// The old moon before the sunrise: its dark side in a faint light, the bright edge towards the sun
const moon = (c, x, y, r, turn) => oval(x, y, r, r, c.orb, 'fill-opacity=".1"') + `<path transform="translate(${f1(x)} ${f1(y)}) rotate(${turn})" d="M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${f1(r * 1.25)} ${f1(r * 1.25)} 0 0 0 0 ${-r}Z" fill="${c.orb}"/>`

const scene = p => {
  const { s, w, high, face, low, mode, c, isSmall, n, url } = p
  const isMain = face === 'main' && !low, isUp = mode === 'ask' || mode === 'done'
  const got = isMain ? main(p) : {}
  // The horizon at `cx`, where the light is, and the thing over it: the sun when it is up, else the moon
  const hor = low ? 60 : isMain ? 167 : 124, cx = isMain ? got.cx : low ? 36 : isSmall ? 58 : w < 700 ? 79 : 86
  const sun = isMain ? got.sun : low ? 21 : isSmall ? 34 : 46
  const [mx, my, r] = isMain ? (isSmall ? [got.moon, 22, 10] : [got.moon, 27, 12]) : low ? [cx, 27, 13] : [cx, isSmall ? 60 : 58, isSmall ? 20 : 26]
  // While the work goes on the height of the light follows the tasks. In the compact form the light alone moves: it is never so low that one
  // could not see it, and its breath goes further down
  const p0 = n ? s.plan.p : 0.3, part = mode === 'work' ? (low ? 0.5 + p0 / 2 : p0) : 1, wide = isMain ? w : low ? 260 : isSmall ? 340 : 480, k = isMain ? 1 : low ? 0.42 : 0.72
  const [rx, ry] = mode === 'ask' ? [w * 0.75, 200 * k] : mode === 'done' ? [wide * 0.5, 170 * k] : [wide * (0.28 + 0.34 * part), (30 + 130 * part) * k]
  const wave = q => 0.5 - 0.5 * Math.cos(2 * Math.PI * q)
  const breath = mode === 'work' ? p.move('g', 8, 32, q => `transform:scale(${f1(100 + 9 * wave(q)) / 100},${f1(100 + 24 * wave(q)) / 100});opacity:${(low ? 0.3 + 0.7 * wave(q) : 0.88 + 0.12 * wave(q)).toFixed(3)}`)
    : mode === 'alert' ? p.move('g', 2, 8, q => `opacity:${(0.62 + 0.38 * wave(q + 0.5)).toFixed(3)}`) : ''
  // A few stars in the free strip on top, on the other faces around the moon; some of them twinkle
  const stars = (from, to) => many(mode === 'work' && !low ? to - from : 0, i => {
    const v = rnd(from + i + 5), x = isMain ? 10 + v * (w - 20) : 8 + v * (cx + 40), y = isMain ? 4 + rnd(from + i + 60) * 13 : 8 + rnd(from + i + 60) * 84
    return Math.hypot(x - mx, y - my) < r * 1.9 ? '' : oval(x, y, 0.5 + rnd(from + i + 90) * 0.5, 0.5 + rnd(from + i + 90) * 0.5, '#fff')
  })
  const twinkle = mode === 'work' && !low ? `<g opacity=".5">${stars(0, 13)}</g><g ${p.move('e', 5, 10, q => `opacity:${(0.2 + 0.75 * wave(q)).toFixed(3)}`)}>${stars(13, 19)}</g>` : ''
  const land = `M0 ${hor + 6}Q${f1(cx)} ${hor - 6} ${w} ${hor + 8}`
  // All done: the light over the land is the news, the sun shows no more than its edge
  const down = mode === 'done' ? (isMain ? 0.62 : 0.3) * sun : 0
  return {
    ...got, emblem: !isMain ? (low ? [8, 5, 56, 56] : [cx - 57, 10, 114, 116]) : isUp ? [cx - sun - 2, hor - 44, sun * 2 + 4, 50] : [mx - 18, my - 18, 36, 36],
    defs: grad(`${u}b`, c.sky, { y2: hor + 12, x2: 0, more: at }) + (isUp ? glow(`${u}s`, [[0, '#fff'], [0.86, c.orb], [1, c.orb, 0]]) : '') + glow(`${u}q`, c.glow) + glow(`${u}r`, [[0, c.rim], [1, c.rim, 0]], `${at} cx="${f1(cx)}" cy="${hor}" r="${f1((isMain ? w : wide * 1.4) * 0.62)}"`) +
      glow(`${u}o`, [[0, c.orb, 0.4], [0.35, c.orb, 0.14], [1, c.orb, 0]]) + grad(`${u}i`, [[0.45, c.ink], [1, c.foot]]),
    svg: `<rect width="${w}" height="${hor + 12}" fill="${url('b')}"/>${twinkle}<g transform="translate(${f1(cx)} ${hor + 18})"><g ${breath}>${oval(0, 0, rx, ry, url('q'))}</g></g>` +
      (isUp ? oval(cx, hor + down, sun, sun, url('s')) : oval(mx, my, r * 2.6, r * 2.6, url('o')) + moon(c, mx, my, r, isMain ? 140 : 112)) +
      `<path d="${land}V${high}H0Z" fill="${c.dark}"/><path d="${land}" fill="none" stroke="${url('r')}" stroke-width="1.500"/>` +
      // The sheet of a question lets the ground be seen: the horizon must not run through its lines
      (face === 'ask' ? `<rect x="${p.words.left - 12}" y="8" width="${w - p.edge - p.words.left + 20}" height="${p.words.high - 16}" rx="10" fill="${mode === 'ask' ? '#fff3d6' : c.dark}"/>` : ''),
    // Under the pointer the sun rises whole and carries the word; the moon gets a ring, the word stands on the land
    ...(!low && { lights: { wheel: () => isUp
      ? { defs: `<clipPath id="${u}h"><path d="M0 0H${w}V${hor + 8}Q${f1(cx)} ${hor - 6} 0 ${hor + 6}Z"/></clipPath>`,
        body: `<g clip-path="${url('h')}">${p.shine(cx, hor, sun * 2.1, sun * 2.1, 1)}<circle cx="${f1(cx)}" cy="${hor}" r="${sun}" fill="#fff"/></g>` + text(cx, hor - sun * 0.24, isMain ? 'More ›' : '‹ Back', { size: sun < 40 ? 13 : 15, font: 'segoe700', fill: mode === 'ask' ? c.ink : c.dark, anchor: 'middle' }) }
      : p.shine(mx, my, r * 2.8, r * 2.8, 0.9) + `<circle cx="${f1(mx)}" cy="${my}" r="${f1(r * 1.3 + 2)}" fill="none" stroke="${c.ink}" stroke-opacity=".75" stroke-width="1.500"/>` + moon(c, mx, my, r, isMain ? 140 : 112) + (isMain ? '' : text(cx, hor + 24, '‹ Back', { size: 15, font: 'segoe700', fill: '#fff', anchor: 'middle' })) } }),
  }
}

const main = p => {
  const { s, w, mode, c, url } = p, { label, head, sub } = wordsOf(s), all = figuresOf(s)
  // Three troubles do not fit beside the huge figure of a middling width: they stand under it, as in the narrow form
  const isSmall = p.isSmall || (w < 680 && all.filter(i => i.isHot).length > 2)
  const M = isSmall ? 18 : 26, right = w - M
  // The figure the headline is about, else one that is in trouble too
  const it = mode === 'work' ? all.find(i => i.key === 'plan') : mode === 'alert' && (all.find(i => i.isTold) ?? all.find(i => i.isHot))
  // The line on top ends before the moon
  const high = right - 40, one = (t, font, size, width) => fit(t, font, { width, max: size, min: size, lines: 1 }).lines[0]
  let huge, svg, x = M, end, turn, things = []
  if (it) {
    // A figure over the whole height, its name in the corner over the small part, the words beside it
    const size = Math.min(isSmall ? 108 : w < 700 ? 150 : 170, (w * 0.4) / (widthOf(it.big, THIN, 1, -0.04) + widthOf(it.unit, THIN, 0.46)))
    const y = isSmall ? 22 + size * 0.71 : 86 + size * 0.355
    const left = M - size * (/^[147]/.test(it.big) ? 0.02 : 0.055) // digits with a point or a stem at the left stand closer to their edge
    const next = left + widthOf(it.big, THIN, size, -size * 0.04) + size * 0.03
    const draw = (fill, name) => text(left, y, it.big, { size, font: THIN, fill, track: f1(-size * 0.04), ...OWN }) + text(next, y, it.unit, { size: size * 0.46, font: THIN, fill, ...OWN }) + name(next + 4, y - size * 0.71 + 12, it.name, { size: 16, font: SEMI, fill: c.ink })
    const reach = next + Math.max(widthOf(it.unit, THIN, size * 0.46), 4 + widthOf(it.name, SEMI, 16))
    things = [{ key: it.key, left: M, width: reach - M, y: 8, h: isSmall ? 100 : 152, svg: draw(url('i'), text),
      light: () => p.shine((M + reach) / 2, y - size * 0.36, (reach - M) * 0.8, size * 0.6, 0.8) + draw(c.ink, (a, b, t, { fill, ...o }) => p.arrow(a, b, t, o, fill)) }]
    x = reach + (isSmall ? 23 : 34)
    const room = right - x
    const big = fit(head, SEMI, { width: room, max: isSmall ? 26 : 32, min: isSmall ? 17 : 21, lines: isSmall ? 3 : 2, height: sub ? 44 : 66, lead: 1.14, keep: isSmall ? 0.85 : 0.72 })
    const small = sub && fit(sub, 'segoe400', { width: room, max: big.lines.length > 2 ? 15 : 19, min: 15, lines: 2, height: 36 })
    const top = isSmall ? 32 : 35, yy = top + 10 + big.size * 0.82
    const line = s.ask || widthOf(label, SEMI, 15) <= high - x ? one(label, SEMI, 15, high - x - (s.ask ? 6 : 0)) : ''
    svg = (line ? text(x, top, line, { size: 15, fill: c.soft }) : '') + block(x, yy, big, { font: SEMI, fill: c.ink }) + (small ? block(x, yy + (big.lines.length - 1) * big.lead + small.size * 1.4, small, { font: 'segoe400', fill: c.ink }) : '')
    turn = { x, y: top, t: line, size: 15, font: SEMI }
    end = x + Math.max(big.width, widthOf(line, SEMI, 15) + 7)
  } else if (mode !== 'alert' && isLongAsk(s)) {
    // A long question is the huge thing itself, under a small "Your turn"; "All done" stays the larger one, there it is the news
    const isAsk = mode === 'ask', over = isAsk ? { size: isSmall ? 18 : 20, font: SEMI } : { size: isSmall ? 40 : 48, font: THIN, ...OWN }
    const y = isAsk ? (isSmall ? 28 : 34) : 18 + over.size * 0.71, font = isAsk ? 'segoe400' : SEMI // thin letters are too faint at this size
    const big = fit(s.ask, font, { width: right - M, max: isAsk ? 38 : 25, min: 15, lines: isSmall ? 3 : 2, height: 101 - y, keep: 1 })
    const from = y + 10 + big.size * 0.8, last = big.lines.length - 1
    huge = text(M - (isAsk ? 0 : over.size * 0.04), y, isAsk ? label : head, { ...over, fill: c.ink })
    svg = block(M, from, big, { font, fill: c.ink })
    turn = isAsk ? { x: M, y, t: label, ...over } : { x: M, y: from + last * big.lead, t: big.lines[last], size: big.size, font }
    end = M + big.width
  } else {
    // Words as the huge thing: what is wanted stands beside them, or under them where there is no room
    const isShort = mode === 'ask' || mode === 'done', [first, under] = mode === 'ask' ? [label, head] : [head, sub]
    const beside = isShort && !isSmall && under
    // The headline of a trouble takes the whole width; what follows from it stands at the end of the small line over it
    const isOver = !isShort && under && widthOf(label, SEMI, 16) + widthOf(under, SEMI, 16) + 24 < high - M
    const isUnder = under && !beside && !isOver
    const big = (mode === 'alert' ? whole : fit)(first, THIN, { width: (right - M) * (beside ? 0.64 : 1), max: isShort ? (isSmall ? 78 : 114) : isUnder ? 50 : 72, min: isUnder ? 24 : 28, lines: isShort ? 1 : 2, height: isShort ? 118 : isUnder ? 50 : isSmall ? 70 : 72, lead: 1.06, keep: 0.6 })
    const track = -big.size * 0.025, tall = big.size * 0.71 + (big.lines.length - 1) * big.size * 1.06
    const y = isShort ? (isSmall ? 20 + big.size * 0.71 : 100) : (isUnder ? 42 : Math.max(41, 38 + (62 - tall) / 2)) + hat(big.lines[0], 6) + big.size * 0.71
    const wide = Math.max(...big.lines.map(l => widthOf(l, THIN, big.size, track))), last = y + (big.lines.length - 1) * big.lead
    const small = under && !isOver && fit(under, SEMI, beside ? { width: right - M - wide - 30, max: 28, min: 18, lines: 3, lead: 1.16 } : { width: right - M, max: isShort ? 23 : 18, min: 16, lines: 1 })
    const line = isShort || !label ? '' : one(label, SEMI, 16, high - M), sx = beside ? M + wide + 18 : M
    const sy = small && (beside ? y - (small.lines.length - 1) * small.lead : last + small.size * (isShort ? 1.35 : 1.5))
    huge = block(M - big.size * 0.04, y, big, { font: THIN, fill: url('i'), track: f1(track), ...OWN })
    svg = (line ? text(M, 28, line, { size: 16, fill: c.soft }) : '') + (isOver ? text(high, 28, under, { size: 16, fill: c.ink, anchor: 'end' }) : '') + (small ? block(sx, sy, small, { font: SEMI, fill: c.ink }) : '')
    turn = line ? { x: M, y: 28, t: line, size: 16, font: SEMI } : small && { x: sx, y: sy + (small.lines.length - 1) * small.lead, t: small.lines.at(-1), size: small.size, font: SEMI }
    end = Math.max(M + wide, small ? sx + small.width : 0)
  }

  // The figures beside the huge one or under the words; before the sun they end
  const sun = isSmall ? 28 : w < 700 ? 34 : 44
  const cx = mode === 'work' || it ? M + (isSmall ? 60 : 110) : mode === 'alert' ? w * 0.6 : w < 700 ? w - (isSmall ? 38 : 46) : w * 0.84
  const from = isSmall ? M : x, room = (mode === 'ask' || mode === 'done' ? cx - sun - 14 : right) - from
  const o = { name: { font: SEMI, size: 14, ...OWN }, value: { font: SEMI, size: 21, ...OWN }, skip: it ? [it.key] : [], gap: [isSmall ? 16 : 20, 44], max: isSmall ? 5 : 9, pad: 8 }
  let row = rowOf(s, from, room, o)
  // Where a figure in trouble would have to go, those that are in trouble stand alone
  const loud = all.filter(i => i !== it && i.isHot)
  for (const closer of [{ gap: [8, 44] }, { gap: [6, 44], pad: 5 }]) if (!loud.every(h => row.some(i => i.key === h.key))) row = rowOf(s, from, room, { ...o, skip: [...o.skip, ...all.filter(i => !i.isHot).map(i => i.key)], extra: [], ...closer })
  return { cx, sun, moon: right - 12, things: [...things, ...pairs(p, row, 152, o)], words: { svg: (huge ?? '') + svg, left: x, end: mode === 'alert' ? Math.min(end, high - 12) : end, y: 8, h: 101, turn } }
}

// One thin figure over the whole height and the light behind the land
const thumb = p => {
  const { c, mode, url } = p, isUp = mode === 'ask' || mode === 'done', cx = isUp ? 112 : 58
  const land = `M0 66Q${cx} 56 160 67`
  return `<defs>${grad(`${u}b`, c.sky)}${glow(`${u}q`, c.glow)}${glow(`${u}s`, [[0, '#fff'], [0.86, c.orb], [1, c.orb, 0]])}${glow(`${u}r`, [[0, c.rim], [1, c.rim, 0]], `${at} cx="${cx}" cy="61" r="100"`)}${grad(`${u}i`, [[0.45, c.ink], [1, c.foot]])}</defs>` +
    `<rect width="160" height="72" fill="${url('b')}"/>` + oval(cx, 70, mode === 'ask' ? 130 : 86, mode === 'ask' ? 90 : 58, url('q')) + (isUp ? oval(cx, mode === 'ask' ? 58 : 72, 24, 24, url('s')) : moon(c, 128, 22, 10, 140)) +
    `<path d="${land}V72H0Z" fill="${c.dark}"/><path d="${land}" fill="none" stroke="${url('r')}" stroke-width="1.500"/>` + text(20, 61, '3', { size: 80, font: THIN, fill: url('i'), ...OWN })
}

export const hero = skin({ look: SKY, scene, thumb })

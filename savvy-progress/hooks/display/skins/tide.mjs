// 11: the tide. The sea rises with every finished task, the gauge at the right says how far. A trouble is a storm, his turn the sun on calm water
import { curve, flat, inline, many, mix, oval, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, figuresOf, fit, glow, isLongAsk, text, widthOf } from '../kit.mjs'

const REST = { name: '#f1f6f6', value: '#fff', hot: '#cf1a24', hotInk: '#fff' }
const TIDE = {
  work: { sky: ['#8299aa', '#aebfc9', '#e2e9ea'], far: ['#b3c7d0', '#86a3b2'], a: ['#a3bfcb', '#5d8397'], b: ['#7ea3b4', '#345d72'], c: ['#4f8096', '#123240'], board: '#f7fafa', staff: '#12303d', hill: ['#a9bcc6', '#8fa8b5'], light: '#f2f8f9',
    ink: '#0b222d', soft: '#1d3644', ...REST, dark: '#0d2633', edge: '#e4eef2', bulb: '#ffffff', halo: '#dfeef3' },
  ask: { sky: ['#f5a92c', '#ffc94f', '#ffe695'], far: ['#ffdc8a', '#f3b552'], a: ['#f6b957', '#cf8339'], b: ['#d98f42', '#94512a'], c: ['#a35d2e', '#43200e'], board: '#fff6df', staff: '#54280f', light: '#fff9e0',
    ink: '#2a1602', soft: '#3f2404', ...REST, dark: '#381a0c', edge: '#ffe6ad', bulb: '#fffdf0', halo: '#fff3c4' },
  alert: { sky: ['#4a040a', '#a40e17', '#cf3a31'], far: ['#a3252a', '#6a0f16'], a: ['#96212a', '#4c0a10'], b: ['#6c131b', '#2a0508'], c: ['#4b0c13', '#140103'], board: '#ffe9e5', staff: '#1d0204', light: '#ffd3c9',
    ink: '#fff', soft: '#ffe3df', ...REST, hot: '#fff', hotInk: '#a90d16', dark: '#120103', edge: '#ffe3df', bulb: '#ffd3c9', halo: '#ff7a6a' },
  done: { sky: ['#7fd8ba', '#bff0d8', '#f4fff0'], far: ['#b4f2db', '#6fdabb'], a: ['#86e8cb', '#36bd98'], b: ['#4fcfab', '#128e6e'], c: ['#1fa27f', '#044c39'], board: '#fcfffd', staff: '#04392b', hill: ['#8fd8bd', '#4eb393'], light: '#f3fff8',
    ink: '#03382a', soft: '#0a4a39', ...REST, dark: '#034334', edge: '#dcf7ec', bulb: '#ffffff', halo: '#d6ffec' },
}

// A strip of waves `L` long, so that a shift by L loops; what lies under its deepest trough stands still. The light is a thin blade, thickest
// at the crest
const swell = (w, { y, high, L, phase, blade, pad = L, step = L / 24 }, fill, light) => {
  const fn = v => { const a = (Math.PI * 2 * (v + phase)) / L; return y + high * (0.5 * Math.sin(a) + 0.42 * Math.sin(2 * a + 1.3) + 0.3 * Math.sin(5 * a + 0.4)) }
  const under = v => fn(v) + blade * Math.max(0, 1 - (fn(v) - y + high) / (high * 1.2)) ** 1.5
  const crest = curve(fn, -pad, w + pad, step)
  return `<path d="${crest}V${f1(y + high * 1.25 + 1)}H${-pad}Z" fill="${fill}"/>` + (light ? `<path d="${crest}${curve(under, w + pad, -pad, step).replace('M', 'L')}Z" fill="${light}" fill-opacity=".7"/>` : '')
}
// A heavy sea: long backs that rise to a crest which breaks forward, white at the lip, with the foam running down behind it.
// Two waves of unlike size make one tile of the length L
const surf = (w, { y, high, L, phase, id }, fill, light) => {
  const waves = [[0, 0.58, 1], [0.58, 0.42, 0.68]].map(([from, part, tall]) => (a, b) => `${f1((from + part * a) * L)} ${f1(y - high * tall * b)}`)
  const tile = waves.map(q => `C${q(0.28, 0)} ${q(0.46, 0.42)} ${q(0.62, 0.84)}C${q(0.71, 1.06)} ${q(0.87, 1.04)} ${q(0.93, 0.56)}C${q(0.88, 0.76)} ${q(0.8, 0.72)} ${q(0.79, 0.42)}C${q(0.78, 0.12)} ${q(0.89, 0)} ${q(1, 0)}`).join('')
  const foam = waves.map(q => `M${q(0.4, 0.3)}C${q(0.5, 0.52)} ${q(0.56, 0.72)} ${q(0.62, 0.84)}C${q(0.71, 1.06)} ${q(0.87, 1.04)} ${q(0.93, 0.56)}C${q(0.89, 0.72)} ${q(0.82, 0.74)} ${q(0.795, 0.5)}Q${q(0.77, 0.74)} ${q(0.735, 0.58)}Q${q(0.71, 0.8)} ${q(0.665, 0.56)}Q${q(0.63, 0.7)} ${q(0.575, 0.46)}Q${q(0.52, 0.52)} ${q(0.4, 0.3)}Z`).join('')
  const veins = waves.map(q => `M${q(0.66, 0.42)}Q${q(0.6, 0.12)} ${q(0.42, 0.02)}M${q(0.735, 0.44)}Q${q(0.72, 0.08)} ${q(0.6, -0.14)}`).join('')
  return `<defs><g id="${u}${id}"><path d="M-0.500 ${f1(y + 1)}V${f1(y)}H0${tile}H${L + 0.5}V${f1(y + 1)}Z" fill="${fill}"/><path d="${veins}" fill="none" stroke="${light}" stroke-opacity=".3"/><path d="${foam}" fill="${light}" fill-opacity=".9"/></g></defs>` + many(Math.ceil(w / L) + 2, i => `<use href="#${u}${id}" x="${f1((i - 1) * L - phase)}"/>`)
}

// The gauge: a staff with a field for each step, from `top` to `foot`. Dry ones are open to the sky, the water fills the finished ones
const fieldsOf = (c, n, x, G, top, foot, isStorm) => {
  const mark = k => foot - (foot - top) * k
  return rect(x, top - 3, G, foot - top + 24, c.board, `fill-opacity="${isStorm ? 0.12 : 0.34}"`) + many(n, i => (i % (n > 12 ? Math.ceil(n / 8) : 1) ? '' : rect(x, mark(i / n) - 0.8, G, 1.6, c.staff))) +
    [x, x + G - 3].map(v => rect(v, top - 4, 3, foot - top + 24, c.staff)).join('') + rect(x - 3, top - 7, G + 6, 5, c.staff, 'rx="1.500"') + rect(x - 3, top - 7, G + 6, 1, '#fff', 'fill-opacity=".45"')
}
// What of it stands in the water, down to `end`
const sunkOf = (c, n, done, x, G, top, foot, level, end, rail, fill = rail) => {
  const mark = k => foot - (foot - top) * k, each = (foot - top) / n
  return [x, x + G - 3].map(v => rect(v, level, 3, Math.max(0, end - level), rail, 'fill-opacity=".45"')).join('') +
    (n > 12 ? rect(x + 5, level + 1, G - 10, Math.max(0, end - level - 1), done ? fill : 'none') : many(done, i => { const y = mark((i + 1) / n) + 1.3; return y > end - 3 ? '' : rect(x + 5, y, G - 10, Math.min(each - 2.6, end - y), fill, 'rx="1.500"') }))
}

const scene = p => {
  const { s, w, face, low, mode, c, isSmall, edge, n, done, now, high: bottom, url, move } = p
  const isMain = face === 'main' && !low
  const isStorm = mode === 'alert', isFlat = mode === 'ask' || mode === 'done'
  const isLong = isLongAsk(s) && mode === 'ask' && isMain
  // On the main face the water at the gauge stands at the mark of the last finished step, between the words and the figures. On the other faces
  // it stands under the settings, and the gauge moves instead. The compact form has no room for that: there the gauge stands in shallow water
  const G = low ? 26 : isSmall ? 24 : 34
  const gx = low ? 23 : w - edge - G
  const part = n ? done / n : 0.3
  const level = low ? (isStorm ? 60 : 55) : isMain ? 154 - 60 * part : 123
  const [top, foot] = low ? [14, 56] : isMain ? [94, 154] : [level - 60 * (1 - part), level + 60 * part]
  const horizon = low ? level - 3 : isMain ? Math.min(141, level - mix(2, 6, part)) : 118
  const front = low ? level + 4 : isMain ? Math.min(147, level + mix(3, 17, part)) : isStorm ? 134 : 128
  const high = low ? (isStorm ? [4, 7, 6] : isFlat ? [0.2, 0.4, 0.5] : [0.8, 1.3, 1.6]) : isFlat ? [0.5, 0.8, 1] : isStorm ? [9, isMain ? Math.min(17, level - 87) : 11, isMain ? 15 : 10] : [2.8, isMain ? 4.4 : 3.4, isMain ? 4 + 3 * part : 3.4]
  const brim = isStorm ? level - high[1] : horizon // the words and the count keep above it

  // The far water, two waves between which the gauge stands, and the near one the figures lie on: whole pixels a beat
  const [LONG, LAST] = isStorm ? [[160, 240, 312], [20, 15, 13]] : [[256, 336, 416], [32, 28, 26]]
  const wave = (i, y, phase, blade) => {
    const key = 'abc'[i], L = LONG[i], under = isStorm ? y : y + high[i] * 1.25
    const strip = (isStorm ? surf : swell)(w, { y, high: high[i], L, phase, blade, id: `t${i}` }, url(key), isFlat ? '' : c.light)
    return `<g ${isFlat ? '' : move(key, LAST[i], 1, k => `transform:translateX(${(i % 2 || isStorm ? 1 : -1) * L * k}px)`)}>${strip}</g>` + rect(0, under, w, bottom - under, url(key))
  }

  const each = n ? (foot - top) / n : 0, isFine = n > 12
  // The water laps at the field of the step at work: it comes up from behind the wave, a third to three quarters of the way. A field too low for that
  // comes and goes instead
  const lap = now < 0 ? '' : isFine || low || each < 7 ? `<rect ${move('n', 3, 8, k => `opacity:${(0.6 + 0.4 * Math.cos(2 * Math.PI * k)).toFixed(3)}`)} x="${f1(gx + 6)}" y="${f1(foot - each * (now + 1) + (isFine ? 0 : 1.6))}" width="${G - 12}" height="${f1(isFine ? each : each - 3.2)}" fill="${isFine ? c.staff : 'none'}" stroke="${c.staff}" stroke-width="${isFine ? 0 : 1.2}"/>`
    : `<rect ${move('n', 4, 16, k => `transform:translateY(${f1((each - 4) * (0.5 * Math.cos(2 * Math.PI * k) - 0.5))}px)`)} x="${gx + 6}" y="${f1(foot - each * now - 1)}" width="${G - 12}" height="${f1(each - 4)}" fill="${c.board}" fill-opacity=".8"/>` + rect(gx + 6, foot - each * (now + 1) + 3, G - 12, each - 6, 'none', `stroke="${c.staff}" stroke-opacity=".6" stroke-width="1.400"`)
  const board = n ? fieldsOf(c, n, gx, G, top, foot, isStorm) + lap : ''
  const sunk = n ? (low ? many(isFine ? 1 : done, i => rect(gx + 5, foot - each * (isFine ? done : i + 1) + (isFine ? 0 : 1), G - 10, isFine ? each * done : each - 2, isStorm ? c.board : c.b[1], 'rx="1"')) : sunkOf(c, n, done, gx, G, top, foot, level, Math.min(foot, 172), url('e'), isMain ? c.board : url('e'))) : ''

  // The count floats on the horizon beside the gauge
  const plan = isMain && n ? figuresOf(s)[0] : null
  const count = plan && fit(plan.value, 'segoe700', { width: isSmall ? 92 : 150, max: isSmall ? 38 : w < 700 ? 46 : 50, lines: 1 })
  const cx = gx - (isSmall ? 10 : 14), cy = brim - (isSmall ? 11 : 13)
  const told = (soft, draw = (x, y, t, o, fill) => text(x, y, t, { ...o, fill })) => text(cx, cy, plan.value, { size: count.size, font: 'segoe700', fill: c.ink, anchor: 'end', track: -0.5 }) + draw(cx - widthOf('Tasks', 'segoe600', 15), cy - count.size * 0.74 - 8, 'Tasks', { size: 15 }, soft)

  // The sun, or land far away, between the words and the count; without words of its own behind the gauge. A long question needs the room of
  // the sun: that one is then about to set, wide and low under the count
  const sx = !isMain ? gx + G / 2 : !plan ? w * 0.88 : isLong ? cx - count.width / 2 : cx - count.width - (isSmall ? 30 : 58)
  const [sr, sy] = low ? [17, horizon - 6] : isLong ? [isSmall ? 30 : 38, horizon + (isSmall ? 23 : 30)] : [isSmall ? 20 : 25, horizon - 4]
  // Without a plan the click for More is on the sun or the land, `half` to each side of it
  const half = isSmall ? 28 : 40, ox = Math.min(sx, w - half - 2) - half
  const end = !plan ? ox - 12 : mode === 'ask' && !isLong ? sx - (isSmall ? 28 : 34) : cx - count.width - (isSmall ? 18 : 24)
  const clouds = (list, id, more = '') => list.map(([a, y, r, h]) => oval(w * a, y * (low ? 0.4 : 1), w * r, h, url(id), more)).join('')
  const isle = (from, to, tall, fill) => { const fn = v => { const a = (v - from) / (to - from); return horizon + 0.5 - tall * Math.sin(Math.PI * a) ** 0.8 * (0.8 + 0.2 * Math.sin(a * 11)) }; return `<path d="${curve(fn, from, to, 6)}L${f1(to)} ${f1(horizon + 0.5)}Z" fill="${fill}"/>` }
  const wide = low ? (n ? 0.4 : 0.55) : isSmall ? 0.5 : 1
  // Low land where a long question comes down to it
  // In the compact form without a plan it stands where the gauge would
  const tall = low && !n ? [20, 12] : mode === 'work' || !isMain ? [9 * Math.sqrt(wide), 5 * Math.sqrt(wide)] : isLongAsk(s) ? [6, 4] : [17 * wide ** 0.5, 9]
  const land = c.hill ? isle(sx - 135 * wide, sx + 18 * wide, tall[0], c.hill[0]) + isle(sx - 70 * wide, sx + 50 * wide, tall[1], c.hill[1]) : ''
  const sky = {
    work: () => oval(w * 0.42, horizon, w * 0.4, low ? 24 : 46, url('l')) + clouds([[0.16, 20, 0.2, 9], [0.55, 12, 0.26, 8], [0.9, 40, 0.22, 10], [0.4, 88, 0.3, 7]], 'l', 'opacity=".55"') + land,
    ask: () => oval(sx, horizon, w * 0.42, low ? 60 : 120, url('l')) + oval(sx, sy, sr, sr, '#fffdf0'),
    alert: () => clouds([[0.1, 4, 0.3, 26], [0.5, -4, 0.34, 26], [0.88, 8, 0.28, 24]], 'k') + oval(w * 0.62, horizon, w * 0.35, 30, url('l'), 'opacity=".4"'),
    done: () => oval(sx - 60, 6, w * 0.42, low ? 50 : 100, url('l')) + land,
  }[mode]()
  // The way of the light on calm water, from the horizon to where the figures begin
  const deep = low ? 70 : 146
  const glitter = mode === 'done' ? many(low ? 14 : 26, i => { const k = rnd(i + 5); return oval(rnd(i) * (low ? w : gx), mix(horizon + (low ? 2 : 4), deep, k), mix(8, 30, k) * (0.5 + rnd(i + 30)), mix(0.5, 1.1, k), c.light, `opacity="${mix(0.75, 0.22, k).toFixed(2)}"`) }) : mode !== 'ask' ? '' : many(low ? 9 : 22, i => {
    const k = i / (low ? 8 : 21)
    return oval(sx + (rnd(i) - 0.5) * mix(14, low ? 30 : 74, k), mix(horizon + (low ? 2 : 3), deep, k), mix(20, 9, k) + rnd(i + 40) * mix(10, low ? 12 : 26, k), mix(0.6, 1.3, k), '#fff8d8', `opacity="${mix(0.95, 0.35, k).toFixed(2)}"`)
  })

  // After "All done" a long question goes down to the water: it keeps a little more air
  const isWet = mode === 'done' && isLongAsk(s), isTight = isLong || isWet || (isStorm && brim < 90), y = isTight ? 12 : 16
  const words = p.words ?? say(s, edge, y, end - edge, brim - y - (isWet ? 11 : 6), { font: p.font, max: isSmall ? 36 : 46, ink: c.ink, soft: c.soft, rows: 3 })
  // Its last line can stand lower than its room is: the place to click goes with it
  if (isMain && isWet) words.h = Math.max(words.h, words.turn.y + words.turn.size * 0.3 - words.y)
  const things = p.things ?? [...inline(p, { x: edge, y: 168, room: (n ? gx - 14 : w - edge) - edge, size: 20, skip: ['plan'], gap: [17, 44], pad: isSmall && figuresOf(s).filter(i => i.isHot).length > 2 ? 5 : 9 }),
    ...(plan ? [{ key: 'plan', left: cx - count.width, width: count.width, y: cy - count.size * 0.74 - 24, h: count.size * 0.74 + 32, svg: told(c.soft), light: () => p.shine(cx - count.width / 2, cy - 16, count.width / 2 + 34, 44, 0.5) + told(c.ink, p.arrow) + p.glint(cx - count.width, cy + 6, count.width, c.ink) }] : [])]

  // More: the gauge, without a plan the sun or the land over the horizon
  const [ex, ey, ew, eh] = low ? [8, 4, 56, 56] : n ? [gx - 3, isMain ? 85 : Math.min(top - 8, 84), G + 6, isMain ? 91 : 176 - Math.min(top - 8, 84)] : isMain ? [ox, horizon - 40, half * 2, Math.min(50, 184 - horizon)] : [gx - 6, 72, G + 12, 90]
  return {
    emblem: [ex, ey, ew, eh], words, things,
    // Under the pointer the staff itself is lit, and a small plate on it says what a click does
    lights: low || !n ? {} : { wheel: () => {
      const wing = isSmall ? 24 : 28, mid = Math.min(gx + G / 2, w - wing - 1), y = isMain ? 126 : 148
      return [gx, gx + G - 3].map(v => rect(v, top - 4, 3, y - top + 4, c.light)).join('') + rect(gx - 3, top - 7, G + 6, 5, c.light, 'rx="1.500"') + p.shine(gx + G / 2, (top + y) / 2, G, 44, 0.5) +
        rect(mid - wing, y, wing * 2, 23, c.dark, `rx="5" stroke="${c.light}" stroke-width="1.500"`) + text(mid, y + 16.5, face === 'main' ? 'More ›' : '‹ Back', { size: isSmall ? 13 : 14, font: 'segoe700', fill: '#fff', anchor: 'middle' })
    } },
    defs: flat(`${u}s`, [[0, c.sky[0]], [0.62, c.sky[1]], [1, c.sky[2]]], 0, horizon) + [['f', c.far, horizon, 12], ['a', c.a, horizon, 20], ['b', c.b, level - high[1], low ? 8 : 24]].map(([k, [q1, q2], y, far]) => flat(`${u}${k}`, [[0, q1], [1, q2]], y, y + far)).join('') +
      // The near water is as dark as the bar where the buttons begin; under the sentences of a face it is so sooner
      flat(`${u}c`, [[0, c.c[0]], [low ? 0.5 : isMain ? 0.68 : 0.4, c.c[1]], [1, c.dark]], front - high[2], low ? 72 : 186) + flat(`${u}e`, [[0, c.board, 0.98], [0.65, c.board, isMain ? 0.65 : 0.5], [1, c.board, isMain ? 0.5 : 0.12]], level, isMain ? 154 : 172) +
      glow(`${u}l`, [[0, c.light, 0.95], [0.4, c.light, 0.45], [1, c.light, 0]]) + glow(`${u}k`, [[0, '#1d0205', 0.75], [0.6, '#1d0205', 0.35], [1, '#1d0205', 0]]),
    svg: rect(0, 0, w, horizon + 1, url('s')) + sky + rect(0, horizon, w, level - horizon + high[1] + 2, url('f')) + rect(0, horizon - 0.5, w, 1, c.light, 'fill-opacity=".7"') +
      wave(0, mix(horizon, level, 0.5), 40, 1.8) + (low ? '' : board) + wave(1, level, 120, 2.8) + (low ? board + sunk : '') + wave(2, front, 10, 3.4) + glitter + (low ? '' : sunk),
  }
}

// The gauge close by, in the water that stands as high as the plan is done
const thumb = p => {
  const { c, mode, n, done, url } = p
  const isStorm = mode === 'alert', isFlat = mode === 'ask' || mode === 'done'
  const [top, foot, x, G] = [13, 67, 88, 46]
  const level = foot - (foot - top) * (n ? done / n : 0.5), horizon = level - 4
  const wave = (key, y, high, L, phase, blade) => (isStorm ? surf : swell)(160, { y, high, L, phase, blade, pad: 4, step: 8, id: `t${key}` }, url(key), isFlat ? '' : c.light) + rect(0, isStorm ? y : y + high * 1.25, 160, 72, url(key))
  const steps = Math.min(n, 10)
  return '<defs>' + flat(`${u}s`, [[0, c.sky[0]], [0.6, c.sky[1]], [1, c.sky[2]]], 0, horizon) + flat(`${u}b`, c.b.map((q, i) => [i, q]), level - 4, level + 22) + flat(`${u}c`, c.c.map((q, i) => [i, q]), level + 10, 78) + glow(`${u}l`, [[0, c.light, 0.95], [0.4, c.light, 0.45], [1, c.light, 0]]) + '</defs>' +
    rect(0, 0, 160, 72, url('s')) + (isStorm ? '' : oval(44, horizon, mode === 'ask' ? 80 : 60, mode === 'ask' ? 56 : 26, url('l'))) + (mode === 'ask' ? oval(44, horizon - 3, 18, 18, '#fffdf0') : '') +
    rect(0, horizon, 160, 12, c.far[1]) + (n ? fieldsOf(c, steps, x, G, top, foot, isStorm) : '') + wave('b', level, isStorm ? 12 : isFlat ? 0.5 : 3.4, isStorm ? 104 : 92, 14, 2.6) + wave('c', level + 17, isStorm ? 9 : isFlat ? 0.4 : 3.2, isStorm ? 88 : 110, 50, 2.6) +
    (isFlat ? many(9, i => oval(44 + (rnd(i) - 0.5) * 34, mix(horizon + 3, 70, i / 8), 7 + rnd(i + 40) * 12, 0.9, c.light, 'opacity=".75"')) : '') + (n ? sunkOf(c, steps, Math.round((done / n) * steps), x, G, top, foot, level, 72, c.board) : '')
}

export const tide = skin({ look: TIDE, scene, thumb, place: p => ({ x: p.edge, end: p.w - p.edge - (p.isSmall ? 24 : 34) - 22, drop: 4 }) })

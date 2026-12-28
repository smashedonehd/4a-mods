// The bar of buttons, and the other faces: the settings of one thing where the words and the figures were, `room` px wide from `x`.
// There are two grounds to write on: that of the words down to 106 and that of the bar from 128 on
import { bind, em, f1, fit, H, lay, rect, text, widthOf } from './kit.mjs'

const BOLD = 'segoe700'
// Is a colour light, so that dark letters stand on it
export const isBright = hex => {
  const [r, g, b] = (hex.length < 7 ? [...hex.slice(1)].map(q => q + q) : hex.slice(1).match(/../g)).map(q => parseInt(q, 16))
  return r * 0.3 + g * 0.59 + b * 0.11 > 128
}
const minutesOf = value => (/^\d+m$/.test(value) ? `${parseInt(value)} min` : value)

// A gear with eight teeth around 0 0, 15 px wide, for the button that opens the choice of skins
const GEAR = `M${Array.from({ length: 8 }, (_, i) => [[5.6, -14], [7.6, -8.5], [7.6, 8.5], [5.6, 14]].map(([r, a]) => { const at = ((i * 45 + a) * Math.PI) / 180; return `${f1(r * Math.sin(at))} ${f1(-r * Math.cos(at))}` }).join('L')).join('L')}ZM-2.500 0a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0 -5 0Z`

// Chips to click, with their zones and their lights
const chipsOf = (c, mode) => {
  const zones = [], lights = {}
  // The bar, and what stands on its ground; and the ground of the words, which is bright where their letters are dark
  const isLight = isBright(c.dark)
  const night = { isDay: isLight, ink: isLight ? c.edge : '#fff', back: c.dark, fill: mode === 'alert' ? c.hot : c.edge, on: mode === 'alert' ? c.hotInk : c.dark }
  const sky = isBright(c.ink) ? night : { isDay: true, ink: c.ink, back: '#fff', fill: c.ink, on: isLight ? c.dark : c.edge }

  const chip = (key, label, left, y, w, h, { isOn = false, ground = sky, size = 15 } = {}) => {
    zones.push({ key, label, x: left, y, w, h })
    const words = fill => key === 'settings' ? `<path d="${GEAR}" transform="translate(${f1(left + w / 2)} ${f1(y + h / 2)})" fill="${fill}" fill-rule="evenodd"/>` : text(left + w / 2, y + h / 2 + size * (label === '×' ? 0.28 : 0.36), label, { size, font: BOLD, fill, anchor: 'middle' })
    // Under the pointer the chip itself: lighter with a full outline
    lights[key] = () => rect(left + 0.5, y + 0.5, w - 1, h - 1, '#fff', `rx="6" fill-opacity="${isOn ? (ground.isDay ? 0.18 : 0.5) : ground.isDay ? 0.62 : 0.2}" stroke="${ground.ink}" stroke-width="1.800"`) + words(isOn ? ground.on : ground.ink)
    return (isOn ? rect(left - 3, y - 3, w + 6, h + 6, ground.fill, 'rx="9" fill-opacity=".32"') + rect(left, y, w, h, ground.fill, 'rx="6"')
      : rect(left + 0.5, y + 0.5, w - 1, h - 1, ground.back, `rx="6" fill-opacity=".42" stroke="${ground.ink}" stroke-opacity=".5"`)) +
      words(isOn ? ground.on : ground.ink)
  }
  return { zones, lights, chip, night, sky }
}

// The bar of buttons along the bottom from `top` down, the same on every face: on one line where they fit, else on two.
// The longest words decide that, whatever stands there now: a click that changes a word must not change the height
export const barOf = (set, face, { c, mode, w, edge, top, low }) => {
  const { zones, lights, chip, night } = chipsOf(c, mode)
  const h = low ? 26 : 28
  const left = [
    // One click keeps the cache warm for cache-keeper's own 4 hours, the next one stops it: the key does what the words say
    [set.until ? 'keep:off' : 'keep:4', set.until ? `Warm until ${set.until}` : 'Keep warm', Boolean(set.until)],
    ...(set.options?.length ? [['offerAt', `Handoff at ${set.offer} ›`, face === 'handoff']] : []),
    // Undefined: nobody tells how it stands
    [`auto:${set.auto ? 'off' : 'on'}`, `Auto${set.auto === undefined ? '' : set.auto ? ' on' : ' off'}`, set.auto],
    ['handoff', 'Handoff'], ['cliAgents', 'CLI agents'], ['cli', '>_ Code', set.cli],
  ]
  const right = [['size', low ? 'Full size' : 'Compact'], ['settings', 'Settings'], ['close', '×']]
  const wideOf = ([key, label], size, pad) => (key === 'close' || key === 'settings' ? 28 : Math.ceil(widthOf(label, BOLD, size)) + pad * 2)
  const sum = (list, size, pad, gap) => list.reduce((a, b) => a + wideOf(b, size, pad) + gap, -gap)
  const tries = [[14, 12, 8], [13.5, 9, 6], [13, 7, 5], [13, 6, 4]]
  const longest = [...left, ...right].map(([key, label]) => [key, key.startsWith('keep') ? 'Warm until 00:00' : key === 'offerAt' ? 'Handoff at 600k ›' : key.startsWith('auto') ? 'Auto off' : label])
  const one = tries.find(t => sum(longest, ...t) <= w - edge * 2)
  const [size, pad, gap] = one ?? tries[1]
  let x = edge, y = top
  const put = b => {
    const wide = wideOf(b, size, pad)
    if (x + wide > w - edge) [x, y] = [edge, y + h + 6]
    x += wide + gap
    return chip(b[0], b[1], x - wide - gap, y, wide, h, { isOn: Boolean(b[2]), ground: night, size: b[0] === 'close' ? 18 : size })
  }
  const svg = left.map(put).join('')
  const end = w - edge - sum(right, size, pad, gap)
  if (!one && y === top) y += h + 6
  x = end
  return { zones, lights, svg: svg + right.map(put).join(''), high: y + h + 8 }
}

// `font`: the letters of the titles and sentences; the buttons have the same ones in every skin. `drop`: how much further down the ground of the
// bar begins
export const faceOf = (s, face, set, { x, room, drop, isSmall, c, mode, font: [semi, bold], sheet: cover }) => {
  const { zones, lights, chip, night, sky } = chipsOf(c, mode)
  // [key, label, is it on] side by side over `wide` px, `cols` in a line
  const chips = (list, y, h, { cols = list.length, wide = room, ...o } = {}) => {
    const w = (wide - 8 * (cols - 1)) / cols
    return list.map(([key, label, isOn], i) => chip(key, label, x + (i % cols) * (w + 8), y + Math.floor(i / cols) * (h + 6), w, h, { ...o, isOn })).join('')
  }
  const back = (y = 10) => chip('back', '‹ Back', x + room - 72, y, 72, 28, { size: 14 })
  // The title is the big line of a face, as `big` for a skin that lets it glow
  const title = t => {
    const got = fit(t, bold, { width: room - 86, max: room > 500 ? 32 : 24, min: 15, lines: 1 })
    return { svg: text(x, 24 + got.size * 0.35, got.lines[0], { size: got.size, font: bold, fill: sky.ink }), size: got.size }
  }
  const says = (t, left, y, size = 14, font = semi) => text(left, y, t, { size, font, fill: night.ink })

  if (face === 'handoff') {
    const isOneLine = room > 500, big = title('Offer the handoff at')
    const cols = isOneLine ? set.options.length : Math.ceil(set.options.length / 2)
    const auto = fit(set.auto ? 'Auto is on: it writes the handoff and clears the chat by itself'
      : set.offer === 'off' ? 'The offer is off, so auto starts no handoff'
        : set.auto === undefined ? 'When on, auto writes the handoff and clears the chat by itself' : 'Auto is off: it only offers the handoff', semi, { width: room, max: 15, min: 13, lines: 2 })
    return { zones, lights, big, svg: back() + big.svg +
      chips(set.options.map(o => [`offer:${o}`, o, o === set.offer]), isOneLine ? 58 : 48, isOneLine ? 34 : 27, { cols }) +
      auto.lines.map((l, i) => says(l, x, 152 + drop - (auto.lines.length > 1 ? Math.min(3, drop) : 0) + i * auto.lead, auto.size)).join('') }
  }

  if (face === 'cache') {
    const left = minutesOf(s.cache.value), big = title('Keep the cache warm for')
    return { zones, lights, big, svg: back() + big.svg + chips([1, 2, 4, 8].map(n => [`warm:${n}`, `${n} h`, Boolean(set.until) && n === set.hours]), 60, 34, { wide: Math.min(room, 420) }) +
      (set.until ? says(`Warm until ${set.until}`, x, 158 + drop, 16, bold) + chip('warm:off', 'Stop', x + Math.max(156, Math.ceil(widthOf(`Warm until ${set.until}`, bold, 16)) + 16), 138 + drop, 64, 28, { ground: night, size: 14 })
        : says(set.until === undefined ? (left === 'cold' ? 'The cache is cold' : `Warm for another ${left}`) : left === 'cold' ? 'Off now, the cache is cold' : `Off now, warm for another ${left}`, x, 157 + drop, 15)) }
  }

  if (face === 'more') {
    const big = title('Open')
    return { zones, lights, big, svg: back() + big.svg + chips([['plan', 'Plan'], ['agents', 'Agents'], ['rows', `Rows ${set.rows ? 'on' : 'off'}`, set.rows]], 58, 34, { wide: Math.min(room, 420), size: room < 308 ? 13.5 : 15 }) }
  }

  // The whole question on a sheet of its own, in the largest letters that leave it in the picture; one still longer makes the picture taller.
  // A word wider than the sheet is broken into parts, never shortened
  const inside = room - 4, least = 15
  const words = bind(set.question.replace(/\s+/g, ' ').trim()).split(' ').flatMap(word => {
    const parts = ['']
    for (const letter of word) {
      if (em(parts.at(-1) + letter, bold) > inside / least) parts.push('')
      parts[parts.length - 1] += letter
    }
    return parts
  }).join(' ')
  let size = isSmall ? 23 : 28, lines
  for (; ; size -= 0.5) {
    lines = lay(words, bold, inside / size, Infinity)
    if (size <= least || (lines.length * size * 1.24 <= 112 && lines.join(' ') === words)) break
  }
  const tall = lines.length * size * 1.24
  const high = Math.max(H, Math.ceil(56 + tall + 18))
  const sheet = sky.isDay ? { fill: mode === 'ask' ? '#fff7e2' : '#fff', ink: c.ink, soft: c.soft } : { fill: c.dark, ink: '#fff', soft: c.soft }
  const top = 56 + Math.max(0, high - 18 - 56 - tall) * 0.4
  return { zones, lights, high, svg: rect(x - 12, 8, room + 20, high - 16, sheet.fill, `rx="10" fill-opacity="${sky.isDay ? 0.94 : cover}"`) +
    back(16) + text(x, 35, 'Your turn', { size: 17, font: semi, fill: sheet.soft }) +
    lines.map((l, i) => text(x, top + size * 0.9 + i * size * 1.24, l, { size, font: bold, fill: sheet.ink })).join('') }
}

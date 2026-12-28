// What all displays share: the rules, the words, the figures, the letters. A display is (state, width) -> svg string,
// pure, no scripts, at most 131072 characters; the app draws it as an image.
import { EM } from './metrics.mjs'

export const H = 184
// Below this width a display draws its narrow form
const NARROW = 520
export const isNarrow = w => w < NARROW

export const f1 = v => +v.toFixed(1)
export const rect = (x, y, w, h, fill, more = '') => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${fill}" ${more}/>`
export const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1)

// ---- The rules ---------------------------------------------------------------------------------------------------------
// One mode for the whole surface. Trouble beats all, then "all done", then his turn, else the work goes on
export const modeOf = s => (s.alert ? 'alert' : s.done ? 'done' : s.ask ? 'ask' : 'work')

// A question too long to stand beside or under a giant "Your turn": then "Your turn" is the small label and the question the big line,
// in two or three lines. One limit for every display, so that all of them turn at the same question
export const isLongAsk = s => (s.ask ?? '').length > 36

// Steps of the plan: `done` of `n`; `now` is the one at work (index), -1 when nothing runs. Only done ones may look full
export const stepsOf = s => {
  const n = s.plan.steps
  const done = Math.round(s.plan.p * n)
  return { n, done, now: !s.ask && !s.done && done < n ? done : -1 }
}

// label: the small line; head: the one big line; sub: what follows from it ('' when there is nothing)
export const wordsOf = s => {
  const { n, done } = stepsOf(s)
  // With every step done the work that goes on is none of them
  const at = done < n ? `Working on task ${done + 1} of ${n}` : ''
  return {
    ask: () => ({ label: 'Your turn', head: s.ask, sub: '' }),
    done: () => ({ label: '', head: 'All done', sub: s.ask ?? '' }),
    alert: () => ({ label: s.ask ? `Your turn: ${s.ask}` : at || 'Working', head: s.alert.say, sub: cap1(s.alert.sub ?? '') }),
    work: () => ({ label: at, head: (done < n || !n) && s.plan.note ? s.plan.note : 'Working', sub: '' }),
  }[modeOf(s)]()
}
export const chatsOf = s => (s.chats ? `${s.chats} other ${s.chats === 1 ? 'chat waits' : 'chats wait'}` : '')

// The one rule for a figure in trouble, and the name that says why it is loud
const hot = {
  cache: it => (it.isAlert || (it.p > 0 && it.p <= 5 / 60)) && 'Cache cools',
  context: it => it.p <= 0.1 && (it.p > 0 ? 'Handoff soon' : 'Handoff now'),
  week: (it, name) => it.p >= 0.9 && (it.p < 1 ? `${name} nearly out` : `${name} used up`),
}
const RANK = ['plan', 'agents', 'context', 'cache', 'week', 'minor', 'chats']
// The figures in their fixed order; with `max` the least needed go first, one in trouble stays. What does not exist is left out:
// no "0 tasks", no "Week –". `big` and `unit` are the value in two parts ("36" "k", "4" "/6"). `p`: 0 to 1, for tasks, subtasks and
// the week it fills up, for cache and handoff it runs down. `isTold`: the headline is about this very figure, so it stays quiet. `minor` (the other weekly limit) and `chats` only when asked for
export const figuresOf = (s, max = 9, extra = []) => {
  // Week always stands before Fable; the one nearer its end is `week`, the other one `minor`
  const limits = [['Week', s.week], ['Fable', s.fable]].filter(([, l]) => l && /\d/.test(l.value))
  const near = limits.reduce((a, l) => (a && a[1].p >= l[1].p ? a : l), undefined)
  const all = [
    s.plan.steps && ['plan', 'Tasks', s.plan],
    s.agents && ['agents', 'Subtasks', s.agents],
    ['cache', 'Cache', s.cache],
    ['context', 'To handoff', s.context],
    ...limits.map(l => (l === near ? ['week', ...l] : extra.includes('minor') && ['minor', ...l])),
    s.chats && extra.includes('chats') && ['chats', 'Other chats', { value: String(s.chats), p: 0 }],
  ].filter(Boolean).map(([key, name, it]) => {
    const isTold = Boolean(s.alert && it.isAlert)
    const why = !isTold && hot[key]?.(it, name)
    const value = it.value === '0k' ? '0' : it.value // "0K" in capitals reads "OK"
    const [, big, unit] = /^(\d+)(.*)$/.exec(value) ?? [, value, '']
    return { key, name: why || name, value, big, unit, p: it.p, isHot: Boolean(why), isTold }
  })
  const keep = [...all].sort((a, b) => (b.key === 'plan') - (a.key === 'plan') || b.isHot - a.isHot || RANK.indexOf(a.key) - RANK.indexOf(b.key)).slice(0, max)
  return all.filter(i => keep.includes(i))
}
// The figures from all to the most needed one, for a row to take the first that fits it
export const listsOf = (s, extra = ['minor', 'chats']) => [...[extra, extra.filter(e => e !== 'minor'), extra.filter(e => e !== 'chats'), []].map(e => figuresOf(s, 9, e)), ...[5, 4, 3, 2, 1].map(n => figuresOf(s, n))]
// How many figures in trouble a row holds: none of them may be lost, rather the row gets tighter
export const loud = list => list.filter(i => i.isHot).length
export const altOf = s => {
  const { label, head, sub } = wordsOf(s)
  return [label, head, sub, ...figuresOf(s, 9, ['minor']).map(i => `${i.name} ${i.value}`), chatsOf(s)].filter(Boolean).join(', ')
}

// ---- Letters -----------------------------------------------------------------------------------------------------------
const FAMILY = {
  segoe: `'Segoe UI Variable Display','Segoe UI',system-ui,sans-serif`,
  din: `Bahnschrift,'DIN Alternate','Segoe UI',sans-serif`,
  georgia: `Georgia,'Times New Roman',serif`,
  franklin: `'Franklin Gothic Medium','Arial Narrow',Arial,sans-serif`,
  impact: `Impact,'Arial Black',sans-serif`,
  mono: `'Cascadia Mono',Consolas,monospace`,
}
// The same letters with figures at their own widths, for large ones: the display then draws them with `proportional-nums`
Object.assign(FAMILY, { segoep: FAMILY.segoe, georgiap: FAMILY.georgia })
const partsOf = font => /^([a-z]+)(\d+)$/.exec(font).slice(1)
// The attributes for a font: css('segoe700')
export const css = font => { const [f, weight] = partsOf(font); return `font-family="${FAMILY[f]}" font-weight="${weight}"` }
// The width of a text in ems. Fonts: segoe300 400 600 700, din400 700, georgia400 700, franklin400, impact400, mono400 700
// Kept, for the same words are measured at every size of letters and in every drawing: it was three quarters of the time of one
const ems = new Map()
export const em = (t, font) => {
  const key = `${font} ${t}`
  if (!ems.has(key)) {
    if (ems.size > 5000) ems.clear()
    ems.set(key, [...String(t)].reduce((sum, c) => sum + (EM[font][c === '\u00a0' ? ' ' : c] ?? 600), 0) / 1000)
  }
  return ems.get(key)
}
export const widthOf = (t, font, size, track = 0) => em(t, font) * size + [...String(t)].length * track

// Lines no wider than `width` ems, at most `max`, about equally long; what is left over is cut after a whole word
export const lay = (text, font, width, max) => {
  const into = most => {
    const lines = ['']
    for (const word of text.split(' ')) {
      const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
      if (!lines.at(-1) || em(next, font) <= most) lines[lines.length - 1] = next
      else lines.push(word)
    }
    return lines
  }
  const cut = line => {
    if (em(line, font) <= width) return line
    let t = line
    // Of a question behind "Your turn:" at least the beginning of the first word stays: without it the tag goes too
    while (t.includes(' ') && !/^Your turn: \S*$/.test(t) && em(`${t}…`, font) > width) t = t.slice(0, t.lastIndexOf(' '))
    while (t && em(`${t}…`, font) > width) t = t.slice(0, -1)
    // Rather a whole clause than the first word of the next one ("to the bar: 10…")
    return `${t.replace(/[\s,.:]+$/, '').replace(/\s\S$/, '').replace(/(?<!^Your turn)[,:;] \S{1,8}$/, '')}…`
  }
  const lines = into(width)
  if (lines.length > max) return [...lines.slice(0, max - 1), cut(lines.slice(max - 1).join(' '))]
  let best = lines
  for (let k = width - 0.2; k > 2; k -= 0.2) {
    const next = into(k)
    if (next.length > lines.length || next.some(l => em(l, font) > k)) break
    best = next
  }
  return best.map(cut)
}
// What is wrong is never told without its minutes: of "<name> is quiet for 14 min" the name gives way, word by word and then by letters, until
// `set` (words -> lines) no longer cuts it. Nothing when even that does not help
export const keepMinutes = (words, set) => {
  const [, name, rest] = /^(.+)(\sis\squiet\sfor\s.+)$/.exec(words) ?? []
  if (!name) return
  const all = name.split(' '), first = all[0], plain = t => t.replaceAll('\u00a0', ' ')
  for (const t of [...all.map((_, i) => all.slice(0, -i - 1).join(' ')).slice(0, -1), ...[...first].map((_, i) => first.slice(0, -i - 1)).slice(0, -1)]) {
    const said = `${t.replace(/[\s,.:]+$/, '')}…${rest}`, lines = set(said)
    if (plain(lines.join(' ')) === plain(said)) return lines
  }
}
// A one-letter Czech word never ends a line, nor does a number without its noun
export const bind = words => words.replace(/(^| )(\p{L}) (?=\S)/gu, '$1$2\u00a0').replace(/(^|\s)(\d+) (?=\p{L})/gu, '$1$2\u00a0')
// The largest letters, from `max` px down to `min`, at which the whole text stands in `lines` lines of `width` px and, with `height`,
// in that height (line height `lead`). One line is preferred while it is at least `keep` of what two would be. At `min` it is cut, `isCut`
export const fit = (words, font, { width, max, min = 16, lines = 2, height = Infinity, lead = 1.12, keep = 0.72 }) => {
  const text = bind(words)
  const best = n => {
    for (let size = max; size >= min; size -= 0.5) {
      const got = lay(text, font, width / size, n)
      if (got.join(' ') === text && got.length * size * lead <= height + size * (lead - 1)) return { size, lines: got }
    }
  }
  const all = Array.from({ length: lines }, (_, i) => best(i + 1))
  const top = Math.max(0, ...all.map(a => a?.size ?? 0))
  const last = () => {
    const got = lay(text, font, width / min, lines), isCut = got.join(' ') !== text
    return { size: min, isCut, lines: (isCut && keepMinutes(text, t => lay(t, font, width / min, lines))) || got }
  }
  const got = all.find(a => a && a.size >= top * keep) ?? last()
  return { ...got, lead: got.size * lead, width: Math.max(...got.lines.map(l => em(l, font))) * got.size }
}
// One line of text. `font` like 'segoe700'; anchor: start, middle, end; track: letter spacing in px; more: other attributes.
// A trouble that also waits for him: "Your turn: ..." comes on a tag in the light of his turn, the same on every display. The question can
// be long: give the line to `fit` with the room it has (the tag is 7 px wider on each side)
const TURN = /^Your turn: \S/
export const isTag = t => TURN.test(t)
export const text = (x, y, t, o) => {
  if (!isTag(t)) return plain(x, y, t, o)
  const wide = widthOf(t, o.font ?? 'segoe600', o.size, o.track ?? 0)
  const left = x - (o.anchor === 'end' ? wide : o.anchor === 'middle' ? wide / 2 : 0)
  return `<rect x="${f1(left - 7)}" y="${f1(y - o.size * 1.02)}" width="${f1(wide + 14)}" height="${f1(o.size * 1.36)}" rx="4" fill="#ffd23c"/>` + plain(x, y, t, { ...o, fill: '#241800' })
}
const plain = (x, y, t, { size, font = 'segoe600', fill = '#fff', anchor, track, more = '' }) =>
  `<text x="${f1(x)}" y="${f1(y)}" font-size="${f1(size)}" ${css(font)} fill="${fill}"${anchor ? ` text-anchor="${anchor}"` : ''}${track ? ` letter-spacing="${track}"` : ''}${more ? ` ${more}` : ''}>${esc(t)}</text>`
// Several lines from `fit`, the first one's baseline at y
export const block = (x, y, got, o) => got.lines.map((l, i) => text(x, y + i * got.lead, l, { ...o, size: got.size })).join('')

// ---- The picture -------------------------------------------------------------------------------------------------------
// It fills its box to the edges, so a point of the box is always the same point of the drawing. Without `s` it is one that only decorates
export const open = (s, w, h = H) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"${s ? ` role="img" aria-label="${esc(altOf(s))}"` : ''}>`
// A style block; `moving` are the class names that stand still for people who asked for less motion
export const style = (rules, moving = []) => `<style>text{font-variant-numeric:tabular-nums lining-nums}${rules}${moving.length ? `@media (prefers-reduced-motion:reduce){${moving.map(c => `.${c}`).join(',')}{animation:none!important}}` : ''}</style>`
const stopsOf = stops => stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}"${a < 1 ? ` stop-opacity="${a}"` : ''}/>`).join('')
export const grad = (id, stops, { x1 = 0, y1 = 0, x2 = 0, y2 = 1, more = '' } = {}) =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${more}>${stopsOf(stops)}</linearGradient>`
export const glow = (id, stops, more = '') => `<radialGradient id="${id}" ${more}>${stopsOf(stops)}</radialGradient>`
// The figures as a row over `room` px from x: the most of them that fit with at least `gap[0]` px between, never more than `gap[1]`.
// Each comes with its x and width; `pad` is the room a chip around a hot one takes on each side
export const rowOf = (s, x, room, { name, value, gap = [18, 64], skip = [], extra = ['minor', 'chats'], max = 9, pad = 0 }) => {
  const size = i => Math.max(widthOf(i.name, name.font, name.size), widthOf(i.value, value.font, value.size)) + (i.isHot ? pad * 2 : 0)
  const tries = listsOf(s, extra).map(list => list.filter(i => !skip.includes(i.key))).filter(l => l.length <= max)
  const sum = l => l.reduce((a, i) => a + size(i), 0)
  const list = tries.find(l => sum(l) + (l.length - 1) * gap[0] <= room) ?? tries.at(-1)
  const between = Math.min(gap[1], (room - sum(list)) / Math.max(1, list.length - 1))
  let at = x
  return list.map(i => { const got = { ...i, x: at + (i.isHot ? pad : 0), left: at, width: size(i) }; at += size(i) + between; return got })
}

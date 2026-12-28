// 19: the leaded window. A tree in glass gets its leaves as the plan goes on; at night a light wanders behind it, on his turn the sun stands there
import { at, CHIP, ease, feather, flat, inline, many, mix, oval, rect, rnd, say, skin, u } from '../base.mjs'
import { f1, glow, grad, isLongAsk } from '../kit.mjs'

const PANES = {
  work: { clear: ['#14294f', '#0b1734'], sky: ['#3f74b4', '#2a5794', '#1f447d', '#18346a', '#2a2768', '#14294f'], hill: ['#1a3a6c', '#142c57', '#22316f'], disc: ['#c9e0ff', '#7fa9e0'], light: '#a9cfff', power: 0.34, leaf: ['#8fd8ff', '#62bdf7', '#c9eeff'], empty: '#2b5590', lead: '#040812', rim: '#7fa3d6', stone: ['#46536b', '#1b2331'],
    ink: '#fff', soft: '#d3e1f6', name: '#c0cde0', value: '#fff', ...CHIP, dark: '#0c1017', edge: '#dfe8f5', bulb: '#e6f3ff', halo: '#8fc4ff' },
  ask: { clear: ['#fff9e0', '#ffe49a'], sky: ['#ffe98a', '#ffcd35', '#fbb01a', '#ee9410', '#ffd95e', '#d97c0c'], hill: ['#dd8f1c', '#b96d14', '#f0a92c'], disc: ['#ffffff', '#fff2b0'], light: '#fffbe0', power: 0.9, leaf: ['#d56404', '#b34f04', '#ea8110'], empty: '#ffe07c', lead: '#2a1604', rim: '#ffe9b0', stone: ['#c99a5a', '#5a3b1d'],
    ink: '#241503', soft: '#4a2f08', name: '#f8e3bd', value: '#fff', ...CHIP, dark: '#231508', edge: '#ffe9bd', bulb: '#fffef0', halo: '#ffe49a' },
  alert: { clear: ['#ad141d', '#7f0b13'], sky: ['#e04a3c', '#b8232a', '#8c141c', '#640c13', '#a01a30', '#480810'], hill: ['#6d0f16', '#4c090f', '#85151d'], disc: ['#ffb09a', '#e2503f'], light: '#ff8a70', power: 0.4, leaf: ['#ff8a70', '#f7614f', '#ffb09c'], empty: '#a32028', lead: '#0e0203', rim: '#e88a80', stone: ['#7a3230', '#2c0b0d'],
    ink: '#fff', soft: '#ffe3df', name: '#f2c6c2', value: '#fff', hot: '#fff', hotInk: '#a90d16', dark: '#110304', edge: '#ffe3df', bulb: '#ffd9d0', halo: '#ff8a70' },
  done: { clear: ['#f6fee9', '#cdf1d2'], sky: ['#eefbb0', '#c6ee95', '#94dd9b', '#62c88f', '#b4eab8', '#46b184'], hill: ['#36a56a', '#1f8552', '#55bd80'], disc: ['#ffffff', '#fbffd0'], light: '#fbffe6', power: 0.75, leaf: ['#1b9554', '#0d7440', '#35b56d'], empty: '#c6ee95', lead: '#04251a', rim: '#dff7e2', stone: ['#8dbf9f', '#23513c'],
    ink: '#04382a', soft: '#0b4a39', name: '#d5f0e4', value: '#fff', ...CHIP, dark: '#0b2118', edge: '#dcf7ec', bulb: '#ffffff', halo: '#fbffe6' },
}
// 24 leaves in three rows over the trunk: angle and distance of each, from the inside out, which is how the crown grows
const LEAVES = [[5, 36, 28], [8, 62, 16], [11, 91, 7]].flatMap(([many, far, from]) => Array.from({ length: many }, (_, i) => ({ a: ((180 + from + ((180 - 2 * from) * i) / (many - 1)) * Math.PI) / 180, far })))

// A pane lighter (to 1) or darker (to -1) than its tone
const tint = (hex, by) => '#' + [1, 3, 5].map(i => Math.round(mix(parseInt(hex.slice(i, i + 2), 16), by > 0 ? 255 : 0, Math.abs(by))).toString(16).padStart(2, '0')).join('')
const shade = (id, tone, i) => `<linearGradient id="${u}${id}" ${i % 2 ? 'x1="0" y1="0" x2="1" y2="1"' : 'x1="1" y1="0" x2="0" y2="1"'}><stop offset="0" stop-color="${tint(tone, 0.22)}"/><stop offset=".55" stop-color="${tone}"/><stop offset="1" stop-color="${tint(tone, -0.16)}"/></linearGradient>`
// Lead: the shade it leaves in the glass, the bar itself, the light along it
const came = (c, id, d, wide) => `<defs><path id="${u}${id}" d="${d}"/></defs><g fill="none" stroke-linejoin="round" stroke="${c.lead}"><use href="#${u}${id}" stroke-width="${f1(wide * 3.4)}" stroke-opacity=".17"/><use href="#${u}${id}" stroke-width="${wide}"/><use href="#${u}${id}" stroke="${c.rim}" stroke-width=".8" stroke-opacity=".3" transform="translate(-.4 -.4)"/></g>`

// The round window: fields between rays and rings, each of its own colour, and what of its lead lies between them
const roseOf = (url, sx, sy, rings, rays) => {
  const to = (a, r) => `${f1(sx + Math.cos(a) * r)} ${f1(sy + Math.sin(a) * r)}`
  const circle = r => `M${f1(sx + r)} ${f1(sy)}A${f1(r)} ${f1(r)} 0 1 1 ${f1(sx - r)} ${f1(sy)}A${f1(r)} ${f1(r)} 0 1 1 ${f1(sx + r)} ${f1(sy)}`
  let panes = '', lead = rings.slice(0, 4).map(circle).join('')
  rings.slice(1).forEach((r2, j) => {
    for (let i = 0; i < rays; i++) {
      const [a, b] = [i, i + 1].map(v => (v / rays) * Math.PI * 2 + 0.1 + (j % 2 ? Math.PI / rays : 0)), r1 = rings[j]
      // The outermost ring has only its right half: at the left the clear pane with the words begins
      if (j === 3 && Math.cos((a + b) / 2) < 0) continue
      const tone = j === 3 ? (i % 2 ? 5 : 3) : rnd(i * 7 + j * 31) > 0.8 ? 4 : Math.min(3, Math.floor(j * 0.9 + rnd(i * 3 + j * 17) * 1.6))
      panes += `<path d="M${to(a, r1)}L${to(a, r2)}A${f1(r2)} ${f1(r2)} 0 0 1 ${to(b, r2)}L${to(b, r1)}A${f1(r1)} ${f1(r1)} 0 0 0 ${to(a, r1)}Z" fill="${url(`q${tone}`)}"/>`
      lead += `M${to(a, r1)}L${to(a, r2)}` + (j === 3 ? `M${to(b, r1)}L${to(b, r2)}` : '')
    }
  })
  return { panes, lead, circle }
}

// The tree: a trunk, a branch to each leaf, and the leaves. A finished step owns its share of them, an open one is only an outline.
// `k`: how wide, `v`: how high it is, `t`: the trunk
const treeOf = ({ c, mode, n, done, now, url, move }, { cx, foot, k, v, t = 1, count = LEAVES.length, thin = 1, isPlain }) => {
  const cy = foot - 45 * t, X = q => f1(cx + q * k), Y = q => f1(foot - q * t)
  const leaves = LEAVES.slice(0, count).map(({ a, far }, i) => {
    const long = (far > 80 ? 34 : far > 50 ? 31 : 26) * k, q = long * 0.31
    const [ex, ey] = [cx + Math.cos(a) * far * 1.32 * k, cy + Math.sin(a) * far * v]
    const b = Math.atan2(Math.sin(a) * 0.9, Math.cos(a) * 1.1)
    const at = (l, q) => `${f1(ex + Math.cos(b) * l - Math.sin(b) * q)} ${f1(ey + Math.sin(b) * l + Math.cos(b) * q)}`
    return {
      d: `M${at(-long / 2, 0)}Q${at(-long * 0.12, q * 1.9)} ${at(long / 2, 0)}Q${at(-long * 0.12, -q * 1.9)} ${at(-long / 2, 0)}Z`, rib: `M${at(-long / 2, 0)}L${at(long * 0.2, 0)}`,
      twig: `<path d="M${f1(cx)} ${f1(cy + (8 - far * 0.12) * t)}Q${f1(cx + Math.cos(a) * far * 0.35 * k)} ${f1(cy - far * 0.36 * v)} ${at(-long / 2, 0)}" stroke-width="${f1((far > 80 ? 2 : far > 50 ? 2.8 : 3.4) * k + 0.4)}"/>`,
      tone: i % 3, step: n ? Math.floor((i * n) / count) : -1,
    }
  })
  // The last leaf waits for all the steps it stands for: else the tree is full before the last one is done
  if (n) leaves.at(-1).step = Math.max(leaves.at(-1).step, Math.min(done, n - 1))
  const isFull = l => mode === 'done' || (n > 0 && l.step < done)
  const [full, bare] = [leaves.filter(isFull), leaves.filter(l => !isFull(l))], fresh = bare.filter(l => now >= 0 && l.step === now)
  const all = list => list.map(l => l.d).join('')
  const wood = `<g fill="none" stroke="${c.lead}">${leaves.map(l => l.twig).join('')}</g><path d="M${X(-24)} ${Y(0)}C${X(-10)} ${Y(7)} ${X(-7)} ${Y(21)} ${X(-6)} ${Y(51)}H${X(6)}C${X(6)} ${Y(21)} ${X(11)} ${Y(7)} ${X(27)} ${Y(0)}Z" fill="${c.lead}"/>`
  // For the list of skins: each tone of leaves in one path, the lead only a line around them
  if (isPlain) return wood + `<g stroke="${c.lead}" stroke-width="${thin}">${[...c.leaf.map((q, i) => [q, full.filter(l => l.tone === i)]), [c.empty, bare]].map(([q, list]) => `<path d="${all(list)}" fill="${q}"/>`).join('')}</g>`
  return (mode === 'work' && full.length ? feather(5, 0.5, (e, o) => `<path d="${all(full)}" fill="none" stroke="${c.leaf[1]}" stroke-width="${f1(2 + 17 * k * e)}" stroke-linejoin="round" opacity="${o}"/>`) : '') +
    wood + `<path d="M${X(-4)} ${Y(43)}C${X(-5)} ${Y(21)} ${X(-7)} ${Y(9)} ${X(-15)} ${Y(0)}" fill="none" stroke="${c.rim}" stroke-opacity=".35"/>` +
    (bare.length ? `<path d="${all(bare)}" fill="${c.empty}"/>` : '') + full.map(l => `<path d="${l.d}" fill="${url(`l${l.tone}`)}"/>`).join('') +
    (fresh.length ? `<path ${move('n', 3, 8, k => `opacity:${(0.36 - 0.32 * Math.cos(2 * Math.PI * k)).toFixed(3)}`)} d="${all(fresh)}" fill="${c.leaf[0]}"/>` : '') +
    (bare.length ? came(c, 'x', all(bare), thin) : '') + (full.length ? came(c, 'y', full.map(l => l.d + l.rib).join(''), thin * 1.5) : '')
}

// Where the round window stands, on every face; the words begin at the left edge and end before it
const placeOf = ({ s, w, face, low, mode, isSmall, edge }) => {
  const isMain = face === 'main' && !low
  // A long question moves the tree aside, and so do the settings in a narrow picture
  const isAside = isMain ? isLongAsk(s) && mode !== 'alert' : isSmall
  const k = isSmall ? (isAside ? 0.42 : 0.56) : w < 700 ? (isAside ? 0.7 : 0.8) : 1
  const SILL = low ? 60 : isMain ? 139 : 128
  const [sx, sy] = low ? [36, 31] : [w - 138 * k, SILL - 83]
  const rings = low ? [6, 15, 26] : [38, 76, 126, isSmall ? 172 : 182, 330].map(r => r * k)
  const R = low ? 26 : rings[3]
  const touch = y => sx - Math.sqrt(Math.max(0, R * R - (y - sy) ** 2))
  return { isMain, k, SILL, sx, sy, rings, R, touch, x: edge, end: touch(sy) - (isMain ? 20 : 14) * k, drop: 6 }
}

const scene = p => {
  const { s, w, low, mode, c, isSmall, edge, high, url, move } = p
  const { isMain, k, SILL, sx, sy, rings, R, touch, end } = placeOf(p)
  const isDay = mode === 'ask' || mode === 'done', wide = isSmall ? 1.8 : 2.2
  const rose = roseOf(url, sx, sy, rings, low ? 12 : 18)

  // A ribbon of small panes over the words and one under them, both run into the outer ring; in the compact form only the lower one
  const line = pts => pts.map(q => q.map(f1).join(' ')).join('L')
  const wave = fn => Array.from({ length: 41 }, (_, i) => [((low ? w : touch(fn(1))) * i) / 40, fn(i / 40)])
  // The settings need more of the clear pane than the words
  const [over, below] = [wave(v => (isMain ? 13 : 4) + (isMain ? 3 : 1.5) * Math.sin(v * 5.2 + 0.6)), wave(low ? v => 54 + 1.2 * Math.sin(v * 9 + 1.2) : v => SILL - (isMain ? 17 : 13) + (isMain ? 4 : 2) * Math.sin(v * 4.4 + 1.2))]
  const clear = low ? `M0 0H${w}V${f1(below.at(-1)[1])}L${line([...below].reverse())}Z` : `M${line(over)}A${f1(R)} ${f1(R)} 0 0 0 ${line([...below].reverse())}Z`
  let leads = clear
  const ribbon = (pts, y, lean, cuts, tones) => many(tones.length, i => {
    const part = pts.slice(cuts[i], cuts[i + 1] + 1)
    const last = cuts[i + 1] === 40 ? (low ? w : touch(y)) : part.at(-1)[0] + lean * k
    const d = `M${line(part)}L${f1(last)} ${y}H${f1(i ? part[0][0] + lean * k : 0)}Z`
    leads += d
    return `<path d="${d}" fill="${url(tones[i])}"/>`
  })
  const strips = low ? ribbon(below, SILL, 4, [0, 5, 9, 14, 18, 24, 29, 35, 40], ['h0', 'q3', 'h1', 'q2', 'h2', 'q4', 'h0', 'q3'])
    : ribbon(over, 0, -7, [0, 7, 16, 22, 32, 40], ['q3', 'q2', 'q5', 'q4', 'q3']) + ribbon(below, SILL, 7, [0, 10, 17, 27, 34, 40], ['h0', 'h1', 'h2', 'h0', 'h1'])

  // The ground the tree stands on
  const rise = `M${f1(touch(SILL - 12))} ${SILL - 12}Q${f1(sx - 70 * k)} ${SILL - 24} ${f1(sx)} ${SILL - 22}T${w} ${SILL - 14}`
  const hills = [`${rise}V${SILL}H${f1(touch(SILL))}Z`, `M${f1(sx - 120 * k)} ${SILL}Q${f1(sx - 30 * k)} ${SILL - 15} ${f1(sx + 40 * k)} ${SILL - 10}T${w} ${SILL - 5}V${SILL}Z`]
  if (!low) leads += hills.join('')
  const ground = low ? '' : hills.map((d, i) => `<path d="${d}" fill="${url(`h${i}`)}"/>`).join('')

  // While the work goes on somebody walks with a lamp behind the window, there and back; behind the words its light is weak
  const [near, lx] = low ? [w - 60, 36] : [40, sx + 50 * k]
  const lamp = mode !== 'work' ? '' : `<g ${move('m', 16, 64, v => { const x = mix(near, lx, 0.5 + 0.5 * Math.cos(2 * Math.PI * v)); const over = low ? ease((x - 60) / 40) : ease((sx - R + 20 - x) / 60); return `transform:translateX(${Math.round(x)}px);opacity:${mix(low ? 0.7 : 0.95, low ? 0.3 : 0.34, over).toFixed(2)}` })}>${oval(0, low ? 34 : SILL - 70, low ? 40 : 74, low ? 36 : 86, url('m'))}</g>`

  // Streaks in the coloured glass, none where the words stand
  const streaks = low ? '' : many(44, i => {
    const x = sx + (rnd(i + 9) - 0.5) * 2 * R, y = rnd(i + 70) * SILL
    return x > w || Math.hypot(x - sx, y - sy) > R - 12 ? '' : oval(x, y, (7 + rnd(i + 31) * 17) * k, 0.8 + rnd(i + 44) * 1.8, i % 3 ? '#fff' : c.lead, `fill-opacity="${(0.07 + rnd(i + 5) * 0.1).toFixed(2)}" transform="rotate(${f1((rnd(i + 88) - 0.5) * 70)} ${f1(x)} ${f1(y)})"`)
  })
  // The rays of the sun through the clear pane
  const ray = (a, r) => `${f1(sx + Math.cos(a) * r)} ${f1(sy + Math.sin(a) * r)}`
  const beams = !isDay || low ? '' : `<clipPath id="${u}k"><path d="${clear}"/></clipPath><g clip-path="${url('k')}">${[[176, 5], [190, 4], [163, 4]].map(([deg, half]) => feather(4, 0.42, (e, o) => { const [a, b] = [-1, 1].map(v => ((deg + v * half * (0.4 + 0.6 * e)) * Math.PI) / 180); return `<path d="M${f1(sx)} ${sy}L${ray(a, w * 1.3)}L${ray(b, w * 1.3)}Z" fill="#fff" fill-opacity="${o}"/>` })).join('')}</g>`

  // Something went through the glass: a hole, and cracks from it. Lightning stands behind it now and then
  const z = low ? 0.34 : 1, [hx, hy] = low ? [47, 19] : [sx + 74 * k, SILL - 105]
  const jag = (deg, long, i) => { const a = (deg * Math.PI) / 180; return `M${f1(hx + Math.cos(a) * 7 * z)} ${f1(hy + Math.sin(a) * 6 * z)}` + [0.35, 0.68, 1].map((v, m) => { const q = (rnd(i * 5 + m) - 0.5) * 13 * z; return `L${f1(hx + Math.cos(a) * long * v + Math.sin(a) * q)} ${f1(hy + Math.sin(a) * long * v - Math.cos(a) * q)}` }).join('') }
  const cracks = mode === 'alert' ? [[-70, 42], [-12, 78], [38, 74], [92, 66], [140, 92], [196, 62]].map(([a, l], i) => jag(a, l * (low ? 0.24 : k), i)).join('') : ''
  const broken = cracks && `<path d="${cracks}" fill="none" stroke="#1a0304" stroke-width="${f1(2.6 * Math.sqrt(z))}" stroke-opacity=".5"/><path d="${cracks}" fill="none" stroke="#ffe9e4" stroke-width="${low ? 0.7 : 1}"/>` +
    `<path d="M${[[-13, -3], [-5, -12], [2, -7], [10, -13], [11, -3], [17, 3], [7, 6], [4, 14], [-3, 7], [-11, 9]].map(([a, b]) => `${f1(hx + a * k * 1.1 * z)} ${f1(hy + b * k * 1.1 * z)}`).join('L')}Z" fill="#0b0203" stroke="#ffe9e4" stroke-width="${low ? 0.7 : 1}"/>`
  const flash = cracks && `<g ${move('f', 8, 64, v => `opacity:${{ 42: 0.85, 43: 0.15, 44: 1, 45: 0.5, 46: 0.2 }[Math.round(v * 64)] ?? 0}`)}>${oval(hx, hy, low ? 24 : 120 * k, low ? 24 : 92 * k, url('f'))}</g>`

  // The sill: its upper face catches the colours of the panes, the figures stand on its shaded front
  const deep = low ? 5 : 10
  const spill = many(w / 30, i => {
    const x = i * 30 + rnd(i) * 18, lean = ((x - sx) / w) * 26, tone = x < touch(SILL) ? c.hill[i % 3] : c.sky[Math.floor(rnd(i + 3) * 4)]
    return `<path d="M${f1(x)} ${SILL}h${f1(9 + rnd(i + 6) * 16)}l${f1((lean * 1.6 + 3) * (deep / 10))} ${deep}h${f1(-15 - rnd(i + 6) * 16)}Z" fill="${tone}" fill-opacity="${isDay ? 0.75 : 0.5}"/>`
  })
  const sill = rect(0, SILL, w, deep, c.stone[0]) + spill + rect(0, SILL, w, deep, url('v')) + rect(0, SILL + deep, w, high - SILL - deep, url('t')) + rect(0, SILL + deep - 0.5, w, 1, c.rim, 'fill-opacity=".6"') + rect(0, SILL - 1, w, low ? 1.6 : 2.4, c.lead)

  const words = p.words ?? say(s, edge, 21, end - edge, 91, { font: p.font, max: isSmall ? 34 : 46, ink: c.ink, soft: c.soft, rows: 3 })
  const things = p.things ?? inline(p, { x: edge, y: 170, room: w - edge * 2, size: isSmall ? 18 : 19, first: isSmall ? 21 : 25, gap: [isSmall ? 14 : 20, 62], pad: isSmall ? 6 : 9 })
  const tree = treeOf(p, low ? { cx: sx, foot: sy + R, k: 0.29, v: 0.33, t: 0.36, count: 13, thin: 0.6 } : { cx: sx, foot: SILL, k, v: (isSmall ? 0.64 : 0.88) * (isMain ? 1 : 0.88), thin: isSmall ? 0.8 : 1 })
  const sun = low ? oval(sx, sy, 44, 40, url('s')) : oval(sx, sy, 300 * k, 150, url('s'))
  return {
    emblem: low ? [8, 4, 56, 54] : [sx - 104 * k, 4, 208 * k, SILL - 8], words, things,
    defs: c.sky.map((v, i) => shade(`q${i}`, v, i)).join('') + c.hill.map((v, i) => shade(`h${i}`, v, i)).join('') + c.leaf.map((v, i) => shade(`l${i}`, v, i)).join('') +
      grad(`${u}c`, [[0, c.clear[1]], [0.8, c.clear[0]]], { x2: f1(low ? w * 0.7 : sx - R), y2: 0, more: at }) + flat(`${u}t`, [[0, c.stone[1]], [1, c.dark]], SILL + deep, low ? 76 : 184) + flat(`${u}v`, [[0, c.lead, 0.55], [0.3, c.stone[0], 0.1], [1, c.stone[0], 0.95]], SILL, SILL + deep) +
      glow(`${u}s`, [[0, c.light, c.power], [0.25, c.light, c.power * 0.5], [0.6, c.light, c.power * 0.14], [1, c.light, 0]]) + glow(`${u}d`, [[0, c.disc[0]], [1, c.disc[1]]]) +
      (lamp && glow(`${u}m`, [[0, '#e6f3ff', 0.85], [0.22, '#bfe0ff', 0.55], [0.55, '#8fc4ff', 0.2], [1, '#8fc4ff', 0]])) + (flash && glow(`${u}f`, [[0, '#fff4ef', 0.95], [0.3, '#ffd9d0', 0.6], [1, '#ff9a88', 0]])) + `<clipPath id="${u}w">${rect(0, 0, w, SILL, '#000')}</clipPath>` + (low ? '' : `<clipPath id="${u}h"><path d="${rise}V0H0V${SILL}H${f1(touch(SILL - 12))}Z"/></clipPath>`),
    svg: `<g clip-path="${url('w')}">` + (low
      // The round window hangs in the clear pane
      ? `<path d="${clear}" fill="${url('c')}"/>${strips}${sun}${rose.panes}<circle cx="${sx}" cy="${sy}" r="${rings[0]}" fill="${url('d')}"/>${lamp}${flash}${came(c, 'j', leads, 1.4)}${came(c, 'i', rose.lead, 1)}${tree}<circle cx="${sx}" cy="${sy}" r="${R}" fill="none" stroke="${c.lead}" stroke-width="2.200"/><circle cx="${sx}" cy="${sy}" r="${R + 0.8}" fill="none" stroke="${c.rim}" stroke-width=".7" stroke-opacity=".6"/>`
      : `${rose.panes}${strips}<circle cx="${f1(sx)}" cy="${sy}" r="${f1(rings[0])}" fill="${url('d')}"/>${streaks}${ground}<path d="${clear}" fill="${url('c')}"/>${beams}${lamp}${flash}${sun}<g clip-path="${url('h')}">${came(c, 'i', rose.lead, wide)}</g>${came(c, 'j', leads, wide)}` +
        // So much light that it runs over the lead
        (isDay ? oval(sx, sy, 96 * k, 88 * k, url('s'), 'opacity=".7"') : '') + tree) + broken + '</g>' + sill,
  }
}

// The tree in the round window, as large as it goes
const thumb = p => {
  const { c, mode, url } = p
  const isDay = mode === 'ask' || mode === 'done', rose = roseOf(url, 80, 30, [16, 46, 98], 9)
  return '<defs>' + [0, 1, 2, 4].map(i => shade(`q${i}`, c.sky[i], i)).join('') + glow(`${u}s`, [[0, c.light, c.power], [0.5, c.light, c.power * 0.3], [1, c.light, 0]]) + '</defs>' +
    rose.panes + oval(80, 30, 16, 16, c.disc[0]) + oval(80, 30, 90, 56, url('s')) + `<path d="${rose.lead}" fill="none" stroke="${c.lead}" stroke-width="1.800"/>` + (isDay ? oval(80, 30, 44, 36, url('s'), 'opacity=".6"') : '') +
    treeOf(p, { cx: 80, foot: 73, k: 0.68, v: 0.62, t: 0.62, count: 13, thin: 1.5, isPlain: true })
}

export const stainedGlass = skin({ look: PANES, font: ['georgia400', 'georgia700'], scene, thumb, place: placeOf })

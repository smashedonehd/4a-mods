import type { IconState, Subject } from '../../types'
import type { IconStyle } from './index'

// Building sets: small isometric models. The finished share is how many parts stand, the rest are ghosts.
// Every edge goes through iso(), every flat drawing through the matrix of its face.

// ---------- geometry: x runs right and down, y left and down, z up; the viewer looks along (-1,-1,-1)
type Vec = [number, number, number]
type Point = [number, number]
type Move = (p: Vec) => Vec

const DEG = Math.PI / 180
const COS30 = Math.cos(Math.PI / 6)
const iso = ([x, y, z]: Vec): Point => [(x - y) * COS30, (x + y) / 2 - z]
const num = (v: number) => String(+v.toFixed(2)).replace(/^(-?)0\./, '$1.')
const pair = (p: Point) => p.map(num).join(' ')
const at = (x: number, y: number, z: number) => pair(iso([x, y, z]))

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k]
const middle = (ps: Vec[]) => scale(ps.reduce((s, p): Vec => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]), 1 / ps.length)

const stay: Move = p => p
// Turns about an axis through `pivot`, then shifts
const turn = (axis: 'x' | 'y' | 'z', deg: number, pivot: Vec, shift: Vec = [0, 0, 0]): Move => {
  const c = Math.cos(deg * DEG)
  const s = Math.sin(deg * DEG)
  return p => {
    const [x, y, z] = sub(p, pivot)
    const q: Vec = axis === 'x' ? [x, y * c - z * s, y * s + z * c] : axis === 'y' ? [z * s + x * c, y, z * c - x * s] : [x * c - y * s, x * s + y * c, z]
    return [q[0] + pivot[0] + shift[0], q[1] + pivot[1] + shift[1], q[2] + pivot[2] + shift[2]]
  }
}
const both = (first: Move, second: Move): Move => p => second(first(p))

// A rounded rectangle as points, with a radius per corner: low-low, high-low, high-high, low-high
const rounded = (p0: number, q0: number, p1: number, q1: number, radii: [number, number, number, number]): Point[] => {
  const corner = (p: number, q: number, radius: number, start: number): Point[] => {
    if (!radius) return [[p, q]]
    const cp = p === p0 ? p + radius : p - radius
    const cq = q === q0 ? q + radius : q - radius
    return [0, 18, 36, 54, 72, 90].map(a => [cp + radius * Math.cos((start + a) * DEG), cq + radius * Math.sin((start + a) * DEG)])
  }
  return [...corner(p0, q0, radii[0], 180), ...corner(p1, q0, radii[1], 270), ...corner(p1, q1, radii[2], 0), ...corner(p0, q1, radii[3], 90)]
}

// ---------- light: a face is as bright as its normal says, between these three
const TOP = 0.95
const LEFT = 0.62
const RIGHT = 0.36
const brightness = (normal: Vec) => dot(normal, [RIGHT, LEFT, TOP]) / Math.hypot(...normal)

const rgb = (hex: string): Vec => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
const toHex = (c: Vec) => `#${c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`
const mix = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const gray = (c: Vec): Vec => {
  const v = dot(c, [0.3, 0.59, 0.11])
  return [v, v, v]
}
const MOODS: Record<IconState, (c: Vec) => Vec> = {
  run: c => c,
  done: c => c,
  quiet: c => mix(mix(c, gray(c), 0.3), [26, 31, 44], 0.4),
  fail: c => mix(mix(c, gray(c), 0.45), [30, 26, 32], 0.22),
}
const shade = (c: Vec, light: number) => (light > LEFT ? mix(c, [255, 252, 240], Math.min(0.5, (light - LEFT) * 0.95)) : mix(c, [20, 14, 44], Math.min(0.7, (LEFT - light) * 1.45)))

// ---------- the pen draws one part, solid or as a ghost
type Axis = 'x' | 'y' | 'z'

class Pen {
  /** How the part sits in the model. */
  move: Move = stay
  isGhost = false
  ghostInk = '#fff'
  /** What the drawn corners take up: left, top, right, bottom. */
  bounds: [number, number, number, number] = [99, 99, -99, -99]
  state: IconState
  private gradients = new Map<string, { id: string; top: string; bottom: string }>()

  constructor(state: IconState) {
    this.state = state
  }

  defs(): string {
    return [...this.gradients.values()].map(g => `<linearGradient id="${g.id}" x2="0" y2="1"><stop stop-color="${g.top}"/><stop offset="1" stop-color="${g.bottom}"/></linearGradient>`).join('')
  }

  flat(color: string, light = LEFT): string {
    return toHex(shade(MOODS[this.state](rgb(color)), light))
  }

  /** The fill of a flat drawing: its colour, or ghost glass of the given strength. */
  ink(color: string, light: number, strength = 0.5): string {
    return this.isGhost ? `fill="${this.ghostInk}" fill-opacity="${strength}"` : `fill="${this.flat(color, light)}"`
  }

  private gradient(color: string, light: number): string {
    const c = MOODS[this.state](rgb(color))
    const top = toHex(shade(c, light + 0.07))
    const bottom = toHex(shade(c, light - 0.09))
    const known = this.gradients.get(top + bottom) ?? { id: `a${this.gradients.size}`, top, bottom }
    this.gradients.set(top + bottom, known)
    return `url(#${known.id})`
  }

  polygon(corners: Vec[], color: string, light: number, isSmall = false): string {
    const points = corners.map(c => iso(this.move(c)))
    for (const [x, y] of points) {
      const [left, top, right, bottom] = this.bounds
      this.bounds = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)]
    }
    const d = `M${points.map(pair).join(' ')}Z`
    if (this.isGhost) return `<path d="${d}" fill-opacity="${num(Math.max(0.1, light * 0.4 - 0.02))}"${isSmall ? ' stroke="none"' : ''}/>`
    const fill = isSmall ? this.flat(color, light) : this.gradient(color, light)
    return `<path d="${d}" fill="${fill}" stroke="${fill}"/>`
  }

  /** A solid: an outline in the plane across `axis`, from `low` to `high`. */
  prism(axis: Axis, outline: Point[], low: number, high: number, color: string, edge = 0.45): string {
    const place = ([p, q]: Point, h: number): Vec => (axis === 'x' ? [h, p, q] : axis === 'y' ? [p, h, q] : [p, q, h])
    const center = middle(outline.flatMap(p => [place(p, low), place(p, high)]).map(this.move))
    // the face with its outward normal, or null when it looks away
    const visible = (corners: [Vec, Vec, Vec, ...Vec[]]) => {
      const [a, b, c] = [this.move(corners[0]), this.move(corners[1]), this.move(corners[2])]
      const n = cross(sub(b, a), sub(c, a))
      const side = Math.sign(dot(n, sub(middle(corners.map(this.move)), center))) || 1
      const normal = scale(n, side / Math.hypot(...n))
      return dot(normal, [1, 1, 1]) > 0.02 ? { corners, normal, light: brightness(normal) } : null
    }
    const end = (h: number) => visible(outline.map(p => place(p, h)) as [Vec, Vec, Vec, ...Vec[]])
    const cap = end(high)
    const base = end(low)
    const sides = outline.map((p, i) => {
      const q = outline[(i + 1) % outline.length] ?? p
      return { p, q, width: Math.hypot(p[0] - q[0], p[1] - q[1]), face: visible([place(p, low), place(p, high), place(q, high), place(q, low)]) }
    })
    const line = (a: Vec, b: Vec) => `M${pair(iso(this.move(a)))} ${pair(iso(this.move(b)))}`
    let faces = ''
    let edges = ''
    sides.forEach(({ p, q, width, face }, i) => {
      if (!face) return
      faces += this.polygon(face.corners, color, face.light, width < 4)
      if (cap) edges += line(place(p, high), place(q, high))
      const neighbour = sides[(i + 1) % sides.length]?.face
      if (neighbour && dot(face.normal, neighbour.normal) < 0.8) edges += line(place(q, high), place(q, low))
    })
    for (const face of [cap, base]) if (face) faces += this.polygon(face.corners, color, face.light)
    if (this.isGhost || !edge) return faces
    return `${faces}<path d="${edges}" fill="none" stroke="#fff" stroke-opacity="${edge * (this.state === 'quiet' ? 0.4 : 1)}" stroke-width=".9" stroke-linecap="round"/>`
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string, edge?: number): string {
    return this.prism('z', [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, color, edge)
  }

  // A flat drawing on a face, its own axes given by `u` and `v`
  private face(origin: Vec, u: Vec, v: Vec, drawing: string): string {
    const spot = (d: Vec) => iso(this.move([origin[0] + d[0], origin[1] + d[1], origin[2] + d[2]]))
    const [ox, oy] = spot([0, 0, 0])
    const [ux, uy] = spot(u)
    const [vx, vy] = spot(v)
    return `<g transform="matrix(${[ux - ox, uy - oy, vx - ox, vy - oy, ox, oy].map(num).join(' ')})" stroke="none">${drawing}</g>`
  }
  /** On the left face, drawn in (x, -z). */
  left(y: number, drawing: string): string {
    return this.face([0, y, 0], [1, 0, 0], [0, 0, -1], drawing)
  }
  /** On the right face, drawn in (-y, -z). */
  right(x: number, drawing: string): string {
    return this.face([x, 0, 0], [0, -1, 0], [0, 0, -1], drawing)
  }
  /** On a top face, drawn in (x, y). */
  top(z: number, drawing: string): string {
    return this.face([0, 0, z], [1, 0, 0], [0, 1, 0], drawing)
  }

  ball(x: number, y: number, z: number, radius: number, color: string): string {
    const [cx, cy] = iso(this.move([x, y, z]))
    const r = radius * 1.2247
    const circle = (dx: number, dy: number, size: number, look: string) => `<circle cx="${num(cx - r * dx)}" cy="${num(cy - r * dy)}" r="${num(r * size)}" ${look}/>`
    if (this.isGhost) return circle(0, 0, 1, 'fill-opacity=".24" stroke="none"')
    return circle(0, 0, 1, `fill="${this.flat(color, 0.3)}"`) + circle(0.14, 0.16, 0.8, `fill="${this.flat(color, 0.62)}"`) + circle(0.26, 0.32, 0.46, `fill="${this.flat(color, 0.9)}"`)
  }
}

// ---------- the models
type Part = {
  /** When it is built; the list itself runs back to front. */
  order: number
  draw: (pen: Pen) => string
  /** Degrees it lies askew. */
  askew?: number
  /** How it sits when the session failed. */
  failed?: Move
  /** What shows behind it once it stands, and stays put when it breaks off. */
  behind?: (pen: Pen) => string
}
type Rect = [x0: number, y0: number, x1: number, y1: number]
type Model = {
  /** The colour of the ghosts and, when done, of the light. */
  tint: string
  ghostInk?: string
  plate: Rect
  plateColor: string
  /** Where the model darkens the plate. */
  shadow: Rect
  /** Where the coin or the warning lamp stands. */
  token: Point
  /** How high the next sheet comes down, by the number of parts that stand. */
  landing?: number[]
  ground?: (pen: Pen) => string
  parts: Part[]
}

const HEART = 'M0 5C-6.6.4-5.6-4.8-2.7-4.8-1.2-4.8 0-3.6 0-2.4 0-3.6 1.2-4.8 2.7-4.8 5.6-4.8 6.6.4 0 5Z'
const WOOD = '#d0914f'
const GREEN = '#58b356'
const LEAF = '#4fa648'
const AMBER = '#f5a62c'
const CREAM = '#f8ead0'
const GLASS = '#2d4a63'
const PINK = '#e66fb4'
const INK = '#ffc4ea'
const LAMP = '#ffd98a'

const rect = (x: number, y: number, width: number, height: number, rx: number, look: string) => `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${rx}" ${look}/>`
// A window that keeps a light on in `quiet`
const lamp = (pen: Pen, look: string) => (pen.state === 'quiet' && !pen.isGhost ? `class="lamp" fill="${LAMP}"` : look)

const planks = (pen: Pen, z0: number, z1: number) => {
  const gaps = (us: number[], light: number) => (pen.isGhost ? '' : us.map(u => rect(u - 0.35, -z1, 0.7, z1 - z0, 0, `fill="${pen.flat(WOOD, light - 0.22)}"`)).join(''))
  return (z0 < 9 ? pen.left(28, gaps([3, 27], LEFT)) : '') + pen.right(30, gaps([-7, -14, -21], RIGHT))
}

const door = (pen: Pen) => {
  const shine = pen.isGhost ? '' : rect(0.6, -26.5, 15.8, 1, 0.5, 'fill="#fff" fill-opacity=".4"') + rect(15.6, -27, 1.4, 27, 0.6, pen.ink(GREEN, RIGHT))
  const window = `<path transform="translate(8.3 -17.5) scale(1.15)" d="${HEART}" ${lamp(pen, pen.ink(pen.state === 'fail' ? '#2a1c1c' : '#fff0b8', LEFT, 0.75))}/>`
  const handle = rect(12.4, -9.5, 2, 3.4, 1, pen.ink('#fff0b8', LEFT))
  return pen.left(28, `<g transform="translate(6.5 -3)"><g ${pen.isGhost ? '' : 'class="door"'}>${rect(0, -27, 17, 27, 1, pen.ink(GREEN, LEFT, 0.3))}${shine}${window}${handle}</g></g>`)
}

const cabin: Model = {
  tint: '#c9f0b4',
  plate: [-5, -5, 42, 36],
  plateColor: '#4d8f49',
  shadow: [-2, -2, 32, 33],
  token: [45, 27],
  parts: [
    { order: 1, draw: pen => pen.box(-2, -2, 0, 32, 33, 3, '#a9b0ae') },
    { order: 2, draw: pen => pen.box(0, 0, 3, 30, 28, 21, WOOD) + planks(pen, 3, 21) },
    { order: 4, draw: pen => pen.prism('y', [[0, 21], [30, 21], [30, 35], [0, 44]], 0, 28, WOOD) + planks(pen, 21, 35) },
    {
      order: 3,
      failed: both(turn('y', 15, [6.5, 28, 3], [1, 4, 0]), turn('x', -7, [0, 32, 3])),
      behind: pen => pen.left(28, rect(5, -31.5, 20, 28.5, 1, `fill="${pen.flat('#4a2c1c', 0.5)}"`)),
      draw: door,
    },
    { order: 5, failed: turn('y', -8, [34, 0, 36], [3, 2, 0]), draw: pen => pen.prism('y', [[-4, 45.2], [34, 33.8], [34, 38], [-4, 49.4]], -4, 33, '#3f9a4f') },
    { order: 6, draw: pen => pen.ball(36.5, 3, 4, 4.4, LEAF) + pen.ball(37.5, 11, 3.4, 3.8, LEAF) + pen.ball(36.5, 7, 7.4, 4, LEAF) },
  ],
}

const wheel = (pen: Pen, x: number) => {
  const spokes = `<circle r="4.7" ${pen.ink('#e2e6ee', LEFT, 0.5)}/><path d="M0-4.7V4.7M-4.07-2.35L4.07 2.35M-4.07 2.35L4.07-2.35" stroke="${pen.isGhost ? '#fff' : pen.flat('#444a58')}" stroke-opacity="${pen.isGhost ? 0.4 : 1}" stroke-width="1.1"/>`
  const hub = pen.isGhost ? '' : `<circle r="1.5" fill="${pen.flat('#444a58')}"/>`
  return pen.left(28.6, `<g transform="translate(${x} -7.5)"><circle r="7.5" ${pen.ink('#272a33', LEFT, 0.3)}/><g ${pen.isGhost ? '' : 'class="wheel"'}>${spokes}</g>${hub}</g>`)
}
const vanBody = (pen: Pen) =>
  pen.prism('y', [[0, 6], [65, 6], [66, 9], [65, 18], [55, 23], [0, 23]], 0, 28, AMBER) +
  pen.left(28, `<path d="M3.5-6a9.5 9.5 0 0 1 19 0zM42.5-6a9.5 9.5 0 0 1 19 0z" ${pen.ink('#33251a', LEFT, 0.16)}/>${rect(0, -19.5, 59, 2.2, 0, pen.ink(CREAM, 0.75, 0.3))}`) +
  pen.right(65.8, rect(-27, -9.5, 26, 3, 1, pen.ink('#3a3d47', RIGHT, 0.2)) + rect(-26.5, -16, 5, 3.5, 1.5, pen.ink('#fff6d8', LEFT, 0.5)) + rect(-6.5, -16, 5, 3.5, 1.5, pen.ink('#fff6d8', LEFT, 0.5)))
const vanSide = (pen: Pen) => {
  const reflection = pen.isGhost ? '' : '<path d="M14-34h6l-5 9.5h-6zM22.5-34h2.5l-5 9.5h-2.5z" fill="#fff" fill-opacity=".16"/>'
  return pen.box(0, 0, 23, 38, 28, 36, AMBER) + pen.left(28, rect(5, -34, 28, 9.5, 2.2, lamp(pen, pen.ink(GLASS, LEFT, 0.4))) + reflection)
}
const vanFront = (pen: Pen) =>
  pen.prism('y', [[38, 23], [55, 23], [47, 36], [38, 36]], 0, 28, AMBER) +
  pen.left(28, `<path d="M39.5-34h6l5.8 9.3h-11.8z" ${pen.ink(GLASS, LEFT, 0.4)}/>`) +
  pen.polygon([[54.3, 2.5, 24.2], [54.3, 25.5, 24.2], [47.7, 25.5, 34.9], [47.7, 2.5, 34.9]], '#3d6482', 0.7)
// down on the front wheel's side
const SAG = turn('y', 6.5, [13, 0, 7])

const van: Model = {
  tint: '#ffe2ab',
  plate: [-5, -4, 72, 40],
  plateColor: '#6f5636',
  shadow: [2, 1, 63, 28],
  token: [75, 27],
  ground: pen => pen.top(0, `<path class="road" d="M-1 35.5H68" stroke="${pen.flat('#ffe9bd', 0.7)}" stroke-width="2" stroke-dasharray="8 6" fill="none"/>`),
  parts: [
    { order: 1, draw: pen => pen.box(3, 3, 3, 62, 26, 7, '#3a3d47', 0) },
    { order: 2, failed: SAG, draw: vanBody },
    { order: 1, draw: pen => wheel(pen, 13) },
    { order: 1, failed: turn('x', 38, [0, 28.6, 0], [-9, 9, 0]), draw: pen => wheel(pen, 52) },
    { order: 3, failed: SAG, draw: vanSide },
    { order: 4, failed: SAG, draw: vanFront },
    { order: 5, failed: SAG, draw: pen => pen.prism('y', [[0, 36], [49, 36], [49.5, 38], [45, 44.5], [38, 47], [3, 47], [0, 44]], 0, 28, CREAM) },
    { order: 6, failed: SAG, draw: pen => pen.box(6, 6, 47, 30, 22, 52, '#d98a1f') },
  ],
}

// The middle of the pile, which its sheets turn about
const PILE: Vec = [20, 26, 0]
const PAPER = '#f7f9fc'
const pile = (pen: Pen, z0: number, z1: number, color: string) => {
  const gaps = (x: number, width: number, light: number) =>
    pen.isGhost ? '' : [2, 4, 6].filter(h => h < z1 - z0).map(h => rect(x, -z0 - h - 0.25, width, 0.5, 0, `fill="${pen.flat(color, light - 0.2)}"`)).join('')
  return pen.box(0, 0, z0, 40, 52, z1, color, 0.6) + pen.left(52, gaps(0, 40, LEFT)) + pen.right(40, gaps(-52, 52, RIGHT))
}
const invoice = (pen: Pen, z: number, hasTotal = false) => {
  const lines = [32, 26, 32].map((width, i) => rect(4, 18 + 6 * i, width, 2.8, 1.4, pen.ink('#93a4ba', LEFT, 0.5))).join('')
  return pen.top(z, rect(4, 5, 17, 7, 1.2, pen.ink('#3f8ff0', LEFT, 0.6)) + lines + (hasTotal ? rect(16, 38, 20, 8, 1.2, pen.ink('#2f7fe6', LEFT)) : ''))
}

const sheet: Model = {
  tint: '#c4e2ff',
  ghostInk: '#2766b4',
  plate: [-5, -5, 45, 57],
  plateColor: '#38699e',
  shadow: [-2, -2, 42, 54],
  token: [48, 46],
  landing: [0, 3, 11, 19, 25, 27, 30],
  parts: [
    { order: 1, draw: pen => pen.box(-2, -2, 0, 42, 54, 3, '#4b93e6') },
    { order: 2, askew: -3, failed: turn('z', 5, PILE), draw: pen => pile(pen, 3, 11, '#e6edf6') },
    { order: 3, askew: 4, failed: both(turn('z', -17, PILE, [3, 3, 0]), turn('y', 7, [20, 0, 11])), draw: pen => pile(pen, 11, 19, '#b5d3f6') },
    { order: 4, askew: -2, failed: turn('z', 14, PILE, [-2, 3, 0]), draw: pen => pile(pen, 19, 25, '#eef2f8') },
    { order: 5, askew: 1, failed: turn('z', 28, PILE, [2, 5, 0]), draw: pen => pen.box(0, 0, 25, 40, 52, 27, PAPER) + invoice(pen, 27) },
    { order: 6, askew: 1, failed: turn('z', 40, [20, 36, 0], [2, 5, 0]), draw: pen => pen.box(16, 38, 27, 36, 46, 30, '#2f7fe6') },
  ],
}

// A flat screen on a stand, with a keyboard in front
const LEAN = turn('y', 9, [28, 0, 7])
const screen = (pen: Pen) => {
  const isBroken = pen.state === 'fail' && !pen.isGhost
  const reflection = pen.isGhost ? '' : '<path d="M31-39.5h14L27-10.5H13z" fill="#fff" fill-opacity=".06"/>'
  const cracks = isBroken
    ? `<path d="M52-33l-9 5 2 5-10 3 1 5-7 5M43-28l-8-3M35-20l-7-4" fill="none" stroke="${pen.flat('#ffffff', 0.7)}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`
    : ''
  const prompt = `<path d="M11.5-34.5l9.5 9.5-9.5 9.5" fill="none" stroke="${pen.isGhost ? '#fff' : pen.flat(INK, 0.7)}" stroke-opacity="${pen.isGhost ? 0.7 : 1}" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>`
  const cursor = isBroken ? '' : rect(26, -18.5, 19, 5.6, 1.5, (pen.isGhost ? '' : 'class="cursor" ') + pen.ink(INK, 0.7, 0.7))
  return pen.left(15, rect(3, -40.5, 50, 31, 3, pen.ink('#8d3f86', LEFT, 0.1)) + rect(4, -39.5, 48, 29, 2.4, pen.ink('#231a38', LEFT, 0.22)) + reflection + cracks + prompt + cursor)
}
const keyboard = (pen: Pen) => {
  const keys = '<path d="M11 23.7H46M11 27H46" stroke-dasharray="3.3 1.2"/><path d="M11 30.3H15M19 30.3H38M42 30.3H46"/>'
  return pen.box(8, 21, 0, 49, 33, 3, '#8c6cf0') + (pen.isGhost ? '' : pen.top(3, `<g fill="none" stroke="${pen.flat('#e6dcff', 0.7)}" stroke-width="2.2">${keys}</g>`))
}

const terminal: Model = {
  tint: '#f5cdf2',
  plate: [-4, 0, 60, 38],
  plateColor: '#74478a',
  shadow: [8, 7, 48, 31],
  token: [64, 27],
  parts: [
    { order: 1, failed: turn('z', 9, [28, 12, 0]), draw: pen => pen.box(15, 5, 0, 41, 19, 2.5, '#5b3a78') + pen.box(23, 9, 2.5, 33, 14, 12, '#5b3a78') },
    { order: 2, failed: LEAN, draw: pen => pen.prism('y', rounded(0, 7, 56, 25, [4, 4, 0, 0]), 8, 15, PINK) },
    { order: 4, failed: LEAN, draw: pen => pen.prism('y', rounded(0, 25, 56, 43, [0, 0, 4, 4]), 8, 15, PINK) },
    { order: 3, failed: LEAN, draw: screen },
    { order: 5, failed: turn('z', -13, [28, 28, 0], [2, 3, 0]), draw: keyboard },
  ],
}

const MODELS: Record<Subject, Model> = { cabin, van, sheet, terminal }

// ---------- the plate, exact arcs for its rounded corners
const plateShape = ([x0, y0, x1, y1]: Rect) => {
  const radius = 6
  const thick = 4
  const rx = radius * 1.2247
  const ry = radius * Math.SQRT1_2
  const arc = (sweep: 0 | 1) => `A${num(rx)} ${num(ry)} 0 0 ${sweep} `
  const [leftX, leftY] = iso([x0 + radius, y1 - radius, 0])
  const [rightX, rightY] = iso([x1 - radius, y0 + radius, 0])
  return {
    top: `M${at(x0 + radius, y0, 0)}L${at(x1 - radius, y0, 0)}${arc(1)}${at(x1, y0 + radius, 0)}L${at(x1, y1 - radius, 0)}${arc(1)}${at(x1 - radius, y1, 0)}L${at(x0 + radius, y1, 0)}${arc(1)}${at(x0, y1 - radius, 0)}L${at(x0, y0 + radius, 0)}${arc(1)}${at(x0 + radius, y0, 0)}Z`,
    side:
      `M${num(leftX - rx)} ${num(leftY)}${arc(0)}${at(x0 + radius, y1, 0)}L${at(x1 - radius, y1, 0)}${arc(0)}${at(x1, y1 - radius, 0)}L${at(x1, y0 + radius, 0)}${arc(0)}${num(rightX + rx)} ${num(rightY)}` +
      `v${thick}${arc(1)}${at(x1, y0 + radius, -thick)}L${at(x1, y1 - radius, -thick)}${arc(1)}${at(x1 - radius, y1, -thick)}L${at(x0 + radius, y1, -thick)}${arc(1)}${num(leftX - rx)} ${num(leftY + thick)}Z`,
    left: leftX - rx,
    right: rightX + rx,
    upper: iso([x0 + radius, y0 + radius, 0])[1] - ry,
    lower: iso([x1 - radius, y1 - radius, -thick])[1] + ry,
    // the front corner, where the side turns from the left light into the right one
    cornerX: iso([x1 - radius, y1 - radius, 0])[0],
    cornerHalf: rx * 0.7,
  }
}

// The token beside the model: a coin with a check, or a red warning lamp. The state's mood does not dim it.
const token = (pen: Pen, [x, y]: Point) => {
  const isDone = pen.state === 'done'
  const radius = 8
  const z = 6
  const disc = Array.from({ length: 32 }, (_, i): Point => [x + radius * Math.cos(i * 11.25 * DEG), z + radius * Math.sin(i * 11.25 * DEG)])
  const mark = `<g transform="translate(${x} ${-z})" fill="none" stroke="${isDone ? '#2f9e4f' : '#fff'}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${isDone ? 'M-3.8.4l2.7 2.9 5-5.9' : 'M0-4v4.6M0 4.2v.1'}"/></g>`
  const { state } = pen
  pen.state = 'run'
  const coin = pen.prism('y', disc, y - 3, y, isDone ? '#f3f7f2' : '#f0413c', 0.5) + pen.left(y, mark)
  pen.state = state
  const [glowX, glowY] = iso([x, y, z])
  return isDone ? `<g class="token">${coin}</g>` : `<circle class="alarm" cx="${num(glowX)}" cy="${num(glowY)}" r="17" fill="url(#alarm)"/>${coin}`
}

// ---------- fit: every corner of the finished model and its plate, measured once
const BOTTOM = 92.5
const TALL = 86 // the 6 units left above are for parts dropping in
const WIDE = 89
const resting = (part: Part) => (part.askew ? turn('z', part.askew, PILE) : stay)
const fit = (model: Model) => {
  const pen = new Pen('run')
  for (const part of model.parts) {
    pen.move = resting(part)
    part.draw(pen)
  }
  const plate = plateShape(model.plate)
  const [left, top, right, bottom] = pen.bounds
  const x0 = Math.min(left, plate.left)
  const x1 = Math.max(right, plate.right)
  const y0 = Math.min(top, plate.upper)
  const y1 = Math.max(bottom, plate.lower) + 2
  const size = Math.min(TALL / (y1 - y0), WIDE / (x1 - x0))
  return { plate, size, x: 48 - (size * (x0 + x1)) / 2, y: BOTTOM - size * y1 }
}
const FITS: Record<Subject, ReturnType<typeof fit>> = { cabin: fit(cabin), van: fit(van), sheet: fit(sheet), terminal: fit(terminal) }

// How many parts stand: some but not all of them for any share between 0 and 1
const count = (share: number, parts: number) => (share >= 1 ? parts : share <= 0 ? 0 : Math.max(1, Math.min(parts - 1, Math.round(share * parts))))

const DOOR_ANGLES = [[0, 0], [30, 0], [37, 6], [44, 15], [51, 20], [64, 20], [71, 15], [78, 6], [85, 0], [100, 0]] as const
// `step`: the share has just changed; without it the token stands there from the first frame on (as the check in signs.ts)
const css = `
.fade,.sheen{opacity:0}
.fade{animation:fade .9s linear both}
.new{animation:drop .7s cubic-bezier(.45,.05,.55,1) calc(var(--i)*.16s) both}
.nudge{animation:nudge .5s ease-out both}
.shadow{transform-box:fill-box;transform-origin:50% 50%}
.quiet .model{transform:translateY(1.5px)}
.quiet .ghost{opacity:.6}
.fail .ghost{opacity:.4}
.quiet .top{animation:breathe 5s ease-in-out infinite alternate}
.run .next{animation:next 1.3s ease-in-out infinite alternate}
.quiet .lamp,.quiet .cursor{animation:lamp 6s ease-in-out infinite alternate}
.run .model{animation:float 1.9s ease-in-out infinite alternate}
.run .shadow{animation:shadow 1.9s ease-in-out infinite alternate}
.run .door{animation:door 5s ease-in-out infinite}
.run .wheel{animation:wheel 2.4s linear infinite}
.run .road{animation:road 1s linear infinite}
.run .cursor{animation:cursor 1.1s ease-in-out infinite alternate}
.run .landing{animation:landing 3.8s cubic-bezier(.4,0,.5,1) 1.1s infinite backwards}
.fail .alarm{animation:alarm 1.4s ease-in-out infinite alternate}
.done .sheen{animation:sheen 1.3s ease-in-out .8s both}
.step .token{animation:drop .7s cubic-bezier(.45,.05,.55,1) .5s both}
@keyframes fade{0%,60%{opacity:1}}
@keyframes drop{0%{transform:translateY(-7px);opacity:0}45%{opacity:1}55%{transform:none}72%{transform:translateY(-1.8px)}}
@keyframes nudge{40%{transform:translateY(-2px)}}
@keyframes float{0%{transform:translateY(1px)}100%{transform:translateY(-1.4px)}}
@keyframes shadow{100%{transform:scale(.93);opacity:.75}}
@keyframes wheel{100%{transform:rotate(360deg)}}
@keyframes road{100%{stroke-dashoffset:14}}
@keyframes cursor{0%,35%{opacity:1}65%,100%{opacity:.12}}
@keyframes breathe{100%{transform:translateY(-1.3px)}}
@keyframes next{0%{opacity:.5}}
@keyframes lamp{0%{opacity:.35}}
@keyframes alarm{0%{opacity:.35}}
@keyframes sheen{0%{transform:translateX(-70px);opacity:1}99%{transform:translateX(90px);opacity:1}100%{opacity:0}}
@keyframes landing{0%{transform:translate(2px,-7px);opacity:0}16%{opacity:1}22%{transform:translate(-1.5px,-3.6px)}36%,100%{transform:none}84%{opacity:1}100%{opacity:0}}
@keyframes door{${DOOR_ANGLES.map(([share, deg]) => `${share}%{transform:matrix(${num(Math.cos(deg * DEG) - Math.sin(deg * DEG))},${num(Math.sin(deg * DEG))},0,1,0,0)}`).join('')}}
`

export const blocks: IconStyle = {
  css,
  icon: ({ subject, state, from, to }) => {
    const model = MODELS[subject]
    const { plate, size, x, y } = FITS[subject]
    const isDone = state === 'done'
    const isFail = state === 'fail'
    const all = Math.max(...model.parts.map(p => p.order))
    const built = isDone ? all : count(to, all)
    const before = isDone && from === to ? built : count(from, all)
    const pen = new Pen(state)
    if (model.ghostInk && (built > 1 || state === 'run')) pen.ghostInk = model.ghostInk

    // the sheet that keeps coming down on the pile
    const landing = (height: number) => {
      pen.move = turn('z', 1, PILE)
      pen.isGhost = false
      return `<g class="landing">${pen.box(0, 0, height, 40, 52, height + 1, PAPER)}${built > 4 ? invoice(pen, height + 1, true) : ''}</g>`
    }
    const landingAt = state === 'run' ? model.landing?.[built] : undefined

    const [x0, y0, x1, y1] = model.shadow
    let body = model.ground?.(pen) ?? ''
    if (built) body += pen.top(0, rect(x0, y0 - 2, x1 - x0 + 6, y1 - y0 + 3, 4, 'fill-opacity=".16"') + rect(x0, y0, x1 - x0 + 3, y1 - y0 + 1, 3, 'fill-opacity=".22"'))
    for (const part of model.parts) {
      const { order } = part
      const isNext = order === built + 1
      if (part.behind && order <= built) {
        pen.move = stay
        body += part.behind(pen)
      }
      if (landingAt !== undefined && isNext) body += landing(landingAt)
      const draw = (isGhost: boolean) => {
        pen.move = (isFail && part.failed) || resting(part)
        pen.isGhost = isGhost
        const drawn = part.draw(pen)
        pen.move = stay
        pen.isGhost = false
        return drawn
      }
      const ghost = (name: string) => `<g class="ghost${name}" fill="${model.tint}" stroke="${model.tint}" stroke-width=".8" stroke-opacity=".7">${draw(true)}</g>`
      if (order > built) {
        body += ghost(isNext ? ' next' : '')
        continue
      }
      const solid = draw(false)
      if (order > before) body += `${ghost(' fade')}<g class="new" style="--i:${order - before - 1}">${solid}</g>`
      else if (order === built && from !== to) body += `<g class="nudge">${solid}</g>`
      else if (order === built && model.landing) body += `<g class="top">${solid}</g>`
      else body += solid
    }
    if (landingAt !== undefined && built === all) body += landing(landingAt)
    pen.move = stay
    pen.isGhost = false
    if (isDone || isFail) body += token(pen, model.token)

    const width = plate.right - plate.left
    const height = plate.lower - plate.upper
    const middleX = num((plate.left + plate.right) / 2)
    const middleY = (plate.upper + plate.lower) / 2
    const corner = (side: -1 | 1) => num((plate.cornerX + side * plate.cornerHalf - plate.left) / width)
    const glow = isDone ? model.tint : '#000'
    const defs =
      pen.defs() +
      `<linearGradient id="edge"><stop offset="${corner(-1)}" stop-color="${pen.flat(model.plateColor, LEFT - 0.08)}"/><stop offset="${corner(1)}" stop-color="${pen.flat(model.plateColor, RIGHT - 0.06)}"/></linearGradient>` +
      `<radialGradient id="shadow"><stop offset=".6" stop-color="${glow}" stop-opacity="${isDone ? 0.4 : 0.6}"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>` +
      (isFail ? '<radialGradient id="alarm"><stop offset=".3" stop-color="#ff4a40" stop-opacity=".8"/><stop offset="1" stop-color="#ff4a40" stop-opacity="0"/></radialGradient>' : '')
    // when done, a sheen runs once over the model and nothing else
    const drawing = isDone
      ? `<g id="body">${body}</g><mask id="cover" style="mask-type:alpha"><use href="#body"/></mask><g mask="url(#cover)"><path class="sheen" d="M${middleX}-60h9l-40 120h-9zm14 0h3l-40 120h-3z" fill="#fff" fill-opacity=".55"/></g>`
      : body
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" class="${state}${from === to ? '' : ' step'}" viewBox="0 0 96 96"><defs>${defs}</defs>` +
      `<g transform="translate(${num(x)} ${num(y)}) scale(${num(size)})" stroke-width="1.2" stroke-linejoin="round">` +
      `<ellipse class="shadow" cx="${middleX}" cy="${num(middleY + (isDone ? 3 : 5))}" rx="${num(width * (isDone ? 0.54 : 0.5))}" ry="${num(height * (isDone ? 0.56 : 0.5))}" fill="url(#shadow)"/>` +
      `<g class="model"><path d="${plate.side}" fill="url(#edge)"/><path d="${plate.top}" fill="${pen.flat(model.plateColor, TOP)}" stroke="#fff" stroke-opacity=".28" stroke-width=".8"/>${drawing}</g></g></svg>`
    )
  },
}

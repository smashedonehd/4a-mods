import type { ClientModule } from 'claude-code'

// `px`: how high the thing is drawn on which it lies
export type Drawn = { px: number }
export type Told = { columns: number; rows: number; px: number }

// Lies along something of a known size, out of sight, and tells how many cells that takes
const Ruler: ClientModule<Drawn, Told> = ({ px }, surface) => {
  const next = { columns: surface.columns, rows: surface.rows, px }
  if (surface.columns > 0 && JSON.stringify(next) !== JSON.stringify(surface.state)) {
    surface.setState(next)
    surface.post(next)
  }
  return surface.elements.Box({ height: 1 })
}
export default Ruler

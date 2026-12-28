import type { ClientModule } from 'claude-code'

// Lies over one thing in the picture, `columns` by `rows` cells large, and tells when it was clicked: down and up inside it.
// The light under the pointer is not its work, the app shows that by itself
const Touch: ClientModule<{ columns: number; rows: number }, boolean> = (p, surface) => {
  surface.onPointer(e => {
    if (e.type === 'down') surface.setState(e.button === 'left')
    if (e.type !== 'up') return
    const at = e.fine ?? { x: e.x + 0.5, y: e.y + 0.5 }
    if (surface.state && at.x >= 0 && at.y >= 0 && at.x < p.columns && at.y < p.rows) surface.post({ clickedAt: Date.now() })
    surface.setState(false)
  })
  return surface.elements.Box({ height: 1 })
}
export default Touch

import type { ClientModule } from 'claude-code'

// The EN cell beside the prompt. A BesidePrompt cell takes no Button, so the
// press is a pointer `up` posted to the hooks module.
const En: ClientModule<{ busy: boolean }> = (props, surface) => {
  const { Text } = surface.elements
  surface.onPointer(e => {
    // The pointer is held after a down: a release dragged off EN presses nothing.
    // Before its first layout the region has no size: take the release then.
    const inside = surface.columns === 0 || (e.x >= 0 && e.x < surface.columns && e.y >= 0 && e.y < surface.rows)
    if (e.type === 'up' && (e.button ?? 'left') === 'left' && inside) surface.post({ press: true })
  })
  return <Text dimColor={props.busy}>🌐 EN</Text>
}

export default En

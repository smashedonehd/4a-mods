import type { ClientModule } from 'claude-code'

// The EN cell beside the prompt. A BesidePrompt cell takes no Button, so the
// press is a pointer `up` posted to the hooks module.
const En: ClientModule<{ busy: boolean }> = (props, surface) => {
  const { Text } = surface.elements
  surface.onPointer(e => {
    if (e.type === 'up' && (e.button ?? 'left') === 'left') surface.post({ press: true })
  })
  return <Text dimColor={props.busy}>🌐 EN</Text>
}

export default En

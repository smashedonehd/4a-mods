export type Taken = { root: string; rules: { event: string; matcher?: string }[] }
declare module 'claude-code' {
  interface PluginState {
    'hook-lane': { taken: Shaped<Taken | null> }
  }
}

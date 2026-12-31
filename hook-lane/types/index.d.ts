export type Taken = { root: string; rules: { event: string; matcher?: string }[] }
/** One Python hook answered for a plugin. `from`: where the plugin comes from, as another can have its name. `own`: a call with this word in its input gets the hook's own process. */
export type Guard = { plugin: string; from: string; root: string; script: string; matcher?: string; own?: string }
declare module 'claude-code' {
  interface PluginState {
    'hook-lane': { taken: Shaped<Taken | null>; guards: Shaped<Guard[]>; types: Shaped<Record<string, string>> }
  }
}

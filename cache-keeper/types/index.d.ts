// Cache Keeper's session state, kept across a /reload-plugins: the prompts held
// for a clear, sent once it is done, and the handoff that is queued or being written
// (after '': none), which the new module goes on with. loaded: when the module loaded last did.
export type CacheKeeperHeld = { text: string; asUser?: true }[]
export type CacheKeeperDue = { by: number; id: string; after: string; inTurn: boolean; at: number }

declare module 'claude-code' {
  interface PluginState {
    'cache-keeper': { held: CacheKeeperHeld; due: CacheKeeperDue; loaded: number }
  }
}

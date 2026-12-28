// Cache Keeper's session state, kept across a /reload-plugins: the prompts held
// for a clear, sent once it is done, and the handoff that is queued or being written
// (after '': none), which the new module goes on with. loaded: when the module loaded last did.
// shared: for other mods to draw. waiting: the other chats that wait for the person; warmUntil: until
// when this chat's cache is kept warm (ms since 1970, 0: it is not); auto: whether a turn's end past the
// handoff offer writes the handoff and clears the chat by itself. undefined or null: nobody tells.
export type CacheKeeperHeld = { text: string; asUser?: true }[]
export type CacheKeeperDue = { by: number; id: string; after: string; inTurn: boolean; at: number }
export type CacheKeeperShared = { waiting: number; warmUntil: number; auto?: boolean }

declare module 'claude-code' {
  interface PluginState {
    'cache-keeper': { held: CacheKeeperHeld; due: CacheKeeperDue; loaded: number; shared: CacheKeeperShared | null }
  }
}

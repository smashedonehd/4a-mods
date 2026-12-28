// The project's own tests: what has to run at the end of a turn, and how it went last
export type Tests = {
  /** By the top of each checkout */
  changed: Readonly<Record<string, Untested>>
  /** Red results in a row since the person's last prompt */
  reds: number
  /** What failed last in this chat (failureKey) */
  failure?: string
}
export type Untested = {
  /** The repository, by its git folder */
  repo: string
  /** Code files changed since their last green run, from the top */
  files: readonly string[]
  /** Counts the edits, to tell one that was made while the tests ran */
  edits: number
  /** What the checkout and the command were like after a run that was not green: as long as they are, there is nothing new to run for */
  seen?: string
}

declare module 'claude-code' {
  interface PluginState {
    'next-step': { tests: Shaped<Tests> }
  }
}

export type PlannedTask = {
  title: string
  tier: string
  after: number[]
}

export type Flow = {
  title: string
  isFinished: boolean
  /** When a call with a title began the flow: at its list the panel keeps the runs that ended after it. */
  began?: number
  tasks: PlannedTask[]
  /** Set once the flow has tasks, which makes it a list: the ends of runs that had happened by then, which it never counts. */
  skip?: string[]
  /** The runs an ended list counted. */
  ran?: string[]
  /** On a list a handoff brought back after a /clear: the descriptions of the runs it had counted, which the clear took. */
  started?: string[]
}

export type AgentStatus = 'running' | 'done' | 'failed'

export type AgentRun = {
  id: string
  agentId?: string
  type: string
  description: string
  model: string
  effort?: string
  status: AgentStatus
  startedAt: number
  endedAt?: number
  contextTokens: number
  contextMax: number
  tokens: number
  costUsd: number
  steps: number
  round: number
  /** Self-reported by the worker through the `step` tool. */
  stepDone?: number
  stepTotal?: number
  stepNote?: string
  /** A CLI worker that is still running but has not written for three beats: shown apart, not counted finished. */
  unresponsive?: boolean
  /** A session of the desktop app the chat started: its `local_…` id there, the same after its /clear. Its newest row stays over a new list and a /clear of the chat, as the person can still write to it. */
  host?: string
  /** Such a row, finished before the panel's current list or the chat's last /clear: only the panel shows it, no count sees it until it works again. */
  isPast?: boolean
}

export type CliView = {
  id: string
  at: number
}

export type Panel = {
  isCompact: boolean
  isDoneCollapsed: boolean
  autoOpenedFor: string
}

declare module 'claude-code' {
  interface PluginState {
    'savvy-progress': {
      flow: Flow | null
      agents: AgentRun[]
      panel: Panel
      now: number
      dismissed: string
      pose: 'think' | 'write' | 'wait' | 'delegate'
      /** The CLI worker (its session id) whose transcript the person last asked for, and when; read by the cli-agents mod. */
      cliView: CliView | null
      /** CLI workers mode: while on, each prompt the user types gets a hidden brief to start suitable tasks as CLI Code Mode workers. */
      cliMode: boolean
      /** The chosen skin of the display above the prompt, `none` for no skin; '' once the mod was turned off. While it holds one, plugin-toggles offers the tab Skins. */
      skin: string
      /** What the person was asked last, while a skin is chosen: it outlives a reload of the mod. */
      question: string
      /** Rung by a click in the display with a number that is new each time: what read it while it was drawn is drawn again. */
      bell: number
      /** The tab on which plugin-toggles is asked to open its pane. */
      togglesTab: string
      /**
       * A press in the display for another mod: `auto:on`, `auto:off`, `warm:<hours>`, `warm:off`, `handoff:`, `plan:` or `cliAgents:`. The mod
       * whose thing it is hooks the write, passes on '' in its place and acts once its hook has returned. A press nobody takes becomes a command.
       */
      press: string
    }
  }
}

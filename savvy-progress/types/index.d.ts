export type Phase = 'plan' | 'design' | 'delegate' | 'review' | 'close'

export type PlannedTask = {
  title: string
  tier: string
  after: number[]
}

export type Flow = {
  title: string
  total: number
  done: number
  running: number
  phase: Phase
  isFinished: boolean
  tasks: PlannedTask[]
  /** Set once the flow has tasks, which makes it a list: the ends of runs that had happened by then, which it never counts. */
  skip?: string[]
  /** The runs an ended list counted. */
  ran?: string[]
  /** Worked out at the drawing, never stored: the subagents' own parts of the bar when it counts their steps. */
  parts?: BarPart[]
  /** Some part has steps a worker reported: the label says Steps, not Tasks. */
  isSteps?: boolean
}

export type BarPart = {
  done: number
  total: number
  color: string
  /** Its run still works: the part's undone rest is drawn faint, as handed out. */
  isRunning: boolean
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
    }
  }
}

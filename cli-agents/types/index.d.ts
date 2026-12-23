export type WorkerStatus = 'running' | 'done' | 'failed'

/** A CLI worker as savvy-progress lists it: `id` is the worker's session id. */
export type Worker = {
  id: string
  title: string
  model: string
  status: WorkerStatus
  /** Running, but not heard from for a while. */
  isQuiet: boolean
  /** The folder the worker runs in, by its own name; '' until its transcript is found. */
  project: string
  /** What it last reported to be doing. */
  note: string
  stepDone: number
  /** 0 when it reports no steps. */
  stepTotal: number
  /** The share its icon showed before the last step, 0 to 1, which the icon rises from. */
  from: number
}

export type RowKind = 'prompt' | 'text' | 'repl' | 'tool' | 'result'

/** One drawn line of a worker's transcript. */
export type Row = {
  kind: RowKind
  text: string
  isError?: boolean
}

/** One step of the plan a worker shows under its messages in the Desktop app. */
export type PlanStep = {
  text: string
  status: 'pending' | 'in_progress' | 'completed'
}

export type StyleId = 'orbs' | 'neon' | 'blocks' | 'signs'
export type Subject = 'cabin' | 'van' | 'sheet' | 'terminal'
export type IconState = 'run' | 'quiet' | 'done' | 'fail'

/** The icon of a project's workers. */
export type Look = {
  style: StyleId
  subject: Subject
}

declare module 'claude-code' {
  interface PluginState {
    'cli-agents': {
      workers: Worker[]
      /** The worker shown, by session id; '' for the list. */
      selected: string
      /** The shown worker's rows: its first prompt and the newest that the pane draws (DRAW_MAX, ROWS_MAX). */
      rows: Row[]
      /** The shown worker's plan, [] when it has none. */
      plan: PlanStep[]
      /** What the last message to a worker came to. */
      sent: string
      /** The icons the person picked, by project; kept across sessions in the store. */
      looks: Record<string, Look>
      /** Whether the shown worker's icon choices are open. */
      isPicking: boolean
    }
  }
}

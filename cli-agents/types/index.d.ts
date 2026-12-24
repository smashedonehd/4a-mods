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

export type RowKind = 'prompt' | 'text' | 'repl' | 'tool' | 'result' | 'system'

/** One entry of a worker's transcript. Rows an older version kept have the first three fields only. */
export type Row = {
  kind: RowKind
  /** '' for a prompt that is nothing but pictures. */
  text: string
  isError?: boolean
  /** The transcript's own id of it; a result has its call's. */
  id?: string
  /** When it was written, as the transcript has it (UTC). */
  at?: string
  /** Who sent a prompt, by name: another chat, a subagent, a mod, a scheduled task. */
  from?: string
  /** The person, or another chat (`from`); absent for the rest and when it is not known. */
  by?: 'person' | 'chat'
}

/** A message the person sent from the pane. */
export type Sent = {
  /** The worker it went to, by session id. */
  to: string
  text: string
  /** When, as a transcript writes it (UTC). */
  at: string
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
      /** Why the last message to a worker was not delivered; '' when it was. */
      sent: string
      /** What is written into a worker's field, by session id; null leaves it as it is. `n` counts the fields it had, `isOut` is while it has none. */
      drafts: Record<string, { n: number; text: string | null; isOut?: boolean }>
      /** The messages sent from the pane, the newest last. */
      mine: Sent[]
      /** What the person opened in the shown worker's chat, by row id; 'plan' for the plan. */
      opened: string[]
      /** How many pages of its messages the pane draws. */
      pages: number
      /** The icons the person picked, by project; kept across sessions in the store. */
      looks: Record<string, Look>
      /** Whether the shown worker's icon choices are open. */
      isPicking: boolean
    }
  }
}

export type WorkerStatus = 'running' | 'done' | 'failed'

/** A CLI worker as savvy-progress lists it: `id` is the worker's session id. */
export type Worker = {
  id: string
  title: string
  model: string
  status: WorkerStatus
}

export type RowKind = 'prompt' | 'text' | 'repl' | 'tool' | 'result'

/** One drawn line of a worker's transcript. */
export type Row = {
  kind: RowKind
  text: string
  isError?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'cli-agents': {
      workers: Worker[]
      /** The worker shown, by session id; '' for the first one. */
      selected: string
      /** The shown worker's rows, the newest that the pane draws (DRAW_MAX, ROWS_MAX). */
      rows: Row[]
      /** What the last message to a worker came to. */
      sent: string
    }
  }
}

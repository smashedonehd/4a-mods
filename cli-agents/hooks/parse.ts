import type { PlanStep, Row } from '../types'

// Turns a Claude Code session's JSONL lines into rows: what was sent to it, Claude's
// text, Code Mode REPL scripts, the tool calls inside them, and shortened results.
// Pure, so the test drives it; chat.ts makes a chat of them.

type Block = {
  type?: string
  text?: string
  name?: string
  id?: string
  input?: Record<string, unknown>
  tool_use_id?: string
  content?: unknown
  is_error?: boolean
}
type Origin = { kind?: string; plugin?: unknown; name?: unknown; handbackReportText?: unknown }
type Entry = {
  type?: string
  uuid?: string
  timestamp?: string
  isMeta?: boolean
  isCompactSummary?: boolean
  /** Set where a hook's words are put into a user's entry. */
  hookFeedback?: unknown
  origin?: Origin
  message?: { content?: string | Block[] }
  attachment?: { type?: string; prompt?: string | Block[]; isMeta?: boolean; origin?: Origin; envelopes?: string[] } | null
}

const RESULT_MAX = 600
const TOOL_MAX = 200

// So one row takes at most a twentieth of the pane's drawing budget (register.tsx)
export const TEXT_MAX = 4_000
// one back when the cut would split an emoji's surrogate pair (as connector-trim's clip)
const safeEnd = (s: string, n: number) => (/[\uD800-\uDBFF]/.test(s[n - 1] ?? '') ? n - 1 : n)
// The engine refuses a whole pane for one control character, and a command's output has its colours in them
const CONTROLS = /\x1b(?:\[[0-?]*[ -\/]*[@-~]|[()][0-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?)|[\x00-\x08\x0b-\x1f\x7f-\x9f]/g
export const clip = (raw: string, n: number): string => {
  const s = raw.replace(CONTROLS, '')
  return s.length > n ? `${s.slice(0, safeEnd(s, n))} …` : s
}

// What another chat, a subagent or a scheduled task sends comes in a frame. One further on in a
// text is only quoted there.
const FRAME = /^\s*(?:Another Claude session sent a message:\s*)?<(cross-session-message|agent-message|scheduled-task)\b([^>]*)>([\s\S]*)<\/\1>/
// The app's own line at the end of a message from a chat that has read artifacts of other people
const RELAYED = /\n\s*<artifact-content-authored-by-others\/>\n.*\s*$/
// The note older versions put before a subagent's report, whose lines they indent
const HANDED = /^\[Subagent hand-back\].*\n([\s\S]*)/
// A comment the person sends from an artifact, within a long note of the app's
const COMMENT = /^\s*\[Artifact comment sent to Claude\][\s\S]*?\n=== BEGIN ARTIFACT COMMENT (\S+) ===\n([\s\S]*?)\n=== END ARTIFACT COMMENT \1 ===/

// Who sent a prompt, and its text without the frame it comes in.
export const senderOf = (text: string, origin: Origin = {}): Pick<Row, 'text' | 'from' | 'by'> => {
  const name = isText(origin.name) ? clip(origin.name, TOOL_MAX) : ''
  const subagent = `Subagent ${name}`.trim()
  // What a subagent of the worker's own hands back, without the note the app puts before it
  if (isText(origin.handbackReportText)) return { text: origin.handbackReportText.trim(), from: subagent }
  const [, tag, attributes = '', framed = ''] = FRAME.exec(text) ?? []
  // The app escapes the frame's own end where the text has it
  const body = framed.replace(RELAYED, '').replace(/<\\(?=\/cross-session-message>)/g, '<').trim()
  if (tag === 'agent-message') return { text: body.replace(HANDED, (_, report: string) => report.replace(/^ {2}/gm, '')), from: subagent }
  if (tag === 'scheduled-task') return { text: body, from: clip(/ name="([^"]*)"/.exec(attributes)?.[1] ?? '', TOOL_MAX) || undefined }
  if (tag) {
    // This mod sends only what the person types in its pane. The frame of what came to a busy worker does not name it
    if (origin.plugin === 'cli-agents' || attributes.includes(' from-plugin="cli-agents"')) return { text: body, by: 'person' }
    return { text: body, by: 'chat', from: clip(/ from-name="([^"]*)"/.exec(attributes)?.[1] ?? '', TOOL_MAX) || undefined }
  }
  const comment = COMMENT.exec(text)?.[2]?.replace(/^> ?/gm, '')
  return { text: (comment ?? text).trim(), by: origin.kind === 'human' ? 'person' : undefined, from: name || undefined }
}

// A slash command with words after it, as it was typed; '' for one without, or for no command
const commandOf = (raw: string): string => {
  if (!/^\s*<command-/.test(raw)) return ''
  const part = (tag: string) => new RegExp(`<command-${tag}>([\\s\\S]*?)</command-${tag}>`).exec(raw)?.[1]?.trim()
  return part('args') ? `${part('name')} ${part('args')}` : ''
}

// What Claude Code itself puts in a user's entry: reminders, a slash command's record, events.
// Only where a line begins, as it writes them, so a prompt that names such a tag stays whole;
// one never closed runs to the end.
const MACHINE = /^(?:[ \t]*<(system-reminder|command-[a-z]+|local-command-[a-z]+|bash-(?:input|stdout|stderr)|task-notification|side-sessions-event|artifact-view-context)\b[^>]*>[\s\S]*?(?:<\/\1\b[^>]*>|(?![\s\S]))\s*)+/gm
const LEADING = new RegExp(MACHINE.source)

const promptRows = (raw: string, entry: Entry, id?: string): Row[] => {
  // What another chat wrote stays as it is, such a tag in it too
  const behind = raw.replace(LEADING, '')
  const left = FRAME.test(behind) ? behind : commandOf(raw) || raw.replace(MACHINE, '')
  // The app's own words are no message: one line of them, or nothing where only their lead is there
  if (entry.hookFeedback || entry.isCompactSummary || left.startsWith('[Request interrupted')) {
    const line = left.replace(/\s+/g, ' ').trim()
    return /[^:]$/.test(line) ? [{ kind: 'system', id, text: clip(line, TOOL_MAX) }] : []
  }
  const { text, ...who } = senderOf(left, entry.origin)
  return text ? [{ kind: 'prompt', id, at: entry.timestamp, ...who, text: clip(text, TEXT_MAX) }] : []
}

const PLAN_TOOL = 'mcp__ccd_turn__update_plan'
// Calls that say nothing of the work: they stay out with their results
const NOISE = new Set(['Poll', 'ToolSearch', 'mcp__savvy-progress__step', 'mcp__savvy-progress__progress', 'mcp__ccd_turn__wrap_up', PLAN_TOOL])

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

const toolLine = (tool: string, input: Record<string, unknown>): string => {
  if (tool === 'SendMessage') return `SendMessage → ${String(input.to ?? '')}: ${clip(String(input.message ?? ''), TOOL_MAX)}`
  const name = tool.replace(/^mcp__(.+?)__/, '$1: ')
  const main = input.command ?? input.file_path ?? input.pattern ?? input.url ?? input.query ?? input.description
  const said = isText(main) ? main : Object.values(input).find(isText)
  return said ? `${name}: ${clip(said, TOOL_MAX)}` : name
}

const STATUSES = ['pending', 'in_progress', 'completed']
const isItem = (v: unknown): v is { content: string; status: PlanStep['status'] } =>
  !!v && isText((v as { content?: unknown }).content) && STATUSES.includes(String((v as { status?: unknown }).status))

// The plan after one call of the Desktop app's plan tool. `items` is the whole plan and wins over
// the rest; a call the app would refuse changes nothing.
export const replayPlan = (plan: PlanStep[], input: unknown): PlanStep[] => {
  const { items, advance, done, start } = (input ?? {}) as { items?: unknown; advance?: unknown; done?: unknown; start?: unknown }
  if (items !== undefined) {
    return Array.isArray(items) && items.every(isItem) ? items.map(i => ({ text: clip(i.content.trim(), TOOL_MAX), status: i.status })) : plan
  }
  const ended = new Set(Array.isArray(done) ? done : [])
  let begun = start
  if (advance === true) {
    const at = plan.findIndex(s => s.status === 'in_progress')
    ended.add(at + 1)
    begun = plan.findIndex((s, i) => i > at && s.status === 'pending') + 1
  }
  return plan.map((s, i) => (i + 1 === begun ? { ...s, status: 'in_progress' } : ended.has(i + 1) ? { ...s, status: 'completed' } : s))
}

const resultText = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map(c => (c && typeof c === 'object' && 'text' in c ? String((c as { text: unknown }).text) : '')).join(' ')
      : ''

// What a Code Mode script gives comes after its call, by the number the call was answered with: in a
// Poll's result or in an entry of its own, and what it prints once it has ended in more of them
const OUTPUT = /<event nonce="[^"]*" kind="repl-eval"[^>]* eval="(\d+)"[^>]*>([\s\S]*?)<\/event>/g
// The app escapes what the script gave, so every tag left in it is the app's own
const unmarked = (marked: string): string =>
  marked.replace(/<tools-used-before-summary>[^<]*<\/[^>]*>|<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()
// Shortened as any result. An error comes after all the script printed, so half the room is kept for it
const outputOf = (marked: string): string => {
  const [printed = '', error = ''] = marked.split(/(?=<error>)/).map(unmarked)
  if (!printed || !error) return clip(printed || error, RESULT_MAX)
  const end = clip(error, Math.max(RESULT_MAX / 2, RESULT_MAX - printed.length - 3))
  return `${clip(printed, RESULT_MAX - end.length - 1)}\n${end}`
}
const outputRows = (text: string, at: string | undefined, evals: Map<string, string>): Row[] =>
  [...text.matchAll(OUTPUT)].flatMap(([event, n = '', marked = '']) => {
    const output = outputOf(marked)
    return output ? [{ kind: 'result', id: evals.get(n), at, text: output, isError: /^[^>]* status="lost"|<error>/.test(event) }] : []
  })

// `skip` holds the ids of tool calls whose results stay out (NOISE), `evals` the call of each script's
// number, the newest where a resumed session counts anew. Both are the follower's across reads, so a
// result in a later read is still known.
export const parseEntry = (entry: Entry, skip: Set<string>, evals = new Map<string, string>()): Row[] => {
  // A message that came while the worker was at work is an attachment, and nowhere else
  const { attachment } = entry
  if (entry.type === 'attachment' && attachment?.type === 'queued_command') {
    return parseEntry({ ...entry, type: 'user', isMeta: attachment.isMeta, origin: attachment.origin, message: { content: attachment.prompt } }, skip)
  }
  if (entry.type === 'attachment' && attachment?.type === 'poll_events') return outputRows((attachment.envelopes ?? []).join('\n'), entry.timestamp, evals)
  if (entry.type !== 'user' && entry.type !== 'assistant') return []
  // Another chat's message is marked so too, and a hook's words
  if (entry.isMeta && entry.origin?.kind !== 'peer' && !entry.hookFeedback) return []
  const content = entry.message?.content
  if (typeof content === 'string') return promptRows(content, entry, entry.uuid)
  const rows: Row[] = []
  for (const [i, b] of (content ?? []).entries()) {
    if (b.type === 'text' && b.text?.trim()) {
      const id = entry.uuid && (i ? `${entry.uuid}:${i}` : entry.uuid)
      if (entry.type === 'assistant') rows.push({ kind: 'text', id, at: entry.timestamp, text: clip(b.text.trim(), TEXT_MAX) })
      else rows.push(...promptRows(b.text, entry, id))
    } else if (b.type === 'tool_use') {
      // Of a script that failed the app writes a second call, with no code: the first one's output has the error
      if (NOISE.has(b.name ?? '') || (b.name === 'REPL' && !isText(b.input?.code))) skip.add(b.id ?? '')
      else if (b.name === 'REPL') rows.push({ kind: 'repl', id: b.id, at: entry.timestamp, text: clip(String(b.input?.code ?? ''), TEXT_MAX) })
      else rows.push({ kind: 'tool', id: b.id, at: entry.timestamp, text: clip(toolLine(b.name ?? '?', b.input ?? {}), TEXT_MAX) })
    } else if (b.type === 'tool_result') {
      const id = b.tool_use_id ?? ''
      const raw = resultText(b.content).trim()
      const [, number] = /^\(dispatched #(\d+)\)$/.exec(raw) ?? []
      const text = raw.startsWith('<repl-output') ? outputOf(raw) : clip(raw, RESULT_MAX)
      if (number) evals.set(number, id)
      else if (skip.has(id)) rows.push(...outputRows(raw, entry.timestamp, evals))
      else if (text) rows.push({ kind: 'result', id: b.tool_use_id, at: entry.timestamp, text, isError: b.is_error === true })
    }
  }
  // Nothing but pictures: a prompt without a text
  if (entry.type === 'user' && !rows.length && content?.some(b => b.type === 'image')) rows.push({ kind: 'prompt', id: entry.uuid, at: entry.timestamp, ...senderOf('', entry.origin) })
  return rows
}

// Parses the complete lines of `chunk` after `rest`, the incomplete tail of the
// last read; answers the rows, the new tail and the plan as these lines leave it.
// A line that is not JSON is passed over.
export const parseChunk = (rest: string, chunk: string, skip: Set<string>, plan: PlanStep[] = [], evals = new Map<string, string>()): { rows: Row[]; rest: string; plan: PlanStep[] } => {
  const lines = (rest + chunk).split('\n')
  const tail = lines.pop() ?? ''
  const rows: Row[] = []
  for (const line of lines) {
    if (!line.trim()) continue
    try {
      const entry = JSON.parse(line) as Entry
      rows.push(...parseEntry(entry, skip, evals))
      const content = entry.message?.content
      if (entry.type === 'assistant' && Array.isArray(content)) for (const b of content) if (b.name === PLAN_TOOL) plan = replayPlan(plan, b.input)
    } catch {
      // A torn or foreign line
    }
  }
  return { rows, rest: tail, plan }
}

// The folder a session began in, from the first lines of its transcript; '' when none says
export const cwdOf = (head: string): string => {
  for (const line of head.split('\n')) {
    if (!line.includes('"cwd"')) continue
    try {
      const { cwd } = JSON.parse(line) as { cwd?: unknown }
      if (isText(cwd)) return cwd
    } catch {
      // The line the read cut, or a foreign one
    }
  }
  return ''
}

// A folder's own name; a worktree goes by its repo's
export const projectOf = (cwd: string): string => {
  const dir = cwd.replace(/\\/g, '/').replace(/\/(\.claude\/worktrees|\.worktrees)\/.*$/, '').replace(/\/+$/, '')
  return clip(dir.slice(dir.lastIndexOf('/') + 1), TEXT_MAX)
}

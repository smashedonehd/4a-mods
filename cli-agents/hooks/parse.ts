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
type Origin = { kind?: string; name?: unknown; handbackReportText?: unknown }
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
  attachment?: { type?: string; prompt?: string | Block[]; isMeta?: boolean; origin?: Origin } | null
}

const RESULT_MAX = 600
const TOOL_MAX = 200

// So one row takes at most a twentieth of the pane's drawing budget (register.tsx)
export const TEXT_MAX = 4_000
// one back when the cut would split an emoji's surrogate pair (as connector-trim's clip)
const safeEnd = (s: string, n: number) => (/[\uD800-\uDBFF]/.test(s[n - 1] ?? '') ? n - 1 : n)
export const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, safeEnd(s, n))} …` : s)

// Who sent a prompt, and its text without the frame another chat's message comes in.
export const senderOf = (text: string, origin: Origin = {}): Pick<Row, 'text' | 'from' | 'by'> => {
  const [, frame, body = ''] = /<cross-session-message\b([^>]*)>([\s\S]*?)<\/cross-session-message>/.exec(text) ?? []
  if (frame !== undefined) {
    // This mod sends only what the person types in its pane
    if (frame.includes(' from-plugin="cli-agents"')) return { text: body.trim(), by: 'person' }
    return { text: body.trim(), by: 'chat', from: / from-name="([^"]*)"/.exec(frame)?.[1] }
  }
  const name = isText(origin.name) ? origin.name : ''
  // What a subagent of the worker's own hands back, without the note the app puts before it
  if (isText(origin.handbackReportText)) return { text: origin.handbackReportText.trim(), from: `Subagent ${name}`.trim() }
  return { text: text.trim(), by: origin.kind === 'human' ? 'person' : undefined, from: name || undefined }
}

// What Claude Code itself puts in a user's entry: reminders, a slash command's record, events.
// Only where a line begins, as it writes them, so a prompt that names such a tag stays whole;
// one never closed runs to the end.
const MACHINE = /^(?:[ \t]*<(system-reminder|command-[a-z]+|local-command-[a-z]+|bash-(?:input|stdout|stderr)|task-notification|side-sessions-event)\b[^>]*>[\s\S]*?(?:<\/\1\b[^>]*>|(?![\s\S]))\s*)+/gm

const promptRows = (raw: string, entry: Entry, id?: string): Row[] => {
  const left = raw.replace(MACHINE, '')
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

// `skip` holds the ids of tool calls whose results stay out (NOISE); it is the
// follower's across reads, so a result in a later read is still known.
export const parseEntry = (entry: Entry, skip: Set<string>): Row[] => {
  // A message that came while the worker was at work is an attachment, and nowhere else
  const { attachment } = entry
  if (entry.type === 'attachment' && attachment?.type === 'queued_command') {
    return parseEntry({ ...entry, type: 'user', isMeta: attachment.isMeta, origin: attachment.origin, message: { content: attachment.prompt } }, skip)
  }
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
      if (NOISE.has(b.name ?? '')) skip.add(b.id ?? '')
      else if (b.name === 'REPL') rows.push({ kind: 'repl', id: b.id, text: clip(String(b.input?.code ?? ''), TEXT_MAX) })
      else rows.push({ kind: 'tool', id: b.id, text: toolLine(b.name ?? '?', b.input ?? {}) })
    } else if (b.type === 'tool_result') {
      const text = resultText(b.content).trim()
      if (skip.has(b.tool_use_id ?? '') || !text || /^\(dispatched #\d+\)$/.test(text)) continue
      rows.push({ kind: 'result', id: b.tool_use_id, text: clip(text, RESULT_MAX), isError: b.is_error === true })
    }
  }
  return rows
}

// Parses the complete lines of `chunk` after `rest`, the incomplete tail of the
// last read; answers the rows, the new tail and the plan as these lines leave it.
// A line that is not JSON is passed over.
export const parseChunk = (rest: string, chunk: string, skip: Set<string>, plan: PlanStep[] = []): { rows: Row[]; rest: string; plan: PlanStep[] } => {
  const lines = (rest + chunk).split('\n')
  const tail = lines.pop() ?? ''
  const rows: Row[] = []
  for (const line of lines) {
    if (!line.trim()) continue
    try {
      const entry = JSON.parse(line) as Entry
      rows.push(...parseEntry(entry, skip))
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
  return dir.slice(dir.lastIndexOf('/') + 1)
}

import type { Row } from '../types'

// Turns a Claude Code session's JSONL lines into drawn rows, the way the app's
// subagent view reads: prompts, Claude's text, Code Mode REPL scripts, the tool
// calls inside them, and shortened results. Pure, so the test drives it.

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
type Entry = { type?: string; isMeta?: boolean; message?: { content?: string | Block[] } }

const RESULT_MAX = 600
const TOOL_MAX = 200

// So one row takes at most a twentieth of the pane's drawing budget (register.tsx)
const TEXT_MAX = 4_000
// one back when the cut would split an emoji's surrogate pair (as connector-trim's clip)
const safeEnd = (s: string, n: number) => (/[\uD800-\uDBFF]/.test(s[n - 1] ?? '') ? n - 1 : n)
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, safeEnd(s, n))} …` : s)

// A peer's message comes framed; the row shows who sent it and its body.
export const unwrapPeer = (text: string): string => {
  const m = /<cross-session-message[^>]*?from-name="([^"]*)"[^>]*>([\s\S]*?)<\/cross-session-message>/.exec(text)
  return m ? `[${m[1]}] ${(m[2] ?? '').trim()}` : text.trim()
}

const toolLine = (name: string, input: Record<string, unknown>): string => {
  const main = input.command ?? input.file_path ?? input.pattern ?? input.url ?? input.query ?? input.description
  if (name === 'SendMessage') return `SendMessage → ${String(input.to ?? '')}: ${clip(String(input.message ?? ''), TOOL_MAX)}`
  return `${name}: ${clip(typeof main === 'string' ? main : JSON.stringify(input), TOOL_MAX)}`
}

const resultText = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map(c => (c && typeof c === 'object' && 'text' in c ? String((c as { text: unknown }).text) : '')).join(' ')
      : ''

// `skip` holds the ids of tool calls whose results stay out (Poll); it is the
// follower's across reads, so a result in a later read is still known.
export const parseEntry = (entry: Entry, skip: Set<string>): Row[] => {
  if (entry.isMeta || (entry.type !== 'user' && entry.type !== 'assistant')) return []
  const content = entry.message?.content
  if (typeof content === 'string') return content.startsWith('<') && !content.includes('<cross-session-message') ? [] : [{ kind: 'prompt', text: clip(unwrapPeer(content), TEXT_MAX) }]
  const rows: Row[] = []
  for (const b of content ?? []) {
    if (b.type === 'text' && b.text?.trim()) {
      if (entry.type === 'assistant') rows.push({ kind: 'text', text: clip(b.text.trim(), TEXT_MAX) })
      else if (!b.text.startsWith('<') || b.text.includes('<cross-session-message')) rows.push({ kind: 'prompt', text: clip(unwrapPeer(b.text), TEXT_MAX) })
    } else if (b.type === 'tool_use') {
      if (b.name === 'Poll') skip.add(b.id ?? '')
      else if (b.name === 'REPL') rows.push({ kind: 'repl', text: clip(String(b.input?.code ?? ''), TEXT_MAX) })
      else rows.push({ kind: 'tool', text: toolLine(b.name ?? '?', b.input ?? {}) })
    } else if (b.type === 'tool_result') {
      const text = resultText(b.content).trim()
      if (skip.has(b.tool_use_id ?? '') || !text || /^\(dispatched #\d+\)$/.test(text)) continue
      rows.push({ kind: 'result', text: clip(text, RESULT_MAX), isError: b.is_error === true })
    }
  }
  return rows
}

// Parses the complete lines of `chunk` after `rest`, the incomplete tail of the
// last read; answers the rows and the new tail. A line that is not JSON is passed over.
export const parseChunk = (rest: string, chunk: string, skip: Set<string>): { rows: Row[]; rest: string } => {
  const lines = (rest + chunk).split('\n')
  const tail = lines.pop() ?? ''
  const rows: Row[] = []
  for (const line of lines) {
    if (!line.trim()) continue
    try {
      rows.push(...parseEntry(JSON.parse(line) as Entry, skip))
    } catch {
      // A torn or foreign line
    }
  }
  return { rows, rest: tail }
}

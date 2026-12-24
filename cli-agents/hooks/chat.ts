import type { Row, Sent } from '../types'

import { clip, TEXT_MAX } from './parse'

// Makes a chat of a worker's rows: its messages, what was sent to it, and the tool calls
// between two of them as one piece of work. Pure, so the test drives it.

type Call = { text?: string; result?: Row }
type Message = { key: string; text: string; at?: string }
export type Item =
  | (Message & { kind: 'in'; from?: string; by?: Row['by']; isBrief: boolean; /** Sent, not read yet. */ isWaiting?: boolean; /** Not delivered: what to send again, whole. */ failed?: Sent })
  | (Message & { kind: 'out'; /** The last before something is sent to it: the newest of these have the icon. */ isLast: boolean })
  | { kind: 'work'; key: string; calls: Call[] }
  | { kind: 'system'; key: string; text: string }

// As a row has it; one not delivered is kept whole, to be sent again
const rowText = (s: Sent): string => (s.reason ? clip(s.text.trim(), TEXT_MAX) : s.text)

// `sent` holds what the person sent this worker from the pane: it is known by its text, and what
// the transcript does not have yet stands where it was sent, or after all the rest where it was not
// delivered. A worker that hung may read that too. With `isCut`, what was delivered before the oldest
// message kept has been read, and dropped since.
export const chatOf = (rows: Row[], sent: Sent[] = [], isCut = false): Item[] => {
  const items: Item[] = []
  const calls = new Map<string, Call>()
  let work: Extract<Item, { kind: 'work' }> | undefined
  const oldest = (isCut && rows.slice(1).find(r => r.at)?.at) || ''
  const isOld = (s: Sent) => !s.reason && s.at < oldest
  // Of the same words a row is the older one's, and of those read long ago only when there is no other
  const waiting = [...sent].sort((a, b) => Number(isOld(a)) - Number(isOld(b)) || a.at.localeCompare(b.at))
  for (const [i, r] of rows.entries()) {
    const key = r.id ?? `r${i}`
    if (r.kind === 'result') {
      const call = calls.get(key)
      // A script may print more once it has ended
      if (call) call.result = call.result ? { ...r, text: `${call.result.text}\n${r.text}`, isError: call.result.isError || r.isError } : r
      // Its call is not among the rows: it goes to the newest work, or was cut with its call
      else work?.calls.push({ result: r })
    } else if (r.kind === 'tool' || r.kind === 'repl') {
      if (!work || items.at(-1) !== work) items.push((work = { kind: 'work', key, calls: [] }))
      const call: Call = { text: r.text }
      work.calls.push(call)
      calls.set(key, call)
    } else if (r.kind === 'prompt') {
      const mine = waiting.findIndex(s => s.at <= (r.at ?? s.at) && rowText(s) === r.text)
      if (mine >= 0) waiting.splice(mine, 1)
      items.push({ kind: 'in', key, text: r.text, at: r.at, from: r.from, by: mine >= 0 ? 'person' : r.by, isBrief: !items.some(x => x.kind === 'in') })
    } else if (r.kind === 'text') items.push({ kind: 'out', key, text: r.text, at: r.at, isLast: false })
    else items.push({ kind: 'system', key, text: r.text })
  }
  for (const { text, at } of waiting.filter(s => !s.reason && !isOld(s))) {
    const next = items.findIndex(x => 'at' in x && !!x.at && x.at > at)
    items.splice(next < 0 ? items.length : next, 0, { kind: 'in', key: `sent-${at}`, text, at, by: 'person', isBrief: false, isWaiting: true })
  }
  for (const s of waiting.filter(s => s.reason)) {
    items.push({ kind: 'in', key: `sent-${s.at}`, text: rowText(s), at: s.at, by: 'person', isBrief: false, failed: s })
  }
  let hasLast = false
  for (const x of [...items].reverse()) {
    if (x.kind === 'in') hasLast = false
    else if (x.kind === 'out') {
      x.isLast = !hasLast
      hasLast = true
    }
  }
  return items
}

// What was not delivered to this worker and is among its rows all the same is from now on as one that
// was: it would be back once its row is dropped
export const settle = (rows: Row[], sent: Sent[], to: string, isCut?: boolean): Sent[] => {
  const left = chatOf(rows, sent.filter(s => s.to === to), isCut).flatMap(x => (x.kind === 'in' && x.failed ? [x.failed] : []))
  return sent.map(s => (s.to !== to || !s.reason || left.includes(s) ? s : { to, text: rowText(s), at: s.at }))
}

// How many characters an item draws at most, opened and without the indents of results
export const lengthOf = (x: Item): number =>
  x.kind === 'work' ? x.calls.reduce((n, c) => n + (c.text?.length ?? 0) + (c.result?.text.length ?? 0), 0) : x.text.length + ((x.kind === 'in' && x.failed?.reason?.length) || 0)

// The hour and minute here of a transcript's time; '' without one
export const timeOf = (at?: string): string => {
  const d = new Date(at ?? '')
  return Number.isNaN(d.getTime()) ? '' : d.toTimeString().slice(0, 5)
}

// Whether a text takes more rows than `rows` where a row holds about `columns` characters
export const isLongerThan = (rows: number, text: string, columns: number): boolean =>
  text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / columns)), 0) > rows

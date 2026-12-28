import type { SessionUsage } from 'claude-code'

import type { Plan } from './look'

type Figure = { value: string; p: number; note: string; say?: string; isAlert?: boolean }
export type State = {
  ask?: string
  done?: boolean
  chats: number
  alert?: { say: string; sub: string }
  plan: Figure & { steps: number }
  agents?: Figure & { list: string[] }
  cache: Figure
  context: Figure
  week: Figure
  fable?: Figure
}
// The agents of this chat, and the steps their row counts, null when there is no such row
export type Agents = { row: { done: number; total: number } | null; runs: readonly { status: string; unresponsive?: boolean; isPast?: boolean }[] }
// What Cache Keeper publishes: the other chats that wait for an answer, until when this chat's cache is kept warm (0: it is not), and
// whether a handoff is written by itself
export type Shared = { waiting: number; warmUntil: number; auto?: boolean }
export type Raw = { usage: SessionUsage; now: number; offerAt: number; isWorking: boolean; ask: string; plan?: Plan | null; agents: Agents; shared?: Shared }

const MIN = 60_000
const k = (n: number) => `${Math.max(0, Math.round(n / 1000))}k`
const part = (a: number, b: number) => (b > 0 ? Math.max(0, Math.min(1, a / b)) : 0)

// '250k' or '1M' as Cache Keeper's setting holds it, 0 for 'off'; anything else is its own default. No setting, no handoff
export const tokensOf = (choice: unknown): number => {
  if (choice === 'off' || choice === undefined) return 0
  const m = /^(\d+(?:\.\d+)?)\s*([km])$/i.exec(String(choice).trim())
  return m ? Number(m[1]) * (m[2]!.toLowerCase() === 'm' ? 1e6 : 1e3) : 250_000
}

const limit = (l: { percentUsed: number } | undefined, note: string): Figure | undefined =>
  l && { value: `${Math.round(l.percentUsed)}%`, p: part(l.percentUsed, 100), note }

export const stateOf = ({ usage, now, offerAt, isWorking, ask, plan, agents: { row, runs }, shared }: Raw): State => {
  const { promptCache: pc, context, rateLimits } = usage
  const left = pc?.expiresAt === undefined ? 0 : pc.expiresAt - now
  const minutes = Math.max(0, Math.ceil(left / MIN))
  // Work keeps the cache warm, and so does keep warm: it only cools on a chat that waits without it
  const isCooling = !isWorking && !((shared?.warmUntil ?? 0) > now) && left > 0 && left <= 5 * MIN
  const used = context.tokens ?? 0
  const toGo = offerAt - used
  const isBusy = isWorking || runs.some(a => !a.isPast && a.status === 'running')
  return {
    ...(!isWorking || ask ? { ask: ask || (used ? 'Read the answer' : 'Write the first message') } : {}),
    ...(plan && plan.total > 0 && plan.done >= plan.total && !isBusy ? { done: true } : {}),
    chats: shared?.waiting ?? 0,
    ...(isCooling ? { alert: { say: `Cache cools in ${minutes} min`, sub: `next send: ${k(used)} again` } } : {}),
    plan: plan ? { value: `${plan.done}/${plan.total}`, p: plan.done >= plan.total ? 1 : plan.done / plan.total, note: plan.next, steps: plan.total } : { value: '0', p: 0, note: isWorking ? 'Working' : 'No tasks yet', steps: 0 },
    ...(row ? { agents: { value: `${row.done}/${row.total}`, p: part(row.done, row.total), note: '', list: runs.filter(a => !a.isPast).map(a => (a.unresponsive || a.status === 'failed' ? 'quiet' : a.status === 'running' ? 'run' : 'done')) } } : {}),
    // In sixtieths, rounded up like the minutes: a skin that draws the part makes no new picture for every second
    cache: { value: left > 0 ? `${minutes}m` : 'cold', p: part(Math.ceil((left * 60) / (pc?.ttl === '5m' ? 5 * MIN : 60 * MIN)), 60), note: left > 0 ? (isCooling ? 'Cools soon' : `Warm for another ${minutes} minutes`) : 'Cold', isAlert: isCooling },
    context: offerAt ? { value: k(toGo), p: part(toGo, offerAt), note: 'Tokens left to the handoff' } : { value: 'off', p: 1, note: 'No handoff is offered' },
    week: limit(rateLimits.find(l => l.kind === 'seven_day'), 'Of the weekly limit used') ?? { value: '–', p: 0, note: 'No reading yet' },
    // The types name no such window
    fable: limit(rateLimits.find(l => /fable/i.test(l.kind)), 'Of the Fable limit used'),
  }
}

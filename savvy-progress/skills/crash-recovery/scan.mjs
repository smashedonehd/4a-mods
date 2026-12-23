#!/usr/bin/env node
// Read-only: which sessions and agents a crash of the Claude desktop app cut off, and how to wake each.
// Run: node scan.mjs [--at "YYYY-MM-DD HH:MM[:SS]"] [--hours 3] [--root <projects>] [--store <app sessions>] [--log <main.log>]
// Entries are placed before or after the restart by their own timestamp; file times change with every copy.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const MIN = 60_000
// An agent silent for longer than this before the restart was most likely stopped earlier, not killed by the crash.
const RECENT = 45 * MIN

const read = file => { try { return fs.readFileSync(file, 'utf8') } catch { return '' } }
const list = dir => { try { return fs.readdirSync(dir, { withFileTypes: true }) } catch { return [] } }
const json = file => { try { return JSON.parse(read(file)) } catch { return undefined } }
const mtime = file => { try { return fs.statSync(file).mtimeMs } catch { return 0 } }
const textOf = c => typeof c === 'string' ? c : (c ?? []).map(b => b?.text ?? '').join('\n')
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t }
const stamp = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * MIN); return d.toISOString().slice(0, 19).replace('T', ' ') }

/** The state of one transcript at the restart (`before`) and at its end (`now`). */
export function transcript(file, cut) {
  const s = { done: true, handed: false, at: 0, words: '', uses: new Map(), answered: new Set(), told: new Map(), launched: new Map() }
  const copy = () => ({ ...s, answered: new Set(s.answered), told: new Map(s.told), uses: new Map(s.uses), launched: new Map(s.launched) })
  let before, wokenAt = 0, cwd, entrypoint
  for (const line of read(file).split('\n')) {
    if (!/"type":"(?:user|assistant|queue-operation)"/.test(line)) continue
    let e
    try { e = JSON.parse(line) } catch { continue }
    if (!['user', 'assistant', 'queue-operation'].includes(e.type)) continue
    const at = Date.parse(e.timestamp) || s.at
    if (at > cut) {
      before ??= copy()
      // The app itself writes a synthetic line when it reopens a session; that is not Claude working.
      if (e.type === 'assistant' && e.message?.model !== '<synthetic>') wokenAt ||= at
    }
    if (e.type !== 'assistant' && line.includes('<task-notification>')) {
      for (const [, id] of line.matchAll(/<(?:task-id|tool-use-id)>([\w-]+)/g)) s.told.set(id, at)
    }
    if (e.type === 'queue-operation') continue
    cwd = (at <= cut && e.cwd) || cwd || e.cwd
    entrypoint = e.entrypoint ?? entrypoint
    const c = e.message?.content
    const blocks = Array.isArray(c) ? c : []
    if (e.type === 'assistant') {
      s.at = at
      const calls = blocks.filter(b => b.type === 'tool_use')
      for (const b of calls) s.uses.set(b.id, { name: b.name, input: b.input ?? {}, at })
      const text = textOf(blocks.filter(b => b.type === 'text'))
      if (text.trim() && e.message?.model !== '<synthetic>') s.words = text
      s.done = !calls.length && !!text && ['end_turn', 'stop_sequence', 'max_tokens'].includes(e.message?.stop_reason)
      // Work after a handback means the agent was sent on, so the handback no longer counts.
      s.handed = calls.some(b => b.name === 'SubagentHandback')
      continue
    }
    const results = blocks.filter(b => b.type === 'tool_result')
    if (results.length) {
      s.at = at
      s.done = false
      for (const b of results) {
        s.answered.add(b.tool_use_id)
        const use = s.uses.get(b.tool_use_id)
        const out = textOf(b.content)
        if (use && /running in background with ID/.test(out)) use.output = out.match(/written to: (.+?\.output)\b/)?.[1] ?? ''
        if (use?.name !== 'Workflow') continue
        const run = out.match(/Run ID: (wf_[\w-]+)/)?.[1]
        if (run) s.launched.set(run, { use: b.tool_use_id, script: out.match(/Script file: (.+?\.js)\b/)?.[1] })
      }
      continue
    }
    const said = textOf(c).replace(/<system-reminder[\s\S]*?<\/system-reminder[^>]*>/g, '').trim()
    if (e.isMeta || !said || /^<(?:command-|local-command)/.test(said)) continue
    s.at = at
    s.done = said.startsWith('[Request interrupted')
  }
  return { file, id: path.basename(file, '.jsonl'), cwd, entrypoint, wokenAt, before: before ?? copy(), now: s }
}

/** Unfinished agents of a session: one row per agent id, however many copies a clear left behind. */
function deadAgents(files, told, cut) {
  const byId = new Map()
  for (const file of files) {
    const dir = path.join(file.slice(0, -'.jsonl'.length), 'subagents')
    for (const f of list(dir)) {
      const id = f.name.match(/^agent-(\w+)\.jsonl$/)?.[1]
      if (!id || mtime(path.join(dir, f.name)) < cut - RECENT) continue
      const t = transcript(path.join(dir, f.name), cut)
      const seen = byId.get(id)
      const first = !seen || t.before.at > seen.t.before.at
      const wokenAt = Math.max(t.wokenAt, seen?.wokenAt ?? 0)
      const newest = !seen || t.now.at > seen.now.at ? t.now : seen.now
      byId.set(id, { id, t: first ? t : seen.t, now: newest, wokenAt, what: json(path.join(dir, `agent-${id}.meta.json`))?.description ?? seen?.what ?? '' })
    }
  }
  return [...byId.values()].filter(({ id, t }) => {
    const b = t.before
    return b.at && !b.handed && !b.done && cut - b.at <= RECENT && !((told.get(id) ?? 0) >= b.at)
  })
}

/** Workflow runs whose end was never announced: saved results against started agents, from the run's journal. */
function deadRuns(ts, told, cut) {
  const runs = new Map()
  for (const t of ts) for (const [id, r] of t.before.launched) if (!told.has(r.use)) runs.set(id, r)
  const out = []
  for (const [id, r] of runs) {
    const dirs = ts.map(t => path.join(t.file.slice(0, -'.jsonl'.length), 'subagents', 'workflows', id)).filter(d => fs.existsSync(d))
    const started = new Map(), saved = new Set()
    let last = 0
    for (const d of dirs) {
      for (const line of read(path.join(d, 'journal.jsonl')).split('\n')) {
        let e
        try { e = JSON.parse(line) } catch { continue }
        if (e.type === 'started') started.set(e.key, e.label ?? e.agentId)
        if (e.type === 'result') saved.add(e.key)
      }
      for (const f of list(d)) if (/^agent-\w+\.jsonl$/.test(f.name)) last = Math.max(last, transcript(path.join(d, f.name), cut).before.at)
    }
    if (last && cut - last > RECENT) continue
    out.push({ id, script: r.script, saved: saved.size, started: started.size, open: [...started].filter(([k]) => !saved.has(k)).map(([, l]) => l) })
  }
  return out
}

/** Everything the crash left open in one session, given all of its transcripts (a clear starts a new one). */
export function inspect(files, cut) {
  const ts = files.map(f => transcript(f, cut)).filter(t => t.before.at || t.now.at)
  if (!ts.length) return undefined
  const main = ts.reduce((a, b) => b.before.at > a.before.at ? b : a)
  if (!main.before.at) return undefined
  const told = new Map(ts.flatMap(t => [...t.before.told]))
  const b = main.before
  const unanswered = b.done ? [] : [...b.uses].filter(([id]) => !b.answered.has(id)).map(([, u]) => u)
  // The output file says how a command ended, also when no notice reached the chat. The app marks the ones
  // the crash cut off as killed too, but only when it comes back.
  const ended = u => {
    const end = read(u.output).match(/\[(exited with code -?\d+|killed)\]\s*$/)?.[1]
    return !!end && (end !== 'killed' || mtime(u.output) < cut - MIN)
  }
  const background = [...b.uses].filter(([id, u]) => u.output !== undefined && !told.has(id) && !ended(u)).map(([, u]) => u)
  return {
    id: main.id, cwd: main.cwd, entrypoint: main.entrypoint, at: b.at, words: b.words, cut: !b.done, unanswered, background,
    agents: deadAgents(files, told, cut), runs: deadRuns(ts, told, cut), wokenAt: Math.min(...ts.map(t => t.wokenAt || Infinity)),
  }
}

/** The last restart in the app's log, and the last line the old instance wrote. */
export function restart(logText) {
  const lines = logText.split('\n').filter(l => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d /.test(l))
  const i = lines.findLastIndex(l => l.includes('Starting app'))
  if (i < 0) return undefined
  const old = lines.slice(0, i)
  const mem = old.findLast(l => l.includes('[process-memory]') && l.includes('trigger=interval'))
  return { at: Date.parse(lines[i].slice(0, 19).replace(' ', 'T')), last: old.at(-1)?.slice(0, 19), tree: mem && `${mem.match(/tree_rss_sum=(\d+)MB/)?.[1]} MB at ${mem.slice(11, 19)}` }
}

function appPaths() {
  const { LOCALAPPDATA = '', APPDATA = '' } = process.env
  const home = os.homedir()
  const mac = path.join(home, 'Library')
  const profiles = path.join(LOCALAPPDATA, 'Claude-Data')
  return {
    stores: [path.join(APPDATA, 'Claude'), path.join(LOCALAPPDATA, 'Claude'), ...list(profiles).map(d => path.join(profiles, d.name)), path.join(mac, 'Application Support', 'Claude'), path.join(home, '.config', 'Claude')]
      .map(d => path.join(d, 'claude-code-sessions')).filter(d => fs.existsSync(d)),
    logs: [path.join(LOCALAPPDATA, 'Claude', 'logs'), path.join(APPDATA, 'Claude', 'logs'), path.join(mac, 'Logs', 'Claude'), path.join(home, '.config', 'Claude', 'logs')]
      .map(d => path.join(d, 'main.log')).filter(f => fs.existsSync(f)),
  }
}

export function scan({ root, stores, cut, hours }) {
  const files = new Map()
  for (const p of list(root)) {
    if (!p.isDirectory()) continue
    for (const f of list(path.join(root, p.name))) {
      if (!f.name.endsWith('.jsonl')) continue
      const id = f.name.slice(0, -'.jsonl'.length)
      files.set(id, [...files.get(id) ?? [], path.join(root, p.name, f.name)])
    }
  }
  const from = cut - hours * 60 * MIN
  const fresh = id => (files.get(id) ?? []).filter(f => mtime(f) >= from)
  const records = new Map(), app = [], owned = new Set()
  for (const store of stores) for (const a of list(store)) for (const b of list(path.join(store, a.name))) {
    for (const f of list(path.join(store, a.name, b.name))) {
      if (!/^local_.*\.json$/.test(f.name)) continue
      const r = json(path.join(store, a.name, b.name, f.name))
      if (!r) continue
      const ids = [r.cliSessionId, ...r.priorCliSessionIds ?? []].filter(Boolean)
      ids.forEach(id => owned.add(id))
      if (r.isArchived) continue
      // A session moved between folders can have a record in each.
      const seen = records.get(r.sessionId)
      records.set(r.sessionId, { title: r.title ?? seen?.title, ids: new Set([...seen?.ids ?? [], ...ids]) })
    }
  }
  for (const [address, { title, ids }] of records) {
    const s = inspect([...ids].flatMap(fresh), cut)
    if (s && s.at >= from) app.push({ ...s, title, address })
  }
  const other = []
  for (const id of files.keys()) {
    if (owned.has(id)) continue
    const s = inspect(fresh(id), cut)
    if (s && cut - s.at <= RECENT && s.entrypoint !== 'claude-desktop') other.push(s)
  }
  const open = s => s.cut || s.agents.length || s.runs.length || s.background.length
  const byTime = (a, b) => b.at - a.at
  return { interrupted: app.filter(open).sort(byTime), quiet: app.filter(s => !open(s)).sort(byTime), outside: other.filter(open).sort(byTime) }
}

const gitState = cwd => {
  try {
    const out = execFileSync('git', ['--no-optional-locks', '-C', cwd, 'status', '--porcelain'], { encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'ignore'] })
    return `${out.split('\n').filter(Boolean).length} uncommitted`
  } catch { return 'no git state' }
}
const call = u => `${u.name} "${clip(u.input.description ?? u.input.command ?? u.input.file_path ?? u.input.title ?? u.input.message, 110)}" (${stamp(u.at).slice(11)})`

function show(s, n) {
  const out = [`${n}. ${s.title ?? '(terminal)'}  ${s.address ?? s.id}`]
  out.push(`   ${s.cut ? 'cut mid-turn' : 'turn finished, still waiting'}, last entry ${stamp(s.at)}; ${s.wokenAt < Infinity ? `working again since ${stamp(s.wokenAt).slice(11)}` : 'not woken'}`)
  out.push(`   folder ${s.cwd} (${fs.existsSync(s.cwd ?? '') ? gitState(s.cwd) : 'MISSING'})`)
  for (const u of s.unanswered) out.push(`   no result: ${call(u)}`)
  for (const a of s.agents) {
    const state = !a.wokenAt ? 'dead' : a.now.handed || a.now.done ? 'finished since' : `running again, last entry ${stamp(a.now.at).slice(11)}`
    out.push(`   agent ${a.id} "${clip(a.what, 60)}": ${state}`)
  }
  for (const r of s.runs) out.push(`   workflow ${r.id}: ${r.saved} of ${r.started} results saved${r.open.length ? `; open: ${clip(r.open.join(', '), 160)}` : ''}`, `     script ${r.script ?? 'unknown'}`)
  for (const u of s.background) out.push(`   background, no end seen: ${call(u)}`)
  out.push(`   last words: ${clip(s.words, 200)}`)
  return out.join('\n')
}

function main(argv) {
  const opt = name => { const i = argv.indexOf(`--${name}`); return i < 0 ? undefined : argv[i + 1] }
  const found = appPaths()
  const log = opt('log') ?? found.logs[0]
  const old = log && log.replace(/main\.log$/, 'main1.log')
  const r = log ? restart((old !== log ? `${read(old)}\n` : '') + read(log)) : undefined
  const cut = opt('at') ? Date.parse(opt('at').replace(' ', 'T')) : r?.at
  if (!cut) return console.error('No restart found in the app log. Pass --at "YYYY-MM-DD HH:MM", the time the app came back.'), 1
  const stores = opt('store') ? [opt('store')] : found.stores
  const { interrupted, quiet, outside } = scan({ root: opt('root') ?? path.join(os.homedir(), '.claude', 'projects'), stores, cut, hours: Number(opt('hours') ?? 3) })
  console.log(`App came back at ${stamp(cut)}.${!opt('at') && r ? ` Last line of the old instance: ${r.last}. Memory of the app and its children: ${r.tree ?? 'unknown'}.` : ''}`)
  console.log(`Free memory now: ${(os.freemem() / 2 ** 30).toFixed(1)} of ${(os.totalmem() / 2 ** 30).toFixed(1)} GB.`)
  if (!stores.length) console.log('No session store of the desktop app found: app sessions are listed as terminal ones or missing.')
  const agents = [...interrupted, ...outside].reduce((n, s) => n + s.agents.length + s.runs.reduce((m, w) => m + w.open.length, 0), 0)
  console.log(`\nINTERRUPTED: ${interrupted.length} app sessions, ${outside.length} outside the app, ${agents} agents`)
  interrupted.forEach((s, i) => console.log(show(s, i + 1)))
  if (outside.length) console.log('\nOUTSIDE THE APP (terminal or test runs)')
  outside.forEach((s, i) => console.log(show(s, i + 1)))
  console.log(`\nNOTHING OPEN: ${quiet.length}. Read the last words: one may be waiting for a terminal worker or another session.`)
  for (const s of quiet) console.log(`- ${s.title}  ${s.address}: ${clip(s.words, 140)}`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2))

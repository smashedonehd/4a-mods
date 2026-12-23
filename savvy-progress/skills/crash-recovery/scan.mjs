#!/usr/bin/env node
// Read-only: which sessions and agents a crash of the Claude desktop app cut off, and how to wake each.
// Run: node scan.mjs [--at "YYYY-MM-DD HH:MM[:SS]"] [--hours 3] [--root <projects>] [--store <app sessions>] [--log <main.log>]
// Entries are placed before or after the restart by their own timestamp; file times change with every copy.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { pathToFileURL } from 'node:url'

const MIN = 60_000
// An agent silent for longer than this before the crash was most likely stopped earlier, not killed by it.
const RECENT = 45 * MIN

const read = file => { try { return fs.readFileSync(file, 'utf8') } catch { return '' } }
// Line by line: transcripts reach hundreds of MB, and the machine may have just run out of memory.
function* linesOf(file) {
  let fd
  try { fd = fs.openSync(file, 'r') } catch { return }
  try {
    const buf = Buffer.alloc(1 << 20), utf8 = new StringDecoder('utf8')
    let parts = []
    for (let n; (n = fs.readSync(fd, buf)) > 0;) {
      const lines = utf8.write(buf.subarray(0, n)).split('\n')
      parts.push(lines.shift())
      if (!lines.length) continue
      yield parts.join('')
      parts = [lines.pop()]
      yield* lines
    }
    yield parts.join('')
  } finally { fs.closeSync(fd) }
}
const list = dir => { try { return fs.readdirSync(dir, { withFileTypes: true }) } catch { return [] } }
const json = file => { try { return JSON.parse(read(file)) } catch { return undefined } }
const mtime = file => { try { return fs.statSync(file).mtimeMs } catch { return 0 } }
const subagents = file => path.join(file.slice(0, -'.jsonl'.length), 'subagents')
const textOf = c => Array.isArray(c) ? c.map(b => b?.text ?? '').join('\n') : typeof c === 'string' ? c : ''
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t }
const stamp = t => new Date(t).toLocaleString('sv') // Swedish writes local time as YYYY-MM-DD HH:MM:SS

/** The state of one transcript at the restart (`before`), where its old process stopped (`stopped`) and at its end (`now`). */
function transcript(file, cut) {
  const s = { done: true, handed: false, at: 0, words: '', uses: new Map(), answered: new Set(), told: new Map(), launched: new Map() }
  const copy = () => ({ ...s, answered: new Set(s.answered), told: new Map(s.told), uses: new Map(s.uses), launched: new Map(s.launched) })
  let before, stopped, wokenAt = 0, cwd, entrypoint
  for (const line of linesOf(file)) {
    if (!/"type":"(?:user|assistant|queue-operation)"/.test(line)) continue
    let e
    try { e = JSON.parse(line) } catch { continue }
    if (!['user', 'assistant', 'queue-operation'].includes(e.type)) continue
    const at = Date.parse(e.timestamp) || s.at
    const c = e.message?.content
    const blocks = Array.isArray(c) ? c.filter(Boolean) : []
    const results = blocks.filter(b => b.type === 'tool_result')
    // The app itself writes a synthetic line when it reopens a session; that is not Claude working. The calls of code mode are.
    const synthetic = e.message?.model === '<synthetic>' && !blocks.some(b => b.type === 'tool_use')
    // A meta entry without an origin is a note Claude Code makes at any step. With one it is a request: a message from
    // another session or from the parent of an agent, a notice.
    const aside = e.isMeta && !e.origin
    if (at > cut) {
      before ??= copy()
      // The old process can outlive the app and write on for a while. A new one starts with a line of the app, a prompt,
      // or a result that says the call was interrupted.
      if (synthetic || (e.type === 'user' && ((!results.length && !aside) || results.some(b => textOf(b.content).startsWith('[Tool call interrupted'))))) stopped ??= copy()
      if (stopped && e.type === 'assistant' && !synthetic) wokenAt ||= at
    }
    // Only the text: a notice quoted in the result of a call is not one.
    const notice = e.type === 'assistant' ? '' : textOf(e.type === 'user' ? c : e.content)
    // An event of a monitor is not its end.
    if (notice.includes('<task-notification>') && (!notice.includes('<event>') || notice.includes('[Monitor expired'))) {
      // The id is copied: a piece of the text would keep all of it in memory.
      for (const [, id] of notice.matchAll(/<(?:task-id|tool-use-id)>([\w-]+)/g)) s.told.set(Buffer.from(id).toString(), at)
    }
    if (e.type === 'queue-operation') continue
    cwd = (at <= cut && e.cwd) || cwd || e.cwd
    entrypoint = e.entrypoint ?? entrypoint
    if (e.type === 'assistant') {
      s.at = at
      const calls = blocks.filter(b => b.type === 'tool_use')
      for (const b of calls) s.uses.set(b.id, { name: b.name, input: b.input ?? {}, at })
      const text = textOf(blocks.filter(b => b.type === 'text'))
      if (text.trim() && !synthetic) s.words = text
      s.done = !calls.length && !!text && ['end_turn', 'stop_sequence', 'max_tokens'].includes(e.message?.stop_reason)
      // Work after a handback means the agent was sent on, so the handback no longer counts.
      s.handed = calls.some(b => b.name === 'SubagentHandback')
      continue
    }
    if (results.length) {
      s.at = at
      s.done = false
      for (const b of results) {
        s.answered.add(b.tool_use_id)
        const use = s.uses.get(b.tool_use_id)
        const out = textOf(b.content)
        if (use?.name === 'TaskStop') s.told.set(use.input.task_id ?? '', at)
        if (['Bash', 'PowerShell', 'Monitor'].includes(use?.name)) {
          // A session has the launch in fields, and its text can be missing or only quote one. Most agents have just the text.
          const { backgroundTaskId, taskId, backgroundOutputPath } = e.toolUseResult ?? {}
          const task = backgroundTaskId ?? taskId ?? (e.isSidechain ? out.match(/(?:in background with ID: |to the background \(ID: |backgrounded by user with ID: |^Monitor started \(task )([\w-]+)/)?.[1] : undefined)
          if (task) Object.assign(use, { task, output: backgroundOutputPath ?? out.match(/written to: (.+?\.output)\b/)?.[1] ?? '' })
        }
        if (use?.name !== 'Workflow') continue
        const run = out.match(/Run ID: (wf_[\w-]+)/)?.[1]
        if (run) s.launched.set(run, { use: b.tool_use_id, task: out.match(/Task ID: ([\w-]+)/)?.[1], at, script: out.match(/Script file: (.+?\.js)\b/)?.[1] })
      }
      continue
    }
    const said = textOf(c).replace(/<system-reminder[\s\S]*?<\/system-reminder[^>]*>/g, '').trim()
    if (aside || e.isCompactSummary || !said || /^<(?:command-|local-command)/.test(said)) continue
    s.at = at
    s.done = said.startsWith('[Request interrupted')
    s.handed = false
  }
  return { file, id: path.basename(file, '.jsonl'), cwd, entrypoint, wokenAt, before: before ?? copy(), stopped: stopped ?? copy(), now: s }
}

/** When a process that outlived the restart wrote last. */
const wroteOn = (s, cut) => s.at > cut && s.at

/** Calls whose result never came: they may or may not have happened. */
const unanswered = s => s.done ? [] : [...s.uses].filter(([id]) => !s.answered.has(id)).map(([, u]) => u)

/** Background commands without an end, from the calls of a transcript. */
const commands = (uses, told, died) => [...uses].filter(([id, u]) => {
  if (!u.task || told.has(id) || told.has(u.task)) return false
  // The output file says how a command ended, also when no notice reached the chat. The app marks the ones
  // the crash cut off as killed too, but only when it comes back.
  const end = read(u.output).match(/\[(exited with code -?\d+|killed)\]\s*$/)?.[1]
  return !end || (end === 'killed' && mtime(u.output) >= died - MIN)
}).map(([, u]) => u)

/** Unfinished agents of a session: one row per agent id, however many copies a clear left behind. */
function deadAgents(files, told, cut, died) {
  const byId = new Map()
  for (const file of files) {
    const dir = subagents(file)
    for (const f of list(dir)) {
      const id = f.name.match(/^agent-([\w-]+)\.jsonl$/)?.[1]
      const agentFile = path.join(dir, f.name)
      if (!id || mtime(agentFile) < died - RECENT) continue
      const t = transcript(agentFile, cut)
      const a = byId.get(id) ?? { ...t, what: '' }
      for (const when of ['before', 'stopped', 'now']) if (t[when].at > a[when].at) a[when] = t[when]
      a.wokenAt ||= t.wokenAt
      a.what = json(path.join(dir, `agent-${id}.meta.json`))?.description ?? a.what
      byId.set(id, a)
    }
  }
  const out = []
  for (const [id, { before: b, stopped, now, wokenAt, what }] of byId) {
    if (!b.at || b.handed || died - b.at > RECENT || told.get(id) >= b.at) continue
    const background = commands(b.uses, new Map([...told, ...b.told]), died)
    // One that ended its turn without a handback may wait for its own command.
    if (b.done && !background.length) continue
    out.push({ id, what, wroteOn: wroteOn(stopped, cut), again: wokenAt && now.at, finished: now.handed || now.done, unanswered: unanswered(stopped), background })
  }
  return out
}

/** Workflow runs whose end was never announced: saved results against started agents, from the run's journal. */
function deadRuns(ts, told, toldSince, cut, died) {
  // The last launch counts, and it can be in another transcript, after a clear. Its end is told under the id of the call or of the task.
  const lastLaunch = (id, when) => ts.map(t => t[when].launched.get(id)).filter(Boolean).reduce((a, b) => b.at > a.at ? b : a)
  const ended = (r, by) => by.get(r.use) >= r.at || by.get(r.task) >= r.at
  const out = []
  for (const id of new Set(ts.flatMap(t => [...t.before.launched.keys()]))) {
    const r = lastLaunch(id, 'before')
    if (ended(r, told)) continue
    const dirs = ts.map(t => path.join(subagents(t.file), 'workflows', id)).filter(d => fs.existsSync(d))
    const started = new Map(), saved = new Set()
    let last = 0, again = 0
    for (const d of dirs) {
      for (const line of read(path.join(d, 'journal.jsonl')).split('\n')) {
        let e
        try { e = JSON.parse(line) } catch { continue }
        if (e.type === 'started') started.set(e.key, e.label ?? e.agentId)
        if (e.type === 'result') saved.add(e.key)
      }
      for (const f of list(d)) {
        if (!/^agent-[\w-]+\.jsonl$/.test(f.name)) continue
        const t = transcript(path.join(d, f.name), cut)
        last = Math.max(last, t.before.at)
        again = Math.max(again, t.now.at)
      }
    }
    if (died - (last || r.at) > RECENT) continue
    const launch = lastLaunch(id, 'now')
    // Only a new launch resumes a run: the old process can start the next agent after the restart. With every result saved, a resumed run starts none.
    again = launch.at > cut ? Math.max(again, launch.at) : 0
    out.push({ id, script: r.script, again, finished: ended(launch, toldSince), saved: saved.size, started: started.size, open: [...started].filter(([k]) => !saved.has(k)).map(([, l]) => l) })
  }
  return out
}

/** Everything the crash left open in one session, given all of its transcripts (a clear starts a new one). */
function inspect(files, cut, died) {
  const ts = files.map(f => transcript(f, cut))
  if (!ts.some(t => t.before.at)) return undefined
  const main = ts.reduce((a, b) => b.before.at > a.before.at ? b : a)
  // A notice counts in whichever transcript it landed: a clear moves the chat to a new one.
  const [told, toldSince] = ['before', 'now'].map(when => new Map(ts.flatMap(t => [...t[when].told]).sort((a, b) => a[1] - b[1])))
  const b = main.before
  // From every transcript: a command goes on over a clear.
  const background = commands(new Map(ts.flatMap(t => [...t.before.uses])), told, died)
  return {
    id: main.id, cwd: main.cwd, entrypoint: main.entrypoint, at: b.at, words: b.words, cut: !b.done, unanswered: unanswered(main.stopped), background, wroteOn: wroteOn(main.stopped, cut),
    agents: deadAgents(files, told, cut, died), runs: deadRuns(ts, told, toldSince, cut, died), wokenAt: Math.min(...ts.map(t => t.wokenAt || Infinity)),
  }
}

/** The app's last start in its log (or the one near `at`) and when the old instance wrote its last line. */
export function restart(logText, at) {
  // A power loss leaves NUL bytes in front of the next line.
  const lines = logText.replaceAll('\0', '').split('\n').filter(l => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d /.test(l))
  const time = l => Date.parse(l.slice(0, 19).replace(' ', 'T'))
  const starts = lines.filter(l => l.includes('Starting app'))
  // A time given by hand is rarely exact, and one a few minutes late would take the new instance for the old one.
  const off = l => Math.abs(time(l) - at)
  const start = at ? starts.filter(l => off(l) <= 10 * MIN).sort((a, b) => off(a) - off(b))[0] : starts.at(-1)
  const cut = start ? time(start) : at
  if (!cut) return undefined
  const old = start ? lines.slice(0, lines.lastIndexOf(start)) : lines.filter(l => time(l) < cut)
  const mem = old.findLast(l => l.includes('[process-memory]') && l.includes('trigger=interval'))
  return { at: cut, died: old.length ? time(old.at(-1)) : undefined, tree: mem && `${mem.match(/tree_rss_sum=(\d+)MB/)?.[1]} MB at ${mem.slice(11, 19)}` }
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

export function scan({ root, stores, cut, died = cut, hours }) {
  const files = new Map()
  for (const p of list(root)) {
    if (!p.isDirectory()) continue
    for (const f of list(path.join(root, p.name))) {
      if (!f.name.endsWith('.jsonl')) continue
      const id = path.basename(f.name, '.jsonl')
      files.set(id, [...files.get(id) ?? [], path.join(root, p.name, f.name)])
    }
  }
  const from = died - hours * 60 * MIN
  // A chat silent for hours still counts when an agent of it was writing.
  const agentsWrote = file => {
    const dir = subagents(file)
    try { return fs.readdirSync(dir, { recursive: true }).some(f => mtime(path.join(dir, f)) >= died - RECENT) } catch { return false }
  }
  const fresh = id => (files.get(id) ?? []).filter(f => mtime(f) >= from || agentsWrote(f))
  const alive = (s, since) => s && (s.at >= since || s.agents.length || s.runs.length)
  const records = new Map(), app = [], owned = new Set(), unreadable = []
  for (const store of stores) for (const a of list(store)) for (const b of list(path.join(store, a.name))) {
    for (const f of list(path.join(store, a.name, b.name))) {
      if (!/^local_.*\.json$/.test(f.name)) continue
      const file = path.join(store, a.name, b.name, f.name)
      const r = json(file)
      if (!r) { unreadable.push(file); continue }
      const ids = [r.cliSessionId, ...r.priorCliSessionIds ?? []].filter(Boolean)
      ids.forEach(id => owned.add(id))
      if (r.isArchived) continue
      // A session moved between folders can have a record in each.
      const seen = records.get(r.sessionId)
      records.set(r.sessionId, { title: r.title ?? seen?.title, ids: new Set([...seen?.ids ?? [], ...ids]) })
    }
  }
  for (const [address, { title, ids }] of records) {
    const s = inspect([...ids].flatMap(fresh), cut, died)
    if (alive(s, from)) app.push({ ...s, title, address })
  }
  const other = []
  for (const id of files.keys()) {
    if (owned.has(id)) continue
    const s = inspect(fresh(id), cut, died)
    if (alive(s, died - RECENT) && (s.entrypoint !== 'claude-desktop' || !stores.length)) other.push(s)
  }
  const open = s => s.cut || s.agents.length || s.runs.length || s.background.length
  const byTime = (a, b) => b.at - a.at
  return { interrupted: app.filter(open).sort(byTime), quiet: app.filter(s => !open(s)).sort(byTime), outside: other.filter(open).sort(byTime), unreadable }
}

// fsmonitor off: the setting can name a program, and status would run it.
const gitState = cwd => {
  try {
    const out = execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', cwd, 'status', '--porcelain'], { encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'ignore'] })
    return `${out.split('\n').filter(Boolean).length} uncommitted`
  } catch { return 'no git state' }
}
const call = u => `${u.name} "${clip(u.input.description ?? u.input.command ?? u.input.file_path ?? u.input.title ?? u.input.message ?? Object.values(u.input).find(v => typeof v === 'string'), 110)}" (${stamp(u.at).slice(11)})`

const folders = new Map() // sessions often share a folder, and each status is a process
function show(s, n) {
  const until = x => x.wroteOn ? `, wrote until ${stamp(x.wroteOn).slice(11)}` : ''
  const out = [`${n}. ${s.title ?? (s.entrypoint === 'claude-desktop' ? '(desktop app)' : '(terminal)')}  ${s.address ?? s.id}`]
  out.push(`   ${s.cut ? 'cut mid-turn' : 'turn finished, still waiting'}, last entry ${stamp(s.at)}; ${s.wokenAt < Infinity ? `working again since ${stamp(s.wokenAt).slice(11)}` : `not woken${until(s)}`}`)
  if (!folders.has(s.cwd)) folders.set(s.cwd, fs.existsSync(s.cwd ?? '') ? gitState(s.cwd) : 'MISSING')
  out.push(`   folder ${s.cwd} (${folders.get(s.cwd)})`)
  for (const u of s.unanswered) out.push(`   no result: ${call(u)}`)
  const state = x => !x.again ? `dead${until(x)}` : x.finished ? 'finished since' : `running again, last entry ${stamp(x.again).slice(11)}`
  for (const a of s.agents) {
    out.push(`   agent ${a.id} "${clip(a.what, 60)}": ${state(a)}`)
    for (const u of a.unanswered) out.push(`     no result: ${call(u)}`)
    for (const u of a.background) out.push(`     background, no end seen: ${call(u)}`)
  }
  for (const r of s.runs) {
    out.push(`   workflow ${r.id}: ${state(r)}`)
    if (!r.again || !r.finished) out.push(`     ${r.saved} of ${r.started} results saved${r.open.length ? `; open: ${clip(r.open.join(', '), 160)}` : ''}`, `     script ${r.script ?? 'unknown'}`)
  }
  for (const u of s.background) out.push(`   background, no end seen: ${call(u)}`)
  out.push(`   last words: ${clip(s.words, 200)}`)
  return out.join('\n')
}

function main(argv) {
  const opt = name => { const i = argv.indexOf(`--${name}`); return i < 0 ? undefined : argv[i + 1] ?? '' }
  const when = opt('at')
  const at = when === undefined ? when : /\d:\d\d/.test(when) ? Date.parse(when.replace(' ', 'T')) : NaN
  if (Number.isNaN(at)) return console.error('--at needs a date and a time: "YYYY-MM-DD HH:MM".'), 1
  const hours = Number(opt('hours') ?? 3)
  if (!(hours > 0)) return console.error('--hours needs a number, such as 6.'), 1
  const found = appPaths()
  const log = opt('log') ?? found.logs[0]
  const old = log?.replace(/main\.log$/, 'main1.log')
  const r = restart([old !== log && old, log].filter(Boolean).map(read).join('\n'), at)
  if (!r) return console.error('No restart found in the app log. Pass --at "YYYY-MM-DD HH:MM", the time the app came back; without a log, the time of the crash.'), 1
  const { at: cut, died, tree } = r
  const stores = opt('store') ? [opt('store')].filter(d => fs.existsSync(d)) : found.stores
  const { interrupted, quiet, outside, unreadable } = scan({ root: opt('root') ?? path.join(os.homedir(), '.claude', 'projects'), stores, cut, died, hours })
  console.log(`App came back at ${stamp(cut)}.${died ? ` Last line of the old instance: ${stamp(died)}. Memory of the app and its children: ${tree ?? 'unknown'}.` : ' No log of the old instance: the crash is taken to be at the same time.'}`)
  console.log(`Free memory now: ${(os.freemem() / 2 ** 30).toFixed(1)} of ${(os.totalmem() / 2 ** 30).toFixed(1)} GB.`)
  if (!stores.length) console.log('No session store of the desktop app found: app sessions are listed under OUTSIDE THE APP, without titles.')
  if (unreadable.length) console.log(`Unreadable session records, their sessions are not listed: ${unreadable.join(', ')}`)
  const agents = [...interrupted, ...outside].flatMap(s => [...s.agents, ...s.runs.flatMap(w => w.open)]).length
  console.log(`\nINTERRUPTED: ${interrupted.length} app sessions, ${outside.length} outside the app, ${agents} agents`)
  interrupted.forEach((s, i) => console.log(show(s, i + 1)))
  if (outside.length) console.log('\nOUTSIDE THE APP (terminal or test runs)')
  outside.forEach((s, i) => console.log(show(s, i + 1)))
  console.log(`\nNOTHING OPEN: ${quiet.length}. Read the last words: one may be waiting for a terminal worker or another session.`)
  for (const s of quiet) console.log(`- ${s.title}  ${s.address}: ${clip(s.words, 140)}`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2))

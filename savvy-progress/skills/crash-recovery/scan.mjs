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
// Whatever was silent for longer than this before the crash may have ended earlier: it is listed last, with a mark.
const SILENT = 45 * MIN
const DAY = 24 * 60 * MIN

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
// Only the end: the output of a command has no limit.
const tail = file => {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const { size } = fs.fstatSync(fd), buf = Buffer.alloc(Math.min(size, 200))
    fs.readSync(fd, buf, 0, buf.length, size - buf.length)
    return buf.toString()
  } catch { return '' } finally { if (fd !== undefined) fs.closeSync(fd) }
}
const list = dir => { try { return fs.readdirSync(dir, { withFileTypes: true }) } catch { return [] } }
const json = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return undefined } }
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
const commands = (uses, told, died, from) => [...uses].filter(([id, u]) => {
  if (!u.task || u.at < from || told.has(id) || told.has(u.task)) return false
  // The output file says how a command ended, also when no notice reached the chat. The app marks the ones
  // the crash cut off as killed too, but only when it comes back.
  const end = tail(u.output).match(/\[(exited with code -?\d+|killed)\]\s*$/)?.[1]
  return !end || (end === 'killed' && mtime(u.output) >= died - MIN)
}).map(([, u]) => u)

/** Unfinished agents of a session, one row per agent id, however many copies a clear left behind, and when any of its agents was last heard. */
function deadAgents(files, told, cut, died, from) {
  const byId = new Map()
  for (const file of files) {
    const dir = subagents(file)
    for (const f of list(dir)) {
      const id = f.name.match(/^agent-([\w-]+)\.jsonl$/)?.[1]
      const agentFile = path.join(dir, f.name)
      if (!id || mtime(agentFile) < from) continue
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
    if (b.handed || b.at < from || told.get(id) >= b.at) continue
    const background = commands(b.uses, new Map([...told, ...b.told]), died, from)
    // One that ended its turn without a handback may wait for its own command.
    if (b.done && !background.length) continue
    out.push({ id, what, at: b.at, silent: died - b.at > SILENT, wroteOn: wroteOn(stopped, cut), again: wokenAt && now.at, finished: now.handed || now.done, unanswered: unanswered(stopped), background })
  }
  return { agents: out, heard: Math.max(0, ...[...byId.values()].map(a => a.before.at)) }
}

/** Workflow runs whose end was never announced: saved results against started agents, from the run's journal. */
function deadRuns(ts, told, toldSince, cut, died, from) {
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
      for (const line of linesOf(path.join(d, 'journal.jsonl'))) {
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
    last ||= r.at
    if (last < from) continue
    const launch = lastLaunch(id, 'now')
    // Only a new launch resumes a run: the old process can start the next agent after the restart. With every result saved, a resumed run starts none.
    again = launch.at > cut ? Math.max(again, launch.at) : 0
    out.push({ id, script: r.script, at: last, silent: died - last > SILENT, again, finished: ended(launch, toldSince), saved: saved.size, started: started.size, open: [...started].filter(([k]) => !saved.has(k)).map(([, l]) => l) })
  }
  return out
}

/** Everything the crash left open in one session, given all of its transcripts (a clear starts a new one). What was silent since before `from` ended earlier. */
function inspect(files, cut, died, from) {
  const ts = files.map(f => transcript(f, cut))
  if (!ts.some(t => t.before.at)) return undefined
  const main = ts.reduce((a, b) => b.before.at > a.before.at ? b : a)
  // A notice counts in whichever transcript it landed: a clear moves the chat to a new one.
  const [told, toldSince] = ['before', 'now'].map(when => new Map(ts.flatMap(t => [...t[when].told]).sort((a, b) => a[1] - b[1])))
  const b = main.before
  // From every transcript: a command goes on over a clear.
  const background = commands(new Map(ts.flatMap(t => [...t.before.uses])), told, died, from)
  return {
    id: main.id, file: main.file, cwd: main.cwd, entrypoint: main.entrypoint, at: b.at, words: b.words, cut: !b.done && b.at >= from, silent: died - b.at > SILENT, unanswered: unanswered(main.stopped), background, wroteOn: wroteOn(main.stopped, cut),
    ...deadAgents(files, told, cut, died, from), runs: deadRuns(ts, told, toldSince, cut, died, from), workers: [], wokenAt: Math.min(...ts.map(t => t.wokenAt || Infinity)),
  }
}

/** The app's last start in its log (or the one near `at`), and of the instance before it: its start, its last line and the sessions it stopped itself. */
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
  const died = old.length ? time(old.at(-1)) : undefined
  // The old instance started everything that ran in the app at the crash, so its start is how far back to look. A terminal of the user can be older.
  const first = old.findLastIndex(l => l.includes('Starting app'))
  const since = first < 0 ? Math.min(old.length ? time(old[0]) : cut, (died ?? cut) - DAY) : time(old[first])
  // Two crashes in a row: what the first one cut off was open before that start.
  const last = first > 0 ? time(old[first - 1]) : undefined
  const crashed = last && !old.slice(0, first).some(l => time(l) > last - MIN && /quitting|on quit/.test(l)) ? last : undefined
  // It ends the process of a session that is idle, archived or rewound, and all that ran in it. Quitting ends every one, and that is an outage too.
  // The tabs of its terminal that Claude typed a command into, and when each was closed, too.
  const asked = new Set(), ended = new Map(), tabs = []
  for (const l of old.slice(Math.max(first, 0))) {
    if (l.includes('active session(s) on quit')) break
    const stop = l.match(/(?:Pausing|Stopping) session (local_[\w-]+)/)?.[1]
    if (stop) asked.add(stop)
    // Archiving mostly ends the process without such a line.
    const shelf = l.match(/Archived session (local_[\w-]+)/)?.[1]
    if (shelf) { asked.add(shelf); ended.set(shelf, time(l) + 1000) }
    // Back in use: an end from here on is its own.
    asked.delete(l.match(/Unarchived session (local_[\w-]+)/)?.[1])
    const gone = l.match(/Session (local_[\w-]+) query iterator completed/)?.[1]
    if (gone && asked.delete(gone)) ended.set(gone, time(l) + 1000) // the log has whole seconds
    const [, typed, exited] = l.match(/typing into (local_\S+): |Shell PTY for session (local_\S+) exited/) ?? []
    if (typed) tabs.push({ tab: typed, at: time(l) })
    if (exited) for (const x of tabs) if (x.tab === exited) x.closed ??= time(l) + 1000
  }
  return { at: cut, died, since, crashed, exact: first >= 0, ended, tabs, tree: mem && `${mem.match(/tree_rss_sum=(\d+)MB/)?.[1]} MB at ${mem.slice(11, 19)}` }
}

/** A file of the app's log, with only the lines restart() looks for and the ones around each start: all the files together have 50 MB. */
function logOf(file) {
  const out = []
  let last
  for (const l of linesOf(file)) {
    if (!/^\0*\d{4}-\d\d-\d\d \d\d:\d\d:\d\d /.test(l)) continue
    const start = l.includes('Starting app')
    if (start && last) out.push(last)
    last = l
    if (start || !out.length || /trigger=interval|(?:Pausing|Stopping|Archived|Unarchived) session|iterator completed|quit|typing into|Shell PTY/.test(l)) { out.push(l); last = undefined }
  }
  return [...out, last ?? ''].join('\n')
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

/** From the top of a transcript: `login` when it is a run with a login of its own, which no chat of the app has, when it began, and the session it comes from. */
function origin(file) {
  const o = {}
  for (const line of linesOf(file)) {
    o.began ??= Date.parse(line.match(/"timestamp":"([^"]+)"/)?.[1]) || undefined
    if (line.includes('"type":"assistant"')) break
    if (line.startsWith('{"type":"session-owner"')) o.login = true
    // A fork is a chat of its own, nobody waits for it.
    if (line.startsWith('{"type":"derived-from"')) try { o.from ??= JSON.parse(line).sessions.findLast(s => s.via !== 'fork') } catch {}
  }
  return o
}

export function scan({ root, stores, cut, died = cut, since, ended = new Map(), tabs = [], hours }) {
  // An app that crashed again soon after its start: what the crash before cut off was hardly woken yet.
  since = Math.min(since, died - SILENT)
  const files = new Map()
  for (const p of list(root)) {
    if (!p.isDirectory()) continue
    for (const f of list(path.join(root, p.name))) {
      if (!f.name.endsWith('.jsonl')) continue
      const id = path.basename(f.name, '.jsonl')
      files.set(id, [...files.get(id) ?? [], path.join(root, p.name, f.name)])
    }
  }
  const from = died - hours * 60 * MIN, back = Math.min(since, from)
  // A silent chat still counts when an agent of it was writing.
  const agentsWrote = file => {
    const dir = subagents(file)
    try { return fs.readdirSync(dir, { recursive: true }).some(f => mtime(path.join(dir, f)) >= since) } catch { return false }
  }
  const all = id => files.get(id) ?? []
  const fresh = id => all(id).filter(f => mtime(f) >= back || agentsWrote(f))
  const records = new Map(), shelved = new Map(), app = [], owned = new Map(), unreadable = []
  for (const store of stores) for (const a of list(store)) for (const b of list(path.join(store, a.name))) {
    for (const f of list(path.join(store, a.name, b.name))) {
      if (!/^local_.*\.json$/.test(f.name)) continue
      const file = path.join(store, a.name, b.name, f.name)
      const r = json(file)
      if (!r) { unreadable.push(file); continue }
      const ids = [r.cliSessionId, ...r.priorCliSessionIds ?? []].filter(Boolean)
      ids.forEach(id => owned.set(id, r.sessionId))
      const kept = r.isArchived ? shelved : records
      // A session moved between folders can have a record in each.
      const seen = kept.get(r.sessionId)
      kept.set(r.sessionId, { title: r.title ?? seen?.title, ids: new Set([...seen?.ids ?? [], ...ids]) })
    }
  }
  const open = s => s.cut || s.agents.length || s.runs.length || s.background.length || s.workers.length
  // The session that started the one of this transcript, and when. A clear only gave the same chat a new id: `chat` when that one has a record.
  const starter = (id, seen = new Set()) => {
    const { from, began } = origin(all(id)[0])
    seen.add(id)
    if (seen.has(from?.id)) return { began }
    if (!['clear', 'compact'].includes(from?.via)) return { id: from?.id, via: from?.via, began }
    return owned.has(from.id) ? { chat: owned.get(from.id) } : starter(from.id, seen)
  }
  // The chat of a transcript. The app can go down before it saves the id that a clear gave to a chat.
  const behind = new Set()
  const hostOf = id => {
    const chat = owned.get(id) ?? starter(id).chat
    if (!chat || owned.has(id)) return chat
    owned.set(id, chat)
    behind.add(id)
    for (const kept of [records, shelved]) kept.get(chat)?.ids.add(id)
    return chat
  }
  // Closing a tab of the app's terminal ends the worker that was typed into it. Not known which of two tabs: the last one.
  const closed = ({ id, via, began }) => Math.max(...tabs.filter(x => via === 'launch' && x.tab.split('::')[0] === hostOf(id) && x.at <= began && began - x.at < MIN).map(x => x.closed))
  // Without a record: terminals, `claude -p` workers, test runs. A chat of the app without one was deleted, or its record is lost.
  const other = new Map(), reported = new Set()
  for (const id of [...files.keys()].filter(id => !owned.has(id) && fresh(id).length && !hostOf(id))) {
    const s = inspect(fresh(id), cut, died, since)
    if (!s) continue
    const by = starter(id)
    if (!open(s)) { if (s.at >= from) reported.add(hostOf(by.id)) } else if (!(s.at <= closed(by))) other.set(id, s)
  }
  // A session waits for the workers it started, also when its own turn was finished. The loop comes to the ones it adds as well.
  const workers = new Map(), outside = []
  for (const [id, s] of other) {
    const by = starter(id), up = s.starter = by.id, host = hostOf(up)
    s.login = by.via === 'subprocess' || origin(s.file).login
    s.unrecorded = s.entrypoint === 'claude-desktop' && !s.login && stores.length > 0
    const above = host || !files.has(up) ? undefined : other.get(up) ?? inspect(all(up), cut, died, since)
    if (above) { other.set(up, above); above.workers.push(s) }
    else if (records.has(host)) workers.set(host, [...workers.get(host) ?? [], s])
    else outside.push(s)
  }
  const beganAt = address => Math.max(since, ended.get(address) ?? 0)
  let untouched = 0
  for (const [address, { title, ids }] of records) {
    const mine = workers.get(address) ?? [], its = [...ids].flatMap(fresh)
    const s = inspect(its, cut, died, beganAt(address)) ?? (mine.length || reported.has(address) ? inspect([...ids].flatMap(all), cut, died, beganAt(address)) : undefined)
    // The report of an agent or worker that ended just before the crash may never have reached its silent chat.
    if (s) app.push({ ...s, title, address, workers: mine, behind: behind.has(s.id), recent: s.at >= from || s.heard >= from || reported.has(address) })
    else outside.push(...mine)
    if (!s && !its.length && [...ids].some(id => files.has(id))) untouched++
  }
  const archived = [...shelved].filter(([address, { ids }]) => {
    const s = !records.has(address) && inspect([...ids].flatMap(fresh), cut, died, beganAt(address))
    return s && open(s)
  }).map(([address, { title }]) => ({ title, address }))
  // The ones that certainly were at work come first.
  const sure = s => s.background.length || [s.cut ? s : { silent: true }, ...s.agents, ...s.runs].some(x => !x.silent) || s.workers.some(sure)
  const byTime = (a, b) => !sure(a) - !sure(b) || b.at - a.at
  const quiet = app.filter(s => !open(s)).sort((a, b) => b.at - a.at), recent = quiet.filter(s => s.recent)
  return { interrupted: app.filter(open).sort(byTime), quiet: recent, older: quiet.length - recent.length + untouched, outside: outside.sort(byTime), archived, unreadable }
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
function show(s, head) {
  const until = x => x.wroteOn ? `, wrote until ${stamp(x.wroteOn).slice(11)}` : ''
  const unsure = x => x.silent ? `, silent since ${stamp(x.at).slice(5, 16)}, may have ended before the crash` : ''
  const kind = s.entrypoint === 'cli' ? '(terminal)' : s.login || s.entrypoint !== 'claude-desktop' ? '(claude -p)' : '(desktop app)'
  const out = [`${head} ${s.title ?? kind}  ${s.address ?? s.id}`]
  out.push(`   ${s.cut ? `cut mid-turn${unsure(s)}` : 'turn finished, still waiting'}, last entry ${stamp(s.at)}; ${s.wokenAt < Infinity ? `working again since ${stamp(s.wokenAt).slice(11)}` : `not woken${until(s)}`}`)
  if (s.behind) out.push(`   this is transcript ${s.id}, which its record in the app does not have: a message may reach the chat as it was before a clear`)
  if (s.unrecorded) out.push('   no readable record in the app: it may have been deleted')
  if (s.starter && head !== 'worker') out.push(`   started by session ${s.starter}, which is not listed`)
  if (!folders.has(s.cwd)) folders.set(s.cwd, fs.existsSync(s.cwd ?? '') ? gitState(s.cwd) : 'MISSING')
  out.push(`   folder ${s.cwd} (${folders.get(s.cwd)})`)
  for (const u of s.unanswered) out.push(`   no result: ${call(u)}`)
  const state = x => !x.again ? `dead${until(x)}${unsure(x)}` : x.finished ? 'finished since' : `running again, last entry ${stamp(x.again).slice(11)}`
  const clearFirst = (a, b) => a.silent - b.silent
  for (const a of s.agents.sort(clearFirst)) {
    out.push(`   agent ${a.id} "${clip(a.what, 60)}": ${state(a)}`)
    for (const u of a.unanswered) out.push(`     no result: ${call(u)}`)
    for (const u of a.background) out.push(`     background, no end seen: ${call(u)}`)
  }
  for (const r of s.runs.sort(clearFirst)) {
    out.push(`   workflow ${r.id}: ${state(r)}`)
    if (!r.again || !r.finished) out.push(`     ${r.saved} of ${r.started} results saved${r.open.length ? `; open: ${clip(r.open.join(', '), 160)}` : ''}`, `     script ${r.script ?? 'unknown'}`)
  }
  for (const u of s.background) out.push(`   background, no end seen: ${call(u)}`)
  out.push(`   last words: ${clip(s.words, 200)}`)
  for (const w of s.workers) out.push(show(w, 'worker').replace(/^/gm, '   '))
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
  let text = logOf(log), r = restart(text, at)
  // The app cuts its log into files of 10 MB: go back until the start of the old instance is in it.
  for (let n = 1; !r?.exact; n++) {
    const older = log?.replace(/main\.log$/, `main${n}.log`)
    if (!older || older === log || !fs.existsSync(older)) break
    text = `${logOf(older)}\n${text}`
    r = restart(text, at)
  }
  if (!r) return console.error('No restart found in the app log. Pass --at "YYYY-MM-DD HH:MM", the time the app came back; without a log, the time of the crash.'), 1
  const { at: cut, died, since, crashed, exact, ended, tabs, tree } = r
  const stores = opt('store') ? [opt('store')].filter(d => fs.existsSync(d)) : found.stores
  const { interrupted, quiet, older, outside, archived, unreadable } = scan({ root: opt('root') ?? path.join(os.homedir(), '.claude', 'projects'), stores, cut, died, since, ended, tabs, hours })
  console.log(`App came back at ${stamp(cut)}.${died ? ` Last line of the old instance: ${stamp(died)}. Memory of the app and its children: ${tree ?? 'unknown'}.` : ' No log of the old instance: the crash is taken to be at the same time.'}`)
  console.log(exact ? `The old instance started at ${stamp(since)}: everything open since then is listed, terminals outside the app only if they wrote since then.` : `The log does not say when the old instance started: only what wrote since ${stamp(since)} is listed.`)
  if (crashed) console.log(`The instance before that one ended without a quit too, at ${stamp(crashed)}: run this again with --at "${stamp(since)}" for what it cut off.`)
  console.log(`Free memory now: ${(os.freemem() / 2 ** 30).toFixed(1)} of ${(os.totalmem() / 2 ** 30).toFixed(1)} GB.`)
  if (!stores.length) console.log('No session store of the desktop app found: app sessions are listed under OUTSIDE THE APP, without titles.')
  if (unreadable.length) console.log(`Unreadable session records, what was open in their sessions is under OUTSIDE THE APP: ${unreadable.join(', ')}`)
  const withWorkers = s => [s, ...s.workers.flatMap(withWorkers)]
  const lost = [...interrupted, ...outside].flatMap(withWorkers)
  const agents = lost.flatMap(s => [...s.agents, ...s.runs.flatMap(w => w.open)]).length
  console.log(`\nINTERRUPTED: ${interrupted.length} app sessions, ${outside.length} outside the app, ${agents} agents, ${lost.length - interrupted.length - outside.length} workers`)
  interrupted.forEach((s, i) => console.log(show(s, `${i + 1}.`)))
  if (outside.length) console.log('\nOUTSIDE THE APP (terminal or test runs)')
  outside.forEach((s, i) => console.log(show(s, `${i + 1}.`)))
  if (archived.length) console.log(`\nARCHIVED, cut off too, not in the counts: ${archived.map(s => `${s.title}  ${s.address}`).join(', ')}`)
  console.log(`\nNOTHING OPEN: ${quiet.length}${older ? `, and ${older} silent for more than ${hours} hours before the crash (--hours lists them)` : ''}. Read the last words: one may be waiting for a terminal worker or another session.`)
  for (const s of quiet) console.log(`- ${s.title}  ${s.address}${s.behind ? ` (transcript ${s.id}, which its record in the app does not have)` : ''}: ${clip(s.words, 140)}`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2))

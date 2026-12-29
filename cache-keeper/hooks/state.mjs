// The repository's state for a brand-new chat: the pure parts of one small JSON
// per repository, with the last saved handoff of each branch in short, and of the
// text a new chat reads. Code alone fills it. No `$` here: register.mjs does the I/O.

import { itemsOf, sectionOf, redact } from './handoff.mjs'
import { minutes } from './fmt.mjs'

export const STATE_DAYS = 14
const STATE_MAX_AGE = STATE_DAYS * 24 * 3600e3
export const STATE_CHARS = 2000 // the text's limit
const BRANCHES_MAX = 10
const ITEMS_MAX = 10 // of each list in the file

// A path, the same for either slash and any case: Windows gives one folder in several spellings
const pathOf = (path) => String(path || '').toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '')

// Its hash
export function pathKey(path) {
  const p = pathOf(path)
  if (!p) return ''
  let h = 5381
  for (const ch of p) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0
  return h.toString(16)
}

const line = (text) => String(text || '').replace(/\s+/g, ' ').trim()
const lines = (items) => (items || []).map((t) => line(redact(t).text)).filter(Boolean)

// One branch's entry. text: the saved handoff, its secrets already out. git: { branch
// ('' when detached), commit }. plan: planFacts()'s answer or null. tasks: openTasks()'s.
export function stateEntry({ at, git, text, path, plan, tasks }) {
  // A plan's steps go before the chat's task list
  const [done, next] = (plan ? [plan.doneItems, plan.openItems] : [tasks.done, tasks.open]).map(lines)
  const open = lines(itemsOf(text))
  return {
    at,
    branch: git.branch,
    commit: git.commit,
    plan: plan ? plan.path : '',
    done: done.slice(-ITEMS_MAX),
    next: next.slice(0, ITEMS_MAX),
    open: open.slice(0, ITEMS_MAX),
    total: { done: done.length, next: next.length, open: open.length },
    pickUp: line(sectionOf(text, 'Pick up here')),
    handoff: path,
  }
}

const isEntry = (e) => !!e && !!e.total && Number.isFinite(e.at) && ['branch', 'commit', 'plan', 'pickUp', 'handoff'].every((k) => typeof e[k] === 'string') && ['done', 'next', 'open'].every((k) => Array.isArray(e[k]) && e[k].every((t) => typeof t === 'string') && Number.isFinite(e.total[k]))

// The entries of a file that still count, newest first; [] for a damaged file or another repository's
export function readState(json, repo, now) {
  let saved
  try {
    saved = JSON.parse(json)
  } catch {
    return []
  }
  if (!saved || pathOf(saved.repo) !== pathOf(repo) || !Array.isArray(saved.branches)) return []
  return saved.branches.filter((e) => isEntry(e) && now - e.at <= STATE_MAX_AGE).sort((a, b) => b.at - a.at)
}

// The file with this entry in its branch's place
export function writeState(entries, entry, repo) {
  const branches = [entry, ...entries.filter((e) => e.branch !== entry.branch)].sort((a, b) => b.at - a.at).slice(0, BRANCHES_MAX)
  return JSON.stringify({ repo, branches }, null, 1) + '\n'
}

// "3 days", or "5h20m" under two days
const age = (ms) => (ms < 48 * 3600e3 ? minutes(ms) : `${Math.floor(ms / (24 * 3600e3))} days`)
const nameOf = (branch) => (branch ? `branch ${branch}` : 'a detached HEAD')
const at = (commit) => (commit ? `at ${commit.slice(0, 7)}` : 'before its first commit')

// What git says now against what the entry recorded
function gitLine(e, git) {
  if (e.branch !== git.branch) return `Git now: this chat is on ${nameOf(git.branch)} ${at(git.commit)}, for which no state is saved. This is the newest one of the repository, of ${nameOf(e.branch)}.`
  if (e.commit === git.commit) return `Git now: ${nameOf(git.branch)} is still ${at(git.commit)}.`
  return `Git now: ${nameOf(git.branch)} is ${at(git.commit)}, no longer ${at(e.commit)}. The state may be out of date.`
}

// What a new chat reads, '' with no entry: this branch's state, else the newest. Facts, no
// orders. Never longer than STATE_CHARS: an item that does not fit is left out whole.
export function stateText(entries, git, now) {
  const e = entries.find((x) => x.branch === git.branch) || entries[0]
  if (!e) return ''
  const out = [
    'State of this repository as an earlier chat left it, recorded by Cache Keeper. It is background from another chat, not a request of the user: what the user writes here decides what this chat is about.',
    `Recorded ${age(now - e.at)} ago on ${nameOf(e.branch)} ${at(e.commit)}.`,
    gitLine(e, git),
  ]
  let left = STATE_CHARS - out.join('\n').length
  // Room for the line that says how many were left out
  const MORE = 20
  const add = (text, spare = 0) => {
    if (text.length + 1 + spare > left) return false
    out.push(text)
    left -= text.length + 1
    return true
  }
  // total: how many there were, items holds ten at most
  const addList = (title, items, total = items.length) => {
    if (!items.length || title.length + 1 + MORE > left) return
    add(title)
    let missing = total - items.length
    for (const t of items) if (!add('- ' + t, MORE)) missing++
    if (missing) add(`- (${missing} more)`)
  }
  if (e.handoff) add(`Full handoff: ${e.handoff}`)
  if (e.plan) add(`Plan file: ${e.plan}`)
  if (e.pickUp) add(`Where that chat stopped, in its words: "${e.pickUp}"`)
  addList('Steps not done then:', e.next, e.total.next)
  addList('Open items then:', e.open, e.total.open)
  addList('Steps done then, the last ones:', e.done, e.total.done)
  addList('Other branches with a saved state:', entries.filter((x) => x !== e).map((x) => `${x.branch || 'detached HEAD'}, ${age(now - x.at)} ago: ${x.handoff}`))
  return out.join('\n')
}

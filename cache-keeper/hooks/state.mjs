// The repository's state for a brand-new chat: the pure parts of one small JSON
// per repository, with the last saved handoffs of each branch in short, and of the
// text a new chat reads. Code alone fills it. No `$` here: register.mjs does the I/O.

import { sectionOf, redact, LONE_SURROGATE } from './handoff.mjs'
import { mendItems, asksUser, inOrder, startOf, tagOf, isHere as countsHere } from './items.mjs'
import { clip, minutes } from './fmt.mjs'

const STATE_MAX_AGE = 14 * 24 * 3600e3
const STATE_CHARS = 6000 // the text's limit. The host shows a hook's text whole up to 10,000
const BRANCHES_MAX = 10
const CHATS_MAX = 3 // chats of one branch
const ITEMS_MAX = 10 // of each list in the file
const NEXT_MAX = 500 // of the steps not done when no plan file holds them all
const GOAL_MAX = 320 // of what the chat was about, in the text
const PICKUP_MAX = 600 // of "Pick up here" there
const QUOTE_MIN = 80 // of either: with less room for its line's words it is left out
const QUOTES_ROOM = 500 // what longer lines leave both quotes
// The questions to the user in the text: one, and all of them together. The rest by their starts
const ASK_MAX = 500
const ASKS_MAX = 2000
const CLOSED_MAX = 5 // the last closed items the text names
const CLOSED_AGE = 7 * 24 * 3600e3
// What was said in that chat after its handoff: at most, with less than the least not at all
const SAID_MAX = 700
const SAID_MIN = 240
const BRANCH_MAX = 60 // a branch's name in the lines before that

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

const line = (text) => String(text || '').replace(LONE_SURROGATE, '').replace(/\s+/g, ' ').trim()
const lines = (items) => (items || []).map((t) => line(redact(t).text)).filter(Boolean)

// Tools that only look: a chat with no other and a word or two of the user's did no work of its
// own. A short review that only read counts as one too: it stays named beside the work, while a
// question whose answer took a look at a file must not take the place of the work
const LOOKS = ['Read', 'Grep', 'Glob', 'ToolSearch', 'WebSearch', 'WebFetch']
export const isThin = ({ messages, words, from }) => !from.length && words.length <= 2 && messages.every((m) => ((m && m.toolUses) || []).every((u) => u && LOOKS.includes(u.tool)))

// One chat's entry. text: the saved handoff, its secrets already out. git: { branch
// ('' when detached), commit }. plan: planFacts()'s answer or null. tasks: openTasks()'s.
// chat: the chat's id. thin: isThin()'s. running: what was still at work, a line each, and
// reports: the folder of the subagents' transcripts. ran: { model, effort, mode } of the chat.
// readAt: when its messages were read, so the handoff holds nothing said later
export function stateEntry({ at, readAt = at, git, text, path, plan, tasks, chat = '', thin = false, running = [], reports = '', ran = {} }) {
  // A plan's steps go before the chat's task list
  const [done, next] = (plan ? [plan.doneItems, plan.openItems] : [tasks.done, [...tasks.open, tasks.last && `${tasks.last} (begun as the last step, not known to be done)`]]).map(lines)
  return {
    at,
    readAt,
    chat,
    thin,
    branch: git.branch,
    commit: git.commit,
    title: line((/^# Session Handoff:?(.*)$/m.exec(text) || [])[1]),
    goal: line(sectionOf(text, 'Where it started')),
    plan: plan ? plan.path : '',
    done: done.slice(-ITEMS_MAX),
    next: next.slice(0, plan ? ITEMS_MAX : NEXT_MAX),
    total: { done: done.length, next: next.length },
    pickUp: line(sectionOf(text, 'Pick up here')),
    handoff: path,
    running: lines(running),
    reports,
    wentOn: false,
    since: '',
    ran: line([ran.model, ran.effort && `effort ${ran.effort}`, ran.mode && `permission mode ${ran.mode}`].filter(Boolean).join(', ')),
  }
}

const isEntry = (e) => !!e && !!e.total && Number.isFinite(e.at) && ['chat', 'branch', 'commit', 'title', 'goal', 'plan', 'pickUp', 'handoff', 'reports', 'ran'].every((k) => typeof e[k] === 'string') && ['done', 'next', 'running'].every((k) => Array.isArray(e[k]) && e[k].every((t) => typeof t === 'string')) && ['done', 'next'].every((k) => Number.isFinite(e.total[k]))

// What a file holds: { entries } that still count, newest first, { items } for as long as the file is
// there, { old } the entries whose items are still to be made a list of (a file from before it had
// one), and { isDamaged } whether something of it could not be read. json: null for no file
export function readState(json, repo, now) {
  let saved
  try {
    saved = JSON.parse(json)
  } catch {
    saved = null
  }
  const isGood = !!saved && pathOf(saved.repo) === pathOf(repo) && Array.isArray(saved.branches)
  const all = isGood ? saved.branches.filter(isEntry) : []
  const hasItems = isGood && Array.isArray(saved.items)
  const { items, isWhole } = mendItems(hasItems ? saved.items : [])
  const isOld = isGood && saved.items === undefined && all.every((e) => Array.isArray(e.open))
  return {
    entries: all.filter((e) => now - e.at <= STATE_MAX_AGE).sort((a, b) => b.at - a.at),
    items,
    old: hasItems ? [] : all.filter((e) => Array.isArray(e.open) && e.open.length),
    isDamaged: json !== null && !(isGood && isWhole && (hasItems || isOld) && all.length === saved.branches.length),
  }
}

// The entries by branch, the branch of the newest first. In each the chat a new one goes on from
// comes first, the newest that did some work, then the others, newest first
function byBranch(entries) {
  const branches = new Map()
  for (const e of [...entries].sort((a, b) => b.at - a.at)) branches.set(e.branch, [...(branches.get(e.branch) || []), e])
  return [...branches.values()].map((chats) => {
    const main = chats.find((e) => !e.thin) || chats[0]
    return [main, ...chats.filter((e) => e !== main)]
  })
}

const fileOf = ({ entries, items }, repo) => JSON.stringify({ repo, items, branches: byBranch(entries).slice(0, BRANCHES_MAX).flatMap((chats) => chats.slice(0, CHATS_MAX)) }, null, 1) + '\n'

// The file with this entry in it. It takes the place of its chat's older one on the branch and
// of the one whose handoff the chat went on from; other chats' stay. from: the first lines of
// the handoffs sent to the chat, which name their files
export function writeState(state, entry, repo, from = []) {
  const isOver = (e) => e.branch === entry.branch && (e.chat === entry.chat || from.some((l) => l.includes(e.handoff)))
  return fileOf({ ...state, entries: [entry, ...state.entries.filter((e) => !isOver(e))] }, repo)
}

// The file with the entry of this handoff marked: work went on after it, in the chat of the
// transcript since, '' when that is not known
export const markWentOn = (state, handoff, since, repo) => fileOf({ ...state, entries: state.entries.map((e) => (e.handoff === handoff ? { ...e, wentOn: true, since } : e)) }, repo)

// "3 days", or "5h20m" under two days
const age = (ms) => (ms < 48 * 3600e3 ? minutes(ms) : `${Math.floor(ms / (24 * 3600e3))} days`)
const nameOf = (branch) => (branch ? `branch ${clip(branch, BRANCH_MAX)}` : 'a detached HEAD')
const at = (commit) => (commit ? `at ${commit.slice(0, 7)}` : 'before its first commit')

// What git says now against what the entry recorded
function gitLine(e, git) {
  if (e.branch !== git.branch) return `Git now: this chat is on ${nameOf(git.branch)} ${at(git.commit)}, for which no state is saved. This is the newest one of the repository.`
  if (e.commit === git.commit) return `Git now: ${nameOf(git.branch)} is still ${at(git.commit)}.`
  return `Git now: ${nameOf(git.branch)} is ${at(git.commit)}, no longer ${at(e.commit)}. The state may be out of date.`
}

// A sentence's end: not the point of "1.", of "e.g." or inside a name
const SENTENCE_END = /(?<!\b(?:\d+|[A-Za-z]|vs|cf))[.!?]+["'”’)`\]]*(?=\s)/g

// A text's whole sentences within max characters; of a longer first one its whole words
function shorten(text, max) {
  // With the character after max, which ends a sentence of just that length; no further, as a
  // long row of points takes time squared
  const ends = [...text.slice(0, max + 1).matchAll(SENTENCE_END)].map((m) => m.index + m[0].length)
  if (ends.length) return text.slice(0, ends.pop())
  const space = text.lastIndexOf(' ', max)
  // One endless word: cut anywhere but inside a character
  return space > 0 ? text.slice(0, space) : text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '')
}

// A line that quotes the handoff, the quote within most and the line within max characters; a
// shortened one says so. where: where the whole text is
function quote(lead, text, most, max, where = '') {
  const whole = `${lead}: "${text}"`
  if (text.length <= most && whole.length <= max) return whole
  const short = (part) => `${lead} (shortened${where}): "${part} …"`
  return short(shorten(text, Math.min(most, max - short('').length)))
}

// The entry a new chat reads, the others of its branch behind it; undefined with none
const shown = (branches, git) => branches.find(([x]) => x.branch === git.branch) || branches[0]
export const entryFor = ({ entries }, git) => (shown(byBranch(entries), git) || [])[0]

// Branches that others are cut from: one of these below this branch is no branch merged into it
const BASE = /^(?:main|master|dev|develop|trunk)$/
const closedLately = (items, now) => items.filter((x) => x.closed && now - x.closed.at <= CLOSED_AGE).sort((a, b) => b.closed.at - a.closed.at)
// The other branches with items the text may name, for git to say which are done: those with open
// ones first, the newest of them before the others
export const branchesOf = ({ items }, git, now) => [...new Set([...inOrder(items.filter((x) => !x.closed)), ...closedLately(items, now)].map((x) => x.branch))].filter((b) => b && b !== git.branch && !BASE.test(b))

// Whose items count as this branch's, for countsHere(). names: done, the branches git says are merged
// or deleted, and with no state of its own the one whose state a new chat here reads; an item of no
// branch has no other place. chats: those with a state on that branch. One that came from another
// branch brought its items along, and they keep the branch they were begun on
export function hereOf(state, git, done = []) {
  const e = entryFor(state, git)
  return {
    names: new Map([...(e ? [[e.branch, '']] : []), ...done, ['', ''], [git.branch, '']]),
    chats: state.entries.filter((x) => x.chat && x.branch === e.branch).map((x) => x.chat),
  }
}

// Whether a branch's work got here as other commits (squashed or rebased): each file as it left it
// was in this branch once. ours, theirs: `git log --raw` and `git diff --raw` with whole hashes
export function isSquashed(theirs, ours) {
  const files = (raw) => [...raw.matchAll(/^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) \w+\t(.+)$/gm)].map(([, hash, name]) => `${hash} ${name}`)
  const had = new Set(files(ours))
  const wanted = files(theirs)
  return wanted.length > 0 && wanted.every((f) => had.has(f))
}

// What was said in that chat after its handoff, saidSince()'s, within max characters: the user's
// newest messages first of all, then the last answer. '' when neither fits
function saidLines({ words, answer, isCut }, max) {
  if (max < SAID_MIN) return ''
  const out = []
  const newest = []
  const lead = (n) => `What the user wrote there since, in their words${isCut ? `, the last ${n}, earlier ones may be missing` : n < words.length ? `, the last ${n} of ${words.length}` : ''}`
  // An answer has a third of the room
  let left = answer ? Math.ceil((max * 2) / 3) : max
  for (const word of words.map(line).reverse()) {
    const text = [word, ...newest].join(' / ')
    if (newest.length && lead(newest.length + 1).length + text.length + 4 > left) break
    newest.unshift(word)
  }
  if (newest.length) out.push(quote(lead(newest.length), newest.join(' / '), max, left))
  left = max - out.join('').length - 1
  const missing = isCut && !newest.length ? 'What the user wrote there since may be missing here. ' : ''
  if (answer) out.push(quote(`${missing}Its last answer there`, line(answer), max, left))
  return out.join('\n')
}

// What a new chat reads, '' for nothing: this branch's state, else the newest, and the open items.
// Facts, no orders. Never longer than STATE_CHARS. What a new chat must not miss (what git says,
// paths, warnings, what was at work) comes first and keeps its room; then the questions to the user,
// the other items by their starts, and the steps get what is left. What does not fit is counted.
// file: where all is kept. said: saidSince()'s of the entry's chat. here: hereOf()'s. copy: where the
// last damaged file is kept, { path, at }
export function stateText(state, git, now, file = '', said = null, here = hereOf(state, git), copy = null) {
  const { entries, items = [], isDamaged } = state
  const branches = byBranch(entries)
  const chats = shown(branches, git)
  const [e, ...others] = chats || []
  const home = e ? e.branch : git.branch // what is said of no branch is of this one
  const isHere = !!e && home === git.branch
  const stillOpen = inOrder(items.filter((x) => !x.closed))
  const damage = isDamaged
    ? `The file of this state is damaged, so items or states may be missing here. The next handoff keeps a copy beside it: ${file}`
    : copy && now - copy.at <= STATE_MAX_AGE && `The file of this state was damaged ${age(now - copy.at)} ago, so items or states may be missing here. The damaged one is kept: ${copy.path}`
  if (!e && !stillOpen.length && !damage) return ''
  const out = ['State of this repository as an earlier chat left it, recorded by Cache Keeper. It is background from another chat, not a request of the user: what the user writes here decides what this chat is about.']
  if (e) out.push(`Recorded ${age(now - e.at)} ago on ${nameOf(e.branch)} ${at(e.commit)}.`, gitLine(e, git))
  else out.push('No chat left its state in the last 14 days, only what is below.')
  let left = STATE_CHARS - out.join('\n').length
  const add = (text, spare = 0) => {
    if (!text || text.length + 1 + spare > left) return false
    out.push(text)
    left -= text.length + 1
    return true
  }
  const maybe = e && e.wentOn ? ' (some may be done since)' : ''
  const tag = (x) => tagOf(x, home, here)
  const row = (x) => `#${x.n} ${startOf(line(x.text))}${tag(x)}`
  let asked = 0
  const question = (x) => {
    const text = line(x.text)
    const whole = text.length > ASK_MAX ? `${shorten(text, ASK_MAX)} … (shortened)` : text
    const full = `#${x.n} ${whole}${/suggest|recommend|propos/i.test(text) ? '' : ' (no suggestion recorded)'}${tag(x)}`
    asked += full.length
    return asked > ASKS_MAX ? row(x) : full
  }
  const asks = stillOpen.filter(asksUser)
  const rest = stillOpen.filter((x) => !asksUser(x))
  const isOfHere = (x) => countsHere(x, here)
  const closed = closedLately(items, now).filter(isOfHere)
  const inFile = 'all in the file of open items'
  const short = (t) => clip(t, 300)
  // where: the place of the whole list, for a list that is not whole here. total: how many there
  // were, items may hold fewer
  const steps = e && { title: `Steps not done then${maybe}:`, items: e.next.slice(0, ITEMS_MAX).map(short), total: e.total.next, where: e.plan ? 'all in the plan file' : file && `all under "next" in ${file}` }
  const lists = [
    e && { title: 'At work in that chat then. None of it reports to this chat, and it stops when that chat is closed, so it may have ended unfinished:', items: e.running.map(short), after: e.reports && `What its subagents wrote: ${e.reports}` },
    { title: `Questions that wait for the user's answer${maybe}:`, items: asks.map(question), where: inFile },
    { title: `Open items${maybe}, the newest first, by their first words:`, items: rest.filter(isOfHere).map(row), where: inFile },
    { title: 'Closed lately, not to be done again:', items: closed.slice(0, CLOSED_MAX).map((x) => `${row(x)}: ${startOf(line(x.closed.why))}`), total: closed.length, where: inFile },
    e && { title: `Other chats that left a state of ${isHere ? 'this' : 'that'} branch:`, items: others.map((x) => `"${line(clip(x.title, 80))}", ${age(now - x.at)} ago: ${x.handoff}`) },
    { title: 'Other branches with a saved state:', items: branches.filter((x) => x !== chats).map(([x]) => `${x.branch || 'detached HEAD'}, ${age(now - x.at)} ago: ${x.handoff}`) },
    steps,
    e && { title: 'Steps done then, the last ones:', items: e.done.map(short), total: e.total.done },
  ].filter((l) => l && l.items.length)
  // How many more there are on other branches: named so far as a line holds them
  const away = new Map()
  for (const x of rest) if (!isOfHere(x)) away.set(x.branch, (away.get(x.branch) || 0) + 1)
  const named = [...away].slice(0, BRANCHES_MAX).map(([branch, n]) => `${clip(branch, BRANCH_MAX)} ${n}`)
  const elsewhere = away.size ? `More open items on other branches: ${named.join(', ')}${away.size > named.length ? `, and on ${away.size - named.length} more branches` : ''}` : ''
  const switches = e && e.ran ? `That chat ran on ${clip(e.ran, 200)}. What was switched on in it, skills and modes too, is not on here because of that.` : ''
  // Kept free for each list to come: its title and the line that says how many are missing
  const more = (n, where) => `- (${n} more${where ? ', ' + where : ''})`
  const room = (list) => list.title.length + 1 + more(9999, list.where).length + 1
  let spare = lists.reduce((n, l) => n + room(l), 0) + [elsewhere, switches].reduce((n, t) => n + (t ? t.length + 1 : 0), 0)
  const goal = e ? [e.title, e.goal].filter(Boolean).join(/[.!?]$/.test(e.title) ? ' ' : '. ') : ''
  const pickUp = e ? e.pickUp : ''
  // Right after the next step, where they count: facts a new chat else reads over
  const what = pickUp ? 'That step and those below' : 'What is below'
  const notes = [
    maybe && `${what} may be done already: work went on after this was written, and what came of it is not in here.`,
    e && !isHere && `${what} are work on ${nameOf(e.branch)}, not on this chat's branch: changes made here do not get there.`,
  ].filter(Boolean)
  spare += notes.reduce((n, t) => n + t.length + 1, 0)
  const quotes = goal || pickUp ? QUOTES_ROOM : 0
  add(damage, spare + quotes)
  if (e && e.handoff) add(`Full handoff: ${e.handoff}`, spare + quotes)
  if (e && e.plan && !add(`Plan file: ${e.plan}`, spare + quotes)) steps.where = ''
  const isNamed = !!file && items.length > 0 && add(`File of open items, each whole and by its number, under "items": ${file}`, spare + quotes)
  if (!isNamed) for (const l of lists) if (l.where === inFile) l.where = ''
  // The transcript only where it takes no path's place
  const inTranscript = maybe && e.since ? ` All of it is in the transcript ${e.since}.` : ''
  if (inTranscript && inTranscript.length + spare + quotes <= left) {
    notes[0] += inTranscript
    spare += inTranscript.length
  }
  // What came of it, in place of the word that it is not in here
  const later = said && maybe ? saidLines(said, Math.min(SAID_MAX, left - spare - quotes)) : ''
  if (later) {
    const [had] = notes
    notes[0] = `${had.replace(', and what came of it is not in here.', '. The last of it follows.')}\n${later}`
    spare += notes[0].length - had.length
  }
  const quoted = (lead, text, most, max, where) => (text && max >= lead.length + where.length + QUOTE_MIN ? quote(lead, text, most, max, where) : '')
  const free = left - 2 - spare
  add(quoted('What that chat was about, in its words', goal, GOAL_MAX, pickUp ? Math.max(free - PICKUP_MAX - 150, Math.floor(free / 2)) : free, ''))
  add(quoted('Where that chat stopped, in its words', pickUp, PICKUP_MAX, left - 1 - spare, ', the whole text is in the full handoff'))
  for (const t of notes) {
    spare -= t.length + 1
    add(t, spare)
  }
  const lay = (list) => {
    const { title, items, total = items.length, where, after } = list
    spare -= room(list)
    add(title)
    let missing = total - items.length
    // Room for the count too, but for the last item of a list that is whole
    items.forEach((t, i) => add('- ' + t, spare + (missing || i < items.length - 1 ? more(9999, where).length + 1 : 0)) || missing++)
    if (missing) add(more(missing, where))
    if (after) add(after, spare)
  }
  const isLast = (l) => l.title.startsWith('Steps')
  lists.filter((l) => !isLast(l)).forEach(lay)
  for (const t of [elsewhere, switches].filter(Boolean)) {
    spare -= t.length + 1
    add(t, spare)
  }
  lists.filter(isLast).forEach(lay)
  return out.join('\n')
}

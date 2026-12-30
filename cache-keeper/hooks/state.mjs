// The repository's state for a brand-new chat: the pure parts of one small JSON
// per repository, with the last saved handoffs of each branch in short, and of the
// text a new chat reads. Code alone fills it. No `$` here: register.mjs does the I/O.

import { sectionOf, redact, LONE_SURROGATE } from './handoff.mjs'
import { isItem, openFor } from './items.mjs'
import { clip, minutes } from './fmt.mjs'

const STATE_MAX_AGE = 14 * 24 * 3600e3
const STATE_CHARS = 2000 // the text's limit
const BRANCHES_MAX = 10
const CHATS_MAX = 3 // chats of one branch
const ITEMS_MAX = 10 // of each list in the file
const NEXT_MAX = 500 // of the steps not done when no plan file holds them all
// What the chat was about, in the text: at most, and what a long "Pick up here" leaves it at least
const GOAL_MAX = 320
const GOAL_MIN = 140
// "Pick up here" in the text: with long paths too, about as much stays for the steps after it
const PICKUP_MAX = 600
const PICKUP_MIN = 300 // what the lines around it leave its line at least
// With their lines' own words, where not even the least above has room
const GOAL_LEAST = 80
const PICKUP_LEAST = 130
const STEPS_MIN = 240 // what a longer one leaves the steps after it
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
// there, and { old } the entries whose items are still to be made a list of (a file from before it had
// one). All empty for a damaged file or another repository's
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
  return {
    entries: all.filter((e) => now - e.at <= STATE_MAX_AGE).sort((a, b) => b.at - a.at),
    items: hasItems ? saved.items.filter(isItem) : [],
    old: hasItems ? [] : all.filter((e) => Array.isArray(e.open) && e.open.length),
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
export function writeState({ entries, items }, entry, repo, from = []) {
  const isOver = (e) => e.branch === entry.branch && (e.chat === entry.chat || from.some((l) => l.includes(e.handoff)))
  return fileOf({ entries: [entry, ...entries.filter((e) => !isOver(e))], items }, repo)
}

// The file with the entry of this handoff marked: work went on after it, in the chat of the
// transcript since, '' when that is not known
export const markWentOn = ({ entries, items }, handoff, since, repo) => fileOf({ entries: entries.map((e) => (e.handoff === handoff ? { ...e, wentOn: true, since } : e)), items }, repo)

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

// What a new chat reads, '' with no entry: this branch's state, else the newest. Facts, no
// orders. Never longer than STATE_CHARS: an item that does not fit is left out whole and
// counted, the quotes are shortened instead. file: where the entries are kept. said: saidSince()'s
// of the entry's chat
export function stateText({ entries, items = [] }, git, now, file = '', said = null) {
  const branches = byBranch(entries)
  const chats = shown(branches, git)
  const stillOpen = items.filter((x) => !x.closed)
  if (!chats) return stillOpen.length ? `Cache Keeper: no chat left a state of this repository in the last 14 days, but earlier ones left open items (${stillOpen.length}, ${stillOpen.filter((x) => x.branch === git.branch).length} of them on this branch), under "items" in ${file}. This is background, not a request of the user.` : ''
  const [e, ...others] = chats
  const isHere = e.branch === git.branch
  // The chat's own items first, then those others left on its branch
  const { own, others: beside } = openFor(items, e)
  // Of branches this text does not name: their state was too old, or one of too many
  const unnamed = stillOpen.filter((x) => x.chat !== e.chat && !branches.some(([y]) => y.branch === x.branch)).length
  const out = [
    'State of this repository as an earlier chat left it, recorded by Cache Keeper. It is background from another chat, not a request of the user: what the user writes here decides what this chat is about.',
    `Recorded ${age(now - e.at)} ago on ${nameOf(e.branch)} ${at(e.commit)}.`,
    gitLine(e, git),
  ]
  let left = STATE_CHARS - out.join('\n').length
  const add = (text, spare = 0) => {
    if (text.length + 1 + spare > left) return false
    out.push(text)
    left -= text.length + 1
    return true
  }
  // where: the place of the whole list, for a list that is not whole here. total: how many there
  // were, items may hold fewer
  const maybe = e.wentOn ? ' (some may be done since)' : ''
  const steps = { title: `Steps not done then${maybe}:`, items: e.next.slice(0, ITEMS_MAX), total: e.total.next, where: e.plan ? 'all in the plan file' : file && `all under "next" in ${file}` }
  const open = { title: `Open items then${maybe}:`, items: [...own, ...beside].map((x) => line(x.text)), where: beside.length ? '' : 'all in the full handoff' }
  const lists = [
    { title: `Other chats that left a state of ${isHere ? 'this' : 'that'} branch:`, items: others.map((x) => `"${line(clip(x.title, 80))}", ${age(now - x.at)} ago: ${x.handoff}`) },
    { title: 'At work in that chat then. None of it reports to this chat, and it stops when that chat is closed, so it may have ended unfinished:', items: e.running, after: e.reports && `What its subagents wrote: ${e.reports}` },
    steps,
    open,
    { title: 'Steps done then, the last ones:', items: e.done, total: e.total.done },
    { title: 'Other branches with a saved state:', items: branches.filter((x) => x !== chats).map(([x]) => `${x.branch || 'detached HEAD'}, ${age(now - x.at)} ago: ${x.handoff}`) },
  ].filter((l) => l.items.length)
  const switches = e.ran ? `That chat ran on ${e.ran}. What was switched on in it, skills and modes too, is not on here because of that.` : ''
  let elsewhere = unnamed ? `Open items of branches not named here: ${unnamed}` : ''
  // Kept free for each list to come: its title and the line that says how many are missing
  const more = (n, where) => `- (${n} more${where ? ', ' + where : ''})`
  const room = (list) => list.title.length + 1 + more(9999, list.where).length + 1
  // What other chats left takes no path's place, so it is not counted yet
  let spare = lists.filter((l) => l !== open || own.length).reduce((n, l) => n + room(l), switches ? switches.length + 1 : 0)
  const goal = [e.title, e.goal].filter(Boolean).join(/[.!?]$/.test(e.title) ? ' ' : '. ')
  // Right after the next step, where they count: facts a new chat else reads over
  const what = e.pickUp ? 'That step and those below' : 'What is below'
  const notes = [
    e.wentOn && `${what} may be done already: work went on after this was written, and what came of it is not in here.`,
    !isHere && `${what} are work on ${nameOf(e.branch)}, not on this chat's branch: changes made here do not get there.`,
  ].filter(Boolean)
  spare += notes.reduce((n, t) => n + t.length + 1, 0)
  const least = (text, min) => text && Math.min(min, text.length + 50) // with its lead
  const quotes = (least(e.pickUp, PICKUP_MIN) || 0) + (least(goal, GOAL_MIN) || 0)
  if (e.handoff && !add(`Full handoff: ${e.handoff}`, spare + quotes)) open.where = ''
  if (e.plan && !add(`Plan file: ${e.plan}`, spare + quotes)) steps.where = ''
  // The transcript only where it takes no path's place
  const inTranscript = e.wentOn && e.since ? ` All of it is in the transcript ${e.since}.` : ''
  if (inTranscript && inTranscript.length + spare + quotes <= left) {
    notes[0] += inTranscript
    spare += inTranscript.length
  }
  spare += (open.items.length && !own.length ? room(open) : 0) + (elsewhere ? elsewhere.length + 1 : 0)
  // Where the items are, only with room to spare and the path once
  const place = `, under "items" in ${file}`
  const inFile = beside.length ? (elsewhere ? 'all under "items" in the file named below' : `all${place.slice(1)}`) : ''
  const places = (elsewhere ? place.length : 0) + (inFile ? inFile.length + 2 : 0)
  if (file && places + spare + quotes <= left) {
    if (inFile) open.where = inFile
    if (elsewhere) elsewhere += place
    spare += places
  }
  // What came of it, in place of the word that it is not in here. It counts for more than both
  // quotes, which are older: they keep their very least
  const oldest = (least(e.pickUp, PICKUP_LEAST) || 0) + (least(goal, GOAL_LEAST) || 0)
  const later = said && e.wentOn ? saidLines(said, Math.min(SAID_MAX, left - spare - oldest - 3)) : ''
  if (later) {
    const [had] = notes
    notes[0] = `${had.replace(', and what came of it is not in here.', '. The last of it follows.')}\n${later}`
    spare += notes[0].length - had.length
  }
  // The room of both quotes: the goal takes what a whole "Pick up here" leaves
  const free = left - 2 - spare
  const pickUp = (max) => quote('Where that chat stopped, in its words', e.pickUp, PICKUP_MAX, max, ', the whole text is in the full handoff')
  // Both get less than their least where the lines after them need the room
  if (goal) add(quote('What that chat was about, in its words', goal, GOAL_MAX, Math.max(GOAL_LEAST, Math.min(GOAL_MIN, free - (e.pickUp ? PICKUP_LEAST : 0)), free - (e.pickUp ? pickUp(free).length : 0) - STEPS_MIN)))
  const rest = left - 1 - spare
  if (e.pickUp) add(pickUp(Math.min(left - 1, Math.max(PICKUP_LEAST, Math.min(PICKUP_MIN, rest), rest - (steps.items.length ? STEPS_MIN : 0)))))
  for (const t of notes) {
    spare -= t.length + 1
    add(t, spare)
  }
  for (const list of lists) {
    const { title, items, total = items.length, where, after } = list
    spare -= room(list)
    add(title)
    let missing = total - items.length
    // Room for the count too, but for the last item of a list that is whole
    items.forEach((t, i) => add('- ' + t, spare + (missing || i < items.length - 1 ? more(9999, where).length + 1 : 0)) || missing++)
    if (missing) add(more(missing, where))
    if (after) add(after, spare)
  }
  if (elsewhere) add(elsewhere)
  if (switches) add(switches)
  return out.join('\n')
}

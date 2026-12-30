// The open items of a repository: the list in its state file, what the model's reply changes in
// it, and the handoff's section that code writes from it. An item goes only when it is closed
// with a reason, and stays in the file then. The pure parts, no `$` here

import { itemsOf, sectionOf, redact, LONE_SURROGATE, NO_ITEM, OPEN_TITLE } from './handoff.mjs'
import { clip, fileStamp } from './fmt.mjs'

const OTHERS_MAX = 100 // of other chats' items in the prompt: more than a new chat's text has room for
const WHOLE_MAX = 20 // of them given in full, up to
const TEXT_MAX = 1000 // characters
const START_MAX = 90 // of an item given only by its first words

const cleaned = (text) => redact(String(text || '').replace(LONE_SURROGATE, '')).text.trim()

// One item: n its number, text, was its earlier wordings, branch where it was begun, chat the last
// one it was handed to, closed null or { why, at, chat }
export const isItem = (x) => !!x && Number.isInteger(x.n) && ['text', 'branch', 'chat'].every((k) => typeof x[k] === 'string') && Array.isArray(x.was) && x.was.every((t) => typeof t === 'string') && (x.closed === null || (!!x.closed && typeof x.closed.why === 'string'))

// The items of a file, those damaged mended where they still have a text: { items, isWhole }, not
// whole when one was mended or could not be. Each has a number of its own
export function mendItems(rows) {
  const numbers = new Set()
  const isGood = rows.map((x) => isItem(x) && !numbers.has(x.n) && !!numbers.add(x.n))
  let last = Math.max(0, ...numbers)
  const string = (t) => (typeof t === 'string' ? t : '')
  const items = rows.flatMap((x, i) => {
    if (isGood[i]) return [x]
    if (!x || !string(x.text).trim()) return []
    const was = Array.isArray(x.was) ? x.was.filter(string) : []
    return [{ n: ++last, text: x.text, was, branch: string(x.branch), chat: string(x.chat), at: Number.isFinite(x.at) ? x.at : 0, closed: x.closed && typeof x.closed.why === 'string' ? x.closed : null }]
  })
  return { items, isWhole: isGood.every(Boolean) }
}

// Whether an item is a question to the user. Its newest wording that begins with one of the
// template's kinds tells: an EDIT may have left the kind out
const KIND = /^\W*(?:(open[\s*]*(?:\(|:|question)|(?:needs?|wait\w*|question)\b[^:]{0,30}\buser\b)|user asked|my own idea|deferred by rule)/i
export function asksUser(x) {
  const kind = [x.text, ...[...x.was].reverse()].map((t) => KIND.exec(t)).find(Boolean)
  return !!kind && !!kind[1]
}

// The questions first, then what was written or reworded last
export const inOrder = (items) => [...items].sort((a, b) => asksUser(b) - asksUser(a) || (b.at || 0) - (a.at || 0) || b.n - a.n)

// A long text by its first words, marked
function cut(text, max) {
  if (text.length <= max) return text
  const space = text.lastIndexOf(' ', max)
  return `${space > max / 2 ? text.slice(0, space) : text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '')} …`
}

// An item, or a reason, in one line by its first words, without what the template says of its kind
export const startOf = (text) => cut(text.replace(/\s+/g, ' ').trim().replace(/^(\W*(?:open|my own idea|deferred by rule)\**) \([^)]*\)/i, '$1'), START_MAX)

// here: hereOf()'s, whose items count as this branch's: { names: a Map of branches, each with what
// became of it, '' for nothing, chats: those that worked here, whose items may be of another branch }
export const isHere = (x, here) => here.names.has(x.branch) || here.chats.includes(x.chat)

// What is said of an item of another branch
const placeOf = (x, here) => `${x.branch ? `branch ${clip(x.branch, 60)}` : 'no branch'}${here.names.get(x.branch) ? `, ${here.names.get(x.branch)}` : ''}`
export const tagOf = (x, home, here) => (x.branch === home ? '' : ` (${placeOf(x, here)})`)

const isOf = (x, text) => x.text === text || x.was.includes(text)
// Texts name an item, no numbers: a handoff may come from a list that was lost or is another one.
// Of several the chat's own goes first, then one of its branch, then one never reworded
const openOf = (items, text, who) => {
  const rank = (x) => (x.chat === who.chat ? 4 : 0) + (x.branch === who.branch ? 2 : 0) + (x.text === text ? 1 : 0)
  return items.filter((x) => !x.closed && isOf(x, text)).sort((a, b) => rank(b) - rank(a))[0]
}

// The item a reply named by its number and the text it had then: none once it is closed. One the
// list has under another number, or not yet, only of this chat or branch
const target = (items, { n, text }, who) => {
  const x = items.find((y) => y.n === n && isOf(y, text)) || openOf(items.filter((y) => y.chat === who.chat || y.branch === who.branch), text, who)
  return x && !x.closed ? x : undefined
}

// The closed item that keeps one an earlier handoff brought from being open: none when that handoff
// was saved after the close, as it speaks of a later item of the same words
function closedFor(items, { text, saved }, who) {
  if (openOf(items, text, who)) return undefined
  const x = items.findLast((y) => y.closed && isOf(y, text))
  return x && !(saved > fileStamp(x.closed.at)) ? x : undefined
}

// The list after a chat's handoff. own: the items its earlier handoffs brought, as openItems()
// gives them. close: [{ n, text, why }], edit: [{ n, text, to }], add: [text]. What is not named
// stays as it is
export function changeItems(items, { own = [], close = [], edit = [], add = [] }, who) {
  const { chat, branch, at } = who
  const list = items.map((x) => ({ ...x }))
  // isNew: the same words of a chat on another branch, or once those of an item, are another item
  const take = (text, isNew) => {
    let x = openOf(isNew ? list.filter((y) => y.text === text && (y.chat === chat || y.branch === branch)) : list, text, who)
    if (!x) list.push((x = { n: list.reduce((n, y) => Math.max(n, y.n), 0) + 1, text, was: [], branch, chat, at, closed: null }))
    x.chat = chat
    return x
  }
  for (const { text, saved } of own.map((o) => ({ ...o, text: cleaned(o.text) }))) if (!closedFor(list, { text, saved }, who)) take(text)
  for (const { n, text, to } of edit) {
    const x = target(list, { n, text }, who)
    if (!x) take(to, true) // closed by another chat meanwhile, while this one still has it open
    else if (x.text !== to) Object.assign(x, { chat, at, text: to, was: [...x.was, x.text] })
  }
  for (const { n, text, why } of close) {
    const x = target(list, { n, text }, who)
    if (x) x.closed = { why, at, chat }
  }
  for (const text of add) take(text, true)
  return list
}

// The open items for a chat: its own, the others that count as its branch's (here: hereOf()'s,
// by default its branch alone), the questions to the user from all other branches, and the rest of those
export function openFor(items, { chat, branch, here = { names: new Map([[branch, '']]), chats: [] } }) {
  const open = items.filter((x) => !x.closed)
  const rest = inOrder(open.filter((x) => x.chat !== chat))
  return { own: open.filter((x) => x.chat === chat), others: rest.filter((x) => isHere(x, here)), asked: rest.filter((x) => !isHere(x, here) && asksUser(x)), elsewhere: rest.filter((x) => !isHere(x, here) && !asksUser(x)) }
}

// What the handoff says of items an earlier one brought and the list has closed
export const closedNotes = (items, own, who) => own.map((o) => ({ ...o, text: cleaned(o.text) })).flatMap((o) => {
  const x = closedFor(items, o, who)
  return x ? [`Closed before: "${clip(o.text.replace(/\s+/g, ' '), 100)}" (${x.closed.why})`] : []
})

// The items the prompt gives by their numbers: a reply can change no other. given: how each stands
// there, the later ones by their first words
const givenOf = (items) => items.slice(0, OTHERS_MAX).map((x, i) => ({ ...x, given: i < WHOLE_MAX ? cut(x.text, TEXT_MAX) : startOf(x.text) }))
const isCut = (x) => !!x.given && x.given.endsWith(' …') && !x.text.endsWith(' …')
export const shownOf = ({ own, others, asked = [] }) => [...own, ...givenOf(others), ...givenOf(asked)]

// The others as the prompt's facts list them
export function othersFacts({ others, asked = [] }, { branch, here }, file) {
  const rows = (items) => givenOf(items).map((x) => `${x.n}. ${x.branch === branch ? '' : `[${placeOf(x, here)}] `}${x.given}`)
  const first = (items) => (items.length > OTHERS_MAX ? ` (the first ${OTHERS_MAX} of ${items.length})` : '')
  return [
    ...(others.length ? [`Open items other chats left on this branch, or on one that is merged into it or deleted${first(others)}, not this chat's unless it worked on one. One that ends in "…" is given only in part, all are whole in ${file}:`, ...rows(others)] : []),
    ...(asked.length ? [`Questions to the user from other branches${first(asked)}, to CLOSE only when the user answered one here:`, ...rows(asked)] : []),
  ]
}

// What a reply's section changes. shown: the items the prompt gave. A row without one of the
// three words is a new item too, and what is no item goes to notes: nothing the model wrote is lost
export function changesIn(reply, shown) {
  const section = sectionOf(reply, OPEN_TITLE).replace(/^(?:[-*+] +)?\**(?=(?:NEW|EDIT|CLOSE)\b)/gm, '- ')
  const out = { close: [], edit: [], add: [], notes: section.split('\n').filter((l) => /^\S/.test(l) && !/^(?:[-*+]|\d+[.)]) /.test(l) && !NO_ITEM.test(l)) }
  const numbered = (n) => shown.find((x) => x.n === Number(n))
  for (const row of itemsOf(section)) {
    // "CLOSE 1, #2 and 3 (their words): why"
    const [, verb = '', numbers = '', mark, rest = ''] = /^(NEW|EDIT|CLOSE)\b\**(?:\s*(#?\d+\b(?:\s*(?:,|&|and\b)\s*#?\d+\b)*))?(?:\s*\([^)]*\))?\**\s*([:\u2013\u2014-]\**\s*)?([\s\S]*)$/.exec(row) || []
    const named = numbers.match(/\d+/g) || []
    const text = cleaned(!verb ? row : verb === 'CLOSE' && !mark ? '' : rest)
    if (verb === 'CLOSE') {
      for (const n of named) {
        if (numbered(n) && text) out.close.push({ n: Number(n), text: numbered(n).text, why: text.replace(/\s+/g, ' ') })
        else out.notes.push(`Not closed, ${text ? 'no such item' : 'no reason given'}: ${n}.`)
      }
      if (!named.length) out.notes.push(`Not closed, no number given: ${text}`)
    } else if (!text || NO_ITEM.test(text)) continue
    else if (verb === 'EDIT' && named.length === 1 && numbered(named[0])) {
      out.edit.push({ n: Number(named[0]), text: numbered(named[0]).text, to: text })
      if (isCut(numbered(named[0]))) out.notes.push(`Reworded from its first words alone, the whole earlier text is under "was" in the list's file: ${named[0]}.`)
    }
    else {
      out.add.push(text)
      if (verb === 'EDIT') out.notes.push(`Not reworded but added as a new item, ${!named.length ? 'no number given' : named.length > 1 ? 'more than one number given' : 'no such item'}: ${named.join(', ') || clip(text.replace(/\s+/g, ' '), 60)}.`)
    }
  }
  return out
}

// The section's body: the chat's open items whole, what it closed and why, and how many more
// there are. file: where the list is kept, '' for nowhere
export function openSection(open, { close = [], notes = [] } = {}, file = '') {
  const { own } = open
  const more = othersLine(open, file)
  return [
    ...notes,
    ...(close.length ? [`Closed in this chat: ${close.map((c) => `"${clip(c.text.replace(/\s+/g, ' '), 100)}" (${c.why})`).join('; ')}`] : []),
    ...(own.length ? own.map((x) => '- ' + x.text) : notes.length || more ? [] : ['- none']),
    more,
  ].filter(Boolean).join('\n')
}

// How many items other chats left open, each counted once
export function othersLine({ others, asked = [], elsewhere = [] }, file) {
  const parts = [
    [others, 'on this branch, or on one merged into it or deleted'],
    [asked, `${asked.length === 1 ? 'question' : 'questions'} to the user from other branches`],
    [elsewhere, 'on other branches'],
  ].filter(([items]) => items.length)
  return parts.length ? `${others.length + asked.length + elsewhere.length} more left open by other chats, under "items" in ${file}: ${parts.map(([items, what]) => `${items.length} ${what}`).join(', ')}` : ''
}

// A reply with one such section: the first after "Verification", where the template has it. A
// heading the model quoted elsewhere is set in, so that nobody reads it as the section
export function oneSection(reply) {
  const heads = [...reply.matchAll(/^## Deferred \+ open questions/gm)].map((m) => m.index)
  const from = [...reply.matchAll(/^## Verification/gm)].map((m) => m.index).pop() ?? 0
  const real = heads.find((i) => i > from) ?? heads[0]
  return heads.filter((i) => i !== real).reverse().reduce((t, i) => `${t.slice(0, i)} ${t.slice(i)}`, reply)
}

// A reply with this body as its section, also when it has none
export function withSection(reply, body) {
  const heading = `## ${OPEN_TITLE}`
  const at = reply.search(new RegExp(`^${heading.replace('+', '\\+')}`, 'm'))
  if (at < 0) return `${reply}\n\n${heading}\n${body}`
  const next = reply.slice(at + 1).search(/^## /m)
  return `${reply.slice(0, at)}${heading}\n${body}${next < 0 ? '' : '\n\n' + reply.slice(at + 1 + next)}`
}

// The items of a state file from before it had a list: those its entries name. all: by a
// handoff's path the texts of that handoff, where the entry holds only the first ones
export function itemsOfEntries(entries, all = {}) {
  let items = []
  for (const e of [...entries].sort((a, b) => a.at - b.at)) items = changeItems(items, { own: (all[e.handoff] || e.open || []).map((text) => ({ text })) }, e)
  return items
}

// The open items of a repository: the list in its state file, what the model's reply changes in
// it, and the handoff's section that code writes from it. An item goes only when it is closed
// with a reason, and stays in the file then. The pure parts, no `$` here

import { itemsOf, sectionOf, redact, LONE_SURROGATE, NO_ITEM, OPEN_TITLE } from './handoff.mjs'
import { clip, fileStamp } from './fmt.mjs'

const OTHERS_MAX = 20 // of other chats' items in the prompt

const cleaned = (text) => redact(String(text || '').replace(LONE_SURROGATE, '')).text.trim()

// One item: n its number, text, was its earlier wordings, branch where it was begun, chat the last
// one it was handed to, closed null or { why, at, chat }
export const isItem = (x) => !!x && Number.isInteger(x.n) && ['text', 'branch', 'chat'].every((k) => typeof x[k] === 'string') && Array.isArray(x.was) && (x.closed === null || (!!x.closed && typeof x.closed.why === 'string'))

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
    else if (x.text !== to) Object.assign(x, { chat, text: to, was: [...x.was, x.text] })
  }
  for (const { n, text, why } of close) {
    const x = target(list, { n, text }, who)
    if (x) x.closed = { why, at, chat }
  }
  for (const text of add) take(text, true)
  return list
}

// The open items for a chat: its own, and the others of its branch, the newest first
export function openFor(items, { chat, branch }) {
  const open = items.filter((x) => !x.closed)
  return { own: open.filter((x) => x.chat === chat), others: open.filter((x) => x.chat !== chat && x.branch === branch).reverse() }
}

// What the handoff says of items an earlier one brought and the list has closed
export const closedNotes = (items, own, who) => own.map((o) => ({ ...o, text: cleaned(o.text) })).flatMap((o) => {
  const x = closedFor(items, o, who)
  return x ? [`Closed before: "${clip(o.text.replace(/\s+/g, ' '), 100)}" (${x.closed.why})`] : []
})

// The items the prompt gives by their numbers: a reply can change no other
export const shownOf = ({ own, others }) => [...own, ...others.slice(0, OTHERS_MAX)]

// The others as the prompt's facts list them
export const othersFacts = (others) => (others.length ? [`Open items other chats left on this branch${others.length > OTHERS_MAX ? ` (the newest ${OTHERS_MAX} of ${others.length})` : ''}, not this chat's unless it worked on one:`, ...others.slice(0, OTHERS_MAX).map((x) => `${x.n}. ${x.text}`)] : [])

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
    else if (verb === 'EDIT' && named.length === 1 && numbered(named[0])) out.edit.push({ n: Number(named[0]), text: numbered(named[0]).text, to: text })
    else out.add.push(text)
  }
  return out
}

// The section's body: the chat's open items whole, what it closed and why, and how many more
// the branch has. file: where the list is kept, '' for nowhere
export function openSection({ own, others }, { close = [], notes = [] } = {}, file = '') {
  return [
    ...notes,
    ...(close.length ? [`Closed in this chat: ${close.map((c) => `"${clip(c.text.replace(/\s+/g, ' '), 100)}" (${c.why})`).join('; ')}`] : []),
    ...(own.length ? own.map((x) => '- ' + x.text) : notes.length ? [] : ['- none']),
    othersLine(others, file),
  ].filter(Boolean).join('\n')
}

export const othersLine = (others, file) => (others.length ? `${others.length} more left open on this branch by other chats: under "items" in ${file}` : '')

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

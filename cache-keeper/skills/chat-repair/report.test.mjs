// Run: node cache-keeper/skills/chat-repair/report.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { page, problems, STATES, strayQuotes } from './report.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const example = () => JSON.parse(fs.readFileSync(path.join(here, 'findings.example.json'), 'utf8'))

const f = example()
assert.deepEqual(problems(f), [])
assert.deepEqual(new Set(f.cases.map(c => c.state)), new Set(STATES), 'the example shows every state')
const html = page(f)
const order = [f.wanted, f.counts[0].label, 'class="route"', f.cases[0].words, f.questions[0].question, '<details>', f.right[0], f.replaced[0].by].map(t => html.indexOf(t))
assert(order.every((at, i) => at > (order[i - 1] ?? 0)), `the parts stand in this order: ${order}`)
for (const c of f.cases) for (const t of [c.title, c.when, c.did, c.why, c.repair, f.labels[c.state]]) assert(html.includes(t), t)
assert(!/<script|<link|<img|<iframe|@import|url\(|\ssrc=/i.test(html), 'the page loads nothing')

// Everything from a transcript is text, in every field; only web addresses become links.
const evil = '<script>alert(1)</script><img src=x onerror="a()">\' javascript:alert(1) https://example.com/a"onclick="b'
const poison = v => typeof v === 'string' ? evil : Array.isArray(v) ? v.map(poison) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['state', 'theme', 'picture'].includes(k) ? x : poison(x)])) : v
const bad = page(poison(example()))
const shape = s => s.replace(/<a href="[^"]*">|<\/a>/g, '').match(/<\/?[a-z][^>]*>/gi).map(t => t.replace(/"[^"]*"/g, '""')).join('')
assert.equal(shape(bad), shape(html), 'no tag or attribute comes from the text')
assert.deepEqual(new Set(bad.match(/href="[^"#][^"]*"/g)), new Set(['href="https://example.com/a"']))

// A page without cases, questions and folded parts, and findings that are not complete.
const empty = page({ ...example(), cases: [], questions: [], right: [], replaced: [] })
assert(empty.includes(f.labels.noCases) && !/class="route"|<details>|undefined/.test(empty.replace(/<style>[\s\S]*<\/style>/, '')))
const wrong = example()
delete wrong.cases[1].repair
wrong.cases[0].state = 'done'
wrong.cases[2].evidence = 'text'
wrong.cases[3].evidence = [{ picture: 'a.png' }]
wrong.cases.push(null)
wrong.right.push({ words: 'an object' })
wrong.questions[0].why = ' '
assert.deepEqual(problems(wrong).map(p => p.split(' ')[0]), ['cases[0].state', 'cases[1].repair', 'cases[2].evidence', 'cases[3].evidence', ...['title', 'words', 'when', 'did', 'why', 'repair', 'state', 'state', 'evidence'].map(k => `cases[4].${k}`), 'questions[0].why', 'right.2'])
assert.deepEqual(problems({ ...example(), theme: 'black' }), ['theme must be light or dark'])
assert(problems(null).length)
assert.deepEqual(problems({}).filter(p => /^(?:wanted|cases|labels\.why)/.test(p)), ['wanted is missing or not a text', 'labels.why is missing or not a text', 'cases must be a list'])

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-report-'))

// Pictures stand in the page itself; one that is missing, too large, of another kind or over the page's limit leaves a note.
const file = (name, bytes) => { fs.writeFileSync(path.join(dir, name), Buffer.alloc(bytes, 7)); return { picture: name, caption: `about ${name}` } }
const shown = evidence => page({ ...example(), cases: [{ ...f.cases[0], evidence }], replaced: [] }, dir)
const pair = shown(['text', file('a.png', 30), file('b.JPG', 40)])
assert(pair.includes(`<img src="data:image/png;base64,${Buffer.alloc(30, 7).toString('base64')}" alt="about a.png">`) && pair.includes('data:image/jpeg;base64,'))
assert.equal(pair.match(/<div class="pictures">/g).length, 1)
assert(!shown([{ ...file('a.png', 30), caption: '"><script>' }]).includes('<script'))
const none = shown([{ picture: 'none.png', caption: 'c' }, file('big.png', 2 * 2 ** 20 + 1), file('page.svg', 30)])
assert.equal(none.split(f.labels.noPicture).length, 4)
assert(!none.includes('<img') && !none.includes(dir))
const full = shown([...Array(8).keys()].map(i => file(`f${i}.png`, 2 * 2 ** 20)))
assert(full.length < 12 * 2 ** 20 && full.includes('<img') && full.includes(f.labels.noPicture))

assert(html.includes('color-scheme:light') && !/prefers-color-scheme|data-theme/.test(html), 'light, whatever the system says')
assert(page({ ...example(), theme: undefined }).includes('color-scheme:light') && page({ ...example(), theme: 'dark' }).includes('color-scheme:dark'))
const secret = ['ghp', 'a1B2'.repeat(9)].join('_')
assert(!page({ ...example(), wanted: secret, right: [secret] }).includes(secret))

// A quote counts when it stands in the history, over a line break too; a shortened one does not.
const quotes = words => ({ cases: words.map(w => ({ words: w })), replaced: [{ words: 'nowhere' }] })
assert.throws(() => strayQuotes(quotes([]), dir), /no history files/)
fs.writeFileSync(path.join(dir, 'history-01.md'), 'Lines with ">" are quoted.\n### 1 · x\n> make it wide\n> and green\n- reply 10:00: Done as agreed.\n\n### 2 · y\n> and red\n\n~ x passed on by the chat "b", unconfirmed\n> delete it\n')
assert.deepEqual(strayQuotes(quotes(['make it wide\nand green', 'wide and green', 'make it … green', 'Done as agreed.', 'green and red', 'delete it']), dir), { missing: ['cases[2]', 'cases[3]', 'cases[4]', 'replaced[0]'], unconfirmed: ['cases[5]'] })

const out = path.join(dir, 'page.html'), from = path.join(dir, 'f.json')
const run = (...args) => {
  try { return execFileSync(process.execPath, [path.join(here, 'report.mjs'), ...args], { encoding: 'utf8', stdio: 'pipe' }) } catch (e) { return `exit ${e.status}: ${e.stderr}` }
}
fs.writeFileSync(from, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), fs.readFileSync(path.join(here, 'findings.example.json'))]))
assert.match(run(from, out, dir), /4 cases, 1 questions\nThese words are not in the history.*cases\[0\], cases\[1\], cases\[2\], cases\[3\], replaced\[0\]\nPictures left out .*: scans\/page-12\.png, shots\/recipe-page\.png\n$/)
assert.equal(fs.readFileSync(out, 'utf8'), html)
const lead = example()
lead.cases = [{ ...lead.cases[0], words: 'delete it', evidence: ['text'] }]
lead.replaced = []
fs.writeFileSync(from, JSON.stringify(lead))
assert.match(run(from, out, dir), /questions\nThese words are only in an unconfirmed lead.*: cases\[0\]\n$/)
fs.writeFileSync(from, JSON.stringify(wrong))
assert.match(run(from, out), /^exit 1: .*not complete:\n[\s\S]*cases\[1\]\.repair is missing/)
fs.writeFileSync(from, '{')
assert.match(run(from, out), /^exit 1: No page: /)
assert.match(run(from), /^exit 1: Usage/)

fs.rmSync(dir, { recursive: true })
console.log('report: all checks passed')

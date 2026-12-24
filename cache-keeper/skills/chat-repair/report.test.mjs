// Run: node cache-keeper/skills/chat-repair/report.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { page, problems, STATES } from './report.mjs'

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
const poison = v => typeof v === 'string' ? evil : Array.isArray(v) ? v.map(poison) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'state' ? x : poison(x)])) : v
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
assert.deepEqual(problems(wrong).map(p => p.split(' ')[0]), ['cases[0].state', 'cases[1].repair', 'cases[2].evidence'])
assert.deepEqual(problems({}).filter(p => /^(?:wanted|cases|labels\.why)/.test(p)), ['wanted is missing', 'labels.why is missing', 'cases must be a list'])

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-report-'))
const out = path.join(dir, 'page.html'), from = path.join(dir, 'f.json')
const run = file => execFileSync(process.execPath, [path.join(here, 'report.mjs'), file, out], { encoding: 'utf8', stdio: 'pipe' })
run(path.join(here, 'findings.example.json'))
assert.equal(fs.readFileSync(out, 'utf8'), html)
fs.writeFileSync(from, JSON.stringify(wrong))
assert.throws(() => run(from), /cases\[1\]\.repair is missing/)

fs.rmSync(dir, { recursive: true })
console.log('report: all checks passed')

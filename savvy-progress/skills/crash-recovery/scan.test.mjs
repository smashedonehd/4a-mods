// Run: node savvy-progress/skills/crash-recovery/scan.test.mjs
// Builds a made-up projects folder and app store, and checks what the scan calls lost.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { restart, scan } from './scan.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crash-scan-'))
const root = path.join(dir, 'projects'), store = path.join(dir, 'store')
const cut = Date.now() - 10 * 60_000
const at = min => new Date(cut + min * 60_000).toISOString()
const put = (file, rows) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, rows.map(r => typeof r === 'string' ? r : JSON.stringify(r)).join('\n')) }
const main = (id, rows) => put(path.join(root, 'p', `${id}.jsonl`), rows)
const agent = (sid, id, rows) => { put(path.join(root, 'p', sid, 'subagents', `agent-${id}.jsonl`), rows); put(path.join(root, 'p', sid, 'subagents', `agent-${id}.meta.json`), [{ description: `job ${id}` }]) }
const app = (name, ids, more = {}, folder = 'a') => put(path.join(store, folder, 'b', `local_${name}.json`), [{ sessionId: `local_${name}`, title: name, cliSessionId: ids.at(-1), priorCliSessionIds: ids.slice(0, -1), ...more }])

const ask = (min, text, more) => ({ type: 'user', timestamp: at(min), cwd: dir, entrypoint: 'claude-desktop', message: { content: text }, ...more })
const say = (min, text, model = 'm') => ({ type: 'assistant', timestamp: at(min), message: { model, stop_reason: 'end_turn', content: [{ type: 'text', text }] } })
const use = (min, id, name, input = {}) => ({ type: 'assistant', timestamp: at(min), message: { model: 'm', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] } })
const got = (min, id, text = 'ok') => ({ type: 'user', timestamp: at(min), message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] } })
const note = (min, id) => ({ type: 'queue-operation', timestamp: at(min), content: `<task-notification><task-id>${id}</task-id></task-notification>` })
const handback = min => [use(min, `h${min}`, 'SubagentHandback'), got(min, `h${min}`)]
const inBackground = file => `Command running in background with ID: x. Output is being written to: ${file}. You will be notified.`

// Cut in the middle of a call; a broken line and one without a time do not stop the scan.
main('cut', [ask(-5, 'go'), '{broken', { type: 'user', message: { content: 'no time' } }, use(-4, 'u1', 'Bash', { description: 'save the file' })])
app('cut', ['cut'])

// Turn finished, one agent of each kind. Only a1 and a4 were killed by the crash.
main('agents', [ask(-30, 'go'), use(-29, 'u1', 'Agent'), got(-29, 'u1'), note(-9, 'a3'), say(-20, 'Waiting for the agents.')])
agent('agents', 'a1', [ask(-29, 'work'), use(-2, 'x', 'Read'), got(-2, 'x')])
agent('agents', 'a2', [ask(-29, 'work'), ...handback(-3)])
agent('agents', 'a3', [ask(-29, 'work'), use(-10, 'x', 'Read')]) // stopped, and the chat was told
agent('agents', 'a4', [ask(-29, 'work'), ...handback(-12), ask(-11, 'one more thing'), use(-1, 'y', 'Bash')])
agent('agents', 'a5', [ask(-200, 'work'), use(-190, 'x', 'Read')]) // long silent: stopped earlier
app('agents', ['agents'])

// The chat was cleared: the agent has a copy under both ids, and the old one is stale.
main('old', [ask(-40, 'go'), say(-39, 'started')])
agent('old', 'b1', [ask(-40, 'work'), use(-15, 'x', 'Read')])
main('new', [ask(-14, 'handoff'), say(-13, 'still waiting')])
agent('new', 'b1', [ask(-40, 'work'), use(-15, 'x', 'Read'), got(-15, 'x'), ...handback(-6)])
agent('new', 'b2', [ask(-40, 'work'), use(-1, 'x', 'Read'), ask(3, 'the app crashed, go on'), use(4, 'z', 'Read'), got(4, 'z'), ...handback(5)])
app('cleared', ['old', 'new'])
app('cleared', ['old'], {}, 'moved') // a second record of the same session

// A workflow with one saved result of two.
main('flow', [ask(-30, 'go'), use(-29, 'w', 'Workflow'), got(-29, 'w', 'Script file: C:\\x\\flow.js (Edit it)\nRun ID: wf_1-a'), say(-28, 'running'), say(1, 'No response requested.', '<synthetic>')])
put(path.join(root, 'p', 'flow', 'subagents', 'workflows', 'wf_1-a', 'journal.jsonl'), [{ type: 'started', key: 'k1', label: 'one' }, { type: 'result', key: 'k1' }, { type: 'started', key: 'k2', label: 'two' }])
put(path.join(root, 'p', 'flow', 'subagents', 'workflows', 'wf_1-a', 'agent-c1.jsonl'), [ask(-29, 'work'), use(-1, 'x', 'Read')])
app('flow', ['flow'])

// Background commands: cut off (with and without the app's mark), ended, stopped earlier, never started.
const [cutOut, markOut, endOut, stopOut] = ['cut', 'mark', 'end', 'stop'].map(n => path.join(dir, `${n}.output`))
fs.writeFileSync(cutOut, 'pose 5 of 32\n')
fs.writeFileSync(markOut, 'pose 6 of 32\n[killed]\n')
fs.writeFileSync(endOut, 'done\n[exited with code 0]\n')
fs.writeFileSync(stopOut, 'half\n[killed]\n')
fs.utimesSync(stopOut, new Date(cut - 9 * 60_000), new Date(cut - 9 * 60_000))
main('shell', [ask(-30, 'go'), ...[['s1', 'long check', inBackground(cutOut)], ['s2', 'marked', inBackground(markOut)], ['s3', 'ended', inBackground(endOut)], ['s4', 'stopped', inBackground(stopOut)], ['s5', 'refused', 'hook error']]
  .flatMap(([id, description, out]) => [use(-20, id, 'Bash', { description, run_in_background: true }), got(-20, id, out)]), say(-19, 'checks run')])
app('shell', ['shell'])

// Nothing lost: finished, and reminders after the end do not count as a new request. Archived and old sessions stay out.
main('calm', [ask(-9, 'go'), say(-8, 'All done.'), ask(-7, '<system-reminder>moved</system-reminder>'), ask(-6, 'note', { isMeta: true })])
app('calm', ['calm'])
main('gone', [ask(-5, 'go'), use(-4, 'u1', 'Bash')])
app('gone', ['gone'], { isArchived: true })
main('ancient', [ask(-600, 'go'), use(-599, 'u1', 'Bash')])
app('ancient', ['ancient'])

// A worker in a terminal has no app record.
main('term', [{ ...ask(-5, 'go'), entrypoint: 'cli' }, use(-4, 'u1', 'Bash')])

const r = scan({ root, stores: [store], cut, hours: 3 })
const by = Object.fromEntries(r.interrupted.map(s => [s.title, s]))
assert.deepEqual(Object.keys(by).sort(), ['agents', 'cleared', 'cut', 'flow', 'shell'])
assert.equal(r.interrupted.length, 5, 'two records of one session are one session')
assert.deepEqual(r.quiet.map(s => s.title), ['calm'])
assert.deepEqual(r.outside.map(s => s.id), ['term'])

assert.equal(by.cut.cut, true)
assert.deepEqual(by.cut.unanswered.map(u => u.input.description), ['save the file'])
assert.equal(by.agents.cut, false, 'a finished turn that waits is not cut')
assert.deepEqual(by.agents.agents.map(a => a.id).sort(), ['a1', 'a4'])
assert.equal(by.agents.agents[0].wokenAt, 0)
assert.deepEqual(by.cleared.agents.map(a => a.id), ['b2'])
assert.equal(by.cleared.agents[0].now.handed, true, 'finished after it was woken')
assert.equal(by.cleared.id, 'new')
assert.deepEqual(by.flow.runs, [{ id: 'wf_1-a', script: 'C:\\x\\flow.js', saved: 1, started: 2, open: ['two'] }])
assert.equal(by.flow.wokenAt, Infinity, 'the line the app writes itself is not Claude working')
assert.deepEqual(by.shell.background.map(u => u.input.description), ['long check', 'marked'])

const log = ['2026-01-02 10:00:00 [info] Starting app {', 'x', '2026-01-02 11:00:00 [info] [process-memory] trigger=interval tree_rss_sum=4000MB', '2026-01-02 11:00:05 [warn] slow', '2026-01-02 11:01:00 [info] Starting app {', '2026-01-02 11:02:00 [info] ready'].join('\n')
assert.deepEqual(restart(log), { at: Date.parse('2026-01-02T11:01:00'), last: '2026-01-02 11:00:05', tree: '4000 MB at 11:00:00' })
assert.equal(restart('nothing here'), undefined)

fs.rmSync(dir, { recursive: true })
console.log('crash-recovery scan: all checks passed')

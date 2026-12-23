// Run: node savvy-progress/skills/crash-recovery/scan.test.mjs
// Builds a made-up projects folder and app store, and checks what the scan calls lost.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { restart, scan } from './scan.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crash-scan-'))
const root = path.join(dir, 'projects'), store = path.join(dir, 'store')
const cut = Date.now() - 10 * 60_000
const at = min => new Date(cut + min * 60_000).toISOString()
const put = (file, rows) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, rows.map(r => typeof r === 'string' ? r : JSON.stringify(r)).join('\n')) }
const main = (id, rows) => put(path.join(root, 'p', `${id}.jsonl`), rows)
const side = rows => rows.map(r => ({ ...r, isSidechain: true }))
const agent = (sid, id, rows) => { put(path.join(root, 'p', sid, 'subagents', `agent-${id}.jsonl`), side(rows)); put(path.join(root, 'p', sid, 'subagents', `agent-${id}.meta.json`), [{ description: `job ${id}` }]) }
const app = (name, ids, more = {}, folder = 'a') => put(path.join(store, folder, 'b', `local_${name}.json`), [{ sessionId: `local_${name}`, title: name, cliSessionId: ids.at(-1), priorCliSessionIds: ids.slice(0, -1), ...more }])

const ask = (min, text, more) => ({ type: 'user', timestamp: at(min), cwd: dir, entrypoint: 'claude-desktop', message: { content: text }, ...more })
const say = (min, text, model = 'm', stop_reason = 'end_turn') => ({ type: 'assistant', timestamp: at(min), message: { model, stop_reason, content: [{ type: 'text', text }] } })
const use = (min, id, name, input = {}) => ({ type: 'assistant', timestamp: at(min), message: { model: 'm', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] } })
const got = (min, id, text = 'ok', toolUseResult) => ({ type: 'user', timestamp: at(min), toolUseResult, message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] } })
const note = (min, id, tag = 'task-id') => ({ type: 'queue-operation', timestamp: at(min), content: `<task-notification><${tag}>${id}</${tag}></task-notification>` })
const sent = (min, kind) => ask(min, 'one more thing', { isMeta: true, origin: { kind } })
const inCodeMode = e => ({ ...e, message: { ...e.message, model: '<synthetic>' } })
const handback = min => [use(min, `h${min}`, 'SubagentHandback'), got(min, `h${min}`)]
const cli = rows => rows.map(e => ({ ...e, entrypoint: 'cli' }))
const untouched = (id, min) => fs.utimesSync(path.join(root, 'p', `${id}.jsonl`), new Date(cut + min * 60_000), new Date(cut + min * 60_000))
const inBackground = file => `Command running in background with ID: x. Output is being written to: ${file}. You will be notified.`

// Cut in the middle of a call, and the app only reopened it; a broken line and one without a time do not stop the scan.
main('cut', [ask(-5, 'go'), '{broken', { type: 'user', message: { content: 'no time' } }, { type: 'user', message: { content: [null] } }, use(-4, 'u1', 'Bash', { description: 'save the file' }), say(1, 'No response requested.', '<synthetic>')])
app('cut', ['cut'])

// The old process wrote on for a few seconds after the app was back: not woken, and the call it made then has no result.
main('wroteon', [ask(-30, 'go'), use(-0.1, 'q', 'Read'), got(0.2, 'q'), use(0.3, 'z', 'Bash', { description: 'push it' })])
app('wroteon', ['wroteon'])

// The same in code mode, whose calls carry the model name of the lines the app writes itself.
main('codemode', [ask(-30, 'go'), use(-0.1, 'q', 'Read'), got(0.2, 'q'), inCodeMode(use(0.3, 'z', 'Read')), got(0.35, 'z'), use(0.4, 'y', 'Bash', { description: 'send it' })])
app('codemode', ['codemode'])

// Woken: the new process answers the open call itself, and goes on.
main('woken', [ask(-30, 'go'), use(-1, 'q', 'Bash', { description: 'cut off' }), got(2, 'q', '[Tool call interrupted: its outcome is unknown]'), use(3, 'z', 'Read')])
app('woken', ['woken'])

// Finished, but a message of another session came and got no answer.
main('asked', [ask(-30, 'go'), say(-20, 'All done.'), sent(-0.5, 'peer')])
app('asked', ['asked'])

// Turn finished, one agent of each kind. a2, a3, a5, a6, a12 and a13 were not killed by the crash. A notice quoted in a result is not one.
main('agents', [ask(-30, 'go'), use(-29, 'u1', 'Agent'), got(-29, 'u1'), note(-15, 'a7'), note(-18, 'ab13'), note(-9, 'a3'), use(-1, 'u2', 'Bash'), got(-1, 'u2', note(0, 'a1').content), say(-1, 'Waiting for the agents.')])
agent('agents', 'a1', [ask(-29, 'work'), use(-2, 'x', 'Read'), got(-2, 'x')])
agent('agents', 'a2', [ask(-29, 'work'), ...handback(-3)])
agent('agents', 'a3', [ask(-29, 'work'), use(-10, 'x', 'Read')]) // stopped, and the chat was told
agent('agents', 'a4', [ask(-29, 'work'), ...handback(-12), ask(-11, 'one more thing'), use(-1, 'y', 'Bash')])
agent('agents', 'a5', [ask(-200, 'work'), use(-190, 'x', 'Read')]) // long silent: stopped earlier
agent('agents', 'a6', [ask(-29, 'work'), say(-2, 'My report.')])
agent('agents', 'a7', [ask(-29, 'work'), use(-16, 'x', 'Read'), ask(-11, 'go on'), use(-1, 'y', 'Bash')]) // stopped once, then sent on
const wroteOn = [ask(-29, 'work'), use(-0.1, 'q', 'Read'), got(0.2, 'q'), ask(0.2, '[Image: original 10x10]', { isMeta: true }), use(0.3, 'z', 'Bash')]
agent('agents', 'a8', wroteOn) // its process wrote on after the restart
agent('agents', 'a9', [ask(-29, 'work'), use(-0.1, 'q', 'Read'), got(0.2, 'q'), ...handback(0.3)]) // handed back to nobody
agent('agents', 'a10', [ask(-29, 'work'), ...handback(-12), sent(-1, 'coordinator')]) // sent on, no answer yet
const itsOwn = task => [ask(-29, 'work'), use(-20, 'b', 'Bash', { description: 'its render' }), got(-20, 'b', `Command running in background with ID: ${task}. Output`), use(-20, 'r', 'Read', { description: 'a log' }), got(-20, 'r', inBackground('x.output')), say(-19, 'I wait for the render.')]
agent('agents', 'a11', itsOwn('ab11'))
agent('agents', 'a14', [ask(-29, 'work'), ...handback(-12), use(-1, 'y', 'Bash')])
agent('agents', 'a15', [ask(-29, 'work'), ...[['moved', 'was moved to the background (ID: am1). Output'], ['sent back', 'Command was manually backgrounded by user with ID: am2. Output'], ['watching', 'Monitor started (task am3, expires in 30m)']]
  .flatMap(([description, out]) => [use(-20, description, description === 'watching' ? 'Monitor' : 'PowerShell', { description }), got(-20, description, out)]), say(-19, 'I wait.')])
agent('agents', 'a16', [ask(-29, 'work'), use(-20, 'b', 'Bash', { description: 'without text' }), got(-20, 'b', '', { backgroundTaskId: 'am4' }), say(-19, 'I wait.')])
agent('agents', 'a12', [...itsOwn('ab12'), note(-18, 'ab12')])
agent('agents', 'a13', itsOwn('ab13')) // the parent was told
agent('agents', 'anamed-0f3', [ask(-29, 'work'), use(-2, 'x', 'Read')])
app('agents', ['agents'])

// The chat was cleared: an agent has a copy under both ids, and either can be the stale one. The command started before the clear still ran.
main('old', [ask(-40, 'go'), use(-40, 'o1', 'Bash', { description: 'before the clear' }), got(-40, 'o1', 'Command running in background with ID: o1x. Output', { backgroundTaskId: 'o1x' }), say(-39, 'started'), note(-38, 'b5')])
agent('old', 'b1', [ask(-40, 'work'), use(-15, 'x', 'Read')])
main('new', [ask(-14, 'handoff'), say(-13, 'still waiting'), note(-5, 'b5')])
agent('new', 'b1', [ask(-40, 'work'), use(-15, 'x', 'Read'), got(-15, 'x'), ...handback(-6)])
agent('new', 'b2', [ask(-40, 'work'), use(-1, 'x', 'Read'), ask(3, 'the app crashed, go on'), use(4, 'z', 'Read'), got(4, 'z'), ...handback(5)])
agent('old', 'b3', [ask(-40, 'work'), use(-1, 'x', 'Read'), sent(3, 'coordinator'), use(6, 'z', 'Read')])
agent('new', 'b3', [ask(-40, 'work'), use(-1, 'x', 'Read')])
agent('old', 'b4', [ask(-40, 'work'), ...handback(-30), ask(-12, 'one more thing'), use(-1, 'x', 'Read')])
agent('new', 'b4', [ask(-40, 'work'), ...handback(-30)])
agent('new', 'b5', [ask(-40, 'work'), use(-6, 'x', 'Read')]) // stopped twice, the second time after the clear
app('cleared', ['old', 'new'])
app('cleared', ['old'], {}, 'moved') // a second record of the same session

// Cleared too, with one record: the agent is only under the first id.
main('p1', [ask(-40, 'go'), say(-39, 'started')])
agent('p1', 'd1', [ask(-40, 'work'), use(-1, 'x', 'Read')])
agent('p1', 'd2', [...wroteOn, ask(3, 'go on'), use(4, 'w', 'Read')])
main('p2', [ask(-14, 'handoff'), say(-13, 'still waiting')])
app('prior', ['p1', 'p2'])

// A workflow with one saved result of two; one whose end was told, one long silent, one resumed and finished since,
// with the end told after a clear, and one resumed that still runs, though the app reported its first launch as stopped;
// the same with the second launch after the clear. One was stopped by its task id, one ended in its second launch, before the crash,
// one was resumed and had every result saved, and in one the old process wrote on after the restart.
main('flow', [ask(-30, 'go'), use(-29, 'w', 'Workflow'), got(-29, 'w', 'Script file: C:\\x\\flow.js (Edit it)\nRun ID: wf_1-a'), say(-28, 'running'), say(1, 'No response requested.', '<synthetic>')])
put(path.join(root, 'p', 'flow', 'subagents', 'workflows', 'wf_1-a', 'journal.jsonl'), [{ type: 'started', key: 'k1', label: 'one' }, { type: 'result', key: 'k1' }, { type: 'started', key: 'k2', label: 'two' }])
put(path.join(root, 'p', 'flow', 'subagents', 'workflows', 'wf_1-a', 'agent-c1.jsonl'), [ask(-29, 'work'), use(-1, 'x', 'Read')])
app('flow', ['flow'])
const flowOf = run => `Workflow launched in background. Task ID: t${run}\nScript file: C:\\x\\${run}.js (Edit it)\nRun ID: wf_${run}`
const launch = (min, run, id = run) => [use(min, id, 'Workflow'), got(min, id, flowOf(run))]
main('flows0', [ask(-96, 'go'), ...launch(-95, 'twice'), say(-94, 'running')])
main('flows', [ask(-90, 'go'), ...['told', 'silent', 'again', 'still', 'moved', 'halted', 'cached', 'wroteon', 'relaunched'].flatMap(run => launch(-80, run)), note(-70, 'relaunched', 'tool-use-id'), note(-70, 'trelaunched'), ...launch(-30, 'relaunched', 'relaunched2'), ...launch(-30, 'twice', 'twice2'), note(-20, 'told', 'tool-use-id'), note(-20, 'twice2', 'tool-use-id'),
  use(-20, 'halt', 'TaskStop', { task_id: 'thalted' }), got(-20, 'halt'), say(-19, 'running'),
  ...['still', 'moved', 'wroteon'].map(run => note(1, run, 'tool-use-id')), ask(2, 'the app crashed, go on'), ...['again', 'still', 'cached'].flatMap(run => launch(3, run, `${run}2`)), note(4, 'cached2', 'tool-use-id')])
main('flows2', [ask(8, 'handoff'), note(9, 'again2', 'tool-use-id'), ...launch(9, 'moved', 'moved2')])
const flowAgent = (sid, run, ...rows) => put(path.join(root, 'p', sid, 'subagents', 'workflows', `wf_${run}`, 'agent-c1.jsonl'), side([ask(-79, 'work'), ...rows]))
put(path.join(root, 'p', 'flows', 'subagents', 'workflows', 'wf_wroteon', 'agent-c2.jsonl'), [ask(0.2, 'the next step'), use(0.3, 'x', 'Read')])
for (const [run, last, woken] of [['told', -21], ['silent', -60], ['again', -1, 4], ['still', -1, 5], ['moved', -1, 10], ['halted', -21], ['twice', -21], ['cached', -1], ['relaunched', -1]]) flowAgent('flows', run, use(last, 'x', 'Read'), ...woken ? [ask(woken, 'work'), use(woken, 'y', 'Read')] : [])
flowAgent('flows', 'wroteon', use(-0.1, 'x', 'Read'), got(0.2, 'x'), use(0.3, 'y', 'Read'))
flowAgent('flows2', 'moved', ask(12, 'work'), use(12, 'y', 'Read'))
app('flows', ['flows0', 'flows', 'flows2'])

// Background commands: cut off (with and without the app's mark, moved there later), ended, stopped earlier, never started, announced.
// One result only quotes a launch, one launch left no text. Monitors: one had an event but no end, one expired, one was stopped.
const [cutOut, markOut, endOut, stopOut] = ['cut', 'mark', 'end', 'stop'].map(n => path.join(dir, `${n}.output`))
fs.writeFileSync(cutOut, 'pose 5 of 32\n')
fs.writeFileSync(markOut, 'pose 6 of 32\n[killed]\n')
fs.writeFileSync(endOut, 'done\n[exited with code 0]\n')
agent('agents', 'a17', [ask(-29, 'work'), use(-20, 'b', 'Bash'), got(-20, 'b', inBackground(endOut)), say(-19, 'I wait.')]) // its command ended
fs.writeFileSync(stopOut, 'half\n[killed]\n')
fs.utimesSync(stopOut, new Date(cut - 9 * 60_000), new Date(cut - 9 * 60_000))
const launched = { refused: 'Error: hook error', quoted: { stdout: 'a log' }, silent: { backgroundTaskId: 't10', backgroundOutputPath: cutOut }, 'moved': { backgroundTaskId: 't6' }, 'sent back': { backgroundTaskId: 't7' }, announced: { backgroundTaskId: 't8' }, watching: { taskId: 'tm0' }, expired: { taskId: 'tm1' }, 'called off': { taskId: 'tm2' } }
for (const [name, file] of [['long check', cutOut], ['marked', markOut], ['ended', endOut], ['stopped', stopOut]]) launched[name] = { backgroundTaskId: 'x', backgroundOutputPath: file }
main('shell', [ask(-30, 'go'), ...[['s1', 'long check', inBackground(cutOut)], ['s2', 'marked', inBackground(markOut)], ['s3', 'ended', ''], ['s4', 'stopped', inBackground(stopOut)], ['s5', 'refused', 'hook error'],
  ['s6', 'moved', `Command did not complete within its 120s timeout and was moved to the background (ID: t6). Output is being written to: ${cutOut}.`], ['s7', 'sent back', 'Command was manually backgrounded by user with ID: t7. Output'],
  ['s8', 'announced', 'Command running in background with ID: t8. Output'], ['s9', 'quoted', inBackground(cutOut)], ['s10', 'silent', ''], ...['watching', 'expired', 'called off'].map((name, i) => [`m${i}`, name, `Monitor started (task tm${i}, expires in 30m)`])]
  .flatMap(([id, description, out]) => [use(-20, id, id.startsWith('m') ? 'Monitor' : 'Bash', { description, run_in_background: true }), got(-20, id, out, launched[description])]), ask(-18, note(0, 's8', 'tool-use-id').content),
  { ...note(-18), content: '<task-notification><task-id>tm0</task-id><event>one line</event></task-notification>' }, { ...note(-18), content: '<task-notification><task-id>tm1</task-id><event>[Monitor expired after 30m]</event></task-notification>' },
  use(-18, 'stop', 'TaskStop', { task_id: 'tm2' }), got(-18, 'stop'), say(-17, 'checks run')])
app('shell', ['shell'])

// Nothing lost: finished, and reminders after the end do not count as a new request. Archived and old sessions stay out.
main('calm', [ask(-9, 'go'), say(-8, 'All done.'), say(-7.5, 'No response requested.', '<synthetic>'), ask(-7, '<system-reminder>moved</system-reminder>'), ask(-6, 'note', { isMeta: true })])
app('calm', ['calm'])
main('compacted', [ask(-9, 'go'), say(-8, 'All done.'), ask(-7, 'This session is being continued', { isCompactSummary: true }), ask(-6, '<local-command-stdout>x</local-command-stdout>')])
app('compacted', ['compacted'])
main('stopped', [ask(-9, 'go'), use(-8, 'u1', 'Bash'), got(-8, 'u1'), ask(-7, '[Request interrupted by user]')])
app('stopped', ['stopped'])
// Longer than two reads of the file, once with a line after it; in one of the two a read ends inside a letter.
const long = { long0: 'ž'.repeat(1_200_000), long1: `x${'ž'.repeat(1_200_000)}` }
for (const [id, text] of Object.entries(long)) { main(id, [ask(-9, 'go'), say(-8, text, 'm', 'max_tokens'), ...id === 'long0' ? [note(-7, 'x')] : []]); app(id, [id]) }

// Text without an end is a cut turn.
main('half', [ask(-9, 'go'), say(-8, 'Now I will', 'm', null)])
app('half', ['half'])

// Silent for hours, but an agent was still writing: in the app and in a terminal.
for (const id of ['waits', 'termwaits']) {
  main(id, (id === 'waits' ? rows => rows : cli)([ask(-400, 'go'), say(-399, 'Waiting for the agent.')]))
  agent(id, 'e1', [ask(-399, 'work'), use(-2, 'x', 'Read')])
  untouched(id, -399)
}
app('waits', ['waits'])
main('waitsflow', [ask(-400, 'go'), ...launch(-399, 'night'), say(-399, 'Waiting for the workflow.')])
flowAgent('waitsflow', 'night', use(-2, 'x', 'Read'))
untouched('waitsflow', -399)
app('waitsflow', ['waitsflow'])
main('gone', cli([ask(-5, 'go'), use(-4, 'u1', 'Bash')]))
app('gone', ['gone'], { isArchived: true })
main('ancient', [ask(-600, 'go'), use(-599, 'u1', 'Bash')])
app('ancient', ['ancient'])

// A worker in a terminal has no app record; an old one and a desktop session without a record are left out.
main('term', cli([ask(-5, 'go'), use(-4, 'u1', 'Bash')]))
main('termold', cli([ask(-100, 'go'), use(-99, 'u1', 'Bash')]))
main('orphan', [ask(-5, 'go'), use(-4, 'u1', 'Bash')])
put(path.join(store, 'a', 'b', 'local_broken.json'), ['{"sessionId":"local_br'])

const r = scan({ root, stores: [store], cut, hours: 3 })
const by = Object.fromEntries(r.interrupted.map(s => [s.title, s]))
const names = list => list.map(u => u.input.description)
assert.deepEqual(r.interrupted.map(s => s.title).sort(), ['agents', 'asked', 'cleared', 'codemode', 'cut', 'flow', 'flows', 'half', 'prior', 'shell', 'waits', 'waitsflow', 'woken', 'wroteon'], 'two records of one session are one session')
assert.deepEqual(r.quiet.map(s => s.title).sort(), ['calm', 'compacted', 'long0', 'long1', 'stopped'])
assert.deepEqual(r.outside.map(s => s.id).sort(), ['term', 'termwaits'])
const quietWords = id => r.quiet.find(s => s.title === id).words
assert.equal(quietWords('calm'), 'All done.', 'the line the app writes itself is not the last word')
assert.ok(Object.entries(long).every(([id, text]) => quietWords(id) === text))

assert.equal(by.cut.cut, true)
assert.deepEqual(names(by.cut.unanswered), ['save the file'])
assert.deepEqual(r.unreadable.map(f => path.basename(f)), ['local_broken.json'])
assert.equal(by.wroteon.wokenAt, Infinity, 'the old process writing on is not a wake')
assert.deepEqual(names(by.wroteon.unanswered), ['push it'])
assert.equal(by.codemode.wokenAt, Infinity, 'a call of code mode is not the app coming back')
assert.deepEqual(names(by.codemode.unanswered), ['send it'])
assert.equal(by.woken.wokenAt, Date.parse(at(3)))
assert.deepEqual(names(by.woken.unanswered), ['cut off'])
assert.equal(by.agents.cut, false, 'a finished turn that waits is not cut')
const killed = ['a1', 'a10', 'a11', 'a14', 'a15', 'a16', 'a4', 'a7', 'a8', 'a9', 'anamed-0f3']
assert.deepEqual(by.agents.agents.map(a => a.id).sort(), killed)
assert.ok(by.agents.agents.every(a => !a.again))
const agentOf = (s, id) => s.agents.find(a => a.id === id)
assert.deepEqual(agentOf(by.agents, 'a8').unanswered.map(u => u.name), ['Bash'])
assert.deepEqual(names(agentOf(by.agents, 'a11').background), ['its render'])
assert.deepEqual(names(agentOf(by.agents, 'a15').background), ['moved', 'sent back', 'watching'])
assert.deepEqual(by.cleared.agents.map(a => a.id).sort(), ['b2', 'b3', 'b4'])
assert.equal(agentOf(by.cleared, 'b2').finished, true, 'finished after it was woken')
assert.equal(agentOf(by.cleared, 'b3').again, Date.parse(at(6)), 'the newer copy tells how it goes now')
assert.deepEqual(agentOf(by.cleared, 'b3').unanswered.map(u => u.at), [Date.parse(at(-1))], 'only the call the crash cut off')
assert.deepEqual(agentOf(by.cleared, 'b4').unanswered.map(u => u.name), ['Read'], 'the calls of the newer copy')
assert.equal(by.cleared.id, 'new')
assert.deepEqual(names(by.cleared.background), ['before the clear'])
assert.deepEqual(by.prior.agents.map(a => [a.id, a.again, a.wroteOn]), [['d1', 0, false], ['d2', Date.parse(at(4)), Date.parse(at(0.3))]])
assert.deepEqual(agentOf(by.prior, 'd2').unanswered.map(u => u.name), ['Bash'], 'the call of the old process, not the one made since')
assert.deepEqual(by.flow.runs, [{ id: 'wf_1-a', script: 'C:\\x\\flow.js', again: 0, finished: false, saved: 1, started: 2, open: ['two'] }])
assert.equal(by.flow.wokenAt, Infinity, 'the line the app writes itself is not Claude working')
assert.equal(by.flow.words, 'running')
assert.deepEqual(by.flows.runs.map(w => [w.id, w.again, w.finished]), [['wf_again', Date.parse(at(4)), true], ['wf_still', Date.parse(at(5)), false], ['wf_moved', Date.parse(at(12)), false], ['wf_cached', Date.parse(at(3)), true], ['wf_wroteon', 0, true], ['wf_relaunched', 0, false]])
assert.equal(by.flows.wokenAt, Date.parse(at(3)), 'the first sign of life counts, in whichever transcript')
assert.deepEqual(names(by.shell.background), ['long check', 'marked', 'moved', 'sent back', 'silent', 'watching'])

// The app came back 13 hours after the crash: the same agents are lost.
const late = scan({ root, stores: [store], cut: cut + 13 * 60 * 60_000, died: cut, hours: 3 })
const lateBy = Object.fromEntries(late.interrupted.map(s => [s.title, s]))
assert.deepEqual(lateBy.agents.agents.map(a => a.id).sort(), killed.filter(id => id !== 'a9'), 'a9 handed back before this restart')
assert.deepEqual(lateBy.flow.runs.map(w => w.id), ['wf_1-a'])
assert.deepEqual(names(lateBy.shell.background), names(by.shell.background))
assert.deepEqual(late.outside.map(s => s.id).sort(), ['term', 'termwaits'])

// Without the app's store its sessions are still listed, only without titles.
assert.ok(['cut', 'agents', 'orphan'].every(id => scan({ root, stores: [], cut, hours: 3 }).outside.some(s => s.id === id)))

const time = t => Date.parse(`2026-01-02T${t}`)
const log = ['2026-01-02 09:58:00 [info] Starting app {', '2026-01-02 09:59:00 [info] [process-memory] trigger=interval tree_rss_sum=3000MB', '2026-01-02 10:00:00 [info] Starting app {', 'x', '2026-01-02 11:00:00 [info] [process-memory] trigger=interval tree_rss_sum=4000MB', '2026-01-02 11:00:05 [warn] slow', '2026-01-02 20:01:00 [info] Starting app {', '2026-01-02 20:02:00 [info] ready'].join('\n')
const last = { at: time('20:01:00'), died: time('11:00:05'), tree: '4000 MB at 11:00:00' }
assert.deepEqual(restart(log), last)
assert.deepEqual(restart(log, time('20:06:00')), last, 'a time a little late still means that start')
assert.equal(restart(log, time('20:31:00')).at, time('20:31:00'), 'half an hour from that start is another crash')
assert.deepEqual(restart(log, time('10:00:00')), { at: time('10:00:00'), died: time('09:59:00'), tree: '3000 MB at 09:59:00' })
assert.deepEqual(restart(log, time('12:00:00')), { at: time('12:00:00'), died: time('11:00:05'), tree: '4000 MB at 11:00:00' }, 'the app has not come back yet')
assert.equal(restart('nothing here'), undefined)
assert.deepEqual(restart(log.replace('2026-01-02 20:01:00', `${'\0'.repeat(7000)}2026-01-02 20:01:00`)), last, 'a power loss leaves NUL bytes in the log')
assert.deepEqual(restart('', 5), { at: 5, died: undefined, tree: undefined })

// The command itself, in a repository whose fsmonitor setting names a program.
const local = min => { const d = new Date(cut + min * 60_000); return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace('T', ' ') }
const logFile = path.join(dir, 'main.log')
fs.writeFileSync(logFile, `${local(-0.5)} [info] last words\n${local(0)} [info] Starting app {\n`)
execFileSync('git', ['init', '-q', dir])
execFileSync('git', ['-C', dir, 'config', 'core.fsmonitor', 'echo ran > fsmonitor-ran; false'])
const here = ['--root', root, '--store', store, '--log', logFile]
const command = (...args) => execFileSync(process.execPath, [fileURLToPath(new URL('./scan.mjs', import.meta.url)), ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const run = (...more) => command(...more, ...here)
const out = run()
for (const line of [`App came back at ${local(0)}. Last line of the old instance: ${local(-0.5)}.`, 'INTERRUPTED: 14 app sessions, 2 outside the app', 'no result: Bash "save the file"', 'agent a4 "job a4": dead\n     no result: Bash', `agent a8 "job a8": dead, wrote until ${local(0.3).slice(11)}\n     no result: Bash`, `not woken, wrote until ${local(0.3).slice(11)}`, '(terminal)  term', 'agent a11 "job a11": dead\n     background, no end seen: Bash "its render"', 'local_broken.json', 'agent b2 "job b2": finished since', 'agent b3 "job b3": running again', 'workflow wf_1-a: dead\n     1 of 2 results saved; open: two', 'workflow wf_again: finished since\n   workflow', 'workflow wf_wroteon: dead\n     0 of 0', 'workflow wf_still: running again', ' uncommitted)', 'background, no end seen: Bash "long check"']) {
  assert.ok(out.includes(line), `${line}\nis not in\n${out}`)
}
assert.equal(run('--at', local(3).slice(0, 16)).split('\n')[0], out.split('\n')[0])
assert.match(run('--store', path.join(dir, 'nowhere')), /No session store.*\n[^]*\(desktop app\)/)
assert.throws(() => run('--at', '18:32'), 'a time without a date is no time')
assert.throws(() => run('--at', local(0).slice(0, 10)), 'a date without a time is no time')
for (const wrong of ['6h', '0']) assert.throws(() => run('--hours', wrong))
for (const name of ['--at', '--hours']) assert.throws(() => command(...here, name), 'an option without its value')
fs.writeFileSync(path.join(dir, 'main1.log'), `${local(-0.5)} [info] last words\n`)
fs.writeFileSync(logFile, `${local(13 * 60)} [info] Starting app {\n`)
assert.match(run(), /agent a4 "job a4": dead/, 'the command counts from the crash too, which can be in the older log')
assert.ok(!fs.existsSync(path.join(dir, 'fsmonitor-ran')), 'git status ran a program of the repository')

fs.rmSync(dir, { recursive: true })
console.log('crash-recovery scan: all checks passed')

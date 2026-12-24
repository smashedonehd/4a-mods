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
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true })) // also after a failed check
const root = path.join(dir, 'projects'), store = path.join(dir, 'store')
const cut = Date.now() - 10 * 60_000
const at = min => new Date(cut + min * 60_000).toISOString()
const ms = min => Date.parse(at(min))
const put = (file, rows) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, rows.map(r => typeof r === 'string' ? r : JSON.stringify(r)).join('\n')) }
const main = (id, rows) => put(path.join(root, 'p', `${id}.jsonl`), rows)
const under = (sid, ...rest) => path.join(root, 'p', sid, 'subagents', ...rest)
const side = rows => rows.map(r => ({ ...r, isSidechain: true }))
const agent = (sid, id, rows) => { put(under(sid, `agent-${id}.jsonl`), side(rows)); put(under(sid, `agent-${id}.meta.json`), [{ description: `job ${id}` }]) }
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
const touchedAt = (file, min) => fs.utimesSync(file, new Date(cut + min * 60_000), new Date(cut + min * 60_000))
const untouched = (id, min) => touchedAt(path.join(root, 'p', `${id}.jsonl`), min)
// The top of a run with a login of its own, such as `claude -p` in a shell of the app, and of the chats the app starts itself.
const from = (id, ...sessions) => ({ type: 'derived-from', v: 1, sessionId: id, sessions: sessions.map(([via, parent]) => ({ type: 'claude_code_session', id: parent, via, ...['subprocess', 'launch'].includes(via) ? { started: id } : {} })) })
const started = (id, sessions, rows, entrypoint = 'claude-desktop') => main(id, [{ type: 'session-owner', via: 'login' }, ...sessions.length ? [from(id, ...sessions)] : [], ...rows.map(e => ({ ...e, entrypoint }))])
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

// Turn finished, one agent of each kind. a2, a3, a5, a6, a12 and a13 were not killed by the crash, a18 is not certain. A notice quoted in a result is not one.
main('agents', [ask(-30, 'go'), use(-29, 'u1', 'Agent'), got(-29, 'u1'), note(-15, 'a7'), note(-18, 'ab13'), note(-9, 'a3'), use(-1, 'u2', 'Bash'), got(-1, 'u2', note(0, 'a1').content), say(-1, 'Waiting for the agents.')])
agent('agents', 'a1', [ask(-29, 'work'), use(-2, 'x', 'Read'), got(-2, 'x')])
agent('agents', 'a2', [ask(-29, 'work'), ...handback(-3)])
agent('agents', 'a3', [ask(-29, 'work'), use(-10, 'x', 'Read')]) // stopped, and the chat was told
agent('agents', 'a4', [ask(-29, 'work'), ...handback(-12), ask(-11, 'one more thing'), use(-1, 'y', 'Bash')])
agent('agents', 'a5', [ask(-500, 'work'), use(-490, 'x', 'Read')]) // from before the app started
agent('agents', 'a18', [ask(-200, 'work'), use(-190, 'x', 'Read')]) // long silent
agent('agents', 'a6', [ask(-29, 'work'), say(-2, 'My report.')])
agent('agents', 'a19', [ask(-29, 'work'), use(-3, 'x', 'Read'), got(-3, 'x'), say(-2, "You've hit your weekly limit", '<synthetic>', 'stop_sequence')]) // ended by the usage limit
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

// A workflow with one saved result of two; one whose end was told, one long silent, one from before the app started, one with no agent yet, one resumed and finished since,
// with the end told after a clear, and one resumed that still runs, though the app reported its first launch as stopped;
// the same with the second launch after the clear. One was stopped by its task id, one ended in its second launch, before the crash,
// one was resumed and had every result saved, and in one the old process wrote on after the restart.
main('flow', [ask(-30, 'go'), use(-29, 'w', 'Workflow'), got(-29, 'w', 'Script file: C:\\x\\flow.js (Edit it)\nRun ID: wf_1-a'), say(-28, 'running'), say(1, 'No response requested.', '<synthetic>')])
put(under('flow', 'workflows', 'wf_1-a', 'journal.jsonl'), [{ type: 'started', key: 'k1', label: 'one' }, { type: 'result', key: 'k1' }, { type: 'started', key: 'k2', label: 'two' }])
put(under('flow', 'workflows', 'wf_1-a', 'agent-c1.jsonl'), [ask(-29, 'work'), use(-1, 'x', 'Read')])
app('flow', ['flow'])
const flowOf = run => `Workflow launched in background. Task ID: t${run}\nScript file: C:\\x\\${run}.js (Edit it)\nRun ID: wf_${run}`
const launch = (min, run, id = run) => [use(min, id, 'Workflow'), got(min, id, flowOf(run))]
main('flows0', [ask(-96, 'go'), ...launch(-95, 'twice'), say(-94, 'running')])
main('flows', [ask(-440, 'go'), ...launch(-440, 'earlier'), ...launch(-2, 'young'), ...['told', 'silent', 'again', 'still', 'moved', 'halted', 'cached', 'wroteon', 'relaunched'].flatMap(run => launch(-80, run)), note(-70, 'relaunched', 'tool-use-id'), note(-70, 'trelaunched'), ...launch(-30, 'relaunched', 'relaunched2'), ...launch(-30, 'twice', 'twice2'), note(-20, 'told', 'tool-use-id'), note(-20, 'twice2', 'tool-use-id'),
  use(-20, 'halt', 'TaskStop', { task_id: 'thalted' }), got(-20, 'halt'), say(-19, 'running'),
  ...['still', 'moved', 'wroteon'].map(run => note(1, run, 'tool-use-id')), ask(2, 'the app crashed, go on'), ...['again', 'still', 'cached'].flatMap(run => launch(3, run, `${run}2`)), note(4, 'cached2', 'tool-use-id')])
main('flows2', [ask(8, 'handoff'), note(9, 'again2', 'tool-use-id'), ...launch(9, 'moved', 'moved2')])
const flowAgent = (sid, run, ...rows) => put(under(sid, 'workflows', `wf_${run}`, 'agent-c1.jsonl'), side([ask(-79, 'work'), ...rows]))
put(under('flows', 'workflows', 'wf_wroteon', 'agent-c2.jsonl'), [ask(0.2, 'the next step'), use(0.3, 'x', 'Read')])
for (const [run, last, woken] of [['told', -21], ['silent', -60], ['earlier', -430], ['again', -1, 4], ['still', -1, 5], ['moved', -1, 10], ['halted', -21], ['twice', -21], ['cached', -1], ['relaunched', -1]]) flowAgent('flows', run, use(last, 'x', 'Read'), ...woken ? [ask(woken, 'work'), use(woken, 'y', 'Read')] : [])
flowAgent('flows', 'wroteon', use(-0.1, 'x', 'Read'), got(0.2, 'x'), use(0.3, 'y', 'Read'))
flowAgent('flows2', 'moved', ask(12, 'work'), use(12, 'y', 'Read'))
app('flows', ['flows0', 'flows', 'flows2'])

// Background commands: cut off (with and without the app's mark, moved there later), ended, stopped earlier, never started, announced.
// One result only quotes a launch, one launch left no text. Monitors: one had an event but no end, one expired, one was stopped.
const [cutOut, markOut, endOut, stopOut] = ['cut', 'mark', 'end', 'stop'].map(n => path.join(dir, `${n}.output`))
fs.writeFileSync(cutOut, 'pose 5 of 32\n')
fs.writeFileSync(markOut, 'pose 6 of 32\n[killed]\n')
fs.writeFileSync(endOut, `${'done\n'.repeat(500)}[exited with code 0]\n`)
agent('agents', 'a17', [ask(-29, 'work'), use(-20, 'b', 'Bash'), got(-20, 'b', inBackground(endOut)), say(-19, 'I wait.')]) // its command ended
fs.writeFileSync(stopOut, 'half\n[killed]\n')
touchedAt(stopOut, -9)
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

// Silent since before the app started, but an agent was still writing: in the app and in a terminal.
for (const id of ['waits', 'termwaits']) {
  main(id, (id === 'waits' ? rows => rows : cli)([ask(-430, 'go'), say(-429, 'Waiting for the agent.')]))
  agent(id, 'e1', [ask(-429, 'work'), use(-2, 'x', 'Read')])
  untouched(id, -429)
}
app('waits', ['waits'])
main('waitslong', [ask(-430, 'go'), say(-429, 'Waiting for the agent.')])
agent('waitslong', 'e2', [ask(-429, 'work'), use(-300, 'x', 'Read')])
untouched('waitslong', -429)
for (const f of fs.readdirSync(under('waitslong'))) touchedAt(under('waitslong', f), -300)
app('waitslong', ['waitslong'])
// Silent for hours, and its agent handed back just before the crash: nothing is open, but it may not know.
main('latereport', [ask(-400, 'go'), say(-399, 'Waiting for the agent.')])
agent('latereport', 'e3', [ask(-399, 'work'), ...handback(-1)])
app('latereport', ['latereport'])
// The same with a worker, once in a chat from before the app started.
for (const [id, min] of [['lateworker', -400], ['lateworkerold', -600]]) {
  main(id, [ask(min, 'go'), say(min + 1, 'Waiting for the worker.')])
  untouched(id, min + 1)
  app(id, [id])
  started(`${id}w`, [['subprocess', id]], [ask(-20, 'build it'), say(-10, 'Built.')])
}
// Used for the first time after the crash: not a silent chat.
main('newborn', [ask(2, 'go'), say(3, 'Hello.')])
app('newborn', ['newborn'])
main('waitsflow', [ask(-430, 'go'), ...launch(-429, 'night'), say(-429, 'Waiting for the workflow.')])
flowAgent('waitsflow', 'night', use(-2, 'x', 'Read'))
untouched('waitsflow', -429)
app('waitsflow', ['waitsflow'])
main('gone', cli([ask(-5, 'go'), use(-4, 'u1', 'Bash')]))
app('gone', ['gone'], { isArchived: true })
main('ancient', [ask(-600, 'go'), use(-599, 'u1', 'Bash'), use(-599, 'u2', 'Bash', { description: 'a server' }), got(-599, 'u2', '', { backgroundTaskId: 'old' })])
app('ancient', ['ancient'])
main('older', [ask(-600, 'go'), say(-598, 'All done.')])
app('older', ['older'])
for (const id of ['ancient', 'older']) untouched(id, -599)
main('calmsince', [ask(-300, 'go'), say(-299, 'All done.')])
agent('calmsince', 'e4', [ask(-300, 'work'), ...handback(-299.5)])
agent('calmsince', 'e5', [ask(2, 'one more thing'), say(3, 'Done since.')])
started('w14', [['subprocess', 'calmsince']], [ask(-299, 'build it'), say(-290, 'Built.')]) // its report is as old
app('calmsince', ['calmsince'])

// Silent for hours with no agent at work: one waits for a command, one for an answer of the user. Nothing says when they ended, if they did.
main('waitscommand', [ask(-400, 'go'), use(-399, 'c', 'Bash', { description: 'night render' }), got(-399, 'c', '', { backgroundTaskId: 'night' }), say(-399, 'I wait for the render.')])
main('waitsanswer', [ask(-400, 'go'), use(-399, 'c', 'AskUserQuestion')])
for (const id of ['waitscommand', 'waitsanswer']) { untouched(id, -399); app(id, [id]) }

// Finished a moment ago, and only its long silent agent is open.
main('waitsagent', [ask(-200, 'go'), say(-1, 'I wait for the agent.')])
agent('waitsagent', 'g1', [ask(-199, 'work'), use(-190, 'x', 'Read')])
app('waitsagent', ['waitsagent'])

// The app stopped the process of a session: the turn, agent and command from before went with it, only what came after was open.
main('paused', [ask(-100, 'go'), use(-99, 'c', 'Bash', { description: 'before the stop' }), got(-99, 'c', '', { backgroundTaskId: 'p1' }), use(-98, 'x', 'Read')])
agent('paused', 'f1', [ask(-99, 'work'), use(-97, 'x', 'Read')])
app('paused', ['paused'])
main('restarted', [ask(-100, 'go'), say(-99, 'I wait.'), ask(-80, 'go on'), use(-79, 'c', 'Bash', { description: 'after the stop' }), got(-79, 'c', '', { backgroundTaskId: 'p2' }), say(-78, 'I wait.')])
agent('restarted', 'f2', [ask(-99, 'work'), use(-97, 'x', 'Read')])
agent('restarted', 'f3', [ask(-79, 'work'), use(-20, 'x', 'Read')])
agent('restarted', 'f4', [ask(-99, 'work'), use(-98, 'b', 'Bash'), got(-98, 'b', inBackground('x.output')), say(-97, 'I wait.'), ask(-70, 'go on'), say(-69, 'Done without it.')])
app('restarted', ['restarted'])
// Archived chats: archiving ended this one in the middle of a turn, that one had finished, and one is archived only in one of its records.
main('shelvedearlier', [ask(-100, 'go'), use(-99, 'u1', 'Bash')])
main('shelvedcalm', [ask(-9, 'go'), say(-8, 'All done.')])
for (const id of ['shelvedearlier', 'shelvedcalm']) app(id, [id], { isArchived: true })
app('cleared', ['new'], { isArchived: true }, 'shelf')
const ended = new Map(['paused', 'restarted', 'shelvedearlier'].map(name => [`local_${name}`, cut - 90 * 60_000]))

// Workers. The chat finished its turn and waits for two, one started before a clear and one that got a new id when it was compacted, and that one waits for a third.
// A worker that finished needs nobody.
const working = [ask(-20, 'build it'), use(-2, 'x', 'Bash', { description: 'its build' })], finished = [ask(-20, 'build it'), say(-10, 'Built.')]
main('boss1', [ask(-30, 'go'), say(-29, 'I wait for the worker.')])
main('boss2', [ask(-15, 'handoff'), say(-14, 'I still wait.')])
app('boss', ['boss1', 'boss2'])
started('w1', [['subprocess', 'boss1']], [from('w1', ['subprocess', 'boss1'], ['compact', 'w1']), ...working])
started('w2a', [['launch', 'boss2']], finished, 'cli')
started('w2b', [['compact', 'w2a']], finished, 'cli')
started('w3', [['subprocess', 'w2b']], working, 'sdk-cli')
started('w4', [['subprocess', 'boss1']], finished)
// The chat itself has been silent since before the app started.
main('sleeper', [ask(-600, 'go'), say(-599, 'I wait for the terminal.')])
untouched('sleeper', -599)
app('sleeper', ['sleeper'])
started('w5', [['launch', 'sleeper']], working, 'cli')
// Started by an archived chat, by nobody the transcript names, by a terminal, and a fork of a worker, for which nobody waits.
app('shelved', ['shelf'], { isArchived: true })
started('w6', [['subprocess', 'shelf']], working)
started('w7', [], working)
main('termboss', cli([ask(-600, 'go'), say(-599, 'I wait for the worker.')]))
untouched('termboss', -599)
started('w8', [['subprocess', 'boss1'], ['fork', 'w4'], ['subprocess', 'termboss']], working, 'sdk-cli')
started('w9', [['fork', 'w1']], working, 'cli')
// By a chat whose transcript is gone, and one that names itself.
app('bare', ['bare'])
started('w10', [['launch', 'bare']], working, 'cli')
started('w11', [['clear', 'w11']], working, 'cli')
// Typed into tabs of the app's terminal. Closed with its worker, still open, two at the same time with one still open, and one that went on after its tab was closed.
main('tabs', [ask(-30, 'go'), say(-1, 'All seen.')])
app('tabs', ['tabs'])
const inTab = min => [ask(min, 'build it'), use(min + 2, 'x', 'Bash')]
for (const [id, min] of [['t1', -29], ['t2', -26], ['t3', -23], ['t4', -20]]) started(id, [['launch', 'tabs']], inTab(min), 'cli')
// Opened by hand a while after a tab that was closed, and cleared in a tab that was closed.
main('byhand', [ask(-30, 'go'), say(-1, 'All seen.')])
app('byhand', ['byhand'])
started('t5', [['launch', 'byhand']], inTab(-20), 'cli')
started('t6', [['launch', 'byhand']], [ask(-29, 'build it'), say(-28, 'Built.')], 'cli')
started('t7', [['clear', 't6']], inTab(-19), 'cli')
started('t8', [['subprocess', 'byhand']], inTab(-29)) // in a shell of the chat, not in the tab
started('t9', [['launch', 'tabbehind2']], inTab(-29), 'cli')
const tabs = [['tabbehind::c1', -29.05, -10], ['byhand::c1', -29.05, -10], ['tabs::c1', -29.05, -10], ['tabs::c2', -26.05], ['tabs::c3', -23.05, -10], ['tabs::c4', -23.05], ['tabs::c5', -20.05, -19], ['other::c1', -29.05]].map(([tab, typed, closed]) => ({ tab: `local_${tab}`, at: ms(typed), closed: closed && ms(closed) }))

// The top of a worker does not always say that it has a login of its own.
main('plainboss', [ask(-30, 'go'), say(-29, 'I wait for the worker.')])
app('plainboss', ['plainboss'])
main('w12', [from('w12', ['subprocess', 'plainboss']), ...working])
// Cleared twice just before the crash, and the record still has only the first id. The same for an archived chat.
for (const id of ['behind', 'shelvedbehind']) {
  main(`${id}1`, [ask(-30, 'go'), say(-29, 'Before the clear.')])
  main(`${id}2`, [from(`${id}2`, ['clear', `${id}1`]), ask(-20, 'handoff'), say(-19, 'Between.')])
  main(`${id}3`, [from(`${id}3`, ['clear', `${id}2`]), ask(-10, 'handoff'), use(-2, 'x', 'Bash')])
}
app('behind', ['behind1'])
// The same long before the app started, and only a worker was at work, or one in a tab that was closed.
for (const id of ['sleepbehind', 'tabbehind']) {
  main(`${id}1`, [ask(-700, 'go'), say(-699, 'Before the clear.')])
  main(`${id}2`, [from(`${id}2`, ['clear', `${id}1`]), ask(-600, 'handoff'), say(-599, 'I wait for the worker.')])
  for (const n of [1, 2]) untouched(`${id}${n}`, -599)
  app(id, [`${id}1`])
}
started('w13', [['subprocess', 'sleepbehind2']], working)
// The same, and the worker had finished.
main('reportbehind1', [ask(-700, 'go'), say(-699, 'Before the clear.')])
main('reportbehind2', [from('reportbehind2', ['clear', 'reportbehind1']), ask(-500, 'handoff'), say(-499, 'I wait for the worker.')])
for (const n of [1, 2]) untouched(`reportbehind${n}`, -499)
app('reportbehind', ['reportbehind1'])
started('w15', [['subprocess', 'reportbehind2']], finished)
// Cleared, and then used again under the id its record has.
main('wentback1', [ask(-30, 'go'), use(-2, 'x', 'Bash')])
main('wentback2', [from('wentback2', ['clear', 'wentback1']), ask(-20, 'handoff'), say(-19, 'All done.')])
app('wentback', ['wentback1'])
// Archived, taken back and used again, as the log of the command below says.
main('unshelved', [ask(-5, 'go'), use(-4, 'x', 'Bash')])
app('unshelved', ['unshelved'])
app('shelvedbehind', ['shelvedbehind1'], { isArchived: true })

// A session in a terminal has no app record; one from before the app started is left out. A desktop session without a record was deleted, or its record is lost.
main('term', cli([ask(-5, 'go'), use(-4, 'u1', 'Bash')]))
main('termsilent', cli([ask(-100, 'go'), use(-99, 'u1', 'Bash')]))
main('termold', cli([ask(-500, 'go'), use(-499, 'u1', 'Bash')]))
main('orphan', [ask(-5, 'go'), use(-4, 'u1', 'Bash')])
put(path.join(store, 'a', 'b', 'local_broken.json'), ['{"sessionId":"local_br'])

const since = cut - 420 * 60_000
const r = scan({ root, stores: [store], cut, since, ended, tabs, hours: 3 })
const byTitle = result => Object.fromEntries(result.interrupted.map(s => [s.title, s]))
const by = byTitle(r)
const names = list => list.map(u => u.input.description)
assert.deepEqual(r.interrupted.map(s => s.title).sort(), ['agents', 'asked', 'behind', 'boss', 'byhand', 'cleared', 'codemode', 'cut', 'flow', 'flows', 'half', 'plainboss', 'prior', 'restarted', 'shell', 'sleepbehind', 'sleeper', 'tabs', 'unshelved', 'waits', 'waitsagent', 'waitsanswer', 'waitscommand', 'waitsflow', 'waitslong', 'wentback', 'woken', 'wroteon'], 'two records of one session are one session')
assert.deepEqual(r.quiet.map(s => s.title).sort(), ['calm', 'compacted', 'latereport', 'lateworker', 'lateworkerold', 'long0', 'long1', 'paused', 'reportbehind', 'stopped'])
assert.equal(r.older, 4, 'the others are only counted, also the ones from before the app started')
const longer = scan({ root, stores: [store], cut, since, ended, tabs, hours: 11 })
assert.deepEqual(longer.quiet.slice(-8).map(s => s.title), ['calmsince', 'latereport', 'lateworker', 'reportbehind', 'older', 'ancient', 'lateworkerold', 'tabbehind'], 'more hours also show the ones from before the app started')
assert.deepEqual(r.archived, ['gone', 'shelvedbehind'].map(title => ({ title, address: `local_${title}` })))
assert.deepEqual(r.interrupted.slice(-3).map(s => s.title), ['waitsagent', 'waitsanswer', 'waitslong'], 'what is not certain comes last')
const outside = ['orphan', 'term', 'termboss', 'termsilent', 'termwaits', 'w10', 'w11', 'w6', 'w7', 'w9']
assert.deepEqual(r.outside.map(s => s.id).sort(), outside)
assert.equal(r.outside.at(-1).id, 'termsilent')
assert.deepEqual(r.outside.filter(s => s.unrecorded).map(s => s.id), ['orphan'])
const tree = s => s.workers.length ? [s.id, ...s.workers.map(tree)] : s.id
assert.deepEqual(['boss', 'byhand', 'plainboss', 'sleeper', 'tabs'].map(name => tree(by[name])), [['boss2', 'w1', ['w2b', 'w3']], ['byhand', 't5', 't8'], ['plainboss', 'w12'], ['sleeper', 'w5'], ['tabs', 't2', 't3', 't4']])
assert.deepEqual(tree(r.outside.find(s => s.id === 'termboss')), ['termboss', 'w8'])
assert.deepEqual(['w6', 'w7', 'w9', 'w10', 'w11'].map(id => r.outside.find(s => s.id === id).starter), ['shelf', undefined, undefined, 'bare', undefined])
assert.deepEqual([...r.interrupted, ...r.quiet].filter(s => s.behind).map(s => [s.title, s.id]).sort(), [['behind', 'behind3'], ['reportbehind', 'reportbehind2'], ['sleepbehind', 'sleepbehind2']])
assert.deepEqual([by.behind.id, by.behind.cut, by.behind.words], ['behind3', true, ''], 'the chat goes on under the id its record does not have yet')
assert.equal(by.boss.cut, false, 'a finished turn that waits for a worker is not cut')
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
assert.equal(by.woken.wokenAt, ms(3))
assert.deepEqual(names(by.woken.unanswered), ['cut off'])
assert.equal(by.agents.cut, false, 'a finished turn that waits is not cut')
const killed = ['a1', 'a10', 'a11', 'a14', 'a15', 'a16', 'a18', 'a4', 'a7', 'a8', 'a9', 'anamed-0f3']
assert.deepEqual(by.agents.agents.map(a => a.id).sort(), killed)
assert.ok(by.agents.agents.every(a => !a.again))
assert.deepEqual(by.agents.agents.filter(a => a.silent).map(a => a.id), ['a18'])
assert.deepEqual([by.waitsanswer.cut, by.waitsanswer.silent, by.waitscommand.cut], [true, true, false])
assert.deepEqual(names(by.waitscommand.background), ['night render'])
assert.deepEqual([names(by.restarted.background), by.restarted.agents.map(a => a.id)], [['after the stop'], ['f3']])
const agentOf = (s, id) => s.agents.find(a => a.id === id)
assert.deepEqual(agentOf(by.agents, 'a8').unanswered.map(u => u.name), ['Bash'])
assert.deepEqual(names(agentOf(by.agents, 'a11').background), ['its render'])
assert.deepEqual(names(agentOf(by.agents, 'a15').background), ['moved', 'sent back', 'watching'])
assert.deepEqual(by.cleared.agents.map(a => a.id).sort(), ['b2', 'b3', 'b4'])
assert.equal(agentOf(by.cleared, 'b2').finished, true, 'finished after it was woken')
assert.equal(agentOf(by.cleared, 'b3').again, ms(6), 'the newer copy tells how it goes now')
assert.deepEqual(agentOf(by.cleared, 'b3').unanswered.map(u => u.at), [ms(-1)], 'only the call the crash cut off')
assert.deepEqual(agentOf(by.cleared, 'b4').unanswered.map(u => u.name), ['Read'], 'the calls of the newer copy')
assert.equal(by.cleared.id, 'new')
assert.deepEqual(names(by.cleared.background), ['before the clear'])
assert.deepEqual(by.prior.agents.map(a => [a.id, a.again, a.wroteOn]), [['d1', 0, false], ['d2', ms(4), ms(0.3)]])
assert.deepEqual(agentOf(by.prior, 'd2').unanswered.map(u => u.name), ['Bash'], 'the call of the old process, not the one made since')
assert.deepEqual(by.flow.runs, [{ id: 'wf_1-a', script: 'C:\\x\\flow.js', at: ms(-1), silent: false, again: 0, finished: false, saved: 1, started: 2, open: ['two'] }])
assert.equal(by.flow.wokenAt, Infinity, 'the line the app writes itself is not Claude working')
assert.equal(by.flow.words, 'running')
assert.deepEqual(by.flows.runs.map(w => [w.id, w.again, w.finished]), [['wf_young', 0, false], ['wf_silent', 0, false], ['wf_again', ms(4), true], ['wf_still', ms(5), false], ['wf_moved', ms(12), false], ['wf_cached', ms(3), true], ['wf_wroteon', 0, true], ['wf_relaunched', 0, false]])
assert.deepEqual(by.flows.runs.filter(w => w.silent).map(w => w.id), ['wf_silent'])
assert.equal(by.flows.wokenAt, ms(3), 'the first sign of life counts, in whichever transcript')
assert.deepEqual(names(by.shell.background), ['long check', 'marked', 'moved', 'sent back', 'silent', 'watching'])

// The app came back 13 hours after the crash: the same agents are lost.
const late = scan({ root, stores: [store], cut: cut + 13 * 60 * 60_000, died: cut, since, ended, tabs, hours: 3 })
const lateBy = byTitle(late)
assert.deepEqual(lateBy.agents.agents.map(a => a.id).sort(), killed.filter(id => id !== 'a9'), 'a9 handed back before this restart')
assert.deepEqual(lateBy.flow.runs.map(w => w.id), ['wf_1-a'])
assert.deepEqual(names(lateBy.shell.background), names(by.shell.background))
assert.deepEqual([lateBy.agents.agents, lateBy.flows.runs].map(l => l.filter(x => x.silent).map(x => x.id)), [['a18'], ['wf_silent']], 'silent before the crash, not before the restart')
assert.equal(lateBy.half.silent, false)
assert.ok(late.quiet.some(s => s.title === 'calm'), 'the hours count from the crash')
assert.deepEqual(late.outside.map(s => s.id).sort(), outside)

// The app had started only 5 minutes before: what the crash before that cut off is still lost.
const soon = byTitle(scan({ root, stores: [store], cut, since: cut - 5 * 60_000, hours: 3 }))
assert.deepEqual([soon.restarted.agents.map(a => a.id), agentOf(soon.agents, 'a18')], [['f3'], undefined])

// Without the app's store its sessions are still listed, only without titles.
assert.ok(['cut', 'agents', 'orphan'].every(id => scan({ root, stores: [], cut, since, hours: 3 }).outside.some(s => s.id === id && !s.unrecorded)))

const time = t => Date.parse(`2026-01-02T${t}`)
const log = ['2026-01-02 09:58:00 [info] Starting app {', '2026-01-02 09:59:00 [info] [process-memory] trigger=interval tree_rss_sum=3000MB', '2026-01-02 10:00:00 [info] Starting app {', 'x', '2026-01-02 11:00:00 [info] [process-memory] trigger=interval tree_rss_sum=4000MB', '2026-01-02 11:00:05 [warn] slow', '2026-01-02 20:01:00 [info] Starting app {', '2026-01-02 20:02:00 [info] ready'].join('\n')
const day = 24 * 60 * 60_000, nothing = { ended: new Map(), tabs: [] }
const last = { at: time('20:01:00'), died: time('11:00:05'), since: time('10:00:00'), crashed: time('09:59:00'), exact: true, ...nothing, tree: '4000 MB at 11:00:00' }
assert.deepEqual(restart(log), last)
assert.deepEqual(restart(log, time('20:06:00')), last, 'a time a little late still means that start')
assert.equal(restart(log, time('20:31:00')).at, time('20:31:00'), 'half an hour from that start is another crash')
assert.deepEqual(restart(log, time('10:00:00')), { ...last, at: time('10:00:00'), died: time('09:59:00'), since: time('09:58:00'), crashed: undefined, tree: '3000 MB at 09:59:00' })
assert.deepEqual(restart(log, time('12:00:00')), { ...last, at: time('12:00:00') }, 'the app has not come back yet')
assert.equal(restart('nothing here'), undefined)
assert.deepEqual(restart(log.replace('2026-01-02 20:01:00', `${'\0'.repeat(7000)}2026-01-02 20:01:00`)), last, 'a power loss leaves NUL bytes in the log')
// The log does not reach back to the start of the old instance: a day, or as far as the log goes.
const unknown = { crashed: undefined, exact: false, ...nothing, tree: undefined }
assert.deepEqual(restart('', 5), { at: 5, died: undefined, since: 5 - day, ...unknown })
const lines = (...rows) => rows.map(row => `2026-01-0${row}`).join('\n')
const cutLog = lines('2 09:00:00 [info] one', '2 11:00:00 [info] two', '2 11:01:00 [info] Starting app {')
assert.deepEqual(restart(cutLog), { at: time('11:01:00'), died: time('11:00:00'), since: time('11:00:00') - day, ...unknown })
assert.equal(restart(`2025-12-24 08:00:00 [info] zero\n${cutLog}`).since, Date.parse('2025-12-24T08:00:00'))
// The instance before was quit, so its end was no crash.
assert.equal(restart(log.replace('[info] [process-memory] trigger=interval tree_rss_sum=3000MB', '[info] willQuit: handler is ready for quit, so quitting')).crashed, undefined)
assert.equal(restart(log.replace('Starting app {\n2026-01-02 09:59:00', 'willQuit, so quitting\n2026-01-02 09:59:01')).crashed, time('09:59:01'), 'a quit that did not end it')
// What the old instance itself ended: a stop it only asked for and an end nobody asked for do not count, nor does its quit or anything of the instance before.
const talk = restart(lines('2 09:00:00 [info] Starting app {', '2 09:01:00 [info] Stopping session local_before', '2 09:01:01 [info] Session local_before query iterator completed', '2 10:00:00 [info] Starting app {',
  '2 10:01:00 [info] [CCD] Pausing session local_idle (idle_timeout)', '2 10:01:02 [info] Session local_idle query iterator completed', '2 10:02:00 [info] Stopping session local_shut', '2 10:02:01 [info] Session local_shut query iterator completed', '2 10:02:10 [info] Archived session local_shelf', '2 10:02:12 [info] Session local_shelf query iterator completed', '2 10:02:20 [info] Archived session local_idleshelf', '2 10:02:25 [info] Archived session local_back', '2 10:02:30 [info] Unarchived session local_back', '2 10:02:40 [info] Session local_back query iterator completed',
  '2 10:03:00 [info] [CCD] Skipping pause for session local_busy - remote control is active', '2 10:03:01 [info] Stopping session local_asked', '2 10:03:02 [info] Session local_died query iterator completed',
  '2 10:04:00 [info] [terminal] typing into local_idle::c1: typed after 709 ms', '2 10:05:00 [info] [terminal] typing into local_idle::c2: typed after 5 ms', '2 10:06:00 [info] Shell PTY for session local_idle::c1 exited (stale \u2014 already replaced)', '2 10:07:00 [info] [terminal] typing into local_idle::c1: typed after 5 ms', '2 10:08:00 [info] Shell PTY for session local_idle::c1 exited (stale \u2014 already replaced)',
  '2 11:00:00 [info] [CCD] Stopping 2 active session(s) on quit', '2 11:00:00 [info] Stopping session local_quit', '2 11:00:01 [info] Session local_quit query iterator completed', '2 11:01:00 [info] Starting app {'))
assert.deepEqual(talk.ended, new Map([['local_idle', time('10:01:03')], ['local_shut', time('10:02:02')], ['local_shelf', time('10:02:13')], ['local_idleshelf', time('10:02:21')], ['local_back', time('10:02:26')]]))
assert.deepEqual(talk.tabs, [{ tab: 'local_idle::c1', at: time('10:04:00'), closed: time('10:06:01') }, { tab: 'local_idle::c2', at: time('10:05:00') }, { tab: 'local_idle::c1', at: time('10:07:00'), closed: time('10:08:01') }])

// The command itself, in a repository whose fsmonitor setting names a program.
const local = min => { const d = new Date(cut + min * 60_000); return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace('T', ' ') }
const logFile = path.join(dir, 'main.log')
const min = t => (t - cut) / 60_000
const events = [[-420, 'Starting app {'], [-2, '[process-memory] trigger=interval tree_rss_sum=4000MB'], [-1, 'nothing that matters'], [-60, 'Archived session local_unshelved'], [-50, 'Unarchived session local_unshelved'], [-0.6, 'Session local_unshelved query iterator completed'], ...[...ended].flatMap(([id, t]) => [[min(t) - 0.1, `${{ local_paused: 'Pausing', local_restarted: 'Stopping' }[id] ?? 'Archived'} session ${id}`], [min(t), `Session ${id} query iterator completed`]]),
  ...tabs.flatMap(x => [[min(x.at), `[terminal] typing into ${x.tab}: typed after 9 ms`], ...x.closed ? [[min(x.closed), `Shell PTY for session ${x.tab} exited (stale)`]] : []])]
  .sort((a, b) => a[0] - b[0]).map(([t, text]) => `${local(t)} [info] ${text}\n`).join('')
fs.writeFileSync(logFile, `${local(-430)} [info] cut off\n${events}${local(-0.5)} [info] last words\n${'\0'.repeat(7000)}${local(0)} [info] Starting app {\n`)
execFileSync('git', ['init', '-q', dir])
execFileSync('git', ['-C', dir, 'config', 'core.fsmonitor', 'echo ran > fsmonitor-ran; false'])
const here = ['--root', root, '--store', store, '--log', logFile]
const command = (...args) => execFileSync(process.execPath, [fileURLToPath(new URL('./scan.mjs', import.meta.url)), ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const run = (...more) => command(...more, ...here)
const out = run()
for (const line of [`App came back at ${local(0)}. Last line of the old instance: ${local(-0.5)}. Memory of the app and its children: 4000 MB at ${local(-2).slice(11)}.`, `The old instance started at ${local(-420)}: everything`, `ended without a quit too, at ${local(-430)}: run this again with --at "${local(-420)}"`, 'INTERRUPTED: 28 app sessions, 10 outside the app, 23 agents, 12 workers', 'this is transcript behind3, which its record in the app does not have: a message', '(desktop app)  orphan\n', 'no readable record in the app: it may have been deleted\n   folder', 'worker (claude -p)  w12\n', 'ARCHIVED, cut off too, not in the counts: gone  local_gone, shelvedbehind  local_shelvedbehind\n', 'no result: Bash "save the file"', 'agent a4 "job a4": dead\n     no result: Bash', `agent a8 "job a8": dead, wrote until ${local(0.3).slice(11)}\n     no result: Bash`, `not woken, wrote until ${local(0.3).slice(11)}`, '(terminal)  term\n', `(claude -p)  w6\n   cut mid-turn, last entry ${local(-2)}; not woken\n   started by session shelf, which is not listed\n`,
  `   turn finished, still waiting, last entry ${local(-14)}; not woken\n`, `\n   worker (claude -p)  w1\n      cut mid-turn, last entry ${local(-2)}; not woken\n      folder`, `\n   turn finished, still waiting, last entry ${local(-399)}`, 'workflow wf_silent: dead, silent since', '\n   worker (terminal)  w2b\n      turn finished, still waiting', '\n      worker (claude -p)  w3\n         cut mid-turn', '      no result: Bash "its build"',
  `cut mid-turn, silent since ${local(-399).slice(5, 16)}, may have ended before the crash, last entry`, `agent a18 "job a18": dead, silent since ${local(-190).slice(5, 16)}, may have ended before the crash\n     no result: Read "" (${local(-190).slice(11)})\n   last words`,
  '- reportbehind  local_reportbehind (transcript reportbehind2, which its record in the app does not have): I wait', '- calm  local_calm: All done.', 'NOTHING OPEN: 10, and 4 silent for more than 3 hours before the crash (--hours lists them).', 'agent a11 "job a11": dead\n     background, no end seen: Bash "its render"', 'local_broken.json', 'agent b2 "job b2": finished since', 'agent b3 "job b3": running again', 'workflow wf_1-a: dead\n     1 of 2 results saved; open: two', 'workflow wf_again: finished since\n   workflow', 'workflow wf_wroteon: dead\n     0 of 0', 'workflow wf_still: running again', ' uncommitted)', 'background, no end seen: Bash "long check"']) {
  assert.ok(out.includes(line), `${line}\nis not in\n${out}`)
}
assert.ok(out.indexOf('workflow wf_silent') > out.indexOf('workflow wf_relaunched'))
assert.equal(run('--at', local(3).slice(0, 16)).split('\n')[0], out.split('\n')[0])
assert.match(run('--store', path.join(dir, 'nowhere')), /No session store.*\n[^]*\(desktop app\)/)
assert.throws(() => run('--at', '18:32'), 'a time without a date is no time')
assert.throws(() => run('--at', local(0).slice(0, 10)), 'a date without a time is no time')
for (const wrong of ['6h', '0']) assert.throws(() => run('--hours', wrong))
for (const name of ['--at', '--hours']) assert.throws(() => command(...here, name), 'an option without its value')
assert.ok(!run('--hours', '11').includes('silent for more than 11'))
// The start of the old instance is two files back, its last line in the one between.
fs.writeFileSync(path.join(dir, 'main2.log'), `${local(-440)} [info] first\n${local(-430.5)} [info] willQuit: handler is ready for quit, so quitting\n${local(-430)} [info] bye\n${events}`)
fs.writeFileSync(path.join(dir, 'main1.log'), `${local(-3 * 24 * 60)} [info] a file that starts long before\n${local(-0.5)} [info] last words {\n  more: 1\n`)
fs.writeFileSync(logFile, `${local(13 * 60)} [info] Starting app {\n`)
const rotated = run()
for (const line of ['agent a4 "job a4": dead\n', `Last line of the old instance: ${local(-0.5)}.`, `The old instance started at ${local(-420)}: everything`, 'worker (terminal)  t2\n']) assert.ok(rotated.includes(line), `${line}\nis not in\n${rotated}`)
assert.ok(!rotated.includes('ended without a quit'))
assert.ok(!rotated.includes('(terminal)  t1\n'), 'the tab closed two files back')
fs.rmSync(path.join(dir, 'main2.log'))
assert.ok(run().includes(`The log does not say when the old instance started: only what wrote since ${local(-3 * 24 * 60)} is listed.`))
assert.ok(!fs.existsSync(path.join(dir, 'fsmonitor-ran')), 'git status ran a program of the repository')

console.log('crash-recovery scan: all checks passed')

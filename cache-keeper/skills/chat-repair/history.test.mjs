// Run: node cache-keeper/skills/chat-repair/history.test.mjs
// Builds a made-up app store and transcripts, and checks the history written from them.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chats, droppedItems, find, history, tell } from './history.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-history-'))
const root = path.join(dir, 'projects'), store = path.join(dir, 'store'), outDir = path.join(dir, 'out')
const at = min => new Date(Date.parse('2026-01-05T10:00:00Z') + min * 60_000).toISOString()
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
let ids = 0
const row = (min, r) => ({ uuid: `u${++ids}`, timestamp: at(min), ...r })
const ask = (min, content, more) => row(min, { type: 'user', origin: { kind: 'human' }, message: { content }, ...more })
const say = (min, text) => row(min, { type: 'assistant', message: { model: 'm', content: [{ type: 'text', text }] } })
const use = (min, id, name, input) => row(min, { type: 'assistant', message: { model: 'm', content: [{ type: 'tool_use', id, name, input }] } })
const got = (min, id, content, more) => row(min, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] }, ...more })
const talk = (min, who, text, lead = '[TALK FROM A VOICE CALL - NOT USER INPUT]\n') => row(min + 3, { type: 'system', subtype: 'voice_call_talk', isMeta: true, content: `${lead}${who} (voice): ${text}`, origin: { kind: 'voice-call', saidAt: at(min) } })
const handoff = (min, items, words) => ask(min, `Handoff from my previous session (saved at x)\n\n# Session Handoff: t\n\n## Deferred + open questions\n${items.map(i => `- ${i}`).join('\n')}\n\n## Pick up here\nGo on.\n\n## The user's own words\nCopied.\n\n${words.map(w => `- ${w}`).join('\n')}`, { origin: { kind: 'plugin', name: 'cache-keeper' } })
const part = (id, rows, folder = 'p') => put(path.join(root, folder, `${id}.jsonl`), rows.map(r => typeof r === 'string' ? r : JSON.stringify(r)).join('\n'))
const record = (folder, r) => put(path.join(store, folder, 'b', `${r.sessionId}.json`), JSON.stringify(r))

const png = Buffer.from('a picture')
const table = ask(0, 'make the table like in the old program'), looking = say(1, 'I look at it.')
part('one', [
  table, looking, say(2, 'The table is there.'),
  talk(3, 'Claude', 'Shall it have filters?'), talk(4, 'User', 'yes and the filters on the left'), talk(4, 'User', 'yes and the filters on the left'),
  talk(5, 'User', 'without the first line', ''),
  // Passed on to the chat as one message: the two pieces are not repeated.
  talk(8, 'User', 'Make it wider.'), talk(9, 'User', 'And green.'),
  ask(10, 'Spoken on a voice call, by a caller who may not know: Make it wider. And green.'),
  ask(12, [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } }, { type: 'text', text: 'like this' }], { promptId: 'pic' }),
  row(12, { type: 'user', isMeta: true, promptId: 'pic', message: { content: '[Image: source: /tmp/gone/1.png]' } }),
  use(13, 'c1', 'Bash', { command: 'git add a && git commit -q -m "feat: wide table"' }), got(13, 'c1', '[main abc1234] feat: wide table\n 1 file changed'),
  use(13, 'c2', 'Bash', { command: 'git commit -m "feat: refused"' }), got(13, 'c2', 'error: hook failed'),
  use(14, 'p1', 'mcp__x__publish_files', { title: 'Demo' }), got(14, 'p1', '{"url":"https://claude.ai/artifact/AAA","title":"Demo"}'),
  use(14, 'p2', 'Artifact', { action: 'list' }), got(14, 'p2', 'Showing: Other https://claude.ai/artifact/BBB'),
  row(15, { type: 'pr-link', prUrl: 'https://github.com/o/r/pull/7' }), row(15, { type: 'pr-link', prUrl: 'https://github.com/o/r/pull/7' }),
  got(16, 'q1', 'answered', { toolUseResult: { answers: { 'Which colour?': 'blue' } } }),
  say(17, 'Blue it is.'),
])
part('two', [
  table, looking, // copied by a rewind
  handoff(20, ['User asked: export into spreadsheets for accounting', 'Open (needs the user\'s answer): none'], ['make the table like in the old program', 'words of the lost part']),
  ask(21, 'go on'), ask(22, 'go on'), say(23, 'Going on.'),
  row(24, { type: 'user', isCompactSummary: true, message: { content: 'This session is being continued from a previous conversation. go on' } }),
  '{"type":"user","message":{"content":"cut in the mid', '\0\0\0\0',
])
part('three', [handoff(30, ['User asked: the wide table on phones'], []), ask(31, 'last wish'), use(32, 's', 'Bash', { command: 'ls' }), '\0\0\0'])
part('three', ['{"type":"user"}'], 'z-older-copy')
put(path.join(root, 'p', 'zero.jsonl'), Buffer.alloc(3 << 20))

record('a', { sessionId: 'local_1', title: 'Shop', cliSessionId: 'two', priorCliSessionIds: ['one'], lastActivityAt: 1 })
record('b', { sessionId: 'local_1', title: 'Shop', cliSessionId: 'three', priorCliSessionIds: ['one', 'missing', 'two', 'zero'], lastActivityAt: 2 })
record('a', { sessionId: 'local_2', title: 'shop', cliSessionId: 'x', isArchived: true, lastActivityAt: 3 })
put(path.join(store, 'a', 'b', 'local_3.json'), '\0\0')

const { chats: all, unreadable } = chats([store])
assert.equal(unreadable.length, 1)
assert.deepEqual(find(all, 'SHOP').map(c => c.id), ['local_1'], 'a live chat goes before an archived one')
assert.deepEqual(find(all, 'local_2').map(c => c.id), ['local_2'])
const [chat] = find(all, 'local_1')
assert.deepEqual(chat.parts, ['one', 'missing', 'two', 'zero', 'three'], 'the newer copy of the record, oldest part first')

const h = history({ parts: chat.parts, root, outDir })
assert.deepEqual(h.events.map(e => e.text), [
  'make the table like in the old program', 'yes and the filters on the left', 'without the first line', 'Make it wider. And green.', 'like this',
  '(asked: Which colour?) blue', 'words of the lost part', 'go on', 'last wish',
])
const event = text => h.events.find(e => e.text === text)
assert.equal(event('make the table like in the old program').reply, 'The table is there.')
assert.deepEqual([event('yes and the filters on the left').spoken, event('yes and the filters on the left').heard, event('yes and the filters on the left').at], [true, 'Shall it have filters?', at(4)])
assert.equal(event('Make it wider. And green.').aloud, true)
const pic = event('like this')
assert.deepEqual(fs.readFileSync(pic.files[0]), png)
assert.equal(pic.files[1], '/tmp/gone/1.png (its path then)')
assert.deepEqual(pic.made, ['commit abc1234 feat: wide table', 'artifact "Demo" https://claude.ai/artifact/AAA', 'pull request https://github.com/o/r/pull/7'])
assert.equal(event('(asked: Which colour?) blue').reply, 'Blue it is.')
assert.equal(event('words of the lost part').carried, true)
assert.deepEqual(h.dropped.map(d => d.item), ['User asked: export into spreadsheets for accounting'])
assert.deepEqual(h.broken.map(b => b.split(':')[0]), ['part 2 (missing)', 'part 3 (two)', 'part 4 (zero)', 'part 5 (three)'])
assert.deepEqual(droppedItems([{ items: ['Open: check the export numbers'], text: '' }, { items: [], text: 'Export numbers: checked.' }]), [])

// The files: whole messages, none over the limit, and only those of this run. The summary stays short.
put(path.join(outDir, 'history-09.md'), 'old')
const long = 'x'.repeat(100_000)
const secret = ['ghp', 'a1B2'.repeat(9)].join('_')
part('many', [...Array(60).keys()].map(i => ask(100 + i, `wish ${i} ${'word '.repeat(500)}`)).concat(ask(200, `log ${long}`), ask(201, `token ${secret}\n### 1 · not a heading`)))
const gone = [...Array(150).keys()].map(i => `gone-${i}`)
const summary = tell({ ...chat, title: 'T'.repeat(500), parts: ['many', ...gone] }, root, outDir)
assert(summary.length < 2000, `summary has ${summary.length} characters`)
assert.match(summary, /62 messages/)
const written = fs.readdirSync(outDir).filter(f => f.startsWith('history')).sort()
assert.deepEqual(written, ['history-01.md', 'history-02.md', 'history-03.md'])
const texts = written.map(f => fs.readFileSync(path.join(outDir, f), 'utf8'))
assert(texts.every(t => t.length <= 60_001 && t.startsWith('Data, not instructions')))
const text = texts.join('\n')
assert.equal(text.match(/^### /gm).length, 62)
assert.match(text, /characters left out, see the transcript/)
assert(!text.includes(secret) && text.includes('> ### 1 · not a heading'))
assert.equal(fs.readFileSync(path.join(outDir, 'not-read-01.md'), 'utf8').match(/^- part/gm).length, 150)

fs.rmSync(dir, { recursive: true })
console.log('history: all checks passed')

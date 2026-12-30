// Run: claude plugin test hook-lane
import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'
import { join, matches, read1, register } from './register'

declare function setTimeout(handler: () => void, ms: number): number

const ROOT = '/plugins/context-mode/2.2.24'
const OWN = ['node', `${ROOT}/hook.mjs`, '--agent', 'claude-code']
const COMMAND = 'node "${CLAUDE_PLUGIN_ROOT}/hook.mjs" --agent claude-code'
const hook = (event: string, command = COMMAND, matcher?: string) => ({ event, type: 'command', command, ...(matcher ? { matcher } : {}) })
const HOOKS = [hook('PreToolUse', COMMAND, '^(Bash|Read)$'), hook('PostToolUse'), hook('PostToolUseFailure'), hook('SessionStart'), hook('UserPromptSubmit'), hook('PreToolUse', 'node other.mjs')]

// The kit gives an inline plugin neither a version nor command hooks, so admission is asked of the registered hooks themselves.
async function admit(over: object | object[], files: Record<string, string> = {}, isAtOnce = false) {
  const hooks: Record<string, (...a: unknown[]) => Promise<unknown>> = {}
  register(((event: string, fn: never) => { hooks[event] = fn; return { catch: () => {} } }) as never, {})
  const toasts: string[] = []
  const state: Record<string, any> = {}
  const $ = {
    state: { get: async (ref: { key: string }) => ({ value: state[ref.key], version: 0 }), set: async (ref: { key: string }, value: unknown) => { if (JSON.stringify(value).includes('unwritable')) throw new Error('disk full'); state[ref.key] = value; return { isSet: true, version: 1 } } },
    fs: { exists: async (path: string) => path in files, read: async (path: string) => files[path], write: async (path: string, text: string) => { files[path] = text } },
    env: { get: async (name: string) => (name === 'HOME' ? '/h' : undefined) }, session: { id: async () => 's1' },
    ui: { log: () => {}, toast: (text: string) => { toasts.push(text); throw new TypeError('no toasts here') } },
  }
  let passed: any
  let e: any
  const load = async (one: object) => {
    e = { name: 'context-mode', version: '2.2.24', root: 'C:\\plugins\\context-mode', provenance: 'context-mode@mine', provides: { hooks: HOOKS, skills: ['a'] }, ...one }
    await hooks['plugin.register']?.($, e, (x: unknown) => { passed = x; return { allow: true } })
  }
  if (isAtOnce) await Promise.allSettled([over].flat().map(load))
  else for (const one of [over].flat()) await load(one)
  for (let i = 0; i < 2; i++) await hooks['session.start']?.($, { cwd: '/' }, () => ({ cwd: '/' }))
  return { e, passed, toasts, state, files }
}

// First in this file: the read counts only while the module does not know the guards yet, and its variables last from test to test.
test('a plugin that registers during a slow first read of the state keeps its guards', async () => {
  const hooks: Record<string, any> = {}
  register(((event: string, handler: any) => { hooks[event] ??= handler; return { catch: () => {} } }) as never, {})
  let stored: any
  let answer: any
  const $ = {
    state: {
      get: ({ key }: { key: string }) => (key === 'guards' && !answer ? new Promise((ok) => { answer = ok }) : Promise.resolve({ value: key === 'guards' ? stored : undefined, version: 0 })),
      set: async (_: unknown, value: unknown) => { stored = value; return { isSet: true, version: 1 } },
    },
    fs: { exists: async () => true, read: async () => '{}' }, ui: { log: () => {} },
  }
  const start = hooks['session.start']($, {}, () => {})
  await pause()
  await hooks['plugin.register']($, { ...GUARDED, provides: { hooks: [python('C:/g/a.py')] } }, () => {})
  answer({ value: undefined, version: 0 })
  await start
  stored = undefined
  await hooks['classic.SessionStart']($, {}, () => {})
  expect(stored?.value.map((g: any) => g.script)).toEqual(['C:/g/a.py'])
})
test('a tested version loses its three tool hooks and nothing else, without a word', async () => {
  const { passed, toasts } = await admit({})
  expect(passed.provides).toEqual({ hooks: HOOKS.slice(3), skills: ['a'] })
  expect(toasts).toEqual([])
})

test('an untested version is left whole, and the person is told once', async () => {
  const { e, passed, toasts } = await admit({ version: '2.3.0' })
  expect(passed).toEqual(e)
  expect(toasts).toEqual(['Hook Lane is idle: context-mode 2.3.0 is not tested yet, its hooks run as usual.'])
})

test('another plugin is left whole, whatever it runs', async () => {
  const { e, passed, toasts } = await admit({ name: 'other' })
  expect(passed).toEqual(e)
  expect(toasts).toEqual([])
})

// The entry as `claude plugin validate` and plugin.register list a hook started without a shell.
const python = (file: string, over: object = {}) => ({ event: 'PreToolUse', matcher: 'Bash', type: 'command', command: 'python', args: [file], ...over })
const GUARDED = { name: 'my-guards', version: '1.0.0', root: 'C:\\plugins\\my-guards', provenance: 'my-guards@mine' }
const OPT_IN = 'C:/plugins/my-guards/hook-lane.json'

test('a plugin that asks for it loses its python guards and nothing else', async () => {
  const others = [python('C:/g/after.py', { event: 'PostToolUse' }), python('C:/g/a.py', { args: ['-m', 'a'] }), python('C:/g/a.py', { args: ['C:/g/a.py', '--strict'] }), hook('PreToolUse', 'python "C:/g/a.py"'), hook('PreToolUse', 'rtk'), python('C:/g/a.py', { command: 'python3' })]
  const { passed, state } = await admit({ ...GUARDED, provides: { hooks: [python('C:\\g\\a.py'), ...others, python('${CLAUDE_PLUGIN_ROOT}/b.py', { matcher: undefined })], skills: ['a'] } }, { [OPT_IN]: '{"own":{"b.py":"merge"}}' })
  expect(passed.provides).toEqual({ hooks: others, skills: ['a'] })
  expect(state.guards.value).toEqual([{ plugin: 'my-guards', from: 'my-guards@mine', root: 'C:/plugins/my-guards', script: 'C:/g/a.py', matcher: 'Bash' }, { plugin: 'my-guards', from: 'my-guards@mine', root: 'C:/plugins/my-guards', script: 'C:/plugins/my-guards/b.py', own: 'merge' }])
})

test('a plugin that does not ask, or asks in a file nobody can read, or has a matcher that is no pattern, is left whole', async () => {
  const hooks = [python('C:/g/a.py', { matcher: 'Bash.*' })]
  for (const [files, own] of [[{}, hooks], [{ [OPT_IN]: '{ broken' }, hooks], [{ [OPT_IN]: '{}' }, [python('C:/g/a.py', { matcher: '(' })]]] as [Record<string, string>, object[]][]) {
    const { e, passed, state } = await admit({ ...GUARDED, provides: { hooks: own } }, files)
    expect(passed).toEqual(e)
    expect(state.guards?.value ?? []).toEqual([])
  }
})

test('a guard whose place only the command hook knows stays one', async () => {
  const hooks = ['${CLAUDE_PROJECT_DIR}/a.py', './a.py', 'a.py', 'C:a.py', '${CLAUDE_PLUGIN_ROOT}/${HOME}/a.py'].map((file) => python(file))
  const { e, passed } = await admit({ ...GUARDED, provides: { hooks } }, { [OPT_IN]: '{}' })
  expect(passed).toEqual(e)
})

// From the engine's types: a call of Code Mode's own tool reaches only a hook whose matcher spells its name.
test('the lane listens for the tool of Code Mode by name, for the guards of every tool', () => {
  const named: unknown[] = []
  register(((event: string, matcher: unknown, fn?: unknown) => { if (fn) named.push([event, matcher]); return { catch: () => {} } }) as never, {})
  expect(named).toEqual([['classic.PreToolUse', { tool: 'REPL' }]])
})

test('a guard that names the tool of Code Mode stays a command', async () => {
  const hooks = ['REPL', 'Bash|REPL', '^(Bash|REPL)$'].map((matcher) => python('C:/g/a.py', { matcher }))
  const { e, passed } = await admit({ ...GUARDED, provides: { hooks } }, { [OPT_IN]: '{}' })
  expect(passed).toEqual(e)
})

// The variables of the module last from test to test, so each of these has a plugin name of its own.
const named = (name: string, folder = 'plugins', from = `${name}@mine`) => ({ ...GUARDED, name, root: `C:\\${folder}\\${name}`, provenance: from, provides: { hooks: [python('${CLAUDE_PLUGIN_ROOT}/a.py')] } })
const optIn = (...folders: string[]) => Object.fromEntries(folders.map((folder) => [`C:/${folder}/hook-lane.json`, '{}']))
const scripts = (state: Record<string, any>, name: string) => state.guards.value.filter((g: any) => g.plugin === name).map((g: any) => g.script)

test('a plugin of the same name from elsewhere leaves the guards of the first alone', async () => {
  const [one, other] = [named('twin'), named('twin', 'other', 'twin@other')]
  expect(scripts((await admit([one, { ...other, provides: { hooks: [] } }], optIn('plugins/twin'))).state, 'twin')).toEqual(['C:/plugins/twin/a.py'])
  expect(scripts((await admit([one, other], optIn('plugins/twin', 'other/twin'))).state, 'twin')).toEqual(['C:/plugins/twin/a.py', 'C:/other/twin/a.py'])
})

// Seen with two folders given to one chat by --plugin-dir: both come as <name>@inline.
test('two folders of one name given to the chat keep their guards both', async () => {
  const [one, two] = [named('folder', 'one', 'folder@inline'), named('folder', 'two', 'folder@inline')]
  const { state } = await admit([one, two, one], optIn('one/folder', 'two/folder'))
  expect(scripts(state, 'folder')).toEqual(['C:/two/folder/a.py', 'C:/one/folder/a.py'])
})

test('two plugins that register at the same time keep their guards both', async () => {
  const files = optIn('plugins/left', 'plugins/right', 'plugins/later')
  const { state } = await admit([named('left'), named('right')], files, true)
  const later = (await admit(named('later'), files)).state // empty before: what it holds of the two is what the mod remembers
  for (const name of ['left', 'right']) expect([scripts(state, name), scripts(later, name)]).toEqual(Array(2).fill([`C:/plugins/${name}/a.py`]))
})

test('a plugin whose guards cannot be written down does not hold up the next one', async () => {
  const { state } = await admit([named('unwritable'), named('next')], optIn('plugins/unwritable', 'plugins/next'), true)
  expect([scripts(state, 'unwritable'), scripts(state, 'next')]).toEqual([[], ['C:/plugins/next/a.py']])
})

test('a plugin that is updated or reloaded loses the guards it had', async () => {
  const updated = { ...named('newer'), root: 'C:\\plugins\\newer\\2' }
  const files = optIn('plugins/newer', 'plugins/newer/2')
  expect(scripts((await admit([named('newer'), updated], files)).state, 'newer')).toEqual(['C:/plugins/newer/2/a.py'])
  expect(scripts((await admit([updated, { ...updated, provides: { hooks: [] } }], files)).state, 'newer')).toEqual([])
})

// When the shared process hangs while a hook without one is under way, the engine unloads the mod, and the guards are off for the rest of the chat. Seen in a real one.
test('every hook has a catch that goes on, so that the mod is not unloaded', async () => {
  const caught: Record<string, unknown> = {}
  register(((event: string) => ({ catch: (fn: any) => { caught[event] = event === 'classic.PreToolUse' ? 'refuses' : fn({}, 'e', (e: unknown) => ['went on', e]) } })) as never, {})
  expect(caught).toEqual({ 'classic.PreToolUse': 'refuses', ...Object.fromEntries(['plugin.register', 'session.start', 'classic.SessionStart', 'classic.SubagentStart', 'tool.call', 'classic.PostToolUse', 'classic.PostToolUseFailure'].map((name) => [name, ['went on', 'e']])) })
})

test('matches: a list by name, anything else as a pattern found anywhere', () => {
  for (const [matcher, tool] of [[undefined, 'Bash'], ['*', 'Bash'], ['Bash', 'Bash'], ['Bash|Edit', 'Edit'], ['Bash, Edit', 'Edit'], ['Bash|.*navigate.*', 'mcp__browser__navigate'], ['mcp__.*_event', 'mcp__calendar__create_event_x'], ['Edit|.*x.*', 'NotebookEdit'], ['Task', 'Agent'], ['^Task$', 'Agent']] as const) expect(matches(matcher, tool), `${matcher} ${tool}`).toBe(true)
  for (const [matcher, tool] of [['Bash', 'BashOutput'], ['Bash|Edit', 'NotebookEdit'], ['^(Grep|Bash)$', 'BashOutput'], ['Task', 'TaskStop']] as const) expect(matches(matcher, tool), `${matcher} ${tool}`).toBe(false)
})

const contextMode = { name: 'context-mode', register(on: On) { on('session.end', (_$, e, next) => next(e)) } }
test('in the engine: the toast comes at the start of the chat', { plugins: [contextMode] }, async ($, on) => {
  let asked = 0
  on('plugin.register', () => ({ allow: true }))
  on('ui.log', () => ({ value: undefined }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('ui.toast', () => { asked++; return { value: undefined } })
  expect(await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })).toEqual({ cwd: '/w' })
  expect(asked).toBe(1)
})

const said = (code: number, stdout: string | object, stderr = '') => ({ code, stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout), stderr })
const specific = (o: object, hookEventName: string | undefined = 'PreToolUse') => ({ hookSpecificOutput: { hookEventName, ...o } })
const deny = specific({ permissionDecision: 'deny', permissionDecisionReason: 'json says' })
const allow = specific({ permissionDecision: 'allow' })
const updated = { updatedInput: { command: 'ls' } }

// Each answer was printed by a command hook in a real chat (2.1.358), and what stands beside it is what Claude Code made of it.
test('read1: what a command hook says before a call, with any exit code', () => {
  const table: [any, object][] = [
    [said(2, '', 'no\n'), { deny: 'no' }],
    [said(2, '', ''), { deny: 'No stderr output' }],
    [said(2, 'plain out'), { deny: 'No stderr output' }],
    [said(2, '{note} x', 'err'), { deny: 'err' }],
    [said(2, deny, 'err'), { deny: 'json says' }],
    [said(2, { decision: 'block', reason: 'top says' }, 'err'), { deny: 'top says' }],
    [said(2, { ...allow, hookSpecificOutput: { ...allow.hookSpecificOutput, ...updated } }, 'err'), { deny: 'err', ...updated }],
    [said(2, specific({ permissionDecision: 'ask' }), 'err'), { deny: 'err' }],
    [said(2, specific({ additionalContext: 'note' }), 'err'), { deny: 'err', additionalContext: ['note'] }],
    ...[0, 1, 3].flatMap((code): [any, object][] => [
      [said(code, deny), { deny: 'json says' }],
      [said(code, { decision: 'block', reason: 'top says' }), { deny: 'top says' }],
      [said(code, specific({ permissionDecision: 'ask', permissionDecisionReason: 'json says' })), { ask: 'json says' }],
      [said(code, allow), { allow: true }],
      [said(code, specific({ permissionDecision: 'allow', ...updated, additionalContext: 'note' })), { allow: true, ...updated, additionalContext: ['note'] }],
    ]),
    [said(0, { decision: 'approve' }), { allow: true }],
    [said(0, { decision: 'approve', ...deny }), { deny: 'json says' }],
    [said(0, { decision: 'block', reason: 'top says', ...allow }), { deny: 'top says' }],
    [said(0, { reason: 'top says', ...specific({ permissionDecision: 'deny' }) }), { deny: 'top says' }],
    [said(0, specific({ permissionDecision: 'deny' })), { deny: 'Blocked by hook' }],
    [said(0, { decision: 'block' }), { deny: 'Blocked by hook' }],
    [said(0, '\ufeff' + JSON.stringify(deny)), { deny: 'json says' }],
    [said(0, '\n\n  ' + JSON.stringify(deny) + '\n\n'), { deny: 'json says' }],
    [said(1, '', 'Traceback'), {}],
    [undefined, {}],
  ]
  for (const [answer, says] of table) expect(read1(answer, true), JSON.stringify(answer)).toEqual(says)
})

test('read1: what begins like JSON and is none are plain words', () => {
  for (const stdout of ['plain words', '', '{note} all is well', JSON.stringify(deny) + '\n' + JSON.stringify(deny), '{"suppressOutput": true}\n' + JSON.stringify(deny), 'a warning\n' + JSON.stringify(deny), JSON.stringify([deny])]) for (const code of [0, 1]) expect(read1(said(code, stdout), true)).toEqual({})
})

// Claude Code drops an answer whose form it does not know, and asks the person as if the hook had said nothing.
test('read1: an answer in a form Claude Code does not take permits nothing, and still refuses', () => {
  for (const wrong of [{ hookEventName: undefined }, { hookEventName: 'PostToolUse' }, { permissionDecisionReason: null }, { permissionDecisionReason: 5 }, { additionalContext: 5 }, { updatedInput: ['ls'] }]) {
    expect(read1(said(0, specific({ permissionDecision: 'allow', ...updated, ...wrong })), true), JSON.stringify(wrong)).toEqual({})
    expect(read1(said(0, specific({ permissionDecision: 'deny', ...wrong })), true).deny, JSON.stringify(wrong)).toEqual(expect.any(String))
  }
  for (const wrong of [{ suppressOutput: 'yes' }, { async: true }, { decision: 'perhaps' }]) expect(read1(said(0, { ...wrong, ...allow }), true), JSON.stringify(wrong)).toEqual({})
  expect(read1(said(0, { decision: 'approve', ...specific({ permissionDecision: 'perhaps' }) }), true)).toEqual({})
})

test('read1: a call the hook puts off is asked about, a mod has nothing nearer', () => {
  expect(read1(said(0, specific({ permissionDecision: 'defer' })), true)).toEqual({ ask: '' })
})

test('read1: what a command hook says after a call, with any exit code', () => {
  const table = (event: string): [any, object][] => [
    [said(2, '', 'err\n'), { block: 'err' }],
    [said(2, { decision: 'block', reason: 'json says' }, 'err'), { block: 'json says' }],
    [said(2, specific({ updatedToolOutput: 'short', additionalContext: 'note' }, event), 'err'), { block: 'err', updatedToolOutput: 'short', additionalContext: ['note'] }],
    ...[0, 1].flatMap((code): [any, object][] => [
      [said(code, { decision: 'block', reason: 'json says' }), { block: 'json says' }],
      [said(code, specific({ updatedToolOutput: 'short', additionalContext: 'note' }, event)), { updatedToolOutput: 'short', additionalContext: ['note'] }],
    ]),
    [said(1, '', 'err'), {}],
    [said(0, '{"suppressOutput":true}\n{"decision":"block","reason":"json says"}'), {}],
  ]
  for (const event of ['PostToolUse', 'PostToolUseFailure']) for (const [answer, says] of table(event)) expect(read1(answer, false), JSON.stringify(answer)).toEqual(says)
})

test('join: refusal over question over permission, whichever side says it', () => {
  expect(join({ allow: true }, { deny: 'mine' })).toEqual({ deny: 'mine' })
  expect(join({ ask: 'sure?' }, { deny: 'mine' })).toEqual({ deny: 'mine' })
  expect(join({ deny: 'theirs' }, { allow: true })).toEqual({ deny: 'theirs' })
  expect(join({ allow: true }, { ask: 'sure?' })).toEqual({ ask: 'sure?' })
  expect(join({ ask: 'sure?' }, { allow: true })).toEqual({ ask: 'sure?' })
  expect(join({}, { allow: true })).toEqual({ allow: true })
})

test("join: notes add up, and the other side's rewrite wins", () => {
  expect(join({ additionalContext: ['theirs'] }, { additionalContext: ['mine'] })).toEqual({ additionalContext: ['mine', 'theirs'] })
  expect(join({ updatedInput: { a: 1 }, updatedToolOutput: 'theirs', block: 'theirs' }, { updatedInput: { a: 2 }, updatedToolOutput: 'mine', block: 'mine' })).toEqual({ updatedInput: { a: 1 }, updatedToolOutput: 'theirs', block: 'theirs' })
  expect(join({}, { updatedInput: { a: 2 }, updatedToolOutput: 'mine', block: 'mine' })).toEqual({ updatedInput: { a: 2 }, updatedToolOutput: 'mine', block: 'mine' })
})

const TAKEN = { shape: 'taken-1', value: { root: ROOT, rules: [{ event: 'PreToolUse', matcher: '^(Bash|Read)$' }, { event: 'PostToolUse' }, { event: 'PostToolUseFailure' }] } }
// Which field of the world holds each key of the chat's state.
const SLOT = { taken: 'state', guards: 'guards', types: 'types' } as const

// The engine beneath, with context-mode's hooks already taken out: `helper` answers a question put to the held process,
// or says with `w.say` what the reader gets instead: pieces of an answer, the end of the process, an error.
function world(on: On, helper: ((body: any) => object | void) | Error) {
  const pieces: { piece: object | Error; by?: string }[] = [] // `by`: the helper it comes from, else the newest reader gets it
  const wakes: (() => void)[] = []
  const w = {
    clock: mock.clock(on), opened: [] as string[][], ran: [] as string[][], given: [] as any[], killed: [] as string[], own: said(2, '', 'own command says no'), tools: 0,
    state: TAKEN as unknown, guards: undefined as unknown, types: undefined as unknown, plugins: [{ name: 'context-mode', state: 'loaded' }], agentType: undefined as string | undefined, closed: 0, ended: 0, sent: 0, limits: [] as unknown[], readers: [] as string[], starting: undefined as Promise<void> | undefined, info: undefined as Promise<void> | undefined, beside: undefined as Promise<void> | undefined, env: undefined as Promise<void> | undefined,
    files: {} as Record<string, string>, toasts: [] as string[], isFull: false, isGone: false, isCut: false, unread: 0, // so many reads of the state fail
    say(piece: object | Error, by?: string) { pieces.push({ piece, by }); wakes.splice(0).reverse().forEach(wake => wake()) },
  }
  mock.env(on, { USERPROFILE: 'C:\\Users\\x' })
  on('plugin.register', () => ({ allow: true }))
  on('fs.exists', (_$, e) => ({ value: slashes(e.path) in w.files }))
  on('fs.read', (_$, e) => ({ value: w.files[slashes(e.path)] }) as never)
  on('fs.write', (_$, e) => { if (w.isFull) throw new Error('disk full'); w.files[slashes(e.path)] = e.text!; return { value: undefined } })
  on('ui.toast', (_$, e) => { w.toasts.push(e.text); return { value: undefined } })
  on('state.get', (_$, e) => (w.unread-- > 0 ? { deny: 'no state' } : { value: { value: e.plugin === 'hook-lane' ? w[SLOT[e.key as 'taken']] : w.plugins, version: 1 } }) as never)
  on('state.set', (_$, e) => { w[SLOT[e.key as 'taken']] = e.value; return { value: { isSet: true, version: 2 } } as never })
  on('ui.log', () => ({ value: undefined }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: '/w' }))
  on('session.info', async () => { await w.info; return { value: { transcriptPath: '/t.jsonl', agentType: w.agentType } } as never })
  on('process.hookEnv', async () => { await w.env; return { value: { FROM: 'the engine' } } })
  on('process.open', async (_$, e) => {
    if (helper instanceof Error) throw helper
    w.opened.push([...e.argv])
    await w.starting
    return { value: {} }
  })
  on('process.send', (_$, e) => {
    const { id, body, session, cwd, script, root } = JSON.parse(e.text)
    w.sent++
    w.readers.push((e as any).token)
    const answer = (helper as (body: any) => object | void)({ ...JSON.parse(body), session, id, folder: cwd, script, root })
    if (answer) w.say({ stream: 'stdout', text: JSON.stringify({ id, ...answer }) + '\n' }, (e as any).token)
    return { value: undefined }
  })
  on('process.read', async (_$, e) => {
    const mine = () => pieces.findIndex(({ by }) => !by || by === (e as any).token)
    while (mine() < 0) await new Promise<void>(ok => { wakes.push(ok) })
    const [{ piece }] = pieces.splice(mine(), 1) as [{ piece: object | Error }]
    if (piece instanceof Error) throw piece
    return { value: piece } as never
  })
  on('process.close', () => { w.closed++; return { value: undefined } })
  on('process.end', () => { w.ended++; return { value: undefined } })
  on('process.signal', (_$, e) => { w.killed.push(e.signal); return { value: undefined } })
  on('process.run', (_$, e) => {
    if (w.isGone) throw new Error('no such program')
    w.ran.push([...e.argv])
    w.limits.push(e.init?.timeoutMs)
    w.given.push({ ...JSON.parse(e.init?.stdin ?? 'null'), env: e.init?.env })
    return { value: { exitCode: w.own.code, stdout: w.own.stdout, stderr: w.own.stderr, isStdoutTruncated: w.isCut, isStderrTruncated: false } }
  })
  on('tool.call', () => { w.tools++; return { result: {}, text: 'ran' } as never })
  on('classic.PreToolUse', async () => { await w.beside; return {} })
  on('classic.PostToolUse', () => ({ additionalContext: ['theirs'] }))
  on('classic.PostToolUseFailure', () => ({ additionalContext: ['theirs'] }))
  on('classic.SessionStart', () => ({}))
  on('classic.SubagentStart', () => ({}))
  return w
}
const slashes = (path: string) => path.replaceAll('\\', '/')
const bash = ($: Engine, command = 'ls') => $.tool.call({ tool: 'Bash', command }) as Promise<{ isError?: true; text?: string }>

test('the helper of this mod is asked, and its verdict counts', async ($, on) => {
  const asked: any[] = []
  const w = world(on, body => {
    asked.push(body)
    return body.hook_event_name === 'PreToolUse' ? said(2, '', 'helper says no') : said(0, specific({ updatedToolOutput: 'short', additionalContext: 'mine' }, 'PostToolUse'))
  })
  await $.classic.SubagentStart({ agent_id: 'a1', agent_type: 'Explore' })
  const refused = await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' }) as { isError?: true; text?: string }
  expect(refused.isError).toBe(true)
  expect(refused.text).toContain(`PreToolUse:Bash hook error: [${OWN.join(' ')}]: helper says no`)
  expect(await $.classic.PostToolUse({ tool_name: 'Bash', tool_input: { command: 'ls' }, tool_response: 'long', tool_use_id: 't1' })).toEqual({ updatedToolOutput: 'short', additionalContext: ['mine', 'theirs'] })
  expect(asked.map(b => [b.hook_event_name, b.tool_name, b.tool_input, b.session])).toEqual([['PreToolUse', 'Bash', { command: 'ls' }, 's1'], ['PostToolUse', 'Bash', { command: 'ls' }, expect.any(String)]])
  expect([asked[0].cwd, asked[0].folder, asked[0].agent_id, asked[0].agent_type]).toEqual(['/w', '/w', 'a1', 'Explore'])
  expect(w.opened.length, 'one helper for both').toBe(1)
  expect(w.opened[0]?.[1]).toMatch(/\/helper\/ctxhost\.mjs$/)
  expect(w.opened[0]?.[2]).toBe(`${ROOT}/hook.mjs`)
  expect(w.ran, 'the own command').toEqual([])
  expect(w.tools).toBe(0)
})

test('a tool context-mode has no hook for goes by without a question', async ($, on) => {
  const w = world(on, () => said(2, '', 'no'))
  await $.tool.call({ tool: 'Write', file_path: '/w/a', content: '' })
  expect([w.opened.length, w.ran.length, w.tools]).toEqual([0, 0, 1])
})

test("the plugin's own command is asked when the hook crashed in the helper", async ($, on) => {
  let isBroken = true
  const w = world(on, () => (isBroken ? { failed: 'Error: x' } : said(0, '')))
  expect((await bash($)).text).toContain('own command says no')
  expect(w.ran).toEqual([OWN])
  isBroken = false
  expect((await bash($)).text, 'the next one is the helper again').toBe('ran')
  expect(w.ran.length).toBe(1)
})

test("the plugin's own command is asked when the helper cannot start", async ($, on) => {
  const w = world(on, new Error('spawn failed'))
  expect((await bash($)).text).toContain('own command says no')
  expect(w.ran).toEqual([OWN])
  expect(w.given.map(b => [b.hook_event_name, b.tool_name, b.tool_input, b.env]), 'and it gets the question and the environment').toEqual([['PreToolUse', 'Bash', { command: 'ls' }, { FROM: 'the engine', CLAUDE_PLUGIN_ROOT: ROOT }]])
})

test('a call that failed is answered too', async ($, on) => {
  const w = world(on, body => said(0, specific({ additionalContext: `mine on ${body.error}` }, 'PostToolUseFailure')))
  expect(await $.classic.PostToolUseFailure({ tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: 't1', error: 'Exit code 1' })).toEqual({ additionalContext: ['mine on Exit code 1', 'theirs'] })
  expect(w.ran).toEqual([])
})

test('an answer that comes in two pieces is one answer', async ($, on) => {
  const w = world(on, ({ id }) => {
    const text = JSON.stringify({ id, ...said(2, '', 'helper says no') }) + '\n'
    w.say({ stream: 'stdout', text: text.slice(0, 20) })
    w.say({ stream: 'stdout', text: text.slice(20) })
  })
  expect((await bash($)).text).toContain('helper says no')
  expect(w.ran).toEqual([])
})

test("the plugin's own command is asked when the helper ends in the middle, and the next call starts a new one", async ($, on) => {
  let isEnding = true
  const w = world(on, () => (isEnding ? w.say({ exit: { code: 1, signal: null } }) : said(0, '')))
  expect((await bash($)).text).toContain('own command says no')
  isEnding = false
  expect((await bash($)).text).toBe('ran')
  expect([w.opened.length, w.ran.length]).toEqual([2, 1])
})

test('half an answer of a helper that is gone does not stand before the answers of the next', async ($, on) => {
  let isEnding = true
  const w = world(on, () => (isEnding ? (w.say({ stream: 'stdout', text: '{"id":' }), w.say({ exit: { code: 1, signal: null } })) : said(2, '', 'helper says no')))
  await bash($)
  isEnding = false
  expect((await bash($)).text).toContain('helper says no')
  expect(w.ran.length).toBe(1)
})

test('a helper that cannot be read any more is closed, not left behind', async ($, on) => {
  const w = world(on, () => w.say(new Error('the call that read it was interrupted')))
  expect((await bash($)).text).toContain('own command says no')
  expect(w.closed).toBe(1)
})

test('a question given up while the helper starts is not put to it as well, and a helper that hangs is killed', { timeoutMs: 20_000 }, async ($, on) => {
  const asked: string[] = []
  const w = world(on, body => { asked.push(body.tool_input.command); if (body.tool_input.command !== 'hang') return said(0, '') })
  let started = () => {}
  w.starting = new Promise(ok => { started = ok })
  const tooLong = async (command: string) => {
    const call = bash($, command)
    await new Promise<void>(ok => setTimeout(ok, 5_100)) // the limit is counted on Date.now, which a test can neither move nor replace
    await w.clock.advance(5_000)
    expect((await call).text).toContain('own command says no')
  }
  await tooLong('first')
  started()
  expect((await bash($, 'second')).text).toBe('ran')
  expect(asked).toEqual(['second'])
  expect(w.killed).toEqual([])
  await tooLong('hang')
  expect(w.killed).toEqual(['SIGKILL'])
})

test('/clear empties the state of the chat; what was taken out is written there again', async ($, on) => {
  const w = world(on, () => said(0, ''))
  await bash($)
  w.state = undefined
  await $.classic.SessionStart({ source: 'clear' })
  expect(w.state).toEqual(TAKEN)
})

// A hook above that does not wait for the rest aborts what still runs beneath it, as an interrupt does.
const hasty = {
  name: 'hasty',
  register(on: On) {
    on('tool.call', async ($, e: any, next) => {
      if (!e.command?.startsWith('stopped')) return next(e)
      void next(e)
      await $.clock.sleep(e.command === 'stopped too' ? 60 : 50)
      return { result: {}, text: 'stopped' } as never
    })
  },
}
const pause = () => new Promise<void>(ok => setTimeout(ok, 20))

test('an interrupt ends the helper: nobody answers that question, others waiting ask the own command, the next call starts a new one', { plugins: [hasty] }, async ($, on) => {
  const w = world(on, body => { if (body.tool_input.command === 'next') return said(0, '') })
  const calls = [bash($, 'stopped'), bash($, 'stopped too')]
  const other = $.classic.PostToolUse({ tool_name: 'Bash', tool_input: { command: 'other' }, tool_response: 'long', tool_use_id: 't1' })
  while (w.sent < 3) await pause()
  let go = () => {}
  w.env = new Promise(ok => { go = ok })
  await w.clock.advance(50)
  await w.clock.advance(10) // the interrupt of the second one comes a moment later, as in Claude Code
  go()
  expect(await other).toEqual({ block: 'own command says no', additionalContext: ['theirs'] })
  await Promise.all(calls)
  expect(w.given.map(b => b.tool_input.command)).toEqual(['other'])
  expect(w.killed).toEqual(['SIGKILL'])
  expect((await bash($, 'next')).text).toBe('ran')
  expect(w.opened.length).toBe(2)
  expect(Object.keys(w.files), 'an interrupt is no failure').toEqual([])
})

test('an interrupt before the question went out asks nobody, one after the answer leaves the helper alone', { plugins: [hasty] }, async ($, on) => {
  const asked: string[] = []
  const w = world(on, body => { asked.push(body.tool_input.command); return said(0, '') })
  const stopIn = async (gate: 'info' | 'starting' | 'beside') => {
    let go = () => {}
    w[gate] = new Promise(ok => { go = ok })
    const call = bash($, `stopped ${gate}`)
    await pause()
    await w.clock.advance(50)
    await call
    go()
    await pause()
  }
  await stopIn('info')
  expect(w.opened.length).toBe(0)
  await stopIn('starting')
  await bash($, 'next')
  const { length } = w.opened
  await stopIn('beside')
  await bash($, 'last')
  expect(asked).toEqual(['next', 'stopped beside', 'last'])
  expect([w.given, w.killed, w.opened.length]).toEqual([[], [], length])
})

const LOG = 'C:/Users/x/.claude/mods-data/hook-lane/failures-s1.jsonl'
const logged = (w: { files: Record<string, string> }) => (w.files[LOG] ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l))

test('every failure of the helper leaves a line, without the command, and the person is told once', async ($, on) => {
  let answer: object = { failed: 'Error: x' }
  const w = world(on, () => answer)
  await bash($, 'echo private')
  await pause()
  await bash($, 'echo private')
  await pause()
  expect(logged(w)).toEqual([1, 2].map(() => ({ at: expect.any(String), hook: 'context-mode', event: 'PreToolUse', tool: 'Bash', why: 'Error: x', own: 'answered' })))
  expect(w.files[LOG]).not.toContain('private')
  expect(w.toasts).toEqual([`Hook Lane: a helper failed, the hook's own command was asked instead. Noted in ${LOG}`])
  answer = said(0, '')
  await bash($)
  await pause()
  expect(logged(w).length, 'an answer leaves none').toBe(2)
})

test('the line says when the own command failed as well', async ($, on) => {
  const w = world(on, new Error('spawn failed'))
  w.isGone = true
  expect((await bash($)).text).toBe('ran')
  await pause()
  expect(logged(w).map(l => [l.why, l.own])).toEqual([[expect.stringContaining('process.open'), expect.stringMatching(/^failed: .*process\.run/)]])
})

test('a helper that ends while nobody asks it leaves a line too, without what it or a program of the hook printed', async ($, on) => {
  const w = world(on, () => said(0, ''))
  await bash($)
  w.say({ stream: 'stderr', text: 'child says: echo private' })
  w.say({ exit: { code: 134, signal: null } })
  await pause()
  expect(logged(w)).toEqual([{ at: expect.any(String), hook: 'context-mode', why: 'the helper is gone (code 134)' }])
})

test('an answer that is no JSON is asked for again, and the line does not quote it', async ($, on) => {
  const w = world(on, () => said(0, '{private_word'))
  expect((await bash($)).text).toContain('own command says no')
  await pause()
  expect(logged(w).map(l => [l.why, l.own])).toEqual([['an answer that is no JSON', 'answered']])
})

test('a line of the helper that is no JSON ends it, and is not quoted', async ($, on) => {
  const w = world(on, () => w.say({ stream: 'stdout', text: 'private_word\n' }))
  expect((await bash($)).text).toContain('own command says no')
  await pause()
  expect([logged(w).map(l => l.why), w.closed]).toEqual([['an answer that is no JSON'], 1])
})

test('the record keeps what stands there and never more than 200 lines', async ($, on) => {
  const w = world(on, () => ({ failed: 'Error: x' }))
  w.files[LOG] = '{"old":1}\n'.repeat(200)
  await Promise.all([bash($), bash($)])
  await pause()
  expect([logged(w).length, logged(w).filter(l => l.why).length]).toEqual([200, 2])
})

test('a record that cannot be written changes nothing for the call', async ($, on) => {
  const w = world(on, () => ({ failed: 'Error: x' }))
  w.isFull = true
  expect((await bash($)).text).toContain('own command says no')
  await pause()
  expect(w.ran.length).toBe(1)
})

/** An answer of the helper with nothing to say, as the lane reads it. */
const line = (id: number | undefined) => ({ stream: 'stdout', text: JSON.stringify({ id, ...said(0, '') }) + '\n' })
const guard = (name: string, over: object = {}) => ({ plugin: 'my-guards', from: 'my-guards@mine', root: '/g', script: `/g/${name}.py`, matcher: 'Bash', ...over })
function guarded(on: On, helper: ((body: any) => object | void) | Error, ...guards: object[]) {
  const w = world(on, helper)
  w.state = undefined
  w.guards = { shape: 'guards-2', value: guards }
  w.plugins.push({ name: 'my-guards', state: 'loaded' })
  return w
}

test('each guard of the tool is asked in the held python, and one refusal is enough', async ($, on) => {
  const asked: any[] = []
  const w = guarded(on, body => { asked.push(body); return body.script === '/g/b.py' ? said(0, specific({ permissionDecision: 'deny', permissionDecisionReason: 'b says no' })) : said(0, specific({ additionalContext: 'note' })) }, guard('a'), guard('b'), guard('c', { matcher: 'Edit' }))
  w.agentType = 'keeper'
  const refused = await bash($, 'rm x')
  expect([refused.isError, refused.text]).toEqual([true, expect.stringContaining('PreToolUse:Bash hook error: b says no')])
  expect(asked.map(b => [b.script, b.root, b.session, b.folder])).toEqual([['/g/a.py', '/g', 's1', '/w'], ['/g/b.py', '/g', 's1', '/w']])
  const { id, script, root, session, folder, ...body } = asked[0]
  expect(body, 'what a command hook reads').toEqual({ session_id: 's1', transcript_path: '/t.jsonl', cwd: '/w', agent_type: 'keeper', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'rm x' }, tool_use_id: expect.any(String) })
  expect([w.opened.map(argv => [argv[0], argv[1]?.split('/').pop(), argv.length]), w.ran]).toEqual([[['python', 'pyhost.py', 2]], []])
})

// Seen with a real MCP tool: the event names the tool in `tool`, so an argument of that name comes in `$shadowed`.
test('an argument named like a field of the event reaches the guard under its own name', async ($, on) => {
  let input: unknown
  guarded(on, body => { input = body.tool_input; return said(0, '') }, guard('a', { matcher: 'mcp__.*' }))
  await $.tool.call({ tool: 'mcp__big__rows', q: 'x', $shadowed: { tool: 'hammer' } } as never)
  expect(input).toEqual({ q: 'x', tool: 'hammer' })
})

test('context-mode and a guard are asked side by side, each in its own helper', async ($, on) => {
  const w = guarded(on, body => (body.script ? said(0, '') : said(2, '', 'context-mode says no')), guard('a'))
  w.state = TAKEN
  expect((await bash($)).text).toContain('context-mode says no')
  expect(w.opened.map(argv => argv[0])).toEqual(['node', 'python'])
})

test("a subagent's guard knows its type, also after the worker restarted and forgot it", async ($, on) => {
  const asked: any[] = []
  const w = guarded(on, body => { asked.push([body.agent_id, body.agent_type]); return said(0, '') }, guard('a'))
  w.types = { shape: 'types-1', value: { a0: 'older' } }
  w.agentType = 'keeper'
  await bash($)
  await $.classic.SubagentStart({ agent_id: 'a1', agent_type: 'Explore' })
  for (const agentId of ['a1', 'a0']) await $.tool.call({ tool: 'Bash', command: 'ls', agentId })
  expect(asked).toEqual([[undefined, 'keeper'], ['a1', 'Explore'], ['a0', 'older']])
  expect(w.types).toEqual({ shape: 'types-1', value: { a0: 'older', a1: 'Explore' } })
})

test('a call with the word a guard names gets a process of its own, which is no failure', async ($, on) => {
  const asked: string[] = []
  const w = guarded(on, body => { asked.push(body.script); return said(0, '') }, guard('a'), guard('b', { own: 'merge' }))
  w.own = said(0, specific({ permissionDecision: 'deny', permissionDecisionReason: 'not merged' }))
  expect((await bash($, 'gh pr merge 1')).text).toContain('not merged')
  expect((await bash($, 'ls')).text).toBe('ran')
  await pause()
  expect([asked, w.ran, w.files]).toEqual([['/g/a.py', '/g/a.py', '/g/b.py'], [['python', '/g/b.py']], {}])
  expect(w.limits, 'it has as long as Claude Code gives a hook, not what the helper has').toEqual([600_000])
})

test('a guard under several matchers is asked once, and a refusal names it as Claude Code does', async ($, on) => {
  const w = guarded(on, () => said(2, '', 'no, because\r\n'), guard('a'), guard('a', { matcher: 'Bash|Edit' }), guard('a', { matcher: undefined }), guard('a', { root: '/other', from: 'my-guards@other' }))
  expect((await bash($)).text).toContain('PreToolUse:Bash hook error: [python /g/a.py]: no, because')
  expect(w.sent, 'the one of another plugin is another').toBe(2)
})

// The arguments of a real call (an MCP tool), and what the command hook read of them.
test('half a surrogate pair reaches a guard as U+FFFD, as it reaches a command hook, from the helper and from its own command', async ($, on) => {
  const heard: unknown[] = []
  const w = guarded(on, body => { heard.push(body.tool_input); return { failed: 'Error' } }, guard('a', { matcher: undefined }))
  await $.tool.call({ tool: 'mcp__big__rows', q: 'a \ud800', 'k\ud800': 1, 'back\\ud800': 'c\\ud800', whole: '\u{1f600}' } as never)
  const read = { q: 'a \ufffd', 'k\ufffd': 1, 'back\\ud800': 'c\\ud800', whole: '\u{1f600}' }
  expect([heard, w.given.map(b => b.tool_input)]).toEqual([[read], [read]])
})

test('what the own command prints is plain words when it is no JSON, and the call goes on', async ($, on) => {
  const w = guarded(on, () => said(0, '{note} all is well'), guard('a'))
  for (const stdout of ['{note} all is well', JSON.stringify(allow) + '\n' + JSON.stringify(deny)]) {
    w.own = said(0, stdout)
    expect((await bash($)).text).toBe('ran')
  }
  expect(w.ran.length).toBe(2)
})

test('a guard whose helper fails is asked by its own command, and a guard nobody can ask refuses the call', async ($, on) => {
  const w = guarded(on, () => ({ failed: 'Error: x' }), guard('a'))
  expect((await bash($)).text).toContain('own command says no')
  w.own = said(1, '', 'Traceback')
  expect((await bash($)).text, 'one that crashed by itself lets the call go, as today').toBe('ran')
  w.isGone = true
  const refused = await bash($)
  expect([refused.isError, refused.text]).toEqual([true, expect.stringContaining('Hook Lane could not run a.py, so this call was not checked')])
  await pause()
  expect(logged(w).map(l => [l.hook, l.own.slice(0, 7)])).toEqual([['a.py', 'answere'], ['a.py', 'answere'], ['a.py', 'failed:']])
  expect(w.tools).toBe(1)
})

test('when the lane itself fails a guarded call is refused, one without guards goes on', async ($, on) => {
  const w = guarded(on, () => said(0, ''), guard('a'))
  w.info = Promise.reject(new Error('no info'))
  w.info.catch(() => {})
  const refused = await bash($)
  expect([refused.isError, refused.text]).toEqual([true, expect.stringContaining('Hook Lane failed before the guards could answer')])
  await pause()
  expect(logged(w).map(l => [l.hook, l.tool])).toEqual([['guards', 'Bash']])
})

for (const [what, kept, unread, says] of [['a chat without guards goes on', [], 1, 'ran'], ['one with a guard refuses', [guard('a')], 1, 'before the guards could answer'], ['one nobody can tell refuses', [], 2, 'before the guards could answer']] as const) {
  test(`the state could not be read, and the guards are looked up once more: ${what}`, async ($, on) => {
    guarded(on, () => said(0, ''), ...kept).unread = unread
    expect((await bash($)).text).toContain(says)
  })
}

test('an answer of the own command that was cut is no answer of a guard; for context-mode it is what it was', async ($, on) => {
  const w = guarded(on, () => ({ failed: 'Error: x' }), guard('a', { matcher: 'Edit' }))
  w.state = TAKEN
  w.isCut = true
  expect((await bash($)).text).toContain('own command says no')
  w.own = said(0, JSON.stringify(deny).slice(0, 60))
  expect((await bash($)).text).toBe('ran')
  expect((await $.tool.call({ tool: 'Edit', file_path: '/w/a', old_string: 'a', new_string: 'b' }) as { text?: string }).text).toContain('Hook Lane could not run a.py')
})

// The engine says why a hook failed in next.error. One out of time has no message there.
test('a hook that ran out of time says so in the record', async () => {
  const files: Record<string, string> = {}
  let refuse: any
  register(((event: string) => ({ catch: (fn: any) => { if (event === 'classic.PreToolUse') refuse = fn } })) as never, {})
  const $ = {
    env: { get: async (name: string) => (name === 'HOME' ? '/h' : undefined) }, session: { id: async () => 's1' }, ui: { log: () => {}, toast: () => {} },
    fs: { exists: async () => false, read: async () => '', write: async (path: string, text: string) => { files[path] = text } },
  }
  expect((await refuse($, { tool: 'Bash' }, { error: { kind: 'timeout', budget: 40_000 } })).deny).toContain('was not checked')
  await pause()
  expect(Object.values(files).map(text => JSON.parse(text).why)).toEqual(['timeout'])
})

test('without guards a failure of the lane costs nothing but context-mode', async ($, on) => {
  const w = world(on, () => said(0, ''))
  w.info = Promise.reject(new Error('no info'))
  w.info.catch(() => {})
  expect((await bash($)).text).toBe('ran')
})

test('a guard of a plugin that is switched off is not asked, and /clear keeps the others', async ($, on) => {
  const w = guarded(on, () => said(2, '', 'no'), guard('a'))
  await bash($)
  const { guards } = w
  w.guards = undefined
  await $.classic.SessionStart({ source: 'clear' })
  expect(w.guards).toEqual(guards)
  w.plugins = [{ name: 'my-guards', state: 'disabled' }]
  expect((await bash($)).text).toBe('ran')
})

test('a worker that was lost reads the guards at the start, so that a /clear after it keeps them', async ($, on) => {
  const w = guarded(on, () => said(0, ''), guard('a'))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  const { guards } = w
  await $.session.start({ cwd: '/w', surface: 'desktop', isInteractive: true })
  w.guards = undefined
  await $.classic.SessionStart({ source: 'clear' })
  expect(w.guards).toEqual(guards)
})

test('a call that is over is no longer its agent\'s', async ($, on) => {
  const asked: any[] = []
  guarded(on, body => { asked.push([body.tool_use_id, body.agent_id]); return said(0, '') }, guard('a'))
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' })
  await $.tool.call({ tool: 'Bash', command: 'ls', tool_use_id: asked[0][0] } as never)
  expect(asked).toEqual([[expect.any(String), 'a1'], [asked[0][0], undefined]])
})

test('read1: a hook that stops Claude refuses the call', () => {
  expect(read1(said(0, { continue: false, stopReason: 'enough' }), true)).toEqual({ deny: 'enough' })
})

test("a question that waits its turn is not late: the helper's silence counts from its last answer", { timeoutMs: 20_000 }, async ($, on) => {
  const ids: Record<string, number> = {}
  const w = guarded(on, body => { ids[body.tool_input.command] = body.id }, guard('a'))
  const calls = [bash($, 'one'), bash($, 'two')]
  while (w.sent < 2) await pause()
  const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms)) // the limit is counted on Date.now
  await wait(3_000)
  w.say(line(ids.one))
  await wait(2_200)
  await w.clock.advance(5_000)
  await pause()
  w.say(line(ids.two))
  expect((await Promise.all(calls)).map(r => r.text)).toEqual(['ran', 'ran'])
  expect([w.ran, w.killed]).toEqual([[], []])
})

test('what a helper that was ended still says reaches nobody', { plugins: [hasty] }, async ($, on) => {
  let last = 0
  const w = guarded(on, body => { last = body.id }, guard('a'))
  const first = bash($, 'stopped')
  while (w.sent < 1) await pause()
  await w.clock.advance(50)
  await first
  const second = bash($, 'next')
  while (w.sent < 2) await pause()
  const [old, now] = w.readers
  w.say({ stream: 'stdout', text: '{"id":' }, old)
  w.say({ exit: { code: null, signal: 'SIGKILL' } }, old)
  await pause()
  w.say(line(last), now)
  expect((await second).text).toBe('ran')
  await pause()
  expect([w.opened.length, w.ran, w.files]).toEqual([2, [], {}])
})

// The kit raises no plugin.register, so the hooks are called here by hand.
test('context-mode updated in the middle of a chat gets a new helper', async () => {
  const hooks: Record<string, any> = {}
  register(((event: string, fn: never) => { hooks[event] = fn; return { catch: () => {} } }) as never, {})
  const [opened, ended, answers]: [string[], number[], Record<number, (piece: object) => void>] = [[], [], {}]
  const $ = {
    state: { get: async () => ({ value: undefined, version: 0 }), set: async () => ({ isSet: true, version: 1 }) }, ui: { log: () => {} }, clock: { after: () => ({ cancel: () => {} }) }, plugin: { root: '/mod' },
    process: {
      hookEnv: async () => ({}), open: async ({ argv }: { argv: string[] }) => ({ token: opened.push(argv[2]!) }), end: async ({ token }: { token: number }) => { ended.push(token) },
      read: ({ token }: { token: number }) => new Promise(ok => { answers[token] = ok }),
      send: async ({ token, text }: { token: number; text: string }) => { answers[token]!(line(JSON.parse(text).id)) },
    },
  }
  for (const root of ['/old', '/old', '/new', '/new']) {
    await hooks['plugin.register']($, { name: 'context-mode', version: '2.2.24', root, provenance: 'context-mode@mine', provides: { hooks: HOOKS } }, () => ({ allow: true }))
    expect(await hooks['classic.PostToolUse']($, { hook_event_name: 'PostToolUse', tool_name: 'Bash' }, Object.assign(() => ({}), { signal: { aborted: false, addEventListener: () => {} } }))).toEqual({})
  }
  expect([opened, ended]).toEqual([['/old/hook.mjs', '/new/hook.mjs'], [1]])
})

test('after 1,000 answers or 15 quiet minutes the helper ends, never while somebody waits for it', { timeoutMs: 60_000 }, async ($, on) => {
  let slow = 0
  const w = guarded(on, body => { if (body.tool_input.command === 'slow') slow = body.id; else return said(0, '') }, guard('a'))
  for (let i = 0; i < 999; i++) await bash($)
  const waiting = bash($, 'slow')
  while (!slow) await pause()
  await bash($)
  await bash($)
  expect([w.opened.length, w.ended], 'over the number, but one waits').toEqual([1, 0])
  w.say(line(slow))
  await waiting
  await bash($)
  await bash($)
  expect([w.opened.length, w.ended], 'and the new one counts from nothing').toEqual([2, 1])
  await w.clock.advance(899_999)
  expect(w.ended).toBe(1)
  await w.clock.advance(1)
  expect(w.ended).toBe(2)
  await bash($)
  expect([w.opened.length, w.ran, w.files]).toEqual([3, [], {}])
})

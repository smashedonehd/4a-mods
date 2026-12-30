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
async function admit(over: object, files: Record<string, string> = {}) {
  const hooks: Record<string, (...a: unknown[]) => Promise<unknown>> = {}
  register(((event: string, fn: never) => { hooks[event] = fn; return { catch: () => {} } }) as never, {})
  const toasts: string[] = []
  const state: Record<string, any> = {}
  const $ = {
    state: { get: async (ref: { key: string }) => ({ value: state[ref.key], version: 0 }), set: async (ref: { key: string }, value: unknown) => { state[ref.key] = value; return { isSet: true, version: 1 } } },
    fs: { exists: async (path: string) => path in files, read: async (path: string) => files[path], write: async (path: string, text: string) => { files[path] = text } },
    env: { get: async (name: string) => (name === 'HOME' ? '/h' : undefined) }, session: { id: async () => 's1' },
    ui: { log: () => {}, toast: (text: string) => { toasts.push(text); throw new TypeError('no toasts here') } },
  }
  let passed: any
  const e = { name: 'context-mode', version: '2.2.24', root: 'C:\\plugins\\context-mode', provides: { hooks: HOOKS, skills: ['a'] }, ...over }
  await hooks['plugin.register']?.($, e, (x: unknown) => { passed = x; return { allow: true } })
  for (let i = 0; i < 2; i++) await hooks['session.start']?.($, { cwd: '/' }, () => ({ cwd: '/' }))
  return { e, passed, toasts, state, files }
}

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
const GUARDED = { name: 'my-guards', version: '1.0.0', root: 'C:\\plugins\\my-guards' }
const OPT_IN = 'C:/plugins/my-guards/hook-lane.json'

test('a plugin that asks for it loses its python guards and nothing else', async () => {
  const others = [python('C:/g/after.py', { event: 'PostToolUse' }), python('C:/g/a.py', { args: ['-m', 'a'] }), hook('PreToolUse', 'python "C:/g/a.py"'), hook('PreToolUse', 'rtk'), python('C:/g/a.py', { command: 'python3' })]
  const { passed, state } = await admit({ ...GUARDED, provides: { hooks: [python('C:\\g\\a.py'), ...others, python('${CLAUDE_PLUGIN_ROOT}/b.py', { matcher: undefined })], skills: ['a'] } }, { [OPT_IN]: '{"own":{"b.py":"merge"}}' })
  expect(passed.provides).toEqual({ hooks: others, skills: ['a'] })
  expect(state.guards.value).toEqual([{ plugin: 'my-guards', root: 'C:/plugins/my-guards', script: 'C:/g/a.py', matcher: 'Bash' }, { plugin: 'my-guards', root: 'C:/plugins/my-guards', script: 'C:/plugins/my-guards/b.py', own: 'merge' }])
})

test('a plugin that does not ask, or asks in a file nobody can read, or has a matcher that is no pattern, is left whole', async () => {
  const hooks = [python('C:/g/a.py', { matcher: 'Bash.*' })]
  for (const [files, own] of [[{}, hooks], [{ [OPT_IN]: '{ broken' }, hooks], [{ [OPT_IN]: '{}' }, [python('C:/g/a.py', { matcher: '(' })]]] as [Record<string, string>, object[]][]) {
    const { e, passed, state } = await admit({ ...GUARDED, provides: { hooks: own } }, files)
    expect(passed).toEqual(e)
    expect(state.guards?.value ?? []).toEqual([])
  }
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
const specific = (o: object) => said(0, { hookSpecificOutput: o })

test('read1: what a command hook says, before a call', () => {
  expect(read1(said(2, '', 'no\n'), true)).toEqual({ deny: 'no' })
  expect(read1(specific({ permissionDecision: 'deny', permissionDecisionReason: 'why' }), true)).toEqual({ deny: 'why' })
  expect(read1(said(0, { decision: 'block', reason: 'why' }), true)).toEqual({ deny: 'why' })
  expect(read1(specific({ permissionDecision: 'ask', permissionDecisionReason: 'sure?' }), true)).toEqual({ ask: 'sure?' })
  expect(read1(specific({ permissionDecision: 'allow', updatedInput: { command: 'ls' }, additionalContext: 'note' }), true)).toEqual({ allow: true, updatedInput: { command: 'ls' }, additionalContext: ['note'] })
})

test('read1: what a command hook says, after a call', () => {
  expect(read1(said(2, '', 'no\n'), false)).toEqual({ block: 'no' })
  expect(read1(said(0, { decision: 'block', reason: 'why' }), false)).toEqual({ block: 'why' })
  expect(read1(specific({ updatedToolOutput: 'short', additionalContext: 'note' }), false)).toEqual({ updatedToolOutput: 'short', additionalContext: ['note'] })
})

test('read1: no JSON, another exit code or no answer says nothing', () => {
  for (const s of [said(0, 'plain words'), said(0, ''), said(1, { decision: 'block' }), undefined]) expect(read1(s, true)).toEqual({})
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
    state: TAKEN as unknown, guards: undefined as unknown, types: undefined as unknown, plugins: [{ name: 'context-mode', state: 'loaded' }], agentType: undefined as string | undefined, closed: 0, sent: 0, starting: undefined as Promise<void> | undefined, info: undefined as Promise<void> | undefined, beside: undefined as Promise<void> | undefined, env: undefined as Promise<void> | undefined,
    files: {} as Record<string, string>, toasts: [] as string[], isFull: false, isGone: false,
    say(piece: object | Error, by?: string) { pieces.push({ piece, by }); wakes.splice(0).reverse().forEach(wake => wake()) },
  }
  mock.env(on, { USERPROFILE: 'C:\\Users\\x' })
  on('fs.exists', (_$, e) => ({ value: slashes(e.path) in w.files }))
  on('fs.read', (_$, e) => ({ value: w.files[slashes(e.path)] }) as never)
  on('fs.write', (_$, e) => { if (w.isFull) throw new Error('disk full'); w.files[slashes(e.path)] = e.text!; return { value: undefined } })
  on('ui.toast', (_$, e) => { w.toasts.push(e.text); return { value: undefined } })
  on('state.get', (_$, e) => ({ value: { value: e.plugin === 'hook-lane' ? w[SLOT[e.key as 'taken']] : w.plugins, version: 1 } }) as never)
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
  on('process.signal', (_$, e) => { w.killed.push(e.signal); return { value: undefined } })
  on('process.run', (_$, e) => {
    if (w.isGone) throw new Error('no such program')
    w.ran.push([...e.argv])
    w.given.push({ ...JSON.parse(e.init?.stdin ?? 'null'), env: e.init?.env })
    return { value: { exitCode: w.own.code, stdout: w.own.stdout, stderr: w.own.stderr, isStdoutTruncated: false, isStderrTruncated: false } }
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
    return body.hook_event_name === 'PreToolUse' ? said(2, '', 'helper says no') : specific({ updatedToolOutput: 'short', additionalContext: 'mine' })
  })
  await $.classic.SubagentStart({ agent_id: 'a1', agent_type: 'Explore' })
  const refused = await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' }) as { isError?: true; text?: string }
  expect(refused.isError).toBe(true)
  expect(refused.text).toContain('PreToolUse:Bash hook error: helper says no')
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
  const w = world(on, body => specific({ additionalContext: `mine on ${body.error}` }))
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

test('a helper that ends while nobody asks it leaves a line too, with its last words', async ($, on) => {
  const w = world(on, () => said(0, ''))
  await bash($)
  w.say({ stream: 'stderr', text: 'out of memory' })
  w.say({ exit: { code: 134, signal: null } })
  await pause()
  expect(logged(w)).toEqual([{ at: expect.any(String), hook: 'context-mode', why: 'the helper is gone (code 134): out of memory' }])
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

const guard = (name: string, over: object = {}) => ({ plugin: 'my-guards', root: '/g', script: `/g/${name}.py`, matcher: 'Bash', ...over })
function guarded(on: On, helper: ((body: any) => object | void) | Error, ...guards: object[]) {
  const w = world(on, helper)
  w.state = undefined
  w.guards = { shape: 'guards-1', value: guards }
  w.plugins.push({ name: 'my-guards', state: 'loaded' })
  return w
}

test('each guard of the tool is asked in the held python, and one refusal is enough', async ($, on) => {
  const asked: any[] = []
  const w = guarded(on, body => { asked.push(body); return body.script === '/g/b.py' ? specific({ permissionDecision: 'deny', permissionDecisionReason: 'b says no' }) : specific({ additionalContext: 'note' }) }, guard('a'), guard('b'), guard('c', { matcher: 'Edit' }))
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
  w.own = said(0, { hookSpecificOutput: { permissionDecision: 'deny', permissionDecisionReason: 'not merged' } })
  expect((await bash($, 'gh pr merge 1')).text).toContain('not merged')
  expect((await bash($, 'ls')).text).toBe('ran')
  await pause()
  expect([asked, w.ran, w.files]).toEqual([['/g/a.py', '/g/a.py', '/g/b.py'], [['python', '/g/b.py']], {}])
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

test('read1: a hook that stops Claude refuses the call', () => {
  expect(read1(said(0, { continue: false, stopReason: 'enough' }), true)).toEqual({ deny: 'enough' })
})

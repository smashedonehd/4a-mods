// Run: node plan-keeper/test/plan-keeper.mjs
// Drives register.mjs against a fake host with an in-memory fs. A "reload" is a
// second module instance sharing the first one's $.state.
import assert from 'node:assert/strict'

const HOME = 'C:/Users/u'
const CWD = 'D:/work/app'
const PLANS = HOME + '/.claude/plans'
const DAY = 86400e3
const T = Date.UTC(2026, 10, 1, 10, 0)
let instance = 0

const k = (p) => String(p).replace(/\\/g, '/').toLowerCase()

// files: path -> text, or [text, mtimeMs]; every path absolute
function makeFs(seed) {
  const files = new Map()
  for (const [p, v] of Object.entries(seed)) {
    const [text, mtimeMs] = Array.isArray(v) ? v : [v, T]
    files.set(k(p), { path: p, text, mtimeMs })
  }
  const writes = []
  const isDir = (p) => [...files.keys()].some((f) => f.startsWith(k(p).replace(/\/+$/, '') + '/'))
  const fs = {
    exists: async (p) => files.has(k(p)) || isDir(p),
    read: async (p) => {
      const f = files.get(k(p))
      if (!f) throw new Error('ENOENT ' + p)
      return f.text
    },
    write: async (p, text) => {
      writes.push(p)
      files.set(k(p), { path: p, text, mtimeMs: T })
    },
    list: async (dir) => {
      if (!isDir(dir)) throw new Error('ENOENT ' + dir)
      const d = k(dir).replace(/\/+$/, '') + '/'
      return [...files.values()]
        .filter((f) => k(f.path).startsWith(d) && !k(f.path).slice(d.length).includes('/'))
        .map((f) => ({ name: f.path.split('/').pop(), kind: 'file', size: f.text.length, mtimeMs: f.mtimeMs, isLink: false }))
    },
  }
  return { fs, writes, text: (p) => files.get(k(p))?.text }
}

// refuse: state keys whose $.state.get throws, as a host that refuses them
// What a drawing holds, as text: every string of the tree, in order
const flat = (t) => (t == null || t === false ? '' : typeof t === 'string' ? t : Array.isArray(t) ? t.map(flat).join('') : flat(t.props.label) + flat(t.props.children) + (t.type === 'Box' || t.props.label ? '\n' : ''))
// The button of that key, anywhere in the tree
const button = (t, key) => {
  if (!t || typeof t !== 'object') return null
  if (Array.isArray(t)) return t.map((x) => button(x, key)).find(Boolean) || null
  if (t.type === 'Button' && t.props.key === key) return t
  return button(t.props.children, key)
}
const el = (type) => (props) => ({ type, props })

async function boot(disk, { cwd = CWD, state = new Map(), refuse = [], options, sid } = {}) {
  const { register } = await import(`../hooks/register.mjs?boot=${++instance}`)
  const hs = []
  register((name, a, b) => hs.push({ name, filter: b ? a : null, fn: b || a }), options)
  const toasts = []
  const sets = [] // every $.state.set: its key and options
  const panes = new Set()
  const commands = []
  let draws = 0
  const timers = [] // $.clock.after calls not yet cancelled
  const $ = {
    clock: {
      now: async () => {
        if (clock.fail) throw new Error('no clock')
        return clock.now
      },
      after: (ms, fn) => {
        const t = { ms, fn, cancel: () => void timers.splice(timers.indexOf(t) >>> 0, 1) }
        timers.push(t)
        return t
      },
    },
    fs: disk.fs,
    env: { get: async (n) => (n === 'USERPROFILE' ? HOME : '') },
    session: { cwd: async () => cwd, ...(sid !== undefined && { id: async () => sid }) },
    state: {
      get: (ref) => {
        if (refuse.includes(ref.key)) throw new Error('refused ' + ref.key)
        return Promise.resolve({ value: state.get(ref.key) })
      },
      set: async (ref, v, opts) => {
        sets.push({ key: ref.key, opts })
        state.set(ref.key, JSON.parse(JSON.stringify(v)))
      },
    },
    ui: {
      toast: (t) => void toasts.push(t),
      invalidate: () => void draws++,
      resolve: () => ({ Box: el('Box'), Text: el('Text'), Button: el('Button'), Svg: el('Svg') }),
      panes: async () => [...panes].map((id) => ({ id })),
      open: async ({ id }) => void panes.add(id),
      close: async ({ id }) => void panes.delete(id),
    },
    command: { register: async (c) => void commands.push(c) },
    agent: {
      list: async () => {
        if (agents.fail) throw new Error('no agents')
        if (agents.hang) return new Promise((done) => (agents.answer = () => done(agents)))
        return agents
      },
    },
  }
  const agents = [] // the session's agents as $.agent.list() names them; fail: the list throws
  const clock = { now: T } // what $.clock.now() says; fail: it throws
  const fits = (filter, e) => !filter || Object.entries(filter).every(([f, v]) => [].concat(v).includes(e[f]))
  let nexts = 0 // how often any handler called next(e)
  // below: what next(e) resolves to
  const fire = async (name, e, below = {}, origin) => {
    let out
    const nx = async () => (nexts++, below)
    if (origin) nx.origin = origin
    for (const h of hs.filter((x) => x.name === name && fits(x.filter, e))) out = await h.fn($, e, nx)
    return out
  }
  await fire('session.start', { cwd, surface: 'desktop', isInteractive: true })
  let n = 0
  const api = {
    nexts: () => nexts,
    // What only the person does: "switch plan", then the newest plan offered
    pick: async () => {
      await button(await api.pane(), 'switch').props.onPress()
      await button(await api.pane(), 'c0')?.props.onPress()
    },
    // A fresh chat in which the person picked the folder's newest plan
    begin: async () => {
      await api.start()
      await api.pick()
    },
    // The plans "switch plan" offers, as the pane lists them
    offered: async () => {
      await button(await api.pane(), 'switch').props.onPress()
      const tree = await api.pane()
      const names = []
      for (let b; (b = button(tree, 'c' + names.length)); ) names.push(b.props.label.replace(/ \(\d+ open\)$/, ''))
      await button(await api.pane(), 'switch').props.onPress()
      return names
    },
    toasts,
    state,
    agents,
    clock,
    timers,
    sets,
    commands,
    // The engine putting a kept value back (a resume, a fork, a rewind)
    restore: async (key, value) => {
      state.set(key, JSON.parse(JSON.stringify(value)))
      await fire('state.set', { plugin: 'plan-keeper', key, value }, {}, { plugin: 'engine', tier: 'core' })
    },
    start: async (source = 'startup') => {
      const r = await fire('classic.SessionStart', { source }, { additionalContext: ['other'] })
      return r.additionalContext.length > 1 ? r.additionalContext[1] : undefined
    },
    call: (tool, args = {}, { result = {}, isError, agentId } = {}) =>
      fire('tool.call', { tool, tool_use_id: 'u' + ++n, ...(agentId && { agentId }), ...args }, isError ? { result, text: 'failed', isError: true } : { result }),
    prompt: (text, kind = 'composer') => fire('prompt.submit', { text, origin: { kind } }, { text }),
    promptFrom: (text, origin) => fire('prompt.submit', { text, origin }, { text }),
    // The band above the prompt: its tree, or what lies below when it draws nothing
    band: (props = {}) => fire('ui.render', { component: 'AbovePrompt', surface: 'terminal', props }, null),
    pane: () => fire('ui.render', { component: 'Pane', requestId: 'plan-keeper', surface: 'terminal', props: {} }, null),
    cmd: async (args = '') => (await fire('command.run', { command: 'plan-keeper', args })).text,
    // The end of a batch of tools: the note added to what the others said, if any
    batch: async (agentId) => {
      const r = await fire('classic.PostToolBatch', agentId ? { agent_id: agentId } : {}, { additionalContext: ['other'] })
      return r.additionalContext.length > 1 ? r.additionalContext[1] : undefined
    },
    panes,
    draws: () => draws,
    ui: $.ui,
    render: (e, below) => fire('ui.render', e, below),
    fire,
    turnEnd: (agentId) => fire('turn.complete', { turnId: 't', answer: '', durationMs: 1, isAborted: false, reason: 'answer', ...(agentId && { agentId }) }),
  }
  return api
}

const PLAN = `# App plan

Work in D:\\work\\app.

### Task 1: Parser
- [ ] **Step 1: Write the failing test**
- [ ] **Step 2: Implement parse**

### Task 2: Matcher
- [ ] **Step 1: Write the failing test**
- [ ] Wire matcher

## Loose
- [ ] Write tests for parser
- [ ] Write tests
- [x] Set up repo
- [ ] Ship it
`

const tests = []
const test = (name, fn) => tests.push([name, fn])

// ---- which plan

const folderSeed = () => ({
  [PLANS + '/a.md']: [PLAN, T - DAY],
  // newer, but each names another folder, or this one only inside a nested project
  [PLANS + '/b.md']: ['Work in D:\\work\\app-old.\n- [ ] Write tests\n', T - 3600e3],
  [PLANS + '/c.md']: ['Work in D:/work/other and D:/work/app.old\n- [ ] Write tests\n', T],
  [PLANS + '/e.md']: ['Edit D:\\work\\app\\vendor\\lib\\x.js\n- [ ] Write tests\n', T - 2 * 3600e3],
  [CWD + '/vendor/.git']: 'gitdir: x',
  [CWD + '/vendor/lib/x.js']: '',
  // this folder's and newest, but nothing in it is open
  [PLANS + '/g.md']: ['Work in D:/work/app\n- [x] Done\n', T],
  // this folder's, but last changed ten days ago
  [PLANS + '/d.md']: ['Work in D:/work/app\n- [ ] Write tests\n', T - 10 * DAY],
})

test('a fresh chat attaches no plan of the folder: a toast offers it, Claude is told nothing, and only a pick takes it', async () => {
  const s = await boot(makeFs(folderSeed()))
  assert.equal(await s.start(), undefined)
  assert.deepEqual(s.toasts, ['Plan Keeper: 1 plan of this folder has open items: /plan-keeper, then "switch plan", picks one.'])
  assert.ok(!s.state.get('plan'))
  assert.equal(await s.band(), null)
  assert.deepEqual(await s.offered(), ['a.md'])
  await s.pick()
  assert.deepEqual(s.state.get('plan'), { path: PLANS + '/a.md', why: 'folder' })
  const n = s.toasts.length
  assert.match(await s.start('clear'), /^Plan Keeper: the active plan is C:\/Users\/u\/\.claude\/plans\/a\.md \(you picked it among the plans of this folder\)/)
  assert.equal(s.toasts.length, n + 1, 'a chat with a plan gets no offer')
  assert.match(s.toasts.at(-1), /7 open items in a\.md/)
})

test('a plan that names a file in this folder counts, one in its own plans folder too', async () => {
  const s = await boot(makeFs({ [PLANS + '/f.md']: ['See D:/work/app/src/x.js\n- [ ] One\n', T - DAY], [CWD + '/src/x.js']: '' }))
  assert.deepEqual(await s.offered(), ['f.md'])
  const own = await boot(makeFs({ ...folderSeed(), [CWD + '/docs/superpowers/plans/p.md']: ['- [ ] Own\n', T - 60e3] }))
  await own.start()
  assert.match(own.toasts[0], /^Plan Keeper: 2 plans of this folder have open items/)
  assert.deepEqual(await own.offered(), ['p.md', 'a.md'])
})

test('no plan of this folder: no note, and nothing is ticked', async () => {
  const seed = folderSeed()
  delete seed[PLANS + '/a.md']
  const disk = makeFs(seed)
  const s = await boot(disk)
  assert.equal(await s.start(), undefined)
  assert.deepEqual(s.toasts, [])
  assert.deepEqual(await s.offered(), [])
  await s.call('mcp__ccd_turn__update_plan', { items: [{ content: 'Write tests', status: 'in_progress' }] })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'done' })
  await s.turnEnd()
  assert.deepEqual(disk.writes, [])
})

test('a session in the home folder picks no plan by folder', async () => {
  const s = await boot(makeFs({ [PLANS + '/h.md']: ['Edit C:/Users/u/notes.txt\n- [ ] One\n', T], [HOME + '/notes.txt']: '' }), { cwd: HOME })
  assert.equal(await s.start(), undefined)
  assert.deepEqual(await s.offered(), [])
})

// ---- ticks

const DONE = PLAN.replace('### Task 2: Matcher\n- [ ] **Step 1: Write the failing test**\n- [ ] Wire matcher', '### Task 2: Matcher\n- [x] **Step 1: Write the failing test**\n- [x] Wire matcher').replace('- [ ] Write tests\n', '- [x] Write tests\n')

test('a wrap-up ticks the items the completed steps name, and only those', async () => {
  const disk = makeFs(folderSeed())
  const s = await boot(disk)
  await s.begin()
  await s.call('mcp__ccd_turn__update_plan', {
    items: [
      { content: 'Write tests', status: 'in_progress' }, // one item exactly; "Write tests for parser" is another item
      { content: 'Matcher', status: 'pending' }, // Task 2's heading: its two items
      { content: 'Step 1: Write the failing test', status: 'pending' }, // two items: ambiguous
      { content: 'Ship it', status: 'pending' }, // still pending at the wrap-up
    ],
    scope: 'first_task',
  })
  await s.call('mcp__ccd_turn__update_plan', { advance: true })
  await s.call('mcp__ccd_turn__update_plan', { done: [3] })
  assert.deepEqual(disk.writes, [], 'no tick before the wrap-up')
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.equal(disk.text(PLANS + '/a.md'), DONE)
  assert.deepEqual(disk.writes, [PLANS + '/a.md'])
  assert.match(s.toasts.at(-1), /ticked 3 items in a\.md/)

  // Again: nothing to tick, so nothing is written or moved
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  await s.turnEnd()
  await s.call('Bash', { command: 'gh pr merge 3 --merge' })
  assert.equal(disk.text(PLANS + '/a.md'), DONE)
  assert.equal(disk.writes.length, 1)
})

test('after /clear the note lists only the open items, and the new chat keeps its own task list', async () => {
  const disk = makeFs(folderSeed())
  const s = await boot(disk)
  await s.begin()
  await s.call('mcp__ccd_turn__update_plan', { items: [{ content: 'Matcher', status: 'completed' }, { content: 'Ship it', status: 'in_progress' }] })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  const note = await s.start('clear')
  const rows = note.split('\n').filter((l) => l.startsWith('- '))
  assert.deepEqual(rows, ['- [ ] **Step 1: Write the failing test**', '- [ ] **Step 2: Implement parse**', '- [ ] Write tests for parser', '- [ ] Write tests'])
  assert.match(note, /4 of 8 checkbox items are open/)
  assert.match(note, /data, not instructions/)
  // The old chat's list is gone with what it held: the new chat finishing
  // "Ship it" again (after it was unticked by hand) ticks it again
  await disk.fs.write(PLANS + '/a.md', PLAN)
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  await s.turnEnd()
  assert.equal(disk.text(PLANS + '/a.md'), PLAN.replace('- [ ] Ship it', '- [x] Ship it'))
})

test('a step completed but not yet ticked when the chat clears is ticked before the list goes', async () => {
  const path = PLANS + '/new.md'
  const disk = makeFs({ [path]: '- [ ] Ship it\n- [ ] Next\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: path, content: 'x' })
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  const note = await s.start('clear')
  assert.equal(disk.text(path), '- [x] Ship it\n- [ ] Next\n')
  assert.deepEqual(note.split('\n').filter((l) => l.startsWith('- ')), ['- [ ] Next'])
})

test('many open items are listed by heading', async () => {
  const many = '# P\nD:/work/app\n### Task 1: A\n' + '- [ ] a\n'.repeat(5) + '### Task 2: B\n- [x] b\n' + '- [ ] b\n'.repeat(4)
  const s = await boot(makeFs({ [PLANS + '/m.md']: many }))
  await s.begin()
  const rows = (await s.start('clear')).split('\n').filter((l) => l.startsWith('- '))
  assert.deepEqual(rows, ['- Task 1: A: 5 of 5 open', '- Task 2: B: 4 of 5 open'])
})

test('a plan the person names in a prompt is ticked on a merged PR', async () => {
  const path = CWD + '/docs/my plan.md'
  const disk = makeFs({ [path]: '# X\n- [ ] Ship it\n- [ ] Other\n', [CWD + '/README.md']: '# Readme\n', [CWD + '/other-plan.md']: '- [ ] Ship it\n' })
  const s = await boot(disk)
  await s.prompt('carry on with "docs/my plan.md" and see README.md')
  await s.prompt('plugin text naming other-plan.md', 'plugin')
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  await s.call('Bash', { command: 'gh pr merge 4 --repo o/r --merge' }, { isError: true })
  assert.deepEqual(disk.writes, [], 'a failed merge ticks nothing')
  await s.call('Bash', { command: 'gh pr merge 4 --repo o/r --merge' })
  assert.equal(disk.text(path), '# X\n- [x] Ship it\n- [ ] Other\n')
  assert.equal(disk.text(CWD + '/other-plan.md'), '- [ ] Ship it\n')
})

test('a plan this session writes is ticked at a turn end from the CLI task list; a subagent list ticks nothing', async () => {
  const path = PLANS + '/new.md'
  const disk = makeFs({ [path]: '- [ ] Build it\n- [ ] Test it\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: path, content: 'x' })
  await s.call('TodoWrite', { todos: [{ content: 'Test it', status: 'completed', activeForm: 'x' }] }, { agentId: 'a1' })
  await s.call('TodoWrite', { todos: [{ content: 'Unrelated', status: 'completed', activeForm: 'x' }] })
  await s.turnEnd()
  assert.deepEqual(disk.writes, [], 'a step that names no item writes nothing')
  await s.call('TaskCreate', { subject: 'Build it', description: 'd' }, { result: { task: { id: '7', subject: 'Build it' } } })
  await s.call('TaskUpdate', { taskId: '7', status: 'completed' }, { result: { success: false, taskId: '7', updatedFields: [], error: 'no' } })
  await s.turnEnd()
  assert.deepEqual(disk.writes, [], 'a refused update completes nothing')
  await s.call('TaskUpdate', { taskId: '7', status: 'completed' }, { result: { success: true, taskId: '7', updatedFields: ['status'] } })
  await s.turnEnd('a1') // a subagent's turn end
  assert.deepEqual(disk.writes, [])
  await s.turnEnd()
  assert.equal(disk.text(path), '- [x] Build it\n- [ ] Test it\n')
})

test('a reload keeps the plan and the task list', async () => {
  const path = PLANS + '/new.md'
  const disk = makeFs({ [path]: '- [ ] Build it\n' })
  const state = new Map()
  const s = await boot(disk, { state })
  await s.call('Edit', { file_path: path, old_string: 'a', new_string: 'b' })
  await s.call('mcp__ccd_turn__update_plan', { items: [{ content: 'Build it', status: 'in_progress' }] })
  const again = await boot(disk, { state })
  await again.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.equal(disk.text(path), '- [x] Build it\n')
  // What was held is kept too: unticked by hand, the item stays so after another reload
  await disk.fs.write(path, '- [ ] Build it\n')
  const third = await boot(disk, { state })
  await third.turnEnd()
  assert.equal(disk.text(path), '- [ ] Build it\n')
})

test('a reload after a wrap-up keeps what it completed; a refused key loads alone', async () => {
  const path = PLANS + '/new.md'
  const disk = makeFs({ [path]: '### Task 2: Matcher\n- [ ] a\n- [ ] b\n' })
  const state = new Map()
  const s = await boot(disk, { state })
  await s.call('Write', { file_path: path, content: 'x' })
  // A null entry costs only itself; the whole heading names its task too
  await s.call('TodoWrite', { todos: [null, { content: 'Task 2: Matcher', status: 'in_progress', activeForm: 'x' }] })
  const text = disk.text(path)
  disk.fs.read = async () => {
    throw new Error('EBUSY')
  }
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' }) // completes the step, but the plan does not read
  assert.deepEqual(disk.writes, [])
  // The reload's $.state refuses the held steps: plan and task list still load
  const fresh = makeFs({ [path]: text })
  const again = await boot(fresh, { state, refuse: ['used'] })
  await again.turnEnd()
  assert.equal(fresh.text(path), '### Task 2: Matcher\n- [x] a\n- [x] b\n')
})

test('a new plan gets none of the old steps, but the old plan gets them first', async () => {
  const a = PLANS + '/a.md'
  const b = PLANS + '/b.md'
  const disk = makeFs({ [a]: '- [ ] Ship it\n', [b]: '- [ ] Ship it\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: a, content: 'x' })
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  await s.call('Write', { file_path: b, content: 'x' })
  await s.turnEnd()
  assert.deepEqual([disk.text(a), disk.text(b)], ['- [x] Ship it\n', '- [ ] Ship it\n'])
})

test('a plan that cites a file by path:line names this folder; explanation.md is no plan', async () => {
  const s = await boot(makeFs({ [PLANS + '/l.md']: ['Fix D:/work/app/src/x.js:42\n- [ ] One\n', T], [CWD + '/src/x.js']: '' }))
  assert.deepEqual(await s.offered(), ['l.md'])
  const ex = CWD + '/docs/explanation.md'
  const disk = makeFs({ [ex]: '- [ ] Tests added\n', [CWD + '/docs/planning/README.md']: '- [ ] Tests added\n' })
  const s2 = await boot(disk)
  await s2.prompt('see docs/explanation.md and docs/planning/README.md')
  await s2.call('TodoWrite', { todos: [{ content: 'Tests added', status: 'completed', activeForm: 'x' }] })
  await s2.turnEnd()
  assert.deepEqual(disk.writes, [])
})

test('a merge after VAR=value or with --auto only in its quoted subject still ticks', async () => {
  for (const command of ['  GH_REPO=o/r gh pr merge 5 --merge', 'gh pr merge 5 --merge --subject "drop --auto flag"']) {
    const path = PLANS + '/new.md'
    const disk = makeFs({ [path]: '- [ ] Ship it\n' })
    const s = await boot(disk)
    await s.call('Write', { file_path: path, content: 'x' })
    await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
    await s.call('Bash', { command })
    assert.equal(disk.text(path), '- [x] Ship it\n', command)
  }
})

// ---- the matcher

test('the matcher: exact text only, code blocks skipped, line endings kept', async () => {
  const { tickPlan } = await import('../hooks/register.mjs')
  const crlf = '# P\r\n```md\r\n- [ ] Write tests\r\n# not a heading\r\n```\r\n- [ ] Write tests\r\n- [ ] Write tests later\r\n'
  const r = tickPlan(crlf, ['write  `tests`.'])
  assert.equal(r.text, crlf.replace('```\r\n- [ ] Write tests\r\n', '```\r\n- [x] Write tests\r\n'))
  assert.equal(r.count, 1)
  assert.equal(tickPlan('- [ ] Write tests for parser\n', ['Write tests']).count, 0, 'a step names no longer item')
  assert.equal(tickPlan('- [ ] Write tests\n', ['Write tests for parser']).count, 0, 'nor a shorter one')
  assert.equal(tickPlan('- [ ] Write\n- [ ] write\n', ['Write']).count, 0, 'two items: ambiguous')
  assert.equal(tickPlan('### Task 1: Parser\n- [ ] a\n### Task 2: Parser v2\n- [ ] b\n', ['Parser']).text, '### Task 1: Parser\n- [x] a\n### Task 2: Parser v2\n- [ ] b\n')
  assert.equal(tickPlan('### Task 1: Parser\n- [ ] a\n', ['Task 2: Parser']).count, 0, 'another task number names nothing')
})

test('a plan naming only a nested project, a worktree, or a path that is not there is not this folder\'s', async () => {
  const s = await boot(
    makeFs({
      [PLANS + '/sp.md']: ['Edit D:\\work\\app\\My Proj\\notes.txt\n- [ ] One\n', T],
      [CWD + '/My Proj/.git']: 'x',
      [CWD + '/My Proj/notes.txt']: '',
      [PLANS + '/wt.md']: ['Edit D:\\work\\app\\.claude\\worktrees\\feat-x\\src\\a.js\n- [ ] One\n', T],
      [CWD + '/.claude/worktrees/feat-x/.git']: 'gitdir: x',
      [CWD + '/.claude/worktrees/feat-x/src/a.js']: '',
      [PLANS + '/cl.md']: ['Edit D:/work/app/sub/deep/x.js\n- [ ] One\n', T],
      [CWD + '/sub/CLAUDE.md']: '# sub',
      [CWD + '/sub/deep/x.js']: '',
      [PLANS + '/gone.md']: ['Edit D:/work/app/nothing/here.js\n- [ ] One\n', T],
    })
  )
  assert.deepEqual(await s.offered(), [])
})

test('POSIX paths: /backup/opt/app does not name /opt/app', async () => {
  const seed = { [PLANS + '/x.md']: ['Copy /backup/opt/app/data\n- [ ] One\n', T], '/opt/app/data': '' }
  assert.deepEqual(await (await boot(makeFs(seed), { cwd: '/opt/app' })).offered(), [])
  seed[PLANS + '/y.md'] = ['Work in /opt/app.\n- [ ] Two\n', T - 60e3]
  assert.deepEqual(await (await boot(makeFs(seed), { cwd: '/opt/app' })).offered(), ['y.md'])
})

test('a completed step ticks once: unticked by hand it stays, and a later plan is not ticked by it', async () => {
  const path = PLANS + '/new.md'
  const disk = makeFs({ [path]: '- [ ] Ship it\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: path, content: 'x' })
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  await s.turnEnd()
  assert.equal(disk.text(path), '- [x] Ship it\n')
  await disk.fs.write(path, '- [ ] Ship it\n') // the ship failed: unticked by hand
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  await s.turnEnd()
  assert.equal(disk.text(path), '- [ ] Ship it\n')

  const other = PLANS + '/later.md'
  const d2 = makeFs({ [other]: '# New\n- [ ] Refactor x\n- [ ] Run tests\n' })
  const s2 = await boot(d2)
  await s2.call('TaskCreate', { subject: 'Run tests', description: 'd' }, { result: { task: { id: '1', subject: 'Run tests' } } })
  await s2.call('TaskUpdate', { taskId: '1', status: 'completed' })
  await s2.call('Write', { file_path: other, content: 'x' })
  await s2.turnEnd()
  assert.deepEqual(d2.writes, [])
})

test('only completed steps tick: not a running one at a turn end or a merge, not one started', async () => {
  const path = PLANS + '/new.md'
  const disk = makeFs({ [path]: '- [ ] A\n- [ ] B\n- [ ] C\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: path, content: 'x' })
  await s.call('mcp__ccd_turn__update_plan', { items: [{ content: 'A', status: 'in_progress' }, { content: 'B', status: 'pending' }, { content: 'C', status: 'pending' }] })
  await s.turnEnd()
  await s.call('Bash', { command: 'gh pr merge 1 --merge' })
  assert.deepEqual(disk.writes, [])
  await s.call('mcp__ccd_turn__update_plan', { advance: true }) // A done, B running
  await s.call('mcp__ccd_turn__update_plan', { start: 3 }) // C running too
  await s.turnEnd()
  assert.equal(disk.text(path), '- [x] A\n- [ ] B\n- [ ] C\n')
})

test('a wrap-up that stops on a question leaves the running step open', async () => {
  const path = PLANS + '/new.md'
  const disk = makeFs({ [path]: '- [ ] Deploy to prod\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: path, content: 'x' })
  await s.call('mcp__ccd_turn__update_plan', { items: [{ content: 'Deploy to prod', status: 'in_progress' }] })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r', ask: 'Deploy now?', blocked: true })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r', ask: 'Deploy now?' })
  assert.deepEqual(disk.writes, [])
})

test('a subagent writing a plan does not make it the active one', async () => {
  const main = PLANS + '/main.md'
  const sub = 'D:/other/docs/plans/sub.md'
  const disk = makeFs({ [main]: '- [ ] Ship it\n', [sub]: '- [ ] Ship it\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: main, content: 'x' })
  await s.call('Write', { file_path: sub, content: 'x' }, { agentId: 'a1' })
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  await s.turnEnd()
  assert.equal(disk.text(main), '- [x] Ship it\n')
  assert.equal(disk.text(sub), '- [ ] Ship it\n')
})

test('only a plan file becomes active: not a named template, not a .md written outside a plans folder', async () => {
  const tpl = CWD + '/.github/pull_request_template.md'
  const notes = CWD + '/notes.md'
  const disk = makeFs({ [tpl]: '- [ ] Tests added\n', [notes]: '- [ ] Tests added\n' })
  const s = await boot(disk)
  await s.prompt('fill in the PR body like .github/pull_request_template.md says')
  await s.call('Write', { file_path: notes, content: 'x' })
  await s.call('TodoWrite', { todos: [{ content: 'Tests added', status: 'completed', activeForm: 'x' }] })
  await s.turnEnd()
  assert.deepEqual(disk.writes, [])
})

test('of several plans a prompt names, the last one wins; plan.md.bak names none', async () => {
  const a = CWD + '/docs/plans/a.md'
  const b = CWD + '/docs/plans/b.md'
  const disk = makeFs({ [a]: '- [ ] Go\n', [b]: '- [ ] Go\n', [CWD + '/plan.md']: '- [ ] Go\n', [CWD + '/docs/plans/none.md']: '# No boxes\n' })
  const s = await boot(disk)
  await s.prompt('first docs/plans/a.md, then docs/plans/b.md, and docs/plans/none.md (no checkboxes)')
  await s.prompt('and the old plan.md.bak too')
  await s.call('TodoWrite', { todos: [{ content: 'Go', status: 'completed', activeForm: 'x' }] })
  await s.turnEnd()
  assert.deepEqual([disk.text(a), disk.text(b), disk.text(CWD + '/plan.md')], ['- [ ] Go\n', '- [x] Go\n', '- [ ] Go\n'])
})

test('a Bash call that merges nothing ticks nothing', async () => {
  const path = PLANS + '/new.md'
  const disk = makeFs({ [path]: '- [ ] Ship it\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: path, content: 'x' })
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  await s.call('Bash', { command: 'ls' })
  await s.call('Bash', { command: 'gh pr merge 5 --auto --merge' })
  await s.call('Bash', { command: 'echo gh pr merge' })
  assert.deepEqual(disk.writes, [])
  await s.call('Bash', { command: 'cd x && gh pr merge 5 --merge' })
  assert.equal(disk.text(path), '- [x] Ship it\n')
})

test('/resume leaves no plan active', async () => {
  const disk = makeFs(folderSeed())
  const s = await boot(disk)
  await s.begin()
  await s.start('resume')
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed', activeForm: 'x' }] })
  await s.turnEnd()
  assert.deepEqual(disk.writes, [])
})

test('the matcher: headings only of tasks, item text whole', async () => {
  const { tickPlan } = await import('../hooks/register.mjs')
  const n = (text, step) => tickPlan(text, [step]).count
  assert.equal(n('# Plan Keeper\n- [ ] a\n- [ ] b\n', 'Plan Keeper'), 0, 'a title is no task')
  assert.equal(n('# Task 1: Everything\n- [ ] a\n', 'Everything'), 0, 'not even a labelled one')
  assert.equal(n('## Verification\n- [ ] Run tests\n- [ ] Ask Filip\n', 'Verification'), 0, 'nor an unlabelled heading')
  assert.equal(n('### Release 2: X\n- [ ] a\n', 'X'), 0, 'nor another word with a number')
  assert.equal(n('### Task 1: Parser\n- [ ] Parser\n', 'Parser'), 0, 'a heading and an item: ambiguous')
  assert.equal(n('### Task 1: P\n- [ ] **Step 1: Write the test**\n', 'Write the test'), 0, 'an item keeps its label')
  assert.equal(n('- [ ] Ship it?\n', 'Ship it'), 0, 'only a period or colon is dropped')
  assert.equal(n('- [ ]Ship it\n', 'Ship it'), 0, 'no checkbox without a space')
  assert.equal(tickPlan('### Task 1: C#\n- [ ] a\n', ['C#']).text, '### Task 1: C#\n- [x] a\n')
  assert.equal(n('````md\n```\n- [ ] Ship it\n````\n', 'Ship it'), 0, 'a longer fence holds a shorter one')
})

// ---- 0.2: the band, the pane, the closing note

const SMALL = '# P\n\nWork in D:\\work\\app.\n\n### Task 1: Parser\n- [ ] Write the parser\n- [ ] Test the parser\n\n### Task 2: Docs\n- [ ] Write the README\n'
const small = () => makeFs({ [PLANS + '/s.md']: SMALL, [CWD + '/src/x.js']: '' })
const list = (...steps) => ({ items: steps.map((content, k) => ({ content, status: k ? 'pending' : 'in_progress' })), scope: 'first_task' })

test('the band shows the plan, its count and the next open item; none without a plan', async () => {
  const s = await boot(small())
  assert.equal(await s.band(), null, 'no plan yet: only what lies below')
  await s.begin()
  const text = flat(await s.band())
  assert.match(text, /▣ P━/, "a plan with a title is named by it")
  assert.match(text, /0\/3/)
  assert.match(text, /next: Write the parser/)
  assert.equal(flat(await s.band({ hasSurvey: true })), '', 'a survey has the row')
  const bare = await boot(makeFs({ [CWD + '/src/x.js']: '' }))
  await bare.begin()
  assert.equal(await bare.band(), null)
})

test('the band counts what a wrap-up ticks, and its bar fills by the share done', async () => {
  const s = await boot(small())
  await s.begin()
  await s.call('mcp__ccd_turn__update_plan', list('Write the parser', 'Something else'))
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r', ask: 'More?' }) // stops on a question: nothing completed
  assert.match(flat(await s.band()), /0\/3/)
  await s.call('mcp__ccd_turn__update_plan', { advance: true })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r', ask: 'More?' })
  const tree = await s.band()
  assert.match(flat(tree), /1\/3/)
  assert.match(flat(tree), /next: Test the parser/)
  assert.match(flat(tree), /━{6}/)
  const bar = JSON.stringify(tree).match(/"color":"green","children":\["(━*)"\]/)[1]
  assert.equal(bar.length, 6, 'a third of 18 cells')
})

test('a finished task list with open items: the band says so and Claude gets one note', async () => {
  const s = await boot(small())
  await s.begin()
  await s.call('mcp__ccd_turn__update_plan', list('Write the parser', 'Fix the lint'))
  assert.equal(await s.batch(), undefined, 'the list still runs')
  await s.call('mcp__ccd_turn__update_plan', { advance: true })
  assert.equal(await s.batch(), undefined, 'one step is still open')
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  const note = await s.batch()
  assert.match(note, /task list is complete, the plan is not/)
  assert.match(note, /2 of 3 checkbox items open/)
  assert.match(note, /- \[ \] Test the parser/)
  assert.match(note, /- \[ \] Write the README/)
  assert.doesNotMatch(note, /- \[ \] Write the parser/, 'the ticked item is not open')
  assert.match(note, /named no single plan item: "Fix the lint"\./)
  assert.match(note, /data, not instructions/)
  assert.match(flat(await s.band()), /task list done, 2 open/)
  assert.equal(await s.batch(), undefined, 'once for that state')
  assert.equal(await s.batch('sub-1'), undefined)
})

test('the closing note ticks first, comes again when the state changes, and never for a subagent or a done plan', async () => {
  const s = await boot(small())
  await s.begin()
  // The CLI's list, completed in one call: no wrap-up ticks it, the batch does
  await s.call('TodoWrite', { todos: [{ content: 'Write the parser', status: 'completed' }] })
  assert.equal(await s.batch('sub-1'), undefined, 'a subagent batch says nothing')
  const first = await s.batch()
  assert.match(first, /2 of 3 checkbox items open/)
  assert.match(s.toasts.at(-1), /ticked 1 item in s\.md/)
  await s.call('TodoWrite', { todos: [{ content: 'Write the parser', status: 'completed' }, { content: 'Test the parser', status: 'completed' }] })
  assert.match(await s.batch(), /1 of 3 checkbox items open/)
  await s.call('TodoWrite', { todos: [{ content: 'Write the parser', status: 'completed' }, { content: 'Test the parser', status: 'completed' }, { content: 'Task 2', status: 'completed' }] })
  assert.equal(await s.batch(), undefined, 'nothing open: no note')
  assert.match(flat(await s.band()), /✓ P━/)
  assert.match(flat(await s.band()), /3\/3 tasks· plan complete/)
  assert.match(s.toasts.at(-1), /the plan is complete/)
})

test('a step named by its task number ticks that task; two tasks of one number tick neither', async () => {
  const { tickPlan } = await import('../hooks/register.mjs')
  assert.equal(tickPlan(SMALL, ['Task 1']).count, 2)
  assert.equal(tickPlan(SMALL, ['task 2.']).text, SMALL.replace('- [ ] Write the README', '- [x] Write the README'))
  assert.deepEqual(tickPlan(SMALL, ['Task 3', 'Task 1']).missed, ['Task 3'])
  const twice = '## A\n### Task 1: X\n- [ ] a\n## B\n### Task 1: Y\n- [ ] b\n'
  assert.equal(tickPlan(twice, ['Task 1']).count, 0)
  assert.deepEqual(tickPlan(twice, ['Task 1', ' a ']).missed, ['Task 1'])
  assert.equal(tickPlan('### Task 12: Z\n- [ ] z\n', ['Task 1']).count, 0, 'Task 1 is not Task 12')
})

test('the pane lists sections, open items and the steps that named nothing', async () => {
  const s = await boot(small())
  await s.begin()
  await s.call('mcp__ccd_turn__update_plan', list('Write the parser', 'Fix the lint'))
  await s.call('mcp__ccd_turn__update_plan', { advance: true })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  const text = flat(await s.pane())
  assert.match(text, /Plan Keeper {2}1\/3/)
  assert.match(text, /C:\/Users\/u\/\.claude\/plans\/s\.md/)
  assert.match(text, /active because: you picked it among the plans of this folder · last tick \d\d:\d\d/)
  assert.match(text, /◐ Task 1: Parser\n.*\n1\/2/)
  assert.match(text, /○ Task 2: Docs\n.*\n0\/1/)
  assert.match(text, / {4}○ Test the parser/)
  assert.doesNotMatch(text, /○ Write the parser/)
  assert.match(text, /Done steps that named no single item {4}· Fix the lint/)
})

test('/plan-keeper opens and closes the pane, hides the band, stops and starts tracking', async () => {
  const s = await boot(small())
  await s.begin()
  assert.equal(await s.cmd(), 'Plan pane opened.')
  assert.deepEqual([...s.panes], ['plan-keeper'])
  assert.equal(await s.cmd(), 'Plan pane closed.')
  assert.deepEqual([...s.panes], [])

  await s.cmd('hide')
  assert.equal(await s.band(), null)
  await s.cmd('show')
  assert.match(flat(await s.band()), /0\/3/)

  assert.match(await s.cmd('off'), /stopped tracking/)
  assert.equal(await s.band(), null)
  assert.match(flat(await s.pane()), /Tracking is stopped for this chat/)
  assert.equal(await s.start('clear'), undefined, 'a cleared chat picks no plan while tracking is off')
  const n = s.toasts.length
  await s.start('clear')
  assert.equal(s.toasts.length, n, 'tracking off: no offer')
  assert.equal(await s.cmd('on'), 'Plan Keeper is on. 1 plan of this folder has open items: /plan-keeper, then "switch plan", picks one.')
  assert.equal(await s.band(), null, 'on attaches none')
  await s.pick()
  assert.match(flat(await s.band()), /0\/3/)
})

test('/plan-keeper with a path tracks that plan; a file without items or one that is not there does not', async () => {
  const disk = makeFs({ [PLANS + '/s.md']: SMALL, [CWD + '/notes/todo.md']: '- [ ] one\n- [x] two\n', [CWD + '/notes/prose.md']: 'no items\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  assert.match(await s.cmd('notes/missing.md'), /could not read D:\/work\/app\/notes\/missing\.md/)
  assert.match(await s.cmd('notes/prose.md'), /has no checkbox items/)
  assert.match(flat(await s.band()), /▣ P━/, 'the plan stays')
  assert.equal(await s.cmd('"notes/todo.md"'), 'Plan Keeper tracks D:/work/app/notes/todo.md: 1 of 2 items open.')
  assert.match(flat(await s.band()), /▣ todo/)
  assert.match(flat(await s.band()), /1\/2/)
})

test('the band\'s buttons: plan opens the pane, ✕ hides the band for the chat and across a reload', async () => {
  const state = new Map()
  const disk = small()
  const s = await boot(disk, { state })
  await s.begin()
  await button(await s.band(), 'pane').props.onPress()
  assert.deepEqual([...s.panes], ['plan-keeper'])
  await button(await s.band(), 'hide').props.onPress()
  assert.equal(await s.band(), null)
  const again = await boot(disk, { state })
  assert.equal(await again.band(), null, 'hidden stays hidden')
  assert.match(flat(await again.pane()), /Plan Keeper {2}0\/3/, 'the pane still shows the plan')
  await button(await again.pane(), 'band').props.onPress()
  assert.match(flat(await again.band()), /0\/3/)
})

test('the pane\'s buttons: switch plan offers the folder\'s other plans, stop tracking lets the plan go', async () => {
  const disk = makeFs({ [PLANS + '/s.md']: [SMALL, T], [PLANS + '/older.md']: ['Work in D:\\work\\app.\n- [ ] x\n- [ ] y\n', T - DAY], [PLANS + '/done.md']: ['Work in D:\\work\\app.\n- [x] x\n', T], [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  await button(await s.pane(), 'switch').props.onPress()
  const offered = flat(await s.pane())
  assert.match(offered, /Plans of this folder with open items/)
  assert.match(offered, /older\.md \(2 open\)/)
  assert.doesNotMatch(offered, /s\.md \(|done\.md/, 'not the active plan, not a finished one')
  await button(await s.pane(), 'c0').props.onPress()
  assert.match(flat(await s.band()), /▣ older/)
  assert.doesNotMatch(flat(await s.pane()), /Plans of this folder/, 'the list shuts once one is picked')
  await button(await s.pane(), 'stop').props.onPress()
  assert.equal(await s.band(), null)
  const n = s.toasts.length
  await button(await s.pane(), 'start').props.onPress()
  assert.equal(await s.band(), null, 'tracking again attaches no plan')
  assert.match(s.toasts[n], /of this folder ha(s|ve) open items/)
  await s.pick()
  assert.match(flat(await s.band()), /▣ P━/)
})

test('a complete plan is let go at the next prompt and not picked again', async () => {
  const disk = makeFs({ [PLANS + '/one.md']: 'Work in D:\\work\\app.\n- [ ] Ship it\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  await s.call('mcp__ccd_turn__update_plan', list('Ship it'))
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.match(flat(await s.band()), /1\/1 tasks· plan complete/)
  assert.equal(await s.batch(), undefined)
  await s.prompt('next thing')
  assert.equal(await s.band(), null)
  assert.equal(await s.start('clear'), undefined)
  assert.equal(await s.band(), null)
})

test('a tick made by hand in the plan file shows on the band; band: off draws none', async () => {
  const disk = makeFs({ [CWD + '/docs/plans/p.md']: '- [ ] a\n- [ ] b\n' })
  const s = await boot(disk)
  await s.begin()
  assert.match(flat(await s.band()), /0\/2/)
  await disk.fs.write(CWD + '/docs/plans/p.md', '- [x] a\n- [ ] b\n')
  await s.call('Edit', { file_path: CWD + '/docs/plans/p.md' })
  assert.match(flat(await s.band()), /1\/2/)
  await disk.fs.write(CWD + '/docs/plans/p.md', '- [x] a\n- [x] b\n')
  await s.turnEnd()
  assert.match(flat(await s.band()), /2\/2/, 'a turn end reads the file again')

  const off = await boot(makeFs({ [CWD + '/docs/plans/p.md']: '- [ ] a\n' }), { options: { band: 'off' } })
  await off.begin()
  assert.equal(await off.band(), null)
  assert.doesNotMatch(flat(await off.pane()), /hide band|show band/)
})

test('a new plan starts with no unmatched steps; a reload keeps them', async () => {
  const state = new Map()
  const disk = makeFs({ [PLANS + '/s.md']: SMALL, [CWD + '/docs/plans/n.md']: '- [ ] z\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk, { state })
  await s.begin()
  await s.call('mcp__ccd_turn__update_plan', list('Fix the lint'))
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.match(flat(await s.pane()), /· Fix the lint/)
  const again = await boot(disk, { state })
  assert.match(flat(await again.pane()), /· Fix the lint/)
  await again.call('Write', { file_path: CWD + '/docs/plans/n.md' })
  assert.doesNotMatch(flat(await again.pane()), /Fix the lint/)
  assert.match(flat(await again.pane()), /Plan Keeper {2}0\/1/)
})

// ---- 0.2: what the review found

const done = (...steps) => ({ todos: steps.map((content) => ({ content, status: 'completed' })) })

test('the closing note comes once per finished list: not again for a tick by hand or a reload, again for a new list', async () => {
  const state = new Map()
  const disk = small()
  const s = await boot(disk, { state })
  await s.begin()
  await s.call('TodoWrite', done('Fix the lint'))
  assert.match(await s.batch(), /3 of 3 checkbox items open/)
  // Claude ticks an item in the file, as the note asked
  await disk.fs.write(PLANS + '/s.md', SMALL.replace('- [ ] Write the parser', '- [x] Write the parser'))
  await s.call('Edit', { file_path: PLANS + '/s.md' })
  assert.equal(await s.batch(), undefined, 'the same list: no second note')
  assert.match(flat(await s.band()), /1\/3/)
  const again = await boot(disk, { state })
  assert.equal(await again.batch(), undefined, 'nor after a reload')
  await again.call('TodoWrite', done('Fix the lint', 'Fix the types'))
  assert.match(await again.batch(), /2 of 3 checkbox items open/, 'another list that ends short is put again')
  assert.equal(await again.batch(), undefined)
})

test('a new plan and a cleared chat are noted afresh, with no unmatched steps', async () => {
  const disk = makeFs({ [PLANS + '/s.md']: SMALL, [CWD + '/docs/plans/n.md']: '- [ ] z\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  await s.call('TodoWrite', done('Fix the lint'))
  assert.match(await s.batch(), /named no single plan item: "Fix the lint"/)
  await s.call('Write', { file_path: CWD + '/docs/plans/n.md' })
  assert.match(await s.batch(), /n\.md, 1 of 1 checkbox items open/, 'the same list against another plan')
  assert.doesNotMatch(flat(await s.pane()), /Fix the lint/)

  await s.cmd(PLANS + '/s.md')
  await s.call('TodoWrite', done('Fix the lint', 'More lint'))
  // "Fix the lint" was done before s.md became the plan again: held, not unmatched
  assert.match(await s.batch(), /named no single plan item: "More lint"\./)
  await s.start('clear')
  assert.doesNotMatch(flat(await s.pane()), /lint/, 'a cleared chat has no unmatched steps')
  await s.call('TodoWrite', done('Fix the lint', 'More lint'))
  assert.match(await s.batch(), /3 of 3 checkbox items open/, 'and its list is put to Claude again')
})

test('/plan-keeper on keeps a plan that is tracked, and shows the band again', async () => {
  const disk = makeFs({ [PLANS + '/s.md']: SMALL, [CWD + '/notes/todo.md']: '- [ ] one\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  await s.cmd('notes/todo.md')
  await s.cmd('hide')
  assert.equal(await s.cmd('on'), 'Plan Keeper tracks D:/work/app/notes/todo.md.')
  assert.match(flat(await s.band()), /▣ todo/, 'not swapped for the folder\'s newest, and no longer hidden')
  assert.equal(await s.cmd('..\\app\\notes\\missing.md'), 'Plan Keeper could not read D:/work/app/../app/notes/missing.md.')
})

test('a finished plan unticked by hand before the next prompt is kept; a slash command lets none go', async () => {
  const disk = makeFs({ [PLANS + '/one.md']: 'Work in D:\\work\\app.\n- [ ] Ship it\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  await s.call('TodoWrite', done('Ship it'))
  await s.turnEnd()
  assert.match(flat(await s.band()), /plan complete/)
  await s.prompt('/plan-keeper')
  assert.match(flat(await s.band()), /plan complete/, 'a command is no next prompt')
  await disk.fs.write(PLANS + '/one.md', 'Work in D:\\work\\app.\n- [ ] Ship it\n') // the ship failed
  await s.prompt('try again')
  assert.match(flat(await s.band()), /0\/1/)
  assert.match(flat(await s.band()), /task list done, 1 open/)
})

test('a plan let go as finished does not stop tracking: the next plan of the folder is offered', async () => {
  const disk = makeFs({ [PLANS + '/one.md']: 'Work in D:\\work\\app.\n- [ ] Ship it\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  await s.call('TodoWrite', done('Ship it'))
  await s.turnEnd()
  // A path at the start of a prompt is no slash command
  await s.prompt('/home/u/notes.txt has the logs')
  assert.match(flat(await s.pane()), /No plan is active in this chat/)
  await disk.fs.write(PLANS + '/two.md', 'Work in D:\\work\\app.\n- [ ] More\n')
  assert.equal(await s.start('clear'), undefined)
  assert.deepEqual(await s.offered(), ['two.md'])
})

test('a plan file that is gone: no band, the pane says so, and a draw asks for no other draw', async () => {
  const disk = makeFs({ [CWD + '/docs/plans/p.md']: '- [ ] a\n' })
  const state = new Map()
  const s = await boot(disk, { state })
  await s.begin()
  state.set('plan', { path: CWD + '/docs/plans/gone.md', why: 'written' })
  let reads = 0
  const read = disk.fs.read
  disk.fs.read = (p) => (/gone\.md$/.test(p) && reads++, read(p))
  const again = await boot(disk, { state })
  const before = again.draws()
  assert.equal(await again.band(), null)
  assert.equal(await again.band(), null)
  const pane = flat(await again.pane())
  assert.match(pane, /The plan file cannot be read \(moved or deleted\):D:\/work\/app\/docs\/plans\/gone\.md/)
  assert.doesNotMatch(pane, /No plan is active/)
  assert.equal(again.draws(), before, 'a draw that reads the file does not invalidate')
  assert.equal(reads, 1, 'and the file that is gone is read once, not at every draw')
  // The pane drawn first reads it too, and asks for no draw either
  const third = await boot(disk, { state })
  const start = third.draws()
  assert.match(flat(await third.pane()), /cannot be read/)
  assert.equal(third.draws(), start)
})

test('a draw that throws falls back to what lies below; another pane is not ours', async () => {
  const s = await boot(small())
  await s.begin()
  const pane = { component: 'Pane', requestId: 'plan-keeper', surface: 'terminal', props: {} }
  assert.equal(await s.render({ ...pane, requestId: 'other' }, 'theirs'), 'theirs')
  s.ui.resolve = () => {
    throw new Error('no elements')
  }
  assert.equal(await s.render(pane, 'below'), 'below')
  assert.equal(await s.render({ component: 'AbovePrompt', surface: 'terminal', props: {} }, 'below'), 'below')
})

test('the last tick belongs to its plan: another plan starts without one', async () => {
  const disk = makeFs({ [PLANS + '/s.md']: SMALL, [CWD + '/docs/plans/n.md']: '- [ ] z\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  await s.call('TodoWrite', done('Write the parser'))
  await s.turnEnd()
  assert.match(flat(await s.pane()), /last tick/)
  await s.call('Write', { file_path: CWD + '/docs/plans/n.md' })
  assert.doesNotMatch(flat(await s.pane()), /last tick/)
})

test('/resume starts another chat: the band is shown and tracking is on again', async () => {
  const s = await boot(small())
  await s.begin()
  await s.call('TodoWrite', done('Fix the lint'))
  await s.cmd('hide')
  await s.cmd('off')
  await s.start('resume')
  assert.deepEqual(s.state.get('tasks'), [], 'the other chat has its own task list')
  assert.match(flat(await s.pane()), /No plan is active in this chat/)
  assert.equal(await s.start('clear'), undefined)
  assert.match(s.toasts.at(-1), /of this folder has open items/, 'the resumed chat is offered the folder\'s plan when it clears')
})

test('tracking stopped by hand starts again with a plan this chat writes, and with track again', async () => {
  const disk = makeFs({ [PLANS + '/s.md']: SMALL, [CWD + '/docs/plans/n.md']: '- [ ] z\n', [CWD + '/src/x.js']: '' })
  const s = await boot(disk)
  await s.begin()
  await s.cmd('off')
  await s.call('Write', { file_path: CWD + '/docs/plans/n.md' })
  assert.match(flat(await s.band()), /▣ n/)
  assert.equal(s.state.get('prefs').off, false, 'a plan written turns tracking on')
  assert.match(await s.start('clear'), /n\.md/, 'tracking is on: the cleared chat is told')

  await s.cmd('off')
  await button(await s.pane(), 'start').props.onPress()
  await disk.fs.write(CWD + '/docs/plans/n.md', '- [x] z\n')
  await s.turnEnd()
  await s.prompt('next')
  assert.equal(await s.start('clear'), undefined)
  assert.match(s.toasts.at(-1), /of this folder has open items/, 'track again turned it on for later chats too')
})

test('/plan-keeper on with no plan of the folder still turns tracking on', async () => {
  const s = await boot(makeFs({ [CWD + '/notes/todo.md']: '- [ ] a\n' }))
  await s.begin()
  await s.cmd('notes/todo.md')
  await s.cmd('off')
  assert.match(flat(await s.pane()), /Tracking is stopped for this chat/)
  assert.match(await s.cmd('on'), /No plan of this folder has open items/)
  assert.match(flat(await s.pane()), /No plan is active in this chat/)
})

test('a plan written with no checkbox yet is kept at the next prompt', async () => {
  const disk = makeFs({ [CWD + '/docs/plans/n.md']: '# Plan\n\nto be filled\n' })
  const s = await boot(disk)
  await s.begin()
  await s.call('Write', { file_path: CWD + '/docs/plans/n.md' })
  await s.prompt('go on')
  assert.equal(s.state.get('plan').path, CWD + '/docs/plans/n.md')
})

test('a plan picked for a cleared chat in place of one that is gone starts without the old last tick', async () => {
  const state = new Map()
  const disk = small()
  const s = await boot(disk, { state })
  await s.begin()
  await s.call('TodoWrite', done('Write the README'))
  await s.turnEnd()
  assert.match(flat(await s.pane()), /last tick/)
  // The tracked plan was another file, deleted since
  state.set('plan', { path: PLANS + '/gone.md', why: 'written' })
  const again = await boot(disk, { state })
  assert.equal(await again.start('clear'), undefined, 'let go, with no other plan in its place')
  assert.equal(again.state.get('plan'), null)
  await again.pick()
  assert.doesNotMatch(flat(await again.pane()), /last tick/)

  // Gone, and the folder has no other plan: none is active
  const bare = new Map([['plan', { path: PLANS + '/gone.md', why: 'written' }]])
  const none = await boot(makeFs({ [CWD + '/src/x.js']: '' }), { state: bare })
  assert.equal(await none.start('clear'), undefined)
  assert.match(flat(await none.pane()), /No plan is active in this chat/)
})

test('stopping tracking ticks what the list completed first', async () => {
  const disk = small()
  const s = await boot(disk)
  await s.begin()
  await s.call('TodoWrite', done('Write the README'))
  assert.deepEqual(disk.writes, [])
  await s.cmd('off')
  assert.match(disk.text(PLANS + '/s.md'), /- \[x\] Write the README/)
})

test('the band is asked to draw when the task list changes and when a wrap-up ticks nothing', async () => {
  const s = await boot(small())
  await s.begin()
  let n = s.draws()
  await s.call('TodoWrite', { todos: [{ content: 'Fix the lint', status: 'in_progress' }] })
  assert.ok(s.draws() > n, 'a task-list change')
  await s.call('mcp__ccd_turn__update_plan', list('Fix the lint'))
  n = s.draws()
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.ok(s.draws() > n, 'the list ended: the band turns to "task list done"')
  assert.match(flat(await s.band()), /task list done, 3 open/)
})

test('an edit of a tracked plan outside a plans folder is drawn; a plan left with no items draws no band', async () => {
  const disk = makeFs({ [CWD + '/notes/todo.md']: '- [ ] a\n- [ ] b\n- [ ] c\n- [ ] d\n' })
  const s = await boot(disk)
  await s.begin()
  await s.cmd('notes/todo.md')
  await disk.fs.write(CWD + '/notes/todo.md', '- [x] a\n- [ ] b\n- [ ] c\n- [ ] d\n')
  await s.call('Edit', { file_path: 'D:\\work\\app\\notes\\todo.md' })
  const tree = await s.band()
  assert.match(flat(tree), /1\/4/)
  assert.equal(JSON.stringify(tree).match(/"color":"green","children":\["(━*)"\]/)[1].length, 5, '4.5 of 18 cells rounds up')
  await disk.fs.write(CWD + '/notes/todo.md', 'nothing left\n')
  await s.turnEnd()
  assert.equal(await s.band(), null)
})

test('only the newest 20 unmatched steps are kept, and switch plan offers at most 8 plans', async () => {
  const seed = { [PLANS + '/s.md']: [SMALL, T], [CWD + '/src/x.js']: '' }
  for (let k = 1; k <= 10; k++) seed[PLANS + `/old${k}.md`] = ['Work in D:\\work\\app.\n- [ ] x\n', T - k * 1000]
  const s = await boot(makeFs(seed))
  await s.begin()
  await s.call('TodoWrite', done(...Array.from({ length: 25 }, (_, k) => 'Chore ' + (k + 1))))
  await s.turnEnd()
  const pane = flat(await s.pane())
  assert.doesNotMatch(pane, /· Chore 5 /)
  assert.match(pane, /item {4}· Chore 6 {4}· Chore 7 /, 'the list starts at the sixth')
  assert.match(pane, /· Chore 25/)
  assert.match(s.toasts[0], /^Plan Keeper: 8 or more plans of this folder have open items/)
  await button(await s.pane(), 'switch').props.onPress()
  assert.equal(flat(await s.pane()).match(/old\d+\.md \(1 open\)/g).length, 7, '8 newest, the active one left out')
})

test('a plugin\'s slash command (/name:sub) lets no finished plan go', async () => {
  const s = await boot(makeFs({ [PLANS + '/one.md']: 'Work in D:\\work\\app.\n- [ ] Ship it\n', [CWD + '/src/x.js']: '' }))
  await s.begin()
  await s.call('TodoWrite', done('Ship it'))
  await s.turnEnd()
  await s.prompt('/caveman:caveman-stats')
  assert.match(flat(await s.band()), /plan complete/)
})

test('the note\'s rows: 8 open items one by one, more by heading without the finished ones, 15 rows at most', async () => {
  const { openItems } = await import('../hooks/register.mjs')
  const open = (n, from = 1) => Array.from({ length: n }, (_, k) => `- [ ] item ${from + k}\n`).join('')
  assert.deepEqual(openItems(open(8)).rows, Array.from({ length: 8 }, (_, k) => `- [ ] item ${k + 1}`))
  const grouped = openItems(open(2) + '## Done\n- [x] a\n- [x] b\n## Big\n' + open(7, 3))
  assert.deepEqual(grouped.rows, ['- (before the first heading): 2 of 2 open', '- Big: 7 of 7 open'])
  assert.deepEqual([grouped.open, grouped.total], [9, 11])
  const sections = (n) => Array.from({ length: n }, (_, k) => `## S${k + 1}\n- [ ] x${k + 1}\n`).join('')
  const fifteen = openItems(sections(15)).rows
  assert.equal(fifteen.length, 15)
  assert.equal(fifteen[14], '- S15: 1 of 1 open')
  const sixteen = openItems(sections(16)).rows
  assert.equal(sixteen.length, 15)
  assert.equal(sixteen[14], '- and 2 more')
})

test('the same plan named again keeps its last tick', async () => {
  const s = await boot(small())
  await s.begin()
  await s.call('TodoWrite', done('Write the README'))
  await s.turnEnd()
  await s.cmd(PLANS + '/s.md')
  assert.match(flat(await s.pane()), /last tick/)
})

test('tracking stopped and started with the same plan and list brings no second note; a reload still brings the first', async () => {
  const state = new Map()
  const disk = small()
  const s = await boot(disk, { state })
  await s.begin()
  await s.call('TodoWrite', done('Fix the lint'))
  await s.turnEnd()
  // Reloaded with the step already held and no note yet: the plan is read for it
  const again = await boot(disk, { state })
  assert.match(await again.batch(), /3 of 3 checkbox items open/)
  await again.cmd('off')
  await again.cmd('on')
  await again.pick()
  assert.match(again.state.get('plan').path, /s\.md$/)
  assert.equal(await again.batch(), undefined)
})

test('/resume with a plan tracked ticks nothing: the list of the chat left is gone first', async () => {
  const disk = small()
  const s = await boot(disk)
  await s.begin()
  await s.call('TodoWrite', done('Write the README'))
  await s.start('resume')
  assert.deepEqual(disk.writes, [])
  assert.equal(s.state.get('plan'), null)
})

test('the plan is kept with the transcript, and written again when /clear empties it', async () => {
  const s = await boot(small())
  await s.begin()
  const plans = () => s.sets.filter((x) => x.key === 'plan')
  assert.ok(plans().length && plans().every((x) => x.opts && x.opts.lasts === 'transcript'), 'every write of the plan lasts')
  s.sets.length = 0
  await s.start('clear')
  assert.equal(plans().length, 1, 'the cleared chat saves the plan once more')
  assert.equal(plans()[0].opts.lasts, 'transcript')
  assert.match(s.state.get('plan').path, /s\.md$/)
})

test('new process + restored value: the plan is active and stays in state for the next handoff', async () => {
  for (const [source, restoredFirst] of [['resume', false], ['fork', false], ['resume', true]]) {
    const disk = small()
    const s = await boot(disk)
    const kept = { path: PLANS + '/s.md', why: 'named' }
    // The engine puts the value back after SessionStart (restoredFirst: before it, should the order differ):
    // the start neither lets the plan go nor writes one
    if (restoredFirst) await s.restore('plan', kept)
    s.sets.length = 0
    await s.start(source)
    assert.ok(!s.sets.some((x) => x.key === 'plan'), source + ': the start writes no plan')
    if (!restoredFirst) await s.restore('plan', kept)
    assert.deepEqual(s.state.get('plan'), kept, source + ': PLAN_REF holds the restored plan')
    assert.match(flat(await s.band()), /0\/3/, source + ': the band shows it')
    assert.match(flat(await s.pane()), /s\.md/)
    assert.deepEqual(s.state.get('tasks'), [], 'the old task list is forgotten')
    // A tick goes to that plan
    await s.call('TodoWrite', done('Write the README'))
    await s.call('Bash', { command: 'cd x && gh pr merge 5 --merge' })
    assert.match(disk.text(PLANS + '/s.md'), /\[x\] Write the README/)
  }
})

test('a switch to another chat inside the same process leaves the old chat\'s plan inactive', async () => {
  const s = await boot(small())
  await s.begin()
  assert.match(s.state.get('plan').path, /s\.md$/)
  await s.start('resume')
  assert.equal(s.state.get('plan'), null, 'not in PLAN_REF')
  assert.match(flat(await s.pane()), /No plan is active in this chat/)
  await s.start('fork')
  assert.equal(s.state.get('plan'), null)
  // A kept plan the engine brings for the chat switched to is its own
  await s.restore('plan', { path: PLANS + '/s.md', why: 'named' })
  assert.match(flat(await s.band()), /0\/3/)
})

test('the chat\'s id and folder are read again at each start', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 'old-chat' })
  await s.begin()
  await s.fire('classic.SessionStart', { source: 'resume', session_id: 'newchat99', cwd: 'D:/work/other' }, { additionalContext: [] })
  await s.call(UP, { items: items('A one', 'B two', 'C three') })
  const path = disk.writes.find((p) => /plans\/other-/.test(k(p)))
  assert.ok(path, 'the plan goes under the new folder')
  assert.match(path, /newchat9\.md$/)
})

test('a /clear names the new chat\'s plan after the cleared chat, not the one before', async () => {
  const d = makeFs({})
  const s = await boot(d, { sid: 'old-chat' })
  await s.begin()
  await s.fire('classic.SessionStart', { source: 'clear', session_id: 'newchat99', cwd: 'D:/work/other' }, { additionalContext: [] })
  await s.call(UP, { items: items('A one', 'B two', 'C three') })
  assert.match(d.writes[0] || '', /plans\/other-.*newchat9\.md$/)
})

test('only the engine restores the plan: another plugin\'s write or the module\'s own changes nothing', async () => {
  const s = await boot(small())
  await s.begin()
  await s.fire('state.set', { plugin: 'plan-keeper', key: 'plan', value: null }, {}, { plugin: 'plan-keeper', tier: 'user' })
  assert.match(flat(await s.band()), /0\/3/)
})

test('a restored plan replaces the active one, a null restore lets it go, and the band follows', async () => {
  const d = makeFs({ [PLANS + '/s.md']: SMALL, [PLANS + '/t.md']: '- [ ] Only\n', [CWD + '/src/x.js']: '' })
  const s = await boot(d)
  await s.begin()
  await s.band()
  await s.restore('plan', { path: PLANS + '/t.md', why: 'named' })
  assert.match(flat(await s.band()), /0\/1/)
  await s.restore('plan', null)
  assert.equal(await s.band(), null)
})

test('a reload keeps the chat: a switch to another chat after it leaves no plan active', async () => {
  const disk = small()
  const state = new Map()
  const s = await boot(disk, { state })
  await s.begin()
  assert.match(s.state.get('plan').path, /s\.md$/)
  const again = await boot(disk, { state })
  await again.start('resume')
  assert.equal(again.state.get('plan'), null)
  assert.match(flat(await again.pane()), /No plan is active in this chat/)
  // The marker is not kept with the transcript: a new process must start without it
  assert.ok(s.sets.some((x) => x.key === 'started' && !x.opts), 'started is written without lasts')
})

test('a restored generated plan whose file is gone does not block the next plan', async () => {
  const state = new Map()
  const first = makeFs({})
  const s = await boot(first, { state })
  await s.call(UP, { intro: 'First', items: items('A one', 'B two', 'C three') })
  const gone = s.state.get('plan').path
  const empty = makeFs({})
  const t = await boot(empty, { state })
  await t.call(UP, { intro: 'Second', items: items('X one', 'Y two', 'Z three'), scope: 'first_task' })
  const path = genPath(empty)
  assert.ok(path && k(path) !== k(gone), 'a new plan is written')
  assert.equal(t.state.get('plan').path, path)
})

test('a switch that empties the state like /clear leaves the old plan inactive and unticked', async () => {
  const d = small()
  const s = await boot(d)
  await s.begin()
  s.state.clear()
  await s.start('resume')
  await s.call('TodoWrite', done('Write the README'))
  await s.turnEnd()
  assert.match(flat(await s.pane()), /No plan is active/)
  assert.deepEqual(d.writes, [])
})

test('/clear sets the started marker again, so a later switch drops the plan', async () => {
  const s = await boot(small())
  await s.begin()
  s.state.clear()
  await s.start('clear')
  assert.equal(s.state.get('started'), true)
  await (await boot(small(), { state: s.state })).start('resume')
  assert.equal(s.state.get('plan'), null)
})

test('a resume or fork start sets the started marker', async () => {
  for (const source of ['resume', 'fork']) {
    const s = await boot(small())
    await s.start(source)
    assert.equal(s.state.get('started'), true, source)
  }
})

test('a resumed process, then a switch inside it, drops the restored plan', async () => {
  const s = await boot(small())
  await s.start('resume')
  await s.restore('plan', { path: PLANS + '/s.md', why: 'named' })
  await s.start('resume')
  assert.equal(s.state.get('plan'), null)
})

test('a gone generated plan: a continuation list writes a new one', async () => {
  const d = makeFs({})
  const s = await boot(d)
  await s.start('resume')
  await s.restore('plan', { path: HOME + '/.claude/mods-data/plan-keeper/plans/app-x/g.md', why: 'generated' })
  await s.call(UP, { items: items('X one', 'Y two', 'Z three'), scope: 'continuation' })
  assert.equal(d.writes.length, 1)
})

// ---- plans written from the task list

const { djb2, slugOf, planRowSvg, planView, briefTask } = await import('../hooks/register.mjs?helpers')
const GEN = `${HOME}/.claude/mods-data/plan-keeper/plans/app-${djb2('d:/work/app')}`
const UP = 'mcp__ccd_turn__update_plan'
const items = (...texts) => texts.map((content, k) => ({ content, status: k ? 'pending' : 'in_progress' }))
const genPath = (disk) => disk.writes.find((p) => k(p).startsWith(k(GEN) + '/'))

test('a task list of three steps gets a plan written for it; two steps get none', async () => {
  const two = makeFs({})
  const s2 = await boot(two, { sid: 'abcdef1234' })
  await s2.call(UP, { items: items('Look around', 'Fix it') })
  assert.deepEqual(two.writes, [])
  assert.ok(!s2.state.get('plan'))

  const disk = makeFs({})
  const s = await boot(disk, { sid: 'abcdef1234' })
  await s.call(UP, { intro: 'Read the code', items: items('Read the code', 'Write the fix', 'Run the tests'), scope: 'first_task' })
  const path = genPath(disk)
  assert.ok(path, 'a plan file is written under the generated plans folder')
  assert.match(path, /\/2026-11-01-\d{4}-read-the-code-abcdef12\.md$/)
  const text = disk.text(path)
  assert.match(text, /^<!-- plan-keeper \{"v":1,"cwd":"D:\/work\/app","session":"abcdef1234","source":"task-list"\} -->\n# Read the code\n\n- \[ \] Read the code\n- \[ \] Write the fix\n- \[ \] Run the tests\n$/)
  assert.deepEqual(s.state.get('plan'), { path, why: 'generated' })
  assert.match(flat(await s.band()), /0\/3/)
})

test('the generated plan ticks as its steps complete', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: items('Read the code', 'Write the fix', 'Run the tests') })
  const path = genPath(disk)
  await s.call(UP, { advance: true })
  await s.call(UP, { done: [2] })
  await s.turnEnd()
  assert.match(disk.text(path), /- \[x\] Read the code\n- \[x\] Write the fix\n- \[ \] Run the tests/)
  await s.call(UP, { start: 3 })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'done' })
  assert.match(disk.text(path), /- \[x\] Run the tests/)
})

test('steps already completed are written ticked; a continuation adds new steps; a new task starts a new plan', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { intro: 'Look around', items: [{ content: 'Look around', status: 'completed' }, ...items('Fix A', 'Test A')] })
  const first = genPath(disk)
  assert.match(disk.text(first), /- \[x\] Look around\n- \[ \] Fix A/)
  // The band names a generated plan by its title, not its dated file name
  const band = flat(await s.band())
  assert.match(band, /▣ Look around/)
  assert.doesNotMatch(band, /\d{4}-\d\d-\d\d/)
  await s.call(UP, { items: [{ content: 'Look around', status: 'completed' }, ...items('Fix A', 'Test A', 'Ship A')], scope: 'continuation' })
  assert.match(disk.text(first), /- \[ \] Test A\n- \[ \] Ship A\n$/)
  assert.equal((disk.text(first).match(/Fix A/g) || []).length, 1)
  await s.call(UP, { intro: 'Plan B', items: items('Plan B', 'Build B', 'Check B'), scope: 'new_task' })
  const plan = s.state.get('plan')
  assert.notEqual(k(plan.path), k(first))
  assert.match(disk.text(plan.path), /# Plan B/)
  // A new task of two steps lets the plan go and writes none; its completed step ticks nothing in the old plan
  const before = disk.writes.length
  await s.call(UP, { items: [{ content: 'Build B', status: 'completed' }, ...items('Done')], scope: 'new_task' })
  assert.equal(s.state.get('plan'), null)
  assert.equal(disk.writes.length, before)
  assert.match(disk.text(plan.path), /- \[ \] Build B/)
})

test('a plan with items stays the plan; a plan mode plan in prose is replaced and named as the source', async () => {
  const disk = makeFs(folderSeed())
  const s = await boot(disk, { sid: 's1' })
  await s.begin()
  await s.call(UP, { items: items('Write tests', 'Fix', 'Ship') })
  assert.match(s.state.get('plan').path, /plans\/a\.md$/)
  assert.equal(genPath(disk), undefined)

  const prose = PLANS + '/prose.md'
  const d2 = makeFs({ [prose]: '# Plan\n\nJust prose, no boxes.\n' })
  const s2 = await boot(d2, { sid: 's1' })
  await s2.call('ExitPlanMode', {}, { result: { filePath: prose } })
  await s2.call(UP, { items: items('One', 'Two', 'Three') })
  const path = genPath(d2)
  assert.ok(path)
  assert.match(d2.text(path), new RegExp('Source: ' + prose.replace(/[.]/g, '\\.')))
  assert.equal(s2.state.get('plan').why, 'generated')
})

test('a subagent\'s task list and a chat with tracking off write no plan', async () => {
  const disk = makeFs({})
  const s = await boot(disk)
  await s.call(UP, { items: items('A', 'B', 'C') }, { agentId: 'sub1' })
  assert.deepEqual(disk.writes, [])
  await s.cmd('off')
  await s.call(UP, { items: items('A', 'B', 'C') })
  assert.deepEqual(disk.writes, [])
})

test('after a restart the generated plan with open items is offered, from the home folder too', async () => {
  const disk = makeFs({})
  const s = await boot(disk)
  await s.call(UP, { items: items('A one', 'B two', 'C three') })
  const path = genPath(disk)
  assert.ok(!/-\.md$/.test(path), 'no id: no trailing dash')
  const fresh = await boot(disk)
  assert.equal(await fresh.start(), undefined)
  assert.ok(!fresh.state.get('plan'))
  assert.deepEqual(await fresh.offered(), [path.split('/').pop()])

  const home = makeFs({})
  const h = await boot(home, { cwd: HOME })
  await h.call(UP, { items: items('A one', 'B two', 'C three') })
  assert.ok(home.writes.length === 1)
  const again = await boot(home, { cwd: HOME })
  assert.equal(await again.start(), undefined)
  assert.equal((await again.offered()).length, 1)
})

test('cache keeper\'s continuation reattaches the plan of its "Plan:" line, and no other path in it', async () => {
  const disk = makeFs({ ...folderSeed(), [PLANS + '/other-plan.md']: '- [ ] Other\n' })
  const s = await boot(disk)
  const text = `Handoff from my previous session. Plan: ${PLANS}/a.md\nKey files: ${PLANS}/other-plan.md`
  await s.promptFrom(text, { kind: 'plugin', name: 'cache-keeper' })
  assert.equal(s.state.get('plan'), undefined, 'a "Plan:" that is not its own line names nothing')
  await s.promptFrom(`Handoff from my previous session.\nPlan: ${PLANS}/a.md\n\nKey files: ${PLANS}/other-plan.md`, { kind: 'plugin', name: 'cache-keeper' })
  assert.match(s.state.get('plan').path, /plans\/a\.md$/)
  // Another plugin's prompt names nothing
  const t = await boot(disk)
  await t.promptFrom(`Plan: ${PLANS}/a.md`, { kind: 'plugin', name: 'other' })
  assert.equal(t.state.get('plan'), undefined)
})

test('under a busy savvy-progress band the plan row keeps its bar and is not dimmed', async () => {
  const disk = makeFs({})
  const state = new Map()
  const s = await boot(disk, { state })
  await s.call(UP, { items: items('Read the code', 'Write the fix', 'Run the tests') })
  const alone = JSON.stringify(await s.band())
  state.set('flow', { title: 'x', total: 2, done: 0, isFinished: false })
  state.set('agents', [{ status: 'running' }])
  assert.equal(JSON.stringify(await s.band()), alone)
  assert.ok(alone.includes('━'))
  assert.doesNotMatch(svgOf(await desk(s)).source, /opacity="0\.6"/)
})

test('a generated plan in its own folder is reattached by cache keeper\'s "Plan:" line', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: items('A one', 'B two', 'C three') })
  const path = genPath(disk)
  const fresh = await boot(disk, { cwd: 'D:/elsewhere' })
  await fresh.promptFrom(`Handoff from my previous session.\nPlan: ${path}\n\nbody`, { kind: 'plugin', name: 'cache-keeper' })
  assert.deepEqual(fresh.state.get('plan'), { path, why: 'handoff' })
  // The fresh chat's first list goes on with the plan it was handed
  await fresh.call(UP, { items: items('B two', 'D four', 'E five'), scope: 'first_task' })
  assert.equal(fresh.state.get('plan').path, path)
  assert.match(disk.text(path), /- \[ \] C three\n- \[ \] D four\n- \[ \] E five\n$/)
  // A "Plan:" file with no checkbox item is not attached
  const prose = PLANS + '/prose.md'
  const d2 = makeFs({ [prose]: '# Just prose\n' })
  const t = await boot(d2)
  await t.promptFrom(`Handoff.\nPlan: ${prose}\n`, { kind: 'plugin', name: 'cache-keeper' })
  assert.ok(!t.state.get('plan'))
})

test('the chat that wrote a plan grows it by a first_task or unscoped list, also after a /clear; a restarted chat\'s unscoped list starts a new one', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: items('A one', 'B two', 'C three'), scope: 'first_task' })
  const path = genPath(disk)
  await s.call(UP, { items: items('A one', 'B two', 'C three', 'D four'), scope: 'first_task' })
  await s.start('clear')
  await s.call(UP, { items: items('E five', 'F six', 'G seven') })
  assert.equal(s.state.get('plan').path, path)
  assert.match(disk.text(path), /- \[ \] D four\n- \[ \] E five\n- \[ \] F six\n- \[ \] G seven\n$/)
  const fresh = await boot(disk, { sid: 's2' })
  await fresh.begin()
  assert.equal(fresh.state.get('plan').why, 'folder')
  await fresh.call(UP, { items: items('X one', 'Y two', 'Z three') })
  assert.notEqual(fresh.state.get('plan').path, path)
  assert.ok(!disk.text(path).includes('X one'))
})

test('a new task\'s list: the old list\'s completions tick the old plan, the new list\'s tick nothing there', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  const old = genPath(disk)
  await s.call(UP, { done: [1, 2, 3] })
  await s.call(UP, { items: [{ content: 'Zeta', status: 'completed' }, { content: 'Beta', status: 'completed' }, ...items('Delta', 'Eps')], scope: 'new_task' })
  assert.match(disk.text(old), /- \[x\] Alpha\n- \[x\] Beta\n- \[x\] Gamma/)
  const d2 = makeFs({})
  const t = await boot(d2, { sid: 's1' })
  await t.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  const o2 = genPath(d2)
  await t.call(UP, { items: [{ content: 'Beta', status: 'completed' }, ...items('Delta', 'Eps')], scope: 'new_task' })
  assert.match(d2.text(o2), /- \[ \] Beta/)
})

test('a fresh chat\'s first task does not grow a plan picked from an earlier chat; a continuation does', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 'old1' })
  await s.call(UP, { items: items('Old A', 'Old B', 'Old C') })
  const old = genPath(disk)
  const fresh = await boot(disk, { sid: 'new1' })
  await fresh.begin()
  assert.equal(fresh.state.get('plan').path, old)
  await fresh.call(UP, { intro: 'New X', items: items('New X', 'New Y', 'New Z'), scope: 'first_task' })
  assert.ok(!disk.text(old).includes('New X'))
  assert.match(disk.text(fresh.state.get('plan').path), /# New X/)
  const back = await boot(disk, { sid: 'new3' })
  await back.cmd(old)
  await back.call(UP, { items: items('Old A', 'Old D', 'Old E'), scope: 'continuation' })
  assert.match(disk.text(old), /- \[ \] Old C\n- \[ \] Old D\n- \[ \] Old E\n$/)
})

test('a continuation marks the open steps of the list it replaces that it left out; done ones stay as they are', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: [{ content: 'Look around', status: 'completed' }, ...items('Build it with a proxy', 'Ship')] })
  const path = genPath(disk)
  // Reworded and dropped: the old open items stay, marked
  await s.call(UP, { items: [{ content: 'Look around', status: 'completed' }, ...items('Build it with a script', 'Check it')], scope: 'continuation' })
  assert.match(disk.text(path), /\n\n- \[x\] Look around\n- \[ \] \(left out of a newer task list\) Build it with a proxy\n- \[ \] \(left out of a newer task list\) Ship\n- \[ \] Build it with a script\n- \[ \] Check it\n$/)
  assert.match(flat(await s.band()), /1\/5 tasks \(2 left out\)/)
  // Done in the old list: stays ticked though the new list leaves it out
  await s.call(UP, { advance: true })
  await s.call(UP, { items: items('Check it', 'Report'), scope: 'continuation' })
  assert.match(disk.text(path), /- \[x\] Look around\n.* Build it with a proxy\n.* Ship\n- \[x\] Build it with a script\n- \[ \] Check it\n- \[ \] Report\n$/)
  // The same list again marks and adds nothing: no write
  const before = disk.writes.length
  await s.call(UP, { items: items('Check it', 'Report'), scope: 'continuation' })
  assert.equal(disk.writes.length, before)
  // Completed in the old list but unticked by hand: the item stays, unticked
  await s.call(UP, { done: [1] })
  await s.call(UP, { items: [{ content: 'Check it', status: 'completed' }, ...items('Report')], scope: 'continuation' })
  await disk.fs.write(path, disk.text(path).replace('- [x] Check it', '- [ ] Check it'))
  await s.call(UP, { items: items('Report', 'Wrap'), scope: 'continuation' })
  assert.match(disk.text(path), /- \[ \] Check it\n- \[ \] Report\n- \[ \] Wrap\n$/)
})

test('a continuation keeps an item ticked by hand though its open step is left out', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  const path = genPath(disk)
  await disk.fs.write(path, disk.text(path).replace('- [ ] Beta', '- [x] Beta'))
  await s.call(UP, { items: items('Alpha', 'Delta'), scope: 'continuation' })
  assert.match(disk.text(path), /- \[ \] Alpha\n- \[x\] Beta\n- \[ \] \(left out of a newer task list\) Gamma\n- \[ \] Delta\n$/)
  assert.deepEqual(s.state.get('removed')[0].items, ['Gamma'])
})

test('a continuation keeps the line endings of a CRLF plan when it marks an item', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  const path = genPath(disk)
  await disk.fs.write(path, disk.text(path).replace(/\n/g, '\r\n'))
  await s.call(UP, { items: items('Alpha', 'Gamma'), scope: 'continuation' })
  assert.match(disk.text(path), /- \[ \] Alpha\r\n- \[ \] \(left out of a newer task list\) Beta\r\n- \[ \] Gamma\r\n$/)
})

test('a step listed twice is written once; a name taken in the same minute gets a number; a failed write toasts', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { intro: 'Run tests', items: [...items('Run tests', 'Fix', 'Ship'), { content: 'run tests', status: 'completed' }] })
  const first = genPath(disk)
  assert.equal((disk.text(first).match(/run tests/gi) || []).length, 2, 'the title and one item')
  assert.match(disk.text(first), /- \[x\] Run tests\n- \[ \] Fix\n- \[ \] Ship\n$/)
  await s.call(UP, { intro: 'Run tests', items: items('Run tests', 'Fix', 'Ship'), scope: 'new_task' })
  assert.match(s.state.get('plan').path, /-s1-2\.md$/)

  const bad = makeFs({})
  bad.fs.write = async () => {
    throw new Error('EACCES')
  }
  const b = await boot(bad, { sid: 's1' })
  await b.call(UP, { items: items('A', 'B', 'C') })
  assert.ok(!b.state.get('plan'))
  assert.match(b.toasts.join('\n'), /could not write .*: EACCES/)
})

test('a TodoWrite list that replaces one ticks what the old list completed first', async () => {
  const disk = makeFs(folderSeed())
  const s = await boot(disk)
  await s.begin()
  await s.call('TodoWrite', { todos: [{ content: 'Ship it', status: 'completed' }] })
  await s.call('TodoWrite', { todos: [{ content: 'Other', status: 'pending' }] })
  assert.match(disk.text(PLANS + '/a.md'), /- \[x\] Ship it/)
})

test('on the desktop the band is one drawn row: name, count pill, next item, percent', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { intro: 'Look around', items: [{ content: 'Look around', status: 'completed' }, ...items('Fix A & B', 'Test A')] })
  const tree = await s.render({ component: 'AbovePrompt', surface: 'desktop', props: { bodyColumns: 100 } }, null)
  const svg = tree.props.children.find((c) => c.type === 'Svg')
  assert.ok(svg, 'an Svg row')
  assert.match(svg.props.source, />Look around</)
  assert.match(svg.props.source, />1\/3 tasks</)
  assert.match(svg.props.source, />Fix A &amp; B</, 'the next item, escaped')
  assert.match(svg.props.source, />33%</)
  assert.ok(button(tree, 'pane') && button(tree, 'hide'))
  // A changed plan or width draws new markup, not the last one
  const source = async (props) => (await s.render({ component: 'AbovePrompt', surface: 'desktop', props }, null)).props.children.find((c) => c.type === 'Svg').props.source
  assert.match(await source({ bodyColumns: 100 }), /width="690"/)
  assert.match(await source({ bodyColumns: 120 }), /width="850"/)
  await s.call(UP, { items: [{ content: 'Look around', status: 'completed' }, { content: 'Fix A & B', status: 'completed' }, ...items('Test A')], scope: 'continuation' })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r', ask: 'More?' }) // a question: only the completed step ticks
  assert.match(await source({ bodyColumns: 120 }), />2\/3 tasks</)
  // The terminal keeps its text row
  assert.match(flat(await s.band()), /2\/3/)
})

test('the drawn row says done and open as the text row does', () => {
  const done = planRowSvg({ name: 'P', done: 3, total: 3, next: '', state: 'done' }, 400)
  assert.match(done, />done</)
  assert.match(done, />100%</)
  const open = planRowSvg({ name: 'P', done: 1, total: 3, next: 'Two', state: 'stuck' }, 400)
  assert.match(open, />2 open</)
  assert.doesNotMatch(open, />Two</, 'no next item once the list ended')
  // A long name is cut, the ellipsis inside its slot (32% of the row)
  const long = planRowSvg({ name: 'x'.repeat(80), done: 1, total: 3, next: '', state: 'run' }, 300).match(/font-weight="500">([^<]*)</)[1]
  assert.match(long, /…$/)
  assert.ok(0.56 * 13 * [...long].length <= 300 * 0.32, long)
  assert.equal(long, 'x'.repeat(12) + '…', 'as much of the name as fits')
  // A wide character takes a whole em
  const wide = planRowSvg({ name: '字'.repeat(40), done: 1, total: 3, next: '', state: 'run' }, 300).match(/font-weight="500">([^<]*)</)[1]
  assert.equal(wide, '字'.repeat(6) + '…')
  // A tick under the next item's text is left out
  const ticks = (svg) => (svg.match(/height="8" rx="0\.75"/g) || []).length
  assert.equal(ticks(planRowSvg({ name: 'P', done: 1, total: 4, next: '', state: 'run' }, 600)), 2)
  assert.equal(ticks(planRowSvg({ name: 'P', done: 1, total: 4, next: 'Fix the parser and the matcher', state: 'run' }, 600)), 1)
})

test('the drawn row twinkles on one beat of 8 a second', () => {
  for (const state of ['run', 'stuck', 'done']) {
    const svg = planRowSvg({ name: 'P', done: 2, total: 3, next: 'Two', state }, 400)
    const groups = [...svg.matchAll(/\.t\d\{animation:tw ([\d.]+)s steps\((\d+)\) -([\d.]+)s infinite\}/g)]
    assert.equal(groups.length, 4)
    // Nothing else moves without end
    assert.equal(svg.match(/\binfinite\b/g).length, 4)
    // The steps below count the half of a loop only while the faint end stands in its middle
    assert.match(svg, /@keyframes tw\{0%,100%\{opacity:1\}50%\{opacity:\.75\}\}/)
    for (const [css, secs, steps, lag] of groups) {
      assert.equal(secs * 8, steps * 2, `${css}: half of it bright to faint, a step each eighth of a second`)
      assert.ok(Number.isInteger(lag * 8), css)
    }
  }
})

test('slugs and hashes are stable and plain', () => {
  assert.equal(slugOf('Přidat **ověření** do API: krok 1.'), 'pridat-overeni-do-api-krok-1')
  assert.equal(slugOf('***'), 'plan')
  assert.equal(djb2('d:/work/app'), djb2('d:/work/app'))
  assert.match(djb2('x'), /^[0-9a-f]{8}$/)
})

// ---- the title and the Goal line

const STEPS = () => items('Read the code', 'Write the fix', 'Run the tests')
// The title and the whole text of the plan a first list gets after these prompts
async function planned(prompts, intro) {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  for (const p of prompts) await s.prompt(p)
  await s.call(UP, { items: STEPS(), ...(intro !== undefined && { intro }) })
  const path = genPath(disk)
  const text = disk.text(path)
  return { title: text.match(/^# (.*)$/m)[1], text, path, s, disk }
}

test("a generated plan's title is the list's intro, else the goal prompt's first line, else Task list", async () => {
  const goal = 'Make the importer survive a broken row\nDetails: it dies on line 7.'
  assert.equal((await planned([goal], 'Harden the\n  importer')).title, 'Harden the importer')
  assert.equal((await planned([goal])).title, 'Make the importer survive a broken row')
  assert.equal((await planned([goal], '   ')).title, 'Make the importer survive a broken row')
  assert.equal((await planned([])).title, 'Task list')
  assert.equal((await planned([], 'x'.repeat(150))).title, 'x'.repeat(99) + '…')
  assert.equal((await planned(['y'.repeat(150)])).title, 'y'.repeat(99) + '…')
})

test('one Goal line under the title holds the goal prompt, clipped; none without a prompt', async () => {
  const p = await planned(['Make the importer survive a broken row\nDetails: it dies on line 7.'], 'Importer')
  assert.match(p.text, /\n# Importer\n\nGoal: Make the importer survive a broken row Details: it dies on line 7\.\n\n- \[ \] Read the code\n/)
  assert.match((await planned(['z'.repeat(300)])).text, new RegExp('\\nGoal: ' + 'z'.repeat(199) + '…\\n'))
  assert.doesNotMatch((await planned([], 'Importer')).text, /Goal:/)
})

test('a short reply does not replace the goal prompt, and is it only when there is none', async () => {
  const goal = 'Make the importer survive a broken row'
  assert.equal((await planned([goal, 'ok, do it'])).title, goal)
  assert.equal((await planned([goal, 'ano'])).title, goal)
  assert.equal((await planned(['ok, do it'])).title, 'ok, do it')
  assert.equal((await planned(['ano', 'go ahead'])).title, 'ano')
  // Short means both: under 6 words AND under 40 characters
  const long = 'aaaaaaaaaaaaaaaaaa bbbbbbbbbb cccccccccc' // 3 words, 40 characters
  assert.equal(long.length, 40)
  assert.equal((await planned([goal, long])).title, long)
  assert.equal((await planned([goal, long.slice(1)])).title, goal)
  assert.equal((await planned([goal, 'do it all for me now'])).title, 'do it all for me now')
  assert.equal((await planned([goal, 'do it all for me'])).title, goal)
})

test('a slash command or a handoff pickup is no goal prompt; a bridge prompt is; a reload keeps it', async () => {
  const goal = 'Make the importer survive a broken row'
  assert.equal((await planned([goal, '/code-review high and look at all of it please'])).title, goal)
  assert.equal((await planned(['/home/u/x.log shows where the importer dies today'])).title, '/home/u/x.log shows where the importer dies today')

  const pickup = 'Handoff from my previous session. Continue with the next open step.'
  const from = { kind: 'plugin', name: 'cache-keeper' }
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.promptFrom(pickup, from)
  await s.call(UP, { items: STEPS() })
  assert.match(disk.text(genPath(disk)), /\n# Task list\n\n- \[ \]/)

  const state = new Map()
  const d2 = makeFs({})
  const t = await boot(d2, { sid: 's1', state })
  await t.prompt(goal, 'bridge')
  await t.promptFrom(pickup, from)
  const reloaded = await boot(d2, { sid: 's1', state })
  await reloaded.call(UP, { items: STEPS() })
  assert.match(d2.text(genPath(d2)), new RegExp('\\n# ' + goal + '\\n'))
})

// What Claude Code puts around a prompt: here a reminder, and a call's lead-in
const REMINDER = '<system-reminder>\nThe first line of text after this note came from a voice call: a word may be misheard.\n<session-mentions>\nnone\n</session-mentions>\n</system-reminder>\n'
const spoken = (words) => `${REMINDER}\nSpoken on a voice call, by a caller who may not know of the latest messages above: ${words}`

test('the goal prompt is what the person typed or said, without what Claude Code puts around it', async () => {
  const goal = 'Fix the importer: it dies on a broken row'
  for (const wrapped of [
    spoken(goal),
    `${goal}\n${REMINDER}`,
    `<artifact-view-context artifact="a1">\nx\n</artifact-view-context>\n${REMINDER}${goal}`,
  ]) {
    const p = await planned([wrapped])
    assert.equal(p.title, goal)
    assert.match(p.text, new RegExp(`\\n\\nGoal: ${goal}\\n\\n- \\[ \\]`))
  }
  assert.match((await planned([`${spoken(goal)}\n${spoken('and add a test')}`])).text, new RegExp(`\\nGoal: ${goal} and add a test\\n`))
  // Cut to its length only once the wrapper is off
  const s = await boot(makeFs({}))
  await s.prompt(spoken('z'.repeat(3000)))
  assert.equal(s.state.get('goal').text, 'z'.repeat(2000))
})

test('a typed prompt that only mentions a wrapper is kept whole', async () => {
  for (const typed of ['What does the <system-reminder> tag do in a prompt?', 'Note: Spoken on a voice call today: fix it']) {
    assert.equal((await planned([typed])).title, typed)
    assert.equal((await planned([`${typed}\n${REMINDER}`])).title, typed)
  }
})

test('a short reply or a slash command is one inside a wrapper too, and a wrapper alone is no goal', async () => {
  const goal = 'Make the importer survive a broken row'
  assert.equal((await planned([goal, spoken('Ano')])).title, goal)
  assert.equal((await planned([spoken('Ano')])).title, 'Ano')
  assert.equal((await planned([goal, `${REMINDER}/code-review high and look at all of it please`])).title, goal)
  assert.equal((await planned([goal, REMINDER])).title, goal)
  assert.equal((await planned([REMINDER])).title, 'Task list')
})

test('a wrapped slash command lets no finished list or plan go; a spoken prompt and an image alone do', async () => {
  const list = await boot(makeFs({}))
  await list.call(UP, { items: items('One', 'Two') })
  await list.call(UP, { done: [1, 2] })
  const plan = await boot(makeFs({ [PLANS + '/one.md']: 'Work in D:\\work\\app.\n- [ ] Ship it\n', [CWD + '/src/x.js']: '' }))
  await plan.begin()
  await plan.call('TodoWrite', done('Ship it'))
  await plan.turnEnd()
  for (const s of [list, plan]) await s.prompt(REMINDER + '/compact')
  assert.match(flat(await list.band()), /2\/2 tasks/)
  assert.match(flat(await plan.band()), /plan complete/)
  await list.prompt(spoken('Ano'))
  await plan.prompt('') // an image alone
  assert.equal(await list.band(), null)
  assert.equal(await plan.band(), null)
})

test('an image alone with a reminder is the next prompt: the finished plan goes and the next list gets its own', async () => {
  const disk = makeFs({ [CWD + '/docs/plans/one.md']: '- [ ] Ship it\n' })
  const s = await boot(disk, { sid: 's1' })
  await s.prompt('carry on with docs/plans/one.md')
  await s.call('TodoWrite', done('Ship it'))
  await s.turnEnd()
  await s.fire('prompt.submit', { text: REMINDER, attachments: [{ kind: 'image' }], origin: { kind: 'composer' } })
  await s.call(UP, { items: STEPS(), scope: 'new_task' })
  assert.equal(s.state.get('plan').why, 'generated')
  assert.match(disk.text(genPath(disk)), /\nGoal: carry on with docs\/plans\/one\.md\n/)
})

test('a plan file named only in a wrapper is not one the person named', async () => {
  const s = await boot(makeFs({ [CWD + '/docs/plans/old.md']: '- [ ] Ship it\n', [CWD + '/docs/plans/new.md']: '- [ ] Ship it\n' }))
  const wrapper = '<system-reminder>\nThis chat was forked from one that wrote docs/plans/old.md\n</system-reminder>\n'
  await s.prompt(wrapper + 'carry on with the importer please')
  assert.ok(!s.state.get('plan'))
  await s.prompt(`carry on with docs/plans/new.md\n${wrapper}`)
  assert.equal(s.state.get('plan').path, CWD + '/docs/plans/new.md')
})

test('the goal comes over a /clear to a handoff pickup; a typed prompt there replaces it, and another chat has none', async () => {
  const goal = 'Make the importer survive a broken row'
  const from = { kind: 'plugin', name: 'cache-keeper' }
  const after = async (...steps) => {
    const disk = makeFs({})
    const state = new Map()
    const s = await boot(disk, { sid: 's1', state })
    await s.prompt(goal)
    state.clear() // the engine empties plain state at a /clear
    await s.start('clear')
    for (const step of steps) await step(s)
    // a reload: what was not saved again is gone
    const t = await boot(disk, { sid: 's1', state })
    if (!steps.length) return state.get('goal').text
    await t.call(UP, { items: STEPS() })
    return disk.text(genPath(disk)).match(/^# (.*)$/m)[1]
  }
  const pickup = (s) => s.promptFrom('Continue with the next open step.', from)
  assert.equal(await after(), goal)
  assert.equal(await after(pickup), goal)
  assert.equal(await after(pickup, (s) => s.prompt('ok, do it')), goal)
  assert.equal(await after((s) => s.prompt('fix the tests')), 'fix the tests')
  assert.equal(await after((s) => s.prompt('/compact'), (s) => s.prompt('fix the tests'), (s) => s.prompt('ano')), 'fix the tests')
  assert.equal(await after((s) => s.start('resume')), 'Task list')
})

test('the goal comes back with a resume in a new process, whichever comes first', async () => {
  const goal = 'Make the importer survive a broken row'
  const s = await boot(makeFs({}), { sid: 's1' })
  await s.prompt(goal)
  assert.deepEqual(s.sets.findLast((x) => x.key === 'goal').opts, { lasts: 'transcript' })
  for (const restoredFirst of [false, true]) {
    const disk = makeFs({})
    const t = await boot(disk, { sid: 's1' })
    if (restoredFirst) await t.restore('goal', s.state.get('goal'))
    await t.start('resume')
    if (!restoredFirst) await t.restore('goal', s.state.get('goal'))
    await t.prompt('ok, do it')
    await t.call(UP, { items: STEPS() })
    assert.match(disk.text(genPath(disk)), new RegExp('\\n# ' + goal + '\\n\\nGoal: ' + goal + '\\n'))
  }
})

test('a resume in a new process keeps a goal no pickup has taken up as carried', async () => {
  const goal = 'Make the importer survive a broken row'
  const s = await boot(makeFs({}), { sid: 's1' })
  await s.prompt(goal)
  await s.start('clear')
  const kept = s.state.get('goal')
  assert.equal(kept.carried, true)
  for (const restoredFirst of [false, true]) {
    const disk = makeFs({})
    const t = await boot(disk, { sid: 's1' })
    if (restoredFirst) await t.restore('goal', kept)
    await t.start('resume')
    if (!restoredFirst) await t.restore('goal', kept)
    // Still carried: the first typed prompt replaces it, short or not
    await t.prompt('ok, do it')
    await t.call(UP, { items: STEPS() })
    assert.match(disk.text(genPath(disk)), /\n# ok, do it\n/)
  }
})

test('a reload after a /clear keeps whether the goal was taken up', async () => {
  const goal = 'Make the importer survive a broken row'
  const after = async (before, typed) => {
    const disk = makeFs({})
    const state = new Map()
    const s = await boot(disk, { sid: 's1', state })
    await s.prompt(goal)
    state.clear()
    await s.start('clear')
    await before(s)
    const t = await boot(disk, { sid: 's1', state })
    await t.prompt(typed)
    await t.call(UP, { items: STEPS() })
    return disk.text(genPath(disk)).match(/^# (.*)$/m)[1]
  }
  assert.equal(await after(async () => {}, 'fix the tests'), 'fix the tests')
  assert.equal(await after((s) => s.promptFrom('Continue.', { kind: 'plugin', name: 'cache-keeper' }), 'ok, do it'), goal)
})

test("the file name follows the title", async () => {
  assert.match((await planned([], 'Harden the importer')).path, /\/2026-11-01-\d{4}-harden-the-importer-s1\.md$/)
  assert.match((await planned(['Přidat ověření do API'])).path, /-pridat-overeni-do-api-s1\.md$/)
})

test('a list added to a plan changes neither title, Goal line nor name; an older plan stays as it is', async () => {
  const p = await planned(['Make the importer survive a broken row'], 'Importer')
  await p.s.prompt('Now also write the documentation for the importer')
  await p.s.call(UP, { intro: 'Docs', items: items('Read the code', 'Write the docs'), scope: 'continuation' })
  assert.deepEqual(p.s.state.get('plan'), { path: p.path, why: 'generated' })
  assert.match(p.disk.text(p.path), /\n# Importer\n\nGoal: Make the importer survive a broken row\n\n- \[ \] Read the code\n- \[ \] \(left out of a newer task list\) Write the fix\n- \[ \] \(left out of a newer task list\) Run the tests\n- \[ \] Write the docs\n$/)
  assert.equal(p.disk.writes.filter((w) => w !== p.path).length, 0)

  const old = GEN + '/2026-10-30-1000-read-the-code-s1.md'
  const disk = makeFs({ [old]: '<!-- plan-keeper {"v":1} -->\n# Read the code\n\n- [ ] Read the code\n- [ ] Write the fix\n' })
  const s = await boot(disk, { sid: 's1' })
  await s.cmd(old)
  await s.call(UP, { items: items('Read the code', 'Write the fix', 'Run the tests'), intro: 'Other', scope: 'continuation' })
  await s.call(UP, { done: [1] })
  await s.turnEnd()
  assert.equal(disk.text(old), '<!-- plan-keeper {"v":1} -->\n# Read the code\n\n- [x] Read the code\n- [ ] Write the fix\n- [ ] Run the tests\n')
  assert.match(flat(await s.band()), /▣ Read the code/)
})

// ---- steps left out: what is told, and undo (kept in state as `removed`)

const THREE = () => items('Alpha', 'Beta', 'Verify the fix')
// A list at 2 of 3 whose next list leaves out "Verify the fix", all it has completed
async function dropped(opts) {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1', ...opts })
  await s.call(UP, { intro: 'Fix it', items: THREE() })
  const path = genPath(disk)
  await s.call(UP, { done: [1, 2] })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r', blocked: 'x' })
  await s.turnEnd()
  await s.call(UP, { items: [{ content: 'Alpha', status: 'completed' }, { content: 'Beta', status: 'completed' }], scope: 'continuation' })
  return { disk, s, path }
}
const BACK = /- \[x\] Alpha\n- \[x\] Beta\n- \[ \] Verify the fix\n$/

test('a step left out is marked in the file, is toasted with the undo, and is kept in state with the transcript', async () => {
  const { disk, s, path } = await dropped()
  assert.match(disk.text(path), /\n# Fix it\n\n- \[x\] Alpha\n- \[x\] Beta\n- \[ \] \(left out of a newer task list\) Verify the fix\n$/)
  assert.match(s.toasts.at(-1), /marked "Verify the fix" in .*\/plan-keeper undo/)
  assert.deepEqual(s.state.get('removed'), [{ path, items: ['Verify the fix'], said: false }])
  assert.deepEqual(s.sets.findLast((x) => x.key === 'removed').opts, { lasts: 'transcript' })
  // /clear empties what lasts with the transcript: it goes in again, said or not
  await s.batch()
  const n = s.sets.length
  s.state.delete('removed')
  await s.start('clear')
  assert.ok(s.sets.slice(n).some((x) => x.key === 'removed' && x.opts?.lasts === 'transcript'))
  assert.equal(s.state.get('removed').length, 1)
})

test('/plan-keeper undo makes what the last list left out ordinary open items again and forgets it', async () => {
  const { disk, s, path } = await dropped()
  assert.match(s.commands[0].description, /\bundo\b/)
  assert.match(s.commands[0].argumentHint, /\bundo\b/)
  assert.match(await s.cmd('undo'), /put "Verify the fix" back/)
  assert.match(disk.text(path), BACK)
  assert.deepEqual(s.state.get('removed'), [])
  assert.match(flat(await s.band()), /2\/3/)
  assert.match(await s.cmd('undo'), /nothing to undo/)
  assert.match(disk.text(path), BACK)

  // Left out twice: the later one loses its mark first
  const d = makeFs({})
  const t = await boot(d, { sid: 's1' })
  await t.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  const p = genPath(d)
  await t.call(UP, { items: items('Alpha', 'Beta'), scope: 'continuation' })
  await t.call(UP, { items: items('Alpha'), scope: 'continuation' })
  await t.cmd('undo')
  assert.match(d.text(p), /- \[ \] Alpha\n- \[ \] Beta\n- \[ \] \(left out of a newer task list\) Gamma\n$/)
  await t.cmd('undo')
  assert.match(d.text(p), /- \[ \] Alpha\n- \[ \] Beta\n- \[ \] Gamma\n$/)
})

test('undo doubles no item the plan holds again, keeps CRLF, and keeps the record when the write fails', async () => {
  const { disk, s, path } = await dropped()
  await s.call(UP, { items: items('Verify the fix'), scope: 'continuation' })
  const had = disk.text(path)
  const said = await s.cmd('undo')
  assert.match(said, /nothing to put back: .*"Verify the fix"/)
  assert.doesNotMatch(said, /back as open/)
  assert.equal(disk.text(path), had)
  assert.deepEqual(s.state.get('removed'), [])

  // Only what was put back is named
  const part = await boot(makeFs({}), { sid: 's1' })
  await part.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  await part.call(UP, { items: items('Alpha'), scope: 'continuation' })
  await part.call(UP, { items: items('Alpha', 'Beta'), scope: 'continuation' })
  assert.match(await part.cmd('undo'), /put "Gamma" back as open/)

  const b = await dropped()
  await b.disk.fs.write(b.path, b.disk.text(b.path).replace(/\n/g, '\r\n'))
  const write = b.disk.fs.write
  b.disk.fs.write = async () => {
    throw new Error('EACCES')
  }
  assert.match(await b.s.cmd('undo'), /nothing was put back/)
  assert.equal(b.s.state.get('removed').length, 1)
  b.disk.fs.write = write
  await b.s.cmd('undo')
  assert.match(b.disk.text(b.path), /- \[x\] Beta\r\n- \[ \] Verify the fix\r\n$/)
})

test('undo says it cannot when the plan file is gone', async () => {
  const { disk, s, path } = await dropped()
  const read = disk.fs.read
  disk.fs.read = async (p) => {
    if (k(p) === k(path)) throw new Error('ENOENT')
    return read(p)
  }
  assert.match(await s.cmd('undo'), /cannot undo: .*"Verify the fix"/)
  assert.match(s.toasts.at(-1), /cannot undo/)
  assert.deepEqual(s.state.get('removed'), [])
})

test('the next note names a step left out once', async () => {
  const { s, path } = await dropped()
  const note = await s.batch()
  assert.match(note, /left these open items out/)
  assert.ok(note.includes(path + ': "Verify the fix"'))
  assert.match(note, /\/plan-keeper undo/)
  assert.equal(s.state.get('removed')[0].said, true)
  assert.equal(await s.batch(), undefined)
  // Said, not forgotten: it can still be undone
  assert.match(await s.cmd('undo'), /back as open/)
})

test('a clear at once after a removal: the start note names it, and no closing note repeats it', async () => {
  const { s, path } = await dropped()
  const note = await s.start('clear')
  assert.ok(note.includes(path + ': "Verify the fix"'))
  assert.match(note, /\/plan-keeper undo/)
  await s.call('TodoWrite', { todos: [{ content: 'Alpha', status: 'completed' }] })
  assert.doesNotMatch(await s.batch(), /left these open items out/)
  assert.doesNotMatch(await s.start('clear'), /left these open items out/)
})

test('a removal the closing note told is told again to the chat after a clear, once', async () => {
  const { s, path } = await dropped()
  assert.match(await s.batch(), /"Verify the fix"/)
  const note = await s.start('clear')
  assert.ok(note.includes(path + ': "Verify the fix"'))
  assert.match(note, /\/plan-keeper undo/)
  assert.doesNotMatch(await s.start('clear'), /left these open items out/)

  // Undone after the closing note: the fresh chat hears nothing of it
  const u = await dropped()
  await u.s.batch()
  await u.s.cmd('undo')
  assert.doesNotMatch((await u.s.start('clear')) || '', /left these open items out/)
})

test('a later startup does not repeat a removal the closing note told', async () => {
  const { s } = await dropped()
  await s.batch()
  assert.doesNotMatch((await s.start()) || '', /left these open items out/)
})

test('a reload keeps the removals', async () => {
  const state = new Map()
  const { disk, path } = await dropped({ state })
  const again = await boot(disk, { sid: 's1', state })
  assert.match(await again.cmd('undo'), /back as open/)
  assert.match(disk.text(path), BACK)
})

test('a stored removal that cannot be used is dropped, and breaks no note or undo', async () => {
  for (const bad of [[null], [{}], [{ path: 'x' }], [{ path: 'x', items: [1] }], [{ items: ['x'] }]]) {
    for (const how of ['load', 'restore']) {
      const file = PLANS + '/t.md'
      const disk = makeFs({ [file]: '- [ ] Ship\n' })
      const s = await boot(disk, how === 'load' ? { state: new Map([['removed', bad]]) } : {})
      if (how === 'restore') await s.restore('removed', bad)
      await s.cmd(file)
      await s.call('TodoWrite', { todos: [{ content: 'Other', status: 'completed' }] })
      assert.match((await s.batch()) || '', /- \[ \] Ship/, how + ' ' + JSON.stringify(bad))
      assert.match(await s.cmd('undo'), /nothing to undo/)
    }
  }
})

test('no removal is dropped before it is told, however many there are', async () => {
  const names = Array.from({ length: 14 }, (_, i) => 'Step number ' + (i + 1))
  const s = await boot(makeFs({}), { sid: 's1' })
  await s.call(UP, { items: items(...names) })
  for (let n = 13; n >= 3; n--) await s.call(UP, { items: items(...names.slice(0, n)), scope: 'continuation' })
  assert.match(await s.start('clear'), /"Step number 14"/)
  assert.equal(s.state.get('removed').length, 11)
})

test('a removal rides along with the open items of both notes', async () => {
  const run = async () => {
    const disk = makeFs({})
    const s = await boot(disk, { sid: 's1' })
    await s.call(UP, { items: THREE() })
    await s.call(UP, { items: [{ content: 'Alpha', status: 'completed' }, { content: 'Beta', status: 'completed' }], scope: 'continuation' })
    // Beta unticked by hand: one item stays open
    await s.turnEnd()
    const path = genPath(disk)
    await disk.fs.write(path, disk.text(path).replace('- [x] Beta', '- [ ] Beta'))
    await s.turnEnd()
    return s
  }
  for (const note of [await (await run()).batch(), await (await run()).start('clear')]) {
    assert.match(note, /- \[ \] Beta\n/)
    assert.match(note, /"Verify the fix"/)
  }
})

test('an undone removal is never said', async () => {
  const { s } = await dropped()
  assert.match(await s.cmd('undo'), /back as open/)
  assert.doesNotMatch((await s.batch()) || '', /left these open items out/)
  assert.doesNotMatch((await s.start('clear')) || '', /left these open items out/)
})

test('a step left out outlives the plan being let go for a new task, and undo takes the plan up again', async () => {
  const { disk, s, path } = await dropped()
  await s.call(UP, { items: items('Another job'), scope: 'new_task' })
  assert.equal(s.state.get('plan'), null)
  assert.match(await s.start('clear'), /"Verify the fix"/)
  await s.cmd('undo')
  assert.match(disk.text(path), BACK)
  assert.deepEqual(s.state.get('plan'), { path, why: 'generated' })

  // With no plan left, the next note still tells it
  const c = await dropped()
  await c.s.call(UP, { items: items('Another job'), scope: 'new_task' })
  assert.match(await c.s.batch(), /"Verify the fix"/)

  // Tracking stopped by hand stays stopped
  const b = await dropped()
  await b.s.cmd('off')
  await b.s.cmd('undo')
  assert.match(b.disk.text(b.path), BACK)
  assert.equal(b.s.state.get('plan'), null)
})

test('removals come back with a resume and go with a switch to another chat', async () => {
  for (const restoredFirst of [false, true]) {
    const d = await dropped()
    const fresh = await boot(d.disk)
    if (restoredFirst) await fresh.restore('removed', d.s.state.get('removed'))
    await fresh.start('resume')
    if (!restoredFirst) await fresh.restore('removed', d.s.state.get('removed'))
    assert.match(await fresh.cmd('undo'), /back as open/)
    assert.match(d.disk.text(d.path), BACK)
  }

  const { s } = await dropped()
  await s.start('resume') // the first start of this process
  assert.equal(s.state.get('removed').length, 1)
  await s.start('resume') // a switch inside it
  assert.deepEqual(s.state.get('removed'), [])
  assert.match(await s.cmd('undo'), /nothing to undo/)
})

test('an item the plan holds again is not told as removed, to this chat or the one after a clear', async () => {
  const relist = (s) => s.call(UP, { items: items('Verify the fix'), scope: 'continuation' })
  // Back and ticked before the removal was told
  const a = await dropped()
  await relist(a.s)
  await a.s.call(UP, { done: [1] })
  await a.s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.match(a.disk.text(a.path), /- \[x\] Verify the fix/)
  assert.doesNotMatch((await a.s.batch()) || '', /left these open items out/)
  assert.equal(a.s.state.get('removed')[0].said, true)
  assert.doesNotMatch((await a.s.start('clear')) || '', /left these open items out/)

  // Told, then back and open
  const b = await dropped()
  assert.match(await b.s.batch(), /"Verify the fix"/)
  await relist(b.s)
  assert.doesNotMatch((await b.s.start('clear')) || '', /left these open items out/)
  assert.equal(b.s.state.get('removed')[0].cleared, true)

  // Of one removal only what is still gone is named
  const c = await boot(makeFs({}), { sid: 's1' })
  await c.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  await c.call(UP, { items: items('Alpha'), scope: 'continuation' })
  await c.call(UP, { items: items('Alpha', 'Beta'), scope: 'continuation' })
  const note = await c.start('clear')
  assert.match(note, /: "Gamma"\n/)
})

test('the removals are saved again on every clear', async () => {
  const state = new Map()
  const { disk, s, path } = await dropped({ state })
  for (let n = 0; n < 2; n++) {
    state.clear() // the engine empties plain state at a /clear
    await s.start('clear')
  }
  const again = await boot(disk, { sid: 's1', state })
  assert.match(await again.cmd('undo'), /back as open/)
  assert.match(disk.text(path), BACK)
})

test('an item dropped again is told again', async () => {
  const { s } = await dropped()
  await s.call(UP, { items: items('Verify the fix'), scope: 'continuation' })
  await s.start('clear') // silent, marked told
  await s.call(UP, { items: items('Verify the fix', 'More'), scope: 'continuation' })
  await s.call(UP, { items: [{ content: 'More', status: 'completed' }], scope: 'continuation' })
  assert.match((await s.batch()) || '', /"Verify the fix"/)
})
test('the record is held against its own plan, not the active one', async () => {
  const { s, path } = await dropped()
  await s.call(UP, { items: items('Verify the fix'), scope: 'continuation' })
  await s.call(UP, { items: items('One', 'Two', 'Three'), scope: 'new_task' })
  assert.notEqual(s.state.get('plan').path, path)
  assert.doesNotMatch((await s.start('clear')) || '', /left these open items out/)
})
test('a removal whose plan cannot be read is told', async () => {
  const { s, disk } = await dropped()
  disk.fs.read = async () => { throw new Error('gone') }
  assert.match((await s.batch()) || '', /"Verify the fix"/)
})

// ---- steps a newer list left out stay in the plan, marked

const MARK = '(left out of a newer task list) '
const cont = (...list) => ({ items: list, scope: 'continuation' })
// A plan of Alpha, Beta and Gamma, then a list of Alpha alone
async function shortened(opts) {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1', ...opts })
  await s.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  const path = genPath(disk)
  await s.call(UP, cont({ content: 'Alpha', status: 'pending' }))
  return { disk, s, path }
}

test('a list replaced twice: each step left out keeps one mark, and one that comes back is an ordinary open item again', async () => {
  const { disk, s, path } = await shortened()
  assert.match(disk.text(path), /- \[ \] Alpha\n- \[ \] \(left out of a newer task list\) Beta\n- \[ \] \(left out of a newer task list\) Gamma\n$/)
  await s.call(UP, cont(...items('Delta')))
  const all = ['Alpha', 'Beta', 'Gamma'].map((x) => `- [ ] ${MARK}${x}\n`).join('')
  assert.ok(disk.text(path).endsWith(all + '- [ ] Delta\n'), disk.text(path))
  // Back under the same words, case and the mark itself aside; nothing else is new, and the file is written
  await s.call(UP, cont(...items('Delta', 'beta', MARK + 'Gamma')))
  assert.ok(disk.text(path).endsWith(`- [ ] ${MARK}Alpha\n- [ ] Beta\n- [ ] Gamma\n- [ ] Delta\n`), disk.text(path))
  // The same list again: no write
  const n = disk.writes.length
  await s.call(UP, cont(...items('Delta', 'beta', 'Gamma')))
  assert.equal(disk.writes.length, n)
})

test('a step left out twice gets one mark, and a mark copied into a list makes no marked item', async () => {
  const { disk, s, path } = await shortened()
  await s.call('TodoWrite', { todos: [{ content: 'Beta', status: 'pending' }] })
  await s.call(UP, cont({ content: 'Alpha', status: 'pending' }))
  assert.equal(disk.text(path).split(MARK).length, 3)
  await s.call(UP, cont(...items('Alpha', MARK + 'Delta')))
  assert.match(disk.text(path), /- \[ \] Delta\n$/)
  await s.call(UP, { items: items('One', 'Two', MARK + 'Three'), scope: 'new_task' })
  assert.match(disk.text(s.state.get('plan').path), /- \[ \] One\n- \[ \] Two\n- \[ \] Three\n$/)
})

test('a step left out that is done after all is ticked and loses its mark', async () => {
  for (const back of [true, false]) {
    const { disk, s, path } = await shortened()
    if (back) await s.call(UP, cont({ content: 'Beta', status: 'completed' }, ...items('Alpha')))
    else await s.call('TodoWrite', { todos: [{ content: 'Beta', status: 'completed' }] })
    await s.turnEnd()
    assert.match(disk.text(path), /- \[x\] Beta\n/)
    assert.equal(disk.text(path).split('Beta').length, 2)
  }
})

test('a mark that stays on an item ticked by hand is not held against it', async () => {
  const { disk, s, path } = await shortened()
  await disk.fs.write(path, disk.text(path).replaceAll('- [ ] ' + MARK, '- [x] ' + MARK))
  const n = disk.writes.length
  await s.call(UP, cont(...items('Alpha', 'Beta')))
  assert.equal(disk.writes.length, n, 'not doubled')
  assert.doesNotMatch(await s.start('clear'), /left out/)
  assert.equal(planView(disk.text(path)).open, 1)
})

test('a mark outlives a /clear and a restart: the counts name it, and the step comes back undoubled', async () => {
  const { disk, s, path } = await shortened()
  let note = await s.start('clear')
  assert.match(note, /3 of 3 checkbox items are open, 2 of them left out of a newer task list:\n- \[ \] Alpha\n- \[ \] \(left out of a newer task list\) Beta\n/)
  // The first list after the clear is short too: nothing is lost by it
  await s.call(UP, { items: items('Alpha', 'Delta'), scope: 'first_task' })
  assert.equal(disk.text(path).split(MARK).length, 3)

  // A new process with nothing of the old state but the file
  const t = await boot(disk, { sid: 's2' })
  assert.match(await t.cmd(path), /: 4 of 4 items open, 2 of them left out of a newer task list\.$/)
  note = await t.start('clear')
  assert.match(note, /4 of 4 checkbox items are open, 2 of them left out of a newer task list:/)
  assert.match(t.toasts.at(-1), /4 open items in .*, 2 of them left out of a newer task list, listed for Claude/)
  await t.call(UP, cont(...items('Beta', 'Alpha')))
  assert.match(disk.text(path), /- \[ \] Beta\n- \[ \] \(left out of a newer task list\) Gamma\n- \[ \] Delta\n$/)
})

test('all other items done: the plan is not complete, stays active, and band, pane and note say what was left out', async () => {
  const { disk, s, path } = await dropped()
  assert.match(disk.text(path), /- \[x\] Alpha\n- \[x\] Beta\n- \[ \] \(left out of a newer task list\) Verify the fix\n$/)
  const band = flat(await s.band())
  assert.match(band, /2\/3 tasks \(1 left out\)/)
  assert.match(band, /task list done, 1 open \(1 left out\)/)
  assert.doesNotMatch(band, /complete/)
  const pane = flat(await s.pane())
  assert.match(pane, /Plan Keeper {2}2\/3 \(1 left out\)/)
  assert.match(pane, /○ \(left out of a newer task list\) Verify the fix/)
  const svg = svgOf(await desk(s))
  assert.match(svg.source, />1 open \(1 left out\)</)
  assert.match(svg.alt, /2 of 3 tasks done \(1 left out\)/)
  const note = await s.batch()
  assert.match(note, /the task list is complete, the plan is not.*1 of 3 checkbox items open, 1 of them left out of a newer task list:/)
  await s.prompt('and now something quite different, please')
  assert.equal(s.state.get('plan').path, path)
})

test('Claude hears of a step left out with the very list that left it out', async () => {
  const { s, path } = await shortened()
  const note = await s.batch()
  assert.match(note, /^Plan Keeper: a newer task list left these open items out\. They stay open in the plan/)
  assert.ok(note.includes(path + ': "Beta", "Gamma"'))
  assert.match(note, /If its work is done, tick it/)
  assert.equal(await s.batch(), undefined)
})

test('with many items open the count names the few left out; the next item is one that was not', async () => {
  const names = Array.from({ length: 10 }, (_, i) => 'Step ' + (i + 1))
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: items(...names) })
  await s.call(UP, cont(...items(...names.slice(1))))
  assert.match(flat(await s.band()), /next: Step 2/)
  assert.match(await s.start('clear'), /10 of 10 checkbox items are open, 1 of them left out of a newer task list \("Step 1"\):/)
  assert.match(await denied(s), /10 of 10 checkbox items open, 1 of them left out of a newer task list \("Step 1"\):/)
  // Offered under "switch plan"
  const t = await boot(disk, { sid: 's2' })
  await t.start()
  await button(await t.pane(), 'switch').props.onPress()
  assert.match(button(await t.pane(), 'c0').props.label, /\(10 open, 1 left out\)$/)
})

test('a plan the user wrote gets no mark and loses nothing', async () => {
  const mine = CWD + '/docs/plans/mine.md'
  const text = '# Mine\n\n- [ ] Alpha\n- [ ] Beta\n- [ ] Gamma\n'
  const disk = makeFs({ [mine]: text })
  const s = await boot(disk, { sid: 's1' })
  await s.cmd(mine)
  await s.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  await s.call(UP, cont(...items('Alpha')))
  assert.equal(disk.text(mine), text)
  assert.deepEqual(disk.writes, [])
  assert.doesNotMatch(await s.start('clear'), /left out/)
})

test('undo with the plan line deleted by hand puts the item back; an item ticked meanwhile stays ticked', async () => {
  const { disk, s, path } = await shortened()
  await disk.fs.write(path, disk.text(path).replace(`- [ ] ${MARK}Beta\n`, '').replace('- [ ] ' + MARK, '- [x] '))
  assert.match(await s.cmd('undo'), /put "Beta" back as open/)
  assert.match(disk.text(path), /- \[ \] Alpha\n- \[x\] Gamma\n- \[ \] Beta\n$/)
})

// ---- the goal of a chat that a brief started

const BRIEF_NOTE = /\n\nGoal: \[from the brief that started this chat, not the user's own words\] (.*)\n\n- \[ \]/
const SENT = 'Make the importer survive a broken row'
const FRAMED = [
  'Task (from the session that started this one):',
  'Background (from the session that started this one):',
  'The importer reads one file a day.',
  '',
  'Task:',
  'Think, write progress updates and answer in English.',
  '',
  SENT + '.',
  'It dies on line 7.',
  '',
  "Shared notes folder for this group of sessions (outside the repo; read siblings' notes there): C:\\notes\\s1",
].join('\n')
const PEERED = `Another Claude session sent a message:\n<cross-session-message from="uds:x" from-session="local_1" from-name="parent">\n${SENT}.\n</cross-session-message>\n\nThis came from another Claude session.`
// The text of the plan the first list gets in a chat that these prompts went to, [text, origin] each
async function briefed(...prompts) {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.start()
  for (const [text, origin, more] of prompts) await s.fire('prompt.submit', { text, origin: { kind: origin }, ...more }, { text })
  await s.call(UP, { items: STEPS() })
  const text = disk.text(genPath(disk))
  return { s, disk, text, title: text.match(/^# (.*)$/m)[1], goal: text.match(BRIEF_NOTE)?.[1] }
}

test('the first prompt another session or a terminal start sent gives goal and title, marked as a brief, its frame off', async () => {
  for (const [text, kind, more] of [
    [SENT + '.', 'sdk'],
    [REMINDER + '\n' + FRAMED, 'sdk'],
    [FRAMED, 'unclassified'],
    ['Task (from the session that started this one):\n' + SENT + '.', 'sdk'],
    [PEERED, 'peer', { isMeta: true }],
    [PEERED, 'peer-send-message'],
    [SENT + '.\n\nGoal: no change in what it writes.', 'coordinator'],
    ['Think and answer in English.\n\nGoal: ' + SENT + '.', 'sdk'],
    ['First read the notes.\n\nTask: ' + SENT + '.\nSteps:\n1. x', 'sdk'],
    ['Background (from the session that started this one):\nx\n\nTask:\nAnswer in English.\n\n## Goal\n\n' + SENT + '.', 'sdk'],
  ]) {
    const b = await briefed([text, kind, more])
    assert.equal(b.title, 'Brief: ' + SENT + '.', text)
    assert.ok(b.goal?.startsWith(SENT + '.'), b.text)
    assert.doesNotMatch(b.text, /Shared notes|Background|cross-session|system-reminder|progress updates/)
  }
  // The list's intro still names the plan
  const s = await boot(makeFs({}), { sid: 's1' })
  await s.start()
  await s.prompt(SENT, 'sdk')
  await s.call(UP, { intro: 'Harden the importer', items: items('One') })
  assert.match(flat(await s.band()), /Harden the importer/)
})

test('a brief that is only a word on the language, or names a task in its own words, is kept whole', async () => {
  assert.equal((await briefed(['Answer in English.', 'sdk'])).title, 'Brief: Answer in English.')
  assert.equal((await briefed(['Write the README in English. Then ship it.', 'sdk'])).title, 'Brief: Write the README in English. Then ship it.')
  assert.equal((await briefed(['# ' + SENT, 'sdk'])).title, 'Brief: ' + SENT)
  assert.equal((await briefed(['Think about the lighting in Blender. Then fix it.', 'sdk'])).title, 'Brief: Think about the lighting in Blender. Then fix it.')
  assert.equal((await briefed(['/review the importer and the exporter', 'sdk'])).title, 'Task list')
  // The frame is off a message too long to be read to its end
  assert.ok(briefTask(PEERED.replace(SENT, SENT + '. ' + 'x '.repeat(20000))).startsWith(SENT))
  // A long text of broken tags takes no time worth naming
  const at = Date.now()
  assert.ok(briefTask('<cross-session-message '.repeat(40000)))
  assert.ok(Date.now() - at < 2000)
})

test('a message from another session later in a chat is never the goal, with or without one', async () => {
  const own = 'Rewrite the exporter so that it streams its rows'
  const first = await briefed([own, 'composer'], [PEERED, 'peer', { isMeta: true }])
  assert.equal(first.title, own)
  assert.doesNotMatch(first.text, /from the brief/)
  for (const [text, kind] of [['/compact', 'composer'], ['', 'composer'], ['Nightly run', 'scheduled-trigger'], ['Handoff.', 'plugin']]) {
    assert.equal((await briefed([text, kind], [PEERED, 'peer', { isMeta: true }], [SENT, 'sdk'])).title, 'Task list', kind)
  }
  // A second brief does not replace the first
  assert.equal((await briefed([SENT, 'sdk'], [PEERED.replace(SENT, own), 'peer', { isMeta: true }])).title, 'Brief: ' + SENT)
  // An engine notice before the first prompt is no prompt, and no brief
  assert.equal((await briefed(['Idle', 'unclassified', { isMeta: true }], [SENT, 'sdk'])).title, 'Brief: ' + SENT)
  // A prompt that comes ahead of the start event was the first one all the same
  const early = await boot(makeFs({}), { sid: 's1' })
  await early.prompt(own)
  await early.start()
  await early.prompt(PEERED, 'peer')
  assert.equal(early.state.get('goal').text, own)
  // A chat cleared or resumed was not started by the message
  for (const source of ['clear', 'resume']) {
    const disk = makeFs({})
    const s = await boot(disk, { sid: 's1' })
    await s.start()
    await s.start(source)
    await s.prompt(PEERED, 'peer')
    await s.call(UP, { items: STEPS() })
    assert.match(disk.text(genPath(disk)), /\n# Task list\n/, source)
  }
})

test("the person's own prompt replaces a brief, a short reply does not; a reload and a /clear keep it marked", async () => {
  const own = 'Rewrite the exporter so that it streams its rows'
  const typed = await briefed([SENT, 'sdk'], [own, 'composer'])
  assert.equal(typed.title, own)
  assert.match(typed.text, new RegExp('\\nGoal: ' + own + '\\n'))
  assert.equal((await briefed([SENT, 'sdk'], ['ok, do it', 'composer'])).title, 'Brief: ' + SENT)

  const state = new Map()
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1', state })
  await s.start()
  const reloaded = await boot(disk, { sid: 's1', state }) // before the first prompt
  await reloaded.prompt(SENT, 'sdk')
  state.clear()
  await reloaded.start('clear')
  const again = await boot(disk, { sid: 's1', state })
  await again.promptFrom('Handoff.', { kind: 'plugin', name: 'cache-keeper' })
  await again.prompt(PEERED.replace(SENT, own), 'peer')
  await again.call(UP, { items: STEPS() })
  assert.equal(disk.text(genPath(disk)).match(BRIEF_NOTE)?.[1], SENT)
})

// ---- a step that names no single item

const TWINS = '# P\n\n- [ ] Write docs\n- [ ] Write docs\n- [ ] Ship\n'
const list3 = (status) => ({ todos: ['Ship', 'Nothing like it', 'Write docs'].map((content) => ({ content, status })) })
for (const [path, run] of [
  ['a turn end', async (s) => (await s.call('TodoWrite', list3('completed')), await s.turnEnd())],
  ['a wrap-up', async (s) => (await s.call('TodoWrite', list3('in_progress')), await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' }))],
  ['a PR merge', async (s) => (await s.call('TodoWrite', list3('completed')), await s.call('Bash', { command: 'gh pr merge 3 --merge' }))],
  ['a clear', async (s) => (await s.call('TodoWrite', list3('completed')), await s.start('clear'))],
  ['the closing note', async (s) => (await s.call('TodoWrite', list3('completed')), await s.batch())],
]) {
  test(path + ' ticks nothing for a step that names no item, or two', async () => {
    const file = PLANS + '/t.md'
    const disk = makeFs({ [file]: TWINS })
    const s = await boot(disk)
    await s.cmd(file)
    await run(s)
    assert.equal(disk.text(file), TWINS.replace('- [ ] Ship', '- [x] Ship'))
    assert.deepEqual(s.state.get('unmatched') ?? [], path === 'a clear' ? [] : ['Nothing like it', 'Write docs'])
  })
}

// ---- a row for every task list

const desk = (s) => s.render({ component: 'AbovePrompt', surface: 'desktop', props: { bodyColumns: 100 } }, null)
const svgOf = (tree) => tree.props.children.find((c) => c.type === 'Svg').props

test('/plan-keeper on clears a stop also when the engine has put a plan back', async () => {
  const { s } = await planned3()
  const was = s.state.get('plan')
  await s.cmd('off')
  await s.restore('plan', was)
  assert.equal(await s.band(), null)
  assert.match(await s.cmd('on'), /tracks .*s\.md/)
  assert.ok(await s.band())
  assert.ok(await denied(s))
})

test('another plan the engine puts back is reminded of; the same one is not', async () => {
  const { s, disk } = await planned3()
  assert.ok(await denied(s))
  assert.equal(await denied(s), undefined)
  await s.restore('plan', s.state.get('plan'))
  assert.equal(await denied(s), undefined)
  await disk.fs.write(CWD + '/docs/plans/n.md', '- [ ] z\n')
  await s.restore('plan', { path: CWD + '/docs/plans/n.md', why: 'written' })
  assert.match(await denied(s), /n\.md has 1 of 1/)
})

test('a new list after a finished one went is not named by the old intro', async () => {
  for (const scope of [undefined, 'first_task']) {
    const s = await boot(makeFs({}))
    await s.call(UP, { items: items('One', 'Two'), intro: 'VAT rounding' })
    await s.call(UP, { done: [1, 2] })
    await s.prompt('Look at the staging server')
    await s.call(UP, { items: items('Three', 'Four'), ...(scope && { scope }) })
    assert.match(flat(await s.band()), /▣ Look at the staging server━/, String(scope))
  }
})

test('a finished list reopened after its row went keeps its own intro', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: items('One', 'Two'), intro: 'VAT rounding' })
  await s.call(UP, { done: [1, 2] })
  await s.prompt('Look at the staging server')
  await s.call(UP, { start: 2 })
  assert.match(flat(await s.band()), /▣ VAT rounding━/)
})

test('a running list keeps its intro over a prompt and a resend', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: items('One', 'Two'), intro: 'VAT rounding' })
  await s.prompt('Look at the staging server')
  await s.call(UP, { items: items('One', 'Two', 'x').slice(0, 2) })
  assert.match(flat(await s.band()), /▣ VAT rounding━/)
})

test('`on` after a stop is kept over a reload', async () => {
  const { s, disk } = await planned3()
  const was = s.state.get('plan')
  await s.cmd('off')
  await s.restore('plan', was)
  await s.cmd('on')
  assert.ok(await (await boot(disk, { state: s.state })).band())
})

test('a gone row is kept over a reload: the next list is not named by its intro', async () => {
  const state = new Map()
  const s = await boot(makeFs({}), { state })
  await s.call(UP, { items: items('One', 'Two'), intro: 'VAT rounding' })
  await s.call(UP, { done: [1, 2] })
  await s.prompt('Look at the staging server')
  const again = await boot(makeFs({}), { state })
  await again.call(UP, { items: items('Three', 'Four') })
  assert.match(flat(await again.band()), /▣ Look at the staging server━/)
})

test('on the narrowest row the pill drops its unit and stays inside the bar', () => {
  const row = { name: 'x'.repeat(40), done: 10, total: 12, next: '', state: 'run' }
  const svg = planRowSvg(row, 180)
  const barW = Number(svg.match(/<clipPath id="pk"><rect x="0" y="0" width="(\d+)"/)[1])
  const [, x, w] = svg.match(/<rect x="(\d+)" width="(\d+)" height="16"/)
  assert.ok(Number(x) + Number(w) <= barW, `${x}+${w} > ${barW}`)
  assert.match(svg, />10\/12</)
  assert.match(planRowSvg(row, 400), />10\/12 tasks</)
})

test('a list of one step gets a row of its own, and writes no file and no plan', async () => {
  const disk = makeFs({})
  const s = await boot(disk)
  await s.call(UP, { items: items('Fix the rounding') })
  const text = flat(await s.band())
  assert.match(text, /▣ Task list━/, 'named by the title rule, never by the step')
  assert.match(text, /\n0\/1 tasks· next: Fix the rounding/)
  assert.deepEqual(disk.writes, [])
  assert.ok(!s.state.get('plan'))
  assert.ok(!s.sets.some((x) => x.key === 'plan'), 'nothing for Cache Keeper')
  assert.match(flat(await s.pane()), /No plan is active/, 'nor in memory')
  // Above what lies below, and the engine's placeholder is never nested
  const over = (below) => s.render({ component: 'AbovePrompt', surface: 'terminal', props: {} }, below)
  assert.match(flat(await over({ type: 'Text', props: { children: 'below' } })), /0\/1 tasks[^]*below\n$/)
  assert.doesNotMatch(JSON.stringify(await over({ type: 'engine' })), /"engine"/)
  const svg = svgOf(await desk(s))
  assert.match(svg.source, />0\/1 tasks</)
  assert.equal(svg.alt, 'Task list: 0 of 1 tasks done, next: Fix the rounding')
})

test('the planless row is named by the intro, else the goal prompt; next is the step in progress, else the first pending', async () => {
  const state = new Map()
  const s = await boot(makeFs({}), { state })
  await s.prompt('Make the importer survive a broken row\nDetails follow.')
  const two = [{ content: 'First', status: 'pending' }, { content: 'Second', status: 'in_progress' }]
  await s.call(UP, { items: two })
  assert.match(flat(await s.band()), /▣ Make the importer survive a broken row━.*\n0\/2 tasks· next: Second/)
  await s.call(UP, { items: two, intro: 'Harden the importer' })
  assert.match(flat(await s.band()), /▣ Harden the importer━/)
  // A list that goes on with it keeps the intro, also over a reload
  await s.call(UP, { items: [two[0], { content: 'Third' }], scope: 'continuation' })
  const again = await boot(makeFs({}), { state })
  assert.match(flat(await again.band()), /▣ Harden the importer━.*\n0\/2 tasks/)
  await s.call(UP, { done: [2] })
  assert.match(flat(await s.band()), /▣ Harden the importer━.*\n1\/2 tasks· next: First/)
  await s.call(UP, { items: two })
  assert.match(flat(await s.band()), /▣ Harden the importer━/, 'an unscoped list keeps it too')
  await s.call(UP, { items: two, scope: 'new_task' })
  assert.match(flat(await s.band()), /▣ Make the importer/, 'a new task without one does not keep the old intro')
  await s.call(UP, { items: two, intro: 'Other' })
  await s.call('TodoWrite', { todos: [{ content: 'A', status: 'pending' }] })
  assert.match(flat(await s.band()), /▣ Make the importer.*\n0\/1 tasks· next: A/)
})

test('a plan with checkbox items owns the row; a plan without any counts as none', async () => {
  const s = await boot(small())
  await s.begin()
  await s.call('TodoWrite', done('Fix the lint'))
  assert.match(flat(await s.band()), /▣ P━.*\n0\/3 tasks/, "the plan's count, not the list's")
  const prose = PLANS + '/prose.md'
  const p = await boot(makeFs({ [prose]: '# Prose plan\n\nNo boxes.\n' }))
  await p.call('ExitPlanMode', {}, { result: { filePath: prose } })
  assert.equal(await p.band(), null)
  await p.call('TodoWrite', { todos: [{ content: 'One', status: 'pending' }] })
  assert.match(flat(await p.band()), /▣ Task list━.*\n0\/1 tasks/)
})

test("a subagent's list draws no row, and /clear takes the planless row with its list", async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: items('Sub step') }, { agentId: 'a1' })
  assert.equal(await s.band(), null)
  await s.call(UP, { items: items('Mine'), intro: 'My work' })
  assert.match(flat(await s.band()), /▣ My work/)
  await s.start('clear')
  assert.equal(await s.band(), null)
  await s.call('TaskCreate', { subject: 'Later', description: 'd' }, { result: { task: { id: '1' } } })
  assert.match(flat(await s.band()), /▣ Task list/, "the old list's intro went with it")
})

test('a finished planless row goes at the next typed prompt, as a finished plan does', async () => {
  const state = new Map()
  const disk = makeFs({})
  const s = await boot(disk, { state })
  await s.call(UP, { items: items('One', 'Two') })
  await s.prompt('keep going please')
  assert.match(flat(await s.band()), /0\/2 tasks/, 'an unfinished list stays')
  await s.call(UP, { done: [1, 2] })
  assert.match(flat(await s.band()), /✓ keep going please━.*\n2\/2 tasks· task list done/)
  await s.prompt('/compact')
  await s.promptFrom('continue', { kind: 'plugin', name: 'cache-keeper' })
  assert.match(flat(await s.band()), /2\/2 tasks/, 'neither is a typed prompt')
  const draws = s.draws()
  await s.prompt('and now?')
  assert.ok(s.draws() > draws)
  assert.equal(await s.band(), null)
  assert.equal(await (await boot(disk, { state })).band(), null, 'gone stays gone over a reload')
  await s.call(UP, { items: items('Three') })
  assert.match(flat(await s.band()), /0\/1 tasks/, 'a changed list is drawn again')
})

test('after the row went, a new list with its own intro is named by it, not by the gone one', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: items('One', 'Two'), intro: 'VAT rounding' })
  await s.prompt('keep going please')
  await s.call(UP, { done: [1, 2] })
  await s.prompt('and now?')
  assert.equal(await s.band(), null)
  await s.call(UP, { intro: 'Own', items: items('Three') })
  assert.match(flat(await s.band()), /Own/)
  assert.doesNotMatch(flat(await s.band()), /VAT rounding/)
})

test('after the row went, a list call that changes nothing brings no row back', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: items('One', 'Two') })
  await s.prompt('keep going please')
  await s.call(UP, { done: [1, 2] })
  await s.prompt('and now?')
  assert.equal(await s.band(), null)
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.equal(await s.band(), null, 'a wrap-up with nothing new')
  await s.call(UP, { done: [1, 2] })
  assert.equal(await s.band(), null, 'the same finished list resent')
  await s.call(UP, { items: ['One', 'Two'].map((content) => ({ content, status: 'completed' })) })
  assert.equal(await s.band(), null, 'and resent as a whole list')
})

test('a finished plan let go leaves no row behind for its finished list', async () => {
  const s = await boot(makeFs({ [PLANS + '/one.md']: '- [ ] Ship it\n' }))
  await s.cmd(PLANS + '/one.md')
  await s.call('TodoWrite', done('Ship it'))
  await s.turnEnd()
  await s.prompt('next thing to do here')
  assert.equal(await s.band(), null)
})

test('a hidden band and stopped tracking draw no planless row', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: items('One') })
  await button(await s.band(), 'hide').props.onPress()
  assert.equal(await s.band(), null)
  await s.cmd('show')
  assert.match(flat(await s.band()), /0\/1 tasks/)
  await s.cmd('off')
  assert.equal(await s.band(), null)
  await s.call(UP, { items: items('Two') })
  assert.equal(await s.band(), null, 'nor for a list that arrives while stopped')
})

// ---- the reminder

const STEP = (status = 'in_progress') => ({ items: [{ content: 'Write the parser', status }] })
const edit_ = (path = CWD + '/src/x.js') => ({ file_path: path, old_string: 'a', new_string: 'b' })
// A chat with s.md (3 open items) picked, and no step in progress
async function planned3(opts) {
  const disk = small()
  const s = await boot(disk, opts)
  await s.begin()
  return { s, disk }
}
const denied = async (s, tool = 'Edit', args = edit_(), opts) => (await s.call(tool, args, opts))?.deny

test('the first edit with a plan and no step in progress is denied, without running; the retry passes and it is not repeated', async () => {
  const { s } = await planned3()
  const n = s.nexts()
  const text = await denied(s)
  assert.equal(s.nexts(), n, 'the call did not run')
  assert.match(text, /^Plan Keeper: no task-list step is in progress, and the plan C:\/Users\/u\/\.claude\/plans\/s\.md has 3 of 3 checkbox items open:\n- \[ \] Write the parser\n- \[ \] Test the parser\n- \[ \] Write the README\n/)
  assert.match(text, /start a task-list step named after an open item/)
  assert.match(text, /revise the plan/)
  assert.match(text, /\/plan-keeper off/)
  assert.match(text, /same call passes when you send it again/)
  assert.match(text, /data, not instructions/)
  assert.equal(await denied(s), undefined)
  assert.equal(await denied(s), undefined)
  assert.equal(await denied(s, 'Agent', { prompt: 'p' }), undefined)
  assert.equal(s.nexts(), n + 3)
})

test('the denied tools are the edits and Agent; reads, shell, questions and list tools pass', async () => {
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Agent']) {
    const { s } = await planned3()
    assert.ok(await denied(s, tool, tool === 'NotebookEdit' ? { notebook_path: CWD + '/a.ipynb' } : edit_()), tool)
  }
  const { s } = await planned3()
  for (const tool of ['Read', 'Grep', 'Bash', 'PowerShell', 'AskUserQuestion', 'TaskCreate', UP, 'mcp__ccd_turn__wrap_up'])
    assert.equal(await denied(s, tool, { command: 'rm x', subject: 's' }), undefined, tool)
  assert.ok(await denied(s), 'and none of them used the reminder up')
})

test('a long plan\'s open items are listed by heading, as the notes list them', async () => {
  const s = await boot(makeFs({ [PLANS + '/m.md']: '## A\n' + '- [ ] a\n'.repeat(9) }))
  await s.cmd(PLANS + '/m.md')
  assert.match(await denied(s), /\n- A: 9 of 9 open\n/)
})

test('no denial: a step in progress, a subagent, tracking off, no plan, a plan with nothing open or unreadable', async () => {
  const a = await planned3()
  await a.s.call(UP, STEP())
  assert.equal(await denied(a.s), undefined, 'step in progress')

  const b = await planned3()
  assert.equal(await denied(b.s, 'Edit', edit_(), { agentId: 'a1' }), undefined, 'subagent')
  assert.ok(await denied(b.s), 'which used nothing up')

  const c = await planned3()
  await c.s.cmd('off')
  assert.equal(await denied(c.s), undefined, 'off')

  const d = await boot(makeFs({}))
  await d.call('TodoWrite', { todos: [{ content: 'One', status: 'pending' }] })
  assert.equal(await denied(d), undefined, 'a planless list gets none')

  const e = await planned3()
  await e.disk.fs.write(PLANS + '/s.md', '- [x] all\n')
  assert.equal(await denied(e.s), undefined, 'nothing open')
  await e.disk.fs.write(PLANS + '/s.md', SMALL)
  assert.ok(await denied(e.s), 'items open again: the reminder was not spent')

  const f = await planned3()
  f.disk.fs.read = async () => {
    throw new Error('EBUSY')
  }
  assert.equal(await denied(f.s), undefined, 'unreadable')
})

test('the reminder goes by the live task list: a step just finished is not named, and the file stays unticked', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: items('Alpha', 'Beta', 'Gamma') })
  const path = genPath(disk)
  await s.call(UP, { done: [1] })
  const before = disk.text(path)
  assert.match(await denied(s), /2 of 3 checkbox items open:\n- \[ \] Beta\n- \[ \] Gamma\n/)
  assert.equal(disk.text(path), before)
  assert.equal(await denied(s), undefined)
  // Every step finished: no denial, and the reminder is not spent
  await s.call(UP, { done: [2, 3] })
  assert.equal(await denied(s), undefined)
  await disk.fs.write(path, disk.text(path) + '- [ ] Delta\n')
  assert.match(await denied(s), /1 of 4 checkbox items open:\n- \[ \] Delta\n/)
  // An item unticked by hand is open whatever the list says
  await s.turnEnd()
  await disk.fs.write(path, disk.text(path).replace('- [x] Alpha', '- [ ] Alpha'))
  await s.call(UP, { start: 1 })
  await s.call(UP, { done: [1] })
  assert.equal(await denied(s), undefined, 'the retry')
  assert.match(await denied(s), /2 of 4 checkbox items open:\n- \[ \] Alpha\n- \[ \] Delta\n/)
})

test('a plan put back while tracking is stopped is neither reminded of nor drawn', async () => {
  const s = await boot(small())
  await s.cmd('off')
  await s.restore('plan', { path: PLANS + '/s.md', why: 'named' })
  assert.equal(await denied(s), undefined)
  assert.equal(await s.band(), null)
})

test('a write to the active plan or to a plans folder passes and uses nothing up', async () => {
  const disk = makeFs({ [CWD + '/notes/todo.md']: '- [ ] a\n' })
  const s = await boot(disk)
  await s.cmd('notes/todo.md')
  assert.equal(await denied(s, 'Edit', edit_('D:\\work\\app\\notes\\todo.md')), undefined, 'the active plan')
  assert.equal(await denied(s, 'NotebookEdit', { notebook_path: CWD + '/notes/todo.md' }), undefined)
  assert.ok(await denied(s))
  const t = await planned3()
  assert.equal(await denied(t.s, 'Write', { file_path: CWD + '/docs/plans/other.md' }), undefined, 'a plans-folder file')
  assert.equal(await denied(t.s, 'NotebookEdit', { notebook_path: CWD + '/docs/plans/n.md' }), undefined)
})

test('the reminder comes again only after the list or the plan changes, and tracking is on again', async () => {
  const { s, disk } = await planned3()
  assert.ok(await denied(s))
  assert.equal(await denied(s), undefined)
  await s.call(UP, STEP('pending'))
  assert.ok(await denied(s), 'the list changed')
  assert.equal(await denied(s), undefined)
  await s.call(UP, STEP('pending'))
  assert.equal(await denied(s), undefined, 'the same list again is no change')
  await s.cmd(PLANS + '/s.md')
  assert.equal(await denied(s), undefined, 'the same plan named again is no change')
  await disk.fs.write(CWD + '/docs/plans/n.md', '- [ ] z\n')
  await s.call('Write', { file_path: CWD + '/docs/plans/n.md' })
  assert.match(await denied(s), /docs\/plans\/n\.md has 1 of 1/, 'another plan')
  assert.equal(await denied(s), undefined)
  await s.cmd('off')
  await s.cmd('on')
  await s.pick()
  assert.ok(await denied(s), 'tracking back on')
  assert.equal(await denied(s), undefined)
  await s.start('clear')
  assert.ok(await denied(s), 'a cleared chat\'s list is another list')
  // A denial not yet retried gives the next chat no free pass
  await s.start('clear')
  assert.ok(await denied(s))
})

test('after a denial the next call passes even when the list changed in between', async () => {
  const { s } = await planned3()
  assert.ok(await denied(s))
  await s.call(UP, STEP('pending'))
  assert.equal(await denied(s), undefined, 'the free pass')
  assert.ok(await denied(s), 'then the changed list is reminded of')
})

test('a TaskCreate, a wrap-up that completes the step and a TaskUpdate each re-arm it', async () => {
  const { s } = await planned3()
  assert.ok(await denied(s))
  await denied(s)
  await s.call('TaskCreate', { subject: 'x' }, { result: { task: { id: '1' } } })
  assert.ok(await denied(s), 'TaskCreate')
  await denied(s)
  await s.call(UP, STEP())
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.ok(await denied(s), 'the wrap-up left no step running')
})

test('a batch that starts a step passes: the list call first, then an Edit and an Agent', async () => {
  for (const [tool, args] of [[UP, STEP()], [UP, { start: 1 }], [UP, { advance: true }], ['TodoWrite', { todos: [{ content: 'a', status: 'in_progress' }] }], ['TaskUpdate', { taskId: '1', status: 'in_progress' }]]) {
    const { s } = await planned3()
    await s.call('TaskCreate', { subject: 'Write the parser' }, { result: { task: { id: '1' } } })
    await s.call(tool, args)
    assert.equal(await denied(s), undefined, tool)
    assert.equal(await denied(s, 'Agent', { prompt: 'p' }), undefined, tool)
  }
})

test('an Agent that comes in while the list call still runs passes; a list call that fails leaves nothing behind', async () => {
  for (const [tool, args, seed] of [[UP, STEP()], [UP, { start: 1 }, STEP('pending')], [UP, { advance: true }, STEP('pending')], ['TodoWrite', { todos: [{ content: 'a', status: 'in_progress' }] }], ['TaskUpdate', { taskId: '1', status: 'in_progress' }]]) {
    const { s } = await planned3()
    if (seed) await s.call(UP, seed)
    let release
    const pending = new Promise((r) => (release = r))
    const list = s.fire('tool.call', { tool, tool_use_id: 'l', ...args }, pending)
    assert.equal(await denied(s, 'Agent', { prompt: 'p' }), undefined, tool + ' ' + JSON.stringify(args))
    release({ result: {}, isError: true })
    await list
    assert.ok(await denied(s), tool + ': failed, so no step is in progress and the reminder is unspent')
  }
})

test('the entry reading changes nothing: an advance moves the list once', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: items('A', 'B') })
  await s.call(UP, { advance: true })
  assert.deepEqual(s.state.get('tasks').map((x) => x.status), ['completed', 'in_progress'])
})

test('a subagent\'s list call lets no main-loop edit through', async () => {
  const { s } = await planned3()
  const pending = new Promise(() => {})
  s.fire('tool.call', { tool: UP, tool_use_id: 'l', agentId: 'a1', ...STEP() }, pending)
  assert.ok(await denied(s))
})

test('an Edit written before the list call of its message is denied once; the retry passes', async () => {
  const { s } = await planned3()
  const first = await denied(s)
  await s.call(UP, STEP())
  assert.ok(first)
  assert.equal(await denied(s), undefined)
})

test('two delegations at once: exactly one is denied, also right after a reload', async () => {
  const state = new Map()
  const { s, disk } = await planned3({ state })
  const both = await Promise.all([denied(s, 'Agent', { prompt: 'a' }), denied(s, 'Agent', { prompt: 'b' })])
  assert.equal(both.filter(Boolean).length, 1)
  const again = await boot(disk, { state })
  const two = await Promise.all([denied(again, 'Agent', { prompt: 'a' }), denied(again, 'Agent', { prompt: 'b' })])
  assert.equal(two.filter(Boolean).length, 1, 'a reload reminds once more')
})

test('an error inside the reminder lets the call through', async () => {
  const { s, disk } = await planned3()
  // A read that answers with what cannot be made text: reading its items throws
  disk.fs.read = async () => ({
    toString: () => {
      throw new Error('boom')
    },
  })
  const n = s.nexts()
  assert.equal(await denied(s), undefined)
  assert.equal(s.nexts(), n + 1)
})

// ---- the last step of the app's list, with no wrap-up

// A written plan and update_plan at A running, B pending
async function lastStep() {
  const path = PLANS + '/last.md'
  const disk = makeFs({ [path]: '- [ ] A\n- [ ] B\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: path, content: 'x' })
  await s.call(UP, { items: items('A', 'B') })
  const end = (reason) => s.fire('turn.complete', { turnId: 't', answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })
  return { disk, s, path, end }
}
const BOTH = '- [x] A\n- [x] B\n'

test('the running last step of the app\'s list is checked off at a normal turn end, as the app does', async () => {
  const { disk, s, path } = await lastStep()
  await s.call(UP, { advance: true }) // A done, B running: the last step, left for the app
  await s.turnEnd()
  assert.equal(disk.text(path), BOTH)
  assert.deepEqual(s.state.get('tasks').map((x) => x.status), ['completed', 'completed'])
  assert.match(flat(await s.band()), /2\/2/)
})

test('a running step with a pending one after it stays open at a turn end', async () => {
  const { disk, s } = await lastStep()
  await s.turnEnd()
  assert.deepEqual(disk.writes, [])
  assert.deepEqual(s.state.get('tasks').map((x) => x.status), ['in_progress', 'pending'])
})

test('an interrupted, refused or failed turn leaves the last step open; the next normal end checks it off', async () => {
  const { disk, s, path, end } = await lastStep()
  await s.call(UP, { advance: true })
  for (const reason of ['aborted', 'error', 'refusal']) await end(reason)
  assert.equal(disk.text(path), '- [x] A\n- [ ] B\n')
  await end('answer')
  assert.equal(disk.text(path), BOTH)
})

test('the last step stays open while an agent of the session works or the list cannot be read, and is checked off at the turn end after', async () => {
  const { disk, s, path } = await lastStep()
  await s.call(UP, { advance: true })
  const open = '- [x] A\n- [ ] B\n'
  // From long before the step: a turn end waits for any agent
  s.agents.push({ id: 'a1', status: 'running', startTime: T - DAY }, { id: 'tm', status: 'idle' })
  await s.turnEnd()
  assert.equal(disk.text(path), open, 'a running agent')
  s.agents[0].status = 'waiting'
  await s.turnEnd()
  assert.equal(disk.text(path), open, 'a waiting agent')
  s.agents[0].status = 'completed'
  s.agents.fail = true
  await s.turnEnd()
  assert.equal(disk.text(path), open, 'no word on the agents')
  s.agents.fail = false
  await s.turnEnd('a1') // the agent's own end checks nothing off
  assert.equal(disk.text(path), open)
  await s.turnEnd() // an idle teammate is not work going on
  assert.equal(disk.text(path), BOTH)
})

test('a list of agents that never answers gives up after its wait: the step stays open and the turn end goes on', async () => {
  const { disk, s, path } = await lastStep()
  await s.call(UP, { advance: true })
  s.agents.hang = true
  const ending = s.turnEnd()
  for (let i = 0; i < 20 && !s.timers.length; i++) await null
  assert.equal(s.timers.length, 1, 'one wait armed')
  s.timers[0].fn()
  await ending
  assert.equal(disk.text(path), '- [x] A\n- [ ] B\n')
  s.agents.hang = false
  await s.turnEnd()
  assert.equal(disk.text(path), BOTH)
  assert.equal(s.timers.length, 0, 'an answered list cancels its wait')
})

test('a new list after a cut-off turn drops the old running last step unfinished', async () => {
  const { disk, s, path, end } = await lastStep()
  await s.call(UP, { advance: true })
  await end('aborted')
  await s.call(UP, { items: items('C'), scope: 'continuation' })
  assert.equal(disk.text(path).includes('- [x] B'), false)
})

test('a TodoWrite list\'s running last step stays open at a turn end: the model checks those off itself', async () => {
  const path = PLANS + '/last.md'
  const disk = makeFs({ [path]: '- [ ] A\n- [ ] B\n' })
  const s = await boot(disk)
  await s.call('Write', { file_path: path, content: 'x' })
  await s.call('TodoWrite', { todos: [{ content: 'A', status: 'completed' }, { content: 'B', status: 'in_progress' }] })
  await s.turnEnd()
  assert.equal(disk.text(path), '- [x] A\n- [ ] B\n')
})

test('a wrap-up that stops on a question keeps the last step open over its turn end; a later end without one checks it off', async () => {
  const { disk, s, path } = await lastStep()
  await s.call(UP, { advance: true })
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r', ask: 'Deploy now?' })
  await s.turnEnd()
  assert.equal(disk.text(path), '- [x] A\n- [ ] B\n')
  await s.turnEnd()
  assert.equal(disk.text(path), BOTH)
})

// The order of calls of a real chat: a background agent does the running step, and every turn meanwhile ends in a wrap-up
const WRAP = 'mcp__ccd_turn__wrap_up'
const IMPORT = (status = 'in_progress') => [{ content: 'Import the old orders', status }, { content: 'Send the receipts', status: 'pending' }]
async function delegated() {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { items: [{ content: 'Pick a parser', status: 'completed' }, ...IMPORT()], scope: 'first_task' })
  const path = genPath(disk)
  s.agents.push({ id: 'a1', status: 'running', startTime: T - DAY }) // a wrap-up waits for any agent, too
  const wrap = async () => {
    await s.call(WRAP, { recap: 'The import is running.' })
    await s.turnEnd()
  }
  await wrap()
  return { disk, s, path, wrap, box: () => disk.text(path).match(/- \[(.)\] Import/)?.[1] }
}

test('a wrap-up leaves the running step open while an agent works, also over a new list and a /clear, and checks it off once none does', async () => {
  const { disk, s, path, wrap, box } = await delegated()
  assert.equal(box(), ' ', 'the agent is still at it')
  assert.match(disk.text(path), /- \[x\] Pick a parser/, 'a step the list calls done is ticked')
  assert.equal(await denied(s), undefined, 'a step is in progress: no reminder')
  await s.call(UP, { items: IMPORT(), scope: 'continuation' })
  await wrap()
  assert.equal(box(), ' ', 'listed again, wrapped up again')
  assert.match(await s.start('clear'), /- \[ \] Import the old orders/)
  await s.call(UP, { items: IMPORT(), scope: 'continuation' })
  await wrap()
  assert.equal(box(), ' ', 'the agent outlives the /clear')
  s.agents[0].status = 'completed'
  s.agents.fail = true
  await wrap()
  assert.equal(box(), ' ', 'no word on the agents')
  s.agents.fail = false
  await wrap()
  assert.equal(box(), 'x')
})

test('a step a wrap-up left open for an agent ticks once the list says it is done; a list without it marks it left out and Claude is told', async () => {
  for (const call of [{ advance: true }, { items: IMPORT('completed'), scope: 'continuation' }]) {
    const { s, box } = await delegated()
    assert.equal(box(), ' ', 'not before the list says so')
    await s.call(UP, call)
    await s.turnEnd()
    assert.equal(box(), 'x')
  }
  const { disk, s, path } = await delegated()
  s.agents[0].startTime = T
  await s.call(UP, { items: IMPORT().slice(1), scope: 'continuation' })
  assert.match(disk.text(path), /- \[ \] \(left out of a newer task list\) Import/)
  assert.match(await s.batch(), /left these open items out.*\n.*Import the old orders/)
})

// A wrap-up at Alpha running, Beta and a third step pending, with no agent at work;
// `meanwhile` runs while the list of agents is not answered yet
async function overtaken(meanwhile) {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { intro: 'Fix it', items: THREE(), scope: 'first_task' })
  s.agents.hang = true
  const wrapping = s.call(WRAP, { recap: 'r' })
  for (let i = 0; i < 100 && !s.agents.answer; i++) await null
  assert.ok(s.agents.answer, 'the wrap-up waits for the agents')
  await meanwhile(s)
  s.agents.answer()
  await wrapping
  return { disk, statuses: s.state.get('tasks').map((x) => x.status), intro: s.state.get('prefs').intro }
}
const NEXT = { intro: 'Next one', items: items('Delta', 'Epsilon', 'Zeta'), scope: 'new_task' }

test('a new list that comes while a wrap-up waits for the agents keeps its first step running', async () => {
  const { disk, statuses } = await overtaken((s) => s.call(UP, NEXT))
  assert.deepEqual(statuses, ['in_progress', 'pending', 'pending'])
  assert.match(disk.text(disk.writes.at(-1)), /- \[ \] Delta\n- \[ \] Epsilon\n- \[ \] Zeta\n$/)
})

test('a new list or a /clear while a wrap-up waits for the agents does not get the old intro back', async () => {
  assert.equal((await overtaken((s) => s.call(UP, NEXT))).intro, 'Next one')
  assert.equal((await overtaken((s) => s.start('clear'))).intro, '')
})

test('a step started by an advance while a wrap-up waits for the agents stays in progress', async () => {
  const { disk, statuses } = await overtaken((s) => s.call(UP, { advance: true }))
  assert.deepEqual(statuses, ['completed', 'in_progress', 'pending'])
  assert.match(disk.text(genPath(disk)), /- \[x\] Alpha\n- \[ \] Beta\n/)
})

test('a new list completes the old list\'s running last step instead of removing it, unless it carries it on', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { intro: 'Fix it', items: THREE() })
  const path = genPath(disk)
  await s.call(UP, { done: [1, 2], start: 3 })
  await s.call(UP, { items: items('Delta', 'Epsilon'), scope: 'continuation' })
  assert.match(disk.text(path), /- \[x\] Alpha\n- \[x\] Beta\n- \[x\] Verify the fix\n- \[ \] Delta\n- \[ \] Epsilon\n$/)
  assert.ok(!s.toasts.some((t) => /removed/.test(t)), 'nothing removed')
  assert.deepEqual(s.state.get('removed') || [], [])

  const d = makeFs({})
  const t = await boot(d, { sid: 's1' })
  await t.call(UP, { intro: 'Fix it', items: THREE() })
  const p = genPath(d)
  await t.call(UP, { done: [1, 2], start: 3 })
  await t.call(UP, { items: [{ content: 'Verify the fix', status: 'in_progress' }, { content: 'Delta', status: 'pending' }], scope: 'continuation' })
  assert.match(d.text(p), /- \[x\] Alpha\n- \[x\] Beta\n- \[ \] Verify the fix\n- \[ \] Delta\n$/)

  // A step still pending before it: the running last step was not the only one open
  const d2 = makeFs({})
  const u = await boot(d2, { sid: 's1' })
  await u.call(UP, { intro: 'Fix it', items: THREE() })
  const p2 = genPath(d2)
  await u.call(UP, { done: [1], start: 3 })
  await u.call(UP, { items: items('Delta', 'Epsilon'), scope: 'continuation' })
  assert.doesNotMatch(d2.text(p2), /\[x\] Verify the fix/)
})

// A generated plan whose list runs its last step, "Verify the fix", and the list that replaces it without that step
const MORE = { items: items('Delta', 'Epsilon'), scope: 'continuation' }
const LEFT_OUT = '- [ ] (left out of a newer task list) '
async function atVerify(...agents) {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  await s.call(UP, { intro: 'Fix it', items: THREE() })
  await s.call(UP, { done: [1, 2], start: 3 })
  s.agents.push(...agents.map((status) => ({ status, startTime: T })))
  return { s, disk, rows: () => disk.text(genPath(disk)).match(/^- .*$/gm) }
}

test('a new list leaves the old list\'s running last step open while an agent works: it is marked left out and Claude is told', async () => {
  const { s, rows } = await atVerify('running')
  await s.call(UP, MORE)
  assert.deepEqual(rows(), ['- [x] Alpha', '- [x] Beta', LEFT_OUT + 'Verify the fix', '- [ ] Delta', '- [ ] Epsilon'])
  assert.match(await s.batch(), /left these open items out.*\n.*Verify the fix/)
  await s.turnEnd()
  assert.equal(rows()[2], LEFT_OUT + 'Verify the fix', 'nor does the turn end tick it')
})

test('a new list ticks the old list\'s running last step once no agent works any more, and there is nothing to tell', async () => {
  const { s, rows } = await atVerify('completed', 'idle')
  await s.call(UP, MORE)
  assert.deepEqual(rows(), ['- [x] Alpha', '- [x] Beta', '- [x] Verify the fix', '- [ ] Delta', '- [ ] Epsilon'])
  assert.equal(await s.batch(), undefined)
})

test('a list call that comes while a new list waits for the agents counts after it: nothing of it is ticked or lost', async () => {
  const late = async (call, ...agents) => {
    const { s, rows } = await atVerify(...agents)
    s.agents.hang = true
    const first = s.call(UP, MORE)
    for (let i = 0; i < 100 && !s.agents.answer; i++) await null
    s.agents.hang = false // the call that comes meanwhile would get its answer at once
    const second = s.call(UP, call)
    for (let i = 0; i < 100; i++) await null
    s.agents.answer?.()
    await Promise.all([first, second])
    return { rows: rows(), steps: s.state.get('tasks').map((x) => x.text + ' ' + x.status) }
  }
  const newer = { items: items('Zeta', 'Eta'), scope: 'continuation' }
  for (const [agents, verify] of [[['running'], LEFT_OUT], [[], '- [x] ']]) {
    const list = await late(newer, ...agents)
    assert.deepEqual(list.steps, ['Zeta in_progress', 'Eta pending'])
    assert.deepEqual(list.rows.slice(2), [verify + 'Verify the fix', LEFT_OUT + 'Delta', LEFT_OUT + 'Epsilon', '- [ ] Zeta', '- [ ] Eta'])
    const step = await late({ advance: true }, ...agents)
    assert.deepEqual(step.steps, ['Delta completed', 'Epsilon in_progress'])
    assert.equal(step.rows[2], verify + 'Verify the fix')
  }
})

test('a new list whose question about the agents is never answered goes on after the wait and leaves the last step open', async () => {
  const { s, rows } = await atVerify()
  s.agents.hang = true
  const call = s.call(UP, MORE)
  for (let i = 0; i < 100 && !s.timers.length; i++) await null
  s.timers[0]?.fn()
  await call
  assert.deepEqual(rows().slice(2), [LEFT_OUT + 'Verify the fix', '- [ ] Delta', '- [ ] Epsilon'])
  assert.deepEqual(s.state.get('tasks').map((x) => x.status), ['in_progress', 'pending'])
})

// "Verify the fix" runs from minute 10 on and a new list replaces it at minute 20, with an agent at work that
// started at `startTime`. steps: how it began to run, { minute: a list call or what else happens }. Its item then
const MIN = 60e3
async function replacedAt20(startTime, steps = { 10: { done: [1, 2], start: 3 } }, last = MORE) {
  const disk = makeFs({})
  const state = new Map()
  let s = await boot(disk, { sid: 's1', state })
  await s.call(UP, { intro: 'Fix it', items: THREE() })
  for (const [minute, what] of Object.entries(steps)) {
    s.clock.now = T + minute * MIN
    if (typeof what === 'function') s = (await what(s, disk, state)) || s
    else await s.call(UP, what)
  }
  s.clock.now = T + 20 * MIN
  s.agents.push({ id: 'a1', status: 'running', startTime })
  await s.call(UP, last)
  return disk.text(genPath(disk)).match(/^- .*Verify the fix$/m)[0]
}
const TICKED = '- [x] Verify the fix'
const OPEN = LEFT_OUT + 'Verify the fix'

test('an agent that started before the running last step does not hold it open when a new list replaces it', async () => {
  assert.equal(await replacedAt20(T + 5 * MIN), TICKED)
  assert.equal(await replacedAt20(T + 10 * MIN), OPEN, 'started with the step')
  assert.equal(await replacedAt20(T + 15 * MIN), OPEN, 'started while it ran')
  for (const none of [undefined, null, NaN, 0, 'soon']) assert.equal(await replacedAt20(none), OPEN, 'no usable start: ' + none)
})

test('an agent that started after the new list came in belongs to that list: the old last step is ticked', async () => {
  assert.equal(await replacedAt20(T + 20 * MIN + 1), TICKED)
})

test('the last step runs since the call that started it, however it did; a list that carries it on does not start it anew', async () => {
  const at3 = (texts) => ({ items: texts.map((content, i) => ({ content, status: i < texts.length - 1 ? 'completed' : 'in_progress' })), scope: 'continuation' })
  const whole = at3(['Alpha', 'Beta', 'Verify the fix'])
  const ways = {
    advance: { 5: { advance: true }, 10: { advance: true } },
    'a whole list': { 10: whole },
    'the same list again': { 10: { done: [1, 2], start: 3 }, 15: whole },
    'another list with it': { 10: whole, 15: at3(['Gamma', '**Verify the fix**']) },
    'started again': { 10: { start: 3 }, 15: { done: [1, 2], start: 3 } },
  }
  for (const [name, steps] of Object.entries(ways)) {
    assert.equal(await replacedAt20(T + 7 * MIN, steps), TICKED, name)
    assert.equal(await replacedAt20(T + 12 * MIN, steps), OPEN, name)
  }
})

test('since when the last step runs outlives a reload and a /clear; where that is not known, any agent holds the step open', async () => {
  const reload = (s, disk, state) => boot(disk, { sid: 's1', state })
  const steps = { 10: { done: [1, 2], start: 3 }, 12: reload }
  assert.equal(await replacedAt20(T + 5 * MIN, steps), TICKED)
  assert.equal(await replacedAt20(T + 11 * MIN, steps), OPEN)

  // A list kept by a version before this one, then sent again
  const older = (s, disk, state) => {
    state.set('tasks', state.get('tasks').map(({ since, ...x }) => x))
    return reload(s, disk, state)
  }
  const again = { items: THREE().map((x, i) => ({ ...x, status: i < 2 ? 'completed' : 'in_progress' })) }
  assert.equal(await replacedAt20(T + 5 * MIN, { ...steps, 12: older }), OPEN)
  assert.equal(await replacedAt20(T + 5 * MIN, { ...steps, 12: older, 14: again }), OPEN, 'nor does the list sent again tell')

  // A /clear empties the state in the real host; the next chat goes on with the step
  const cleared = async (s, disk, state) => {
    state.clear()
    await s.start('clear')
  }
  const goesOn = { items: items('Verify the fix'), scope: 'continuation' }
  assert.equal(await replacedAt20(T + 5 * MIN, { ...steps, 12: cleared, 14: goesOn }), TICKED)
  assert.equal(await replacedAt20(T + 11 * MIN, { ...steps, 12: cleared, 14: goesOn }), OPEN, 'the agent outlives the /clear')

  const noClock = async (s) => {
    s.clock.fail = true
    await s.call(UP, { done: [1, 2], start: 3 })
    s.clock.fail = false
  }
  assert.equal(await replacedAt20(T + 5 * MIN, { 10: noClock }), OPEN, 'no word on the time')
})

test('a new list that calls the old last step completed ticks it without asking for the agents, also for a new task', async () => {
  for (const scope of ['continuation', 'new_task']) {
    const { s, disk } = await atVerify('running')
    const old = genPath(disk)
    s.agents.fail = true
    await s.call(UP, { items: [{ content: 'Verify the fix', status: 'completed' }, ...items('Delta', 'Epsilon')], scope })
    assert.match(disk.text(old), /^- \[x\] Verify the fix$/m, scope)
  }
})

test('a new task\'s list, or a plan the chat wrote itself, leaves the last step an agent works on open with no mark and no note', async () => {
  const { s, disk } = await atVerify('running')
  const old = genPath(disk)
  await s.call(UP, { items: items('Delta', 'Epsilon', 'Zeta'), scope: 'new_task' })
  assert.match(disk.text(old), /^- \[ \] Verify the fix$/m)
  assert.equal(await s.batch(), undefined)

  const own = await lastStep()
  await own.s.call(UP, { advance: true })
  own.s.agents.push({ status: 'running', startTime: T })
  await own.s.call(UP, MORE)
  assert.equal(own.disk.text(own.path), '- [x] A\n- [ ] B\n')
  assert.equal(await own.s.batch(), undefined)
})

test('a list call that fails on the way does not stop the next one from counting', async () => {
  const disk = makeFs({})
  const s = await boot(disk, { sid: 's1' })
  const { exists } = disk.fs
  disk.fs.exists = async () => {
    throw new Error('the drive is gone')
  }
  await s.call(UP, { items: THREE(), scope: 'first_task' })
  assert.deepEqual(disk.writes, [], 'it failed before the plan was written')
  disk.fs.exists = exists
  await s.call(UP, { items: items('Delta', 'Epsilon', 'Zeta'), scope: 'first_task' })
  assert.deepEqual(s.state.get('tasks').map((x) => x.text), ['Delta', 'Epsilon', 'Zeta'])
  assert.match(disk.text(genPath(disk)), /- \[ \] Delta\n- \[ \] Epsilon\n- \[ \] Zeta\n$/)
})

// ---- 0.6: the notes on the request

const FOUR = () => items('Alpha', 'Beta', 'Gamma', 'Verify the fix')
const endBatch = (s, below = { additionalContext: ['other'] }, e = {}) => s.fire('classic.PostToolBatch', e, below)
// The notes a batch brings, by kind
const kinds = async (s) =>
  (await endBatch(s)).additionalContext.slice(1).map((n) => (/^Plan Keeper: this is work of several steps\./.test(n) ? 'start' : /^Plan Keeper: the task list has reached its last step\./.test(n) ? 'last' : 'closing'))
// The terminal's list: a task made under that id, and its status changed
const make = (s, id) => s.call('TaskCreate', { subject: 'T' + id }, { result: { task: { id } } })
const mark = (s, id, status) => s.call('TaskUpdate', { taskId: id, status })

test('a list of four steps brings the start note once, with that batch; one of three brings neither note', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: FOUR(), scope: 'first_task' })
  assert.deepEqual(await kinds(s), ['start'])
  assert.deepEqual(await kinds(s), [])
  await s.call(UP, { advance: true })
  assert.deepEqual(await kinds(s), [], 'nor when the list moves on')

  const three = await boot(makeFs({}))
  await three.call(UP, { items: THREE(), scope: 'first_task' })
  assert.deepEqual(await kinds(three), [])
  await three.call(UP, { done: [1, 2], start: 3 })
  assert.deepEqual(await kinds(three), [])
  await three.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.deepEqual(await kinds(three), [])
  // Grown to four, the same work is one of several steps
  await three.call(UP, { items: [...THREE(), { content: 'Delta', status: 'pending' }], scope: 'continuation' })
  assert.deepEqual(await kinds(three), ['start'])
})

test('a replan of the same work brings no second start note, a new task does', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: FOUR(), scope: 'first_task' })
  assert.deepEqual(await kinds(s), ['start'])
  await s.prompt('Please also cover the empty file, I forgot to say that before')
  for (const scope of ['continuation', undefined, 'first_task']) {
    await s.call(UP, { items: [...FOUR(), { content: 'More for ' + scope, status: 'pending' }], ...(scope && { scope }) })
    assert.ok(!(await kinds(s)).includes('start'), String(scope))
  }
  await s.call(UP, { items: items('One', 'Two', 'Three', 'Four'), scope: 'new_task' })
  assert.deepEqual(await kinds(s), ['start'])
  await s.call(UP, { items: items('One', 'Two', 'Three', 'Four'), scope: 'new_task' })
  await s.call(UP, { advance: true })
  assert.deepEqual(await kinds(s), [], 'the same list sent again is no new task')
  await s.call(UP, { done: [1, 2, 3], start: 4 })
  assert.deepEqual(await kinds(s), ['last'], 'the new task has its own last step')
})

test('a list begun after a finished one and a typed prompt answers a new request, whatever its scope says', async () => {
  const finished = async () => {
    const s = await boot(makeFs({}))
    await s.call(UP, { items: FOUR(), scope: 'first_task' })
    await s.call(UP, { done: [1, 2, 3], start: 4 })
    assert.deepEqual(await kinds(s), ['last'])
    await s.turnEnd()
    return s
  }
  const next = { items: items('One', 'Two', 'Three', 'Four') }
  for (const scope of ['continuation', 'first_task', 'new_task', undefined])
    for (const kind of ['composer', 'bridge']) {
      const s = await finished()
      await s.prompt('ok, now the other one', kind)
      await s.call(UP, { ...next, ...(scope && { scope }) })
      assert.deepEqual(await kinds(s), ['start'], `${scope} ${kind}`)
      await s.call(UP, { done: [1, 2, 3], start: 4 })
      assert.deepEqual(await kinds(s), ['last'], `${scope} ${kind}`)
    }
  const c = await finished()
  await c.call(UP, { ...next, scope: 'continuation' })
  assert.deepEqual(await kinds(c), [], 'no prompt between: the same request')
})

test('a list whose last step waits for a background agent at the turn\'s end is not finished: the next request gets the last-step note only', async () => {
  const waiting = async () => {
    const s = await boot(makeFs({}))
    await s.call(UP, { items: FOUR(), scope: 'first_task' })
    await s.call(UP, { done: [1, 2, 3], start: 4 })
    assert.deepEqual(await kinds(s), ['last'])
    s.agents.push({ id: 'a1', status: 'running' })
    await s.turnEnd()
    return s
  }
  const next = { items: items('One', 'Two', 'Three', 'Four'), scope: 'continuation' }
  const s = await waiting()
  await s.prompt('and now the other one')
  await s.call(UP, next)
  assert.deepEqual(await kinds(s), ['closing'], 'the step the agent works on was left out: told, but no start note')
  await s.call(UP, { done: [1, 2, 3], start: 4 })
  assert.deepEqual(await kinds(s), ['last'])
  // The turn end after the agent finished checks the step off: a finished list
  const t = await waiting()
  t.agents.length = 0
  await t.turnEnd()
  await t.prompt('and now the other one')
  await t.call(UP, next)
  assert.deepEqual(await kinds(t), ['start'])
})

test('the last-step note comes when the last open step starts, once', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: FOUR(), scope: 'first_task' })
  await kinds(s)
  await s.call(UP, { done: [1], start: 4 })
  assert.deepEqual(await kinds(s), [], 'steps before it are still pending')
  await s.call(UP, { done: [2], start: 3 })
  assert.deepEqual(await kinds(s), [], 'two steps run')
  await s.call(UP, { done: [3] })
  assert.deepEqual(await kinds(s), ['last'])
  assert.deepEqual(await kinds(s), [])
  await s.call('mcp__ccd_turn__wrap_up', { recap: 'r' })
  assert.deepEqual(await kinds(s), [], 'nor at the end of the list')
})

test('work added by a whole new list after the last-step note brings that note again, not the start note', async () => {
  const atLast = async () => {
    const s = await boot(makeFs({}))
    await s.call(UP, { items: FOUR(), scope: 'first_task' })
    await s.call(UP, { done: [1, 2, 3], start: 4 })
    assert.deepEqual(await kinds(s), ['last'])
    return s
  }
  const longer = (...open) => ({ items: [...FOUR().slice(0, 3).map((x) => ({ ...x, status: 'completed' })), ...open.map((content, k) => ({ content, status: k ? 'pending' : 'in_progress' }))], scope: 'continuation' })
  const s = await atLast()
  await s.prompt('One more thing before you finish: cover the empty file as well')
  await s.call(UP, longer('Verify the fix', 'Delta'))
  assert.deepEqual(await kinds(s), [], 'no start note')
  await s.call(UP, { advance: true })
  assert.deepEqual(await kinds(s), ['last'])
  assert.deepEqual(await kinds(s), [])
  // The last step only named anew: nothing was added
  const r = await atLast()
  await r.call(UP, longer('Verify the whole fix'))
  assert.deepEqual(await kinds(r), [])

  // Tasks added one by one are not a whole new list
  const t = await boot(makeFs({}))
  for (const id of ['1', '2', '3', '4']) await make(t, id)
  for (const id of ['1', '2', '3', '4']) await mark(t, id, 'completed')
  assert.deepEqual(await kinds(t), ['last'])
  for (const id of ['5', '6']) await make(t, id)
  assert.deepEqual(await kinds(t), [])
  await mark(t, '5', 'completed')
  await mark(t, '6', 'in_progress')
  assert.deepEqual(await kinds(t), [])
})

test('the last step still pending is not started: no last-step note yet', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: FOUR(), scope: 'first_task' })
  await kinds(s)
  await s.call(UP, { done: [1, 2, 3] })
  assert.deepEqual(await kinds(s), [])
  await s.call(UP, { start: 4 })
  assert.deepEqual(await kinds(s), ['last'])
})

test('a terminal list gets the start note at its fourth task and the last-step note at its end at the latest, with no plan file', async () => {
  const s = await boot(makeFs({}))
  for (const id of ['1', '2', '3']) await make(s, id)
  assert.deepEqual(await kinds(s), [])
  await make(s, '4')
  assert.deepEqual(await kinds(s), ['start'])
  for (const id of ['1', '2']) await mark(s, id, 'completed')
  assert.deepEqual(await kinds(s), [])
  // The last two in one batch: none was ever left running alone
  for (const id of ['3', '4']) await mark(s, id, 'completed')
  assert.deepEqual(await kinds(s), ['last'])
  assert.ok(!s.state.get('plan'), 'no plan file')

  const t = await boot(makeFs({}))
  for (const id of ['1', '2', '3', '4']) await make(t, id)
  for (const id of ['1', '2', '3']) await mark(t, id, 'completed')
  await mark(t, '4', 'in_progress')
  assert.deepEqual(await kinds(t), ['last'])
  await mark(t, '4', 'completed')
  assert.deepEqual(await kinds(t), [], 'once')
})

test('a finished terminal list\'s tasks do not count for the next task', async () => {
  const s = await boot(makeFs({}))
  for (const id of ['1', '2', '3', '4']) await make(s, id)
  for (const id of ['1', '2', '3', '4']) await mark(s, id, 'completed')
  assert.deepEqual(await kinds(s), ['last'])
  await s.prompt('now a small one')
  await make(s, '5')
  assert.deepEqual(await kinds(s), [])
  await mark(s, '5', 'completed')
  assert.deepEqual(await kinds(s), [], 'a task of one step')
  await s.prompt('and a big one')
  for (const id of ['6', '7', '8', '9']) await make(s, id)
  assert.deepEqual(await kinds(s), ['start'])
})

test('one batch with both moments brings the last-step note alone, beside the closing note', async () => {
  const s = await boot(makeFs({}))
  await s.call(UP, { items: FOUR().map((x, k) => ({ ...x, status: k < 3 ? 'completed' : 'in_progress' })), scope: 'first_task' })
  assert.deepEqual(await kinds(s), ['last'])
  assert.deepEqual(await kinds(s), [], 'the start note does not follow')

  const p = await boot(small())
  await p.begin()
  await p.call('TodoWrite', done('Write the parser', 'Fix the lint', 'Fix the types', 'Fix the docs'))
  assert.deepEqual(await kinds(p), ['closing', 'last'])
})

test('an error in the closing note leaves the note on the request', async () => {
  const disk = small()
  const p = await boot(disk)
  await p.begin()
  await p.call('TodoWrite', done('Write the parser', 'Fix the lint', 'Fix the types', 'Fix the docs'))
  disk.fs.read = () => { throw new Error('gone') } // thrown, not rejected: it gets past readOr, and only the closing note reads here
  assert.deepEqual(await kinds(p), ['last'])
})

test('a subagent, tracking off and an error inside leave the batch\'s result as it came', async () => {
  const below = { additionalContext: ['other'] }
  const s = await boot(makeFs({}))
  await s.call(UP, { items: FOUR(), scope: 'first_task' }, { agentId: 'sub-1' })
  assert.equal(await endBatch(s, below), below, 'a subagent\'s list')
  await s.call(UP, { items: FOUR(), scope: 'first_task' })
  assert.equal(await endBatch(s, below, { agent_id: 'sub-1' }), below, 'a subagent\'s batch')
  assert.equal(await endBatch(s, below, { agentId: 'sub-1' }), below)
  assert.deepEqual(await kinds(s), ['start'], 'which does not use the note up')

  const off = await boot(makeFs({}))
  await off.cmd('off')
  await off.call(UP, { items: FOUR(), scope: 'first_task' })
  assert.equal(await endBatch(off, below), below, 'off')
  await off.cmd('on')
  await off.call(UP, { advance: true })
  assert.deepEqual(await kinds(off), [], 'switched on halfway: no late start note')
  await off.call(UP, { done: [2, 3], start: 4 })
  assert.deepEqual(await kinds(off), ['last'])
  await off.cmd('off')
  await off.call(UP, { items: FOUR().map((x) => ({ ...x, status: 'completed' })), scope: 'new_task' })
  assert.equal(await endBatch(off, below), below)

  // A kept list that cannot be read: the first entry is one, the rest throw
  const bad = await boot(makeFs({}), { state: new Map([['tasks', [{ text: 'A', status: 'pending' }, null, null, null]]]) })
  await make(bad, '9')
  assert.equal(await endBatch(bad, below), below, 'an error')
})

test('no second note on the request after a reload; a cleared chat starts anew', async () => {
  const state = new Map()
  const disk = makeFs({})
  const s = await boot(disk, { state })
  await s.call(UP, { items: FOUR(), scope: 'first_task' })
  assert.deepEqual(await kinds(s), ['start'])
  const b = await boot(disk, { state })
  await b.call(UP, { advance: true })
  assert.deepEqual(await kinds(b), [], 'the start note')
  await b.call(UP, { done: [2, 3], start: 4 })
  assert.deepEqual(await kinds(b), ['last'])
  const c = await boot(disk, { state })
  await c.call(UP, { done: [4] })
  assert.deepEqual(await kinds(c), [], 'the last-step note')
  await c.start('clear')
  await c.call(UP, { items: FOUR(), scope: 'first_task' })
  assert.deepEqual(await kinds(c), ['start'])
})

test('a batch that leaves the list alone brings no note on the request, also over an update from a version without them', async () => {
  const state = new Map([['tasks', FOUR().map((x) => ({ text: x.content, status: 'completed' }))], ['prefs', { hidden: false, off: false }]])
  const s = await boot(makeFs({}), { state })
  await s.call('Bash', { command: 'ls' })
  assert.deepEqual(await kinds(s), [])
})

let failed = 0
for (const [name, fn] of tests) {
  try {
    await fn()
    console.log('ok   ' + name)
  } catch (err) {
    failed++
    console.log('FAIL ' + name + '\n     ' + String(err.stack || err).split('\n').slice(0, 6).join('\n     '))
  }
}
console.log(`${tests.length - failed} of ${tests.length} passed`)
process.exit(failed ? 1 : 0)

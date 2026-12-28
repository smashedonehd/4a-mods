// Run: claude plugin test next-step
import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

type Repo = {
  branch: string
  head: string
  subject: string
  /** What the base lacks: `[path, lines]` */
  diff: [string, number][]
  /** Files changed between an older commit (`c1`) and the head, or another one (`c1..c2`), by 60 lines where no number is given */
  since: Record<string, (string | [string, number])[]>
  /** Commits that no longer exist */
  gone?: string[]
  /** The head at the time its reflog is asked for, when it was another */
  was?: string
  isDirty?: boolean
  base?: string
  /** The base has no history in common with it */
  isUnrelated?: boolean
  upstream?: string
  /** That upstream was deleted on the remote */
  isGone?: boolean
  /** Commits written before the chat that are new here all the same, by a rebase say; those that were there from the start are older anyway */
  old?: string[]
  /** Paths that git ignores */
  ignored?: string[]
  /** Paths whose first line says that a tool wrote them */
  generated?: string[]
  /** Changed paths that are on the base as they are here, after a squash merge */
  asBase?: string[]
  ahead?: number
  /** What the base lacks, as `<commit> <parents>`; commits that no test knows when left out */
  history?: string[]
  /** The repository it is a worktree of; its own when left out */
  git?: string
  /** The branch exists, but in no checkout */
  isAway?: boolean
  /** The branch is only on the remote */
  isRemote?: boolean
  /** Its list of branches cannot be read */
  isUnreadable?: boolean
  /** Its own diff in full, where a test needs one */
  patch?: string | null
  /** Older commits, as far as they differ */
  commits?: Record<string, Partial<Repo>>
  /** Files in the commits made since the command began */
  wrote?: string[]
  /** What is not committed */
  loose?: string
  /** Files that git does not know, with the time of their last change */
  untracked?: Record<string, number>
  /** The drive it is on, on Windows */
  drive?: string
}
type Ran = { exitCode: number; stdout: string; stderr: string }
const GREEN: Ran = { exitCode: 0, stdout: '1 pass\n', stderr: '' }
/** What `claude plugin test` really wrote, with other names in it */
const red = (name = 'adds two numbers', ms = '1.11'): Ran => ({
  exitCode: 1,
  stdout: `Testing the mod in /w/x\n\nhooks/a.test.ts:\n(fail) ${name} [${ms}ms]\n  AssertionError: expect(received).toBe()\n  \n  Expected: 3\n  Received: 2\n(pass) fine [0.21ms]\n\n 1 pass\n 1 fail\nRan 2 tests across 1 file. [0.14s]\n`,
  stderr: '',
})
const DAY = 24 * 3_600_000
const T0 = Date.parse('2026-12-20T10:00:00Z')
const repo = (over: Partial<Repo> = {}): Repo => ({ branch: 'feat/x', head: 'c1', subject: 'feat: x', diff: [['src/a.ts', 100]], since: {}, base: 'origin/dev', ahead: 1, ...over })

// The engine beneath: git and gh over a few made-up checkouts, by folder
function world(on: On, repos: Record<string, Repo> = { '/w/x': repo() }, stored = {}) {
  const w = {
    repos,
    cwd: Object.keys(repos)[0] as string,
    session: 's1',
    /** What the engine says of the session: nothing when undefined, and an error rejects the call */
    attended: '1' as '0' | '1' | undefined | Error,
    agents: [] as object[],
    pr: { number: 5, headRefName: 'feat/x', headRefOid: 'c1', state: 'OPEN' },
    /** Other pull requests, by number */
    prs: {} as Record<string, object>,
    logged: [] as string[],
    calls: [] as string[],
    /** What git was given to read, for each call that got something */
    fed: [] as string[],
    /** How long each git command may take, in ms */
    limits: [] as [string, number | undefined][],
    isBroken: false,
    /** The exit code of a git command, or an error when it hangs; as usual when undefined */
    fault: (() => undefined) as (command: string, cwd?: string) => number | Error | undefined,
    /** The second each commit was written: when it was first seen here, or a day before for those there at the start */
    born: new Map(Object.values(repos).flatMap(r => (r.history ?? []).map(l => [l.split(' ')[0] as string, T0 / 1000 - 86_400]))),
    /** What the shell command does before it returns */
    shell: (() => {}) as (command: string) => void,
    ran: [] as string[],
    shellResult: { result: {}, text: 'ok' } as object,
    spawned: 0,
    /** The model each subagent was started with, as asked */
    models: [] as (string | undefined)[],
    /** Subagents that have not reported yet */
    live: new Set<string>(),
    toolResult: { result: {}, text: 'ok' } as object,
    /** The agent that a call of Agent or SendMessage starts before it returns */
    starts: (() => {}) as () => unknown,
    /** What the other hooks answer */
    beneath: {} as object,
    reported: undefined as object | undefined,
    clock: mock.clock(on, { now: T0 }),
    /** Set in a session that Claude started */
    isChild: false,
    commands: [] as string[],
    /** What the project's own tests answer, by their command */
    suite: (() => GREEN) as (command: string) => Ran | Error | Promise<Ran>,
    /** Where they ran, and the command */
    suites: [] as string[],
    /** Files that are there */
    files: new Set<string>(),
    /** What stands under the prompt */
    status: [] as (string | undefined)[],
    /** What another chat does right after this one read a key */
    onRead: undefined as ((key: string) => Promise<unknown>) | undefined,
    /** Keys that cannot be deleted */
    stuck: [] as string[],
    /** The lock on test runs, as another chat sees it, and taken by that chat */
    lockOf: () => stores.get('store.get')?.(undefined, { key: 'tests running' }),
    lockTo: async (until: number) => void (await stores.get('store.set')?.(undefined, { key: 'tests running', value: { until } })),
    /** Claude Code is closed: a resume brings back only what was written last to last with the conversation */
    close: () => void (written = new Set(kept)),
  }
  const stores = new Map<string, (...args: any[]) => any>()
  const onStore = (event: string, hook: (...args: any[]) => unknown) => {
    stores.set(event, hook)
    on(event as 'store.get', (async (_$: unknown, e: { key: string }, next: unknown) => {
      if (event === 'store.delete' && w.stuck.includes(e.key)) throw new Error('the store is locked')
      const r = await hook(_$, e, next)
      const act = event === 'store.get' ? w.onRead : undefined
      if (act) w.onRead = undefined
      await act?.(e.key)
      return r
    }) as never)
  }
  mock.store(onStore as On, stored)
  // The next conversation starts with an empty state: each value reads as never written until it is
  let written: Set<string> | undefined
  const kept = new Set<string>()
  on('state.get', async (_$, e, next) => {
    const r = (await next(e)) as { value: { version: number } }
    return (written?.has(e.key) === false ? { value: { version: r.value.version } } : r) as never
  })
  on('state.set', (_$, e, next) => {
    if (e.lasts && JSON.stringify(e.value).length > 100_000) throw new Error('a kept value is plain data within bounds (serializes to more than 100000 characters)')
    written?.add(e.key)
    kept[e.lasts === 'transcript' ? 'add' : 'delete'](e.key)
    return next(e)
  })
  const slashes = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
  on('process.run', (_$, e) => {
    const argv = [...e.argv]
    w.calls.push(argv.join(' '))
    w.limits.push([argv.join(' '), e.init?.timeoutMs])
    if (e.init?.stdin) w.fed.push(e.init.stdin)
    const answer = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }) as never
    const fault = w.fault(argv.join(' '), e.init?.cwd)
    if (w.isBroken || fault instanceof Error) throw new Error('spawn failed')
    if (fault) return answer('', fault)
    if (argv[0] === 'gh') return answer(JSON.stringify(w.prs[argv[3] ?? ''] ?? w.pr))
    if (argv[0] === 'sh' || argv[0] === 'cmd') {
      const command = argv[0] === 'sh' ? (argv[2] ?? '') : `cmd ${e.init?.env?.NEXT_STEP_TESTS}`
      w.suites.push(`${slashes(e.init?.cwd ?? w.cwd)}: ${command}`)
      return Promise.resolve(w.suite(command)).then(r => {
        if (r instanceof Error) throw r
        return { value: { isStdoutTruncated: false, isStderrTruncated: false, ...r } } as never
      })
    }
    let at = slashes(e.init?.cwd ?? w.cwd)
    const args = argv.slice(2)
    while (args[0] === '-C' || args[0] === '-c') {
      const [flag, value = ''] = args.splice(0, 2)
      if (flag === '-C') at = /^(?:[A-Za-z]:)?\//.test(value) ? slashes(value) : `${at}/${value}`
    }
    const gitOf = (t: string) => w.repos[t]?.git ?? `${t}/.git`
    const tops = Object.keys(w.repos).sort((a, b) => b.length - a.length)
    const top = tops.find(t => at === t || at.startsWith(`${t}/`)) ?? tops.find(t => gitOf(t) === at)
    if (!top) return answer('', 128)
    const said = args.join(' ')
    const family = tops.filter(t => gitOf(t) === gitOf(top))
    if (args[0] === 'for-each-ref') {
      if (w.repos[top]?.isUnreadable) return answer('', 1)
      // As git lists them: the local ones first, with their upstream, the main checkout's star and their folder; then those on the remote, its HEAD among them
      const local = family.map(t => w.repos[t] as Repo).flatMap((r, i) => (r.isRemote ? [] : [`refs/heads/${r.branch}\0${r.upstream ? `refs/remotes/${r.upstream}` : ''}\0\0${gitOf(family[i] as string) === `${family[i]}/.git` ? '*' : ' '}\0${r.isAway ? '' : family[i]}`]))
      const named = family.map(t => w.repos[t] as Repo).filter(r => r.base || r.upstream)
      const remote = new Set(named.flatMap(r => [`origin/${r.branch}`, r.base, r.isGone ? undefined : r.upstream]).filter(Boolean))
      const home = named.find(r => r.base)?.base
      return answer([...local, ...[...remote].map(name => `refs/remotes/${name}\0\0\0 \0`), ...(home ? [`refs/remotes/origin/HEAD\0\0refs/remotes/${home}\0 \0`] : [])].map(l => `${l}\n`).join(''))
    }
    // The branch or the commit that is asked about, else the checkout's own
    const asked = (ref: string) => args.some(a => a === ref || a.endsWith(`..${ref}`) || a === `${ref}^{commit}`)
    const all = [top, ...family].map(t => w.repos[t] as Repo)
    const old = all.flatMap(x => Object.entries(x.commits ?? {}).map(([head, over]) => ({ ...x, ...over, head }))).find(x => asked(x.head))
    const r = old ?? all.find(x => asked(`refs/heads/${x.branch}`) || asked(x.head)) ?? (all[0] as Repo)
    if (said.startsWith('rev-parse HEAD')) return answer(`${r.head}\n${r.branch}\n${r.drive ?? ''}${top}\n${gitOf(top)}\n${at.startsWith(`${top}/`) ? `${at.slice(top.length + 1)}/` : ''}\n`)
    if (args[0] === 'check-ignore') {
      const ignored = (args.includes('--stdin') ? (e.init?.stdin ?? '').split('\0') : [slashes(args.at(-1) ?? '')]).filter(p => p && r.ignored?.some(i => `/${p}`.endsWith(i)))
      return answer(ignored.map(p => `${p}\0`).join(''), ignored.length ? 0 : 1)
    }
    if (args[0] === 'merge-base') {
      const base = args.at(-2)?.slice('refs/remotes/'.length)
      const isKnown = all.some(x => x.upstream === base) || (base === r.base && !r.isUnrelated)
      return answer(isKnown ? 'b0\n' : '', isKnown ? 0 : 1)
    }
    if (said.includes('@{')) {
      const was = all.find(x => said.includes(`refs/heads/${x.branch}@{`))?.was
      return answer(was ?? '', was ? 0 : 1)
    }
    if (said.startsWith('rev-parse refs/heads/')) return answer(`${r.head}\n`)
    if (args[0] === 'hash-object') return answer(`${e.init?.stdin}`)
    if (said.startsWith('status --porcelain=v2')) {
      // Unless it is asked for all of them, git names a folder of such files once
      const loose = new Set(Object.keys(r.untracked ?? {}).map(p => (args.includes('--untracked-files=all') ? p : p.replace(/\/.*/, '/'))))
      return answer([`# branch.oid ${r.head}`, ...[...loose].map(p => `? ${p}`)].map(l => `${l}\0`).join(''))
    }
    if (args[0] === 'diff' && args.at(-2) === 'HEAD') return answer(r.loose ?? '')
    if (args[0] === 'log' && said.includes('--since')) return answer((r.wrote ?? []).map(p => `${p}\0`).join(''))
    if (args[0] === 'log') return answer(`${r.head}\n${r.subject}\n`)
    if (args[0] === 'rev-list') {
      if (all.some(x => x.gone?.some(asked))) return answer('', 128)
      const bornAt = (id: string) => {
        if (!w.born.has(id)) w.born.set(id, w.clock.now() / 1000 - (r.old?.includes(id) ? 86_400 : 0))
        return w.born.get(id)
      }
      return answer((r.history ?? Array.from({ length: r.ahead ?? 0 }, (_, i) => `x${i} b0`)).map(l => `commit ${l}\n${bornAt(l.split(' ')[0] as string)}\n`).join(''))
    }
    if (args[0] === 'cat-file') return answer('', said.includes(r.head) ? 0 : 1)
    if (args[0] === 'status') return answer(r.isDirty ? ' M src/a.ts\n' : '')
    const marks = () => (r.generated ?? []).map(p => `diff --git a/${p} b/${p}\n--- a/${p}\n+++ b/${p}\n@@ -0,0 +1 @@\n+// @generated\n`).join('')
    const lines = (one: string, other: string, x = r) => (x.since[`${one}..${other}`] ?? x.since[one] ?? []).map(f => (typeof f === 'string' ? [f, 60] : f)).map(([p, n]) => `${n}\t0\t${p}\0`).join('')
    if (args[0] === 'diff-tree') {
      const pairs = (e.init?.stdin ?? '').split('\n').filter(Boolean).map(l => l.split(' '))
      // The commits come by stdin, so the branch is the one that knows them
      return answer(args.includes('--numstat') ? pairs.map(([other = '', one = '']) => `${other}\0` + lines(one, other, all.find(x => x.since[`${one}..${other}`] ?? x.since[one]))).join('') : marks())
    }
    if (args.includes('--name-only')) {
      const named = [...r.diff.map(([p]) => p), ...Object.values(r.since).flat().map(f => (typeof f === 'string' ? f : f[0]))]
      return answer([...new Set(named)].filter(p => !r.asBase?.includes(p)).map(p => `${p}\0`).join(''))
    }
    const between = args[args.length - 3] ?? ''
    if (r.gone?.includes(between)) return answer('', 128)
    if (args.includes('--numstat') && !args.some(a => a.includes('...')))
      return answer(lines(between, args[args.length - 2] ?? ''))
    if (args.includes('--numstat')) return answer(r.diff.map(([p, n]) => `${n}\t0\t${p}\0`).join(''))
    if (args.includes('-U0')) return answer(marks())
    if (args.includes('--full-index')) return r.patch === null ? answer('', 128) : answer(r.patch ?? '')
    throw new Error(`no answer for ${said}`)
  })
  on('fs.exists', (_$, e) => ({ value: w.files.has(slashes(e.path)) }) as never)
  on('fs.stat', (_$, e) => {
    const [mtimeMs] = Object.entries(w.repos).flatMap(([top, r]) => r.untracked?.[slashes(e.path).slice(top.length + 1)] ?? [])
    if (mtimeMs === undefined) throw new Error(`stat ${e.path} failed: ENOENT`)
    return { value: { kind: 'file', size: 1, mtimeMs, isLink: false } } as never
  })
  on('ui.status', (_$, e) => (w.status.push(e.text), { value: undefined }) as never)
  on('session.start', () => ({ cwd: '.' }) as never)
  on('session.end', (_$, e) => {
    if (e.reason === 'clear') {
      written = new Set()
      kept.clear()
    }
    return { sessionId: e.sessionId } as never
  })
  on('session.cwd', () => ({ value: w.cwd }) as never)
  on('session.id', () => ({ value: w.session }) as never)
  on('session.model', () => ({ value: 'claude-opus-5-6' }) as never)
  on('process.hookEnv', () => {
    if (w.attended instanceof Error) throw w.attended
    return { value: w.attended ? { CLAUDE_CODE_SESSION_ATTENDED: w.attended } : {} } as never
  })
  on('env.get', (_$, e) => ({ value: (e as { name: string }).name === 'CLAUDE_CODE_CHILD_SESSION' && w.isChild ? '1' : undefined }) as never)
  on('command.register', (_$, e) => (w.commands.push(e.name), { value: { command: e.name } }) as never)
  on('agent.list', () => ({ value: [...w.agents, ...[...w.live].filter(id => !w.agents.some(a => 'id' in a && a.id === id)).map(id => ({ id, status: 'running' }))] }) as never)
  on('ui.log', (_$, e) => (w.logged.push(JSON.stringify(e)), { value: undefined }) as never)
  on('tool.call', (_$, e) => {
    if (e.tool === 'Bash' || e.tool === 'PowerShell') {
      w.ran.push(e.command)
      w.shell(e.command)
      return w.shellResult as never
    }
    if (e.tool === 'Agent' || e.tool === 'SendMessage') return Promise.resolve(w.starts()).then(() => w.toolResult) as never
    return w.toolResult as never
  })
  on('command.run', () => ({}) as never)
  on('agent.spawn', (_$, e) => {
    const agentId = e.resume?.agentId ?? `a${++w.spawned}`
    w.live.add(agentId)
    w.models.push(e.model)
    return { model: e.model ?? 'claude-opus-5-6', agentId } as never
  })
  on('agent.report', (_$, e) => (w.live.delete(e.agentId), w.reported ?? { text: e.text }) as never)
  on('classic.Stop', () => w.beneath as never)
  on('classic.SessionStart', () => ({}) as never)
  on('prompt.submit', (_$, e) => ({ text: e.text }) as never)
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'You are Claude.', scope: 'shared' }] }) as never)
  return w
}
type World = ReturnType<typeof world>

const start = ($: Engine) => $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
const edit = ($: Engine, path = '/w/x/src/a.ts', agentId?: string) => $.tool.call({ tool: 'Edit', file_path: path, old_string: 'a', new_string: 'b', ...(agentId ? { agentId } : {}) } as never)
const sh = async ($: Engine, command: string, over: object = {}) => (await $.tool.call({ tool: 'Bash', command, ...over } as never)) as { context?: string[]; deny?: string; isError?: true; text?: string }
/** A commit that moves the head of the checkout to `head`. */
const commit = ($: Engine, w: World, head: string, { top = '/w/x', command = 'git commit -m x', over = {} } = {}) => {
  w.shell = () => void ((w.repos[top] as Repo).head = head)
  return sh($, command, over).finally(() => (w.shell = () => {}))
}
const spawn = async ($: Engine, description: string, over: object = {}) =>
  ((await $.agent.spawn({ tool_use_id: 't', prompt: 'Look at it.', description, subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-6', background: true, fork: false, ...over } as never)) as { agentId: string }).agentId
const report = async ($: Engine, agentId: string, text: string, over: object = {}) =>
  ((await $.agent.report({ agentId, subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, status: 'completed', text, ...over } as never)) as { text: string }).text
const stop = async ($: Engine, over: object = {}) => ((await $.classic.Stop({ stop_hook_active: false, last_assistant_message: 'Done.', background_tasks: [], ...over } as never)) as { block?: string }).block

test('after a commit Claude reads the step due, and again only when it is another one', async ($, on) => {
  const w = world(on)
  await start($)
  const first = (await commit($, w, 'c2')).context
  expect(first?.length).toBe(1)
  expect(first?.[0]).toContain('feat/x (100 code lines against origin/dev): no review yet. When the work on it is finished, not before: ')
  expect(first?.[0]).toContain('one agent on Opus reviews feat/x')
  ;(w.repos['/w/x'] as Repo).diff = [['src/a.ts', 120]]
  expect((await commit($, w, 'c3')).context, 'the same step').toBeUndefined()
  ;(w.repos['/w/x'] as Repo).diff = [['src/a.ts', 401]]
  expect((await commit($, w, 'c4')).context?.[0]).toContain('one agent on Sonnet simplifies')
  w.session = 's2'
  expect((await commit($, w, 'c5')).context?.length, 'a new conversation has not read it').toBe(1)
})

test('nothing is said twice: a step in full once, then what is missing, a finished branch once', async ($, on) => {
  const w = world(on)
  await start($)
  await commit($, w, 'c2')
  const text = await stop($)
  expect(text).toContain('next-step: feat/x: no review yet.\nIf the work')
  expect(text, 'the order was read after the commit').not.toContain('one agent')
  w.pr.headRefOid = 'c2'
  expect((await sh($, 'gh pr merge 5')).deny).toMatch(/^next-step: feat\/x: no review yet\.\nPR #5 was not merged\./)
  await edit($, undefined, 'a7')
  expect(await report($, 'a7', 'Built.')).toBe('Built.')
  expect(await report($, await spawn($, 'Review feat/x'), 'One nit. READY')).toContain('every check is done')
  expect(await stop($)).toBeUndefined()
  Object.assign(w.repos['/w/x'] as Repo, { since: { c2: [['src/a.ts', 8]] } })
  expect((await commit($, w, 'c3')).context, 'a small fix').toBeUndefined()
  expect(await stop($)).toBeUndefined()
})

test('a commit that did not happen, one on the base branch and a subagent’s say nothing', async ($, on) => {
  const w = world(on, { '/w/x': repo(), '/w/dev': repo({ branch: 'dev' }) })
  await start($)
  expect((await sh($, 'git commit -m x')).context, 'the head stayed').toBeUndefined()
  expect((await commit($, w, 'd2', { top: '/w/dev', command: 'cd /w/dev && git commit -m x' })).context).toBeUndefined()
  expect((await commit($, w, 'c2', { over: { agentId: 'a9' } })).context, 'a subagent').toBeUndefined()
  expect(await report($, 'a9', 'Built.'), 'its report brings the next step').toContain('Built.\n\nnext-step: feat/x (100 code lines against origin/dev): no review yet. Next: ')
  expect(await report($, 'a9', 'Built.', { parentAgentId: 'a1' }), 'for another subagent').toBe('Built.')
  expect(await report($, 'a8', 'Looked around.'), 'worked on no branch').toBe('Looked around.')
})

test('a commit elsewhere, in a command that failed later', async ($, on) => {
  const w = world(on, { '/w/dev': repo({ branch: 'dev' }), '/w/x': repo() })
  await start($)
  w.shellResult = { isError: true, result: 'tests failed', text: 'tests failed' }
  const r = await commit($, w, 'c2', { command: 'git -C /w/x commit -m x && npm test' })
  expect(r.isError).toBe(true)
  expect(r.context?.[0]).toContain('feat/x (')
})

test('on Windows a commit after `cd /d/…`, the way Git Bash writes a drive', async ($, on) => {
  const w = world(on, { '/w/dev': repo({ branch: 'dev' }), '/w/x': repo() })
  w.cwd = 'D:\\w\\dev'
  await start($)
  expect((await commit($, w, 'c2', { command: 'cd /d/w/x && git commit -m x' })).context?.[0]).toContain('feat/x (')
})

test('a review by an agent: verdict and model decide', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  let id = await spawn($, 'Review feat/x', { model: 'claude-sonnet-5' })
  expect(await report($, id, 'READY'), 'Sonnet on 100 lines').toContain('no review strong enough for that yet')
  id = await spawn($, 'Review feat/x')
  expect(await report($, id, '', { status: 'failed' })).toBe('')
  expect(await stop($), 'a failed run counts for nothing').toContain('no review strong enough for that yet')
  id = await spawn($, 'Review feat/x')
  expect(await report($, id, 'Two bugs. NOT READY')).toContain('the last review said NOT READY. Next: fix')

  const r = w.repos['/w/x'] as Repo
  Object.assign(r, { head: 'c2', since: { c1: ['README.md'] } })
  expect(await stop($), 'text only after NOT READY').toContain(`the last verdict is still NOT READY. Next: the same reviewer (SendMessage to ${id}`)
  await spawn($, 'Look again', { resume: { agentId: id } })
  expect(await report($, id, 'READY'), 'resumed under any description').toContain('every check is done. Next: fix the small findings that are left (no new review')
  Object.assign(r, { head: 'c3', since: { c2: ['src/a.ts', 'from-dev.ts'] } })
  expect(await stop($)).toContain('changed since the last review: files "src/a.ts". Next')
  Object.assign(r, { head: 'c4', since: { c2: ['from-dev.ts', 'README.md'] } })
  expect(await stop($), 'only files of the branch’s own diff').toContain('every check is done')
  Object.assign(r, { head: 'c5', since: { c2: [['src/a.ts', 51]] } })
  expect(await stop($), 'told before, and it can wait for the merge').toBeUndefined()
})

test('the step is not asked for while such a check runs', async ($, on) => {
  world(on)
  await start($)
  await edit($, undefined, 'a7')
  const id = await spawn($, 'Review feat/x')
  expect(await report($, 'a7', 'Built.')).toBe('Built.')
  await report($, id, 'NOT READY', { parentAgentId: 'a1' })
  expect(await report($, 'a7', 'Built.')).toContain('the last review said NOT READY')
})

const DONE = 'every check is done'
const APP = '/w/app/.git'
/** Records of branches that an earlier chat worked on. */
const ours = (...keys: string[]) => Object.fromEntries(keys.map(k => [k, { checks: [], at: T0, isWorkedOn: true }]))
const APP_OURS = ours(`${APP}\nfeat/x`, `${APP}\nfeat/y`)
/** One repository: a checkout of the base branch and two worktrees. */
const app = () => ({
  '/w/app': repo({ branch: 'dev', head: 'd1', git: APP }),
  '/w/x': repo({ git: APP }),
  '/w/y': repo({ branch: 'feat/y', head: 'y1', git: APP }),
})

test('a check belongs to the branch its prompt names, else to the folder it starts in', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  await edit($)
  expect(await report($, await spawn($, 'Review'), 'READY'), 'the only branch worked on, but not named').toBe('READY')
  expect(await report($, await spawn($, 'Review', { prompt: 'Look at feat/x and feat/y.' }), 'READY'), 'two named').toBe('READY')
  expect(await report($, await spawn($, 'Review', { prompt: 'Look at feat/y.' }), 'READY')).toContain(`feat/y (100 code lines against origin/dev): ${DONE}`)
  expect(await report($, await spawn($, 'Review', { cwd: '/w/x/src' }), 'READY')).toContain(`feat/x (100 code lines against origin/dev): ${DONE}`)
  w.cwd = '/w/x'
  expect(await report($, await spawn($, 'Review', { prompt: 'Look at /w/app/src.' }), 'READY'), 'the base branch by its folder').toBe('READY')
  expect(await report($, await spawn($, 'Review'), 'NOT READY'), 'the session’s folder').toContain('feat/x (100 code lines against origin/dev): the last review said NOT READY')
})

test('a pull request by its number is no branch: nothing is recorded for the folder', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  expect(await report($, await spawn($, 'Review', { prompt: 'Review PR 12.' }), 'READY')).toBe('READY')
  await $.tool.call({ tool: 'Skill', skill: 'code-review', args: '12' } as never)
  expect(await stop($)).toContain('no review yet')
  expect(w.cwd).toBe('/w/x')
})

test('a new chat whose first act is the review', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  expect(await stop($)).toBeUndefined()
  const id = await spawn($, 'Review', { prompt: 'Review /w/x, please.' })
  expect(await stop($), 'the branch is watched from then on').toContain('feat/x')
  expect(await report($, id, 'READY')).toContain(DONE)
  Object.assign(w.repos['/w/y'] as Repo, { isAway: true })
  expect(await report($, await spawn($, 'Review', { prompt: 'Review feat/y.' }), 'READY'), 'a branch checked out nowhere').toContain(`feat/y (100 code lines against origin/dev): ${DONE}`)
})

test('a branch of another repository is known by its record', async ($, on) => {
  world(on, { '/w/x': repo(), '/w/y': repo({ branch: 'feat/y', head: 'y1' }), '/w/z': repo({ branch: 'feat/z', head: 'z1' }) }, ours('/w/y/.git\nfeat/y'))
  await start($)
  expect(await report($, await spawn($, 'Review', { prompt: 'Look at feat/y.' }), 'READY')).toContain('feat/y')
})

test('a review by an agent that committed on the branch does not count; one that only edited does', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  let id = await spawn($, 'Review feat/x')
  await commit($, w, 'c2', { over: { agentId: id } })
  expect(await report($, id, 'READY')).toContain('no review yet')
  id = await spawn($, 'Review feat/x')
  await edit($, undefined, id)
  expect(await report($, id, 'READY')).toContain(DONE)
})

test('files that are no code: not counted, but the sensitive ones ask for a review and a re-review', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 40], ['README.md', 1000]] }) })
  await start($)
  expect((await commit($, w, 'c2')).context?.[0]).toMatch(/\(40 code lines .*one agent on Sonnet/)
  const r = w.repos['/w/x'] as Repo
  r.diff = [['src/a.ts', 40], ['.claude/settings.json', 3]]
  expect((await commit($, w, 'c3')).context?.[0]).toMatch(/\(40 code lines .*one agent on Opus .* security included for the files ".claude\/settings.json"/)
  await report($, await spawn($, 'Review feat/x'), 'READY')
  Object.assign(r, { head: 'c4', since: { c3: ['.claude/settings.json'] } })
  expect(await stop($)).toContain('changed since the last review: files ".claude/settings.json"')
})

test('a branch that is only on the remote: nothing is recorded, not for the folder either', async ($, on) => {
  const w = world(on, { ...app(), '/w/gone': repo({ branch: 'feat/remote', head: 'r1', git: APP, isRemote: true }) }, APP_OURS)
  await start($)
  w.cwd = '/w/x'
  expect(await report($, await spawn($, 'Review', { prompt: 'Review PR 12, branch origin/feat/remote.' }), 'READY')).toBe('READY')
  expect(await report($, await spawn($, 'Review', { prompt: 'Read git diff origin/dev..HEAD, origin/HEAD too.' }), 'READY'), 'HEAD is no branch').toContain(DONE)
})

test('a branch that is only reviewed here gets a record, and no more', async ($, on) => {
  const w = world(on, app())
  await start($)
  const prompt = 'Review feat/y.'
  let id = await spawn($, 'Review', { prompt })
  await edit($, '/w/y/src/a.ts', id) // a mutation check of the reviewer's
  expect(await report($, id, 'NOT READY')).toBe('NOT READY')
  expect(await stop($)).toBeUndefined()
  await edit($, '/w/y/src/a.ts')
  expect(await stop($), 'once it is worked on the record counts').toContain('feat/y (100 code lines against origin/dev): the last review said NOT READY')
  await $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  w.session = 's2'
  Object.assign(w.repos['/w/y'] as Repo, { head: 'y2' }) // another reviewer's READY needs a newer commit
  id = await spawn($, 'Review', { prompt })
  expect(await stop($), 'our own branch, in a new chat').toContain('feat/y')
  expect(await report($, id, 'READY')).toContain(DONE)
})

test('the repositories a branch is looked for in: this one, with the base branch left out, whatever another one does', async ($, on) => {
  const w = world(
    on,
    {
      '/w/app': repo({ branch: 'release/1', head: 'd1', git: APP, base: 'origin/release/1' }),
      '/w/x': repo({ git: APP, base: 'origin/release/1' }),
      '/w/broken': repo({ branch: 'feat/b', head: 'b1', isUnreadable: true }),
    },
    ours('/w/broken/.git\nfeat/b'),
  )
  await start($)
  await report($, await spawn($, 'Review', { prompt: 'Review feat/x against release/1.' }), 'READY')
  w.cwd = '/w/broken'
  await edit($)
  expect(await stop($)).toContain(`feat/x (100 code lines against origin/release/1): ${DONE}`)
})

test('a check that never reports silences nothing once it has ended', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($, undefined, 'a7')
  const id = await spawn($, 'Review feat/x')
  for (const status of ['pending', 'running', 'waiting']) {
    w.agents = [{ id, status }]
    expect(await report($, 'a7', 'Built.'), status).toBe('Built.')
  }
  for (const status of ['idle', 'completed', 'failed', 'killed']) {
    w.agents = [{ id, status }]
    w.session = status // a conversation that was not told yet
    expect(await report($, 'a7', 'Built.'), status).toContain('no review yet')
  }
  w.agents = []
  w.live.clear()
  w.session = 's9'
  expect(await report($, 'a7', 'Built.'), 'no longer listed').toContain('no review yet')
})

test('an author’s simplify pass counts, and so does his review of another branch', async ($, on) => {
  const w = world(on, { ...app(), '/w/x': repo({ git: APP, diff: [['src/a.ts', 401]] }) }, APP_OURS)
  await start($)
  const id = await spawn($, 'Simplify', { prompt: 'Simplify feat/x.' })
  await commit($, w, 'c2', { command: 'cd /w/x && git commit -m x', over: { agentId: id } })
  expect(await report($, id, 'Done.')).toContain('no review yet')
  const other = await spawn($, 'Review', { prompt: 'Review feat/y.' })
  await commit($, w, 'c3', { command: 'cd /w/x && git commit -m x', over: { agentId: other } })
  expect(await report($, other, 'READY')).toContain(`feat/y (100 code lines against origin/dev): ${DONE}`)
})

test('the diff is taken from the merge base, and text changed after a review is nothing', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 100], ['README.md', 5]] }) })
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x'), 'READY')
  Object.assign(w.repos['/w/x'] as Repo, { head: 'c2', since: { c1: ['README.md'] } })
  expect(await stop($), 'told with the report').toBeUndefined()
  w.session = 's2'
  expect(await stop($)).toContain(DONE)
  const diffs = w.calls.filter(c => / --numstat | -U0 /.test(c) && !c.includes('--no-renames'))
  expect(diffs.length).toBeGreaterThan(1)
  for (const c of diffs) expect(c).toMatch(/ origin\/dev\.\.\.c[12] --$/)
})

test('a commit empties the folder cache: a script in the same command may switch a checkout', async ($, on) => {
  const w = world(on, app())
  await start($)
  await edit($)
  w.shell = () => void Object.assign(w.repos['/w/x'] as Repo, { branch: 'feat/z', head: 'z1' })
  await sh($, 'cd /w/y && git commit -m x; ./next.sh')
  await edit($)
  expect(await stop($)).toContain('feat/z')
})

test('a skill is about the branch its arguments name, else the folder; in a subagent the checkout it worked in', async ($, on) => {
  const w = world(on, { ...app(), '/w/z': repo({ branch: 'feat/z', head: 'z1', git: APP }) })
  const skill = (over: object) => $.tool.call({ tool: 'Skill', skill: 'code-review', ...over } as never)
  await start($)
  w.cwd = '/w/x'
  w.agents = [{ id: 'a7', model: 'claude-opus-5-6' }, { id: 'a8', model: 'claude-opus-5-6' }]
  for (const [path, agentId] of [['/w/x/a.ts'], ['/w/z/a.ts'], ['/w/y/a.ts', 'a7']] as const) await edit($, path, agentId)
  await skill({ args: 'feat/z' })
  await skill({ agentId: 'a7' })
  await skill({ agentId: 'a8' })
  const text = await stop($)
  expect(text).toContain(`feat/z (100 code lines against origin/dev): ${DONE}`)
  expect(text).toContain(`feat/y (100 code lines against origin/dev): ${DONE}`)
  expect(text, 'a7 worked elsewhere, a8 nowhere').toContain('feat/x (100 code lines against origin/dev): no review yet')
  expect(text?.match(/a fix of logic adds/g)?.length, 'two branches to fix the small findings of').toBe(1)
})

test('two finished branches committed to in one command: the test for a fix is asked for once', async ($, on) => {
  const w = world(on, { ...app(), '/w/x': repo({ git: APP }) })
  await start($)
  for (const [path, name] of [['/w/x/a.ts', 'feat/x'], ['/w/y/a.ts', 'feat/y']] as const) {
    await edit($, path)
    await report($, await spawn($, `Review ${name}`, { prompt: `Review ${name}.` }), 'READY')
  }
  w.session = 's2'
  w.shell = () => ['/w/x', '/w/y'].forEach(top => void ((w.repos[top] as Repo).head += '2'))
  const { context = [] } = await sh($, 'git -C /w/x commit -m x && git -C /w/y commit -m y')
  expect(context.map(note => note.includes('fix the small findings')), 'both are told').toEqual([true, true])
  expect(context.join().match(/a fix of logic adds/g)?.length).toBe(1)
})

test('the simplify skill with no branch named is about the only one worked on; a review skill is not', async ($, on) => {
  const w = world(on, { ...app(), '/w/x': repo({ git: APP, diff: [['src/a.ts', 401]] }), '/w/gone': repo({ branch: 'feat/remote', head: 'r1', git: APP, isRemote: true }) })
  const skill = (name: string, over = {}) => $.tool.call({ tool: 'Skill', skill: name, ...over } as never)
  await start($)
  await edit($)
  await skill('simplify', { agentId: 'a8' })
  await skill('simplify', { args: 'origin/feat/remote' })
  expect(await stop($), 'a subagent’s, or of another branch').toContain('no simplify pass yet')
  await skill('simplify')
  await skill('code-review', { args: '12' })
  expect(await stop($)).toContain('no review yet')
})

test('the simplify skill with no branch named and two worked on is about neither', async ($, on) => {
  const big = { git: APP, diff: [['src/a.ts', 401]] as [string, number][] }
  world(on, { ...app(), '/w/x': repo(big), '/w/y': repo({ branch: 'feat/y', head: 'y1', ...big }) })
  await start($)
  await edit($)
  await edit($, '/w/y/a.ts')
  await $.tool.call({ tool: 'Skill', skill: 'simplify' } as never)
  expect((await stop($))?.match(/no simplify pass yet/g)?.length).toBe(2)
})

test('a weak review does not move the commit a re-review starts from', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  const id = await spawn($, 'Review feat/x')
  await report($, id, 'READY')
  Object.assign(w.repos['/w/x'] as Repo, { head: 'c2', since: { c1: ['src/a.ts'] } })
  expect(await report($, await spawn($, 'Review feat/x', { model: 'claude-haiku-4-5' }), 'READY')).toContain(`Next: the same reviewer (SendMessage to ${id}`)
})

test('after a switch of branches in a checkout the new one is watched', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  w.shell = () => void Object.assign(w.repos['/w/x'] as Repo, { branch: 'feat/z', head: 'z1' })
  await sh($, 'git switch feat/z')
  await edit($)
  expect(await stop($)).toContain('feat/z')
})

test('after /clear the branches of the old conversation are let go', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  await $.session.end({ reason: 'other', sessionId: 's1' } as never)
  expect(await stop($)).toContain('no review yet')
  await $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  w.session = 's2'
  expect(await stop($)).toBeUndefined()
  await edit($)
  expect(await stop($), 'until one is worked on').toContain('no review yet')
})

test('a denied or failed edit watches nothing', async ($, on) => {
  const w = world(on)
  await start($)
  for (const toolResult of [{ deny: 'no' }, { isError: true, result: 'no', text: 'no' }]) {
    w.toolResult = toolResult
    await edit($)
    expect(await stop($)).toBeUndefined()
  }
})

test('a running check of another kind or branch does not silence a report', async ($, on) => {
  world(on, app())
  await start($)
  await edit($, undefined, 'a7')
  await spawn($, 'Simplify feat/x', { prompt: 'On feat/x.' })
  await spawn($, 'Review feat/y', { prompt: 'On feat/y.' })
  expect(await report($, 'a7', 'Built.')).toContain('feat/x (100 code lines against origin/dev): no review yet')
})

test('what other hooks add or take is left alone', async ($, on) => {
  const w = world(on)
  await start($)
  w.shellResult = { result: {}, text: 'ok', context: ['of another hook'] }
  const { context } = await commit($, w, 'c2')
  expect(context?.length).toBe(2)
  expect(context?.[0]).toBe('of another hook')
  const id = await spawn($, 'Review feat/x')
  w.reported = { consumed: 'kept' }
  expect(await $.agent.report({ agentId: id, subagentType: 'x', provider: { plugin: 'engine', tier: 'core' }, status: 'completed', text: 'READY' } as never)).toEqual({ consumed: 'kept' } as never)
})

test('a skill that failed is no check; one in a subagent ran on that agent’s model', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  w.toolResult = { isError: true, result: 'no', text: 'no' }
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  expect(await stop($)).toContain('no review yet')
  w.toolResult = { result: {}, text: 'ok' }
  w.agents = [{ id: 'a9', model: 'claude-haiku-4-5' }]
  await edit($, undefined, 'a9')
  await $.tool.call({ tool: 'Skill', skill: 'code-review', agentId: 'a9' } as never)
  w.session = 's2'
  expect(await stop($)).toContain('no review strong enough for that yet')
})

test('skills and typed commands are records too, and records outlive the conversation', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 401]] }) })
  await start($)
  await edit($)
  expect(await stop($)).toContain('no simplify pass yet')
  await $.tool.call({ tool: 'Skill', skill: 'tools:simplify' } as never)
  expect(await stop($)).toContain('no review yet')
  await $.command.run({ command: 'code-review', args: '' } as never)
  w.session = 's2'
  expect(await stop($), 'a skill has no verdict: done').toContain('every check is done')
})

test('Stop: once for a branch, head and step', async ($, on) => {
  const w = world(on)
  await start($)
  expect(await stop($), 'nothing worked on yet').toBeUndefined()
  await edit($)
  const text = await stop($)
  expect(text).toContain('next-step: feat/x (100 code lines against origin/dev): no review yet. Next: see the change running yourself, then one agent on Opus')
  expect(text).toContain('simply end the turn')
  expect(text?.split('\n').length).toBe(2)
  expect(await stop($)).toBeUndefined()
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  expect(await stop($, { stop_hook_active: true }), 'the same step again in a turn already sent on').toBeUndefined()
  expect(await stop($), 'a new head').toContain('no review yet')
  await report($, await spawn($, 'Review feat/x'), 'NOT READY')
  expect(await stop($, { stop_hook_active: true }), 'a new step in a turn already sent on').toContain('feat/x: the last review said NOT READY.')
})

test('Stop: another branch at the same commit is told too', async ($, on) => {
  world(on, { '/w/x': repo(), '/w/y': repo({ branch: 'feat/y' }) })
  await start($)
  await edit($)
  expect(await stop($)).toContain('feat/x')
  await edit($, '/w/y/b.ts')
  expect(await stop($)).toContain('feat/y')
})

test('Stop: the desktop app, which draws nowhere by surfaces(), is told too', async ($, on) => {
  world(on)
  on('session.surfaces', () => ({ value: [] }) as never)
  await start($)
  await edit($)
  expect(await stop($)).toContain('no review yet')
})

test('Stop is silent when nobody is to be told', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  const r = w.repos['/w/x'] as Repo
  for (const last_assistant_message of ['Shall I go on?', '**Shall I?**', 'Which one (a or b?)\n']) {
    expect(await stop($, { last_assistant_message }), last_assistant_message).toBeUndefined()
  }
  expect(await stop($, { permission_mode: 'plan' })).toBeUndefined()
  for (const type of ['subagent', 'teammate', 'in_process_teammate', 'workflow']) {
    expect(await stop($, { background_tasks: [{ id: '1', type, status: 'running', description: '' }] }), type).toBeUndefined()
  }
  expect(await stop($, { agent_id: 'a1' })).toBeUndefined()
  w.beneath = { preventContinuation: true }
  expect(await stop($)).toBeUndefined()
  w.beneath = {}
  w.attended = '0'
  expect(await stop($), 'a session nobody attends').toBeUndefined()
  w.attended = undefined
  expect(await stop($), 'the engine does not say').toBeUndefined()
  w.attended = new Error('no data folder')
  expect(await stop($), 'the engine cannot be asked').toBeUndefined()
  w.attended = '1'
  r.isDirty = true
  expect(await stop($), 'tree not clean').toBeUndefined()
  r.isDirty = false
  r.subject = 'wip: half of it'
  expect(await stop($)).toBeUndefined()
  r.subject = 'feat: x'
  r.ahead = 0
  expect(await stop($), 'no commits').toBeUndefined()
  r.ahead = 1
  r.branch = 'feat/z'
  expect(await stop($), 'the checkout is on another branch now').toBeUndefined()
  r.branch = 'feat/x'
  w.beneath = { block: 'Tests fail.' }
  expect(await stop($), 'a block from beneath goes first').toBe('Tests fail.')
  w.beneath = {}
  expect(await stop($, { background_tasks: [{ id: '1', type: 'shell', status: 'running', description: '' }] }), 'none of that used it up').toContain('no review yet')
})

const MERGE = 'rtk proxy gh pr merge 5 --merge'
/** The person's command, typed in a terminal or the app unless told otherwise. */
const type = async ($: Engine, args: string, origin: object | undefined = { kind: 'composer' }) => ((await $.command.run({ command: 'next-step', args, origin } as never)) as { text: string }).text

test('a merge is denied as long as a check is missing, each time, and recorded once it went through', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  const first = (await sh($, MERGE)).deny
  expect(first).toContain('no review yet. Next: see the change running yourself')
  expect(first).toContain('PR #5 was not merged')
  for (let n = 0; n < 3; n++) expect((await sh($, MERGE)).deny, 'the order was read').toMatch(/^next-step: feat\/x: no review yet\.\nPR #5 was not merged/)
  expect(w.ran).toEqual([])
  await report($, await spawn($, 'Review feat/x'), 'READY')
  w.shell = () => void (w.pr.state = 'MERGED')
  expect((await sh($, MERGE)).deny).toBeUndefined()
  expect(w.ran).toEqual([MERGE])
  expect(await stop($), 'this head was merged').toBeUndefined()
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  expect(await stop($), 'work after the merge').toContain('no review yet')
})

test('a merge that is only queued is not recorded; one done already is gh’s to answer', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x'), 'READY')
  await sh($, 'gh pr merge 5 --auto')
  expect(w.ran.length).toBe(1)
  ;(w.repos['/w/x'] as Repo).head = w.pr.headRefOid = 'c2'
  ;(w.repos['/w/x'] as Repo).since = { c1: ['src/a.ts'] }
  expect((await sh($, 'gh pr merge 5 --auto')).deny, 'the checks still count, for the head they saw').toContain('changed since the last review')
  w.pr.state = 'MERGED'
  expect((await sh($, 'gh pr merge 5')).deny).toBeUndefined()
})

test('the person lets a merge through by typing the command, at that commit only', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  expect(w.commands).toEqual(['next-step'])
  await sh($, MERGE)
  expect(await type($, 'skip')).toBe('The person lets feat/x be merged as it is at c1, though: no review yet. A new commit ends that.')
  expect(await stop($)).toContain('the person lets it be merged as it is. Next: push, PR and merge')
  expect((await sh($, MERGE)).deny).toBeUndefined()
  expect(await type($, 'skip'), 'typed twice').toBe('feat/x is not held back.')
  ;(w.repos['/w/x'] as Repo).head = w.pr.headRefOid = 'c2'
  expect((await sh($, MERGE)).deny, 'a new commit').toContain('no review yet')
})

test('a merge ends what was let through: later work on the branch is held back', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  await sh($, MERGE)
  await type($, 'skip')
  w.shell = () => void (w.pr.state = 'MERGED')
  await sh($, MERGE)
  w.shell = () => {}
  Object.assign(w.pr, { state: 'OPEN', headRefOid: 'c2' })
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  expect((await sh($, MERGE)).deny).toContain('no review yet')
})

for (const [who, isLet, origin, over] of [
  ['the terminal and the app', true, { kind: 'composer' }, {}],
  ['Remote Control', true, { kind: 'bridge' }, { attended: undefined }],
  ['a `claude -p`', false, { kind: 'sdk' }, {}],
  ['a script that feeds a `claude -p` what looks typed', false, { kind: 'composer' }, { attended: '0' }],
  ['a session of which the engine does not say who attends', false, { kind: 'composer' }, { attended: undefined }],
  ['a terminal that Claude started', false, { kind: 'composer' }, { isChild: true }],
  ['a plugin', false, { kind: 'plugin', name: 'other' }, {}],
  ['a plugin that says it is the person', false, { kind: 'plugin', name: 'other', asUser: true }, {}],
  ['another session', false, { kind: 'peer-send-message' }, {}],
  ['a peer', false, { kind: 'peer' }, {}],
  ['a schedule', false, { kind: 'scheduled-trigger' }, {}],
  ['a helper’s report', false, { kind: 'task-notification' }, {}],
  ['a channel', false, { kind: 'channel', server: 's' }, {}],
  ['a follow-up', false, { kind: 'auto-continuation' }, {}],
  ['nobody knows whom', false, { kind: 'unclassified' }, {}],
  ['a kind of a later engine', false, { kind: 'brand-new' }, {}],
  ['nothing at all', false, undefined, {}],
] as const) {
  test(`the command from ${who} ${isLet ? 'lets the merge through' : 'lets nothing through'}`, async ($, on) => {
    const w = world(on)
    await start($)
    await edit($)
    await sh($, MERGE)
    Object.assign(w, over)
    const said = ((await $.command.run({ command: 'next-step', args: 'skip', origin } as never)) as { text: string }).text
    expect(said).toContain(isLet ? 'The person lets feat/x be merged' : 'Nothing was let through')
    if (origin && !isLet) expect(said).toContain(`"${origin.kind}"`)
    const set = ((await $.command.run({ command: 'next-step', args: 'tests npm test', origin } as never)) as { text: string }).text
    expect(set).toContain(isLet ? '`npm test` runs in the root' : 'Nothing was changed')
    expect(await type($, 'tests')).toContain(isLet ? '`npm test` runs in the root' : 'No tests are set')
    expect((await sh($, MERGE)).deny === undefined).toBe(isLet)
  })
}

test('a merge from a folder and a chat that never touched the repository is held back too, by --repo or by its link', async ($, on) => {
  const others = Array.from({ length: 200 }, (_, i) => `/w/r${i % 20}/.git\nfeat/${i}`)
  const w = world(on, app(), { ...APP_OURS, ...ours(...others) })
  w.cwd = '/elsewhere'
  await start($)
  for (const command of ['gh pr merge 5 --repo o/b --merge', 'gh pr merge https://example.com/o/b/pull/5 --merge']) {
    w.calls.length = 0
    expect((await sh($, command)).deny, command).toContain('no review yet')
    expect(w.calls.length, 'the other records cost nothing').toBeLessThan(11)
  }
  await sh($, 'gh pr merge 5')
  expect(w.ran, 'gh cannot tell which one either').toEqual(['gh pr merge 5'])
  expect(await type($, 'skip')).toContain('The person lets feat/x be merged as it is at c1,')
  expect((await sh($, 'gh pr merge 5 --repo o/b')).deny).toBeUndefined()
})

test('after a merge by its link the link is asked again: the number alone is another pull request here', async ($, on) => {
  const w = world(on, app(), { ...APP_OURS })
  const link = 'https://example.com/o/b/pull/5'
  w.prs['5'] = { number: 5, headRefName: 'feat/other', headRefOid: 'z9', state: 'MERGED' }
  w.prs[link] = w.pr
  await start($)
  await report($, await spawn($, 'Review feat/x', { prompt: 'feat/x' }), 'READY')
  expect((await sh($, `gh pr merge ${link} --merge`)).context, 'only queued').toBeUndefined()
  w.shell = () => void (w.pr.state = 'MERGED')
  expect((await sh($, `gh pr merge ${link} --merge`)).context?.[0]).toContain('PR #5 is merged')
})

test('a record of feat/x is none of x', async ($, on) => {
  const w = world(on, { '/w/x': repo({ branch: 'x', git: APP }) }, ours(`${APP}\nfeat/x`))
  w.pr.headRefName = 'x'
  await start($)
  expect((await sh($, 'gh pr merge 5 --repo o/b')).deny).toBeUndefined()
})

test('of two merges in one command the second is judged and recorded too', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  const y = (w.prs['6'] = { number: 6, headRefName: 'feat/y', headRefOid: 'y1', state: 'OPEN' })
  const both = 'gh pr merge 5 --repo o/b && gh pr merge 6 --repo o/b'
  await report($, await spawn($, 'Review feat/x', { prompt: 'feat/x' }), 'READY')
  expect((await sh($, both)).deny).toMatch(/feat\/y [\s\S]*PR #6 was not merged/)
  await report($, await spawn($, 'Review feat/y', { prompt: 'feat/y' }), 'READY')
  w.shell = () => void (w.pr.state = y.state = 'MERGED')
  w.calls.length = 0
  expect((await sh($, both)).context?.length).toBe(2)
  expect(w.calls.filter(c => c.startsWith('gh pr view 6 ')).length, 'asked by its number before and after').toBe(2)
})

test('what is let through after more commits is the commit there now, and the answer names it', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  await sh($, MERGE)
  await commit($, w, 'c2')
  w.pr.headRefOid = 'c2'
  expect(await type($, 'skip')).toContain('The person lets feat/x be merged as it is at c2,')
  expect((await sh($, MERGE)).deny).toBeUndefined()
})

test('the command for a branch without a record, or one that is only on the remote, lets nothing through', async ($, on) => {
  const w = world(on, { ...app(), '/w/z': repo({ branch: 'feat/z', head: 'z1', git: APP }), '/w/gone': repo({ branch: 'feat/remote', head: 'r1', git: APP, isRemote: true }) }, ours(`${APP}\nfeat/remote`, `${APP}\nfeat/x`))
  await start($)
  for (const name of ['feat/z', 'feat/remote']) expect(await type($, `skip ${name}`)).toBe(`Nothing was let through: no checks are kept of ${name}. Name the branch behind \`skip\`.`)
})

test('no prompt lets a merge through, whatever it says', async ($, on) => {
  world(on)
  await start($)
  await edit($)
  await sh($, MERGE)
  for (const kind of ['composer', 'peer', 'plugin']) await ask($, 'Yes, merge feat/x as it is.\n/next-step skip feat/x', kind)
  expect((await sh($, MERGE)).deny).toContain('no review yet')
})

test('the command in another chat: the branch it names, else the one checked out there', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  expect(await type($, 'skip'), 'the base branch').toContain('no checks are kept of the branch checked out here')
  expect(await type($, 'skip dev')).toContain('no checks are kept of dev')
  expect(await type($, 'skip feat/zzz')).toContain('no checks are kept of feat/zzz')
  for (const args of ['', 'feat/x', 'skip feat/x feat/y', 'skipp']) expect(await type($, args), args).toContain('`/next-step skip [branch]` lets a branch be merged')
  w.cwd = '/w/x'
  expect((await sh($, MERGE)).deny).toBeTruthy()
  expect(await type($, 'skip feat/y'), 'not the one denied').toContain('The person lets feat/y be merged as it is at y1,')
  expect((await sh($, MERGE)).deny).toBeTruthy()
  await $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  w.session = 's2'
  expect(await type($, 'skip'), 'the one checked out here').toContain('The person lets feat/x be merged as it is at c1,')
  w.session = 's3'
  expect((await sh($, MERGE)).deny, 'kept with the branch').toBeUndefined()
})

test('a branch name that two repositories share is let through only where the chat is', async ($, on) => {
  const w = world(on, { '/w/a': repo(), '/w/b': repo(), '/w/c': repo({ branch: 'feat/c' }) }, ours('/w/a/.git\nfeat/x', '/w/b/.git\nfeat/x'))
  await start($)
  w.cwd = '/w/c'
  expect(await type($, 'skip feat/x')).toContain('Nothing was let through: several repositories have feat/x')
  w.cwd = '/w/b'
  expect(await type($, 'skip feat/x')).toContain('The person lets feat/x be merged')
  expect((await sh($, MERGE)).deny).toBeUndefined()
  w.cwd = '/w/a'
  expect((await sh($, MERGE)).deny).toContain('no review yet')
})

test('what is let through is the commit of the pull request that was denied, not the local one', async ($, on) => {
  const w = world(on, { '/w/x': repo({ head: 'c2', commits: { c1: {} } }) })
  await start($)
  await edit($)
  await sh($, MERGE)
  expect(await type($, 'skip')).toContain('at c1,')
  expect((await sh($, MERGE)).deny).toBeUndefined()
  w.pr.headRefOid = 'c2'
  expect((await sh($, MERGE)).deny).toContain('no review yet')
})

test('when the record cannot be read the merge goes through; when it cannot be written the command says so', async ($, on) => {
  let isRead = true
  on('store.get', { key: '/w/x/.git\nfeat/x' }, (_$, e, next) => {
    if (!isRead) throw new Error('no store')
    return next(e)
  })
  let isWritten = true
  on('store.set', { key: '/w/x/.git\nfeat/x' }, (_$, e, next) => (isWritten ? next(e) : ({ value: { isSet: false, version: 1 } } as never)))
  world(on)
  await start($)
  await edit($)
  expect((await sh($, MERGE)).deny).toBeTruthy()
  isWritten = false
  expect(await type($, 'skip')).toBe('That failed, and nothing was let through.')
  expect((await sh($, MERGE)).deny).toBeTruthy()
  isRead = false
  expect((await sh($, MERGE)).deny).toBeUndefined()
})

test('a record of version 0.2.1 still loads, its pass counted from where it began', async ($, on) => {
  const checks = [{ kind: 'simplify', agent: 's1', model: 'claude-sonnet-5', commit: 'c0' }, { kind: 'review', agent: 'r1', model: 'claude-opus-5-6', commit: 'c1', verdict: 'READY' }]
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 900]], since: { c0: [['src/a.ts', 200]] } }) }, { '/w/x/.git\nfeat/x': { checks, at: T0, isWorkedOn: true } })
  await start($)
  expect((await sh($, MERGE)).deny).toBeUndefined()
  ;(w.repos['/w/x'] as Repo).since = { c0: [['src/a.ts', 201]] }
  expect((await sh($, MERGE)).deny).toContain('201 code lines are new since the last simplify pass')
})

test('two reviewers at the same time: the READY of one does not lift what the other refused, a later look does', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  const [first, second] = [await spawn($, 'Review feat/x'), await spawn($, 'Review feat/x')]
  await w.clock.advance(60_000)
  expect(await report($, first, 'NOT READY')).toBe('NOT READY')
  await w.clock.advance(60_000)
  expect(await report($, second, 'READY')).toContain('a review said NOT READY, and a READY that began before that does not lift it')
  expect((await sh($, MERGE)).deny).toContain(`SendMessage to ${first}`)
  await report($, second, 'READY')
  expect((await sh($, MERGE)).deny, 'its next word, though nobody asked it').toContain(`SendMessage to ${first}`)
  expect(await report($, first, 'READY'), 'the one that refused may say so itself').toContain(DONE)
  await report($, first, 'NOT READY')
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  await spawn($, 'Look again', { resume: { agentId: second } })
  await w.clock.advance(60_000)
  expect(await report($, second, 'READY'), 'the other one, asked again after the fix').toContain(DONE)
})

test('a reviewing session that was asked before a refusal was reported does not lift it', async ($, on) => {
  const bad = { kind: 'review', agent: 'r1', model: 'claude-opus-5-6', commit: 'c1', verdict: 'NOT READY', begun: T0 - 60_000, done: T0 + 60_000 }
  const w = world(on, app(), { ...APP_OURS, [`${APP}\nfeat/x`]: { checks: [bad], at: T0, isWorkedOn: true } })
  await start($)
  await begin($, 'Review feat/x')
  await sh($, 'git diff origin/dev...feat/x')
  await w.clock.advance(120_000)
  await stop($, { last_assistant_message: 'READY' })
  expect(await other($, w)).toContain('a READY that began before that does not lift it')
  w.session = 's1'
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  await checksOf($, w, 'READY')
  expect(await other($, w)).toContain(DONE_X)
})

test('a reviewer that has committed on the branch is not named as the one to ask again', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  const id = await spawn($, 'Review feat/x')
  expect(await report($, id, 'NOT READY')).toContain('fix what the review found')
  ;(w.repos['/w/x'] as Repo).since = { c1: ['src/a.ts'] }
  await commit($, w, 'c2', { over: { agentId: id } })
  w.pr.headRefOid = 'c2'
  const { deny } = await sh($, MERGE)
  expect(deny).toContain('Next: a reviewer on Opus ("review" first')
  expect(deny).toContain('Have a reviewer on Opus (')
  expect(deny).not.toContain(id)
})

test('a check that was not recorded is once the same agent is asked again with the branch in the message', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  const again = (id: string) => spawn($, 'Review it', { prompt: 'Look at feat/x once more.', resume: { agentId: id } })
  // Its first prompt named no branch
  const id = await spawn($, 'Review it')
  expect(await report($, id, 'READY')).toBe('READY')
  await again(id)
  expect(await report($, id, 'All fine.'), 'and it gave no verdict').toContain(DONE)
  Object.assign(w.repos['/w/x'] as Repo, { diff: [['src/login.ts', 9]] })
  expect(await stop($)).toContain('the review gave no verdict')
  await again(id)
  expect(await report($, id, 'READY')).toContain(DONE)
  // One of before a reload, which the mod does not know: the engine names it by its first description
  await again('a77')
  expect(await report($, 'a77', 'NOT READY')).toContain('the last review said NOT READY')
})

/** A chat with work in two repositories, whose reviewer refused feat/x and is woken again after the fix. The chat's folder is the other checkout. */
const woken = async ($: Engine, on: On, z: Repo = repo({ branch: 'feat/z', head: 'z1' })) => {
  // A look at the commit of the other branch would not be one at this head
  z.since = { ...z.since, c2: ['src/a.ts'] }
  const w = world(on, { '/w/z': z, '/w/x': repo() })
  w.prs = { 6: { number: 6, headRefName: 'feat/z', headRefOid: 'z1', state: 'OPEN' } }
  await start($)
  for (const top of ['/w/x', '/w/z']) await edit($, `${top}/src/a.ts`)
  const id = await spawn($, 'Review feat/x', { prompt: 'Review feat/x in /w/x.' })
  await report($, id, 'NOT READY')
  ;(w.repos['/w/x'] as Repo).head = w.pr.headRefOid = 'c2'
  const wake = async (prompt: string) => (await spawn($, 'Review feat/x', { prompt, resume: { agentId: id } }), report($, id, 'READY'))
  const denied = async (pr: 5 | 6) => (await sh($, `gh pr merge ${pr}`)).deny
  return { id, wake, denied }
}

test('a reviewer that is woken for another branch by its name is recorded there, and what it refused before stays refused', async ($, on) => {
  const { id, wake, denied } = await woken($, on)
  expect(await wake('The fix of feat/z is in, look at it.')).toContain(`feat/z (100 code lines against origin/dev): ${DONE}`)
  expect(await denied(6)).toBeUndefined()
  const deny = await denied(5)
  expect(deny).toContain('the last verdict is still NOT READY')
  expect(deny, 'as it looks at the other one now').toContain(`the same reviewer (SendMessage to ${id} with feat/x in the message, or if`)
  expect(await wake('Now feat/x again.')).toContain(`feat/x (100 code lines against origin/dev): ${DONE}`)
})

test('a reviewer that is woken without the name of a branch goes on with its own, not with the one of the folder', async ($, on) => {
  const { wake, denied } = await woken($, on)
  expect(await wake('It is fixed, look again. The notes are in /w/z, the pull request is PR 6.')).toContain(`feat/x (100 code lines against origin/dev): ${DONE}`)
  expect(await denied(5)).toBeUndefined()
  expect(await denied(6)).toContain('no review yet')
})

test('a reviewer that is woken for several branches is recorded for none, until a message names one', async ($, on) => {
  const { wake, denied } = await woken($, on)
  for (const prompt of ['feat/x and feat/z are both fixed.', 'And the verdict?']) expect(await wake(prompt), prompt).toBe('READY')
  expect(await denied(5)).toContain('the last verdict is still NOT READY')
  expect(await denied(6)).toContain('no review yet')
  expect(await wake('Only feat/x, please.')).toContain(`feat/x (100 code lines against origin/dev): ${DONE}`)
})

test('a reviewer that is woken for a long-lived branch by its name alone is recorded for what is new there', async ($, on) => {
  const { wake, denied } = await woken($, on, longOne({ branch: 'feat/z', head: 'z1', diff: [['src/old.ts', 5001]] }))
  await report($, await spawn($, 'Simplify', { prompt: '`git diff origin/dev...feat/z`' }), 'Done.')
  await wake('Now feat/z.')
  expect(await denied(6)).toContain('no review of all of it yet')
  await wake('All of it, `origin/dev...feat/z`.')
  expect(await denied(6)).toBeUndefined()
})

test('a review that names several branches is said to count for none when it starts, once, beside the call', async ($, on) => {
  const w = world(on, { ...app(), '/w/r': repo({ branch: 'feat/r', git: APP, isRemote: true }) }, APP_OURS)
  await start($)
  const launch = async (description: string, prompt: string, over: { resume?: object; parentAgentId?: string } = {}) => {
    w.starts = () => spawn($, description, { prompt, ...over })
    const call = over.resume ? { tool: 'SendMessage', to: 'a2', message: prompt } : { tool: 'Agent', description, prompt, subagent_type: 'general-purpose' }
    return ((await $.tool.call({ ...call, ...(over.parentAgentId ? { agentId: over.parentAgentId } : {}) } as never)) as { context?: string[] }).context
  }
  expect(await launch('Review both', 'Review feat/x and feat/y.')).toEqual([
    'next-step: the review by a1 names several branches ("feat/x", "feat/y") and will be recorded for none of them. What counts is one reviewer for each branch, with "review" first in its description and the branch in its prompt.',
  ])
  for (const [description, prompt] of [
    ['Review it', 'Review feat/x.'],
    ['Review it', 'Review `git diff origin/dev...feat/x`, it goes into dev, then main.'],
    ['Review it', 'Review feat/x in /w/x, which was made from feat/y.'],
    ['Review it', 'Review feat/r, which is only on the remote.'],
    ['Review it', 'Review the plan.'],
    ['Build it', 'Build on feat/x what feat/y has.'],
  ] as const) expect(await launch(description, prompt), prompt).toBeUndefined()
  expect(await launch('Review it', 'feat/x and feat/y are fixed.', { resume: { agentId: 'a2' } }), 'woken').toEqual([expect.stringContaining('the review by a2 names several branches')])
  expect((await launch('Review both', 'Review feat/x and feat/y.', { parentAgentId: 'a9' }))?.length, 'started by a subagent, which reads it').toBe(1)
  await begin($, 'Review feat/x')
  expect(await launch('Review both', 'Review feat/x and feat/y.'), 'a helper of a session that is a check itself').toBeUndefined()
})

/** The branch's own diff of one file: the blob it starts from, the line and what it adds there. */
const patch = (from: string, line: number, added: string, path = 'src/login.ts') =>
  `diff --git a/${path} b/${path}\nindex ${from}..9f 100644\n--- a/${path}\n+++ b/${path}\n@@ -${line},2 +${line},3 @@ f()\n x\n+${added}\n y\n`

for (const [why, patches, isDenied] of [
  ['only the base changed the files', [patch('b2', 90, 'check()'), patch('b2', 5, 'go()', 'src/a.ts')], false],
  ['the branch changed one as well', [patch('b2', 90, 'skip()'), patch('b2', 5, 'go()', 'src/a.ts')], true],
  ['git cannot say', undefined, true],
] as const) {
  test(`after a merge of the base or a rebase: ${why}`, async ($, on) => {
    const diff: [string, number][] = [['src/login.ts', 100], ['src/a.ts', 350]]
    const w = world(on, { '/w/x': repo({ diff, patch: patch('a1', 10, 'check()') + patch('a1', 5, 'go()', 'src/a.ts') }) })
    const r = w.repos['/w/x'] as Repo
    await start($)
    await edit($)
    await report($, await spawn($, 'Simplify feat/x'), 'Done.')
    await report($, await spawn($, 'Review feat/x'), 'READY')
    Object.assign(r, { commits: { c1: { patch: r.patch } }, head: (w.pr.headRefOid = 'c2'), patch: patches?.join('') ?? null, since: { c1: [['src/login.ts', 40], ['src/a.ts', 300]] } })
    w.calls.length = 0
    const { deny } = await sh($, MERGE)
    expect(!!deny).toBe(isDenied)
    expect(w.calls.filter(c => c.includes('--full-index')).length, 'once for each commit').toBe(2)
  })
}

for (const [why, history, full] of [
  ['the base was not merged since', ['c2 c1', 'c1 b0'], 0],
  ['the base was merged', ['c2 c1 b1', 'c1 b0'], 2],
  ['the base came in with a branch listed after the reviewed commit', ['c2 c1 d1', 'c1 b0', 'd1 b1'], 2],
  ['the reviewed commit is no longer on the branch', ['c2 b0'], 2],
] as const) {
  test(`the branch's own diffs are read only when they can matter: ${why}`, async ($, on) => {
    const w = world(on)
    const r = w.repos['/w/x'] as Repo
    await start($)
    await edit($)
    await report($, await spawn($, 'Review feat/x'), 'READY')
    Object.assign(r, { commits: { c1: {} }, head: (w.pr.headRefOid = 'c2'), history, since: { c1: [['src/a.ts', 51]] } })
    w.calls.length = 0
    expect((await sh($, MERGE)).deny).toContain('changed since the last review: files "src/a.ts"')
    expect(w.calls.filter(c => c.includes('--full-index')).length).toBe(full)
  })
}

test('new work that rewrites what a fix wrote is new all the same', async ($, on) => {
  const checks = [
    { kind: 'simplify', agent: 's1', model: 'claude-sonnet-5', commit: 'p1' },
    { kind: 'review', agent: 'r1', model: 'claude-opus-5-6', commit: 'c1', verdict: 'NOT READY' },
    { kind: 'review', agent: 'r1', model: 'claude-opus-5-6', commit: 'c2', verdict: 'READY' },
  ]
  // 250 lines of a fix, then the same ones again: 250 between the pass and the head
  const since = { p1: [['src/a.ts', 250]], 'p1..c1': [['src/a.ts', 10]], 'c1..c2': [['src/a.ts', 250]], c2: [['src/a.ts', 250]] } as Repo['since']
  world(on, { '/w/x': repo({ head: 'c3', diff: [['src/a.ts', 900]], since }) }, { '/w/x/.git\nfeat/x': { checks, at: T0, isWorkedOn: true } })
  await start($)
  await edit($)
  expect(await stop($)).toContain('260 code lines are new since the last simplify pass')
})

test('a pass ends where its own commits do: 500 lines that it rewrote ask for no other one', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 900]] }) })
  const r = w.repos['/w/x'] as Repo
  await start($)
  await edit($)
  const id = await spawn($, 'Simplify feat/x')
  await commit($, w, 'c2', { over: { agentId: id } })
  await commit($, w, 'c3', { over: { agentId: id } })
  // Another one's commit before the report is not what the pass has seen
  r.since = { c1: [['src/a.ts', 750]], c2: [['src/a.ts', 500]], c3: [['src/a.ts', 201]] }
  await commit($, w, 'c4', { over: { agentId: 'a9' } })
  expect(await report($, id, 'Simpler.')).toContain('201 code lines are new since the last simplify pass')
  r.since = { c1: [['src/a.ts', 750]], c3: [['src/a.ts', 200]] }
  expect(await report($, await spawn($, 'Review feat/x'), 'READY')).toContain(DONE)
  // Resumed with nothing to change, it ends where it began
  Object.assign(r, { head: 'c5', since: { c3: [['src/a.ts', 900]], c4: [['src/a.ts', 40]], c5: [] } })
  await spawn($, 'Once more', { resume: { agentId: id } })
  w.session = 's2'
  expect(await report($, id, 'Nothing left.')).toContain(DONE)
})

test('a pass whose commit is gone after a rebase stands, and the rest is still told', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 900]] }) })
  await start($)
  await edit($)
  await report($, await spawn($, 'Simplify feat/x'), 'Done.')
  Object.assign(w.repos['/w/x'] as Repo, { head: (w.pr.headRefOid = 'c2'), gone: ['c1'] })
  expect(await stop($)).toContain('no review yet')
  expect((await sh($, MERGE)).deny).toContain('no review yet')
})

test('fixes after a NOT READY ask for no other pass', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 900]] }) })
  const r = w.repos['/w/x'] as Repo
  await start($)
  await edit($)
  await report($, await spawn($, 'Simplify feat/x'), 'Done.')
  const id = await spawn($, 'Review feat/x')
  await report($, id, 'NOT READY')
  r.since = { c1: [['src/a.ts', 250]] }
  expect((await commit($, w, 'c2')).context?.[0]).toContain('the last verdict is still NOT READY')
  await spawn($, 'Look again', { resume: { agentId: id } })
  expect(await report($, id, 'READY')).toContain(DONE)
  Object.assign(r, { since: { c1: [['src/a.ts', 451]], 'c1..c2': [['src/a.ts', 250]], c2: [['src/a.ts', 201]] } })
  expect((await commit($, w, 'c3')).context?.[0], 'new work after them does').toContain('201 code lines are new since the last simplify pass')
})

test('a session of its own that simplifies ends at its own commits', async ($, on) => {
  const w = world(on, { ...app(), '/w/x': repo({ git: APP, was: 'c1', diff: [['src/a.ts', 900]] }) }, APP_OURS)
  await start($)
  await begin($, 'Simplify feat/x')
  await commit($, w, 'c2', { command: 'cd /w/x && git commit -m x' })
  ;(w.repos['/w/x'] as Repo).since = { c1: [['src/a.ts', 500]] }
  await stop($, { last_assistant_message: 'feat/x is simpler now.' })
  expect(await other($, w)).toContain('no review yet')
})

test('a piece of work over 400 lines: due before going on, though the same step was told as one for later', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 300]] }) })
  const r = w.repos['/w/x'] as Repo
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x'), 'READY')
  const at = async (head: string, lines: number) => {
    r.since = { c1: [['src/a.ts', lines]] }
    return (await commit($, w, head)).context?.[0]
  }
  expect(await at('c2', 60)).toContain('When the work on it is finished, not before: the same reviewer')
  expect(await stop($), 'once at the end of a turn').toBe('next-step: feat/x: changed since the last review: files "src/a.ts".\nIf the work on the branch is not finished, or your instructions give the checks to someone else, simply end the turn.')
  expect(await at('c3', 120)).toBeUndefined()
  expect(await stop($), 'not at every new commit').toBeUndefined()
  expect(await at('c4', 401)).toContain('Before you go on: the same reviewer')
  expect(await stop($)).toBe('next-step: feat/x: changed since the last review: files "src/a.ts".\nIf your instructions give the checks to someone else, simply end the turn.')
  expect(await at('c5', 450)).toBeUndefined()
  expect(await stop($), 'pressing at every head').toContain('changed since the last review')
})

test('at the end of a turn sent on already, a step that has become pressing is told', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 300]] }) })
  await start($)
  await edit($)
  await stop($)
  ;(w.repos['/w/x'] as Repo).diff = [['src/a.ts', 401]]
  await report($, await spawn($, 'Simplify feat/x'), 'Done.')
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  expect(await stop($, { stop_hook_active: true })).toContain('no review yet')
})

for (const [why, said, since] of [
  ['nothing', undefined, 0],
  ['a READY', 'READY', 0],
  ['a READY and 50 lines', 'READY', 50],
  ['a READY and 51 lines', 'READY', 51],
  ['a NOT READY', 'NOT READY', 0],
  ['a NOT READY and a fix', 'NOT READY', 5],
] as const) {
  test(`a chat that reads the branch is done can merge it, any other cannot: ${why}`, async ($, on) => {
    const w = world(on)
    await start($)
    await edit($)
    if (said) await report($, await spawn($, 'Review feat/x'), said)
    if (since) Object.assign(w.repos['/w/x'] as Repo, { head: (w.pr.headRefOid = 'c2'), since: { c1: [['src/a.ts', since]] } })
    w.session = 's2'
    const isDone = (await stop($))?.includes(DONE)
    expect((await sh($, MERGE)).deny === undefined).toBe(isDone === true)
  })
}

test('the head of the PR is judged, not the local one', async ($, on) => {
  const w = world(on, { '/w/x': repo({ commits: { c1: {} } }) })
  await start($)
  await report($, await spawn($, 'Review feat/x'), 'READY')
  Object.assign(w.repos['/w/x'] as Repo, { head: 'c2', since: { c1: ['src/a.ts'] } })
  await sh($, 'gh pr merge 5')
  expect(w.ran).toEqual(['gh pr merge 5'])
})

test('the checks of merged work do not count for later work on the branch', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x'), 'READY')
  w.shell = () => void (w.pr.state = 'MERGED')
  await sh($, 'gh pr merge 5')
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  expect(await stop($)).toContain('no review yet')
})

test('a subagent’s merge is denied too; a branch with all checks done merges at once', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  expect((await sh($, 'gh pr merge 5', { agentId: 'a3' })).deny).toContain('no review yet')
  ;(w.repos['/w/x'] as Repo).head = w.pr.headRefOid = 'c2'
  await report($, await spawn($, 'Review feat/x'), 'READY')
  await sh($, 'gh pr merge 5')
  expect(w.ran).toEqual(['gh pr merge 5'])
})

test('merges of a branch or a commit unknown here go through', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  w.pr.headRefName = 'feat/other'
  await sh($, 'gh pr merge 6')
  Object.assign(w.pr, { headRefName: 'feat/x', headRefOid: 'ffff' })
  await sh($, 'gh pr merge 7 --repo o/other')
  expect(w.ran).toEqual(['gh pr merge 6', 'gh pr merge 7 --repo o/other'])
})

test('when git and gh fail, nothing is held up', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  const id = await spawn($, 'Review feat/x')
  w.isBroken = true
  expect(await stop($)).toBeUndefined()
  expect((await sh($, 'gh pr merge 5')).text).toBe('ok')
  expect((await commit($, w, 'c2')).context).toBeUndefined()
  expect(await report($, id, 'NOT READY')).toBe('NOT READY')
  expect(await spawn($, 'Review again')).toBe('a2')
})

test('other commands ask git nothing', async ($, on) => {
  const w = world(on)
  await start($)
  await sh($, 'git status && git merge dev && echo commit')
  expect(w.calls).toEqual([])
})

for (const [days, said] of [[29, 'every check is done'], [31, 'no review yet']] as const) {
  test(`a record untouched for ${days} days: ${said}`, async ($, on) => {
    const checks = [{ kind: 'review', agent: 'r1', model: 'claude-opus-5-6', commit: 'c1', verdict: 'READY' }]
    world(on, undefined, { '/w/x/.git\nfeat/x': { checks, at: T0 - days * DAY } })
    await start($)
    await edit($)
    expect(await stop($)).toContain(said)
  })
}

test('after a merge Claude is told once to check it where it is used', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x'), 'READY')
  expect((await sh($, 'gh pr merge 5 --auto')).context, 'only queued').toBeUndefined()
  w.pr.state = 'MERGED'
  const { context } = await sh($, 'gh pr merge 5')
  expect(context?.length).toBe(1)
  expect(context?.[0]).toBe('next-step: PR #5 is merged. Get it to where it is really used (pull, install or deploy) and check there that it works, before you call it done.')
  expect((await sh($, 'gh pr merge 5')).context, 'once').toBeUndefined()
  expect(await stop($)).toBeUndefined()
})

test('the system prompt gets one section on models, last, and none for a chat on Haiku', async ($, on) => {
  world(on)
  await start($)
  const ids = async (model: string) => (await $.prompt.compose({ model, promptModel: model, surfaces: [], tools: [], outputStyle: null, traits: [] } as never)).sections.map(s => `${s.id} ${s.scope}`)
  expect(await ids('claude-opus-5-6')).toEqual(['intro shared', 'next-step:models session'])
  expect(await ids('claude-haiku-5-5')).toEqual(['intro shared'])
})

test('a subagent with no model gets Opus only below a chat on a dearer family', async ($, on) => {
  const w = world(on)
  await start($)
  const dear = { parentModel: 'claude-fable-5-2' }
  for (const over of [dear, { ...dear, subagentType: 'claude' }]) await spawn($, 'Build it', over)
  expect(w.models).toEqual(['opus', 'opus'])
  w.models.length = 0
  for (const over of [
    { ...dear, model: 'haiku' },
    { ...dear, fork: true },
    { ...dear, resume: { agentId: 'a1' } },
    { ...dear, subagentType: 'Explore' },
    { ...dear, provider: { plugin: 'other', tier: 'user' } },
    { parentModel: 'claude-opus-5-6' },
    { parentModel: 'claude-sonnet-5-6' },
    { parentModel: 'claude-haiku-5-5' },
  ])
    await spawn($, 'Build it', over)
  expect(w.models).toEqual(['haiku', ...Array(7).fill(undefined)])
})

/** This process is a session of its own, started with `claude -n`. */
const begin = async ($: Engine, session_title?: string, source = 'startup') => {
  await $.classic.SessionStart({ source, session_title } as never)
  await ask($, 'Go on.')
}
const ask = ($: Engine, text: string, kind = 'composer') => $.prompt.submit({ text, wait: false, origin: { kind } } as never)
/** What another chat on feat/x is told at the end of its turn. */
const other = async ($: Engine, w: World) => {
  await begin($, undefined, 'resume')
  w.session = `other${w.calls.length}`
  w.attended = '1'
  w.cwd = '/w/x'
  await edit($)
  return stop($)
}
const checksOf = async ($: Engine, w: World, said: string) => {
  await begin($, 'Review feat/x')
  await ask($, 'Go on.')
  await sh($, 'git diff origin/dev...feat/x')
  return stop($, { last_assistant_message: said })
}

test('a review by a session of its own is recorded, from the main checkout and headless too', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  w.attended = '0'
  await start($)
  expect(await checksOf($, w, '**Verdict: READY** on feat/x. Shall I fix the nit?'), 'the reviewer is asked for nothing').toBeUndefined()
  expect(await other($, w)).toContain(`feat/x (100 code lines against origin/dev): ${DONE}`)
})

const DONE_X = `feat/x (100 code lines against origin/dev): ${DONE}`
const DONE_Y = `feat/y (100 code lines against origin/dev): ${DONE}`
const looks: [why: string, name: string, prompts: string[], commands: string[], said: string, done: string[]][] = [
  ['named by its name, though the report mentions another', 'Review feat/x', ['Do it.'], ['git diff origin/dev...feat/x'], 'The helper is on feat/y too, merge that first.\nREADY', [DONE_X]],
  ['named by its prompt, though a command shows another', 'Review it', ['Review feat/x.'], ['git log feat/y'], 'READY', [DONE_X]],
  ['a brief in the checkout of another branch', 'Review it', ['Read /w/y/brief.md and do what it says.'], ['git diff origin/dev...feat/x'], 'READY', []],
  ['a pull request by its number', 'Review PR 12', ['Do it.'], ['gh pr diff 12'], 'READY', []],
  ['its folder, and a command that shows another', 'Review it', ['Review HEAD.'], ['git diff origin/dev...HEAD', 'git show feat/x:src/a.ts'], 'READY', []],
  ['a branch nobody knows', 'Review feat/zzz', ['Do it.'], ['git diff origin/dev...HEAD'], 'READY', []],
  ['the name and the prompt differ', 'Review feat/x', ['Review feat/y.'], ['git diff origin/dev...feat/x'], 'READY', []],
  ['nothing was run', 'Review feat/x', ['Do it.'], [], 'READY', []],
]
for (const [why, name, prompts, commands, said, done] of looks) {
  test(`a reviewing session counts for ${done.length ? 'one branch' : 'none'}: ${why}`, async ($, on) => {
    const w = world(on, app(), APP_OURS)
    w.cwd = '/w/y'
    await start($)
    await begin($, name)
    for (const p of prompts) await ask($, p)
    for (const c of commands) await sh($, c)
    await stop($, { last_assistant_message: said })
    w.session = 's9'
    await begin($, undefined, 'resume')
    await edit($)
    await edit($, '/w/y/a.ts')
    const text = (await stop($)) ?? ''
    for (const d of [DONE_X, DONE_Y]) expect(text.includes(d), d).toBe(done.includes(d))
  })
}

test('what a helper of a reviewing session reports does not say which branch it is about', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  await begin($, 'Review feat/x')
  await ask($, 'feat/y has the same helper.', 'task-notification')
  await sh($, 'git diff origin/dev...feat/x')
  await stop($, { last_assistant_message: 'READY' })
  expect(await other($, w)).toContain(DONE_X)
})

test('a record survives other sessions that write at the same time', async ($, on) => {
  let lost = 4
  on('store.set', { key: `${APP}\nfeat/x` }, (_$, e, next) => (lost-- > 0 ? ({ value: { isSet: false, version: 1 } } as never) : next(e)))
  const w = world(on, app(), APP_OURS)
  await start($)
  await checksOf($, w, 'READY')
  expect(await other($, w)).toContain(DONE_X)
})

test('ten reviewers that report at once are all recorded; a record that is lost is in the log', async ($, on) => {
  let kept: { agent: string }[] = []
  let isTaken = false
  on('store.set', { key: '/w/x/.git\nfeat/x' }, async (_$, e, next) => {
    if (isTaken) return { value: { isSet: false, version: 1 } } as never
    const r = await next(e)
    if ((r as { value?: { isSet?: boolean } }).value?.isSet !== false) kept = (e.value as { checks: typeof kept }).checks
    return r
  })
  const w = world(on)
  await start($)
  await edit($)
  const ids = await Promise.all(Array.from({ length: 10 }, () => spawn($, 'Review feat/x')))
  await Promise.all(ids.map(id => report($, id, 'READY')))
  expect(kept.map(c => c.agent).sort()).toEqual([...ids].sort())
  const lost = () => w.logged.filter(l => l.includes('lost a record of feat/x'))
  expect(lost()).toEqual([])
  isTaken = true
  await report($, await spawn($, 'Review feat/x'), 'READY')
  expect(lost().length).toBe(1)
})

test('a reviewing session that is compacted goes on with its look', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  await begin($, 'Review feat/x')
  await sh($, 'git diff origin/dev...feat/x')
  await begin($, 'Review feat/x', 'compact')
  await stop($, { last_assistant_message: 'NOT READY' })
  expect(await other($, w)).toContain('the last review said NOT READY')
})

test('a reviewing session: no verdict is no review, and a later look replaces the first', async ($, on) => {
  let kept: { verdict?: string; commit: string; model: string; session?: string }[] = []
  on('store.set', { key: `${APP}\nfeat/x` }, (_$, e, next) => {
    kept = (e.value as { checks: typeof kept }).checks
    return next(e)
  })
  const w = world(on, app(), APP_OURS)
  await start($)
  await checksOf($, w, 'The tests of feat/x still run, the verdict follows.')
  expect(kept).toEqual([])
  await stop($, { last_assistant_message: 'feat/x: NOT READY', background_tasks: [{ id: '1', type: 'subagent', status: 'running', description: '' }] })
  expect(kept, 'its own helpers still run').toEqual([])
  await ask($, 'Go on.')
  await stop($, { last_assistant_message: 'feat/x: NOT READY' })
  expect(kept.map(c => [c.verdict, c.commit, c.model, c.session])).toEqual([['NOT READY', 'c1', 'claude-opus-5-6', 's1']])
  await ask($, 'Go on.')
  await sh($, 'cat > report.md')
  await stop($, { last_assistant_message: 'feat/x: READY' })
  expect(kept.map(c => c.verdict), 'on the commit it refused').toEqual(['NOT READY'])
  Object.assign(w.repos['/w/x'] as Repo, { head: 'c2', since: { c1: ['src/a.ts'] } })
  await ask($, 'Go on.')
  await stop($, { last_assistant_message: 'feat/x: READY' })
  expect(kept.map(c => c.verdict), 'it only talked').toEqual(['NOT READY'])
  await ask($, 'Go on.')
  await sh($, 'git log')
  await stop($, { last_assistant_message: 'feat/x is READY once the findings are fixed.' })
  expect(kept.map(c => c.verdict), 'with a condition').toEqual(['NOT READY'])
  await ask($, 'Go on.')
  await sh($, 'git diff c1..feat/x')
  await stop($, { last_assistant_message: 'feat/x: READY' })
  expect(kept.map(c => [c.verdict, c.commit])).toEqual([['READY', 'c2']])
})

test('a reviewing session saw the head its branch had when it began', async ($, on) => {
  const w = world(on, { ...app(), '/w/x': repo({ git: APP, head: 'c2', was: 'c1', since: { c1: ['src/a.ts'] } }) }, APP_OURS)
  await start($)
  await checksOf($, w, 'feat/x: READY')
  expect(w.calls.some(c => c.includes('refs/heads/feat/x@{2026-12-20T10:00:00.000Z}'))).toBe(true)
  expect(await other($, w)).toContain('changed since the last review')
})

test('a reviewing session that committed on the branch does not count; its edits, helpers and skills are no work and no checks', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  await begin($, 'Review feat/x')
  await ask($, 'Go on.')
  await edit($)
  await $.tool.call({ tool: 'Skill', skill: 'code-review', args: 'feat/x' } as never)
  expect(await report($, await spawn($, 'Review feat/x', { prompt: 'feat/x' }), 'READY')).toBe('READY')
  expect((await commit($, w, 'c2', { command: 'cd /w/x && git commit -m x' })).context).toBeUndefined()
  expect(await stop($, { last_assistant_message: 'feat/x: READY' })).toBeUndefined()
  expect(await other($, w)).toContain('no review yet')
})

test('a look began when it was last asked for: a question in between does not hold it back, nor does a helper’s report move it', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  await begin($, 'Review feat/x')
  await ask($, 'Go on.')
  await stop($, { last_assistant_message: 'Which branch do you mean?' })
  await w.clock.advance(60_000)
  await ask($, 'Go on.')
  await sh($, 'git diff origin/dev...feat/x')
  await stop($, { last_assistant_message: 'The tests still run.' })
  await w.clock.advance(60_000)
  await ask($, 'The tests are through.', 'task-notification')
  await sh($, 'cat out.txt')
  await stop($, { last_assistant_message: 'feat/x: NOT READY' })
  const began = () => w.calls.filter(c => c.includes('@{')).map(c => /@\{.*T(.*)\.000Z\}/.exec(c)?.[1])
  expect(began(), 'the verdict came a turn later').toEqual(['10:01:00'])
  await ask($, 'Go on.')
  await sh($, 'git log -1')
  await stop($, { last_assistant_message: 'The second finding is in a.ts.' })
  await w.clock.advance(60_000)
  await ask($, 'Go on.')
  await sh($, 'git diff origin/dev...feat/x')
  await stop($, { last_assistant_message: 'feat/x: READY' })
  expect(began()).toEqual(['10:01:00', '10:03:00'])
})

test('what a reviewing session edits to try things out makes the branch nobody’s work', async ($, on) => {
  const w = world(on, app())
  await start($)
  await begin($, 'Review feat/y')
  await edit($, '/w/y/src/a.ts')
  await begin($, undefined, 'resume')
  w.session = 's2'
  expect(await report($, await spawn($, 'Review', { prompt: 'Review feat/y.' }), 'NOT READY')).toBe('NOT READY')
})

test('a small fix after Sonnet’s READY takes the branch over 50 lines: nothing more is asked', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 45]] }) })
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x', { model: 'claude-sonnet-5' }), 'READY')
  const then = { commits: { c1: { diff: [['src/a.ts', 45]] } } }
  Object.assign(w.repos['/w/x'] as Repo, { ...then, diff: [['src/a.ts', 55]], since: { c1: [['src/a.ts', 10]] } })
  expect((await commit($, w, 'c2')).context).toBeUndefined()
})

test('a re-review with another starting commit is told in full', async ($, on) => {
  const w = world(on, app(), APP_OURS)
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x', { prompt: 'feat/x' }), 'READY')
  const x = w.repos['/w/x'] as Repo
  x.since = { c1: ['src/a.ts'], c2: ['src/a.ts'] }
  expect((await commit($, w, 'c2', { command: 'cd /w/x && git commit -m x' })).context?.[0]).toContain('git diff c1..feat/x')
  w.session = 's7'
  await checksOf($, w, 'READY')
  await begin($, undefined, 'resume')
  w.session = 's1'
  expect((await commit($, w, 'c3', { command: 'cd /w/x && git commit -m x' })).context?.[0]).toContain('git diff c2..feat/x')
})

test('a line edited in place counts twice in the fix, not in the branch: Sonnet’s READY on 80 lines stays too weak', async ($, on) => {
  const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 80]] }) })
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x', { model: 'claude-sonnet-5' }), 'READY')
  Object.assign(w.repos['/w/x'] as Repo, { commits: { c1: {} }, since: { c1: [['src/a.ts', 30]] } })
  w.session = 's2'
  expect((await commit($, w, 'c2')).context?.[0]).toContain('no review strong enough for that yet')
})

test('a simplifying session is recorded when its turn is over', async ($, on) => {
  const w = world(on, { ...app(), '/w/x': repo({ git: APP, diff: [['src/a.ts', 401]] }) }, APP_OURS)
  await start($)
  await begin($, 'Simplify feat/x')
  await stop($, { last_assistant_message: 'feat/x is simple.' })
  expect(await other($, w), 'it has done nothing').toContain('no simplify pass yet')
  await begin($, 'Simplify feat/x')
  await sh($, 'git diff --stat origin/dev...feat/x')
  await stop($, { last_assistant_message: 'Shall I merge the two helpers?' })
  expect(await other($, w), 'it asked').toContain('no simplify pass yet')
  await begin($, 'Simplify feat/x')
  await commit($, w, 'c2', { command: 'cd /w/x && git commit -m x' })
  await stop($, { last_assistant_message: 'feat/x is simpler now.' })
  expect(await other($, w)).toContain('no review yet')
})

test('a simplifying session that is asked again and commits nothing ends at the head it was given', async ($, on) => {
  const kept: string[] = []
  on('store.set', { key: `${APP}\nfeat/x` }, (_$, e, next) => (kept.push(...(e.value as { checks: { commit: string }[] }).checks.map(c => c.commit)), next(e)))
  const w = world(on, app(), APP_OURS)
  await start($)
  await begin($, 'Simplify feat/x')
  await commit($, w, 'c2', { command: 'cd /w/x && git commit -m x' })
  await stop($, { last_assistant_message: 'Simpler.' })
  ;(w.repos['/w/x'] as Repo).head = 'c5'
  await ask($, 'Look once more.')
  await sh($, 'git log -1')
  await stop($, { last_assistant_message: 'Nothing left.' })
  expect(kept).toEqual(['c2', 'c5'])
})

for (const [title, source, why] of [[undefined, 'startup', 'without a name'], ['Review of feat/x', 'resume', 'titled later'], ['Fix the review of feat/x', 'startup', 'a builder'], ['Please do it. Audit feat/x', 'startup', 'a title that only mentions it'], ['Review feat/x', 'clear', 'another conversation in it']] as const) {
  test(`a chat is no review by accident: ${why}`, async ($, on) => {
    const w = world(on, app(), APP_OURS)
    await start($)
    await begin($, title, source)
    await sh($, 'git diff origin/dev...feat/x')
    await stop($, { last_assistant_message: 'feat/x is READY.' })
    expect(await other($, w)).toContain('no review yet')
  })
}

/** A branch of 30,000 lines that was there before the chat; `c0` is what it was made of. */
const longOne = (over: Partial<Repo> = {}) => repo({ diff: [['src/old.ts', 30_000]], history: ['c1 c0', 'c0 b0'], ...over })
/** New commits on it, and the lines changed since `c1`. */
const grow = (w: World, history: string[], since: Repo['since']) => Object.assign(w.repos['/w/x'] as Repo, { history: [...history, 'c1 c0', 'c0 b0'], since })
const NEW = 'since c1, where the count of this branch begins'
const DONE_NEW = 'every check of what is new is done'
const ALL = 'feat/x (30000 code lines against origin/dev): '
/** What a merge of that commit is told; nothing when it goes through. */
const mergeAt = async ($: Engine, w: World, head: string) => {
  w.pr.headRefOid = head
  return (await sh($, MERGE)).deny
}
const again = async ($: Engine, w: World, session: string) => {
  await $.session.end({ reason: 'clear', sessionId: w.session } as never)
  w.session = session
}

test('a branch that was long when it was first seen: silent until a piece of work is new, told once; the merge is judged by all of it', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  expect(await stop($), 'nothing new').toBeUndefined()
  w.calls.length = 0
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 10]] })
  expect((await commit($, w, 'c2')).context, 'a small commit').toBeUndefined()
  expect(await stop($)).toBeUndefined()
  expect(w.calls.filter(c => c.includes('...')), 'the whole branch is not read again').toEqual([])
  expect(await mergeAt($, w, 'c2')).toContain('over 400 and no simplify pass over all of it yet')
  await again($, w, 's2')
  await edit($)
  expect(await mergeAt($, w, 'c2'), 'in full to a new chat').toStartWith(`next-step: ${ALL}over 400 and no simplify pass over all of it yet. Before you go on: one agent on Sonnet simplifies all the changed code of feat/x ("simplify" first in its description or name, \`origin/dev...feat/x\` and the folder of its checkout in its prompt)`)
  grow(w, ['c3 c2', 'c2 c1'], { c1: [['src/a.ts', 401]] })
  const said = (await commit($, w, 'c3')).context
  expect(said?.length).toBe(1)
  expect(said?.[0]).toContain(`feat/x (401 code lines ${NEW}): over 400 and no simplify pass yet. Before you go on: one agent on Sonnet simplifies the new code of feat/x, \`git diff c1..feat/x\``)
  expect(await stop($), 'a reminder').toStartWith('next-step: feat/x: over 400 and no simplify pass yet.\n')
  grow(w, ['c4 c3', 'c3 c2', 'c2 c1'], { c1: [['src/a.ts', 450]] })
  expect((await commit($, w, 'c4')).context, 'told already').toBeUndefined()
  expect(await stop($), 'no turn end is held for it again').toBeUndefined()
})

test('checks of what is new open no merge of a long branch; one pass and one review of all of it do, and a look at each fix keeps it open', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 450]] })
  await commit($, w, 'c2')
  const part = 'The new code of feat/x, `git diff c1..feat/x`; the commits are in `git log origin/dev..feat/x`.'
  await report($, await spawn($, 'Simplify', { prompt: part, model: 'sonnet' }), 'Done.')
  const partial = await spawn($, 'Review', { prompt: part })
  const done = await report($, partial, 'READY')
  expect(done).toContain(`${DONE_NEW}. Next: fix the small findings`)
  expect(done).toContain('A merge is judged by all of feat/x, also by what was there before.')
  expect(done).not.toContain('PR and merge as')
  expect(await mergeAt($, w, 'c2')).toStartWith(`next-step: ${ALL}over 400 and no simplify pass over all of it yet.`)
  const all = 'All of it, `git diff origin/dev...feat/x`.'
  expect(await report($, await spawn($, 'Simplify', { prompt: all, model: 'sonnet' }), 'Done.'), 'a chat whose merge was denied goes on to what that waits for').toContain(
    `${ALL}no review of all of it yet. Before you go on: see the change running yourself, then one agent on Opus reviews all of feat/x, old and new, ("review" first in its description or name, \`origin/dev...feat/x\` and the folder of its checkout in its prompt)`,
  )
  const deny = await mergeAt($, w, 'c2')
  expect(deny).toStartWith('next-step: feat/x: no review of all of it yet.')
  expect(deny).toContain('it was not recorded as one of all of it: ')
  expect(deny).toContain('or its prompt did not name `origin/dev...feat/x` and the folder of its checkout. Ask the same agent again, with `origin/dev...feat/x` and the folder of its checkout in the message: that is recorded')
  const whole = await spawn($, 'Review', { prompt: all })
  await report($, whole, 'NOT READY')
  grow(w, ['c3 c2', 'c2 c1'], { c1: [['src/a.ts', 460]], c2: [['src/a.ts', 10]] })
  await commit($, w, 'c3')
  expect(await mergeAt($, w, 'c3')).toContain(`the last verdict is still NOT READY. Next: the same reviewer (SendMessage to ${whole} with \`origin/dev...feat/x\` and the folder of its checkout in the message, or if it cannot be reached a new agent with "review" first in its description or name, \`origin/dev...feat/x\` and the folder of its checkout in its prompt) looks at \`git diff c2..feat/x\``)
  await spawn($, 'Review', { prompt: 'Look at the fix.', resume: { agentId: whole } })
  expect(await report($, whole, 'READY')).toContain(`${ALL}${DONE}`)
  expect(await mergeAt($, w, 'c3')).toBeUndefined()
})

test('the reviewer of what is new, asked again about all of it, is recorded for all of it', async ($, on) => {
  const w = world(on, { '/w/x': longOne({ diff: [['src/old.ts', 5001]] }) })
  await start($)
  await edit($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 450]] })
  await commit($, w, 'c2')
  await report($, await spawn($, 'Simplify', { prompt: '`git diff origin/dev...feat/x`' }), 'Done.')
  const id = await spawn($, 'Review', { prompt: 'New code of feat/x.' })
  await report($, id, 'READY')
  expect(await mergeAt($, w, 'c2')).toContain('no review of all of it yet')
  await spawn($, 'Review', { prompt: 'Now all of it, `git diff origin/dev...feat/x`.', resume: { agentId: id } })
  await report($, id, 'READY')
  expect(await mergeAt($, w, 'c2')).toBeUndefined()
})

const PART = { prompt: 'The new code of feat/x.' }
const WHOLE = { prompt: 'All of `origin/dev...feat/x` in /w/x.' }
/** A pass and a review that finds nothing, or one of the two, with that prompt. */
const check = async ($: Engine, over: object, only?: 'Simplify' | 'Review') => {
  for (const kind of only ? [only] : ['Simplify', 'Review']) await report($, await spawn($, kind, over), kind === 'Review' ? 'READY' : 'Done.')
}

/** The record of a branch that has its start now, as after a merge: all of it is new until a look finds more there. */
const started = (over: object = {}) => ({ '/w/x/.git\nfeat/x': { at: T0, isWorkedOn: true, checks: [], since: T0 / 1000, newOn: 'origin/dev', ...over } })
/** What a rewritten branch is: one new commit, or the same work again as `d2`. */
const SQUASHED = { head: 's1', history: ['s1 b0'] }
const SEEN = { commits: { c2: { history: ['c2 c1', 'c1 c0', 'c0 b0'] } } }
for (const [why, over] of [
  ['into one commit', { ...SQUASHED, ...SEEN }],
  ['into one commit, and what they saw is gone', { ...SQUASHED, gone: ['c2'] }],
  ['into new dates, commit by commit', { head: 'd2', history: ['d2 d1', 'd1 d0', 'd0 b0'], ...SEEN }],
  ['rebased, with its old dates', { head: 'd2', history: ['d2 d1', 'd1 d0', 'd0 b9'], old: ['d0', 'd1'], ...SEEN }],
  ['the last commit amended', { head: 'd2', history: ['d2 c1', 'c1 c0', 'c0 b0'], ...SEEN }],
  ['nothing rewritten, but what is older is on the base now', { history: ['c2 c1'], commits: { c2: { history: ['c2 c1'] } } }],
] as [string, Partial<Repo>][])
  test(`a long branch written anew: neither the checks of what was new there before nor those after it open a merge: ${why}`, async ($, on) => {
    const w = world(on, { '/w/x': longOne({ diff: [['src/a.ts', 4900]] }) }, started())
    await start($)
    await edit($)
    grow(w, ['c2 c1'], { c1: [['src/a.ts', 450]] })
    await commit($, w, 'c2')
    await check($, PART)
    expect(await mergeAt($, w, 'c2')).toContain('no simplify pass over all of it yet')
    Object.assign(w.repos['/w/x'] as Repo, over)
    const head = over.head ?? 'c2'
    expect(await mergeAt($, w, head)).toContain('no simplify pass over all of it yet')
    await check($, PART)
    expect(await mergeAt($, w, head)).toContain('no simplify pass over all of it yet')
    await check($, WHOLE)
    expect(await mergeAt($, w, head)).toBeUndefined()
  })

for (const [why, over] of [
  ['squashed', { ...SQUASHED }],
  ['rebased or amended', { head: 'd2', history: ['d2 d1', 'd1 b9'] }],
] as [string, Partial<Repo>][])
  test(`a small branch that is all new, written anew after its checks, asks for no other ones: ${why}`, async ($, on) => {
    const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 450]] }) }, started())
    await start($)
    Object.assign(w.repos['/w/x'] as Repo, { head: 'c2', history: ['c2 c1', 'c1 b0'], since: { b0: [['src/a.ts', 450]] } })
    await check($, PART, 'Simplify')
    Object.assign(w.repos['/w/x'] as Repo, { ...over, commits: { c2: { history: ['c2 c1', 'c1 b0'] } } })
    await check($, PART, 'Review')
    expect(await mergeAt($, w, over.head as string), 'one of the checks saw what is gone now, the other one not').toBeUndefined()
    expect(w.logged).toEqual([])
  })

test('an order from before a long branch was written anew, done to the letter after it: nobody was shown the old part', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 450]] })
  expect((await commit($, w, 'c2')).context?.[0]).toContain('`git diff c1..feat/x`')
  Object.assign(w.repos['/w/x'] as Repo, { history: ['d2 d1', 'd1 d0', 'd0 b0'], since: { b0: [['src/a.ts', 4900]] } })
  expect((await commit($, w, 'd2')).context, 'the step is the same').toBeUndefined()
  await check($, PART)
  expect(await mergeAt($, w, 'd2')).toContain('no simplify pass over all of it yet')
  await check($, WHOLE)
  expect(await mergeAt($, w, 'd2')).toBeUndefined()
})

for (const [why, over, stored, denied] of [
  ['nothing but new work', {}, {}, false],
  ['another branch was merged into it', { history: ['c2 c1 s1', 's1 b0', 'c1 b0'] }, {}, true],
  ['an older commit was picked onto it', { old: ['c1'] }, {}, true],
  ['nobody knows, as its record does not say', {}, { newOn: undefined }, true],
  ['it was new on another base', {}, { newOn: 'origin/main' }, true],
  ['it had another base in between', { base: 'origin/main' }, {}, true],
] as [string, Partial<Repo>, object, boolean][])
  test(`a branch with a start, written anew into new commits only: whether checks of what is new open its merge is told by what was there before: ${why}`, async ($, on) => {
    const since = { b0: [['src/a.ts', 450]], c1: [['src/a.ts', 450]] } as Repo['since']
    const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 450]], since }) }, started(stored))
    await start($)
    Object.assign(w.repos['/w/x'] as Repo, { history: ['c2 c1', 'c1 b0'], ...over })
    await commit($, w, 'c2')
    Object.assign(w.repos['/w/x'] as Repo, { history: ['d2 d1', 'd1 b0'], base: 'origin/dev' })
    await commit($, w, 'd2')
    await check($, PART)
    const deny = await mergeAt($, w, 'd2')
    if (denied) expect(deny).toContain('no simplify pass over all of it yet')
    else expect(deny).toBeUndefined()
    await check($, WHOLE)
    expect(await mergeAt($, w, 'd2')).toBeUndefined()
  })

test('a commit that the notes leave out for its size is not what checks of what is new were asked about', async ($, on) => {
  const w = world(on, { '/w/x': longOne() }, started())
  await start($)
  const old: [string, number] = ['src/old.ts', 6000]
  const history = [`${B} ${A}`, `${A} b0`]
  const since: Repo['since'] = { b0: [old, ['src/a.ts', 450]], [`b0..${A}`]: [old], [`${A}..${B}`]: [['src/a.ts', 450]], [A]: [['src/a.ts', 450]] }
  Object.assign(w.repos['/w/x'] as Repo, { diff: [old, ['src/a.ts', 450]], history, since })
  expect((await commit($, w, B)).context?.[0]).toContain('450 code lines since b0, where the count of this branch begins, without aaaaaaaaa: over 5000 lines in one commit)')
  await check($, PART)
  expect(await mergeAt($, w, B)).toContain('no simplify pass over all of it yet')
  // In pieces the notes do count it, but the order they gave may be from before
  Object.assign(w.repos['/w/x'] as Repo, { head: D, history: [`${D} ${C}`, `${C} b0`], since: { ...since, [`b0..${C}`]: [['src/old.ts', 3000]], [`${C}..${D}`]: [['src/old.ts', 3000], ['src/a.ts', 450]] }, commits: { [B]: { history } } })
  await check($, PART)
  expect(await mergeAt($, w, D)).toContain('no simplify pass over all of it yet')
  await check($, WHOLE)
  expect(await mergeAt($, w, D)).toBeUndefined()
})

for (const [why, over, newOn, denied] of [
  ['all new', {}, 'origin/dev', false],
  ['a merge in it that nobody saw', { history: ['c1 b0 s1', 's1 b0'] }, 'origin/dev', true],
  ['all new on another base', {}, 'origin/main', true],
  ['nobody knows, as its record does not say', {}, undefined, true],
] as [string, Partial<Repo>, string | undefined, boolean][])
  test(`the merge is the first look a chat takes at a branch with checks of what is new: ${why}`, async ($, on) => {
    const seen = { model: 'claude-opus-5-6', commit: 'c1', isPartial: true }
    const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 450]], ...over }) }, started({ newOn, checks: [{ ...seen, kind: 'simplify' }, { ...seen, kind: 'review', verdict: 'READY' }] }))
    await start($)
    const deny = await mergeAt($, w, 'c1')
    if (denied) expect(deny).toContain('no simplify pass over all of it yet')
    else expect(deny).toBeUndefined()
  })

for (const [why, begun, denied] of [
  ['begun after the merge before', T0 + 1000, false],
  ['begun before it', T0 - 1000, true],
] as [string, number, boolean][])
  test(`checks of what is new open a merge only for what came after the one before: ${why}`, async ($, on) => {
    const seen = { model: 'claude-opus-5-6', commit: 'c1', isPartial: true, begun }
    const w = world(on, { '/w/x': repo({ diff: [['src/a.ts', 450]] }) }, started({ checks: [{ ...seen, kind: 'simplify' }, { ...seen, kind: 'review', verdict: 'READY' }] }))
    await start($)
    const deny = await mergeAt($, w, 'c1')
    if (denied) expect(deny).toContain('no simplify pass over all of it yet')
    else expect(deny).toBeUndefined()
  })

test('a merge denied under a refusal by one that saw only what was new: done as told, all of it is reviewed, and no other merge is denied', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 450]] })
  await commit($, w, 'c2')
  await check($, PART, 'Simplify')
  await report($, await spawn($, 'Review', PART), 'NOT READY')
  const deny = await mergeAt($, w, 'c2')
  expect(deny).toContain('need none. Then one agent on Sonnet simplifies all the changed code of feat/x (')
  expect(deny).toContain('goes over all of feat/x, old and new, and ends with READY or NOT READY. Its READY lifts the refusal too.')
  expect(deny).not.toContain('SendMessage')
  grow(w, ['c3 c2', 'c2 c1'], { c1: [['src/a.ts', 460]], c2: [['src/a.ts', 10]] })
  await commit($, w, 'c3')
  expect(await report($, await spawn($, 'Simplify', WHOLE), 'Done.')).toContain('no review of all of it yet. Before you go on: see the change running yourself, then one agent on Opus reviews all of feat/x, old and new,')
  await check($, WHOLE, 'Review')
  expect(await mergeAt($, w, 'c3')).toBeUndefined()
})

for (const [who, isNew] of [['the chat that saw the old one', false], ['a new chat', true]] as const)
  test(`the base of a long branch is another one by now: what the denial names is known as all of it, and no other range is, to ${who}`, async ($, on) => {
    const w = world(on, { '/w/x': longOne({ base: 'origin/main' }) })
    await start($)
    await edit($)
    ;(w.repos['/w/x'] as Repo).base = 'origin/dev'
    if (isNew) await again($, w, 's2')
    expect(await mergeAt($, w, 'c1')).toContain('`origin/dev...feat/x` and the folder')
    const look = async (kind: string, range: string) => await report($, await spawn($, kind, { prompt: `\`git diff ${range}\`` }), 'READY')
    await look('Simplify', 'origin/dev...feat/x')
    for (const range of ['c0...feat/x', 'origin/feat/a...feat/x', 'origin/dev..feat/x']) await look('Review', range)
    expect(await mergeAt($, w, 'c1')).toContain('no review of all of it yet')
    await look('Review', 'origin/dev...feat/x')
    expect(await mergeAt($, w, 'c1')).toBeUndefined()
  })

test('a long branch called master: the denial asks for its folder, which is how a check from elsewhere is known as one of it', async ($, on) => {
  const w = world(on, { '/w/y': repo({ branch: 'feat/y', head: 'y1' }), '/w/x': longOne({ branch: 'master' }) })
  await start($)
  await edit($)
  w.pr = { ...w.pr, headRefName: 'master' }
  const merge = async () => (await sh($, `cd /w/x && ${MERGE}`)).deny
  expect(await merge()).toContain('("simplify" first in its description or name, `origin/dev...master` and the folder of its checkout in its prompt)')
  const prompt = 'All of `origin/dev...master` in /w/x.'
  await report($, await spawn($, 'Simplify', { prompt }), 'Done.')
  await report($, await spawn($, 'Review', { prompt }), 'READY')
  expect(await merge()).toBeUndefined()
})

test('git gets a minute for the whole of a branch when a merge waits for it, and ten seconds for all else', async ($, on) => {
  const w = world(on, { '/w/x': longOne(), '/w/y': repo({ branch: 'feat/y', head: 'y1' }) })
  await start($)
  await edit($)
  await edit($, '/w/y/src/a.ts')
  await stop($)
  expect(w.limits.filter(([c]) => /diff .*\.\.\./.test(c)).length, 'the small one is read whole').toBeGreaterThan(0)
  expect(new Set(w.limits.map(([, ms]) => ms))).toEqual(new Set([10_000]))
  w.limits.length = 0
  await mergeAt($, w, 'c1')
  const [whole, rest] = [true, false].map(is => w.limits.filter(([c]) => /diff .*\.\.\./.test(c) === is))
  expect(new Set(whole?.map(([, ms]) => ms))).toEqual(new Set([60_000]))
  expect(new Set(rest?.filter(([c]) => c.startsWith('git')).map(([, ms]) => ms))).toEqual(new Set([10_000]))
})

test('a long branch first seen at a commit whose command takes a minute: the commit is new all the same', async ($, on) => {
  on('tool.call', { tool: 'Bash' }, async (_$, e, next) => {
    const r = await next(e)
    await w.clock.advance(60_000)
    return r
  })
  const w = world(on, { '/w/x': longOne() })
  await start($)
  Object.assign(w.repos['/w/x'] as Repo, { history: ['c2 c1', 'c1 c0', 'c0 b0'], since: { c1: [['src/a.ts', 401]] } })
  w.born.set('c2', T0 / 1000)
  expect((await commit($, w, 'c2', { command: 'git commit -m x && npm test' })).context?.[0]).toContain(`401 code lines ${NEW}`)
})

test('after a denied merge the report of a check speaks of all of that branch, not of all of another one', async ($, on) => {
  const w = world(on, { '/w/x': longOne(), '/w/y': longOne({ branch: 'feat/y', head: 'y1', history: ['y1 b0'] }) })
  await start($)
  await edit($)
  await edit($, '/w/y/src/a.ts')
  expect(await mergeAt($, w, 'c1')).toContain('PR #5 was not merged')
  const all = async (branch: string) => await report($, await spawn($, 'Simplify', { prompt: `\`origin/dev...${branch}\`` }), 'Done.')
  expect(await all('feat/y'), 'no merge of it waits').toBe('Done.')
  expect(await all('feat/x')).toContain('no review of all of it yet')
})

test('a pull request whose branch is deleted here is held back like any other', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  w.fault = c => (c.includes('rev-parse refs/heads/') ? 128 : undefined)
  const deny = (await sh($, MERGE)).deny
  expect(deny).toContain('no review yet')
  expect(deny).not.toContain('The pull request is at')
})

test('what a denied merge asks for counts, also where the branch gets its start only then', async ($, on) => {
  const w = world(on, { '/w/x': longOne() }, ours('/w/x/.git\nfeat/x'))
  await start($)
  expect(await mergeAt($, w, 'c1')).toContain('simplifies all the changed code of feat/x ("simplify" first in its description or name, the branch in its prompt)')
  await report($, await spawn($, 'Simplify feat/x', { prompt: 'All the changed code of feat/x.' }), 'Done.')
  expect(await mergeAt($, w, 'c1')).toContain('no review of all of it yet')
})

test('the person lets a long branch through, as it is held back for all of it', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  expect(await type($, 'skip')).toBe('The person lets feat/x be merged as it is at c1, though: over 400 and no simplify pass over all of it yet. A new commit ends that.')
  expect(await mergeAt($, w, 'c1')).toBeUndefined()
})

/** Commits by names that look like git's own, which tell the ranges apart. */
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map(c => c.repeat(40)) as [string, string, string, string]

test('one commit of over 5,000 lines on a long branch leaves its own lines out, not what waited before it, and no sensitive file', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  const pages: [string, number] = ['pages/a.html', 5001]
  grow(w, [`${B} ${A}`, `${A} c1`], { c1: [['src/a.ts', 300], pages], [`c1..${A}`]: [['src/a.ts', 300]], [A]: [pages] })
  expect((await commit($, w, B)).context, 'pages').toBeUndefined()
  expect(await stop($)).toBeUndefined()
  grow(w, [`${C} ${B}`, `${B} ${A}`, `${A} c1`], { c1: [['src/a.ts', 401], pages], [`c1..${A}`]: [['src/a.ts', 300]], [`${A}..${B}`]: [pages], [B]: [['src/a.ts', 101]] })
  expect((await commit($, w, C)).context?.[0], 'before it and after it').toContain(`401 code lines ${NEW}, without bbbbbbbbb: over 5000 lines in one commit)`)
  grow(w, [`${D} ${C}`, `${C} ${B}`, `${B} ${A}`, `${A} c1`], { c1: [['src/a.ts', 401], pages, ['src/feature.ts', 5000], ['src/login.ts', 40]], [`c1..${A}`]: [['src/a.ts', 300]], [`${A}..${B}`]: [pages], [`${B}..${C}`]: [['src/a.ts', 101]], [`${B}..${D}`]: [['src/a.ts', 101], ['src/feature.ts', 5000], ['src/login.ts', 40]], [C]: [['src/feature.ts', 5000], ['src/login.ts', 40]] })
  const calls = w.calls.length
  w.repos['/w/x']!.head = D
  expect(await report($, await spawn($, 'Simplify', { prompt: 'New code of feat/x.' }), 'Done.'), 'the sensitive file in one that is left out').toContain(`feat/x (441 code lines ${NEW}, without ddddddddd, bbbbbbbbb: over 5000 lines in one commit): no review yet. Before you go on: see the change running yourself, then one agent on Opus reviews the new code of feat/x, \`git diff c1..feat/x\`, ("review" first in its description or name, the branch and the folder of its checkout in its prompt), security included for the files "src/login.ts"`)
  expect(w.calls.slice(calls).filter(c => c.includes('diff-tree') && c.includes('--numstat')).length, 'only the new one is looked at on its own').toBe(3 + 1)
  w.calls.length = 0
  await stop($)
  expect(w.calls.filter(c => c.includes('diff-tree')).length, 'and none a second time').toBe(3)
  expect(await mergeAt($, w, D)).toContain('no simplify pass over all of it yet')
})

test('a sensitive file in a commit that is left out asks for a re-review', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, [`${A} c1`], { c1: [['src/login.ts', 60]] })
  await commit($, w, A)
  expect(await report($, await spawn($, 'Review', { prompt: 'New code of feat/x.' }), 'READY')).toContain(DONE_NEW)
  grow(w, [`${B} ${A}`, `${A} c1`], { c1: [['src/login.ts', 61], ['src/feature.ts', 5001]], [`c1..${A}`]: [['src/login.ts', 60]], [A]: [['src/login.ts', 1], ['src/feature.ts', 5001]] })
  expect((await commit($, w, B)).context?.[0]).toContain('changed since the last review: files "src/login.ts". When')
})

test('many commits together over 5,000 lines are work', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, [`${B} ${A}`, `${A} c1`], { c1: [['src/a.ts', 5100]], [`c1..${A}`]: [['src/a.ts', 401]], [A]: [['src/a.ts', 4700]] })
  expect((await commit($, w, B)).context?.[0]).toContain(`5100 code lines ${NEW}`)
  const single = `${B} ${A}\n${A} c1\n`
  expect(w.fed.filter(f => f.includes(`${A} c1`)), 'each on its own, but none of the old ones').toEqual([single])
  await stop($)
  expect(w.fed.filter(f => f === single).length, 'and only once').toBe(1)
})

test('a branch that was long when it was first seen: a subagent’s small commit is worth no word with its report', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 10]] })
  await commit($, w, 'c2', { over: { agentId: 'a7' } })
  expect(await report($, 'a7', 'Built.')).toBe('Built.')
  grow(w, ['c3 c2', 'c2 c1'], { c1: [['src/a.ts', 401]] })
  await commit($, w, 'c3', { over: { agentId: 'a7' } })
  expect(await report($, 'a7', 'Built.')).toContain(`401 code lines ${NEW}`)
})

test('a branch that was long when it was first seen: one pass and one review for each piece, a sensitive file at once', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 450]] })
  await commit($, w, 'c2')
  const prompt = 'The new code of feat/x.'
  expect(await report($, await spawn($, 'Simplify', { prompt, model: 'sonnet' }), 'Done.')).toContain(`feat/x (450 code lines ${NEW}): no review yet. Before you go on: see the change running yourself, then one agent on Opus reviews the new code of feat/x, \`git diff c1..feat/x\``)
  expect(await report($, await spawn($, 'Review', { prompt }), 'READY')).toContain(DONE_NEW)
  expect(await stop($)).toBeUndefined()
  grow(w, ['c3 c2', 'c2 c1'], { c1: [['src/a.ts', 650]], c2: [['src/a.ts', 200]] })
  expect((await commit($, w, 'c3')).context, '200 lines more').toBeUndefined()
  expect(await stop($)).toBeUndefined()
  grow(w, ['c4 c3', 'c3 c2', 'c2 c1'], { c1: [['src/a.ts', 650], ['src/login.ts', 1]], c2: [['src/a.ts', 100], ['src/login.ts', 1]] })
  expect((await commit($, w, 'c4')).context?.[0]).toContain('changed since the last review: files "src/a.ts", "src/login.ts". When the work on it is finished')
  grow(w, ['c5 c4', 'c4 c3', 'c3 c2', 'c2 c1'], { c1: [['src/a.ts', 900], ['src/login.ts', 1]], c2: [['src/a.ts', 450], ['src/login.ts', 1]] })
  expect((await commit($, w, 'c5')).context?.[0]).toContain('451 code lines are new since the last simplify pass. Before you go on')
})

test('where the count of a long branch begins stays in a new chat', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 401]] })
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  await w.clock.advance(DAY)
  await again($, w, 's2')
  await edit($)
  expect(await stop($)).toContain(`401 code lines ${NEW}`)
})

test('a long branch whose diff is too slow to read has a start all the same; one whose size cannot be told has none', async ($, on) => {
  const w = world(on, { '/w/x': longOne(), '/w/y': longOne({ branch: 'feat/y' }) })
  await start($)
  w.fault = c => (/diff .*\.\.\./.test(c) && c.includes('-U0') ? new Error('timed out') : undefined)
  await edit($)
  w.fault = c => (/diff .*\.\.\./.test(c) ? new Error('timed out') : undefined)
  await edit($, '/w/y/src/a.ts')
  w.fault = () => undefined
  expect(await stop($)).toStartWith('next-step: feat/y (30000 code lines against origin/dev): over 400 and no simplify pass yet.')
})

test('a branch that grew long in chats that did not simplify is counted whole', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  ;(w.repos['/w/x'] as Repo).diff = [['src/a.ts', 5001]]
  await again($, w, 's2')
  await edit($)
  expect(await stop($)).toContain('5001 code lines against origin/dev): over 400 and no simplify pass yet. Before you go on: one agent on Sonnet simplifies all the changed code of feat/x (')
})

for (const [why, over, stored, isCounted] of [
  ['5,000 lines are not long', { diff: [['src/old.ts', 5000]] }, {}, false],
  ['nor are 600 beside 6,000 generated ones', { diff: [['src/auth.ts', 600], ['src/schema.ts', 6000]], generated: ['src/schema.ts'] }, {}, false],
  ['a record of 0.3.0', {}, { checks: [] }, true],
  ['a record of 0.3.0 with a review only', {}, { checks: [{ kind: 'review', model: 'claude-opus-5-6', commit: 'c0' }] }, true],
  ['a record of 0.3.0 with a pass', {}, { checks: [{ kind: 'simplify', agent: 's', model: 'claude-sonnet-5', commit: 'c0' }] }, false],
] as [string, Partial<Repo>, { checks?: object[] }, boolean][])
  test(`the notes of a branch count from where it was first seen, or not, and the merge is held back all the same: ${why}`, async ($, on) => {
    const w = world(on, { '/w/x': longOne({ diff: [['src/old.ts', 5001]], since: { c0: [['src/old.ts', 500]] }, ...over }) }, stored.checks ? { '/w/x/.git\nfeat/x': { at: T0, isWorkedOn: true, ...stored } } : {})
    await start($)
    await edit($)
    if (isCounted) expect(await stop($)).toBeUndefined()
    else expect(await stop($)).toContain('against origin/dev')
    expect(await mergeAt($, w, 'c1')).toContain('PR #5 was not merged')
    grow(w, ['c2 c1'], { c1: [['src/old.ts', 10]], c0: [['src/old.ts', 510]] })
    const { context } = await commit($, w, 'c2')
    if (isCounted) expect(context, 'an older review says nothing of what is new').toBeUndefined()
    expect(await mergeAt($, w, 'c2')).toContain('PR #5 was not merged')
    expect(w.logged).toEqual([])
  })

test('a branch first seen at a commit: the lines of that commit are new, also when the command made the branch or its worktree', async ($, on) => {
  const w = world(on, { '/w/x': longOne({ branch: 'feat/long' }), '/w/y': longOne({ branch: 'feat/y' }) })
  await start($)
  const made: Partial<Repo> = { head: 'c2', history: ['c2 c1', 'c1 c0', 'c0 b0'], since: { c1: [['src/a.ts', 500]] } }
  w.shell = () => void Object.assign(w.repos['/w/x'] as Repo, { branch: 'feat/x', ...made })
  expect((await sh($, 'git switch -c feat/x && git commit -m x')).context?.[0]).toContain(`feat/x (500 code lines ${NEW})`)
  const later = w.repos['/w/y'] as Repo
  delete w.repos['/w/y']
  w.shell = () => void (w.repos['/w/y'] = { ...later, ...made })
  expect((await sh($, 'git worktree add /w/y -b feat/y && git -C /w/y commit -m x')).context?.[0]).toContain(`feat/y (500 code lines ${NEW})`)
})

test('a new branch whose first commit is long is counted whole', async ($, on) => {
  const w = world(on, { '/w/x': longOne({ head: 'b0', history: [], commits: { b0: { diff: [] } } }) })
  await start($)
  ;(w.repos['/w/x'] as Repo).history = ['c1 b0']
  expect((await commit($, w, 'c1')).context?.[0]).toContain('30000 code lines against origin/dev')
})

for (const [why, over, said] of [
  ['what a merge of the base brought in is none of its work', { history: ['c3 c2 b9', 'c2 c1', 'c1 c0', 'c0 b0'], since: { 'c1..c2': [['src/a.ts', 30]], c1: [['src/a.ts', 930]] } }, undefined],
  ['nor is what one of another branch did, but what was done around it', { history: ['c3 m1', 'm1 c2 s2', 's2 s1', 's1 c0', 'c2 c1', 'c1 c0', 'c0 b0'], since: { 'c1..c2': [['src/a.ts', 201]], 'm1..c3': [['src/a.ts', 200]], c1: [['src/a.ts', 9000]] } }, 'over 400 and no simplify pass yet. Before you go on: one agent on Sonnet simplifies the new code of feat/x, `git log -p --first-parent --no-merges c1..feat/x`'],
  ['nor what was merged by squash and came back with the base', { history: ['c3 m1', 'm1 c2 b9', 'c2 c1', 'c1 c0', 'c0 b0'], since: { 'c1..c2': [['src/a.ts', 450]], 'm1..c3': [['src/b.ts', 20]] }, asBase: ['src/a.ts'] }, undefined],
  ['rebased since: from the commit that its last old one became', { history: ['c3 d2', 'd2 d1', 'd1 d0', 'd0 b9'], old: ['d0', 'd1'], since: { d1: [['src/a.ts', 401]] } }, '401 code lines since d1, where'],
  ['a commit since was amended', { history: ['c3 c1', 'c1 c0', 'c0 b0'], since: { c1: [['src/a.ts', 401]] } }, `401 code lines ${NEW}`],
  ['an old commit picked onto it', { history: ['c3 p1', 'p1 c2', 'c2 c1', 'c1 c0', 'c0 b0'], old: ['p1'], since: { 'c1..c2': [['src/a.ts', 201]], 'c2..p1': [['src/a.ts', 900]], 'p1..c3': [['src/a.ts', 200]] } }, `401 code lines ${NEW}`],
  ['a merge from before changes nothing in the order', { history: ['c3 c1', 'c1 c0 s0', 's0 b0', 'c0 b0'], old: ['s0'], since: { c1: [['src/a.ts', 401]] } }, 'simplifies the new code of feat/x, `git diff c1..feat/x`'],
  ['a large old commit picked onto it, with a sensitive file', { history: [`${B} ${A}`, `${A} c2`, 'c2 c1', 'c1 c0', 'c0 b0'], old: [A], since: { 'c1..c2': [['src/a.ts', 10]], c2: [['src/login.ts', 5001]], [A]: [['src/b.ts', 5001]] } }, undefined],
  ['pushed or merged since: from where it leaves the base', { history: ['c3 b0'], since: { b0: [['src/a.ts', 401]] } }, '401 code lines since b0, where'],
] as [string, Partial<Repo>, string | undefined][])
  test(`a long branch: ${why}`, async ($, on) => {
    const w = world(on, { '/w/x': longOne() })
    await start($)
    await edit($)
    Object.assign(w.repos['/w/x'] as Repo, over)
    const context = (await commit($, w, over.history?.[0]?.split(' ')[0] as string)).context
    if (said) expect(context?.[0]).toContain(said)
    else expect(context).toBeUndefined()
    expect(w.logged).toEqual([])
  })

test('the notes of a long branch never read all of it, also when a check’s commit was rebased away', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 60]] })
  await commit($, w, 'c2')
  await report($, await spawn($, 'Review', { prompt: 'New code of feat/x.' }), 'READY')
  w.calls.length = 0
  Object.assign(w.repos['/w/x'] as Repo, { history: ['d3 d2', 'd2 d1', 'd1 d0', 'd0 b9'], old: ['d0', 'd1'], since: { d1: [['src/a.ts', 480]], c2: [['src/a.ts', 420], ['src/base.ts', 900]] } })
  expect((await commit($, w, 'd3')).context?.[0]).toContain('480 code lines since d1, where')
  await report($, await spawn($, 'Simplify', { prompt: 'New code of feat/x.' }), 'Done.')
  expect(await stop($)).toContain('changed since the last review: files "src/a.ts"')
  expect(w.calls.filter(c => c.includes('...') || c.includes('--full-index'))).toEqual([])
})

test('a start that another chat wrote at the same time stays', async ($, on) => {
  let isFirst = true
  on('store.set', { key: '/w/x/.git\nfeat/x' }, async (_$, e, next) => {
    if (!isFirst) return next(e)
    isFirst = false
    await next({ ...e, value: { ...(e.value as object), since: T0 / 1000 - 2 * 86_400 } })
    return { value: { isSet: false, version: 1 } } as never
  })
  world(on, { '/w/x': longOne({ since: { b0: [['src/a.ts', 401]] } }) })
  await start($)
  await edit($)
  expect(await stop($)).toContain('401 code lines since b0, where')
})

test('nor does a chat that sees nothing but new work call a branch all new that another one had just given its start', async ($, on) => {
  let isFirst = true
  on('store.set', { key: `${HOME}\nmain` }, async (_$, e, next) => {
    if (!isFirst) return next(e)
    isFirst = false
    await next({ ...e, value: { ...(e.value as object), newOn: undefined } })
    return { value: { isSet: false, version: 1 } } as never
  })
  const w = world(on, home({ history: [] }))
  await start($)
  await edit($, '/w/home/src/a.ts')
  Object.assign(w.repos['/w/home'] as Repo, { head: 'd1', history: ['d1 b0'] })
  await report($, await spawn($, 'Review', { prompt: 'The new code in /w/home.' }), 'READY')
  w.pr = { ...w.pr, headRefName: 'main', headRefOid: 'd1' }
  expect((await sh($, MERGE)).deny).toContain('no review of all of it yet')
})

test('a check of all of a long branch that no merge waits for brings no word of the rest', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  w.calls.length = 0
  expect(await report($, await spawn($, 'Review', { prompt: '`git diff origin/dev...feat/x`' }), 'READY')).toBe('READY')
  expect(w.calls.filter(c => c.includes('...')), 'nor is it read').toEqual([])
})

test('the simplify skill and a session of its own look at what is new on a long branch, or at all of it where that is named', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  const simplify = (args?: string) => $.tool.call({ tool: 'Skill', skill: 'simplify', args } as never)
  w.cwd = '/elsewhere'
  await simplify()
  w.cwd = '/w/x'
  expect(await mergeAt($, w, 'c1'), 'the skill').toContain('no simplify pass over all of it yet')
  await simplify('origin/dev...feat/x')
  expect(await mergeAt($, w, 'c1')).toContain('no review of all of it yet')
  for (const [name, denied] of [['Review feat/x', 'no review of all of it yet'], ['Review origin/dev...feat/x', undefined]] as const) {
    w.session = name
    await begin($, name)
    await sh($, 'git diff')
    await stop($, { last_assistant_message: 'READY' })
    await begin($, undefined, 'resume')
    w.session = `after ${name}`
    const deny = await mergeAt($, w, 'c1')
    if (denied) expect(deny, name).toContain(denied)
    else expect(deny, name).toBeUndefined()
  }
})

test('the name of a long branch used again for a small one: ten lines are ten lines, and the merge waits for a review of all ten', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  Object.assign(w.repos['/w/x'] as Repo, { diff: [['src/a.ts', 10]], history: ['n1 b0'], since: { b0: [['src/a.ts', 10]] } })
  expect((await commit($, w, 'n1')).context).toBeUndefined()
  expect(await stop($)).toBeUndefined()
  expect(await mergeAt($, w, 'n1')).toStartWith('next-step: feat/x (10 code lines against origin/dev): no review of all of it yet.')
  await report($, await spawn($, 'Review feat/x', { prompt: '`origin/dev...feat/x`', model: 'sonnet' }), 'READY')
  expect(await mergeAt($, w, 'n1')).toBeUndefined()
  Object.assign(w.repos['/w/x'] as Repo, { diff: [['src/a.ts', 10], ['src/b.ts', 60]], history: ['m1 n1 s1', 's1 b0', 'n1 b0'], since: { b0: [['src/a.ts', 10]], n1: [['src/b.ts', 60]] } })
  await commit($, w, 'm1')
  await report($, await spawn($, 'Review feat/x', { prompt: 'The new code of feat/x.', model: 'sonnet' }), 'READY')
  expect(await mergeAt($, w, 'm1'), 'what was merged into it').toContain('next-step: feat/x (70 code lines against origin/dev): ')
})

test('the merge of another branch into a long one is no word in the notes, but judged with the rest at the merge', async ($, on) => {
  const w = world(on, { '/w/x': longOne({ diff: [['src/old.ts', 5001]] }) })
  await start($)
  await edit($)
  await report($, await spawn($, 'Simplify', { prompt: 'origin/dev...feat/x' }), 'Done.')
  await report($, await spawn($, 'Review', { prompt: 'origin/dev...feat/x' }), 'READY')
  expect(await mergeAt($, w, 'c1')).toBeUndefined()
  Object.assign(w.repos['/w/x'] as Repo, { diff: [['src/old.ts', 5001], ['src/auth.ts', 150]] })
  grow(w, ['m1 c1 s1', 's1 c0'], { c1: [['src/auth.ts', 150]] })
  expect((await commit($, w, 'm1')).context).toBeUndefined()
  expect(await mergeAt($, w, 'm1')).toContain('changed since the last review: files "src/auth.ts"')
  // A look at what was new then, `--no-merges`, has not seen it either
  grow(w, ['c2 m1', 'm1 c1 s1', 's1 c0'], { c1: [['src/auth.ts', 150], ['src/a.ts', 60]], 'm1..c2': [['src/a.ts', 60]] })
  await commit($, w, 'c2')
  expect(await report($, await spawn($, 'Review', { prompt: 'New code of feat/x.' }), 'READY')).toContain(DONE_NEW)
  expect(await mergeAt($, w, 'c2')).toContain('changed since the last review: files "src/auth.ts"')
  expect(w.logged).toEqual([])
})

test('after a merge the notes of a long branch count what was written since', async ($, on) => {
  const w = world(on, { '/w/x': longOne() })
  await start($)
  await edit($)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 450]] })
  await commit($, w, 'c2')
  await report($, await spawn($, 'Simplify origin/dev...feat/x', { prompt: 'origin/dev...feat/x' }), 'Done.')
  await report($, await spawn($, 'Review', { prompt: 'origin/dev...feat/x' }), 'READY')
  w.pr.headRefOid = 'c2'
  w.shell = () => void (w.pr.state = 'MERGED')
  await w.clock.advance(60_000)
  expect((await sh($, MERGE)).deny).toBeUndefined()
  await w.clock.advance(60_000)
  grow(w, ['c3 c2', 'c2 c1'], { c1: [['src/a.ts', 500]], c2: [['src/a.ts', 50]] })
  expect((await commit($, w, 'c3')).context).toBeUndefined()
  grow(w, ['c4 c3', 'c3 c2', 'c2 c1'], { c1: [['src/a.ts', 900]], c2: [['src/a.ts', 401]] })
  expect((await commit($, w, 'c4')).context?.[0]).toContain('401 code lines since c2, where')
})

for (const [how, between] of [
  ['by squash, and the branch reset', undefined],
  ['and gone on before the base was fetched', ['n0 c1', 'c1 c0', 'c0 b0']],
] as [string, string[] | undefined][])
  test(`a long branch merged ${how}: what is written then is all there is, and checks of it open the next merge`, async ($, on) => {
    const w = world(on, { '/w/x': longOne() })
    await start($)
    await edit($)
    await check($, WHOLE)
    w.shell = () => void (w.pr.state = 'MERGED')
    await w.clock.advance(60_000)
    expect(await mergeAt($, w, 'c1')).toBeUndefined()
    w.shell = () => {}
    w.pr.state = 'OPEN'
    await w.clock.advance(60_000)
    expect(await stop($), 'its commits are still there').toBeUndefined()
    if (between) {
      Object.assign(w.repos['/w/x'] as Repo, { history: between, since: { c1: [['src/a.ts', 10]] } })
      await commit($, w, 'n0')
    }
    Object.assign(w.repos['/w/x'] as Repo, { diff: [['src/a.ts', 450]], history: ['n1 b0'], since: { b0: [['src/a.ts', 450]] } })
    await commit($, w, 'n1')
    await check($, PART)
    expect(await mergeAt($, w, 'n1')).toBeUndefined()
  })

test('a merge of another branch after all of a long one was reviewed: the look at what is new since is ordered with it, and counts for all', async ($, on) => {
  const w = world(on, { '/w/x': longOne({ diff: [['src/old.ts', 5001]] }) })
  await start($)
  await edit($)
  await check($, WHOLE)
  Object.assign(w.repos['/w/x'] as Repo, { diff: [['src/old.ts', 5001], ['src/s.ts', 900], ['src/a.ts', 450]] })
  grow(w, ['c2 m1', 'm1 c1 s1', 's1 c0'], { c1: [['src/s.ts', 900], ['src/a.ts', 450]], 'm1..c2': [['src/a.ts', 450]] })
  const order = '`git diff c1..feat/x`, ("simplify" first in its description or name, `origin/dev...feat/x` and the folder'
  expect((await commit($, w, 'c2')).context?.[0]).toContain(order)
  expect(await report($, await spawn($, 'Simplify', { prompt: order }), 'Done.')).toMatch(/or if it cannot be reached a new agent with "review" first in its description or name, `origin\/dev\.\.\.feat\/x` and the folder of its checkout in its prompt\) looks at `git diff c1\.\.feat\/x`/)
  await report($, await spawn($, 'Review', { prompt: '`git diff c1..feat/x`, all of it `origin/dev...feat/x`' }), 'READY')
  expect(await mergeAt($, w, 'c2')).toBeUndefined()
})

/** A checkout whose branch has no history in common with the remote's main branch, and a worktree of it. */
const HOME = '/w/home/.git'
const home = (over: Partial<Repo> = {}) => ({
  '/w/home': repo({ branch: 'main', git: HOME, isUnrelated: true, upstream: 'origin/windows', history: ['c1 b0'], ...over }),
  '/w/fix': repo({ branch: 'fix/h', head: 'h1', git: HOME, isUnrelated: true, history: ['h1 c1', 'c1 b0'] }),
})

test('no history in common with the base: compared with the upstream, in a worktree with that of the main checkout', async ($, on) => {
  const w = world(on, home())
  await start($)
  const at = (top: string) => ({ top, command: `git -C ${top} commit -m x` })
  Object.assign(w.repos['/w/home'] as Repo, { history: ['c2 c1', 'c1 b0'] })
  expect((await commit($, w, 'c2', at('/w/home'))).context, 'text only').toBeUndefined()
  expect(await stop($)).toBeUndefined()
  Object.assign(w.repos['/w/home'] as Repo, { history: ['c3 c2', 'c2 c1', 'c1 b0'], since: { c1: [['hooks/guard.py', 5]] } })
  const said = (await commit($, w, 'c3', at('/w/home'))).context
  expect(said?.[0]).toContain(`main (5 code lines ${NEW}): no review yet. When the work on it is finished, not before: `)
  expect(said?.[0]).toContain('security included for the files "hooks/guard.py"')
  expect(await stop($)).toContain('next-step: main: no review yet.')
  Object.assign(w.repos['/w/fix'] as Repo, { history: ['h2 h1', 'h1 c1', 'c1 b0'], since: { h1: [['hooks/other.py', 5]] } })
  expect((await commit($, w, 'h2', at('/w/fix'))).context?.[0]).toContain('fix/h (5 code lines since h1, where')
  w.pr = { ...w.pr, headRefName: 'fix/h', headRefOid: 'h2' }
  const merge = async () => (await sh($, `cd /w/fix && ${MERGE}`)).deny
  expect(await merge()).toContain('fix/h (100 code lines against origin/windows): no review of all of it yet')
  // The main checkout goes to a branch without an upstream: what the worktree was compared with still stands
  Object.assign(w.repos['/w/home'] as Repo, { branch: 'other', upstream: undefined })
  expect(await merge()).toContain('fix/h: no review of all of it yet')
  await report($, await spawn($, 'Review', { prompt: 'Review fix/h in /w/fix, `git diff origin/windows...fix/h`.' }), 'READY')
  expect(await merge()).toBeUndefined()
})

for (const [why, history, denied] of [['all new', [], false], ['with older work, though that was written anew before anybody looked', ['c1 b0'], true]] as [string, string[], boolean][])
  test(`compared with an upstream only, ${why}: checks of what is new ${denied ? 'do not ' : ''}open its merge`, async ($, on) => {
    const w = world(on, home({ history, since: { b0: [['src/a.ts', 450]] } }))
    await start($)
    await edit($, '/w/home/src/a.ts')
    const ids = [await spawn($, 'Simplify', { prompt: 'The new code in /w/home.' }), await spawn($, 'Review', { prompt: 'The new code in /w/home.' })]
    Object.assign(w.repos['/w/home'] as Repo, { head: 'd1', history: ['d1 b0'] })
    for (const id of ids) await report($, id, 'READY')
    w.pr = { ...w.pr, headRefName: 'main', headRefOid: 'd1' }
    const { deny } = await sh($, MERGE)
    if (denied) expect(deny).toContain('no review of all of it yet')
    else expect(deny).toBeUndefined()
    await again($, w, 's2')
    w.calls.length = 0
    await edit($, '/w/home/src/a.ts')
    expect(w.calls.filter(c => c.includes('rev-list')), 'asked at the first look only').toEqual([])
  })

test('a branch’s own upstream comes before that of the main checkout, and one that is gone is none', async ($, on) => {
  const w = world(on, home())
  Object.assign(w.repos['/w/fix'] as Repo, { upstream: 'origin/linux' })
  await start($)
  await edit($, '/w/fix/hooks/a.py')
  w.pr = { ...w.pr, headRefName: 'fix/h', headRefOid: 'h1' }
  const merge = async () => (await sh($, `cd /w/fix && ${MERGE}`)).deny
  expect(await merge()).toContain('against origin/linux')
  Object.assign(w.repos['/w/fix'] as Repo, { isGone: true })
  expect(await merge()).toContain('origin/windows...fix/h')
})

test('nothing to compare with: said once in a chat for a repository, only after a commit, and not to a subagent', async ($, on) => {
  const w = world(on, home({ upstream: undefined }))
  await start($)
  await edit($, '/w/home/a.ts')
  expect(await stop($)).toBeUndefined()
  const next = (head: string, top = '/w/home', over = {}) => commit($, w, head, { top, command: `git -C ${top} commit -m x`, over })
  expect((await next('c2', '/w/home', { agentId: 'a7' })).context).toBeUndefined()
  expect((await next('c3')).context).toEqual([expect.stringMatching(/^next-step: main: this checkout cannot be compared: it has no origin\/dev, no default branch of origin \(origin\/HEAD\) and no upstream that shares history with the branch\. No check is asked for here and no merge is held back/)])
  expect((await next('c4')).context, 'once').toBeUndefined()
  expect((await next('h2', '/w/fix')).context, 'also for a worktree').toBeUndefined()
  expect(await stop($)).toBeUndefined()
  w.session = 's2'
  expect((await next('c5')).context?.length, 'a new conversation has not read it').toBe(1)
})

for (const [why, over] of [
  ['a repository of one’s own, with nothing on a remote', { base: undefined, upstream: undefined }],
  ['a branch with only its own copy there is a base branch itself', { upstream: 'origin/main' }],
] as const)
  test(`nothing to compare with, and no word of it: ${why}`, async ($, on) => {
    const w = world(on, { '/w/home': home(over)['/w/home'] })
    await start($)
    await edit($, '/w/home/hooks/a.py')
    expect((await commit($, w, 'c2', { top: '/w/home' })).context).toBeUndefined()
    expect(await stop($)).toBeUndefined()
  })

for (const [how, fault] of [['hangs', new Error('timed out')], ['fails', 128]] as const)
  test(`a merge-base that ${how} does not let the merge through, nor give the branch a start for good`, async ($, on) => {
    const w = world(on, { '/w/dev': repo({ branch: 'dev', upstream: 'origin/dev', git: APP }), '/w/x': repo({ git: APP, diff: [['src/auth.ts', 900]] }) })
    await start($)
    w.fault = c => (c.includes('merge-base') ? fault : undefined)
    const asked = () => w.calls.splice(0).filter(c => c.includes('merge-base')).length
    await edit($)
    expect(asked()).toBe(1)
    await edit($)
    expect(asked(), 'once').toBe(0)
    expect((await commit($, w, 'c2', { command: 'git -C /w/x commit -m x' })).context, 'nor is it called a checkout without a base').toBeUndefined()
    expect(asked()).toBe(1)
    w.fault = () => undefined
    expect(await mergeAt($, w, 'c2')).toContain('feat/x (900 code lines against origin/dev): over 400 and no simplify pass yet')
    await again($, w, 's2')
    await edit($)
    expect(await stop($)).toContain('feat/x (900 code lines against origin/dev): over 400 and no simplify pass yet')
  })

for (const [how, code] of [['nothing in common', 1], ['no commit yet', 128]] as const)
  test(`a main checkout with ${how} hides no other branch from a review`, async ($, on) => {
    const w = world(on, { '/w/app': repo({ branch: 'pages', git: APP }), '/w/x': repo({ git: APP }) })
    w.fault = c => (/merge-base \S+ HEAD$/.test(c) ? code : undefined)
    await start($)
    await edit($)
    expect(await report($, await spawn($, 'Review feat/x', { prompt: 'Review feat/x.' }), 'READY')).toContain(DONE)
  })

test('a file that git ignores is no work on the branch; another one in the same folder is', async ($, on) => {
  const w = world(on, { '/w/x': repo({ ignored: ['/notes/BRIEF.md'] }) })
  await start($)
  await edit($, '/w/x/notes/BRIEF.md')
  expect(await stop($)).toBeUndefined()
  await edit($, '/w/x/notes/kept.md')
  expect(await stop($)).toContain('feat/x (')
  expect(w.logged).toEqual([])
})

const BRIEF = 'Read /u/.claude/notes/x/BRIEF.md and do what it says.'
/** Claude's own folder beside two checkouts, known by its record. */
const withOwn = (on: On) =>
  world(on, { '/w/x': repo(), '/w/app': repo({ branch: 'feat/y', head: 'y1' }), '/u/.claude': repo({ branch: 'main', head: 'm1', ignored: ['/notes/x/BRIEF.md', '/skills/x/run.py'] }) }, ours('/u/.claude/.git\nmain'))

test('a review whose brief lies in Claude’s own folder counts for the branch at hand, not for that folder', async ($, on) => {
  withOwn(on)
  await start($)
  await edit($)
  expect(await report($, await spawn($, 'Review', { prompt: BRIEF }), 'READY')).toContain(`feat/x (100 code lines against origin/dev): ${DONE}`)
  await edit($, '/u/.claude/hooks/a.py')
  expect(await report($, await spawn($, 'Review', { prompt: BRIEF }), 'READY'), 'a chat at work there').toContain(`main (100 code lines against origin/dev): ${DONE}`)
  await edit($, '/w/app/src/a.ts')
  expect(await report($, await spawn($, 'Review', { prompt: `${BRIEF} The work is in /w/app.` }), 'READY'), 'with the folder of the work beside it').toContain(`feat/y (100 code lines against origin/dev): ${DONE}`)
})

test('a review of what is kept in Claude’s own folder does not count for the branch at hand', async ($, on) => {
  withOwn(on)
  await start($)
  await edit($)
  for (const about of ['hooks/guard.py', 'skills/x/run.py', 'CLAUDE.md'])
    for (const from of ['', ' It came from /w/x.']) await report($, await spawn($, 'Review', { prompt: `Review /u/.claude/${about}, all of it.${from}` }), 'READY')
  expect((await sh($, MERGE)).deny).toContain('no review yet')
})

test('a branch first worked on in another chat gets its start when a check of it is asked for', async ($, on) => {
  const w = world(on, { '/w/x': longOne() }, ours('/w/x/.git\nfeat/x'))
  await start($)
  await spawn($, 'Review feat/x')
  await w.clock.advance(60_000)
  grow(w, ['c2 c1'], { c1: [['src/a.ts', 10]] })
  expect((await commit($, w, 'c2')).context).toBeUndefined()
})

test('a commit in a folder that a variable of the same command names is seen', async ($, on) => {
  const w = world(on, { '/w/dev': repo({ branch: 'dev' }), '/w/x': repo() })
  await start($)
  expect((await commit($, w, 'c2', { command: 'W=/w/x; git -C "$W" commit -m x' })).context?.[0]).toContain('feat/x (')
})

test('a second opinion on the commit that was refused does not open the lock, a look at the fix does', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  await report($, await spawn($, 'Review feat/x'), 'NOT READY')
  await report($, await spawn($, 'Second opinion: review feat/x'), 'READY')
  expect((await sh($, MERGE)).deny).toContain('a READY of another reviewer on the same commit does not lift it.\nPR #5 was not merged')
  Object.assign(w.repos['/w/x'] as Repo, { commits: { c2: {} } })
  w.pr.headRefOid = 'c2'
  expect((await sh($, MERGE)).deny, 'the fix is only in the pull request').toContain('\nThe pull request is at c2, feat/x here at c1: pull or push first, since a check is recorded for the commit that is here.\n')
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  await report($, await spawn($, 'Review feat/x again'), 'READY')
  expect((await sh($, MERGE)).deny).toBeUndefined()
})

/** A repository without a remote, where no check is ever due, with a command for its tests */
const solo = (over: Partial<Repo> = {}) => repo({ branch: 'master', base: undefined, ...over })
const SET = { 'tests /w/x/.git': 'npm test' }
/** As the engine does it: no `session.start` follows */
const clear = async ($: Engine, w: World, session: string) => {
  await again($, w, session)
  await $.classic.SessionStart({ source: 'clear' } as never)
}
const RAN = '/w/x: npm test'
const said = (w: World) => w.logged.filter(l => !l.includes('"debug"'))

test('tests: a green run says nothing, and nothing runs again before code changes', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  expect(await stop($)).toBeUndefined()
  expect(w.suites, 'nothing changed').toEqual([])
  await edit($)
  await edit($, undefined, 'a1')
  expect(await stop($)).toBeUndefined()
  expect(await stop($)).toBeUndefined()
  expect(w.suites).toEqual([RAN])
  expect(w.status, 'the person sees what the turn waits for').toEqual(['running npm test', undefined])
  await edit($, '/w/x/README.md')
  expect(await stop($)).toBeUndefined()
  expect(w.suites, 'text is no code').toEqual([RAN])
  await edit($)
  expect(await stop($)).toBeUndefined()
  expect(w.suites).toEqual([RAN, RAN])
  expect(said(w)).toEqual([])
})

test('tests: a red run holds the stop once, with what failed and the end of the output', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  w.suite = () => red()
  const text = await stop($)
  expect(text).toContain('the project\'s tests are red: `npm test` in /w/x (exit code 1), failed: "adds two numbers". The end of its output:')
  expect(text).toContain('Received: 2')
  expect(text).toContain('Fix the cause, not the test. If it fails without this change too, say so to the person and go on.')
  expect(await stop($), 'nothing changed since: Claude said that it is no fault of the change').toBeUndefined()
  expect(w.suites).toEqual([RAN])
  ;(w.repos['/w/x'] as Repo).loose = 'a fix that a script wrote'
  w.suite = () => GREEN
  expect(await stop($)).toBeUndefined()
  expect(w.suites, 'what is not known from an edit is seen in the checkout').toEqual([RAN, RAN])
  ;(w.repos['/w/x'] as Repo).loose = 'more'
  await stop($)
  expect(w.suites.length, 'green ends it').toBe(2)
})

test('tests: two red runs hold the stop, the third lets go and the person reads it; a new prompt starts over', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  const turn = async (name: string) => (await edit($), (w.suite = () => red(name)), stop($))
  expect(await turn('one')).not.toContain('not held for this again')
  expect(await turn('two')).toContain('"two". The end of its output')
  expect(await turn('three')).toBeUndefined()
  expect(said(w).length).toBe(1)
  expect(said(w)[0], 'the engine puts the name of the mod before it').toContain('"text":"the tests are still red, and the turn ends all the same')
  expect(said(w)[0]).toContain('three')
  await ask($, 'An agent is done.', 'task-notification')
  expect(await turn('four'), 'no prompt of the person').toBeUndefined()
  await ask($, 'Go on.', 'bridge')
  expect(await turn('five'), 'a prompt from Remote Control is one').toContain('"five"')
  expect(await turn('six')).toContain('The stop is not held for this again: if the tests are still red after your next fix, tell the person which ones are')
})

test('tests: after /clear what waits is still tested, and a failure is told in full', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  w.suite = () => red()
  for (let n = 0; n < 2; n++) (await edit($), await stop($))
  await edit($)
  await clear($, w, 's2')
  const text = await stop($)
  expect(text).toContain('Received')
  expect(text).not.toContain('not held for this again')
  await clear($, w, 's3')
  await stop($)
  expect(w.suites.length, 'Claude was told of it, and nothing changed since').toBe(3)
})

test('tests: what waited at a /clear goes to the next conversation only, never into another chat', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  await clear($, w, 's2')
  await stop($)
  for (const source of ['resume', 'startup', 'compact']) {
    await $.classic.SessionStart({ source } as never)
    await stop($)
    expect(w.suites, source).toEqual([RAN])
  }
})

test('tests: what a subagent edits after /clear, before the next conversation starts, is tested too', async ($, on) => {
  const w = world(on, { '/w/x': solo(), '/w/t': solo({ branch: 'fix', git: '/w/x/.git' }) }, SET)
  await start($)
  await edit($)
  await again($, w, 's2')
  await edit($, '/w/t/a.ts', 'a1')
  await $.classic.SessionStart({ source: 'clear' } as never)
  await stop($)
  expect(w.suites).toEqual([RAN, '/w/t: npm test'])
})

test('tests: what waits is still tested when the chat is closed and resumed, whatever was noted last', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  const resume = () => (w.close(), $.classic.SessionStart({ source: 'resume' } as never))
  await start($)
  await edit($)
  await resume()
  await ask($, 'Go on.')
  await resume()
  w.suite = () => red()
  expect(await stop($), 'after an edit and a prompt').toContain('are red')
  await resume()
  expect(await stop($), 'nothing changed since that run').toBeUndefined()
  ;(w.repos['/w/x'] as Repo).loose = 'a fix that a script wrote'
  expect(await stop($), 'after a red run').toContain('still red, with the same failure')
  await clear($, w, 's2')
  await resume()
  ;(w.repos['/w/x'] as Repo).loose = 'another one'
  expect(await stop($), 'after /clear').toContain('are red')
})

test('tests: more files or failures than the engine keeps for a resume are not lost before it', async ($, on) => {
  const many = (name: string) => Array.from({ length: 1500 }, (_, i) => `${name}${'x'.repeat(60)}${i}`)
  const w = world(on, { '/w/x': solo({ wrote: many('src/').map(f => `${f}.ts`) }) }, SET)
  await start($)
  await commit($, w, 'c2')
  w.suite = () => ({ exitCode: 1, stdout: many('(fail) ').join('\n'), stderr: '' })
  expect(await stop($)).toContain('are red')
  await edit($)
  expect(await stop($)).toContain('still red, with the same failure')
  await edit($)
  w.suite = () => GREEN
  await stop($)
  await stop($)
  expect(w.suites.length, 'green ends it').toBe(3)
})

test('tests: a green run in between counts the red ones anew', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  for (const r of [red('one'), GREEN, red('two'), GREEN, red('three')]) {
    await edit($)
    w.suite = () => r
    expect((await stop($)) === undefined).toBe(r === GREEN)
  }
  await edit($)
  w.suite = () => GREEN
  await stop($)
  await edit($)
  w.suite = () => red('three')
  expect(await stop($), 'it was green since, so it is told in full').toContain('Received')
})

test('tests: a folder that gets no run is neither red nor green: beside it green counts the red ones anew, alone it does not', async ($, on) => {
  const w = world(on, { '/w/x': solo(), '/w/t': solo({ branch: 'fix', git: '/w/x/.git' }) }, { 'tests /w/x/.git': 'npm test --prefix {dir}' })
  for (const d of ['x/one', 'x/R & D', 't/R & D']) w.files.add(`/w/${d}/package.json`)
  await start($)
  await edit($, '/w/x/R & D/a.ts')
  const turn = async (r: Ran) => (await edit($, '/w/x/one/a.ts'), (w.suite = () => r), stop($))
  for (const r of [red(), GREEN, red(), GREEN]) expect(await turn(r))[r === GREEN ? 'toBeUndefined' : 'toContain']('are red')
  expect(await turn(red()), 'the third, but the first in a row').toContain('are red')
  await edit($, '/w/t/R & D/a.ts')
  expect(await stop($), 'only that folder is new').toBeUndefined()
  expect(await turn(red())).toMatch(/still red, with the same failure[^]*not held for this again/)
})

test('tests: a new prompt gives red tests their say again, but what failed last was read', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  w.suite = () => red()
  for (const words of ['are red', 'still red, with the same failure']) {
    await ask($, 'Go on.')
    await edit($)
    const text = await stop($)
    expect(text).toContain(words)
    expect(text).not.toContain('not held for this again')
  }
})

test('tests: the same failure as last time is told in a few words, whatever the times in its output', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  w.suite = () => red()
  const first = await stop($)
  await edit($)
  w.suite = () => red(undefined, '7.03')
  const second = await stop($)
  expect(second).toContain('still red, with the same failure: `npm test` in /w/x (exit code 1), failed: "adds two numbers"')
  expect(second).not.toContain('Received')
  expect(second?.split('\n').length).toBe(2)
  await ask($, 'Go on.')
  await edit($)
  w.suite = () => ({ ...red(), stdout: red().stdout.replace('Received: 2', 'Received: 7') })
  expect(await stop($), 'the same test fails in another way').toContain('Received: 7')
  await edit($)
  w.suite = () => red('keeps the sign')
  expect(await stop($), 'another one').toContain('Received')
  expect(first).toContain('Received')
})

for (const [why, ran, words] of [
  ['takes too long', 'late', 'was stopped, as the tests of one turn get 3 minutes'],
  ['cannot be started', new Error('spawn failed'), 'could not be started'],
  ['needs a command that is missing', { exitCode: 127, stdout: '', stderr: 'sh: 1: vitest: not found\n' }, 'did not get to the tests (exit code 127): sh: 1: vitest: not found'],
  ['needs one that cmd does not find', { exitCode: 49, stdout: '\n> vitest run\n\n', stderr: "'vitest' is not recognized as an internal or external command,\r\noperable program or batch file.\r\n" }, "did not get to the tests (exit code 49): 'vitest' is not recognized as an internal or external command. That counts"],
  ['crashes', { exitCode: 134, stdout: '', stderr: '----- Native stack trace -----\n' }, 'did not get to the tests (exit code 134)'],
] as const) {
  test(`tests: a run that ${why} holds nothing up, is told once, and waits for the next change`, async ($, on) => {
    const w = world(on, { '/w/x': solo() }, SET)
    await start($)
    // The engine kills it when its time is over, with all that it started
    w.suite = async () => {
      if (ran !== 'late') return ran as Ran
      await w.clock.advance(180_000)
      throw new Error('aborted: still running after 180000ms')
    }
    await edit($)
    expect(await stop($)).toBeUndefined()
    expect(await stop($)).toBeUndefined()
    expect(w.suites.length).toBe(1)
    await edit($)
    expect(await stop($)).toBeUndefined()
    expect(w.suites.length).toBe(2)
    expect(said(w).length).toBe(1)
    expect(said(w)[0]).toContain(words)
    expect(said(w)[0], 'the engine puts the name of the mod before it').not.toContain('next-step:')
    w.suite = () => red()
    await edit($)
    expect(await stop($), 'the lock was given back').toContain('are red')
  })
}

test('tests: without a command nothing runs, and what changed is not forgotten when one is set', async ($, on) => {
  const w = world(on, { '/w/x': solo() })
  await start($)
  await edit($)
  expect(await stop($)).toBeUndefined()
  expect([...w.suites, ...said(w)]).toEqual([])
  expect(await type($, 'tests')).toContain('No tests are set for this repository')
  expect(await type($, 'tests npm test -- --run "a b"')).toContain('`npm test -- --run "a b"` runs in the root of the checkout. That is set for the repository of /w/x.')
  expect(await stop($)).toBeUndefined()
  expect(w.suites).toEqual(['/w/x: npm test -- --run "a b"'])
  for (const args of ['tests off', 'tests rm -rf x']) expect(await type($, args, { kind: 'plugin', name: 'x' })).toContain('Nothing was changed. Only the person can do that')
  expect(await type($, 'tests'), 'only the person ends it or sets another one').toContain('`npm test -- --run "a b"` runs')
  expect(await type($, 'tests off')).toContain('No tests run in this repository any more')
  await edit($)
  await stop($)
  expect(w.suites.length).toBe(1)
  expect(await type($, 'nonsense')).toContain('/next-step tests <command>')
  w.cwd = '/elsewhere'
  expect(await type($, 'tests npm test')).toContain('No branch of a git repository')
})

test('tests: with {dir} one run for each touched project folder, and only the red one again', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, { 'tests /w/x/.git': 'claude plugin test {dir}' })
  for (const f of ['one/.claude-plugin/plugin.json', 'two/package.json', 'three/pyproject.toml']) w.files.add(`/w/x/${f}`)
  await start($)
  for (const f of ['one/hooks/a.ts', 'one/b.ts', 'two/src/deep/c.ts', 'scripts/d.ts']) await edit($, `/w/x/${f}`)
  w.suite = c => (c.includes('one') ? red() : GREEN)
  const text = await stop($)
  expect(w.suites).toEqual(['/w/x: claude plugin test one', '/w/x: claude plugin test two'])
  expect(text).toContain('`claude plugin test one`')
  expect(text).not.toContain('test two')
  await edit($, '/w/x/one/b.ts')
  await stop($)
  expect(w.suites.slice(2)).toEqual(['/w/x: claude plugin test one'])
})

test('tests: with {dir} a changed file in no project folder starts no run', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, { 'tests /w/x/.git': 'npm test --prefix {dir}' })
  w.files.add('/w/package.json')
  await start($)
  await edit($, '/w/x/scripts/d.ts')
  expect(await stop($)).toBeUndefined()
  expect(w.suites, 'nor does a folder above the checkout').toEqual([])
  w.files.add('/w/x/package.json')
  await edit($, '/w/x/scripts/d.ts')
  await stop($)
  expect(w.suites).toEqual(['/w/x: npm test --prefix .'])
})

test('tests: a folder in whose name a shell could read a command gets no run, and the person is told of it once', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, { 'tests /w/x/.git': 'npm test --prefix {dir}' })
  const names = ['one', 'R & D', 'web/my app']
  for (const d of names) w.files.add(`/w/x/${d}/package.json`)
  await start($)
  for (let n = 0; n < 2; n++) {
    for (const d of names) await edit($, `/w/x/${d}/a.ts`)
    expect(await stop($)).toBeUndefined()
  }
  expect(w.suites).toEqual(['/w/x: npm test --prefix one', '/w/x: npm test --prefix one'])
  const why = (name: string) => `\`npm test --prefix {dir}\` in /w/x was not started for the folder "${name}", as a shell could read a command in that name. That counts as no result, and holds nothing up.`
  expect(said(w).map(l => JSON.parse(l).text)).toEqual([why('R & D'), why('web/my app')])
  await type($, 'tests npm test')
  await stop($)
  expect(w.suites.slice(2), 'a command without {dir} runs for what waits').toEqual([RAN])
})

test('tests: all runs of a stop share one limit', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, { 'tests /w/x/.git': 'npm test --prefix {dir}' })
  for (const d of ['a', 'b', 'c']) w.files.add(`/w/x/${d}/package.json`)
  await start($)
  for (const d of ['a', 'b', 'c']) await edit($, `/w/x/${d}/x.ts`)
  w.suite = async c => (await w.clock.advance(c.endsWith(' a') ? 100_000 : 80_000), GREEN)
  expect(await stop($)).toBeUndefined()
  expect(w.limits.filter(([c]) => c.startsWith('sh ')).map(([, ms]) => ms)).toEqual([180_000, 80_000])
})

test('tests: what waits runs at the next stop', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  for (const over of [
    { last_assistant_message: 'Shall I go on?' },
    { permission_mode: 'plan' },
    ...['subagent', 'teammate', 'workflow'].map(type => ({ background_tasks: [{ id: '1', type, status: 'running', description: '' }] })),
  ])
    expect(await stop($, over)).toBeUndefined()
  w.beneath = { block: 'Commit first.' }
  expect(await stop($)).toBe('Commit first.')
  w.beneath = {}
  expect(w.suites).toEqual([])
  await stop($, { background_tasks: [{ id: '1', type: 'shell', status: 'running', description: '' }] })
  expect(w.suites).toEqual([RAN])
})

test('tests: never in a headless session, nor in one that is a check itself', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  for (const attended of ['0', undefined, new Error('no data folder')] as const) {
    w.attended = attended
    expect(await stop($)).toBeUndefined()
  }
  w.attended = '1'
  await begin($, 'Simplify feat/x')
  await edit($)
  expect(await stop($)).toBeUndefined()
  expect(w.suites).toEqual([])
})

test('tests: while another chat runs some, a stop waits three seconds and leaves them for the next', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, { ...SET, 'tests running': { until: T0 + 60_000 } })
  await start($)
  await edit($)
  w.suite = () => red()
  let isOver = false
  const waiting = stop($).finally(() => (isOver = true))
  await w.clock.advance(2_900)
  expect(isOver).toBe(false)
  await w.clock.advance(100)
  expect(await waiting).toBeUndefined()
  expect(w.suites).toEqual([])
  await w.clock.advance(60_000)
  expect(await stop($), 'the other chat died: its time is over').toContain('are red')
})

test('tests: the other chat is done while a stop waits', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, { ...SET, 'tests running': { until: T0 + 1_500 } })
  await start($)
  await edit($)
  const waiting = stop($)
  await w.clock.advance(2_000)
  await waiting
  expect(w.suites).toEqual([RAN])
})

test('tests: no other chat gets in while they run', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  let other: Promise<string | undefined> | undefined
  w.suite = async () => {
    await w.clock.advance(170_000)
    other ??= stop($)
    await w.clock.advance(3_000)
    return red()
  }
  await start($)
  await edit($)
  expect(await stop($)).toContain('are red')
  expect(await other).toBeUndefined()
  expect(w.suites, 'also when they take almost three minutes').toEqual([RAN])
  await edit($)
  await stop($)
  expect(w.suites.length, 'given back').toBe(2)
})

test('tests: files that came with a commit count, in the worktree where it was made; one setting for all worktrees', async ($, on) => {
  const w = world(on, { '/w/x': solo(), '/w/t': solo({ branch: 'fix', git: '/w/x/.git', head: 't1' }) }, SET)
  await start($)
  ;(w.repos['/w/t'] as Repo).wrote = ['src/by-script.ts']
  await commit($, w, 't2', { top: '/w/t', command: 'cd /w/t && git commit -m x', over: { agentId: 'a1' } })
  await stop($)
  expect(w.suites).toEqual(['/w/t: npm test'])
  expect(w.calls.find(c => c.includes('--since')), 'only what this command committed').toContain(`log --since=@${T0 / 1000} --format= --name-only --no-renames -z t2 --`)
  ;(w.repos['/w/t'] as Repo).wrote = ['README.md']
  await commit($, w, 't3', { top: '/w/t', command: 'cd /w/t && git commit -m x' })
  await stop($)
  expect(w.suites.length).toBe(1)
})

test('tests: red ones go before the next check, green ones let it be told', async ($, on) => {
  const w = world(on, undefined, SET)
  await start($)
  await edit($)
  w.suite = () => red()
  const text = await stop($)
  expect(text).toContain('are red')
  expect(text).not.toContain('no review yet')
  w.suite = () => GREEN
  await edit($)
  expect(await stop($)).toContain('no review yet')
})

test('tests: a worktree that is gone, or a git that fails, holds nothing up', async ($, on) => {
  const w = world(on, { '/w/x': solo(), '/w/t': solo({ git: '/w/x/.git' }) }, SET)
  await start($)
  await edit($, '/w/t/a.ts')
  delete w.repos['/w/t']
  expect(await stop($)).toBeUndefined()
  w.calls.length = 0
  await stop($)
  expect(w.calls, 'nobody asks for the worktree again').toEqual([])
  w.files.add('/w/x')
  await edit($)
  w.isBroken = true
  expect(await stop($)).toBeUndefined()
  expect(w.suites).toEqual([])
  w.isBroken = false
  await stop($)
  expect(w.suites, 'a git that did not answer forgets nothing').toEqual([RAN])
})

test('the command of a repository and the lock are no records of branches: they outlive the sweep, and a review is recorded beside them', async ($, on) => {
  const w = world(on, undefined, { ...SET, 'tests running': { until: 0 } })
  const asked: string[] = []
  w.fault = (_c, cwd = '') => void (cwd.includes('tests ') && asked.push(cwd))
  await start($)
  await w.clock.advance(40 * DAY)
  await start($)
  expect(await type($, 'tests')).toContain('`npm test`')
  await edit($)
  expect(await report($, await spawn($, 'Review', { prompt: 'Review feat/x.' }), 'READY')).toContain(DONE)
  await sh($, MERGE)
  expect(asked, 'no key of the tests is looked up as a repository').toEqual([])
})

test('tests: a fix in a file that git does not know is seen after a red run, one in a folder of such files too', async ($, on) => {
  const w = world(on, { '/w/x': solo({ untracked: { 'new/a.ts': 1 } }) }, SET)
  const files = (w.repos['/w/x'] as Repo).untracked as Record<string, number>
  await start($)
  await edit($, '/w/x/new/a.ts')
  w.suite = () => red()
  await stop($)
  await stop($)
  expect(w.suites.length, 'nothing changed').toBe(1)
  files['new/a.ts'] = 2
  await stop($)
  expect(w.suites.length, 'written by a shell command').toBe(2)
  files['new/b.ts'] = 3
  await stop($)
  expect(w.suites.length, 'another one beside it').toBe(3)
  files['new/b.ts'] = 4
  await stop($)
  expect(w.suites.length, 'not only the first is looked at').toBe(4)
  ;(w.repos['/w/x'] as Repo).head = 'c9'
  await stop($)
  expect(w.suites.length, 'a pull that leaves nothing uncommitted').toBe(5)
})

test('tests: where git cannot say what a checkout is like, a red run is not repeated until the next edit', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  w.suite = () => red()
  w.fault = c => (c.includes('--porcelain=v2') ? new Error('aborted: still running after 10000ms') : undefined)
  expect(await stop($)).toContain('are red')
  expect(await stop($)).toBeUndefined()
  expect(w.suites.length).toBe(1)
  await edit($)
  await stop($)
  expect(w.suites.length).toBe(2)
})

test('tests: another command runs at the next stop, although nothing changed in the checkout', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, { 'tests /w/x/.git': 'npm tset' })
  await start($)
  await edit($)
  w.suite = c => (c === 'npm tset' ? { exitCode: 127, stdout: '', stderr: 'sh: 1: npm: not found\n' } : GREEN)
  await stop($)
  await type($, 'tests npm test')
  await stop($)
  expect(w.suites).toEqual(['/w/x: npm tset', RAN])
})

test('tests: a lock that cannot be given back does not swallow a red result', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  w.suite = () => red()
  w.stuck = ['tests running']
  expect(await stop($)).toContain('are red')
})

test('tests: the lock is taken and given back only as it was read', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  w.onRead = async () => {
    // The first read is that of the command
    w.onRead = () => w.lockTo(T0 + 60_000)
  }
  const waiting = stop($)
  await w.clock.advance(3_000)
  await waiting
  expect(w.suites, 'another chat took it between the look and the write').toEqual([])
  await w.clock.advance(60_000)
  w.suite = async () => (await w.lockTo(T0 + 900_000), GREEN)
  await stop($)
  expect(w.suites).toEqual([RAN])
  expect((await w.lockOf())?.value, 'it ran out, and another chat has it now').toEqual({ until: T0 + 900_000 })
})

test('tests: files that a script wrote and Claude committed wait for a command that is set later', async ($, on) => {
  const w = world(on, { '/w/x': solo({ wrote: ['src/by-script.ts'] }) })
  await start($)
  await commit($, w, 'c2')
  await type($, 'tests npm test')
  await stop($)
  expect(w.suites).toEqual([RAN])
})

test('tests: on Windows they run in cmd', async ($, on) => {
  const w = world(on, { '/w/x': solo({ drive: 'C:' }) }, { 'tests /w/x/.git': 'npm test --prefix {dir}' })
  w.files.add('/w/x/own/package.json')
  await start($)
  await edit($, 'C:\\w\\x\\own\\a.ts')
  await stop($)
  expect(w.suites).toEqual(['/w/x: cmd npm test --prefix own & call exit %ERRORLEVEL%'])
  w.suite = () => ({ exitCode: 49, stdout: '', stderr: 'Der Befehl "npm" ist entweder falsch geschrieben oder\r\nkonnte nicht gefunden werden.\r\n\r\n' })
  await edit($, 'C:\\w\\x\\own\\a.ts')
  expect(await stop($), 'what is left there of 9009, which cmd says of a missing command').toBeUndefined()
})

test('tests: what is edited while they run is tested at the next stop', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  for (const path of ['/w/x/src/a.ts', '/w/x/src/b.ts']) {
    await edit($)
    w.suite = async () => (await edit($, path), GREEN)
    await stop($)
    w.suites.length = 0
    w.suite = () => GREEN
    await stop($)
    await stop($)
    expect(w.suites, path).toEqual([RAN])
  }
})

test('tests: green is only what is green in every folder, and no result forgets no failure', async ($, on) => {
  const w = world(on, { '/w/x': solo() }, { 'tests /w/x/.git': 'npm test --prefix {dir}' })
  for (const d of ['a', 'b']) w.files.add(`/w/x/${d}/package.json`)
  await start($)
  w.suite = () => red()
  await edit($, '/w/x/a/x.ts')
  await stop($)
  w.suite = c => (c.endsWith(' a') ? { exitCode: 127, stdout: '', stderr: 'sh: 1: npm: not found\n' } : GREEN)
  for (const d of ['a', 'b']) await edit($, `/w/x/${d}/x.ts`)
  expect(await stop($)).toBeUndefined()
  w.suite = () => red()
  await edit($, '/w/x/a/x.ts')
  const text = await stop($)
  expect(text).toContain('still red, with the same failure')
  expect(text, 'the second in a row').toContain('not held for this again')
})

test('tests: every checkout that was worked on is tested', async ($, on) => {
  const w = world(on, { '/w/x': solo(), '/w/t': solo({ branch: 'fix', git: '/w/x/.git' }) }, SET)
  await start($)
  await edit($)
  await edit($, '/w/t/a.ts')
  await stop($)
  expect(w.suites).toEqual([RAN, '/w/t: npm test'])
})

test('tests: a run in one repository forgets nothing of another that has no command yet', async ($, on) => {
  const w = world(on, { '/w/x': solo(), '/w/y': solo() }, SET)
  await start($)
  await edit($)
  await edit($, '/w/y/a.ts')
  await stop($)
  w.cwd = '/w/y'
  await type($, 'tests npm test')
  await stop($)
  expect(w.suites).toEqual([RAN, '/w/y: npm test'])
})

test('tests: the third red run does not ask for the next check either', async ($, on) => {
  const w = world(on, undefined, SET)
  await start($)
  w.suite = () => red()
  for (const words of ['are red', 'still red', undefined]) {
    await edit($)
    const text = await stop($)
    if (words) expect(text).toContain(words)
    else expect(text).toBeUndefined()
  }
})

// Presses Escape once the tests run: what a hook above has settled is over for those below
const escape = {
  name: 'escape',
  tier: 'prepend',
  register(on: On) {
    on('classic.Stop', async ($, e, next) => {
      if (e.last_assistant_message !== 'Cut.') return next(e)
      next(e).catch(() => {})
      while (!(await $.fs.exists('/cut')));
      return {}
    })
  },
} as const

test('tests: Escape during a run is as if nothing had run', { plugins: [escape] }, async ($, on) => {
  const w = world(on, { '/w/x': solo() }, SET)
  await start($)
  await edit($)
  w.suite = async () => {
    w.files.add('/cut')
    for (let n = 0; n < 500; n++) await undefined
    return red()
  }
  await stop($, { last_assistant_message: 'Cut.' })
  for (let n = 0; n < 1000; n++) await undefined
  expect(said(w)).toEqual([])
  w.suite = () => red()
  expect(await stop($)).toContain('are red')
  expect(w.suites).toEqual([RAN, RAN])
})

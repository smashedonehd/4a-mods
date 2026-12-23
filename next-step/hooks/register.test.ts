// Run: claude plugin test next-step
import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

type Repo = {
  branch: string
  head: string
  subject: string
  /** What the base lacks: `[path, lines]` */
  diff: [string, number][]
  /** Files changed between an older commit and the head */
  since: Record<string, string[]>
  isDirty?: boolean
  base?: string
  ahead?: number
}
const DAY = 24 * 3_600_000
const T0 = Date.parse('2026-12-20T10:00:00Z')
const repo = (over: Partial<Repo> = {}): Repo => ({ branch: 'feat/x', head: 'c1', subject: 'feat: x', diff: [['src/a.ts', 100]], since: {}, base: 'origin/dev', ahead: 1, ...over })

// The engine beneath: git and gh over a few made-up checkouts, by folder
function world(on: On, repos: Record<string, Repo> = { '/w/x': repo() }, stored = {}) {
  const w = {
    repos,
    cwd: Object.keys(repos)[0] as string,
    session: 's1',
    surfaces: ['desktop'] as string[],
    agents: [] as object[],
    pr: { number: 5, headRefName: 'feat/x', headRefOid: 'c1', state: 'OPEN' },
    calls: [] as string[],
    isBroken: false,
    /** What the shell command does before it returns */
    shell: (() => {}) as (command: string) => void,
    ran: [] as string[],
    shellResult: { result: {}, text: 'ok' } as object,
    spawned: 0,
    /** What the other Stop hooks answer */
    beneath: {} as object,
  }
  mock.clock(on, { now: T0 })
  mock.store(on, stored)
  const slashes = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
  on('process.run', (_$, e) => {
    const argv = [...e.argv]
    w.calls.push(argv.join(' '))
    const answer = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }) as never
    if (w.isBroken) throw new Error('spawn failed')
    if (argv[0] === 'gh') return answer(JSON.stringify(w.pr))
    let at = slashes(e.init?.cwd ?? w.cwd)
    const args = argv.slice(2)
    while (args[0] === '-C' || args[0] === '-c') {
      const [flag, value = ''] = args.splice(0, 2)
      if (flag === '-C') at = /^(?:[A-Za-z]:)?\//.test(value) ? slashes(value) : `${at}/${value}`
    }
    const top = Object.keys(w.repos).find(t => at === t || at.startsWith(`${t}/`))
    const r = top && w.repos[top]
    if (!r) return answer('', 128)
    const said = args.join(' ')
    if (said.startsWith('rev-parse HEAD')) return answer(`${r.head}\n${r.branch}\n${top}\n${top}/.git\n`)
    if (said.includes('refs/remotes/origin/dev')) return answer(r.base === 'origin/dev' ? 'b0\n' : '', r.base === 'origin/dev' ? 0 : 1)
    if (args[0] === 'symbolic-ref') return answer(r.base ? `${r.base}\n` : '', r.base ? 0 : 1)
    if (said.startsWith('rev-parse refs/heads/')) return answer(`${r.head}\n`)
    if (args[0] === 'log') return answer(`${r.head}\n${r.subject}\n`)
    if (args[0] === 'rev-list') return answer(`${r.ahead}\n`)
    if (args[0] === 'merge-base') return answer('b0\n')
    if (args[0] === 'cat-file') return answer('', said.includes(r.head) ? 0 : 1)
    if (args[0] === 'status') return answer(r.isDirty ? ' M src/a.ts\n' : '')
    if (args.includes('--numstat')) return answer(r.diff.map(([p, n]) => `${n}\t0\t${p}\0`).join(''))
    if (args.includes('-U0')) return answer('')
    if (args.includes('--name-only')) return answer((r.since[args[args.length - 3] ?? ''] ?? []).join('\0'))
    throw new Error(`no answer for ${said}`)
  })
  on('session.start', () => ({ cwd: '.' }) as never)
  on('session.cwd', () => ({ value: w.cwd }) as never)
  on('session.id', () => ({ value: w.session }) as never)
  on('session.model', () => ({ value: 'claude-opus-5-6' }) as never)
  on('session.surfaces', () => ({ value: w.surfaces }) as never)
  on('agent.list', () => ({ value: w.agents }) as never)
  on('ui.log', () => ({ value: undefined }) as never)
  on('tool.call', (_$, e) => {
    if (e.tool === 'Bash' || e.tool === 'PowerShell') {
      w.ran.push(e.command)
      w.shell(e.command)
      return w.shellResult as never
    }
    return { result: {}, text: 'ok' } as never
  })
  on('command.run', () => ({}) as never)
  on('agent.spawn', (_$, e) => ({ model: e.model ?? 'claude-opus-5-6', agentId: e.resume?.agentId ?? `a${++w.spawned}` }) as never)
  on('agent.report', (_$, e) => ({ text: e.text }) as never)
  on('classic.Stop', () => w.beneath as never)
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

test('after a commit Claude reads the plan, and again only when it differs', async ($, on) => {
  const w = world(on)
  await start($)
  const first = (await commit($, w, 'c2')).context
  expect(first?.length).toBe(1)
  expect(first?.[0]).toContain('feat/x has 100 code lines against origin/dev')
  expect(first?.[0]).toContain('1. one agent on Opus with high effort reviews feat/x')
  ;(w.repos['/w/x'] as Repo).diff = [['src/a.ts', 120]]
  expect((await commit($, w, 'c3')).context, 'the same plan').toBeUndefined()
  ;(w.repos['/w/x'] as Repo).diff = [['src/a.ts', 401]]
  expect((await commit($, w, 'c4')).context?.[0]).toContain('1. one agent on Sonnet simplifies')
  w.session = 's2'
  expect((await commit($, w, 'c5')).context?.length, 'a new conversation has not read it').toBe(1)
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
  expect(r.context?.[0]).toContain('feat/x has')
})

test('on Windows a commit after `cd /d/…`, the way Git Bash writes a drive', async ($, on) => {
  const w = world(on, { '/w/dev': repo({ branch: 'dev' }), '/w/x': repo() })
  w.cwd = 'D:\\w\\dev'
  await start($)
  expect((await commit($, w, 'c2', { command: 'cd /d/w/x && git commit -m x' })).context?.[0]).toContain('feat/x has')
})

test('a review by an agent: verdict, effort and model decide', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  let id = await spawn($, 'Review feat/x', { model: 'claude-sonnet-5' })
  expect(await report($, id, 'READY'), 'Sonnet on 100 lines').toContain('no review strong enough for that yet')
  id = await spawn($, 'Review feat/x')
  w.agents = [{ id, effort: 'high', lastRequest: { effort: 'low' } }]
  expect(await report($, id, 'READY'), 'the effort really sent').toContain('no review strong enough for that yet')
  id = await spawn($, 'Review feat/x')
  expect(await report($, id, '', { status: 'failed' })).toBe('')
  expect(await stop($), 'a failed run counts for nothing').toContain('no review strong enough for that yet')
  id = await spawn($, 'Review feat/x')
  w.agents = [{ id, effort: 'high' }]
  expect(await report($, id, 'Two bugs. NOT READY')).toContain('the last review said NOT READY. Next: fix')

  const r = w.repos['/w/x'] as Repo
  Object.assign(r, { head: 'c2', since: { c1: ['README.md'] } })
  expect(await stop($), 'text only after NOT READY').toContain(`the last verdict is still NOT READY. Next: the same reviewer (SendMessage to ${id}`)
  await spawn($, 'Look again', { resume: { agentId: id } })
  expect(await report($, id, 'READY'), 'resumed under any description').toContain('every check is done. Next: push, PR and merge')
  Object.assign(r, { head: 'c3', since: { c2: ['src/a.ts', 'from-dev.ts'] } })
  expect(await stop($)).toContain('changed since the last review: src/a.ts. Next')
  Object.assign(r, { head: 'c4', since: { c2: ['from-dev.ts', 'README.md'] } })
  expect(await stop($), 'only files of the branch’s own diff').toContain('every check is done')
})

test('the step is not asked for while such a check runs', async ($, on) => {
  world(on)
  await start($)
  await edit($, undefined, 'a7')
  const id = await spawn($, 'Review feat/x')
  expect(await report($, 'a7', 'Built.')).toBe('Built.')
  await report($, id, 'READY')
  expect(await report($, 'a7', 'Built.')).toContain('every check is done')
})

test('checks belong to the branch their prompt names, or to none', async ($, on) => {
  world(on, { '/w/x': repo(), '/w/y': repo({ branch: 'feat/y' }) })
  await start($)
  await edit($)
  await edit($, '/w/y/b.ts')
  expect(await report($, await spawn($, 'Review'), 'READY'), 'none named').toBe('READY')
  expect(await report($, await spawn($, 'Review', { prompt: 'Look at feat/y.' }), 'READY')).toContain('feat/y')
  expect(await report($, await spawn($, 'Review', { cwd: '/w/x' }), 'READY')).toContain('feat/x')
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
  expect(text).toContain('next-step: feat/x (100 code lines against origin/dev): no review yet. Next: one agent on Opus')
  expect(text).toContain('simply end the turn')
  expect(text?.split('\n').length).toBe(2)
  expect(await stop($)).toBeUndefined()
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  expect(await stop($, { stop_hook_active: true }), 'the same step again in a turn already sent on').toBeUndefined()
  expect(await stop($), 'a new head').toContain('no review yet')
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
  expect(await stop($, { background_tasks: [{ id: '1', type: 'subagent', status: 'running', description: '' }] })).toBeUndefined()
  w.surfaces = []
  expect(await stop($), 'a session that draws nowhere').toBeUndefined()
  w.surfaces = ['terminal']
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

test('a merge is denied once for a head, then goes through and is recorded', async ($, on) => {
  const w = world(on)
  await start($)
  await edit($)
  const merge = 'rtk proxy gh pr merge 5 --merge'
  const first = await sh($, merge)
  expect(first.deny).toContain('no review yet')
  expect(first.deny).toContain('PR #5 was not merged for that')
  expect(w.ran).toEqual([])
  w.shell = () => void (w.pr.state = 'MERGED')
  expect((await sh($, merge)).isError).toBeUndefined()
  expect(w.ran).toEqual([merge])
  expect(await stop($), 'this head was merged').toBeUndefined()
  ;(w.repos['/w/x'] as Repo).head = 'c2'
  expect(await stop($), 'work after the merge').toContain('no review yet')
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

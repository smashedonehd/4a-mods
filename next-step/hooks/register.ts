import type { CommandRunInput, EngineInterface, Register } from 'claude-code'

import { kindOf, nameIn, namedIn, namesPr, sessionKind, skillKind, verdictOf, type Local } from './checks'
import { generatedIn, isCode, isOnlyBase, isSensitive, ownIn, parseNumstat, type Changed, type Own as OwnDiff } from './files'
import { findWork, type Dirs, type Merge } from './shell'
import { due, dueReason, isForLater, isLocked, isPressing, isQuiet, lastReview, lockText, LONG, modelsText, openReview, passRanges, reminder, stepKey, stepText, type Check, type Facts } from './step'

type Branch = { repo: string; branch: string }
type Watched = Branch & { top: string }
/** What `$.store` keeps of one branch. */
type Held = { checks: Check[]; merged?: string; /** The head that the person lets be merged as it is */ skipped?: string; at: number; /** A chat here edited or committed on it, not only reviewed it */ isWorkedOn?: true; /** The commit it is counted from (startOf); '' when that is the base, absent as long as nobody worked on it */ from?: string }
type Checker = { kind: Check['kind']; model: string; commit: string; begun: number; owner: Branch; isRunning: boolean }

/** This session itself, when it was started as a check. */
type Own = { kind: Check['kind']; /** Its name and every prompt it was given */ asked: string; /** When it was last asked something */ askedAt?: number; /** `askedAt` of the last command; none since the last record */ begun?: number }

const RUN_MS = 10_000
/** One of the writers at work gets in each time, so this is also how many may write at once */
const WRITE_TRIES = 25
const KEEP_MS = 30 * 24 * 3_600_000
const QUESTION = /\?[\s"'*_`)\]”“»]*$/

// The branches this session worked on, by keyOf
const watched = new Map<string, Watched>()
// Folders of edited files already looked at, and the branch each led to; emptied when git may have switched one
const folders = new Map<string, string | undefined>()
// The branch each subagent worked on last, and the subagents that are checks themselves
const worked = new Map<string, string>()
const checkers = new Map<string, Checker>()
let own: Own | undefined
// The last commit of every subagent on a branch, by `<agent id> <branch key>`, with no id in a session that is a check. A review of one's own work is none, and a simplify pass ends there
const authors = new Map<string, string>()
// What this conversation was told; every key starts with its session id, so /clear starts afresh
const said = new Set<string>()
const lastTold = new Map<string, string>()
const lastStop = new Map<string, string>()
// The merge that was denied last, by session id: the head of the pull request, and the local one at that time
const lastDenied = new Map<string, { owner: Branch; head: string; local?: string }>()

const keyOf = (b: Branch) => `${b.repo}\n${b.branch}`

// An error of the mod's own must not reach the turn, the commit or the merge
const attempt = async <T>($: EngineInterface, work: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await work()
  } catch (err) {
    $.ui.log(`next-step: ${String(err)}`, { to: 'debug' })
    return undefined
  }
}

const run = async ($: EngineInterface, argv: string[], cwd?: string, stdin?: string): Promise<string> => {
  const r = await $.process.run(argv, { cwd, stdin, timeoutMs: RUN_MS })
  if (r.exitCode !== 0) throw new Error(`${argv.slice(0, 4).join(' ')} exited ${r.exitCode}`)
  return r.stdout
}
const git = ($: EngineInterface, cwd: string, args: string[], stdin?: string) => run($, ['git', '--no-optional-locks', ...args], cwd, stdin)

/** The checkout a folder is in; undefined outside a repository and on a detached head. */
const placeOf = async ($: EngineInterface, cwd: string, dirs: Dirs = []): Promise<(Watched & { head: string }) | undefined> => {
  const isWindows = /^[A-Za-z]:/.test(cwd)
  const into = dirs.flatMap(d => ['-C', isWindows ? d.replace(/^\/([a-z])(?:\/|$)/i, '$1:/') : d])
  const out = await git($, cwd, [...into, 'rev-parse', 'HEAD', '--abbrev-ref', 'HEAD', '--path-format=absolute', '--show-toplevel', '--git-common-dir']).catch(() => '')
  const [head, branch, top, repo] = out.trim().split(/\r?\n/)
  if (!head || !branch || !top || !repo || branch === 'HEAD') return undefined
  return { head, branch, top, repo: repo.replace(/^[a-z]:/, d => d.toUpperCase()) }
}

const isRelated = ($: EngineInterface, repo: string, base: string, ref: string) => git($, repo, ['merge-base', `refs/remotes/${base}`, ref]).then(() => true, () => false)

/** `origin/dev`, else the remote's default branch; neither when `ref` has no history in common with it. */
const usualBase = async ($: EngineInterface, repo: string, ref: string): Promise<string | undefined> => {
  if (await isRelated($, repo, 'origin/dev', ref)) return 'origin/dev'
  const home = (await git($, repo, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']).catch(() => '')).trim()
  return home && home !== 'origin/dev' && (await isRelated($, repo, home, ref)) ? home : undefined
}

/** Where neither will do: the upstream of the branch, else that of the main checkout. Its own copy on the remote comes last, and makes it a base branch itself. */
const upstreamOf = async ($: EngineInterface, repo: string, ref: string, branch?: string): Promise<string | undefined> => {
  // `repo` is the .git of the main checkout, whose branch has the star
  const heads = (await git($, repo, ['for-each-ref', '--format=%(HEAD)%00%(refname:short)%00%(upstream:short)', 'refs/heads']).catch(() => '')).split(/\r?\n/).map(l => l.split('\0'))
  const upstreams = [heads.find(h => h[1] === branch), heads.find(h => h[0] === '*')].flatMap(h => h?.[2] || [])
  for (const base of upstreams) if (base !== `origin/${branch}` && (await isRelated($, repo, base, ref))) return base
  return upstreams.find(base => base === `origin/${branch}`)
}

const baseOf = async ($: EngineInterface, repo: string, ref = 'HEAD', branch?: string) => (await usualBase($, repo, ref)) ?? (await upstreamOf($, repo, ref, branch))

/** Changes what is kept of a branch, whatever another session writes meanwhile; false, and a line in the log, when that did not work. */
const keep = async ($: EngineInterface, key: string, change: (held: Held) => void): Promise<boolean> => {
  for (let n = 0; n < WRITE_TRIES; n++) {
    const { value, version } = await $.store.get(key, { isVersioned: true })
    const held = (value as Held | undefined) ?? { checks: [], at: 0 }
    change(held)
    held.at = await $.clock.now()
    if ((await $.store.set(key, held, { ifVersion: version })).isSet) return true
  }
  $.ui.log(`next-step: lost a record of ${key.slice(key.indexOf('\n') + 1)}, others kept writing it`, { to: 'debug' })
  return false
}

/** The branch that was checked out before a piece of work, and its head. */
type Was = { branch: string; head: string }

const DIFF = ['-M', '--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/']
const NUMSTAT = [...DIFF, '--numstat', '-z']
/** What `diff-tree --stdin` is fed: each range as its commit, then what it is compared with. */
const pairs = (ranges: string[][]) => ranges.map(([seen, to]) => `${to} ${seen}\n`).join('')

/**
 * The commit a branch is counted from that has long been worked on when it is first seen here, or has only an upstream
 * to be compared with, as work that is collected and pushed: what it was before the work at hand. '' for any other.
 */
const startOf = async ($: EngineInterface, { repo, branch }: Branch, usual: string | undefined, was: Was): Promise<string> => {
  // A command may have switched branches before it committed
  const start = was.branch === branch ? was.head : (await git($, repo, ['merge-base', was.head, `refs/heads/${branch}`])).trim()
  if (!usual) return start
  return linesOf(parseNumstat(await git($, repo, ['diff', ...NUMSTAT, `${usual}...${start}`, '--'])), new Set()) > LONG ? start : ''
}

/** Watches the branch checked out at `place`, where work was just done on top of what was there before, unless nothing can ever be due on it. */
const watch = async ($: EngineInterface, place: Watched, was: Was): Promise<string | undefined> => {
  const key = keyOf(place)
  if (!watched.has(key)) {
    const ref = `refs/heads/${place.branch}`
    const usual = await usualBase($, place.repo, ref)
    const base = usual ?? (await upstreamOf($, place.repo, ref, place.branch))
    if (!base || base === `origin/${place.branch}`) return undefined
    const { from, checks = [] } = ((await $.store.get(key)) ?? {}) as Partial<Held>
    // Once and for all: a branch that grows long under these eyes was asked about in time
    const start = from ?? (checks.some(c => c.kind === 'simplify') ? '' : await attempt($, () => startOf($, place, usual, was)))
    await keep($, key, held => {
      held.isWorkedOn = true
      held.from ??= start
    })
  }
  watched.set(key, { repo: place.repo, branch: place.branch, top: place.top })
  return key
}

const linesOf = (files: readonly Changed[], generated: ReadonlySet<string>) => files.reduce((n, f) => n + (isCode(f.path, generated) ? f.lines : 0), 0)

type State = { facts: Facts; checks: Check[]; subject: string; isWorkedOn: boolean }

/** All that git and the records say of a branch, or of one commit of it. */
const stateOf = async ($: EngineInterface, { repo, branch }: Branch, ref = `refs/heads/${branch}`): Promise<State> => {
  const key = keyOf({ repo, branch })
  const { checks: kept = [], merged, skipped, isWorkedOn = false, from } = ((await $.store.get(key)) ?? {}) as Partial<Held>
  // One that committed on the branch since is not to be asked again: its next review would not count
  const checks = kept.map(c => (authors.has(`${c.agent} ${key}`) ? { ...c, agent: undefined } : c))
  const base = await baseOf($, repo, ref, branch)
  const [head = '', subject = ''] = (await git($, repo, ['log', '-1', '--format=%H%n%s', ref, '--'])).split('\n')
  const facts: Facts = { branch, base, head, from: from || undefined, merged, skipped, ahead: 0, lines: 0, sensitive: [], changed: [], changedLines: 0 }
  const state = { facts, checks, subject, isWorkedOn }
  if (!base) return state
  const commits = (await git($, repo, ['rev-list', '--topo-order', '--parents', `${base}..${head}`, '--'])).split(/\r?\n/).filter(Boolean).map(l => l.split(' '))
  facts.ahead = commits.length
  if (due(facts, checks) === 'none') return state
  /** A commit, all that is behind it on the branch, and where that leaves the base. */
  const behind = (commit: string) => {
    const found = new Set([commit])
    for (const [c = '', ...parents] of commits) if (found.has(c)) for (const p of parents) found.add(p)
    return found
  }
  /** The commits of the base that one of the branch goes back to: as long as they are the same, only the branch changed anything. */
  const rootsOf = (commit: string) => {
    const found = behind(commit)
    for (const [c = ''] of commits) found.delete(c)
    return [...found].sort().join()
  }
  // The last commit that the branch has in common with the one it is counted from: that one itself, unless it was amended or rebased since
  let fork = facts.from
  if (fork && !commits.some(([c]) => c === fork)) {
    fork = (await git($, repo, ['merge-base', fork, head])).trim()
    // Merged or pushed since: from where the branch leaves the base, as on any other
    if (fork === facts.from) facts.from = fork = (await git($, repo, ['merge-base', base, head])).trim()
  }
  const start = facts.from
  // What a check saw before that says nothing of what is new
  const old = fork ? behind(fork) : undefined
  const counted = (commit: string) => (start && old?.has(commit) ? start : commit)
  const parents = new Map(commits.map(([c = '', ...p]) => [c, p]))
  /** What was done on a branch with a start itself, in ranges that leave out what its merges brought in: that was asked about where it was made. Undefined when `seen` does not lead to `to`. */
  const ownRanges = (seen: string, to: string): string[][] | undefined => {
    const stop = seen === start ? fork : seen
    const ranges: string[][] = []
    let end = to
    for (let c = to; c !== stop; ) {
      const [next, ...merged] = parents.get(c) ?? []
      if (!next) return undefined
      if (merged.length) {
        if (end !== c) ranges.push([c, end])
        end = next
      }
      c = next
    }
    return end === stop ? ranges : [...ranges, [seen, end]]
  }
  /** The diff of `whole`, or of all of `ranges` in one go. */
  const read = (args: string[], whole: string[], ranges?: string[][]) =>
    ranges
      ? git($, repo, ['-c', 'core.quotePath=off', 'diff-tree', '--stdin', '--no-commit-id', '-r', ...args], pairs(ranges))
      : git($, repo, ['-c', 'core.quotePath=off', 'diff', ...args, ...whole, '--'])
  // The whole branch need not be read then, unless it was rebased since
  const fromStart = start ? ownRanges(start, head) : undefined
  const whole = [`${base}...${head}`]
  facts.hasMerges = !!fromStart && commits.some(([c = '', , merged]) => merged && !old?.has(c))
  const files = parseNumstat(await read(NUMSTAT, whole, fromStart))
  const generated = generatedIn(await read([...DIFF, '-U0'], whole, fromStart))
  if (fromStart && linesOf(files, generated) > LONG) {
    // So many lines in one commit are pages or drawings that were stored, not work: the count goes on behind the last such commit
    const single: string[][] = []
    for (let c = head; c !== fork; c = parents.get(c)?.[0] ?? '') {
      const [first, second] = parents.get(c) ?? []
      if (first && !second) single.push([first, c])
    }
    const each = await git($, repo, ['diff-tree', '--stdin', '-r', ...NUMSTAT], pairs(single))
    const stored = each.split(/(?:^|\0)(?=[\da-f]{40}\0)/).find(part => linesOf(parseNumstat(part.slice(41)), generated) > LONG)?.slice(0, 40)
    if (stored && (await keep($, key, held => void (held.from = stored)))) return stateOf($, { repo, branch }, ref)
  }
  const paths = new Set(files.map(f => f.path))
  const owns = new Map<string, Promise<Map<string, OwnDiff>>>()
  const ownAt = (commit: string) => {
    const own = owns.get(commit) ?? git($, repo, ['diff', ...DIFF, '-U3', '--full-index', `${base}...${commit}`, '--']).then(ownIn, () => new Map())
    owns.set(commit, own)
    return own
  }
  const since = async (from: string, till = head) => {
    const [seen, to] = [counted(from), counted(till)]
    const ranges = start ? ownRanges(seen, to) : undefined
    const all = parseNumstat(await read(['--no-renames', '--no-ext-diff', '--no-textconv', '--numstat', '-z'], [seen, to], ranges)).filter(
      f => paths.has(f.path) && (isCode(f.path, generated) || isSensitive(f.path, generated)),
    )
    // After a merge of the base or a rebase its lines are in there too
    const [then, now] = ranges || !all.length || rootsOf(seen) === rootsOf(to) ? [] : await Promise.all([ownAt(seen), ownAt(to)])
    const own = all.filter(f => !isOnlyBase(then?.get(f.path), now?.get(f.path)))
    return { changed: [...new Set(own.map(f => f.path))], changedLines: linesOf(own, generated) }
  }
  const all = start && !fromStart ? await since(start) : { changed: [...paths], changedLines: linesOf(files, generated) }
  // Nothing but merges, a rebase, or a pull request that is behind: nothing in it is new
  if (start && !all.changed.length) facts.from = head
  facts.lines = all.changedLines
  facts.sensitive = all.changed.filter(p => isSensitive(p, generated))
  const last = lastReview(checks)?.commit
  if (last && last !== head) {
    // Not the open review, so its commit may be gone
    facts.last = await attempt($, async () => {
      const lines = start ? (await since(start, last)).changedLines : linesOf(parseNumstat(await read(NUMSTAT, [`${base}...${last}`])), generated)
      return { commit: last, lines, changedLines: (await since(last)).changedLines }
    })
  }
  const pass = passRanges(checks)
  if (pass) {
    // Its commit may be gone too, after a rebase: then the pass stands
    const linesIn = (ranges: typeof pass.work) => Promise.all(ranges.map(async r => (await since(r.from, r.to)).changedLines))
    facts.sincePass = await attempt($, async () => ({ lines: (await linesIn(pass.work)).reduce((a, b) => a + b, 0), fixes: await linesIn(pass.fixes) }))
  }
  const seen = openReview(facts, checks)?.commit
  return seen && seen !== head ? { ...state, facts: { ...facts, ...(await since(seen)) } } : state
}

const toldKey = async ($: EngineInterface, what: string) => `${await $.session.id()}\n${what}`
/** True the first time this conversation is told of it. */
const isNews = async ($: EngineInterface, what: string): Promise<boolean> => {
  const key = await toldKey($, what)
  return !said.has(key) && !!said.add(key)
}

const headOf = async ($: EngineInterface, { repo, branch }: Branch) => (await git($, repo, ['rev-parse', `refs/heads/${branch}`])).trim()

const localsOf = async ($: EngineInterface, repo: string): Promise<Local[]> => {
  const base = await baseOf($, repo)
  if (!base) return []
  const branches = new Map<string, Local>()
  // Sorted by name, so the local heads come first
  for (const l of (await git($, repo, ['for-each-ref', '--format=%(refname)%00%(worktreepath)', 'refs/heads', 'refs/remotes/origin'])).split(/\r?\n/)) {
    const [, isLocal, branch] = /^refs\/(?:(heads)|remotes\/origin)\/([^\0]+)/.exec(l) ?? []
    if (!branch || branch === 'HEAD' || branches.has(branch)) continue
    branches.set(branch, { repo, branch, top: l.split('\0')[1] || undefined, isBase: base === `origin/${branch}`, isRemote: !isLocal })
  }
  return [...branches.values()]
}

/** The repository at hand, then those of the watched branches. */
const reposNear = (place?: Branch) => [...(place ? [place.repo] : []), ...[...watched.values()].map(w => w.repo)]

/** Every branch the mod knows: of the repository at hand, of the watched ones and of those with a record. */
const localsNear = async ($: EngineInterface, here?: Branch): Promise<Local[]> => {
  const stored = (await $.store.keys()).map(k => k.slice(0, k.indexOf('\n')))
  const repos = new Set([...reposNear(here), ...stored])
  return (await Promise.all([...repos].map(r => localsOf($, r).catch(() => [])))).flat()
}

/** The branch a check is about: the one its prompt names, else the one of its folder; null as namedIn says it, and for a pull request. */
const ownerOf = async ($: EngineInterface, text: string, folder: string | undefined): Promise<Branch | null | undefined> => {
  const here = folder === undefined ? undefined : await placeOf($, folder)
  const locals = await localsNear($, here)
  const named = namedIn(locals, text, here?.repo, reposNear(here))
  if (named === undefined && namesPr(text)) return null
  const owner = named === undefined ? locals.find(l => l.repo === here?.repo && l.branch === here.branch && !l.isBase) : named
  // A branch that is only reviewed here is somebody else's to finish
  if (owner?.top && ((await $.store.get(keyOf(owner))) as Held | undefined)?.isWorkedOn) await watch($, { repo: owner.repo, branch: owner.branch, top: owner.top }, { branch: owner.branch, head: await headOf($, owner) })
  return owner
}

/** A skill's review or simplify pass, run by the model or typed; it says nothing of its verdict. */
const bySkill = async <T>($: EngineInterface, name: string, args: string, agentId: string | undefined, go: () => Promise<T>, isDone: (r: T) => boolean): Promise<T> => {
  const kind = skillKind(name)
  // In a session that is a check the skill is only a part of it
  if (!kind || own) return go()
  const check = await attempt($, async () => {
    // The session's folder says nothing of what a subagent works on
    const folder = agentId ? watched.get(worked.get(agentId) ?? '')?.top : await $.session.cwd()
    let owner = await ownerOf($, args, folder)
    // Simplify is for the work at hand; a review may be about anything
    if (owner === undefined && kind === 'simplify' && !agentId && watched.size === 1) owner = [...watched.values()][0]
    if (!owner) return undefined
    const model = agentId ? (await $.agent.list()).find(a => a.id === agentId)?.model : await $.session.model()
    return { owner, kind, model: model ?? '', commit: await headOf($, owner), begun: await $.clock.now() }
  })
  const r = await go()
  if (check && isDone(r)) {
    const { owner, ...rest } = check
    await attempt($, async () => {
      const done = await $.clock.now()
      await keep($, keyOf(owner), held => void held.checks.push({ ...rest, done }))
    })
  }
  return r
}

/** Records this session as the check it was started as; again after a later look, in place of the first record. */
const recordOwn = async ($: EngineInterface, self: Own, report: string): Promise<void> => {
  const verdict = self.kind === 'review' ? verdictOf(report) : undefined
  // No command: it only talked. No verdict, or a simplify pass that ends with a question: still at it, or a chat with such a name
  if (self.begun === undefined || (self.kind === 'review' ? !verdict : QUESTION.test(report))) return
  // Only what it was asked says which branch it is about: its report, its commands and its folder may be about others
  const owner = nameIn(await localsNear($, await placeOf($, await $.session.cwd())), self.asked)
  if (!owner || (self.kind === 'review' && authors.has(` ${keyOf(owner)}`))) return
  // The branch may have moved during the look: its reflog knows the head at the start
  const at = new Date(self.begun).toISOString()
  const seen = (await git($, owner.repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${owner.branch}@{${at}}`]).catch(() => '')).trim()
  const session = await $.session.id()
  const wrote = ` ${keyOf(owner)}`
  const check: Check = { kind: self.kind, session, model: await $.session.model(), commit: authors.get(wrote) || seen || (await headOf($, owner)), verdict, begun: self.begun, done: await $.clock.now() }
  authors.delete(wrote)
  await keep($, keyOf(owner), held => {
    const before = held.checks.find(c => c.session === session)
    // On the commit it refused, "READY once that is fixed" is no READY
    if (before?.verdict === 'NOT READY' && verdict === 'READY' && before.commit === check.commit) return
    held.checks = [...held.checks.filter(c => c !== before), check]
  })
  self.begun = undefined
}

type Pr = { number: number; headRefName: string; headRefOid: string; state: string }
const viewPr = async ($: EngineInterface, target: string | undefined, repo: string | undefined, cwd: string | undefined): Promise<Pr> =>
  JSON.parse(await run($, ['gh', 'pr', 'view', ...(target ? [target] : []), ...(repo ? ['--repo', repo] : []), '--json', 'number,headRefName,headRefOid,state'], cwd))

type Merging = { pr: Pr; /** What to ask gh for afterwards: a number says little in another repository's folder */ target: string; repo?: string; cwd?: string; owner: Branch }

/** The PR a merge command is about, when its branch has a record here. */
const mergingOf = async ($: EngineInterface, merge: Merge, cwd: string): Promise<Merging | undefined> => {
  const place = merge.dirs && (await placeOf($, cwd, merge.dirs))
  // A link says of itself which repository it is about
  const link = /^https?:/.test(merge.target ?? '') ? merge.target : undefined
  if (!place && !merge.repo && !link) return undefined
  const pr = await viewPr($, merge.target, merge.repo, place?.top)
  const branch = pr.headRefName
  // The records of every chat: the one that merges may never have worked there. Only those of this branch, as there are many
  const stored = new Set((await $.store.keys()).filter(k => k.endsWith(`\n${branch}`)).map(k => k.slice(0, k.indexOf('\n'))))
  for (const repo of new Set([...reposNear(place).filter(r => stored.has(r)), ...stored])) {
    const owner = { repo, branch }
    // The commit tells two repositories with a branch of the same name apart
    const isHere = await git($, repo, ['cat-file', '-e', `${pr.headRefOid}^{commit}`]).then(() => true, () => false)
    if (isHere) return { pr, target: link ?? String(pr.number), repo: merge.repo, cwd: place?.top, owner }
  }
  return undefined
}

const refusalOf = async ($: EngineInterface, { pr, owner }: Merging): Promise<string | undefined> => {
  // Merged on the web, say: gh has its own words for that
  if (pr.state === 'MERGED') return undefined
  const state = await stateOf($, owner, pr.headRefOid)
  const { facts, checks } = state
  if (!isLocked(facts, checks)) return undefined
  lastDenied.set(await $.session.id(), { owner, head: facts.head, local: await headOf($, owner).catch(() => undefined) })
  return `${(await stepNote($, owner, state)) ?? reminder(facts, checks)}\n${lockText(facts, checks, pr.number)}`
}

/**
 * Whether a person typed it here. `composer` alone does not say so: a script can feed it to a `claude -p`, which
 * nobody attends, and a terminal that Claude opened says it of the command it was started with.
 */
const isPerson = async ($: EngineInterface, origin: CommandRunInput['origin'] | undefined): Promise<boolean> =>
  origin?.kind === 'bridge' ||
  (origin?.kind === 'composer' && (await $.process.hookEnv()).CLAUDE_CODE_SESSION_ATTENDED === '1' && !(await $.env.get('CLAUDE_CODE_CHILD_SESSION')))

/** `/next-step skip [branch]`: lets the branch be merged as it is, at the commit it is at. The engine puts the mod's name before the answer. */
const skip = async ($: EngineInterface, { args, origin }: Pick<CommandRunInput, 'args' | 'origin'>): Promise<string> => {
  const [isSkip, name] = /^\s*skip(?:\s+(\S+))?\s*$/.exec(args) ?? []
  if (!isSkip) return '`/next-step skip [branch]` lets a branch be merged although a check is missing.'
  if (!(await isPerson($, origin))) return `Nothing was let through. Only the person can do that, by typing the command in a chat they opened themselves; this one came from "${origin?.kind}".`
  let one = lastDenied.get(await $.session.id())
  // Committed on since: what is let through is what there is now
  const now = one?.local && (await headOf($, one.owner).catch(() => undefined))
  if (one && now && now !== one.local) one = { owner: one.owner, head: now }
  if (!one || (name && one.owner.branch !== name)) {
    const here = await placeOf($, await $.session.cwd())
    const known = new Set(await $.store.keys())
    const all = (await localsNear($, here)).filter(l => !l.isBase && !l.isRemote && l.branch === (name ?? here?.branch) && known.has(keyOf(l)))
    const atHand = all.filter(l => l.repo === here?.repo)
    const [owner, another] = atHand.length || !name ? atHand : all
    if (!owner || another) return `Nothing was let through: ${another ? 'several repositories have' : 'no checks are kept of'} ${name ?? 'the branch checked out here'}. Name the branch behind \`skip\`.`
    one = { owner, head: await headOf($, owner) }
  }
  const { owner, head } = one
  const { facts, checks } = await stateOf($, owner, head)
  if (!isLocked(facts, checks)) return `${owner.branch} is not held back.`
  if (!(await keep($, keyOf(owner), held => void (held.skipped = head)))) throw new Error('the record could not be written')
  return `The person lets ${owner.branch} be merged as it is at ${head.slice(0, 9)}, though: ${dueReason(facts, checks)}. A new commit ends that.`
}

/** The step due on a branch, unless this conversation was told the same before. */
const stepNote = async ($: EngineInterface, owner: Branch, { facts, checks }: State, when?: string): Promise<string | undefined> => {
  const key = await toldKey($, keyOf(owner))
  const now = stepKey(facts, checks)
  if (due(facts, checks) === 'none' || lastTold.get(key) === now) return undefined
  lastTold.set(key, now)
  return stepText(facts, checks, when)
}

/** Said once to a chat that commits where nothing on the remote has a history in common with the branch. Without anything there it is a repository of one's own, which is no news. */
const blindNote = async ($: EngineInterface, place: Branch): Promise<string | undefined> => {
  if (!(await isNews($, `blind ${keyOf(place)}`)) || (await baseOf($, place.repo, `refs/heads/${place.branch}`, place.branch))) return undefined
  if (!(await git($, place.repo, ['for-each-ref', '--count=1', 'refs/remotes']).catch(() => ''))) return undefined
  return `next-step: ${place.branch}: this checkout cannot be compared, the branch has no history in common with the remote's main branch and no upstream. No check is asked for here and no merge is held back: decide yourself which checks the change needs.`
}

type StopNote = { text: string; isPressing: boolean }
const stopNote = async ($: EngineInterface, w: Watched, isContinued: boolean): Promise<StopNote | undefined> => {
  const place = await placeOf($, w.top)
  if (place?.branch !== w.branch || (await git($, w.top, ['status', '--porcelain']))) return undefined
  const state = await stateOf($, w)
  const { facts, checks, subject } = state
  const step = due(facts, checks)
  if (step === 'none' || isQuiet(facts, checks) || /^wip\b/i.test(subject)) return undefined
  // A turn that a Stop hook already sent on is not sent on for the same step again, even on a new commit
  const key = await toldKey($, keyOf(w))
  const pressing = isPressing(facts, checks)
  const sentOn = `${step} ${pressing}`
  if (isContinued && lastStop.get(key) === sentOn) return undefined
  // What can wait for the merge is told once, not at every new commit; on a branch that may never be merged so is the rest
  if (!(await isNews($, `stop ${keyOf(w)} ${facts.from || isForLater(facts, checks) ? stepKey(facts, checks) : `${facts.head} ${step}`}`))) return undefined
  lastStop.set(key, sentOn)
  // A check still missing is worth a reminder, a branch that is done is not
  const text = (await stepNote($, w, state)) ?? (step === 'ship' ? undefined : reminder(facts, checks))
  return text === undefined ? undefined : { text, isPressing: pressing }
}

export const register: Register = on => {
  // The next conversation watches what it works on itself
  on('session.end', ($, e, next) => {
    if (e.reason === 'clear') {
      watched.clear()
      folders.clear()
    }
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    await attempt($, () => $.command.register({ name: 'next-step', description: 'Let a branch be merged although a check is missing: skip [branch]', argumentHint: 'skip [branch]' }))
    await attempt($, async () => {
      const oldest = (await $.clock.now()) - KEEP_MS
      for (const key of await $.store.keys()) {
        const held = (await $.store.get(key)) as Held | undefined
        if (held && held.at < oldest) await $.store.delete(key)
      }
    })
    return next(e)
  })

  on('classic.SessionStart', ($, e, next) => {
    // Only a name given at the start (`claude -n 'Review …'`): a chat gets its title later
    const name = e.session_title ?? ''
    const kind = e.source === 'startup' ? sessionKind(name) : undefined
    if (e.source !== 'compact') own = kind && { kind, asked: name }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    // A helper's report comes as a prompt too: it asks for nothing, and the look at what the branch was then goes on
    if (own && e.origin.kind !== 'task-notification') {
      own.asked += `\n${e.text}`
      own.askedAt = await $.clock.now()
    }
    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    const text = modelsText(e.model)
    return text ? { sections: [...r.sections, { id: 'next-step:models', text, scope: 'session' }] } : r
  })

  on('tool.call', { tool: ['Edit', 'Write', 'NotebookEdit'] }, async ($, e, next) => {
    const r = await next(e)
    if (r.deny !== undefined || r.isError) return r
    // A reviewer edits only to try things out, which makes the branch nobody's work
    if (own?.kind === 'review' || (e.agentId && checkers.get(e.agentId)?.kind === 'review')) return r
    await attempt($, async () => {
      const path = e.tool === 'NotebookEdit' ? e.notebook_path : e.file_path
      const folder = path.replace(/[\\/][^\\/]*$/, '')
      if (!folders.has(folder)) {
        // A note or a log that git ignores is no work on the branch; other files beside it may be
        if (await git($, folder, ['check-ignore', '--quiet', '--', path]).then(() => true, () => false)) return
        const place = await placeOf($, folder)
        folders.set(folder, place && (await watch($, place, place)))
      }
      const key = folders.get(folder)
      if (key && e.agentId) worked.set(e.agentId, key)
    })
    return r
  })

  on('tool.call', { tool: 'Skill' }, ($, e, next) =>
    bySkill($, e.skill, e.args ?? '', e.agentId, () => next(e), r => r.deny === undefined && !r.isError),
  )
  on('command.run', { command: 'next-step' }, async ($, e) => ({ text: (await attempt($, () => skip($, e))) ?? 'That failed, and nothing was let through.' }))
  on('command.run', ($, e, next) => bySkill($, e.command, e.args, undefined, () => next(e), () => true))

  on('tool.call', { tool: ['Bash', 'PowerShell'] }, async ($, e, next) => {
    if (own) own.begun = own.askedAt
    const { commits, merges } = findWork(e.command, e.tool === 'PowerShell')
    if (!commits.length && !merges.length) {
      const r = await next(e)
      if (/\b(?:switch|checkout|worktree|branch)\b/.test(e.command)) folders.clear()
      return r
    }
    const cwd = (await attempt($, () => $.session.cwd())) ?? ''
    const merging: Merging[] = []
    for (const m of merges) {
      const found = await attempt($, () => mergingOf($, m, cwd))
      if (!found) continue
      const deny = await attempt($, () => refusalOf($, found))
      if (deny) return { deny }
      merging.push(found)
    }
    const places = commits.filter(dirs => dirs !== undefined)
    const before = await Promise.all(places.map(dirs => attempt($, () => placeOf($, cwd, dirs))))
    const r = await next(e)
    folders.clear() // a commit may follow a `git switch -c` in the same command
    const notes: string[] = []
    await attempt($, async () => {
      for (const { pr, target, repo, cwd: at, owner } of merging) {
        if ((await viewPr($, target, repo, at)).state !== 'MERGED') continue
        await keep($, keyOf(owner), held => void Object.assign(held, { merged: pr.headRefOid, checks: [], from: held.from && pr.headRefOid }))
        if (await isNews($, `merged ${keyOf(owner)} ${pr.headRefOid}`)) notes.push(`next-step: PR #${pr.number} is merged. Get it to where it is really used (pull, install or deploy) and check there that it works, before you call it done.`)
      }
      for (const [i, dirs] of places.entries()) {
        // The head tells whether the commit worked: a wrapper may have shortened the output
        const after = await placeOf($, cwd, dirs)
        if (!after || after.head === before[i]?.head) continue
        const key = await watch($, after, before[i] ?? after)
        if (!key) {
          const note = own || e.agentId ? undefined : await blindNote($, after)
          if (note) notes.push(note)
          continue
        }
        if (e.agentId) worked.set(e.agentId, key)
        if (own || e.agentId) authors.set(`${own ? '' : e.agentId} ${key}`, after.head)
        else {
          const state = await stateOf($, after)
          const note = isQuiet(state.facts, state.checks) ? undefined : await stepNote($, after, state, 'When the work on it is finished, not before')
          if (note) notes.push(note)
        }
      }
    })
    return notes.length && r.deny === undefined ? { ...r, context: [...(r.context ?? []), ...notes] } : r
  })

  on('agent.spawn', async ($, input, next) => {
    // A chat on a dearer family than Opus passes it on to nobody by default
    const isOpen = input.model === undefined && !input.fork && !input.resume && input.provider.plugin === 'engine' && /^(?:general-purpose|claude)$/.test(input.subagentType)
    const e = isOpen && !/opus|sonnet|haiku/i.test(input.parentModel) ? { ...input, model: 'opus' } : input
    const known = e.resume && checkers.get(e.resume.agentId)
    const kind = known?.kind ?? kindOf(e.description, e.name, e.subagentType)
    const begun = await attempt($, async () => {
      const owner = kind && (known?.owner ?? (await ownerOf($, e.prompt, e.cwd ?? (await $.session.cwd()))))
      return owner && { kind, owner, commit: await headOf($, owner), begun: await $.clock.now() }
    })
    const r = await next(e)
    // A pass that goes on ends where its new commits do
    if (begun?.kind === 'simplify' && r.agentId) authors.delete(`${r.agentId} ${keyOf(begun.owner)}`)
    if (begun && r.agentId) checkers.set(r.agentId, { ...begun, model: r.model, isRunning: true })
    return r
  })

  on('agent.report', async ($, e, next) => {
    const r = await next(e)
    if (own) return r
    const line = await attempt($, async () => {
      const checker = checkers.get(e.agentId)
      if (checker) checker.isRunning = false
      if (e.status !== 'completed') return undefined
      const wrote = checker && authors.get(`${e.agentId} ${keyOf(checker.owner)}`)
      if (checker && !(checker.kind === 'review' && wrote)) {
        const { kind, model, commit, begun } = checker
        const done = await $.clock.now()
        const check: Check = { kind, agent: e.agentId, model, commit: wrote ?? commit, verdict: kind === 'review' ? verdictOf(e.text) : undefined, begun, done }
        await keep($, keyOf(checker.owner), held => void held.checks.push(check))
      }
      const owner = checker?.owner ?? watched.get(worked.get(e.agentId) ?? '')
      if (!owner || e.parentAgentId || r.consumed !== undefined) return undefined
      const state = await stateOf($, owner)
      const step = due(state.facts, state.checks)
      // Not asked for again while such a check runs; one that never reports is known by its status
      const asked = step === 'simplify' ? 'simplify' : 'review'
      const live = new Set((await $.agent.list()).filter(a => /^(?:pending|running|waiting)$/.test(a.status)).map(a => a.id))
      const isUnderWay = [...checkers].some(([id, c]) => c.isRunning && live.has(id) && c.kind === asked && keyOf(c.owner) === keyOf(owner))
      return isUnderWay || !state.isWorkedOn || (!checker && isQuiet(state.facts, state.checks)) ? undefined : stepNote($, owner, state)
    })
    return line && r.consumed === undefined ? { ...r, text: `${r.text}\n\n${line}` } : r
  })

  on('classic.Stop', async ($, e, next) => {
    const r = await next(e)
    if (r.block !== undefined || r.preventContinuation || e.agent_id) return r
    if (e.background_tasks?.some(t => /agent|teammate|workflow/.test(t.type))) return r
    const self = own
    if (self) {
      await attempt($, () => recordOwn($, self, e.last_assistant_message ?? ''))
      return r
    }
    if (e.permission_mode === 'plan') return r
    if (QUESTION.test(e.last_assistant_message ?? '')) return r
    const notes = await attempt($, async () => {
      // Nobody attends a worker started with `claude -p`. Not told by `surfaces()`, empty in the desktop app too, nor by `$.env`, which a worker inherits from the app
      if (!watched.size || (await $.process.hookEnv()).CLAUDE_CODE_SESSION_ATTENDED !== '1') return []
      return Promise.all([...watched.values()].map(w => attempt($, () => stopNote($, w, e.stop_hook_active))))
    })
    const told = notes?.filter(t => t !== undefined) ?? []
    if (!told.length) return r
    return {
      ...r,
      block: `${told.map(t => t.text).join('\n')}\nIf ${told.every(t => t.isPressing) ? '' : 'the work on the branch is not finished, or '}your instructions give the checks to someone else, simply end the turn.`,
    }
  })
}

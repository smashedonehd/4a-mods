import { atom, read, update } from 'claude-code'
import type { CommandRunInput, EngineInterface, Register } from 'claude-code'
import type { Tests } from '../types'

import { kindOf, nameIn, namedIn, namesIn, namesPr, notesIn, renamedIn, sessionKind, skillKind, verdictOf, type Local } from './checks'
import { generatedIn, isCode, isOnlyBase, isSensitive, ownIn, parseNumstat, type Changed, type Own as OwnDiff } from './files'
import { findWork, type Dirs, type Merge } from './shell'
import { due, dueReason, isForLater, isLocked, isPressing, isQuiet, lastReview, lockText, LONG, modelsText, once, openReview, passRanges, quotedNames, reminder, stepKey, stepText, type Check, type Facts } from './step'
import { commandFor, failureKey, HOLDS, isBroken, isByFolder, isPlain, LIMIT_MS, outputOf, projectOf, reasonOf, redLine, redText, runName, shellFor, testsArgs, type Red } from './tests'

type Branch = { repo: string; branch: string }
type Watched = Branch & { top: string }
/** The checkout a folder is in; `prefix` is the folder from its top, with a slash behind it. */
type Place = Watched & { head: string; prefix: string }
/** What `$.store` keeps of one branch. */
type Held = {
  checks: Check[]
  merged?: string
  /** The head that the person lets be merged as it is */
  skipped?: string
  at: number
  /** A chat here edited or committed on it, not only reviewed it */
  isWorkedOn?: true
  /** On a long-lived branch the second it was first worked on here: its notes count what was written since. 0 on any other, absent as long as nobody worked on it */
  since?: number
  /**
   * The base on which all of the branch is new since then, so that a check of what is new saw all of it. The first look
   * that finds more than the notes show deletes it, until the next merge: a rewrite changes the dates, not what a check
   * was shown. Absent too where nobody knows
   */
  newOn?: string
  /** What it was compared with then, or when a merge was denied last: for when nothing else says so any more, and to know a prompt about all of it */
  base?: string
}
/** What a check is asked to look at. */
type Asked = { owner: Branch; isPartial?: true }
type Checker = Asked & { kind: Check['kind']; model: string; commit: string; begun: number; isRunning: boolean; /** It was asked about several branches last: its report is recorded for none */ isUnclear?: true }

/** This session itself, when it was started as a check. */
type Own = { kind: Check['kind']; /** Its name and every prompt it was given */ asked: string; /** When it was last asked something */ askedAt?: number; /** `askedAt` of the last command; none since the last record */ begun?: number }

const RUN_MS = 10_000
/** For the whole of a branch, which is read when a merge waits for it: to give up there is to let it through */
const WHOLE_MS = 60_000
/** One of the writers at work gets in each time, so this is also how many may write at once */
const WRITE_TRIES = 25
const KEEP_MS = 30 * 24 * 3_600_000
const QUESTION = /\?[\s"'*_`)\]”“»]*$/

// The branches this session worked on, by keyOf
const watched = new Map<string, Watched>()
// Folders of edited files already looked at, and the checkout and the branch each led to; emptied when git may have switched one
const folders = new Map<string, { place?: Place; key?: string }>()
// The branch each subagent worked on last, and the subagents that are checks themselves
const worked = new Map<string, string>()
const checkers = new Map<string, Checker>()
// What goes beside the call that started an agent, by the loop that made it; undefined is the main conversation
const besides = new Map<string | undefined, string[]>()
let own: Own | undefined
// The last commit of every subagent on a branch, by `<agent id> <branch key>`, with no id in a session that is a check. A review of one's own work is none, and a simplify pass ends there
const authors = new Map<string, string>()
// Single commits of long-lived branches that were looked at, by id: of one with over 5,000 lines its sensitive files, of any other nothing
const sized = new Map<string, Changed[] | undefined>()
// What this conversation was told; every key starts with its session id, so /clear starts afresh
const said = new Set<string>()
const lastTold = new Map<string, string>()
const lastStop = new Map<string, string>()
// What waits for the tests at the end of a conversation: /clear empties `$.state` before the next one starts in this process
let waiting: Tests['changed'] = {}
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

const run = async ($: EngineInterface, argv: string[], cwd?: string, stdin?: string, timeoutMs = RUN_MS): Promise<string> => {
  const r = await $.process.run(argv, { cwd, stdin, timeoutMs })
  if (r.exitCode !== 0) throw new Error(`${argv.slice(0, 4).join(' ')} exited ${r.exitCode}`)
  return r.stdout
}
const git = ($: EngineInterface, cwd: string, args: string[], stdin?: string, timeoutMs?: number) => run($, ['git', '--no-optional-locks', ...args], cwd, stdin, timeoutMs)

const isWindows = (folder: string) => /^[A-Za-z]:/.test(folder)

/** The checkout a folder is in; undefined outside a repository and on a detached head. */
const placeOf = async ($: EngineInterface, cwd: string, dirs: Dirs = []): Promise<Place | undefined> => {
  const into = dirs.flatMap(d => ['-C', isWindows(cwd) ? d.replace(/^\/([a-z])(?:\/|$)/i, '$1:/') : d])
  const out = await git($, cwd, [...into, 'rev-parse', 'HEAD', '--abbrev-ref', 'HEAD', '--path-format=absolute', '--show-toplevel', '--git-common-dir', '--show-prefix']).catch(() => '')
  const [head, branch, top, repo, prefix = ''] = out.trim().split(/\r?\n/)
  if (!head || !branch || !top || !repo || branch === 'HEAD') return undefined
  return { head, branch, top, prefix, repo: repo.replace(/^[a-z]:/, d => d.toUpperCase()) }
}

/** Whether the two have a commit in common. A git that fails or is too slow does not say, and must not be read as a no. */
const isRelated = async ($: EngineInterface, repo: string, base: string, ref: string): Promise<boolean> => {
  const { exitCode } = await $.process.run(['git', '--no-optional-locks', 'merge-base', base, ref], { cwd: repo, timeoutMs: RUN_MS })
  if (exitCode !== 0 && exitCode !== 1) throw new Error(`git merge-base exited ${exitCode}`)
  return exitCode === 0
}

/** A branch here or on a remote by its full name; `target` is what `origin/HEAD` stands for, `isHead` the one of the main checkout. */
type Ref = { name: string; upstream?: string; target?: string; isHead: boolean; top?: string }
const refsOf = async ($: EngineInterface, repo: string): Promise<Ref[]> =>
  // `repo` is the .git of the main checkout, whose branch has the star
  (await git($, repo, ['for-each-ref', '--format=%(refname)%00%(upstream)%00%(symref)%00%(HEAD)%00%(worktreepath)', 'refs/heads', 'refs/remotes']))
    .split(/\r?\n/)
    .map(l => l.split('\0'))
    .map(([name = '', upstream, target, star, top]) => ({ name, upstream, target, isHead: star === '*', top: top || undefined }))

const REMOTE = 'refs/remotes/'
/** Its short name, as far as it is there: a branch may have an upstream that is gone. */
const remoteIn = (refs: readonly Ref[], name = '') => (name.startsWith(REMOTE) && refs.some(r => r.name === name) ? [name.slice(REMOTE.length)] : [])
/** `origin/dev`, then the remote's default branch. */
const usualIn = (refs: readonly Ref[]) => [...new Set([`${REMOTE}origin/dev`, refs.find(r => r.name === `${REMOTE}origin/HEAD`)?.target].flatMap(name => remoteIn(refs, name)))]

/**
 * What a branch is compared with: the first of the usual ones that has history in common with it. Where none has, its
 * upstream, else that of the main checkout. Its own copy on the remote comes last, and makes it a base branch itself.
 */
const baseOf = async ($: EngineInterface, repo: string, refs: readonly Ref[], ref: string, branch?: string): Promise<{ base: string; isUsual: boolean } | undefined> => {
  const isWith = (base: string) => isRelated($, repo, REMOTE + base, ref)
  for (const base of usualIn(refs)) if (await isWith(base)) return { base, isUsual: true }
  const upstreams = [refs.find(r => r.name === `refs/heads/${branch}`), refs.find(r => r.isHead)].flatMap(r => remoteIn(refs, r?.upstream))
  for (const base of upstreams) if (base !== `origin/${branch}` && (await isWith(base))) return { base, isUsual: false }
  return upstreams.includes(`origin/${branch}`) ? { base: `origin/${branch}`, isUsual: false } : undefined
}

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

const TESTS = 'tests '
/** The command of a repository, in one store with the branches (keyOf) */
const testsKey = (repo: string) => TESTS + repo
/** Taken while a chat runs tests, for all chats of this computer; nobody else's key, as a repository goes by its whole path */
const LOCK = `${TESTS}running`
/** The keys of the branches that have a record. */
const branchKeys = async ($: EngineInterface) => (await $.store.keys()).filter(k => !k.startsWith(TESTS))

const DIFF = ['-M', '--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/']
const NUMSTAT = [...DIFF, '--numstat', '-z']
const PATCH = [...DIFF, '-U0']
/** Before a diff, so that a path with diacritics is read as it is */
const UNQUOTED = ['-c', 'core.quotePath=off']

/** `at` is the second it was written, which an amend and a rebase leave as it was. */
type Commit = { id: string; at: number; parents: string[] }
/** What a branch has and its base has not, the head first. */
const commitsOf = async ($: EngineInterface, repo: string, base: string, head: string): Promise<Commit[]> =>
  [...(await git($, repo, ['rev-list', '--topo-order', '--parents', '--format=%at', `${base}..${head}`, '--'])).matchAll(/^commit (\S+)(.*)\r?\n(\d+)/gm)].map(([, id = '', parents = '', at]) => ({ id, at: Number(at), parents: parents.split(' ').filter(Boolean) }))

/** A commit and those of a branch that it goes back to, with the ones of the base that they start from. */
const behind = (commits: readonly Commit[], id: string): Set<string> => {
  const found = new Set([id])
  for (const c of commits) if (found.has(c.id)) for (const p of c.parents) found.add(p)
  return found
}

/** What a branch was before `since`: the parent of the first commit on its own line that was written later, else its head. */
const startOf = (commits: readonly Commit[], since: number): string | undefined => {
  const byId = new Map(commits.map(c => [c.id, c]))
  let start = commits[0]?.id
  for (let c = commits[0]; c; c = byId.get(c.parents[0] ?? '')) if (c.at >= since) start = c.parents[0]
  return start
}

/** Whether a branch had grown long before the work at hand. */
const isLong = async ($: EngineInterface, repo: string, base: string, ref: string, since: number): Promise<boolean> => {
  const commits = await commitsOf($, repo, base, ref)
  const start = startOf(commits, since)
  if (!commits.some(c => c.id === start)) return false
  const read = (args: string[]) => git($, repo, [...UNQUOTED, 'diff', ...args, `${base}...${start}`, '--'])
  // A diff that is too slow to be read is not one of a few generated files
  const [stat, patch] = await Promise.all([read(NUMSTAT), read(PATCH).catch(() => '')])
  return linesOf(parseNumstat(stat), generatedIn(patch)) > LONG
}

/** Watches the branch checked out at `place`, where work was done that began at `began`, unless nothing can ever be due on it. */
const watch = async ($: EngineInterface, place: Watched, began?: number): Promise<string | undefined> => {
  const key = keyOf(place)
  if (!watched.has(key)) {
    const ref = `refs/heads/${place.branch}`
    const { checks = [], since: known, base: before } = ((await $.store.get(key)) ?? {}) as Partial<Held>
    // A git that does not say it leaves the branch without a start, never without its record: then a merge would go through
    const found = await refsOf($, place.repo).then(refs => baseOf($, place.repo, refs, ref, place.branch)).catch(() => null)
    const base = found?.base ?? before
    if (found !== null && (!base || base === `origin/${place.branch}`)) return undefined
    const now = Math.floor((began ?? (await $.clock.now())) / 1000)
    // Once and for all: a branch that grows long under these eyes was asked about in time. One with an upstream only is where work is collected and pushed
    const since = known ?? (checks.some(c => c.kind === 'simplify') ? 0 : found && (await attempt($, async () => (!found.isUsual || (await isLong($, place.repo, found.base, ref, now)) ? now : 0))))
    // With only an upstream to compare it with, all of it may be new
    const isNew = known === undefined && since && found && (await attempt($, async () => (await commitsOf($, place.repo, found.base, ref)).every(c => c.at >= since)))
    await keep($, key, held => {
      held.isWorkedOn = true
      if (isNew && held.since === undefined) held.newOn = base
      held.since ??= since ?? undefined
      held.base = base
    })
  }
  watched.set(key, { repo: place.repo, branch: place.branch, top: place.top })
  return key
}

const linesOf = (files: readonly Changed[], generated: ReadonlySet<string>) => files.reduce((n, f) => n + (isCode(f.path, generated) ? f.lines : 0), 0)

type State = { facts: Facts; checks: Check[]; subject: string; isWorkedOn: boolean }

/**
 * All that git and the records say of a branch, or of one commit of it. On a long-lived one only what is new there is read,
 * which is quick; `isWhole` reads all of it, for a merge: where the count begins may keep a note back, never let a merge through.
 */
const stateOf = async ($: EngineInterface, { repo, branch }: Branch, { ref = `refs/heads/${branch}`, isWhole = false } = {}): Promise<State> => {
  const key = keyOf({ repo, branch })
  const { checks: kept = [], merged, skipped, isWorkedOn = false, since = 0, newOn, base: before } = ((await $.store.get(key)) ?? {}) as Partial<Held>
  // One that committed on the branch since is not to be asked again: its next review would not count
  const checks = kept.map(c => (authors.has(`${c.agent} ${key}`) ? { ...c, agent: undefined } : c))
  const base = (await baseOf($, repo, await refsOf($, repo), ref, branch))?.base ?? before
  const [head = '', subject = ''] = (await git($, repo, ['log', '-1', '--format=%H%n%s', ref, '--'])).split('\n')
  const facts: Facts = { branch, base, head, merged, skipped, ahead: 0, lines: 0, sensitive: [], changed: [], changedLines: 0 }
  const state = { facts, checks, subject, isWorkedOn }
  if (!base) return state
  const commits = await commitsOf($, repo, base, head)
  facts.ahead = commits.length
  if (since && !isWhole) facts.from = startOf(commits, since)
  /** What the notes leave out: work from before the start, what a merge brought in, and a commit of over 5,000 lines */
  const isLeftOut = (c: Commit) => c.at < since || c.parents.length > 1 || !!sized.get(c.id)
  // A check that began before the merge which made the branch new was asked about what was new then
  const isNew = newOn === base && !commits.some(isLeftOut) && !checks.some(c => c.isPartial && (c.begun ?? Infinity) < since * 1000)
  facts.isWhole = isWhole && !!since && !isNew
  // What was merged last is still there until the base is fetched, or after a squash the branch reset, but had its checks
  const mergedLast = behind(commits, merged ?? '')
  if (newOn && (newOn !== base || commits.some(c => isLeftOut(c) && !mergedLast.has(c.id)))) await keep($, key, held => void delete held.newOn)
  if (due(facts, checks) === 'none') return state
  const start = facts.from
  const byId = new Map(commits.map(c => [c.id, c]))
  /** The commits of the base that one of the branch goes back to: as long as they are the same, only the branch changed anything. */
  const rootsOf = (commit: string) => {
    const found = behind(commits, commit)
    for (const c of commits) found.delete(c.id)
    return [...found].sort().join()
  }
  /**
   * What was done on a long-lived branch itself, in ranges without its merges, what is older than its start, and commits of
   * over 5,000 lines on their own: pages or drawings that were stored. Of those only the sensitive files are left, and what
   * waited before them. Undefined when `seen` does not lead to `to`.
   */
  const ownWork = (seen: string, to: string): { ranges: string[][]; stored: Changed[] } | undefined => {
    const ranges: string[][] = []
    const stored: Changed[] = []
    let end = to
    for (let c = to; c !== seen; ) {
      const commit = byId.get(c)
      const next = commit?.parents[0]
      if (!next) return undefined
      if (isLeftOut(commit)) {
        if (end !== c) ranges.push([c, end])
        stored.push(...(sized.get(c) ?? []))
        end = next
      }
      c = next
    }
    return { ranges: end === seen ? ranges : [...ranges, [seen, end]], stored }
  }
  /** The diffs of all ranges in one go; each is given by its end first. */
  const inRanges = (args: string[], ranges: string[][]) => git($, repo, [...UNQUOTED, 'diff-tree', '--stdin', '-r', ...args], ranges.map(([from, to]) => `${to} ${from}\n`).join(''))
  const diffOf = (args: string[], ...range: string[]) => git($, repo, [...UNQUOTED, 'diff', ...args, ...range, '--'], undefined, isWhole ? WHOLE_MS : RUN_MS)
  const whole = `${base}...${head}`
  const work = start ? ownWork(start, head) : undefined
  const read = (args: string[]) => (work ? inRanges(args, work.ranges) : diffOf(args, whole))
  const [patch, stat] = await Promise.all([read(PATCH), read(NUMSTAT)])
  const generated = generatedIn(patch)
  let files = [...parseNumstat(stat), ...(work?.stored ?? [])]
  if (start) {
    const unknown = commits.filter(c => c.parents.length === 1 && c.at >= since && !sized.has(c.id))
    if (unknown.length && linesOf(files, generated) > LONG) {
      for (const c of unknown) sized.set(c.id, undefined)
      for (const part of (await inRanges(NUMSTAT, unknown.map(c => [c.parents[0] as string, c.id]))).split(/(?:^|\0)(?=[\da-f]{40,64}\0)/)) {
        const [id = ''] = part.split('\0', 1)
        const own = parseNumstat(part.slice(id.length + 1))
        if (linesOf(own, generated) > LONG) sized.set(id, own.filter(f => isSensitive(f.path, generated)))
      }
      // Once more without them
      if (unknown.some(c => sized.get(c.id))) return stateOf($, { repo, branch }, { ref })
    }
    facts.stored = commits.filter(c => c.at >= since && sized.get(c.id)).map(c => c.id)
  }
  facts.hasMerges = !!start && commits.some(c => c.parents.length > 1 && c.at >= since)
  if (facts.hasMerges) {
    // What was merged by squash on the web and came back with the base is new no more
    const left = new Set((await diffOf(['--name-only', '--no-renames', '-z'], whole)).split('\0'))
    files = files.filter(f => left.has(f.path))
  }
  const paths = new Set(files.map(f => f.path))
  const owns = new Map<string, Promise<Map<string, OwnDiff>>>()
  const ownAt = (commit: string) => {
    const own = owns.get(commit) ?? diffOf([...DIFF, '-U3', '--full-index'], `${base}...${commit}`).then(ownIn, () => new Map())
    owns.set(commit, own)
    return own
  }
  const changesSince = async (seen: string, to = head) => {
    const part = start ? ownWork(seen, to) : undefined
    const args = ['--no-renames', '--no-ext-diff', '--no-textconv', '--numstat', '-z']
    const all = [...parseNumstat(await (part ? inRanges(args, part.ranges) : diffOf(args, seen, to))), ...(part?.stored ?? [])].filter(f => paths.has(f.path) && (isCode(f.path, generated) || isSensitive(f.path, generated)))
    // After a merge of the base or a rebase its lines are in there too. On a long-lived branch only its own new files are looked at anyway
    const [then, now] = start || !all.length || rootsOf(seen) === rootsOf(to) ? [] : await Promise.all([ownAt(seen), ownAt(to)])
    const own = all.filter(f => !isOnlyBase(then?.get(f.path), now?.get(f.path)))
    return { changed: [...new Set(own.map(f => f.path))], changedLines: linesOf(own, generated) }
  }
  facts.lines = linesOf(files, generated)
  facts.sensitive = [...paths].filter(p => isSensitive(p, generated))
  const last = lastReview(facts, checks)?.commit
  if (last && last !== head) {
    // Not the open review, so its commit may be gone
    facts.last = await attempt($, async () => {
      const lines = start ? (await changesSince(start, last)).changedLines : linesOf(parseNumstat(await diffOf(NUMSTAT, `${base}...${last}`)), generated)
      return { commit: last, lines, changedLines: (await changesSince(last)).changedLines }
    })
  }
  const pass = passRanges(facts, checks)
  if (pass) {
    // Its commit may be gone too, after a rebase: then the pass stands
    const linesIn = (ranges: typeof pass.work) => Promise.all(ranges.map(async r => (await changesSince(r.from, r.to)).changedLines))
    facts.sincePass = await attempt($, async () => ({ lines: (await linesIn(pass.work)).reduce((a, b) => a + b, 0), fixes: await linesIn(pass.fixes) }))
  }
  const seen = openReview(facts, checks)?.commit
  return seen && seen !== head ? { ...state, facts: { ...facts, ...(await changesSince(seen)) } } : state
}

const toldKey = async ($: EngineInterface, what: string) => `${await $.session.id()}\n${what}`
/** True the first time this conversation is told of it. */
const isNews = async ($: EngineInterface, what: string): Promise<boolean> => {
  const key = await toldKey($, what)
  return !said.has(key) && !!said.add(key)
}

const headOf = async ($: EngineInterface, { repo, branch }: Branch) => (await git($, repo, ['rev-parse', `refs/heads/${branch}`])).trim()

const localsOf = async ($: EngineInterface, repo: string): Promise<Local[]> => {
  const refs = await refsOf($, repo)
  // The main checkout may be on a branch that has nothing in common with anything, or no commit yet: the others are to be known all the same
  const base = (await baseOf($, repo, refs, 'HEAD').catch(() => undefined))?.base ?? usualIn(refs)[0]
  if (!base) return []
  const branches = new Map<string, Local>()
  // Sorted by name, so the local heads come first
  for (const { name, top } of refs) {
    const [, isLocal, branch] = /^refs\/(?:(heads)|remotes\/origin)\/(.+)/.exec(name) ?? []
    if (!branch || branch === 'HEAD' || branches.has(branch)) continue
    branches.set(branch, { repo, branch, top, isBase: base === `origin/${branch}`, isRemote: !isLocal })
  }
  return [...branches.values()]
}

/** The repository at hand, then those of the watched branches. */
const reposNear = (place?: Branch) => [...(place ? [place.repo] : []), ...[...watched.values()].map(w => w.repo)]

/** Every branch the mod knows: of the repository at hand, of the watched ones and of those with a record. */
const localsNear = async ($: EngineInterface, here?: Branch): Promise<Local[]> => {
  const stored = (await branchKeys($)).map(k => k.slice(0, k.indexOf('\n')))
  const repos = new Set([...reposNear(here), ...stored])
  return (await Promise.all([...repos].map(r => localsOf($, r).catch(() => [])))).flat()
}

/** A prompt without the briefs and notes in Claude's own folder that git ignores there: where they lie says nothing of what a check is about. */
const withoutNotes = async ($: EngineInterface, text: string, locals: readonly Local[]): Promise<string> => {
  let said = text
  for (const top of locals.flatMap(l => l.top ?? [])) {
    const notes = notesIn(text, top)
    if (!notes.length) continue
    // It prints those it ignores; when it fails they all count as named
    const ignored = new Set((await git($, top, ['check-ignore', '--stdin', '-z'], notes.map(n => `${n.path}\0`).join('')).catch(() => '')).split('\0'))
    for (const n of notes) if (ignored.has(n.path)) said = said.replaceAll(n.said, ' ')
  }
  return said
}

/**
 * Whether a check of a long-lived branch is about no more than what is new there, as the notes ask for. All of it is meant
 * where the range from the base is named, as a denied merge asks for: with three dots, since `git log origin/dev..` is a
 * way to look around in any prompt.
 */
const asksPart = async ($: EngineInterface, owner: Branch, text: string): Promise<true | undefined> => {
  const { since, base } = ((await $.store.get(keyOf(owner))) ?? {}) as Partial<Held>
  return (since && !text.includes(`${base}...`)) || undefined
}

/** A check of `owner`, as `text` asks for it. */
const askedFor = async ($: EngineInterface, owner: Local, text: string): Promise<Asked> => {
  // Asked before the branch may get its start below: until then nobody is told to look at less than all of it
  const isPartial = await asksPart($, owner, text)
  // A branch that is only reviewed here is somebody else's to finish
  if (owner.top && ((await $.store.get(keyOf(owner))) as Held | undefined)?.isWorkedOn) await watch($, { repo: owner.repo, branch: owner.branch, top: owner.top })
  return { owner, isPartial }
}

/** The branch a check is about: the one its prompt names, else the one of its folder; null as namedIn says it, and for a pull request. */
const askedOf = async ($: EngineInterface, text: string, folder: string | undefined): Promise<Asked | null | undefined> => {
  const here = folder === undefined ? undefined : await placeOf($, folder)
  const locals = await localsNear($, here)
  const said = await withoutNotes($, text, locals)
  let named = namedIn(locals, said, here?.repo)
  // With nothing but notes there, a chat that works in that folder means it
  const near = reposNear(here)
  if (named === undefined && said !== text) named = namedIn(locals.filter(l => near.includes(l.repo)), text, here?.repo)
  if (named === undefined && namesPr(text)) return null
  const owner = named === undefined ? locals.find(l => l.repo === here?.repo && l.branch === here.branch && !l.isBase) : named
  return owner && askedFor($, owner, text)
}

/** The branch a check that ran before is about when it is asked again: the same one, unless the message names another by its own name; null when it names several, and until one is named after that. */
const askedAgain = async ($: EngineInterface, known: Checker, text: string): Promise<Asked | null> => {
  const { owner } = known
  const named = renamedIn(await localsNear($, owner), text, owner.repo)
  if (named === null || (!named && known.isUnclear)) return null
  if (named && keyOf(named) !== keyOf(owner)) return askedFor($, named, text)
  // One that went over all of the branch still speaks for all of it when it looks at a fix
  return { owner, isPartial: known.isPartial && (await asksPart($, owner, text)) }
}

/** A skill's review or simplify pass, run by the model or typed; it says nothing of its verdict. */
const bySkill = async <T>($: EngineInterface, name: string, args: string, agentId: string | undefined, go: () => Promise<T>, isDone: (r: T) => boolean): Promise<T> => {
  const kind = skillKind(name)
  // In a session that is a check the skill is only a part of it
  if (!kind || own) return go()
  const check = await attempt($, async () => {
    // The session's folder says nothing of what a subagent works on
    const folder = agentId ? watched.get(worked.get(agentId) ?? '')?.top : await $.session.cwd()
    let asked = await askedOf($, args, folder)
    // Simplify is for the work at hand; a review may be about anything
    const [one, another] = watched.values()
    if (asked === undefined && kind === 'simplify' && !agentId && one && !another) asked = { owner: one, isPartial: await asksPart($, one, args) }
    if (!asked) return undefined
    const model = agentId ? (await $.agent.list()).find(a => a.id === agentId)?.model : await $.session.model()
    return { ...asked, kind, model: model ?? '', commit: await headOf($, asked.owner), begun: await $.clock.now() }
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
  const check: Check = { kind: self.kind, session, model: await $.session.model(), commit: authors.get(wrote) || seen || (await headOf($, owner)), verdict, isPartial: await asksPart($, owner, self.asked), begun: self.begun, done: await $.clock.now() }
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
  const stored = new Set((await branchKeys($)).filter(k => k.endsWith(`\n${branch}`)).map(k => k.slice(0, k.indexOf('\n'))))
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
  const state = await stateOf($, owner, { ref: pr.headRefOid, isWhole: true })
  const { facts, checks } = state
  if (!isLocked(facts, checks)) return undefined
  const local = await headOf($, owner).catch(() => undefined)
  lastDenied.set(await $.session.id(), { owner, head: facts.head, local })
  // The range that the denial names is the one a prompt has to name (asksPart), also when the base is another one by now
  await attempt($, () => keep($, keyOf(owner), held => void (held.base = facts.base)))
  const apart = local && local !== facts.head ? `\nThe pull request is at ${facts.head.slice(0, 9)}, ${owner.branch} here at ${local.slice(0, 9)}: pull or push first, since a check is recorded for the commit that is here.` : ''
  return `${(await stepNote($, owner, state)) ?? reminder(facts, checks)}${apart}\n${lockText(facts, checks, pr.number)}`
}

/**
 * Whether a person typed it here. `composer` alone does not say so: a script can feed it to a `claude -p`, which
 * nobody attends, and a terminal that Claude opened says it of the command it was started with.
 */
const isPerson = async ($: EngineInterface, origin: CommandRunInput['origin'] | undefined): Promise<boolean> =>
  origin?.kind === 'bridge' ||
  (origin?.kind === 'composer' && (await $.process.hookEnv()).CLAUDE_CODE_SESSION_ATTENDED === '1' && !(await $.env.get('CLAUDE_CODE_CHILD_SESSION')))
const onlyPerson = (origin: CommandRunInput['origin'] | undefined) => `Only the person can do that, by typing the command in a chat they opened themselves; this one came from "${origin?.kind}".`

/** `/next-step skip [branch]`: lets the branch be merged as it is, at the commit it is at. The engine puts the mod's name before the answer. */
const skip = async ($: EngineInterface, { args, origin }: Pick<CommandRunInput, 'args' | 'origin'>): Promise<string> => {
  const [isSkip, name] = /^\s*skip(?:\s+(\S+))?\s*$/.exec(args) ?? []
  if (!isSkip) return '`/next-step skip [branch]` lets a branch be merged although a check is missing. `/next-step tests <command>` has the tests of this repository run when Claude is about to stop; `tests` alone shows the command, `tests off` ends it.'
  if (!(await isPerson($, origin))) return `Nothing was let through. ${onlyPerson(origin)}`
  let one = lastDenied.get(await $.session.id())
  // Committed on since: what is let through is what there is now
  const now = one?.local && (await headOf($, one.owner).catch(() => undefined))
  if (one && now && now !== one.local) one = { owner: one.owner, head: now }
  if (!one || (name && one.owner.branch !== name)) {
    const here = await placeOf($, await $.session.cwd())
    const known = new Set(await branchKeys($))
    const all = (await localsNear($, here)).filter(l => !l.isBase && !l.isRemote && l.branch === (name ?? here?.branch) && known.has(keyOf(l)))
    const atHand = all.filter(l => l.repo === here?.repo)
    const [owner, another] = atHand.length || !name ? atHand : all
    if (!owner || another) return `Nothing was let through: ${another ? 'several repositories have' : 'no checks are kept of'} ${name ?? 'the branch checked out here'}. Name the branch behind \`skip\`.`
    one = { owner, head: await headOf($, owner) }
  }
  const { owner, head } = one
  const { facts, checks } = await stateOf($, owner, { ref: head, isWhole: true })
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

/** Said once to a chat that commits where a branch has nothing to be compared with. Without anything on a remote it is a repository of one's own, which is no news. */
const blindNote = async ($: EngineInterface, { repo, branch }: Branch): Promise<string | undefined> => {
  const refs = await refsOf($, repo)
  if ((await baseOf($, repo, refs, `refs/heads/${branch}`, branch)) || !refs.some(r => r.name.startsWith(REMOTE)) || !(await isNews($, `blind ${repo}`))) return undefined
  return `next-step: ${branch}: this checkout cannot be compared: it has no origin/dev, no default branch of origin (origin/HEAD) and no upstream that shares history with the branch. No check is asked for here and no merge is held back: decide yourself which checks the change needs.`
}

const testsRun = atom({ plugin: 'next-step', key: 'tests' } as const, { changed: {}, reds: 0 } as Tests, { shape: 'tests-1' })

/** Changes what is noted of the tests, for as long as the conversation goes on, resumed too. The engine refuses that over 100,000 characters, which many files or failures make: then until the chat is closed. */
const noteTests = ($: EngineInterface, change: (t: Tests) => Tests): Promise<Tests> => update($, testsRun, change, { lasts: 'transcript' }).catch(() => update($, testsRun, change))

/** Notes what has to be tested before the turn ends, whether the repository has a command or not: the person may set one later. */
const changed = async ($: EngineInterface, { repo, top }: Place, paths: readonly string[]): Promise<void> => {
  const code = paths.filter(p => isCode(p, new Set()))
  if (code.length) await noteTests($, t => ({ ...t, changed: { ...t.changed, [top]: { repo, files: [...new Set([...(t.changed[top]?.files ?? []), ...code])], edits: (t.changed[top]?.edits ?? 0) + 1 } } }))
}

/** The files of the commits that a command made, which began at `began`: a script may have written them. */
const committed = async ($: EngineInterface, place: Place, began = 0): Promise<void> => {
  const names = await git($, place.top, ['log', `--since=@${Math.floor(began / 1000)}`, '--format=', '--name-only', '--no-renames', '-z', place.head, '--'])
  await changed($, place, names.split('\0').filter(Boolean))
}

/** Untracked files whose size and time are read, each by a call of its own; of any more only the names count */
const LOOSE_FILES = 300
/** What a run would find now: the command, the commit of the checkout and what is not committed there. Empty when git does not say, which counts as the same until the next edit. */
const lookOf = async ($: EngineInterface, top: string, command: string): Promise<string> => {
  const look = await attempt($, async () => {
    const [status, diff] = await Promise.all([git($, top, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']), git($, top, ['diff', ...DIFF, 'HEAD', '--'])])
    const loose = status.split('\0').filter(l => l.startsWith('? ')).slice(0, LOOSE_FILES)
    const stats = await Promise.all(loose.map(l => $.fs.stat(`${top}/${l.slice(2)}`).then(s => `${s.size} ${s.mtimeMs}`, () => '')))
    return git($, top, ['hash-object', '--stdin'], [command, status, diff, ...stats].join('\n'))
  })
  return look?.trim() ?? ''
}

const LOCK_TRIES = 4
/** The waits come out of the 10 seconds that a hook has for itself, the runs do not */
const LOCK_WAIT_MS = 1000

/** Keeps every other chat of this computer from running tests; the version to give back, undefined when another one has them. One whose chat died runs out. */
const lock = async ($: EngineInterface): Promise<number | undefined> => {
  for (let n = 0; n < LOCK_TRIES; n++) {
    if (n) await $.clock.sleep(LOCK_WAIT_MS)
    const { value, version } = await $.store.get(LOCK, { isVersioned: true })
    const now = await $.clock.now()
    if (((value as { until: number } | undefined)?.until ?? 0) > now) continue
    const taken = await $.store.set(LOCK, { until: now + LIMIT_MS + RUN_MS }, { ifVersion: version })
    if (taken.isSet) return taken.version
  }
  return undefined
}

type TestRun = { top: string; command: string; files: readonly string[]; /** The folder, where its name is not plain: then nothing runs */ refused?: string }

/** The runs that a checkout needs: one, or with `{dir}` one for each project folder with a changed file. A file in none starts no run. */
const runsIn = async ($: EngineInterface, top: string, files: readonly string[], command: string): Promise<TestRun[]> => {
  if (!isByFolder(command)) return [{ top, command, files }]
  const known = new Map<string, Promise<boolean>>()
  const exists = (path: string) => {
    const found = known.get(path) ?? $.fs.exists(`${top}/${path}`)
    known.set(path, found)
    return found
  }
  const dirs = await Promise.all(files.map(f => projectOf(f, exists)))
  return [...new Set(dirs)]
    .filter(dir => dir !== undefined)
    .map(dir => ({ top, files: files.filter((_, i) => dirs[i] === dir), ...(isPlain(dir) ? { command: commandFor(command, dir) } : { command, refused: dir }) }))
}

/**
 * Runs the project's tests over the code that changed since they were green. Undefined when that says nothing, else what
 * holds the stop: no text when they are red once too often for that.
 */
const testNote = async ($: EngineInterface, signal: AbortSignal): Promise<{ text?: string } | undefined> => {
  const before = await read($, testsRun)
  const runs: TestRun[] = []
  /** The files that wait no longer, by checkout; nothing runs for those in no project folder */
  const done = new Map<string, Set<string>>()
  const commands = new Map<string, string>()
  for (const [top, { repo, files, seen }] of Object.entries(before.changed)) {
    const command = (await $.store.get(testsKey(repo))) as string | undefined
    if (!command) continue
    // After a run that was not green there is nothing new to say of the same files
    if (seen !== undefined && seen === (await lookOf($, top, command))) continue
    const isThere = !!(await placeOf($, top))
    // A worktree may be gone by now; where git only did not answer, the next stop asks again
    if (!isThere && (await $.fs.exists(top))) continue
    const found = isThere ? await runsIn($, top, files, command) : []
    runs.push(...found)
    done.set(top, new Set(files.filter(f => !found.some(r => r.files.includes(f)))))
    commands.set(top, command)
  }
  if (!done.size) return undefined
  const version = runs.length ? await lock($) : undefined
  if (runs.length && version === undefined) return undefined
  const reds: Red[] = []
  let greens = 0
  try {
    const end = (await $.clock.now()) + LIMIT_MS
    for (const { top, command, files, refused } of runs) {
      if (refused !== undefined) {
        await sayOnce($, `${runName({ command, top })} was not started for the folder ${quotedNames([refused], 1, 160)}`, ', as a shell could read a command in that name')
        continue
      }
      const left = end - (await $.clock.now())
      if (left <= 0) break
      $.ui.status(`running ${command}`)
      const { argv, env } = shellFor(command, isWindows(top))
      const r = await $.process.run(argv, { cwd: top, env, timeoutMs: left }).catch(() => undefined)
      // The person pressed Escape: as if nothing had run
      if (signal.aborted) return undefined
      const what = runName({ command, top })
      if (!r) await sayOnce($, `${what} ${(await $.clock.now()) >= end ? `was stopped, as the tests of one turn get ${LIMIT_MS / 60_000} minutes` : 'could not be started'}`)
      else if (r.exitCode === 0) {
        greens++
        for (const f of files) done.get(top)?.add(f)
      } else if (isBroken(r.exitCode, outputOf(r), isWindows(top))) await sayOnce($, `${what} did not get to the tests`, ` (exit code ${r.exitCode}): ${reasonOf(r)}`)
      else reds.push({ ...r, command, top })
    }
  } finally {
    if (version !== undefined) {
      $.ui.status(undefined)
      // Left behind it runs out by itself; what the tests said must not be lost with it
      await attempt($, () => $.store.delete(LOCK, { ifVersion: version }))
    }
  }
  const looks = new Map<string, string>()
  for (const [top, files] of done) if (before.changed[top]?.files.some(f => !files.has(f))) looks.set(top, await lookOf($, top, commands.get(top) ?? ''))
  const failure = reds.length ? failureKey(reds) : undefined
  const isGreen = greens > 0 && greens === runs.filter(r => r.refused === undefined).length
  const { reds: count } = await noteTests($, t => ({
    changed: Object.fromEntries(
      Object.entries(t.changed).flatMap(([top, c]) => {
        // Edited while the tests ran: what they said may not be about that
        if (!done.has(top) || c.edits !== before.changed[top]?.edits) return [[top, c]]
        const files = c.files.filter(f => !done.get(top)?.has(f))
        return files.length ? [[top, { ...c, files, seen: looks.get(top) }]] : []
      }),
    ),
    reds: reds.length ? t.reds + 1 : isGreen ? 0 : t.reds,
    failure: isGreen ? undefined : (failure ?? t.failure),
  }))
  if (!reds.length) return undefined
  if (count <= HOLDS) return { text: redText(reds, failure === before.failure, count === HOLDS) }
  $.ui.log(`the tests are still red, and the turn ends all the same: ${reds.map(redLine).join('; ')}`)
  return {}
}

/** Tells the person why there is no result, once in a conversation: it holds nothing up. The engine puts the mod's name before the line. */
const sayOnce = async ($: EngineInterface, text: string, detail = ''): Promise<void> => {
  if (await isNews($, `tests ${text}`)) $.ui.log(`${text}${detail}. That counts as no result, and holds nothing up.`)
}

/** `/next-step tests [<command> | off]`: what runs in this repository, in every worktree of it. */
const setTests = async ($: EngineInterface, command: string | undefined, origin: CommandRunInput['origin'] | undefined): Promise<string> => {
  const place = await placeOf($, await $.session.cwd())
  if (!place) return 'No branch of a git repository is checked out in the folder of this chat.'
  const key = testsKey(place.repo)
  const says = (set: string) => `When Claude is about to stop after a change of code, \`${set}\` runs ${isByFolder(set) ? 'for each project folder with a change, from' : 'in'} the root of the checkout. That is set for the repository of ${place.top}.`
  if (!command) {
    const set = (await $.store.get(key)) as string | undefined
    return set ? says(set) : 'No tests are set for this repository. `/next-step tests <command>` sets them.'
  }
  if (!(await isPerson($, origin))) return `Nothing was changed. ${onlyPerson(origin)}`
  if (command === 'off') {
    await $.store.delete(key)
    return 'No tests run in this repository any more when Claude is about to stop.'
  }
  await $.store.set(key, command)
  return says(command)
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
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      watched.clear()
      folders.clear()
      await attempt($, async () => void (waiting = (await read($, testsRun)).changed))
    }
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    await attempt($, () => $.command.register({ name: 'next-step', description: 'Let a branch be merged although a check is missing: skip [branch]. Run the tests at the end of a turn: tests <command>', argumentHint: 'skip [branch] | tests [<command> | off]' }))
    await attempt($, async () => {
      const oldest = (await $.clock.now()) - KEEP_MS
      for (const key of await branchKeys($)) {
        const held = (await $.store.get(key)) as Held | undefined
        if (held && held.at < oldest) await $.store.delete(key)
      }
    })
    return next(e)
  })

  on('classic.SessionStart', async ($, e, next) => {
    // Only a name given at the start (`claude -n 'Review …'`): a chat gets its title later
    const name = e.session_title ?? ''
    const kind = e.source === 'startup' ? sessionKind(name) : undefined
    if (e.source !== 'compact') own = kind && { kind, asked: name }
    // What is to be tested still is, but nobody here has read of a red run
    if (e.source === 'clear') await attempt($, () => noteTests($, t => ({ ...t, changed: { ...waiting, ...t.changed } })))
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    // Only a new prompt of the person gives red tests their say again
    if (/^(?:composer|bridge)$/.test(e.origin.kind)) await attempt($, () => noteTests($, t => ({ ...t, reds: 0 })))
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
        folders.set(folder, { place, key: place && (await watch($, place)) })
      }
      const { place, key } = folders.get(folder) ?? {}
      if (place) await changed($, place, [place.prefix + path.slice(folder.length + 1)])
      if (key && e.agentId) worked.set(e.agentId, key)
    })
    return r
  })

  on('tool.call', { tool: 'Skill' }, ($, e, next) =>
    bySkill($, e.skill, e.args ?? '', e.agentId, () => next(e), r => r.deny === undefined && !r.isError),
  )
  on('command.run', { command: 'next-step' }, async ($, e) => {
    const tests = testsArgs(e.args)
    return { text: (await attempt($, () => (tests ? setTests($, tests.command, e.origin) : skip($, e)))) ?? `That failed, and nothing was ${tests ? 'changed' : 'let through'}.` }
  })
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
    const began = await attempt($, () => $.clock.now())
    const before = await Promise.all(places.map(dirs => attempt($, () => placeOf($, cwd, dirs))))
    const r = await next(e)
    folders.clear() // a commit may follow a `git switch -c` in the same command
    const notes: string[] = []
    await attempt($, async () => {
      for (const { pr, target, repo, cwd: at, owner } of merging) {
        if ((await viewPr($, target, repo, at)).state !== 'MERGED') continue
        const now = Math.floor((await $.clock.now()) / 1000)
        await keep($, keyOf(owner), held => void Object.assign(held, { merged: pr.headRefOid, checks: [], since: held.since && now, newOn: held.since ? held.base : undefined }))
        if (await isNews($, `merged ${keyOf(owner)} ${pr.headRefOid}`)) notes.push(`next-step: PR #${pr.number} is merged. Get it to where it is really used (pull, install or deploy) and check there that it works, before you call it done.`)
      }
      for (const [i, dirs] of places.entries()) {
        // The head tells whether the commit worked: a wrapper may have shortened the output
        const after = await placeOf($, cwd, dirs)
        if (!after || after.head === before[i]?.head) continue
        await attempt($, () => committed($, after, began))
        const key = await watch($, after, began)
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
    return notes.length && r.deny === undefined ? { ...r, context: [...(r.context ?? []), ...once(notes)] } : r
  })

  on('tool.call', { tool: ['Agent', 'SendMessage'] }, async (_$, e, next) => {
    const r = await next(e)
    const notes = besides.get(e.agentId) ?? []
    besides.delete(e.agentId)
    return notes.length && r.deny === undefined ? { ...r, context: [...(r.context ?? []), ...notes] } : r
  })

  on('agent.spawn', async ($, input, next) => {
    // A chat on a dearer family than Opus passes it on to nobody by default
    const isOpen = input.model === undefined && !input.fork && !input.resume && input.provider.plugin === 'engine' && /^(?:general-purpose|claude)$/.test(input.subagentType)
    const e = isOpen && !/opus|sonnet|haiku/i.test(input.parentModel) ? { ...input, model: 'opus' } : input
    const known = e.resume && checkers.get(e.resume.agentId)
    const kind = known?.kind ?? kindOf(e.description, e.name, e.subagentType)
    const begun = await attempt($, async () => {
      const asked = kind && (await (known ? askedAgain($, known, e.prompt) : askedOf($, e.prompt, e.cwd ?? (await $.session.cwd()))))
      return asked ? { kind, ...asked, commit: await headOf($, asked.owner), begun: await $.clock.now() } : undefined
    })
    const r = await next(e)
    // A pass that goes on ends where its new commits do
    if (begun?.kind === 'simplify' && r.agentId) authors.delete(`${r.agentId} ${keyOf(begun.owner)}`)
    if (begun && r.agentId) checkers.set(r.agentId, { ...begun, model: r.model, isRunning: true })
    // Least of all for the branch it was asked about before
    else if (known && r.agentId) Object.assign(known, { isRunning: false, isUnclear: true })
    if (kind === 'review' && !begun && !own && r.agentId)
      await attempt($, async () => {
        const here = known ? known.owner : await placeOf($, e.cwd ?? (await $.session.cwd()))
        const names = namesIn(await localsNear($, here), e.prompt)
        if (names.length > 1) besides.set(e.parentAgentId, [...(besides.get(e.parentAgentId) ?? []), `next-step: the review by ${r.agentId} names several branches (${quotedNames(names, 5, 120)}) and will be recorded for none of them. What counts is one reviewer for each branch, with "review" first in its description and the branch in its prompt.`])
      })
    return r
  })

  on('agent.report', async ($, e, next) => {
    const r = await next(e)
    if (own) return r
    const line = await attempt($, async () => {
      const last = checkers.get(e.agentId)
      if (last) last.isRunning = false
      const checker = last?.isUnclear ? undefined : last
      if (e.status !== 'completed') return undefined
      const wrote = checker && authors.get(`${e.agentId} ${keyOf(checker.owner)}`)
      if (checker && !(checker.kind === 'review' && wrote)) {
        const { kind, model, commit, begun, isPartial } = checker
        const done = await $.clock.now()
        const check: Check = { kind, agent: e.agentId, model, commit: wrote ?? commit, verdict: kind === 'review' ? verdictOf(e.text) : undefined, isPartial, begun, done }
        await keep($, keyOf(checker.owner), held => void held.checks.push(check))
      }
      const owner = checker?.owner ?? watched.get(worked.get(e.agentId) ?? '')
      if (!owner || e.parentAgentId || r.consumed !== undefined) return undefined
      // On its way to a merge that was denied, the chat is told what that still waits for
      const denied = lastDenied.get(await $.session.id())?.owner
      const state = await stateOf($, owner, { isWhole: !!checker && !checker.isPartial && !!denied && keyOf(denied) === keyOf(owner) })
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
    // Nobody attends a worker started with `claude -p`. Not told by `surfaces()`, empty in the desktop app too, nor by `$.env`, which a worker inherits from the app
    if ((await attempt($, () => $.process.hookEnv()))?.CLAUDE_CODE_SESSION_ATTENDED !== '1') return r
    const red = await attempt($, () => testNote($, next.signal))
    // While the tests are red the next check can wait
    if (red) return red.text ? { ...r, block: red.text } : r
    const notes = await attempt($, () => Promise.all([...watched.values()].map(w => attempt($, () => stopNote($, w, e.stop_hook_active)))))
    const told = notes?.filter(t => t !== undefined) ?? []
    if (!told.length) return r
    return {
      ...r,
      block: `${once(told.map(t => t.text)).join('\n')}\nIf ${told.every(t => t.isPressing) ? '' : 'the work on the branch is not finished, or '}your instructions give the checks to someone else, simply end the turn.`,
    }
  })
}

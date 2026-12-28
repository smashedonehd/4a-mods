// What is due on a branch, and the words for it

export type Check = {
  kind: 'simplify' | 'review'
  /** Whom SendMessage reaches; absent for a skill and a session of its own */
  agent?: string
  /** The session that was the check itself, by its id */
  session?: string
  model: string
  /** The head of the branch when a review began; where a simplify pass ended, when it committed its own changes */
  commit: string
  verdict?: 'READY' | 'NOT READY'
  /** Of a long-lived branch it was asked about no more than what is new there */
  isPartial?: true
  /** When it was asked to look and when it reported; absent in a record of 0.2.1 */
  begun?: number
  done?: number
}

export type Facts = {
  branch: string
  /** `origin/dev`, say; absent when there is no remote base */
  base?: string
  head: string
  /** For the notes, the commit a long-lived branch is counted from in place of the base: it was long when it was first seen here, or only has an upstream */
  from?: string
  /** Another branch, or the base, was merged into it since `from`; the lines are those without it */
  hasMerges?: boolean
  /** Commits since `from` of over 5,000 lines each, of which only the sensitive files are counted */
  stored?: readonly string[]
  /** All of such a branch, as a merge is judged: a check that was asked about what is new there has not seen it */
  isWhole?: boolean
  /** Commits that the base does not have */
  ahead: number
  /** The head that was merged last */
  merged?: string
  /** Added and deleted lines of code against the merge base, or since `from` */
  lines: number
  sensitive: readonly string[]
  /** Code and sensitive files of the branch's own diff that changed since the open review */
  changed: readonly string[]
  /** Added and deleted lines of code in them */
  changedLines: number
  /** Lines of code changed since the last simplify pass outside the fixes after a NOT READY, and in each of those; absent when that can't be told */
  sincePass?: { lines: number; fixes: readonly number[] }
  /** The head that the person lets be merged as it is */
  skipped?: string
  /** The commit of the last review when it is not the head, the lines of code the branch had there and those changed since */
  last?: { commit: string; lines: number; changedLines: number }
}

export type Step = 'none' | 'simplify' | 'review' | 'fix' | 'rereview' | 'ship'

const SMALL = 50
/** A piece of work: what is due over it is due before going on */
const LARGE = 400
/** New since the last simplify pass that is worth another one before the merge */
const PASS_AGAIN = 200
/** A branch over this when it is first seen here is counted from there: nobody goes over all of it any more */
export const LONG = 5000

const needsOpus = (f: Facts) => f.lines > SMALL || f.sensitive.length > 0
/** A review by Sonnet that was enough still is when only the small fixes after it took the branch over the line. */
const isStillEnough = (c: Check, f: Facts) =>
  c.verdict !== 'NOT READY' && !f.sensitive.length && c.commit === f.last?.commit && f.last.lines <= SMALL && f.last.changedLines <= SMALL
const isStrong = (c: Check, f: Facts) => !needsOpus(f) || !/haiku|sonnet/i.test(c.model) || isStillEnough(c, f)

/**
 * The reviews that count: a weak one may object, but not approve, and neither may one without a verdict where a
 * sensitive file is at stake.
 */
const counted = (f: Facts, checks: readonly Check[]) =>
  checks.filter(c => c.kind === 'review' && (c.verdict === 'NOT READY' || (isStrong(c, f) && (c.verdict || !f.sensitive.length))))

/** Whether a check began after another one had reported; two at the same time know nothing of each other. */
const isAfter = (c: Check, other: Check) => (c.begun ?? Infinity) >= (other.done ?? 0)
/** By the same agent or session; a skill, and an agent that may not be asked again, has neither. */
const isSame = (c: Check, other: Check) => (c.agent ?? c.session) !== undefined && c.agent === other.agent && c.session === other.session
/** Another reviewer's READY on the commit that was refused is a second opinion, not a look at the fix. */
const lifts = (c: Check, refusal: Check) => c.verdict === 'READY' && (isSame(c, refusal) || (c.commit !== refusal.commit && isAfter(c, refusal)))

/** The checks that saw all that the facts are about. One of what was new may lie on top of another, but saw nothing of what a merge brought in between. */
const ofAll = (f: Facts, checks: readonly Check[]) => (f.isWhole ? checks.filter(c => !c.isPartial) : checks)

/** The review a re-review goes on from: a NOT READY that no later review lifted, else the last one. */
export const openReview = (f: Facts, checks: readonly Check[]): Check | undefined => {
  const reviews = counted(f, checks)
  return reviews.findLast((c, i) => c.verdict === 'NOT READY' && !reviews.slice(i + 1).some(r => lifts(r, c))) ?? ofAll(f, reviews).at(-1)
}

export const lastReview = (f: Facts, checks: readonly Check[]): Check | undefined => ofAll(f, checks).filter(c => c.kind === 'review').at(-1)

/** The reviews between which a branch is fixed: every refusal, and the READY that lifts one. */
const turns = (checks: readonly Check[]) =>
  checks.reduce<Check[]>((found, c) => {
    const last = found.at(-1)
    return c.verdict === 'NOT READY' || (last?.verdict === 'NOT READY' && lifts(c, last)) ? [...found, c] : found
  }, [])

type Range = { from: string; to?: string }
/**
 * From where the last simplify pass left the branch, in ranges up to the head: the fixes of what a review refused,
 * from its NOT READY to the next verdict, and the work outside them.
 */
export const passRanges = (f: Facts, all: readonly Check[]): { from: string; isPartial?: true; work: Range[]; fixes: Range[] } | undefined => {
  const checks = ofAll(f, all)
  const at = checks.findLastIndex(c => c.kind === 'simplify')
  const pass = checks[at]
  if (!pass) return undefined
  const from = pass.commit
  const before = turns(checks.slice(0, at)).slice(-1)
  // A review that began while the pass still ran saw an older commit
  const looks = turns([...before, ...checks.slice(at + 1)]).map(c => (before.includes(c) || !isAfter(c, pass) ? { ...c, commit: from } : c))
  const ranges = [pass, ...looks].map((c, i) => ({ isFix: c.verdict === 'NOT READY', from: c.commit, to: looks[i]?.commit })).filter(r => r.from !== r.to)
  const only = (isFix: boolean) => ranges.filter(r => r.isFix === isFix).map(r => ({ from: r.from, to: r.to }))
  return { from, isPartial: pass.isPartial, work: only(false), fixes: only(true) }
}

/** Lines of code that no simplify pass has seen. Fixes after a review are none, unless they are a piece of work themselves. */
const unseen = (f: Facts, checks: readonly Check[]): number => {
  if (!passRanges(f, checks)) return f.lines
  const { lines, fixes } = f.sincePass ?? { lines: 0, fixes: [] }
  return fixes.reduce((n, fix) => (fix > LARGE ? n + fix : n), lines)
}

// A long branch goes by whole pieces only: there may be no merge to do the rest for
const needsSimplify = (f: Facts, checks: readonly Check[]) => unseen(f, checks) > (f.lines > LARGE && !f.from ? PASS_AGAIN : LARGE)

const isReviewed = (f: Facts, checks: readonly Check[]) => ofAll(f, counted(f, checks)).some(c => isStrong(c, f))

export const due = (f: Facts, checks: readonly Check[]): Step => {
  if (!f.base || f.base === `origin/${f.branch}` || !f.ahead || f.merged === f.head) return 'none'
  if (f.skipped === f.head) return 'ship'
  const open = openReview(f, checks)
  const isRefused = open?.verdict === 'NOT READY'
  if (isRefused && open.commit === f.head) return 'fix'
  if (!isRefused && f.from === f.head) return 'none'
  if (needsSimplify(f, checks)) return 'simplify'
  if (!isReviewed(f, checks)) return 'review'
  if (isRefused) return 'rereview'
  // Small fixes after a review need no other one
  return f.changedLines > SMALL || f.changed.some(p => f.sensitive.includes(p)) ? 'rereview' : 'ship'
}

/** Whether a merge is held back. */
export const isLocked = (f: Facts, checks: readonly Check[]): boolean => !['none', 'ship'].includes(due(f, checks))

/** Whether the step is due before going on: a whole piece of work waits for it, or for one behind it. */
export const isPressing = (f: Facts, checks: readonly Check[]): boolean =>
  isLocked(f, checks) && Math.max(unseen(f, checks), isReviewed(f, checks) ? f.changedLines : f.lines) > LARGE

/** Whether the step can wait for the merge, since an earlier pass or review stands until then. */
export const isForLater = (f: Facts, checks: readonly Check[]): boolean => {
  const step = due(f, checks)
  return !isPressing(f, checks) && (step === 'simplify' || step === 'rereview') && openReview(f, checks)?.verdict !== 'NOT READY'
}

/**
 * Whether only the merge need hear of the step: a branch counted from where it was first seen may never be merged, so
 * there less than a piece of work is worth no word, unless a review refused it or a sensitive file waits for one.
 */
export const isQuiet = (f: Facts, checks: readonly Check[]): boolean =>
  !!f.from &&
  !isPressing(f, checks) &&
  openReview(f, checks)?.verdict !== 'NOT READY' &&
  !(isReviewed(f, checks) ? f.changed.some(p => f.sensitive.includes(p)) : f.sensitive.length)

/** Tells two steps apart by what is to be done, not by line counts that move with every commit. */
export const stepKey = (f: Facts, checks: readonly Check[]): string => {
  const step = due(f, checks)
  const from = step === 'simplify' ? passRanges(f, checks)?.from : step === 'rereview' ? openReview(f, checks)?.commit : undefined
  return JSON.stringify([step, isPressing(f, checks), !!f.isWhole, from, ...(step === 'review' ? [needsOpus(f), f.sensitive, reason(step, f, checks)] : [])])
}

// Names come from the repository: quoted, on one line and short, so that none reads as an instruction
export const quotedNames = (names: readonly string[], most: number, length: number) =>
  names.slice(0, most).map(n => JSON.stringify(n.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?').slice(0, length))).join(', ') + (names.length > most ? ` and ${names.length - most} more` : '')
const listed = (paths: readonly string[]) => `files ${quotedNames(paths, 3, 120)}`

const size = (f: Facts) =>
  `${f.lines ? `${f.lines} code line${f.lines === 1 ? '' : 's'}` : 'text only'} ${f.from ? `since ${f.from.slice(0, 9)}, where the count of this branch begins${f.stored?.length ? `, without ${f.stored.map(c => c.slice(0, 9)).join(', ')}: over ${LONG} lines in one commit` : ''}` : `against ${f.base}`}`

const strongEnough = (f: Facts) => (needsOpus(f) ? 'Opus' : 'Sonnet')
/** The reviewer to go back to; none when it cannot be written to, or its READY would not count. */
const toAsk = (f: Facts, open: Check | undefined) => (open && isStrong(open, f) ? open.agent : undefined)

/** Whether the check asked for counts for all of the branch: at a merge, and where it goes on from a `last` that did. Then its prompt names the range, and its diff leaves out no merge. */
const isOfAll = (f: Facts, last?: Pick<Check, 'isPartial'>) => !!f.isWhole || (!!f.from && !!last && !last.isPartial)
/** Whether the open review saw only what is new, where all of the branch is judged: a look at its fix alone is not enough. */
const sawOnlyNew = (f: Facts, open: Check | undefined) => !!f.isWhole && !!open?.isPartial
/** What a prompt has to name to be about all of this branch. One called `master` is known by its folder only. */
const wholeOf = (f: Facts) => `\`${f.base}...${f.branch}\` and the folder of its checkout`
// How a new agent is known as a check of this branch (checks.ts)
const known = (kind: Check['kind'], f: Facts, isAll = !!f.isWhole) => `"${kind}" first in its description or name, ${isAll ? wholeOf(f) : f.from ? 'the branch and the folder of its checkout' : 'the branch'} in its prompt`

const COMPARES =
  ' It compares every new function, component and type with the whole project, the rest of the branch included: is it there already, is the same done in another way, does it fit the code around it; and it uses what is there.' +
  " It edits only this branch's code, reports what older code would need, and lists what it compared each with."
const VERDICT = 'READY (nothing of medium weight or worse is open; small findings listed) or NOT READY'
const LOOKS =
  ' Ask it to break the code and see tests fail, to run it twice, interrupted, with a missing value and with a lot of data, and to try real data, not only read.'
/** For the system prompt, so that it is known before a first fix too; the orders to fix say it again. */
export const testsText = 'If the project has tests, a fix of logic starts with a failing one there, not in a scratch script; then the fix makes it pass. It stays in the project, and no test is deleted or weakened just to get green; changes of look or text need none. Tell a subagent that fixes logic the same.'
const TESTED = ` ${testsText}`

/** The notes of several branches that are read together: what holds for every fix is said with the first. */
export const once = (notes: readonly string[]): string[] => {
  const first = notes.findIndex(n => n.includes(TESTED))
  return notes.map((n, i) => (i === first ? n : n.replace(TESTED, '')))
}

const showing = (f: Facts, from: string, isAll = false) => `\`git ${f.hasMerges && !isAll ? 'log -p --first-parent --no-merges' : 'diff'} ${from.slice(0, 9)}..${f.branch}\`${isAll && f.stored?.length ? ' (the large commit too)' : ''}`
/** What a re-review looks at. One that saw only what was new goes on from the last look at all of it. */
const toLookAt = (f: Facts, checks: readonly Check[]) => {
  const open = openReview(f, checks)
  const from = sawOnlyNew(f, open) ? ofAll(f, counted(f, checks)).at(-1) : open
  return showing(f, from?.commit ?? '', isOfAll(f, open))
}
const newCode = (f: Facts, from: string, isAll = false) => `the new code of ${f.branch}, ${showing(f, from, isAll)},`

const action = (step: Step, f: Facts, checks: readonly Check[]): string => {
  const open = openReview(f, checks)
  switch (step) {
    case 'simplify': {
      const pass = unseen(f, checks) > LARGE ? passRanges(f, checks) : undefined
      const from = pass?.from ?? f.from
      const isAll = isOfAll(f, pass)
      return `one agent on Sonnet simplifies ${from ? newCode(f, from, isAll) : `all the changed code of ${f.branch}`} (${known('simplify', f, isAll)}) and commits its changes itself.${COMPARES}`
    }
    case 'review':
      return (
        `${f.lines ? 'see the change running yourself, then ' : ''}one agent on ${strongEnough(f)} reviews ${f.from ? newCode(f, f.from) : f.isWhole ? `all of ${f.branch}, old and new,` : f.branch} (${known('review', f)})` +
        `${f.sensitive.length ? `, security included for the ${listed(f.sensitive)}` : ''}.${f.lines ? LOOKS : ''} It ends with ${VERDICT}.`
      )
    case 'fix': {
      // Where a look at the fix alone opens no merge, what does is said at once: the step that is due at a head nobody refused
      const fixed = { ...f, head: '' }
      return `fix what the review found, the small findings too, and commit.${TESTED} ${sawOnlyNew(f, open) ? `Then ${action(due(fixed, checks), fixed, checks)}` : 'A re-review follows.'}`
    }
    case 'rereview': {
      const asKnown = known('review', f, isOfAll(f, open))
      return (
        `${toAsk(f, open) ? `the same reviewer (SendMessage to ${toAsk(f, open)}, or if it cannot be reached a new agent with ${asKnown})` : `a reviewer on ${strongEnough(f)} (${asKnown})`} ` +
        `looks at ${toLookAt(f, checks)} and ends with ${VERDICT}.`
      )
    }
    default: {
      const merge = `push, PR and merge as the person's or the project's rules say.`
      if (f.skipped === f.head) return merge
      // A long-lived branch may never be merged
      const then = f.from ? `push as the person's or the project's rules say. A merge is judged by all of ${f.branch}, also by what was there before.` : merge
      return `fix the small findings that are left (no new review for that, unless the fix is over ${SMALL} lines, tests included, or in a sensitive file: then the same reviewer looks once more).${TESTED} Then ${then}`
    }
  }
}

const reason = (step: Step, f: Facts, checks: readonly Check[]): string => {
  const last = lastReview(f, checks)
  const open = openReview(f, checks)
  const since = counted(f, checks).at(-1)
  if (open?.verdict === 'NOT READY' && since?.verdict === 'READY' && (step === 'fix' || step === 'rereview'))
    return `a review said NOT READY, and a READY ${lifts(since, open) ? 'of one that was asked only about what is new' : isAfter(since, open) ? 'of another reviewer on the same commit' : 'that began before that'} does not lift it`
  switch (step) {
    case 'simplify':
      return passRanges(f, checks) ? `${unseen(f, checks)} code lines are new since the last simplify pass` : `over ${LARGE} and no simplify pass ${f.isWhole ? 'over all of it ' : ''}yet`
    case 'review':
      if (!last) return `no review ${f.isWhole ? 'of all of it ' : ''}yet`
      return isStrong(last, f) ? 'the review gave no verdict, and sensitive files need one' : 'no review strong enough for that yet'
    case 'fix':
      return 'the last review said NOT READY'
    case 'rereview':
      return open?.verdict === 'NOT READY' ? 'the last verdict is still NOT READY' : `changed since the last review: ${listed(f.changed)}`
    default:
      return f.skipped === f.head ? 'the person lets it be merged as it is' : f.from ? 'every check of what is new is done' : 'every check is done'
  }
}

/** The one step that is due now; `when` unless a piece of work waits for it. */
export const stepText = (f: Facts, checks: readonly Check[], when = 'Next'): string => {
  const step = due(f, checks)
  return `next-step: ${f.branch} (${size(f)}): ${reason(step, f, checks)}. ${isPressing(f, checks) ? 'Before you go on' : when}: ${action(step, f, checks)}`
}

/** Why that step is due, without a full stop. */
export const dueReason = (f: Facts, checks: readonly Check[]): string => reason(due(f, checks), f, checks)

/** The same step once more, to one who has read all of it. */
export const reminder = (f: Facts, checks: readonly Check[]): string => `next-step: ${f.branch}: ${dueReason(f, checks)}.`

/** Why the merge did not happen, what records a check that ran, and who alone lets the merge through. */
export const lockText = (f: Facts, checks: readonly Check[], pr: number): string => {
  const step = due(f, checks)
  const isPass = step === 'simplify'
  const open = openReview(f, checks)
  const last = lastReview(f, checks)
  const name = isPass ? 'simplify' : 'review'
  const lost = `was not recorded${f.isWhole ? ' as one of all of it' : ''}: the mod was reloaded meanwhile, it ran in a workflow or another tool, its description and name did not say "${name}", ${isPass ? '' : 'it gave no clear verdict, it committed on the branch itself, '}or its prompt did not name ${f.isWhole ? wholeOf(f) : 'the branch'}.`
  const asked = `with ${f.isWhole ? wholeOf(f) : f.branch} in the message`
  const reviewer = `a reviewer on ${strongEnough(f)} (${known('review', f)})`
  const isOfNew = sawOnlyNew(f, open)
  const record =
    !isPass && isOfNew && !isReviewed(f, checks)
      ? `The review that said NOT READY was asked only about what is new, so its look at the fix does not open the merge. After the fix${needsSimplify(f, checks) ? ' and the simplify pass' : ''} ${reviewer} goes over all of ${f.branch}, old and new, and ends with READY or NOT READY. Its READY lifts the refusal too. If a finding is wrong, say why in a comment in the code and commit that instead.`
      : !isPass && open?.verdict === 'NOT READY' && !(f.isWhole && step === 'review')
        ? `If you know that the fix was looked at, it ${lost} ${toAsk(f, open) ? `Ask the same reviewer (SendMessage to ${toAsk(f, open)}) ${isOfNew ? `to look at ${toLookAt(f, checks)}` : 'again'} once it is fixed, ${asked}` : `Have ${reviewer} look at ${isOfNew ? toLookAt(f, checks) : 'the fix'}`}: that is recorded. Another opinion without the fix is no way round it; if a finding is wrong, ${toAsk(f, open) ? 'tell that reviewer why. If it cannot be reached, ' : ''}say why in a comment in the code, commit that and have ${toAsk(f, open) ? reviewer : 'the reviewer'} look at ${isOfNew ? 'that diff' : 'it'}.`
        : step === 'review' && last && !toAsk(f, last)
          ? `The review that ran does not count here. A new one does, by an agent on ${strongEnough(f)} (${known('review', f)}) that ends with READY or NOT READY.`
          : `If you know that ${f.isWhole ? 'one went over all of it' : 'the check ran'}, it ${lost} Ask the same agent again, ${asked}: that is recorded, unless it ran in a workflow or another tool${isPass ? ' or' : ','} was not called "${name}"${isPass ? '' : ' or committed on the branch'}. So is a new agent (${known(name, f)}) that goes over it once more, which costs more.${isPass ? '' : ' It ends with READY or NOT READY.'}`
  return (
    `PR #${pr} was not merged. The merge is denied until that is done.\n` +
    `${record}\n` +
    `Only the person can let it be merged as it is, by typing \`/next-step skip ${f.branch}\`. Never ask for that only to save time.`
  )
}

/** Which model a subagent is to be named, by family since versions change; nothing dearer than the chat's own. */
export const modelsText = (own: string): string | undefined => {
  if (/haiku/i.test(own)) return undefined
  const rest = /sonnet/i.test(own) ? 'sonnet for the rest' : 'sonnet for clear edits, opus for building, reviews and judgement'
  return `When you start a subagent, name its model by the work, unless its type or the person settles it: haiku for searches and mechanical edits, ${rest}.`
}

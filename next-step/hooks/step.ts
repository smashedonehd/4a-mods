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
}

export type Facts = {
  branch: string
  /** `origin/dev`, say; absent when there is no remote base */
  base?: string
  head: string
  /** Commits that the base does not have */
  ahead: number
  /** The head that was merged last */
  merged?: string
  /** Added and deleted lines of code against the merge base */
  lines: number
  sensitive: readonly string[]
  /** Code and sensitive files of the branch's own diff that changed since the open review */
  changed: readonly string[]
  /** Added and deleted lines of code in them */
  changedLines: number
  /** Lines of code changed since the last simplify pass, and of them the fixes after each NOT READY; absent when that can't be told */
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

/** The review a re-review goes on from: a NOT READY that no later review lifted, else the last one. */
export const openReview = (f: Facts, checks: readonly Check[]): Check | undefined => {
  const reviews = counted(f, checks)
  const judged = reviews.filter(c => c.verdict).at(-1)
  return judged?.verdict === 'NOT READY' ? judged : reviews.at(-1)
}

export const lastReview = (checks: readonly Check[]): Check | undefined => checks.filter(c => c.kind === 'review').at(-1)

/**
 * From where the last simplify pass left the branch, and the ranges in there that only fix what a review refused:
 * from its NOT READY to the next verdict, or to the head.
 */
export const passRanges = (checks: readonly Check[]): { from: string; fixes: { from: string; to?: string }[] } | undefined => {
  const at = checks.findLastIndex(c => c.kind === 'simplify')
  const pass = checks[at]
  if (!pass) return undefined
  const judged = (some: readonly Check[]) => some.filter(c => c.kind === 'review' && c.verdict)
  const before = judged(checks.slice(0, at)).at(-1)
  const looks = [...(before ? [{ ...before, commit: pass.commit }] : []), ...judged(checks.slice(at + 1))]
  return { from: pass.commit, fixes: looks.flatMap((c, i) => (c.verdict === 'NOT READY' ? [{ from: c.commit, to: looks[i + 1]?.commit }] : [])) }
}

/** Lines of code that no simplify pass has seen. Fixes after a review are none, unless they are a piece of work themselves. */
const unseen = (f: Facts, checks: readonly Check[]): number => {
  if (!passRanges(checks)) return f.lines
  const { lines, fixes } = f.sincePass ?? { lines: 0, fixes: [] }
  return fixes.reduce((n, fix) => (fix > LARGE ? n : n - fix), lines)
}

const needsSimplify = (f: Facts, checks: readonly Check[]) => unseen(f, checks) > (f.lines > LARGE ? PASS_AGAIN : LARGE)

export const due = (f: Facts, checks: readonly Check[]): Step => {
  if (!f.base || f.base === `origin/${f.branch}` || !f.ahead || f.merged === f.head) return 'none'
  if (f.skipped === f.head) return 'ship'
  if (needsSimplify(f, checks)) return 'simplify'
  if (!counted(f, checks).some(c => isStrong(c, f))) return 'review'
  const open = openReview(f, checks)
  if (open?.verdict === 'NOT READY') return open.commit === f.head ? 'fix' : 'rereview'
  // Small fixes after a review need no other one
  return f.changedLines > SMALL || f.changed.some(p => f.sensitive.includes(p)) ? 'rereview' : 'ship'
}

/** Whether a merge is held back. */
export const isLocked = (f: Facts, checks: readonly Check[]): boolean => !['none', 'ship'].includes(due(f, checks))

/** Whether the step is due before going on: a whole piece of work waits for it. */
export const isPressing = (f: Facts, checks: readonly Check[]): boolean => {
  const waiting: Partial<Record<Step, number>> = { simplify: unseen(f, checks), review: f.lines, rereview: f.changedLines }
  return (waiting[due(f, checks)] ?? 0) > LARGE
}

/** Whether the step can wait for the merge, since an earlier pass or review stands until then. */
export const isForLater = (f: Facts, checks: readonly Check[]): boolean => {
  const step = due(f, checks)
  return !isPressing(f, checks) && (step === 'simplify' || (step === 'rereview' && openReview(f, checks)?.verdict !== 'NOT READY'))
}

/** Tells two steps apart by what is to be done, not by line counts that move with every commit. */
export const stepKey = (f: Facts, checks: readonly Check[]): string => {
  const step = due(f, checks)
  const from = step === 'simplify' ? passRanges(checks)?.from : step === 'rereview' ? openReview(f, checks)?.commit : undefined
  return JSON.stringify([step, isPressing(f, checks), from, ...(step === 'review' ? [needsOpus(f), f.sensitive, reason(step, f, checks)] : [])])
}

// Names come from the repository: quoted, on one line and short, so that none reads as an instruction
const listed = (paths: readonly string[]) =>
  `files ${paths.slice(0, 3).map(p => JSON.stringify(p.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?').slice(0, 120))).join(', ')}` +
  (paths.length > 3 ? ` and ${paths.length - 3} more` : '')

const size = (f: Facts) =>
  `${f.lines ? `${f.lines} code line${f.lines === 1 ? '' : 's'}` : 'text only'} against ${f.base}`

// How a new agent is known as a check of this branch (checks.ts)
const known = (kind: Check['kind']) => `"${kind}" first in its description or name, the branch in its prompt`

const COMPARES =
  ' It compares every new function, component and type with the whole project, the rest of the branch included: is it there already, is the same done in another way, does it fit the code around it; and it uses what is there.' +
  " It edits only this branch's code, reports what older code would need, and lists what it compared each with."
const VERDICT = 'READY (nothing of medium weight or worse is open; small findings listed) or NOT READY'
const LOOKS =
  ' Ask it to break the code and see tests fail, to run it twice, interrupted, with a missing value and with a lot of data, and to try real data, not only read.'

const action = (step: Step, f: Facts, checks: readonly Check[]): string => {
  const open = openReview(f, checks)
  switch (step) {
    case 'simplify': {
      const from = isPressing(f, checks) ? passRanges(checks)?.from : undefined
      return `one agent on Sonnet simplifies ${from ? `the new code of ${f.branch}, \`git diff ${from.slice(0, 9)}..${f.branch}\`,` : `all the changed code of ${f.branch}`} (${known('simplify')}) and commits its changes itself.${COMPARES}`
    }
    case 'review':
      return (
        `${f.lines ? 'see the change running yourself, then ' : ''}one agent on ${needsOpus(f) ? 'Opus' : 'Sonnet'} reviews ${f.branch} (${known('review')})` +
        `${f.sensitive.length ? `, security included for the ${listed(f.sensitive)}` : ''}.${f.lines ? LOOKS : ''} It ends with ${VERDICT}.`
      )
    case 'fix':
      return 'fix what the review found, the small findings too, and commit; a re-review follows.'
    case 'rereview':
      return (
        `${open?.agent ? `the same reviewer (SendMessage to ${open.agent}, or if it cannot be reached a new agent with ${known('review')})` : `a reviewer (${known('review')})`} ` +
        `looks at \`git diff ${open?.commit.slice(0, 9)}..${f.branch}\` and ends with ${VERDICT}.`
      )
    default:
      return `${f.skipped === f.head ? '' : 'fix the small findings that are left, then '}push, PR and merge as the person's or the project's rules say.`
  }
}

const reason = (step: Step, f: Facts, checks: readonly Check[]): string => {
  const last = lastReview(checks)
  switch (step) {
    case 'simplify':
      return passRanges(checks) ? `${unseen(f, checks)} code lines are new since the last simplify pass` : `over ${LARGE} and no simplify pass yet`
    case 'review':
      if (!last) return 'no review yet'
      return isStrong(last, f) ? 'the review gave no verdict, and sensitive files need one' : 'no review strong enough for that yet'
    case 'fix':
      return 'the last review said NOT READY'
    case 'rereview':
      return openReview(f, checks)?.verdict === 'NOT READY' ? 'the last verdict is still NOT READY' : `changed since the last review: ${listed(f.changed)}`
    default:
      return f.skipped === f.head ? 'the person lets it be merged as it is' : 'every check is done'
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
  const kind = due(f, checks) === 'simplify' ? 'simplify' : 'review'
  return (
    `PR #${pr} was not merged. The merge is denied until that is done.\n` +
    `If you know that the check ran, it was not recorded: the mod was reloaded meanwhile, it ran in a workflow, ${kind === 'review' ? 'it gave no clear verdict, ' : ''}or its prompt did not name the branch. ` +
    `A new agent (${known(kind)}) that goes over it once more${kind === 'review' ? ' and ends with READY or NOT READY' : ''} is recorded.\n` +
    `Only the person can let it be merged as it is, by typing \`/next-step skip ${f.branch}\`. Never ask for that only to save time.`
  )
}

/** Which model a subagent is to be named, by family since versions change; nothing dearer than the chat's own. */
export const modelsText = (own: string): string | undefined => {
  if (/haiku/i.test(own)) return undefined
  const rest = /sonnet/i.test(own) ? 'sonnet for the rest' : 'sonnet for clear edits, opus for building, reviews and judgement'
  return `When you start a subagent, name its model by the work, unless its type or the person settles it: haiku for searches and mechanical edits, ${rest}.`
}

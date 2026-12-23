// What is due on a branch, and the words for it

export type Check = {
  kind: 'simplify' | 'review'
  /** Whom SendMessage reaches; absent for a skill */
  agent?: string
  model: string
  /** Absent when nobody stated it */
  effort?: string
  /** The head of the branch when the check began */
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
}

export type Step = 'none' | 'simplify' | 'review' | 'fix' | 'rereview' | 'ship'

const SMALL = 50
const LARGE = 400

const needsHigh = (f: Facts) => f.lines > SMALL || f.sensitive.length > 0
const isStrong = (c: Check, f: Facts) =>
  !needsHigh(f) || !(/haiku|sonnet/i.test(c.model) || c.effort === 'low' || c.effort === 'medium')

/** The reviews that count: a weak one may object, but not approve. */
const counted = (f: Facts, checks: readonly Check[]) =>
  checks.filter(c => c.kind === 'review' && (c.verdict === 'NOT READY' || isStrong(c, f)))

/** The review a re-review goes on from: a NOT READY that no later review lifted, else the last one. */
export const openReview = (f: Facts, checks: readonly Check[]): Check | undefined => {
  const reviews = counted(f, checks)
  const judged = reviews.filter(c => c.verdict).at(-1)
  return judged?.verdict === 'NOT READY' ? judged : reviews.at(-1)
}

const needsSimplify = (f: Facts, checks: readonly Check[]) => f.lines > LARGE && !checks.some(c => c.kind === 'simplify')

const afterSimplify = (f: Facts, checks: readonly Check[]): Step => {
  if (!counted(f, checks).some(c => isStrong(c, f))) return 'review'
  const open = openReview(f, checks)
  if (open?.verdict === 'NOT READY') return open.commit === f.head ? 'fix' : 'rereview'
  return f.changed.length ? 'rereview' : 'ship'
}

export const due = (f: Facts, checks: readonly Check[]): Step => {
  if (!f.base || f.base === `origin/${f.branch}` || !f.ahead || f.merged === f.head) return 'none'
  return needsSimplify(f, checks) ? 'simplify' : afterSimplify(f, checks)
}

/** Every step still ahead, in order; empty when nothing is due. */
export const plan = (f: Facts, checks: readonly Check[]): Step[] => {
  const first = due(f, checks)
  if (first === 'none') return []
  const rest = afterSimplify(f, checks)
  const steps: Step[] = first === 'simplify' ? ['simplify'] : []
  // The simplify pass will change what an earlier review saw
  if (rest !== 'ship') steps.push(rest)
  else if (steps.length) steps.push('rereview')
  if (rest === 'fix') steps.push('rereview')
  return [...steps, 'ship']
}

/** Tells two plans apart by what is to be done, not by line counts that move with every commit. */
export const planKey = (f: Facts, checks: readonly Check[]): string =>
  JSON.stringify([plan(f, checks), needsHigh(f), f.sensitive])

// Names come from the repository: quoted, on one line and short, so that none reads as an instruction
const listed = (paths: readonly string[]) =>
  `files ${paths.slice(0, 3).map(p => JSON.stringify(p.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?').slice(0, 120))).join(', ')}` +
  (paths.length > 3 ? ` and ${paths.length - 3} more` : '')

const size = (f: Facts) =>
  `${f.lines ? `${f.lines} code line${f.lines === 1 ? '' : 's'}` : 'text only'} against ${f.base}`

// How a new agent is known as a check of this branch (checks.ts)
const known = (kind: Check['kind']) => `"${kind}" in its description and the branch in its prompt`

const action = (step: Step, f: Facts, checks: readonly Check[]): string => {
  const open = openReview(f, checks)
  switch (step) {
    case 'simplify':
      return `one agent on Sonnet simplifies the changed code of ${f.branch} (${known('simplify')}), then commit`
    case 'review':
      return (
        `one agent on ${needsHigh(f) ? 'Opus with high effort' : 'Sonnet'} reviews ${f.branch} (${known('review')})` +
        `${f.sensitive.length ? `, security included for the ${listed(f.sensitive)}` : ''}, and ends with READY or NOT READY`
      )
    case 'fix':
      return 'fix what the review found and commit; a re-review follows'
    case 'rereview':
      return (
        `${open?.agent ? `the same reviewer (SendMessage to ${open.agent}, or if it cannot be reached a new agent with ${known('review')})` : `a reviewer (${known('review')})`} ` +
        `looks at \`git diff ${open?.commit.slice(0, 9)}..${f.branch}\` and ends with READY or NOT READY`
      )
    default:
      return "push, PR and merge as the person's or the project's rules say"
  }
}

const reason = (step: Step, f: Facts, checks: readonly Check[]): string => {
  switch (step) {
    case 'simplify':
      return `over ${LARGE} and no simplify pass yet`
    case 'review':
      return checks.some(c => c.kind === 'review') ? 'no review strong enough for that yet' : 'no review yet'
    case 'fix':
      return 'the last review said NOT READY'
    case 'rereview':
      return openReview(f, checks)?.verdict === 'NOT READY' ? 'the last verdict is still NOT READY' : `changed since the last review: ${listed(f.changed)}`
    default:
      return 'every check is done'
  }
}

/** The one step that is due now. */
export const stepText = (f: Facts, checks: readonly Check[]): string => {
  const step = due(f, checks)
  return `next-step: ${f.branch} (${size(f)}): ${reason(step, f, checks)}. Next: ${action(step, f, checks)}.`
}

/** All that is still ahead, said after a commit. */
export const planText = (f: Facts, checks: readonly Check[]): string =>
  `next-step: ${f.branch} has ${size(f)}. When the work on this branch is finished, not before:\n` +
  `${plan(f, checks).map((s, i) => `${i + 1}. ${action(s, f, checks)}`).join('; ')}.`

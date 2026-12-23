// What an agent's name, prompt and report say: is it a check, on which branch, with which verdict
import type { Check } from './step'

// A builder's description starts with what it does: "Fix review findings", "Task 3: Add review page";
// "Fixes re-review" and "Fix-check: review" are no such order
const TASK = /^\W*(?:(?:task|step|part|ukol|krok|cast)\b[^:]{0,15}:\s*)?/i
const BUILDS = new RegExp(
  `${TASK.source}(?:` +
    '(?:fix|apply|appli|address|implement|resolv|build|add|creat|writ|rewrit|extend|updat|refactor|remov|delet|renam|replac|mov|port|wir|finish|improv|integrat|migrat|convert|correct|rework)(?:e|ed|d|ing)?(?![\\w-])' +
    '|oprav|zaprac|prid|vytvo|napis|napsa|prepis|prepsa|postav|dopln|dodel|dokonc|uprav|rozsir|nahrad|odstran|smaz|prejmen|presun|zaved|refaktor|implementuj)',
  'i',
)
// The simplify skill calls its helpers "Reuse review", "Efficiency review" and "Altitude review"
const CHECKS = /(simplif|\b(?:reuse|efficiency|altitude) review)|(?<!p)review|audit|kontrol[aeouy]\b|reviz/i

/** By what the agent is called, never by its prompt: builders' prompts mention reviews too. */
export const kindOf = (description: string, ...names: (string | undefined)[]): Check['kind'] | undefined => {
  // Czech is written with and without its accents
  const said = [description, ...names].join('\n').normalize('NFD').replace(/\p{M}/gu, '')
  if (BUILDS.test(said)) return undefined
  const m = CHECKS.exec(said)
  return m ? (m[1] ? 'simplify' : 'review') : undefined
}

/** A session by the first word of the name it was started with. Stricter than for an agent: a chat's title may say anything. */
export const sessionKind = (name: string): Check['kind'] | undefined => {
  const m = /^\W*(?:(simplif)|(?:re-?)?review)/i.exec(name)
  return m ? (m[1] ? 'simplify' : 'review') : undefined
}

const SKILLS: Record<string, Check['kind']> = { simplify: 'simplify', 'code-review': 'review', 'security-review': 'review' }
/** A skill by its name, `plugin:` in front or not. */
export const skillKind = (name: string): Check['kind'] | undefined => {
  const bare = name.slice(name.lastIndexOf(':') + 1)
  return Object.hasOwn(SKILLS, bare) ? SKILLS[bare] : undefined
}

// "Verdict:", "**Final Review-Verdict:**", "Verdikt:" at the start of a line
const LABEL = /^[^\p{L}]*(?:[\p{L}\p{N}]+[ *_-]+){0,2}verdi[ck]t[^\p{L}]*:/iu
// "Previous verdict:", "Last round's verdict:", "Předchozí verdikt:"
const OLD_LABEL = /^[^\p{L}]*(?:\p{L}+ )?(?:previous|earlier|prior|last|předchozí|minul)[^:]{0,30}verdi[ck]t[^\p{L}]*:/iu
// "NOT READY", "not quite ready", "isn't ready", "není READY"
const SAID = /(?:((?:\b(?:not|never|cannot|nen[ií])|n['’]t)(?!\p{L}))(?:\s+\p{L}+){0,2}?[\s*_-]+|\b)ready\b/giu

/** What the last labelled line says first ("Verdict: …"); without one, the last READY or NOT READY. */
export const verdictOf = (text: string): Check['verdict'] => {
  const lines = text.normalize('NFC').split('\n').filter(l => /\S/.test(l))
  const others: string[] = []
  let labelled: RegExpMatchArray | undefined
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    // These two backtrack, so a long line is not theirs to read
    const start = line.slice(0, 200)
    const old = OLD_LABEL.exec(start)
    const label = old ?? LABEL.exec(start)
    if (!label) {
      others.push(line)
      continue
    }
    const rest = line.slice(label[0].length)
    // A label on a line of its own is about the next one
    const about = /[\p{L}\p{N}]/u.test(rest) ? rest : (lines[++i] ?? '')
    const [said] = about.matchAll(SAID)
    if (old) others.push(about.replace(said?.[0] ?? '', ''))
    else labelled = said ?? labelled
  }
  // Without a label capitals only, since prose says "ready to merge" too
  const last = labelled ?? [...others.join('\n').matchAll(SAID)].filter(m => m[0].endsWith('READY')).at(-1)
  return last && (last[1] ? 'NOT READY' : 'READY')
}

/** One spelling for `D:\a`, `D:\\a` (JSON) and `/d/a` (Git Bash), in either case. */
const plain = (text: string) =>
  text
    .replace(/\\+/g, '/')
    .replace(/(^|[\s"'`(=:])\/([a-z])(?=\/)/gi, '$1$2:')
    .toLowerCase()

/** A branch of a known repository; `top` is the checkout it is in, if any. */
export type Local = { repo: string; branch: string; top?: string; isBase: boolean; /** No local head, so nothing to record on */ isRemote?: boolean }

const TRUNK = /^(?:main|master|dev|develop|trunk)$/i
const quoted = (text: string) => plain(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// A branch called `docs` is a word of any prompt: such a name counts only where it is marked as a branch
const namesBranch = (said: string, branch: string) =>
  !TRUNK.test(branch) &&
  new RegExp(`(?:(?<=\\b(?:origin|heads)/)|(?<=\\.\\.)|${/^[a-z]+$/i.test(branch) ? '(?<=\\bbranch |větev |větvi |větve |[`"\'])' : '(?<![\\w/-])'})${quoted(branch)}(?![\\w/-]|\\.\\w)`).test(said)
const namesFolder = (said: string, top: string) => new RegExp(`(?<![\\w-])${quoted(top)}(?![\\w-]|\\.\\w)`).test(said)

/**
 * The branch that `text` names, by its name or else by the folder of its checkout. Undefined when it names none;
 * null when it names several and none clearly, one that is only on the remote, or the folder of the base branch.
 */
export const namedIn = <L extends Local>(locals: readonly L[], text: string, home?: string): L | null | undefined => {
  const said = plain(text)
  const only = (some: readonly L[]) => (some.length === 1 && !some[0]?.isRemote ? (some[0] as L) : null)
  const byFolder = locals.filter(l => l.top && namesFolder(said, l.top))
  // A worktree inside another checkout names both folders: the inner one is meant
  const inner = byFolder.filter(l => !byFolder.some(o => o !== l && plain(o.top ?? '').startsWith(`${plain(l.top ?? '')}/`)))
  const byName = locals.filter(l => !l.isBase && namesBranch(said, l.branch))
  if (byName.length) {
    const isOneName = byName.every(l => l.branch === byName[0]?.branch)
    return only(byName) ?? only(byName.filter(l => inner.includes(l))) ?? only(byName.filter(l => isOneName && l.repo === home))
  }
  return inner.length ? only(inner.filter(l => !l.isBase)) : undefined
}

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
  const m = /^\W*(?:(simplify)|(?:re-?)?review)(?![\w-])/i.exec(name)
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
// "**NOT READY**", "READY." with nothing else on the line, which weighs like a label
const ALONE = /^[^\p{L}\p{N}]*(NOT[\s*_-]+)?READY[^\p{L}\p{N}?]*$/u
// "NOT READY", "not quite READY", "isn't READY", "není READY"
const NOT = "(?:\\b(?:not|never|cannot|nen[ií])|n['’]t)(?!\\p{L})"
const SAID = new RegExp(`(?:(${NOT})(?:[\\s*_]+\\p{L}+){0,2}?[\\s*_-]+|\\b)READY\\b`, 'giu')
const NOT_THERE = new RegExp(`${NOT}[^.,;:!?]*ready(?!\\p{L})`, 'iu')
// What makes a READY in the same sentence none: "once that is fixed", "far from"
const DOUBT =
  /(?<!\p{L})(?:once|after|if|when|as soon as|unless|until|provided|assuming|pending|far from|almost|nearly|až|jakmile|pokud|když|po opravě|skoro|téměř)(?!\p{L})/iu
const SENTENCE = /[.!?]\s|\n/
// A "NOT" at the end of a line belongs to the READY on the next one
const CUT = /\bnot\W*$/i
const FENCE = /^\s*(?:```|~~~)/

/** What a line says behind its label: READY only as the first word. */
const underLabel = (said: string): Check['verdict'] => {
  const first = /^[^\p{L}]*ready(?!\p{L})/iu.exec(said)
  if (first) return DOUBT.test(said.slice(first[0].length).split(SENTENCE)[0] ?? '') ? undefined : 'READY'
  return NOT_THERE.test(said) ? 'NOT READY' : undefined
}

/** Every READY and NOT READY of a text without a label, in capitals only, since prose says "ready to merge" too. */
const inProse = (text: string): Check['verdict'][] =>
  [...text.matchAll(SAID)]
    .filter(m => m[0].endsWith('READY'))
    .map(m => {
      if (m[1]) return 'NOT READY'
      const end = m.index + m[0].length
      const around = [text.slice(Math.max(0, m.index - 200), m.index).split(SENTENCE).at(-1), text.slice(end, end + 200).split(SENTENCE)[0]]
      return around.some(s => DOUBT.test(s ?? '')) ? undefined : 'READY'
    })

/**
 * What the last line says that is labelled ("Verdict: …") or holds the verdict alone; of a doubtful one only an earlier
 * NOT READY is left. Without such a line a NOT READY anywhere stands: a READY beside it tells what comes after the fix, or of another time.
 */
export const verdictOf = (text: string): Check['verdict'] => {
  const lines = text.normalize('NFC').split('\n').filter(l => /\S/.test(l))
  const others: string[] = []
  const labelled: Check['verdict'][] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    // These two backtrack, so a long line is not theirs to read
    const start = line.slice(0, 200)
    const old = OLD_LABEL.exec(start)
    const label = old ?? LABEL.exec(start)
    const alone = label ? null : ALONE.exec(line)
    // What a code block shows lifts no NOT READY in front of it
    const isShown = alone && labelled.at(-1) === 'NOT READY' && lines.slice(0, i).filter(l => FENCE.test(l)).length % 2 === 1
    if (alone && !isShown && !CUT.test(others.at(-1)?.slice(-20) ?? '')) {
      labelled.push(alone[1] ? 'NOT READY' : 'READY')
      continue
    }
    if (!label) {
      others.push(line)
      continue
    }
    const rest = line.slice(label[0].length)
    // A label on a line of its own is about the next one
    const about = /[\p{L}\p{N}]/u.test(rest) ? rest : (lines[++i] ?? '')
    const isCut = !old && CUT.test(about.slice(-20)) && /^\W*ready\b/i.test(lines[i + 1] ?? '')
    if (isCut) i++
    if (old) others.push(about.replace([...about.matchAll(SAID)][0]?.[0] ?? '', ''))
    else labelled.push(isCut ? 'NOT READY' : underLabel(about.slice(0, 200)))
  }
  const prose = inProse(others.join('\n'))
  if (!labelled.length && prose.includes('NOT READY')) return 'NOT READY'
  const said = [...prose, ...labelled]
  return said.at(-1) ?? (said.filter(Boolean).at(-1) === 'NOT READY' ? 'NOT READY' : undefined)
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

const byName = <L extends Local>(locals: readonly L[], said: string) => locals.filter(l => !l.isBase && namesBranch(said, l.branch))

/** The one branch that `text` names by the branch's own name; a path names none. */
export const nameIn = <L extends Local>(locals: readonly L[], text: string): L | undefined => {
  const [one, another] = byName(locals, plain(text))
  return one && !another && !one.isRemote ? one : undefined
}

/** A pull request by its number, which says nothing of the branch; a skill takes the bare number. */
export const namesPr = (text: string): boolean => /^\s*#?\d+\s*$|\bPR[\s#]*\d|\bpull(?:\/| request[\s#]*)\d/i.test(text)

// Claude's own folder may be a repository too, and every brief and note lies in it
const OWN_FOLDER = /(?:^|\/)\.claude$/i
// What is written to be used there is no note, also where git ignores it
const NO_NOTE = /^(?:agents|commands|hooks|rules|skills)(?:\/|$)/i

/** The paths of a text that may be notes in Claude's own folder, as they stand there, each with where it is within that folder. */
export const notesIn = (text: string, top: string): { said: string; path: string }[] => {
  if (!OWN_FOLDER.test(plain(top))) return []
  // The same three spellings as in `plain`
  const spelled = quoted(top).replace(/^([a-z]):/, '(?:$1:|(?<=[\\s"\'`(=:]|^)/$1)').replaceAll('/', '[\\\\/]+')
  return [...text.matchAll(new RegExp(`${spelled}[\\\\/]+([^\\s"'\`<>|*?]+)`, 'gi'))]
    .map(m => ({ said: m[0], path: (m[1] ?? '').replace(/[.,;:)\]\\/]+$/, '').replace(/\\+/g, '/') }))
    .filter(({ path }) => path && !NO_NOTE.test(path))
}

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
  const named = byName(locals, said)
  if (named.length) {
    const isOneName = named.every(l => l.branch === named[0]?.branch)
    return only(named) ?? only(named.filter(l => inner.includes(l))) ?? only(named.filter(l => isOneName && l.repo === home))
  }
  return inner.length ? only(inner.filter(l => !l.isBase)) : undefined
}

/** All branches that `text` names by their own names. */
export const namesIn = (locals: readonly Local[], text: string): string[] => [...new Set(byName(locals, plain(text)).map(l => l.branch))]

/** As `namedIn`, for a message to a check that ran before: a folder alone names none there, as it may be one to look into. */
export const renamedIn = <L extends Local>(locals: readonly L[], text: string, home: string): L | null | undefined => (byName(locals, plain(text)).length ? namedIn(locals, text, home) : undefined)

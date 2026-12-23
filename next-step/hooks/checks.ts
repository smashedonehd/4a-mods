// What an agent's name, prompt and report say: is it a check, on which branch, with which verdict
import type { Check } from './step'

const BUILDS = /^\W*(?:fix|apply|address|implement|resolve|oprav|zaprac)/i
const CHECKS = /(simplif)|(?<!p)review|audit|kontrol[aeouy]\b|reviz/i

/** By what the agent is called, never by its prompt: builders' prompts mention reviews too. */
export const kindOf = (description: string, ...names: (string | undefined)[]): Check['kind'] | undefined => {
  if (BUILDS.test(description)) return undefined
  const m = CHECKS.exec([description, ...names].join('\n'))
  return m ? (m[1] ? 'simplify' : 'review') : undefined
}

const SKILLS: Record<string, Check['kind']> = { simplify: 'simplify', 'code-review': 'review', 'security-review': 'review' }
/** A skill by its name, `plugin:` in front or not. */
export const skillKind = (name: string): Check['kind'] | undefined => {
  const bare = name.slice(name.lastIndexOf(':') + 1)
  return Object.hasOwn(SKILLS, bare) ? SKILLS[bare] : undefined
}

// Capitals only, since prose says "ready to merge" too; any case on a line that names the verdict
const SAID = /\b(?:(NOT|not|Not)(?:\s+yet)?[\s*_-]+)?READY\b/g
const SAID_ON_LINE = /\b(?:(not)(?:\s+yet)?[\s*_-]+)?ready\b/gi

/** The last verdict of a report; a line that names it ("Verdict: …") wins over other mentions. */
export const verdictOf = (text: string): Check['verdict'] => {
  const lines = text.split('\n').filter(l => /verdict/i.test(l))
  const last = lines.flatMap(l => [...l.matchAll(SAID_ON_LINE)]).at(-1) ?? [...text.matchAll(SAID)].at(-1)
  return last && (last[1] ? 'NOT READY' : 'READY')
}

/** One spelling for `D:\a`, `D:\\a` (JSON) and `/d/a` (Git Bash), in either case. */
const plain = (text: string) =>
  text
    .replace(/\\+/g, '/')
    .replace(/(^|[\s"'`(=:])\/([a-z])(?=\/)/gi, '$1$2:')
    .toLowerCase()

const names = (text: string, what: string, end: string) => {
  const at = plain(what).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\w-])${at}(?!${end})`).test(text)
}

/** The one watched branch that `text` names, by its name or else its folder; an only one needs no naming. */
export const ownerOf = <W extends { branch: string; top: string }>(watched: readonly W[], text: string): W | undefined => {
  if (watched.length < 2) return watched[0]
  const said = plain(text)
  const byName = watched.filter(w => names(said, w.branch, '[\\w/-]|\\.\\w'))
  if (byName.length === 1) return byName[0]
  const byTop = watched.filter(w => names(said, w.top, '[\\w-]|\\.\\w'))
  // A worktree inside another checkout names both folders: the inner one is meant
  const inner = byTop.filter(w => !byTop.some(o => o !== w && plain(o.top).startsWith(`${plain(w.top)}/`)))
  return inner.length === 1 ? inner[0] : undefined
}

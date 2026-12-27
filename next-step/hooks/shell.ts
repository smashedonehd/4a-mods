// Finds `git commit` and `gh pr merge` in a shell command, only where the shell would run them:
// not in a quoted string, a heredoc or a comment

/** The `cd` and `-C` folders in order, each relative to the one before; undefined where a variable hides one. */
export type Dirs = readonly string[] | undefined
export type Merge = { dirs: Dirs; target?: string; repo?: string }

type Command = { dirs: Dirs; words: string[] }

// What may stand before the command itself: a wrapper with its options, a keyword, an assignment
const BEFORE =
  /^(?:rtk|proxy|sudo|env|time|timeout|nohup|command|exec|builtin|then|do|else|elif|if|while|until|!|-.*|\d+(?:\.\d+)?[smhd]?|\w+=.*|\$[\w:]+|=)$/i
const CD = /^(?:cd|chdir|pushd|popd|sl|set-location|push-location|pop-location)$/i

const bare = (words: readonly string[]) => {
  const at = words.findIndex(w => !BEFORE.test(w))
  return at < 0 ? [] : words.slice(at)
}
const into = (dirs: Dirs, dir: string | undefined): Dirs => (dirs && dir && !/^~|\$/.test(dir) ? [...dirs, dir] : undefined)

const commandsOf = (s: string, isPowerShell: boolean): Command[] => {
  const found: Command[] = []
  // What the command itself sets to a plain value: `W=/d/x; git -C "$W" commit`, in PowerShell `$W = 'D:\x'`
  const vars = new Map<string, string>()
  const filled = (w: string) => w.replace(/\$(?:\{(\w+)\}|(\w+))/g, (all, a?: string, b?: string) => vars.get(a ?? b ?? '') ?? all)
  const heredocs: { end: string; hasTabs: boolean }[] = []
  const escape = isPowerShell ? '`' : '\\'
  let i = 0
  const match = (re: RegExp) => {
    re.lastIndex = i
    const m = re.exec(s)
    if (m) i = re.lastIndex
    return m
  }
  const skipHeredocs = () => {
    for (const { end, hasTabs } of heredocs.splice(0)) {
      while (i < s.length) {
        const line = match(/([^\n]*)(?:\n|$)/y)?.[1] ?? ''
        if ((hasTabs ? line.replace(/^\t+/, '') : line).replace(/\r$/, '') === end) break
      }
    }
  }
  // Reads up to `end`, the closing bracket of a subshell or a `$( )`; a `cd` in there stays in there
  const block = (end: ')' | undefined, start: Dirs): void => {
    let dirs = start
    let words: string[] = []
    let word: string | undefined
    let isTarget = false // of a redirection
    const endWord = () => {
      if (word === undefined) return
      if (!isTarget) words.push(word)
      isTarget = false
      word = undefined
    }
    const endCommand = () => {
      endWord()
      isTarget = false
      words.forEach((w, n) => {
        const [, name, value = ''] = /^\$?(\w+)=([\s\S]*)$/.exec(isPowerShell && words[n + 1] === '=' ? `${w}=${words[n + 2] ?? ''}` : w) ?? []
        if (name) vars.set(name, filled(value))
      })
      const [name = '', ...rest] = bare(words).map(filled)
      if (CD.test(name)) dirs = into(dirs, rest.find(w => !w.startsWith('-')))
      else if (name) found.push({ dirs, words: [name, ...rest] })
      words = []
    }
    while (i < s.length) {
      const c = s[i] as string
      if (c === '\n') {
        endCommand()
        i++
        skipHeredocs()
      } else if (/\s/.test(c)) {
        endWord()
        i++
      } else if (c === escape) {
        if (!match(/.\r?\n/y)) {
          word = (word ?? '') + (s[i + 1] ?? '')
          i += 2
        }
      } else if (isPowerShell && word === '@' && match(/(['"])\r?\n[\s\S]*?\n\1@/y)) word = ''
      else if (c === "'") word = (word ?? '') + (match(/'([^']*)(?:'|$)/y)?.[1] ?? '')
      else if (c === '"') {
        word ??= ''
        i++
        while (i < s.length && s[i] !== '"') {
          if (match(/\$\(/y)) {
            word += '$'
            block(')', dirs)
          } else {
            if (s[i] === escape && (isPowerShell || /[$`"\\]/.test(s[i + 1] ?? ''))) i++
            word += s[i++] ?? ''
          }
        }
        i++
      } else if (c === '#' && word === undefined) match(/[^\n]*/y)
      else if (c === '(') {
        i++
        // What `$n = (gh pr list …)` holds nobody can tell, as with `$( )`
        if ((word ?? words.at(-1))?.endsWith('=')) word = `${word ?? ''}$`
        if (!word?.endsWith('$')) endCommand()
        block(')', dirs)
      } else if (c === ')' && end) {
        break
      } else if (c === '{' && /[$@]$/.test(word ?? '')) word += match(/\{[^}]*\}?/y)?.[0] ?? ''
      else if (/[;&|(){}]/.test(c)) {
        endCommand()
        i++
      } else if (c === '<' || c === '>') {
        if (/^[\d*]+$/.test(word ?? '')) word = undefined
        endWord()
        const heredoc = isPowerShell ? null : match(/<<(-?)[ \t]*[\\'"]?([\w.-]+)['"]?/y)
        if (heredoc) heredocs.push({ end: heredoc[2] ?? '', hasTabs: heredoc[1] === '-' })
        else isTarget = !match(/[<>]+(&(?:\d|-))?\|?/y)?.[1]
      } else {
        word = (word ?? '') + c
        i++
      }
    }
    endCommand()
    i++
  }
  block(undefined, [])
  return found
}

const tool = (word: string | undefined) => word?.split(/[\\/]/).pop()?.toLowerCase().replace(/\.exe$/, '')

const GIT_VALUE = /^(?:-c|--git-dir|--work-tree|--namespace|--config-env)$/
const commitOf = ({ dirs, words }: Command): { dirs: Dirs } | undefined => {
  let at = dirs
  for (let i = 1; i < words.length; i++) {
    const w = words[i] as string
    if (w === '-C') at = into(at, words[++i])
    else if (GIT_VALUE.test(w)) i++
    else if (!w.startsWith('-')) return w === 'commit' ? { dirs: at } : undefined
  }
  return undefined
}

const MERGE_VALUE = /^(?:-A|--author-email|-b|--body|-F|--body-file|-t|--subject|--match-head-commit)$/
const mergeOf = ({ dirs, words }: Command): Merge | undefined => {
  const plain: string[] = []
  let repo: string | undefined
  for (let i = 1; i < words.length; i++) {
    const w = words[i] as string
    if (/^(?:-h|--help|--disable-auto)$/.test(w)) return undefined
    if (w === '-R' || w === '--repo') repo = words[++i]
    else if (w.startsWith('--repo=')) repo = w.slice(7)
    else if (MERGE_VALUE.test(w)) i++
    else if (!w.startsWith('-')) plain.push(w)
  }
  return plain[0] === 'pr' && plain[1] === 'merge' ? { dirs, target: plain[2], repo } : undefined
}

export const findWork = (text: string, isPowerShell: boolean): { commits: Dirs[]; merges: Merge[] } => {
  // Most commands hold neither word: nothing to read then
  if (!/\bcommit\b|\bmerge\b/.test(text)) return { commits: [], merges: [] }
  const commands = commandsOf(text, isPowerShell)
  return {
    commits: commands.flatMap(c => (tool(c.words[0]) === 'git' ? (commitOf(c) ?? []) : [])).map(c => c.dirs),
    merges: commands.flatMap(c => (tool(c.words[0]) === 'gh' ? (mergeOf(c) ?? []) : [])),
  }
}

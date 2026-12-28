// The project's own tests at the end of a turn: which command runs where, what its result says, and the words for it
import { quotedNames } from './step'

/** Until the tests of one stop are given up, all folders together */
export const LIMIT_MS = 180_000
/** Red results that hold the stop, for one prompt of the person */
export const HOLDS = 2
/** Lines of each output stream that Claude reads, shared by the red results of one stop */
const TAIL = 15
/** Red results of one stop whose output Claude reads; of any more only what failed */
const SHOWN = 3
/** What makes a folder one that `{dir}` can stand for */
const MARKERS = ['.claude-plugin/plugin.json', 'package.json', 'pyproject.toml']

/** What `/next-step tests …` asks for; undefined when it is another command. A command is one line. */
export const testsArgs = (args: string): { command?: string } | undefined => {
  const m = /^\s*tests(?:\s+(\S.*?))?\s*$/.exec(args)
  return m ? { command: m[1] } : undefined
}

export const isByFolder = (command: string) => command.includes('{dir}')

/** The nearest folder above a file that is a project of its own, from the top of the checkout, which is `.`. */
export const projectOf = async (file: string, exists: (path: string) => Promise<boolean>): Promise<string | undefined> => {
  let dir = file
  do {
    dir = dir.replace(/\/?[^/]*$/, '')
    for (const marker of MARKERS) if (await exists(dir ? `${dir}/${marker}` : marker)) return dir || '.'
  } while (dir)
  return undefined
}

/**
 * The command for one folder. Its name comes from the repository: in a word that is plain or in quotes, nothing in it is
 * read as a command or as an option.
 * shortcut: `$(…)` within double quotes and `^"` in cmd are not told apart, read the shell's grammar if people need them
 */
export const commandFor = (command: string, name: string, isWindows: boolean): string => {
  const dir = name.startsWith('-') ? `./${name}` : name
  const single = dir.replace(/'/g, () => `'\\''`)
  // What stands in quotes and what does not, as the shell reads it: each place asks for other quotes around the name
  const parts = isWindows ? /"[^"]*"?|[^"]+/g : /"(?:\\[^]|[^"\\])*"?|'[^']*'?|(?:\\[^]|[^"'\\])+/g
  const quoted = (part: string) => {
    if (isWindows) return part.startsWith('"') ? dir : `"${dir}"`
    return part.startsWith('"') ? `"'${single}'"` : part.startsWith("'") ? single : `'${single}'`
  }
  return command.replace(parts, part => part.replaceAll('{dir}', () => quoted(part)))
}

/**
 * The program that runs a typed command line. `cmd` gets it in a variable, as quotes in an argument would be changed on
 * the way; and it says 1 for a command that is missing, like any red test, unless it is asked for the code once more.
 */
export const shellFor = (command: string, isWindows: boolean): { argv: string[]; env?: Record<string, string> } =>
  isWindows ? { argv: ['cmd', '/d', '/c', '%NEXT_STEP_TESTS%'], env: { NEXT_STEP_TESTS: `${command} & call exit %ERRORLEVEL%` } } : { argv: ['sh', '-c', command] }

const plain = (output: string) => output.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '')

// How node, vitest, jest, TAP, bun and `claude plugin test`, go, pytest, unittest and cargo name a test that failed. Never
// `\s` for the space: it takes line ends too, and many blank lines would then hold up the process that all mods share
const FAILED = /^[ \t]*(?:[✖✗✘×✕●]|not ok \d+(?: -)?|\(fail\)|--- FAIL:|(?:FAIL|ERROR):(?= \w+ \()|FAIL|FAILED(?! \())[ \t]+(\S.*)$|^test (.+) \.\.\. FAILED$/gm
const TIME = /\s+[[(]?\d+(?:\.\d+)?\s?m?s[\])]?$/

/** The names of the failed tests, without the time each took; empty when the runner names none that is known here. */
export const failedIn = (output: string): string[] => [
  ...new Set([...plain(output).matchAll(FAILED)].map(([, name, other]) => (name ?? other ?? '').trimEnd().replace(TIME, '')).filter(name => name !== 'failing tests:')),
]

// 126 and 127 are sh's, 49 is what the host makes of cmd's 9009: on Windows it passes on the low byte only. What a runner itself starts may be missing too, and npm says 1 for that on Windows
const MISSING = /is not recognized as an internal or external command/
/** Whether the tests did not run at all: a command is missing, or the runner crashed (a signal; on Windows a crash arrives as any small code, and so as red). */
export const isBroken = (exitCode: number, output: string): boolean =>
  !failedIn(output).length && ([49, 126, 127].includes(exitCode) || (exitCode > 128 && exitCode !== 255) || MISSING.test(output))

export type Red = { command: string; top: string; exitCode: number; stdout: string; stderr: string; isStdoutTruncated?: boolean }

const lastLines = (output: string, n: number) =>
  plain(output)
    .split(/\r?\n/)
    .filter(l => l.trim())
    .slice(-n)
    .map(l => l.trimEnd().slice(0, 300).replace(/```/g, "'''"))
export const outputOf = (r: Pick<Red, 'stdout' | 'stderr'>) => `${r.stdout}\n${r.stderr}`

/** Why there is no result, for the person: the line that names a missing command, else the end of the output. That is two lines, as `cmd` breaks its sentence in two in any language. */
export const reasonOf = (r: Pick<Red, 'stdout' | 'stderr'>): string => {
  const lines = lastLines(outputOf(r), Infinity)
  return (lines.find(l => MISSING.test(l)) ?? lines.slice(-2).join(' ')).replace(/[.,]$/, '').trim()
}

const endOf = (r: Red, n: number) => [...lastLines(r.stdout, n), ...lastLines(r.stderr, n)].join('\n')

const TIMES = /duration_ms [\d.]+|\d+(?:\.\d+)?\s?m?s\b|\d+:\d\d:\d\d/g
/** Tells two red results apart by what failed and what was said of it, times left out. When in doubt they differ: then Claude reads the output again. */
export const failureKey = (reds: readonly Red[]): string => JSON.stringify(reds.map(r => [r.top, r.command, r.exitCode, failedIn(outputOf(r)).sort(), endOf(r, TAIL).replace(TIMES, '')]))

/** The run, in words. A folder's name in it comes from the repository, so it neither ends the code it stands in nor starts a line. */
export const runName = (r: Pick<Red, 'command' | 'top'>): string => {
  const [command, top] = [r.command, r.top].map(s => s.replace(/`/g, "'").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?'))
  return `\`${command}\` in ${top}`
}

export const redLine = (r: Red): string => {
  const failed = failedIn(outputOf(r))
  return `${runName(r)} (exit code ${r.exitCode})${failed.length ? `, failed: ${quotedNames(failed, 5, 160)}` : ''}`
}

/** What Claude reads when the stop is held: all of it, or a few words when this chat was told of the same failure last. */
export const redText = (reds: readonly Red[], isSame: boolean, isLast: boolean): string => {
  const n = Math.max(5, Math.floor(TAIL / reds.length))
  const shown = reds.map((r, i) => (isSame || i >= SHOWN ? redLine(r) : `${redLine(r)}. ${r.isStdoutTruncated ? 'Its output is over 4 MiB, the last lines before that' : 'The end of its output'}:\n\`\`\`\n${endOf(r, n)}\n\`\`\``))
  return (
    `next-step: the project's tests are ${isSame ? 'still red, with the same failure' : 'red'}: ${shown.join('\n')}\n` +
    'Fix the cause, not the test. If it fails without this change too, say so to the person and go on.' +
    (isLast ? ' The stop is not held for this again: if the tests are still red after your next fix, tell the person which ones are, and end the turn.' : '')
  )
}

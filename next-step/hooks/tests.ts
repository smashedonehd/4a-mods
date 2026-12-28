// The project's own tests at the end of a turn: which command runs where, what its result says, and the words for it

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

/** The command for one folder. Its name comes from the repository, so it is quoted: nothing in it is read as a command. */
export const commandFor = (command: string, dir: string, isWindows: boolean): string => {
  const quoted = isWindows ? `"${dir}"` : `'${dir.replace(/'/g, () => `'\\''`)}'`
  return command.replace(/(["']?)\{dir\}\1/g, () => quoted)
}

/**
 * The program that runs a typed command line. `cmd` gets it in a variable, as quotes in an argument would be changed on
 * the way; and it says 1 for a command that is missing, like any red test, unless it is asked for the code once more.
 */
export const shellFor = (command: string, isWindows: boolean): { argv: string[]; env?: Record<string, string> } =>
  isWindows ? { argv: ['cmd', '/d', '/c', '%NEXT_STEP_TESTS%'], env: { NEXT_STEP_TESTS: `${command} & call exit %ERRORLEVEL%` } } : { argv: ['sh', '-c', command] }

const plain = (output: string) => output.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '')

// How node, vitest, jest, TAP, bun and `claude plugin test`, go, pytest, unittest and cargo name a test that failed
const FAILED = /^\s*(?:[✖✗✘×✕●]|not ok \d+(?: -)?|\(fail\)|--- FAIL:|(?:FAIL|ERROR):(?= \w+ \()|FAIL|FAILED(?! \())\s+(\S.*)$|^test (.+) \.\.\. FAILED$/gm
const TIME = /\s+[[(]?\d+(?:\.\d+)?\s?m?s[\])]?$/

/** The names of the failed tests, without the time each took; empty when the runner names none that is known here. */
export const failedIn = (output: string): string[] => [
  ...new Set([...plain(output).matchAll(FAILED)].map(([, name, other]) => (name ?? other ?? '').trimEnd().replace(TIME, '')).filter(name => name !== 'failing tests:')),
]

// 126 and 127 are sh's, 9009 is cmd's. What a runner itself starts may be missing too, and npm says 1 for that on Windows
const MISSING = /is not recognized as an internal or external command/
/** Whether the tests did not run at all: a command is missing, or the runner crashed (a signal, on Windows a code above it). */
export const isBroken = (exitCode: number, output: string): boolean =>
  !failedIn(output).length && ([126, 127, 9009].includes(exitCode) || exitCode < 0 || (exitCode > 128 && exitCode !== 255) || MISSING.test(output))

export type Red = { command: string; top: string; exitCode: number; stdout: string; stderr: string }

const lastLines = (output: string, n: number) =>
  plain(output)
    .split(/\r?\n/)
    .filter(l => l.trim())
    .slice(-n)
    .map(l => l.trimEnd().slice(0, 300))
const outputOf = (r: Pick<Red, 'stdout' | 'stderr'>) => `${r.stdout}\n${r.stderr}`

/** The last line of an output that says anything, for the person. */
export const lastLine = (r: Pick<Red, 'stdout' | 'stderr'>): string => lastLines(outputOf(r), 1)[0]?.trim() ?? ''

/** Tells two red results apart by what failed, not by an output that has times in it. */
export const failureKey = (reds: readonly Red[]): string => JSON.stringify(reds.map(r => [r.top, r.command, r.exitCode, failedIn(outputOf(r)).sort()]))

// Names come from the repository: quoted, on one line and short, so that none reads as an instruction
const listed = (names: readonly string[]) =>
  names.slice(0, 5).map(n => JSON.stringify(n.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?').slice(0, 160))).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '')

/** One line on each red result. */
export const redLine = (r: Red): string => {
  const failed = failedIn(outputOf(r))
  return `\`${r.command}\` in ${r.top} (exit code ${r.exitCode})${failed.length ? `, failed: ${listed(failed)}` : ''}`
}

/** What Claude reads when the stop is held: all of it, or a few words when this chat was told of the same failure last. */
export const redText = (reds: readonly Red[], isSame: boolean, isLast: boolean): string => {
  const n = Math.max(5, Math.floor(TAIL / reds.length))
  const shown = reds.map((r, i) => (isSame || i >= SHOWN ? redLine(r) : `${redLine(r)}. The end of its output:\n\`\`\`\n${[...lastLines(r.stdout, n), ...lastLines(r.stderr, n)].join('\n')}\n\`\`\``))
  return (
    `next-step: the project's tests are ${isSame ? 'still red, with the same failure' : 'red'}: ${shown.join('\n')}\n` +
    'Fix the cause, not the test. If it fails without this change too, say so to the person and go on.' +
    (isLast ? ' The stop is not held for this again: if the tests are still red after your next fix, tell the person which ones are, and end the turn.' : '')
  )
}

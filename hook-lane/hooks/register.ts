import { atom, read, update } from 'claude-code'
import type { EngineInterface as Engine, Register } from 'claude-code'
import type { Guard, Taken } from '../types'

// context-mode's three tool hooks are answered by one held node process (helper/ctxhost.mjs) that
// runs its unchanged hook.mjs. SessionStart and UserPromptSubmit stay commands: once a chat or a prompt, no gain.
// The Python PreToolUse hooks of a plugin that asks for it with a file hook-lane.json are answered by one held python process
// (helper/pyhost.py) the same way. These may be guards: where nobody can answer for them, the call is refused.
// The versions the whole set of tests ran on. Any other loads whole, as if this mod were not there, until the set has run on it.
const TESTED = ['2.2.17', '2.2.22', '2.2.24']
const EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure']
const IDLE = 900_000 // a quiet helper ends after 15 minutes
const MOST = 1000 // and after so many answers: its memory grows, 81 MB after 1,200, 216 MB after 7,200
const LINES = 200 // the most a chat's record of failures keeps
const LIMIT = 5000 // the timeout context-mode's own hooks.json gives these hooks; the registration does not carry it. A held guard has as long
const OWN_LIMIT = 600_000 // and its own command what Claude Code gives a hook without a timeout

type Said = { code: number; stdout: string; stderr: string; failed?: string }

// What was taken out of the registration. Kept in the chat's state as well: when any mod hangs, the engine restarts the process
// all mods run in, registers nothing again, and a mod that forgot would leave context-mode switched off without a word.
const kept = atom({ plugin: 'hook-lane', key: 'taken' } as const, null as Taken | null, { shape: 'taken-1' })
let taken: Taken | null | undefined
const keptGuards = atom({ plugin: 'hook-lane', key: 'guards' } as const, [] as Guard[], { shape: 'guards-2' })
let guards: Guard[] | undefined
const keptTypes = atom({ plugin: 'hook-lane', key: 'types' } as const, {} as Record<string, string>, { shape: 'types-1' })
let untested: string | undefined // the version context-mode was left alone for, until the person was told

/** The guards, from the chat's state while this process does not know them yet. A plugin can register during the read. */
async function guardsNow($: Engine) {
  const stored = guards ?? (await read($, keptGuards))
  return (guards ??= stored)
}

let changing: Promise<unknown> = Promise.resolve()
/** One change after the other: of two plugins that register at the same time the later write would drop the guards of the first. */
function change($: Engine, to: (all: Guard[]) => Guard[]) {
  const mine = changing.then(async () => {
    const now = to(await guardsNow($))
    await update($, keptGuards, () => now)
    guards = now
  })
  changing = mine.catch(() => {})
  return mine
}

/** One held helper process and the questions it owes an answer. */
type Lane = {
  name: string; token?: any; opened: string; buffer: string; seq: number; answers: number; quiet?: any; lastAnswer: number
  waiting: Map<number, { ok: (a: Said) => void; no: (e: Error) => void }>
  opening?: Promise<any>
}
const newLane = (name: string): Lane => ({ name, opened: '', buffer: '', seq: 0, answers: 0, lastAnswer: 0, waiting: new Map() })
const nodeLane = newLane('context-mode')
const pythonLane = newLane('guards')
/** A hook that a lane answers: the helper that holds it, what the question carries for that helper, and its own command. */
type Held = { lane: Lane; name: string; root: string; helper: string[]; extra: { script?: string; root?: string }; own: string[]; ownLimit: number; word?: string }

const agents = new Map<string, string>()
const types = new Map<string, string>()

/** An error as a line of the record keeps it. JSON.parse quotes what it could not read; a hook out of time has a kind and no message. */
const messageOf = (err: any) => (err?.name === 'SyntaxError' ? 'an answer that is no JSON' : String(err?.message ?? err?.kind ?? err).slice(0, 400))

let recording = Promise.resolve()
let isTold = false
/** Notes a failure of a helper in the chat's own file: the call goes on with the hook's own command, so nobody would see it. Never the command or an output. */
function record($: Engine, line: object) {
  const at = new Date().toISOString()
  recording = recording.then(async () => {
    const [config, home] = [await $.env.get('CLAUDE_CONFIG_DIR'), (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))]
    if (!config && !home) throw new Error('no home folder')
    const file = `${String(config || `${home}/.claude`).replaceAll('\\', '/')}/mods-data/hook-lane/failures-${await $.session.id()}.jsonl`
    const old = (await $.fs.exists(file)) ? (await $.fs.read(file)).split('\n').filter(Boolean) : []
    await $.fs.write(file, [...old, JSON.stringify({ at, ...line })].slice(-LINES).join('\n') + '\n')
    if (isTold) return
    isTold = true
    $.ui.toast(`Hook Lane: a helper failed, the hook's own command was asked instead. Noted in ${file}`)
  }).catch((err) => { $.ui.log(`hook-lane: the failure could not be noted: ${String(err)}`, { to: 'debug' }) })
}

async function isLoaded($: Engine, name: string) {
  const loaded: any = await read($, { plugin: 'engine', key: 'plugins' } as const)
  return !loaded || loaded.some((p: any) => p.name === name && p.state !== 'disabled') // else switched off or removed since
}

/** context-mode's hook when the lane answers this event for it, else undefined. */
async function contextMode($: Engine, event: string, tool: string): Promise<Held | undefined> {
  taken ??= await read($, kept)
  if (!taken?.rules.some((r) => r.event === event && matches(r.matcher, tool))) return undefined
  const { root } = taken
  if (!(await isLoaded($, 'context-mode'))) return undefined
  const hook = root + '/hook.mjs'
  return { lane: nodeLane, name: 'context-mode', root, helper: ['node', `${$.plugin.root}/helper/ctxhost.mjs`, hook], extra: {}, own: ['node', hook, '--agent', 'claude-code'], ownLimit: LIMIT }
}

/** An end the lane itself decided on: whoever waits asks the own command, and that is no failure to note. */
const meant = (why: string) => Object.assign(new Error(why), { isMeant: true })

function drop(lane: Lane, why: Error) {
  lane.token = undefined
  for (const w of lane.waiting.values()) w.no(why)
  lane.waiting.clear()
}

/** Ends the helper at once, also in the middle of a hook. Whoever waits for it asks the own command. */
function kill($: Engine, lane: Lane, why: Error) {
  const old = lane.token
  drop(lane, why)
  void $.process.signal({ token: old, signal: 'SIGKILL' }).catch(() => {})
}

/** Closes the helper's input, so that it ends by itself. */
function end($: Engine, lane: Lane, why: Error) {
  const old = lane.token
  drop(lane, why)
  void $.process.end({ token: old }).catch(() => {})
}

/** Ends the helper, but only while nobody waits for it; the next question opens a new one. */
function retire($: Engine, lane: Lane) {
  if (!lane.token || lane.waiting.size > 0) return
  end($, lane, meant('retired'))
  lane.answers = 0
}

async function envOf($: Engine, root: string) {
  return { ...(await $.process.hookEnv()), CLAUDE_PLUGIN_ROOT: root }
}

// One reader for all questions: answers carry the number of the question, so parallel calls do not wait for each other.
async function listen($: Engine, lane: Lane, mine: any) {
  try {
    for (;;) {
      const p: any = await $.process.read({ token: mine })
      if (lane.token !== mine) return
      if ('exit' in p) {
        const why = `the helper is gone (${p.exit.signal ?? `code ${p.exit.code}`})`
        if (lane.waiting.size === 0) record($, { hook: lane.name, why }) // whoever waits notes it with its question
        return drop(lane, new Error(why))
      }
      if (p.stream !== 'stdout') continue // a program of the hook can print the command there, so it goes into no record
      lane.buffer += p.text
      for (let i = lane.buffer.indexOf('\n'); i >= 0; i = lane.buffer.indexOf('\n')) {
        const a = JSON.parse(lane.buffer.slice(0, i))
        lane.buffer = lane.buffer.slice(i + 1)
        lane.lastAnswer = Date.now()
        lane.waiting.get(a.id)?.ok(a)
        lane.waiting.delete(a.id)
      }
    }
  } catch (err) {
    if (lane.token === mine) drop(lane, err as Error)
    void $.process.close({ token: mine }).catch(() => {}) // nobody reads it any more: without this it lives on until the chat ends
  }
}

async function helper($: Engine, { lane, helper: argv, root }: Held) {
  const wanted = argv.join(' ')
  if (lane.token && lane.opened !== wanted) end($, lane, meant('context-mode was updated')) // while the chat ran
  if (lane.token) return lane.token
  lane.opening ??= (async () => {
    const o = await $.process.open({ argv, env: await envOf($, root) })
    Object.assign(lane, { token: o.token, opened: wanted, buffer: '' })
    void listen($, lane, lane.token)
    return lane.token
  })().finally(() => { lane.opening = undefined })
  return lane.opening
}

/** The question as a command hook reads it: half of a surrogate pair is U+FFFD there, in an argument and in its name. As a half it can crash a guard, and the call goes through. */
const textOf = (body: object) => JSON.stringify(body).replace(/\\(?:\\|ud[89a-f]..)/g, (found) => (found === '\\\\' ? found : '\\ufffd'))

async function ask($: Engine, held: Held, body: object, isOver: () => boolean, stop: AbortSignal): Promise<Said> {
  const { lane } = held
  lane.quiet?.cancel()
  if (lane.answers >= MOST) retire($, lane)
  const mine = await helper($, held)
  if (isOver()) throw meant('given up meanwhile') // the own command has the question: asked here too, an output would be stored twice
  const id = ++lane.seq
  const answer = new Promise<Said>((ok, no) => lane.waiting.set(id, { ok, no }))
  // On an interrupt the engine ends a hook's own process. The question is in `waiting` only as long as this very helper owes the answer.
  stop.addEventListener('abort', () => {
    if (!lane.waiting.has(id)) return
    $.ui.log('hook-lane: interrupted, the helper is ended', { to: 'debug' })
    kill($, lane, meant('the helper was ended by an interrupt'))
  })
  answer.then(() => { lane.answers++ }, () => {}).finally(() => { if (lane.waiting.size === 0) { lane.quiet?.cancel(); lane.quiet = $.clock.after(IDLE, () => retire($, lane)) } })
  await $.process.send({ token: mine, text: JSON.stringify({ id, body: textOf(body), session: (body as any).session_id, cwd: (body as any).cwd, ...held.extra }) + '\n' })
    .catch((err) => { lane.waiting.get(id)?.no(err); lane.waiting.delete(id); throw err }) // over 4 MiB it does not go through
  return answer
}

/** Today's way: the hook's own command. */
async function original($: Engine, { lane, own, ownLimit, root }: Held, body: object, stop: AbortSignal, why: unknown): Promise<Said | undefined> {
  const env = await envOf($, root)
  // Of several calls interrupted at once the first ends the helper; the interrupt of the others is here only now.
  if (stop.aborted) return undefined
  $.ui.log(`hook-lane: ${String(why)}; asked the hook's own command`, { to: 'debug' })
  const r = await $.process.run(own, { stdin: textOf(body), env, timeoutMs: ownLimit })
  $.ui.log(`hook-lane: own command ${(body as any).hook_event_name} code ${r.exitCode}, out ${r.stdout.length}, err ${r.stderr.slice(0, 300)}`, { to: 'debug' })
  if (r.isStdoutTruncated && lane === pythonLane) throw new Error('its output was cut') // a refusal in there would pass for plain words
  return { code: r.exitCode, stdout: r.stdout, stderr: r.stderr }
}

/** What the hook says. Undefined after an interrupt; with `failed` when nobody could answer, the own command neither. */
async function decide($: Engine, held: Held, body: object, stop: AbortSignal): Promise<Said | undefined> {
  if (stop.aborted) return undefined // interrupted before the question went out
  const started = Date.now()
  const tooSlow = new Error('the helper was silent past its limit')
  let timer: any
  let isOver = false
  // The helper answers one after another, so its silence counts from the last answer: a question waiting its turn is not late.
  const late = new Promise<never>((_, no) => {
    const arm = () => {
      const left = LIMIT - (Date.now() - Math.max(started, held.lane.lastAnswer))
      if (left > 0) timer = $.clock.after(left, arm)
      else no(tooSlow)
    }
    arm()
  })
  const stopped = new Promise<undefined>((ok) => stop.addEventListener('abort', () => ok(undefined)))
  try {
    if (held.word && JSON.stringify((body as any).tool_input).includes(held.word)) throw meant(`"${held.word}" asks for a process of its own`)
    const said = await Promise.race([ask($, held, body, () => isOver, stop), late, stopped])
    if (said?.failed) throw new Error(said.failed)
    if (said) parsed(said.stdout) // broken: asked again below
    return said
  } catch (err) {
    if (err === tooSlow && held.lane.token) kill($, held.lane, tooSlow)
    let own = 'answered'
    try {
      return await original($, held, body, stop, err)
    } catch (why) {
      own = `failed: ${String(why)}`
      $.ui.log(`hook-lane: the hook's own command failed too: ${String(why)}`, { to: 'debug' })
      return { code: 1, stdout: '', stderr: '', failed: String(why) }
    } finally {
      if (!stop.aborted && (own !== 'answered' || !(err as any)?.isMeant)) record($, { hook: held.name, event: (body as any).hook_event_name, tool: (body as any).tool_name, why: messageOf(err), own })
    }
  } finally {
    timer?.cancel()
    isOver = true
  }
}

/** Whether Claude Code runs a hook with this matcher for this tool: a plain list by name, anything else as a pattern found anywhere. */
export function matches(matcher: string | undefined, tool: string): boolean {
  if (!matcher || matcher === '*') return true
  const names = tool === 'Agent' ? [tool, 'Task'] : [tool] // its older name still counts
  if (/^[\w|, -]+$/.test(matcher)) return matcher.split(/[|,]/).some((name) => names.includes(name.trim()))
  return names.some((name) => new RegExp(matcher).test(name))
}

// `python <file>`, started without a shell, with a place this mod can tell: what else stands in ${} only the command hook knows.
const SCRIPT = /^(\$\{CLAUDE_PLUGIN_ROOT\}|[A-Za-z]:)?[\\/][^$]*\.py$/
const OF_CODE_MODE = /\bREPL\b/ // a guard of that mode's own tool stays a command: how a mod hears that tool was never seen, only read in the engine's types
type Found = { found: Guard[]; hooks: any[] }
const NONE: Found = { found: [], hooks: [] }
/** The hooks of a plugin that the held python may answer, if it has a hook-lane.json. */
async function guardsOf($: Engine, e: any): Promise<Found> {
  const root = e.root.replaceAll('\\', '/')
  const hooks = e.provides.hooks.filter((h: any) => h.type === 'command' && h.event === 'PreToolUse' && h.command === 'python' && h.args?.length === 1 && SCRIPT.test(h.args[0]) && !OF_CODE_MODE.test(h.matcher ?? ''))
  if (hooks.length === 0 || !(await $.fs.exists(root + '/hook-lane.json'))) return NONE
  const { own = {} } = JSON.parse(await $.fs.read(root + '/hook-lane.json'))
  const found = hooks.map((h: any) => {
    matches(h.matcher, '') // a pattern that is none throws here, and the plugin loads whole
    const script = h.args[0].replace('${CLAUDE_PLUGIN_ROOT}', root).replaceAll('\\', '/')
    const word = own[script.split('/').pop()]
    return { plugin: e.name, from: originOf(e), root, script, ...(h.matcher ? { matcher: h.matcher } : {}), ...(word ? { own: String(word) } : {}) }
  })
  return { found, hooks }
}

/** What tells a plugin from another of its name, and stays when it is updated. Folders given to a chat share theirs, so there the folder counts too. */
const originOf = (e: any): string => (e.provenance.endsWith('@inline') ? `${e.provenance} ${e.root}` : e.provenance)

/** The guards this tool is asked about, each once however many matchers it stands under. */
async function guardsFor($: Engine, tool: string): Promise<Held[]> {
  const found: Held[] = []
  for (const g of await guardsNow($)) {
    if (found.some((h) => h.extra.script === g.script && h.root === g.root) || !matches(g.matcher, tool) || !(await isLoaded($, g.plugin))) continue
    found.push({ lane: pythonLane, name: g.script.split('/').pop()!, root: g.root, helper: ['python', `${$.plugin.root}/helper/pyhost.py`], extra: { script: g.script, root: g.root }, own: ['python', g.script], ownLimit: OWN_LIMIT, word: g.own })
  }
  return found
}

/** What a PreToolUse command hook reads on its input. */
async function bodyOf($: Engine, e: any) {
  const { tool, tool_use_id, $shadowed, ...rest } = e
  const tool_input = { ...rest, ...$shadowed } // the engine puts an argument there whose name one of its own fields has taken
  const agent = agents.get(tool_use_id)
  const info = await $.session.info()
  const agent_type = agent ? types.get(agent) ?? (await read($, keptTypes))[agent] : info.agentType
  return {
    session_id: await $.session.id(), transcript_path: info.transcriptPath, cwd: await $.session.cwd(),
    ...(agent ? { agent_id: agent } : {}), ...(agent_type ? { agent_type } : {}),
    hook_event_name: 'PreToolUse', tool_name: tool, tool_input, tool_use_id,
  }
}

/** What a hook says before a call. A guard nobody could ask refuses it. */
async function verdict($: Engine, held: Held, body: object, stop: AbortSignal): Promise<any> {
  const said = await decide($, held, body, stop)
  const mine = said?.failed && held.lane === pythonLane
    ? { deny: `Hook Lane could not run ${held.name}, so this call was not checked and does not go through. Try it again. (${said.failed.slice(0, 200)})` }
    : read1(said, true, `[${held.own.join(' ')}]: `)
  if (mine.deny !== undefined) mine.deny = refusal((body as any).tool_name, mine.deny)
  return mine
}

/** The engine's own words before a command hook's refusal (for the file tools it leaves them out unless some mod hooks this event). */
const refusal = (tool: string, why: string) => `PreToolUse:${tool} hook error: ${why}`

/** The JSON a hook printed, {} for plain words; throws on what only begins like JSON. trim() takes a byte order mark too, JSON.parse would not. */
const parsed = (stdout: string): any => (stdout.trim().startsWith('{') ? JSON.parse(stdout.trim()) : {})
function jsonOf(stdout: string): any {
  try { return parsed(stdout) } catch { return {} }
}

const FORM: Record<string, string | string[]> = {
  continue: 'boolean', suppressOutput: 'boolean', stopReason: 'string', decision: ['approve', 'block'], reason: 'string', systemMessage: 'string', hookSpecificOutput: 'object',
  hookEventName: ['PreToolUse'], permissionDecision: ['allow', 'deny', 'ask', 'defer'], permissionDecisionReason: 'string', updatedInput: 'object', additionalContext: 'string',
}
/** Claude Code drops an answer whole when one field is not as it should be or the event is not named. Here it may still refuse, but permit nothing. */
const isSound = (o: any, h: any) => (!o.hookSpecificOutput || h.hookEventName) && [o, h].every((part) => Object.entries(part).every(([name, value]) => {
  const form = FORM[name]
  return Array.isArray(form) ? form.includes(value as string) : value !== null && !Array.isArray(value) && typeof value === form
}))

/** A command hook's exit code and JSON, as a hooks module says the same. The JSON counts with any exit code, and before what code 2 says. */
export function read1(said: Said | undefined, isPre: boolean, who = ''): any {
  if (!said) return {}
  const o = jsonOf(said.stdout)
  const h = o.hookSpecificOutput ?? {}
  const why = String(h.permissionDecisionReason ?? o.reason ?? '')
  const out: any = {}
  if (isPre) {
    const permits = isSound(o, h)
    if (h.permissionDecision === 'deny' || o.decision === 'block') out.deny = why || 'Blocked by hook'
    else if (said.code === 2) out.deny = who + (said.stderr.trim() || 'No stderr output')
    else if (o.continue === false) out.deny = o.stopReason ?? '' // a mod cannot end the turn as a command hook can, but the call must not run
    else if (h.permissionDecision === 'ask' || h.permissionDecision === 'defer') out.ask = why // a mod cannot put a call off
    else if (permits && (h.permissionDecision === 'allow' || o.decision === 'approve')) out.allow = true
    if (permits && h.updatedInput) out.updatedInput = h.updatedInput
  } else {
    if (o.decision === 'block') out.block = why
    else if (said.code === 2) out.block = said.stderr.trim()
    if (h.updatedToolOutput !== undefined) out.updatedToolOutput = h.updatedToolOutput
  }
  if (h.additionalContext && typeof h.additionalContext === 'string') out.additionalContext = [h.additionalContext]
  return out
}

/** The hooks beside it answered too: refusal over question over permission, notes added up. */
export function join(rest: any, mine: any): any {
  const out = { ...rest }
  const notes = [...(mine.additionalContext ?? []), ...(rest.additionalContext ?? [])]
  if (notes.length > 0) out.additionalContext = notes
  if (mine.updatedInput && !rest.updatedInput) out.updatedInput = mine.updatedInput
  if (mine.updatedToolOutput !== undefined && rest.updatedToolOutput === undefined) out.updatedToolOutput = mine.updatedToolOutput
  if (mine.block !== undefined && rest.block === undefined) out.block = mine.block
  if (rest.deny === undefined) {
    if (mine.deny !== undefined) { delete out.ask; delete out.allow; out.deny = mine.deny }
    else if (rest.ask === undefined && mine.ask !== undefined) { delete out.allow; out.ask = mine.ask }
    else if (rest.ask === undefined && mine.allow) out.allow = true
  }
  return out
}

/** Says once that the lane is idle; nobody would notice otherwise that the gain is gone. */
function tell($: Engine) {
  if (!untested) return
  try { $.ui.toast(`Hook Lane is idle: context-mode ${untested} is not tested yet, its hooks run as usual.`) } catch {} // a build without toasts
  untested = undefined
}

/** Goes on without this hook, or with what it had from next already: nothing runs twice. Without a catch the engine unloads the mod when the process
 * all mods share hangs while the hook is under way, and the guards are off without a word. */
const goOn = (_$: unknown, e: any, next: (e: any) => any) => next(e)

/** Before a call: context-mode and the guards are asked beside whatever else is there. */
async function guarded($: Engine, e: any, next: any) {
  const asked = [await contextMode($, 'PreToolUse', e.tool), ...(await guardsFor($, e.tool))].filter((held) => held !== undefined)
  if (asked.length === 0) return next(e)
  const body = await bodyOf($, e)
  const [rest, ...answers] = await Promise.all([next(e), ...asked.map((held) => verdict($, held, body, next.signal))])
  return answers.reduce(join, rest)
}

/** When that fails, nobody knows what a guard would have said. */
async function refuse($: Engine, e: any, next: any) {
  const isGuarded = await guardsNow($).then((all) => all.length > 0, () => true)
  if (!isGuarded) return next(e)
  record($, { hook: 'guards', event: 'PreToolUse', tool: e.tool, why: messageOf(next.error) })
  return { deny: refusal(e.tool, 'Hook Lane failed before the guards could answer, so this call was not checked and does not go through. Try it again.') }
}

export const register: Register = (on) => {
  on('plugin.register', async ($, e, next) => {
    if (e.name !== 'context-mode') {
      const { found, hooks } = await guardsOf($, e).catch((err): Found => { record($, { hook: e.name, why: `hook-lane.json: ${String(err).slice(0, 300)}` }); return NONE })
      if (found.length === 0 && !(await guardsNow($)).some((g) => g.from === originOf(e))) return next(e)
      await change($, (all) => [...all.filter((g) => g.from !== originOf(e)), ...found]) // before anything is taken out, as below
      $.ui.log(`hook-lane: took ${JSON.stringify(found)}`, { to: 'debug' })
      return next({ ...e, provides: { ...e.provides, hooks: e.provides.hooks.filter((h) => !hooks.includes(h)) } })
    }
    if (!TESTED.includes(e.version ?? '')) {
      taken = null
      untested = e.version ?? 'without a version'
      await update($, kept, () => null)
      $.ui.log(`hook-lane: context-mode ${e.version} is not a tested version, left as it is`, { to: 'debug' })
      return next(e)
    }
    const isOurs = (h: any) => h.type === 'command' && EVENTS.includes(h.event) && h.command.includes('/hook.mjs"')
    const now: Taken = { root: e.root.replaceAll('\\', '/'), rules: e.provides.hooks.filter(isOurs).map((h: any) => ({ event: h.event, matcher: h.matcher })) }
    await update($, kept, () => now) // before anything is taken out: if this fails, context-mode loads whole
    taken = now
    $.ui.log(`hook-lane: took ${JSON.stringify(taken)}`, { to: 'debug' })
    return next({ ...e, provides: { ...e.provides, hooks: e.provides.hooks.filter((h) => !isOurs(h)) } })
  }).catch(goOn)
  on('session.start', async ($, e, next) => { // also runs when the engine restarts its worker
    taken ??= await read($, kept)
    await guardsNow($)
    tell($)
    return next(e)
  }).catch(goOn)
  on('classic.SessionStart', async ($, e: any, next) => { // /clear empties the chat's state
    const now = taken
    if (now) await update($, kept, () => now)
    if (guards?.length) await change($, (all) => all)
    return next(e)
  }).catch(goOn)
  on('classic.SubagentStart', async ($, e: any, next) => {
    types.set(e.agent_id, e.agent_type)
    if (guards?.length) await update($, keptTypes, (all) => ({ ...all, [e.agent_id]: e.agent_type })) // a guard may judge by it, also after the worker restarted
    return next(e)
  }).catch(goOn)
  on('tool.call', async (_$, e: any, next) => {
    if (e.agentId) agents.set(e.tool_use_id, e.agentId)
    try { return await next(e) } finally { agents.delete(e.tool_use_id) }
  }).catch(goOn)
  on('classic.PreToolUse', guarded).catch(refuse)
  on('classic.PreToolUse', { tool: 'REPL' as any }, guarded).catch(refuse) // Code Mode's own tool reaches only a hook that names it: for the guards of every tool
  on('classic.PostToolUse', async ($, e: any, next) => {
    const held = await contextMode($, 'PostToolUse', e.tool_name)
    if (!held) return next(e)
    const [rest, said] = await Promise.all([next(e), decide($, held, e, next.signal)])
    return join(rest, read1(said, false))
  }).catch(goOn)
  on('classic.PostToolUseFailure', async ($, e: any, next) => {
    const held = await contextMode($, 'PostToolUseFailure', e.tool_name)
    if (!held) return next(e)
    const [rest, said] = await Promise.all([next(e), decide($, held, e, next.signal)])
    return join(rest, read1(said, false))
  }).catch(goOn)
}

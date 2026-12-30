import { atom, read, update } from 'claude-code'
import type { EngineInterface as Engine, Register } from 'claude-code'
import type { Taken } from '../types'

// context-mode's three tool hooks are answered by one held node process (helper/ctxhost.mjs) that
// runs its unchanged hook.mjs. SessionStart and UserPromptSubmit stay commands: once a chat or a prompt, no gain.
// The versions the whole set of tests ran on. Any other loads whole, as if this mod were not there, until the set has run on it.
const TESTED = ['2.2.17', '2.2.22', '2.2.24']
const EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure']
const IDLE = 900_000 // a quiet helper ends after 15 minutes
const MOST = 1000 // and after so many answers: its memory grows, 81 MB after 1,200, 216 MB after 7,200
const LINES = 200 // the most a chat's record of failures keeps
const LIMIT = 5000 // the timeout context-mode's own hooks.json gives these hooks; the registration does not carry it

type Said = { code: number; stdout: string; stderr: string; failed?: string }

// What was taken out of the registration. Kept in the chat's state as well: when any mod hangs, the engine restarts the process
// all mods run in, registers nothing again, and a mod that forgot would leave context-mode switched off without a word.
const kept = atom({ plugin: 'hook-lane', key: 'taken' } as const, null as Taken | null, { shape: 'taken-1' })
let taken: Taken | null | undefined
let untested: string | undefined // the version context-mode was left alone for, until the person was told
let token: any
let tokenRoot = ''
let buffer = ''
let seq = 0
let answers = 0
let quiet: any
let lastAnswer = 0
let lastWords = '' // what the helper wrote to stderr
const waiting = new Map<number, { ok: (a: Said) => void; no: (e: Error) => void }>()
const agents = new Map<string, string>()
const types = new Map<string, string>()

let recording = Promise.resolve()
let isTold = false
/** Notes a failure of a helper in the chat's own file: the call goes on with the hook's own command, so nobody would see it. Never the command or an output. */
function record($: Engine, line: object) {
  const at = new Date().toISOString()
  recording = recording.then(async () => {
    const [config, home] = [await $.env.get('CLAUDE_CONFIG_DIR'), (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))]
    const file = `${String(config || `${home}/.claude`).replaceAll('\\', '/')}/mods-data/hook-lane/failures-${await $.session.id()}.jsonl`
    const old = (await $.fs.exists(file)) ? (await $.fs.read(file)).split('\n').filter(Boolean) : []
    await $.fs.write(file, [...old, JSON.stringify({ at, ...line })].slice(-LINES).join('\n') + '\n')
    if (isTold) return
    isTold = true
    $.ui.toast(`Hook Lane: a helper failed, the hook's own command was asked instead. Noted in ${file}`)
  }).catch((err) => { $.ui.log(`hook-lane: the failure could not be noted: ${String(err)}`, { to: 'debug' }) })
}

/** The folder of context-mode when the lane answers this hook for it, else undefined. */
async function rootFor($: Engine, event: string, tool: string): Promise<string | undefined> {
  taken ??= await read($, kept)
  if (!taken?.rules.some((r) => r.event === event && (!r.matcher || r.matcher === '*' || new RegExp(r.matcher).test(tool)))) return undefined
  const { root } = taken
  const loaded: any = await read($, { plugin: 'engine', key: 'plugins' } as const)
  if (loaded && !loaded.some((p: any) => p.name === 'context-mode' && p.state !== 'disabled')) return undefined // switched off or removed since
  return root
}

/** An end the lane itself decided on: whoever waits asks the own command, and that is no failure to note. */
const meant = (why: string) => Object.assign(new Error(why), { isMeant: true })

function drop(why: Error) {
  token = undefined
  buffer = ''
  for (const w of waiting.values()) w.no(why)
  waiting.clear()
}

/** Ends the helper at once, also in the middle of a hook. Whoever waits for it asks the own command. */
function kill($: Engine, why: Error) {
  const old = token
  drop(why)
  void $.process.signal({ token: old, signal: 'SIGKILL' }).catch(() => {})
}

/** Ends the helper, but only while nobody waits for it; the next question opens a new one. */
function retire($: Engine) {
  if (!token || waiting.size > 0) return
  const old = token
  drop(meant('retired'))
  answers = 0
  void $.process.end({ token: old }).catch(() => {})
}

async function envOf($: Engine, root: string) {
  return { ...(await $.process.hookEnv()), CLAUDE_PLUGIN_ROOT: root }
}

// One reader for all questions: answers carry the number of the question, so parallel calls do not wait for each other.
async function listen($: Engine, mine: any) {
  try {
    for (;;) {
      const p: any = await $.process.read({ token: mine })
      if (token !== mine) return
      if ('exit' in p) {
        const why = `the helper is gone (${p.exit.signal ?? `code ${p.exit.code}`})${lastWords ? `: ${lastWords}` : ''}`
        if (waiting.size === 0) record($, { hook: 'context-mode', why }) // whoever waits notes it with its question
        return drop(new Error(why))
      }
      if (p.stream !== 'stdout') { lastWords = (lastWords + p.text).trim().slice(-300); continue }
      buffer += p.text
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const a = JSON.parse(buffer.slice(0, i))
        buffer = buffer.slice(i + 1)
        lastAnswer = Date.now()
        waiting.get(a.id)?.ok(a)
        waiting.delete(a.id)
      }
    }
  } catch (err) {
    if (token === mine) drop(err as Error)
    void $.process.close({ token: mine }).catch(() => {}) // nobody reads it any more: without this it lives on until the chat ends
  }
}

let opening: Promise<any> | undefined
async function helper($: Engine, root: string) {
  if (token && tokenRoot !== root) { // context-mode was updated while the chat ran
    const old = token
    drop(meant('context-mode was updated'))
    void $.process.end({ token: old }).catch(() => {})
  }
  if (token) return token
  opening ??= (async () => {
    const o = await $.process.open({ argv: ['node', `${$.plugin.root}/helper/ctxhost.mjs`, root + '/hook.mjs'], env: await envOf($, root) })
    token = o.token
    tokenRoot = root
    buffer = ''
    lastWords = ''
    void listen($, token)
    return token
  })().finally(() => { opening = undefined })
  return opening
}

async function ask($: Engine, root: string, body: object, isOver: () => boolean, stop: AbortSignal): Promise<Said> {
  quiet?.cancel()
  if (answers >= MOST) retire($)
  const mine = await helper($, root)
  if (isOver()) throw meant('given up meanwhile') // the own command has the question: asked here too, an output would be stored twice
  const id = ++seq
  const answer = new Promise<Said>((ok, no) => waiting.set(id, { ok, no }))
  // On an interrupt the engine ends a hook's own process. The question is in `waiting` only as long as this very helper owes the answer.
  stop.addEventListener('abort', () => {
    if (!waiting.has(id)) return
    $.ui.log('hook-lane: interrupted, the helper is ended', { to: 'debug' })
    kill($, meant('the helper was ended by an interrupt'))
  })
  answer.then(() => { answers++ }, () => {}).finally(() => { if (waiting.size === 0) { quiet?.cancel(); quiet = $.clock.after(IDLE, () => retire($)) } })
  await $.process.send({ token: mine, text: JSON.stringify({ id, body: JSON.stringify(body), session: (body as any).session_id, cwd: (body as any).cwd }) + '\n' })
    .catch((err) => { waiting.get(id)?.no(err); waiting.delete(id); throw err }) // over 4 MiB it does not go through
  return answer
}

/** Today's way: the plugin's own command. */
async function original($: Engine, root: string, body: object, stop: AbortSignal, why: unknown): Promise<Said | undefined> {
  const env = await envOf($, root)
  // Of several calls interrupted at once the first ends the helper; the interrupt of the others is here only now.
  if (stop.aborted) return undefined
  $.ui.log(`hook-lane: ${String(why)}; asked the plugin's own command`, { to: 'debug' })
  const r = await $.process.run(['node', root + '/hook.mjs', '--agent', 'claude-code'], { stdin: JSON.stringify(body), env, timeoutMs: LIMIT })
  $.ui.log(`hook-lane: own command ${(body as any).hook_event_name} code ${r.exitCode}, out ${r.stdout.length}, err ${r.stderr.slice(0, 300)}`, { to: 'debug' })
  return { code: r.exitCode, stdout: r.stdout, stderr: r.stderr }
}

async function decide($: Engine, root: string, body: object, stop: AbortSignal): Promise<Said | undefined> {
  if (stop.aborted) return undefined // interrupted before the question went out
  const started = Date.now()
  const tooSlow = new Error('the helper was silent past its limit')
  let timer: any
  let isOver = false
  // The helper answers one after another, so its silence counts from the last answer: a question waiting its turn is not late.
  const late = new Promise<never>((_, no) => {
    const arm = () => {
      const left = LIMIT - (Date.now() - Math.max(started, lastAnswer))
      if (left > 0) timer = $.clock.after(left, arm)
      else no(tooSlow)
    }
    arm()
  })
  const stopped = new Promise<undefined>((ok) => stop.addEventListener('abort', () => ok(undefined)))
  try {
    const said = await Promise.race([ask($, root, body, () => isOver, stop), late, stopped])
    if (said?.failed) throw new Error(said.failed)
    if (said?.code === 0 && said.stdout.trim().startsWith('{')) JSON.parse(said.stdout) // broken: asked again below
    return said
  } catch (err) {
    if (err === tooSlow && token) kill($, tooSlow)
    let own = 'answered'
    try {
      return await original($, root, body, stop, err)
    } catch (why) {
      own = `failed: ${String(why)}`
      $.ui.log(`hook-lane: the plugin's own command failed too: ${String(why)}`, { to: 'debug' })
      return undefined
    } finally {
      if (!stop.aborted && !(err as any)?.isMeant) record($, { hook: 'context-mode', event: (body as any).hook_event_name, tool: (body as any).tool_name, why: String((err as any)?.message ?? err).slice(0, 400), own })
    }
  } finally {
    timer?.cancel()
    isOver = true
  }
}

/** A command hook's exit code and JSON, as a hooks module says the same. */
export function read1(said: Said | undefined, isPre: boolean): any {
  if (!said) return {}
  if (said.code === 2) return isPre ? { deny: said.stderr.trim() } : { block: said.stderr.trim() }
  if (said.code !== 0 || !said.stdout.trim().startsWith('{')) return {}
  const o = JSON.parse(said.stdout)
  const h = o.hookSpecificOutput ?? {}
  const why = h.permissionDecisionReason ?? o.reason ?? ''
  const out: any = {}
  if (h.additionalContext) out.additionalContext = [h.additionalContext]
  if (isPre) {
    if (h.permissionDecision === 'deny' || o.decision === 'block') out.deny = why
    else if (h.permissionDecision === 'ask') out.ask = why
    else if (h.permissionDecision === 'allow') out.allow = true
    if (h.updatedInput) out.updatedInput = h.updatedInput
  } else {
    if (o.decision === 'block') out.block = why
    if (h.updatedToolOutput !== undefined) out.updatedToolOutput = h.updatedToolOutput
  }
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

export const register: Register = (on) => {
  on('plugin.register', async ($, e, next) => {
    if (e.name !== 'context-mode') return next(e)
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
  })
  on('session.start', async ($, e, next) => { taken ??= await read($, kept); tell($); return next(e) }) // also runs when the engine restarts its worker
  on('classic.SessionStart', async ($, e: any, next) => { // /clear empties the chat's state
    const now = taken
    if (now) await update($, kept, () => now)
    return next(e)
  })
  on('classic.SubagentStart', (_$, e: any, next) => { types.set(e.agent_id, e.agent_type); return next(e) })
  on('tool.call', async (_$, e: any, next) => {
    if (e.agentId) agents.set(e.tool_use_id, e.agentId)
    try { return await next(e) } finally { agents.delete(e.tool_use_id) }
  })
  on('classic.PreToolUse', async ($, e: any, next) => {
    const root = await rootFor($, 'PreToolUse', e.tool)
    if (!root) return next(e)
    const { tool, tool_use_id, ...tool_input } = e
    const agent = agents.get(tool_use_id)
    const info = await $.session.info()
    const body = {
      session_id: await $.session.id(), transcript_path: info.transcriptPath, cwd: await $.session.cwd(),
      ...(agent ? { agent_id: agent, agent_type: types.get(agent) } : {}),
      hook_event_name: 'PreToolUse', tool_name: tool, tool_input, tool_use_id,
    }
    const [rest, said] = await Promise.all([next(e), decide($, root, body, next.signal)])
    const mine = read1(said, true)
    // The engine's own words before a command hook's refusal (for the file tools it leaves them out unless some mod hooks this event).
    if (mine.deny !== undefined) mine.deny = `PreToolUse:${tool} hook error: ${mine.deny}`
    return join(rest, mine)
  })
  on('classic.PostToolUse', async ($, e: any, next) => {
    const root = await rootFor($, 'PostToolUse', e.tool_name)
    if (!root) return next(e)
    const [rest, said] = await Promise.all([next(e), decide($, root, e, next.signal)])
    return join(rest, read1(said, false))
  })
  on('classic.PostToolUseFailure', async ($, e: any, next) => {
    const root = await rootFor($, 'PostToolUseFailure', e.tool_name)
    if (!root) return next(e)
    const [rest, said] = await Promise.all([next(e), decide($, root, e, next.signal)])
    return join(rest, read1(said, false))
  })
}

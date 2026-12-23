import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { IconState, Look, PlanStep, Row, Subject, Worker, WorkerStatus } from '../types'
import { iconSvg, STYLE_IDS, SUBJECTS } from './icons'
import { clip, cwdOf, parseChunk, projectOf } from './parse'
import { langOf, WORDS } from './words'

const PANE = 'cli-agents'
// The engine draws the first 100,000 characters of a pane's texts; the brief and the newest
// rows are kept within this, which also stays under the state limit even fully JSON-escaped.
const DRAW_MAX = 80_000
// And at most this many rows: a row is up to 3 nodes, a pane at most 20,000.
const ROWS_MAX = 2_000
// The most one tick reads of a transcript; a larger backlog comes over the next ticks.
// its base64 answer is exactly 4 MiB, the most fs.read answers
const READ_MAX = 3 << 20
// How much of a transcript's start is read for the folder its session works in
const HEAD = 64 << 10

// savvy-progress's CLI workers, copied only when they change: its `agents` is rewritten
// every second, and a pane that read it would redraw all its rows as often
const workers = atom({ plugin: 'cli-agents', key: 'workers' } as const, [])
const selected = atom({ plugin: 'cli-agents', key: 'selected' } as const, '')
const rows = atom({ plugin: 'cli-agents', key: 'rows' } as const, [])
const plan = atom({ plugin: 'cli-agents', key: 'plan' } as const, [])
const sent = atom({ plugin: 'cli-agents', key: 'sent' } as const, '')
const looks = atom({ plugin: 'cli-agents', key: 'looks' } as const, {})
const isPicking = atom({ plugin: 'cli-agents', key: 'isPicking' } as const, false)
// savvy-progress lists the CLI workers and says which one the person asked for
const savvyAgents = { plugin: 'savvy-progress', key: 'agents' } as const
const savvyView = { plugin: 'savvy-progress', key: 'cliView' } as const

// The follower of the shown worker's transcript file; it starts over on a reload or another pick.
type Follow = { id: string; offset: number; rest: string; skip: Set<string>; rows: Row[]; plan: PlanStep[]; isCut?: boolean }
let follow: Follow | undefined
const paths = new Map<string, string>()
// Each worker's project, once its transcript told it; '' when its start names no folder
const projects = new Map<string, string>()
// When a transcript, or the folder in it, was last looked for in vain; again after MISS_MS.
const misses = new Map<string, number>()
const MISS_MS = 10_000
let viewVersion = -1
// A tick still reading; the next one skips, so two never read the same bytes.
let busy = false

const GLYPH: Record<WorkerStatus, string> = { running: '●', done: '✓', failed: '✕' }
const STEP_GLYPH: Record<PlanStep['status'], string> = { completed: '✓', in_progress: '▸', pending: '○' }
const RANK: Record<IconState, number> = { run: 0, quiet: 1, done: 2, fail: 2 }
// The dark ground of each subject's icon, and the texts on it, which must not follow a light theme
const TINT: Record<Subject, string> = { cabin: '#1f2a1c', van: '#2c2517', sheet: '#1a2730', terminal: '#2c1f2a' }
const INK = '#f4f5f7'
const SOFT = '#d5d8df'
const DIM = '#a4a8b3'

const words = async ($: EngineInterface) => {
  const { language } = ((await $.settings.read().catch(() => undefined)) ?? {}) as Record<string, unknown>
  let locale = ''
  try {
    locale = Intl.DateTimeFormat().resolvedOptions().locale
  } catch {
    // English then
  }
  return WORDS[langOf(language, locale)]
}

const stateOf = (w: Worker): IconState => (w.status === 'failed' ? 'fail' : w.status === 'done' ? 'done' : w.isQuiet ? 'quiet' : 'run')
const shareOf = (w: Omit<Worker, 'from'>): number => (w.status === 'done' ? 1 : w.stepTotal ? Math.min(1, Math.max(0, w.stepDone / w.stepTotal)) : 0.5)

// The icons the person picked, one key a project, so two chats never write over each other's
const LOOK_KEY = 'look/'
const isLook = (v: unknown): v is Look => !!v && STYLE_IDS.includes((v as Look).style) && SUBJECTS.includes((v as Look).subject)
const hash = (text: string): number => [...text].reduce((h, c) => (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0, 7)
const lookOf = (all: Record<string, Look>, project: string): Look =>
  Object.hasOwn(all, project) ? all[project]! : { style: 'orbs', subject: SUBJECTS[hash(project) % SUBJECTS.length]! }

const loadLooks = async ($: EngineInterface): Promise<void> => {
  try {
    const keys = (await $.store.keys()).filter(k => k.startsWith(LOOK_KEY))
    const stored = await Promise.all(keys.map(async k => [k.slice(LOOK_KEY.length), await $.store.get(k)] as const))
    await update($, looks, () => Object.fromEntries(stored.filter((s): s is readonly [string, Look] => isLook(s[1]))))
  } catch {
    // A store that cannot be read: the picks known so far stay
  }
}
// Each pick waits for the one before, or it would read the store without it
let lastPick = Promise.resolve()
const pickLook = ($: EngineInterface, project: string, part: Partial<Look>): Promise<void> => {
  const pick = async () => savePick($, project, part)
  return (lastPick = lastPick.then(pick, pick))
}
const savePick = async ($: EngineInterface, project: string, part: Partial<Look>): Promise<void> => {
  try {
    // Another chat may have changed the other part since this one read it
    const kept = await $.store.get(LOOK_KEY + project)
    const look = { ...(isLook(kept) ? kept : lookOf(await read($, looks), project)), ...part }
    await update($, looks, all => ({ ...all, [project]: look }))
    await $.store.set(LOOK_KEY + project, look)
  } catch (err) {
    $.ui.toast((await words($)).notKept(String(err)))
  }
}

// Claude Code's own folder, as connector-trim finds it: CLAUDE_CONFIG_DIR when set, else
// .claude at home; a USERPROFILE that is no Windows path (WSL hands one over) is not it.
const configDir = async ($: EngineInterface): Promise<string> => {
  const [profile = '', home = '', config = ''] = await Promise.all([$.env.get('USERPROFILE'), $.env.get('HOME'), $.env.get('CLAUDE_CONFIG_DIR')])
  if (config) return config.replace(/\\/g, '/').replace(/\/+$/, '')
  return `${(/^[A-Za-z]:[\\/]/.test(profile) ? profile : home || profile).replace(/\\/g, '/').replace(/\/+$/, '')}/.claude`
}

// Finds `<id>.jsonl` under ~/.claude/projects; a worker runs in a project folder of its own.
const findPath = async ($: EngineInterface, id: string): Promise<string> => {
  const known = paths.get(id)
  if (known) return known
  const now = await $.clock.now()
  if (now - (misses.get(id) ?? -Infinity) < MISS_MS) return ''
  const among = async (dirs: string[]) => {
    const candidates = dirs.map(d => `${d}/${id}.jsonl`)
    const found = await Promise.all(candidates.map(p => $.fs.exists(p).catch(() => false)))
    return candidates[found.indexOf(true)]
  }
  // The other workers' folders first: all of them can be well over a thousand
  let p = await among([...new Set([...paths.values()].map(f => f.slice(0, f.lastIndexOf('/'))))])
  if (!p) {
    const root = `${await configDir($)}/projects`
    p = await among((await $.fs.list(root).catch(() => [])).filter(d => d.kind !== 'file').map(d => `${root}/${d.name}`))
  }
  if (p) paths.set(id, p)
  else misses.set(id, now)
  return p ?? ''
}

// Reads which project a worker is in from the start of its transcript, once it is there
const findProject = async ($: EngineInterface, id: string): Promise<void> => {
  if (projects.has(id)) return
  const now = await $.clock.now()
  if (now - (misses.get(id) ?? -Infinity) < MISS_MS) return
  const path = await findPath($, id)
  if (!path) return
  misses.set(id, now)
  const { base64 } = await $.fs.read(path, { as: 'bytes', offset: 0, length: HEAD })
  const bytes = Uint8Array.fromBase64(base64)
  const name = projectOf(cwdOf(new TextDecoder().decode(bytes)))
  // A file just begun may not name its folder yet
  if (name || bytes.length === HEAD) projects.set(id, name)
}

// Never cost, tokens or time: savvy-progress writes those every second. Running first, then
// quiet, then finished; the newest first in each.
const listWorkers = async ($: EngineInterface, old: Worker[]): Promise<Worker[]> => {
  const { value = [] } = await $.state.get(savvyAgents)
  return value
    .filter(a => a.id.startsWith('cli:'))
    .map(a => {
      const id = a.id.slice(4)
      const was = old.find(o => o.id === id)
      const w = {
        id,
        title: clip(a.description || 'CLI worker', 120),
        model: a.model,
        status: a.status,
        isQuiet: a.status === 'running' && a.unresponsive === true,
        project: projects.get(id) ?? was?.project ?? '',
        note: clip(a.stepNote ?? '', 120),
        stepDone: a.stepDone ?? 0,
        stepTotal: a.stepTotal ?? 0,
      }
      const share = shareOf(w)
      const before = was ? shareOf(was) : share
      return { ...w, from: before === share ? (was?.from ?? share) : before }
    })
    .reverse()
    .sort((a, b) => RANK[stateOf(a)] - RANK[stateOf(b)])
}

// Reads what the shown worker's file gained since the last tick.
const pull = async ($: EngineInterface, id: string): Promise<void> => {
  if (follow?.id !== id) {
    follow = { id, offset: 0, rest: '', skip: new Set(), rows: [], plan: [] }
    await update($, rows, () => [])
    await update($, plan, () => [])
  }
  const f = follow
  const path = await findPath($, id)
  if (!path) return
  const { size } = await $.fs.stat(path)
  if (size < f.offset) {
    follow = undefined
    return pull($, id)
  }
  if (size === f.offset) return
  const length = Math.min(READ_MAX, size - f.offset)
  const { base64 } = await $.fs.read(path, { as: 'bytes', offset: f.offset, length })
  const bytes = Uint8Array.fromBase64(base64)
  // Bytes are cut, not text, so the offset is exact whatever the file holds: whole
  // lines only, and a line over READ_MAX in pieces cut before a split character.
  let cut = bytes.lastIndexOf(10) + 1
  if (!cut) {
    if (length < READ_MAX) return
    cut = charStart(bytes)
  }
  f.offset += cut
  const whole = new TextDecoder().decode(bytes.subarray(0, cut))
  const parsed = parseChunk(f.rest, whole, f.skip, f.plan)
  f.rest = parsed.rest
  f.plan = parsed.plan
  if (JSON.stringify(f.plan) !== JSON.stringify(await read($, plan))) await update($, plan, () => f.plan)
  if (!parsed.rows.length) return
  const all = [...f.rows, ...parsed.rows]
  // The brief stays in front. parse.ts has cut it to 4,000 characters, so its place is set aside whole
  const brief = all.find(r => r.kind === 'prompt')
  const floor = Math.max(0, all.length - ROWS_MAX + (brief ? 1 : 0))
  let i = all.length
  for (let n = brief ? brief.text.length + 4 : 0; i > floor && (n += all[i - 1].text.length + 4) <= DRAW_MAX; ) i--
  f.rows = all.slice(i)
  if (brief && !f.rows.includes(brief)) {
    f.rows.unshift(brief)
    // With only the brief dropped nothing is missing after it
    if (i > all.indexOf(brief) + 1) f.isCut = true
  }
  await update($, rows, () => f.rows)
}

// Where a chunk ends on a whole character: before a UTF-8 sequence the chunk cut short.
const charStart = (bytes: Uint8Array): number => {
  let k = bytes.length - 1
  while (k > 0 && bytes.length - k < 4 && (bytes[k] & 0xc0) === 0x80) k--
  const lead = bytes[k]
  const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1
  return k > 0 && bytes.length - k < need ? k : bytes.length
}

const select = async ($: EngineInterface, id: string): Promise<void> => {
  await update($, selected, () => id)
  await update($, sent, () => '')
  await update($, isPicking, () => false)
}
const syncWorkers = async ($: EngineInterface): Promise<Worker[]> => {
  const old = await read($, workers)
  const list = await listWorkers($, old)
  if (JSON.stringify(old) !== JSON.stringify(list)) await update($, workers, () => list)
  return list
}
// the list is copied only while the pane is open, so it is brought up to date first
const openPane = async ($: EngineInterface) => {
  await loadLooks($)
  await syncWorkers($)
  await $.ui.open({ id: PANE, title: (await words($)).title })
}
const showWorker = async ($: EngineInterface, id: string): Promise<void> => {
  await select($, id)
  await openPane($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'cli-agents', description: (await words($)).about })
    await loadLooks($)
    // A reload may find the list an older version kept, without the fields drawn here
    await syncWorkers($)
    $.clock.every(1000, () => {
      if (busy) return
      busy = true
      void (async () => {
        // A Transcript press in savvy-progress the hook below did not see
        const view = await $.state.get(savvyView)
        if (viewVersion < 0) viewVersion = view.version
        else if (view.version > viewVersion) {
          viewVersion = view.version
          if (view.value?.id) await showWorker($, view.value.id)
        }
        if (!(await $.ui.panes()).some(p => p.id === PANE)) return
        const [list, sel] = await Promise.all([syncWorkers($), read($, selected)])
        if (list.some(w => w.id === sel)) await pull($, sel)
        for (const w of list) if (!w.project) await findProject($, w.id)
        if (list.some(w => !w.project && projects.get(w.id))) await syncWorkers($)
      })()
        .catch(err => $.ui.log(`cli-agents: ${String(err)}`, { to: 'debug' }))
        .finally(() => {
          busy = false
        })
    })
    return next(e)
  })

  on('command.run', { command: 'cli-agents' }, async $ => {
    await openPane($)
    return { text: (await words($)).opened }
  })

  // savvy-progress's Transcript button: opened in the press's own dispatch
  on('state.set', { plugin: 'savvy-progress', key: 'cliView' }, async ($, e, next) => {
    const done = await next(e)
    const id = (e.value as { id?: string } | null)?.id
    if (id && done.value) {
      viewVersion = done.value.version
      await showWorker($, id)
    }
    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Text, Button, Input, Code, Markdown } = ui
    // The terminal draws an empty Box for it: there the texts, with the state's glyph, are all
    const Svg = e.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : undefined
    const s = await words($)
    const list = await read($, workers)
    const picks = await read($, looks)
    const id = await read($, selected)
    const shown = list.find(w => w.id === id)

    if (!list.length) {
      return (
        <Box flexDirection="column">
          <Text dimColor>{s.none}</Text>
        </Box>
      )
    }

    const ink = Svg ? { color: INK } : {}
    const soft = Svg ? { color: SOFT } : {}
    const dim = Svg ? { color: DIM } : { dimColor: true }
    const ground = ({ subject }: Look) => (Svg ? { borderStyle: 'round', borderColor: TINT[subject], backgroundColor: TINT[subject], paddingX: 'md', paddingY: 'sm' } as const : {})
    const icon = (w: Worker, size: number) => {
      const look = lookOf(picks, w.project)
      const state = stateOf(w)
      return Svg && <Svg source={iconSvg({ ...look, state, from: w.from, to: shareOf(w) })} alt={`${s.subjects[look.subject]}, ${s.states[state]}`} width={size} height={size} />
    }
    const doing = (w: Worker) => (stateOf(w) === 'run' && w.note) || s.states[stateOf(w)]
    const steps = (w: Worker) => (w.stepTotal ? s.steps(w.status === 'done' ? w.stepTotal : w.stepDone, w.stepTotal) : '')

    if (!shown) {
      const states = list.map(stateOf)
      const counts = (['run', 'quiet', 'done', 'fail'] as const).flatMap(state => {
        const n = states.filter(x => x === state).length
        return n ? [s.counts[state](n)] : []
      })
      return (
        <Box flexDirection="column" gap={Svg ? 'sm' : 1}>
          <Text weight="bold" size="heading">
            {counts.join(', ')}
          </Text>
          {list.map(w => (
            // The label is all that VS Code and the phones draw of a card
            <Button key={`w-${w.id}`} plain label={`${w.title}: ${[...new Set([s.states[stateOf(w)], doing(w), w.project, steps(w)])].filter(Boolean).join(', ')}`} onPress={() => select($, w.id)}>
              <Box {...ground(lookOf(picks, w.project))} width="100%" alignItems="center" gap={Svg ? 2 : 0}>
                {icon(w, 72)}
                <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
                  <Text {...ink} weight="semibold" wrap="truncate-end">
                    {Svg ? w.title : `${GLYPH[w.status]} ${w.title}`}
                  </Text>
                  <Text {...soft} wrap="truncate-end">
                    {doing(w)}
                  </Text>
                  <Text {...dim} wrap="truncate-end">
                    {[w.project, steps(w)].filter(Boolean).join(' · ')}
                  </Text>
                </Box>
              </Box>
            </Button>
          ))}
        </Box>
      )
    }

    const isRead = follow?.id === id
    // Read even when not drawn: only what a drawing has read draws it again
    const allRows = await read($, rows)
    const allSteps = await read($, plan)
    const drawn = isRead ? allRows : []
    // A worker leaves its last step in progress for the app to check off
    const todo = !isRead ? [] : shown.status === 'done' ? allSteps.map(p => ({ ...p, status: 'completed' as const })) : allSteps
    const note = await read($, sent)
    const isOpen = await read($, isPicking)
    const look = lookOf(picks, shown.project)
    // An icon is a project's, so there is none to swap before the project is known
    const canSwap = !!Svg && !!shown.project
    const choice = (key: string, name: string, part: Partial<Look>, isNow: boolean) => {
      const to = { ...look, ...part }
      return (
        <Button key={key} plain label={isNow ? `✓ ${name}` : name} onPress={() => pickLook($, shown.project, part)}>
          <Box {...ground(to)} flexDirection="column" alignItems="center" borderColor={isNow ? INK : TINT[to.subject]}>
            {Svg && <Svg source={iconSvg({ ...to, state: 'run', from: 0.6, to: 0.6 })} alt="" width={56} height={56} />}
            <Text {...soft} weight={isNow ? 'semibold' : 'regular'}>
              {isNow ? `✓ ${name}` : name}
            </Text>
          </Box>
        </Button>
      )
    }
    const firstPrompt = drawn.findIndex(r => r.kind === 'prompt')
    return (
      <Box flexDirection="column" gap={1}>
        <Button key="back" label={s.back} plain onPress={() => select($, '')} />
        <Box flexDirection="column">
          <Text weight="bold" size="heading">
            {shown.title}
          </Text>
          <Text dimColor>{[shown.project, shown.model, s.states[stateOf(shown)]].filter(Boolean).join(' · ')}</Text>
        </Box>
        <Box {...ground(look)} flexDirection={e.props.bodyColumns < 48 ? 'column' : 'row'} alignItems="center" gap={Svg ? 2 : 0}>
          {icon(shown, 180)}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            {todo.length > 0 ? (
              todo.map((p, i) => (
                <Text key={`p${i}`} {...(p.status === 'in_progress' ? ink : p.status === 'pending' ? soft : dim)} weight={p.status === 'in_progress' ? 'semibold' : 'regular'} wrap="wrap">
                  {STEP_GLYPH[p.status]} {p.text}
                </Text>
              ))
            ) : (
              <Text {...ink} wrap="wrap">
                {[doing(shown), steps(shown)].filter(Boolean).join(' · ')}
              </Text>
            )}
          </Box>
        </Box>
        {canSwap && <Button key="swap" label={isOpen ? s.close : s.swap} onPress={() => update($, isPicking, v => !v)} />}
        {canSwap && isOpen && (
          <Box flexDirection="column">
            <Text dimColor>{s.style}</Text>
            <Box flexWrap="wrap" gap="sm">
              {STYLE_IDS.map(style => choice(`style-${style}`, s.styles[style], { style }, style === look.style))}
            </Box>
            <Text dimColor>{s.subject}</Text>
            <Box flexWrap="wrap" gap="sm">
              {SUBJECTS.map(subject => choice(`subject-${subject}`, s.subjects[subject], { subject }, subject === look.subject))}
            </Box>
          </Box>
        )}
        {drawn.length === 0 && <Text dimColor>{s.reading}</Text>}
        {drawn.map((r, i) =>
          r.kind === 'prompt' ? (
            <Box key={`r${i}`} flexDirection="column">
              <Box borderStyle="round" paddingX={1}>
                <Text wrap="wrap">{i === firstPrompt ? r.text : `▶ ${r.text}`}</Text>
              </Box>
              {i === firstPrompt && follow?.isCut && <Text dimColor>{s.cut}</Text>}
            </Box>
          ) : r.kind === 'text' ? (
            <Markdown key={`r${i}`} text={r.text} />
          ) : r.kind === 'repl' ? (
            <Code key={`r${i}`} source={r.text} language="javascript" />
          ) : r.kind === 'tool' ? (
            <Text key={`r${i}`} dimColor wrap="truncate-end">
              ↳ {r.text}
            </Text>
          ) : (
            <Text key={`r${i}`} dimColor color={r.isError ? 'red' : undefined} wrap="wrap">
              ⎿ {r.text}
            </Text>
          ),
        )}
        {note && <Text dimColor>{note}</Text>}
        <Input
          key="message"
          placeholder={s.message}
          submitLabel={s.send}
          onSubmit={async text => {
            if (!text.trim()) return
            try {
              const r = await $.session.send({ to: { sessionId: shown.id }, text })
              await update($, sent, () => ('isDelivered' in r && r.isDelivered ? s.sent(shown.title) : s.notDelivered('reason' in r ? r.reason : s.noReason)))
            } catch (err) {
              await update($, sent, () => s.notSent(String(err)))
            }
          }}
        />
      </Box>
    )
  })
}

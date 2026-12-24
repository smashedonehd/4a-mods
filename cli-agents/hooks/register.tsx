import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type { IconState, Look, PlanStep, Row, Subject, Worker, WorkerStatus } from '../types'
import { chatOf, isLongerThan, timeOf } from './chat'
import type { Item } from './chat'
import { CALM, iconSvg, STYLE_IDS, SUBJECTS } from './icons'
import { clip, cwdOf, parseChunk, projectOf, TEXT_MAX } from './parse'
import { langOf, WORDS } from './words'

const PANE = 'cli-agents'
// The engine draws the first 100,000 characters of a pane's texts; the brief and the newest
// rows are kept within this, which also stays under the state limit even fully JSON-escaped.
const DRAW_MAX = 80_000
// What the opened folds may add to that together: an indent of 4 before each further line of a result
const INDENTS_MAX = 12_000
// And at most this many rows
const ROWS_MAX = 2_000
// The desktop app does not draw a tree that is too large and keeps the old drawing. By its code, read
// and not tried, it counts text: 262,144 characters in each top-level part, an icon only by its `alt`;
// nodes, depth and all data together have limits of their own. This one is stricter: the JSON of the
// whole tree, svgs too (an icon has 6,000 to 16,500), with room for the engine's own.
const TREE_MAX = 230_000
// So only this many answers have the icon, the newest ones: with one at each, a long chat did not fit
const FACES = 4
// How many messages and pieces of work are drawn at first, and more with each press for older ones
const PAGE = 40
// How many messages sent from the pane are kept, to know them in the transcripts
const MINE_MAX = 50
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
const drafts = atom({ plugin: 'cli-agents', key: 'drafts' } as const, {})
const mine = atom({ plugin: 'cli-agents', key: 'mine' } as const, [])
const opened = atom({ plugin: 'cli-agents', key: 'opened' } as const, [])
const pages = atom({ plugin: 'cli-agents', key: 'pages' } as const, 1)
const looks = atom({ plugin: 'cli-agents', key: 'looks' } as const, {})
const isPicking = atom({ plugin: 'cli-agents', key: 'isPicking' } as const, false)
// savvy-progress lists the CLI workers and says which one the person asked for
const savvyAgents = { plugin: 'savvy-progress', key: 'agents' } as const
const savvyView = { plugin: 'savvy-progress', key: 'cliView' } as const

// The follower of the shown worker's transcript file; it starts over on a reload or another pick.
// `isWhole` once it was read to its end; `since` is the first message the pane draws of it, the brief aside.
type Follow = { id: string; offset: number; rest: string; skip: Set<string>; evals: Map<string, string>; rows: Row[]; plan: PlanStep[]; isCut?: boolean; isWhole?: boolean; since?: string }
let follow: Follow | undefined
const paths = new Map<string, string>()
// Each worker's project, once its transcript told it; '' when its start names no folder
const projects = new Map<string, string>()
// When a transcript, or the folder in it, was last looked for in vain; again after MISS_MS.
const misses = new Map<string, number>()
const MISS_MS = 10_000
let viewVersion = -1
// Each worker's field, by session id: which of its fields it is, what the person has written and what it says. A state
// written at each letter would draw the pane as often. `sent`: the text the desktop still says first; `isCleared` once
// it was asked not to. `failed`: a text to come back
type Field = { n: number; text: string; says: string; sent?: string; isCleared?: boolean; failed?: string }
const fields = new Map<string, Field>()
const wholeOf = ({ failed, text }: Field): string => clip([failed, text].filter(Boolean).join('\n'), Infinity)
// The desktop's field is cleared once the typing rests for so long, and a failed text comes back, after three times
// that where something was typed since: a letter typed while the desktop draws the change could be lost
const REST_MS = 250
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
// The bubble of what other chats sent, a shade above the card's ground, and of what the person did
const QUIET: Record<Subject, string> = { cabin: '#2f3d2a', van: '#40372a', sheet: '#28394a', terminal: '#3f2e3c' }
const MINE = '#5b3fc4'
// The made steps and the dots of a worker at work
const GLOW: Record<Subject, string> = { cabin: '#22d36e', van: '#ff8a1c', sheet: '#2b86ff', terminal: '#ff4fa8' }
// Grounds for texts that follow the theme, as Markdown's always do: seen on a light and a dark pane.
// A border is drawn over the ground, so theirs is clear.
const NEUTRAL = '#8080801f'
const CLEAR = '#80808000'
// What is pressed or not made yet, on a dark card
const FAINT = '#ffffff26'
// More steps than this share the pieces of the bar
const PIECES = 24
const dotsSvg = (color: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 12"><style>circle{fill:${color};animation:dot 1.2s infinite}.b{animation-delay:.18s}.c{animation-delay:.36s}@keyframes dot{40%{opacity:.25;transform:translateY(-3px)}}${CALM}</style><circle cx="5" cy="7" r="3.5"/><circle class="b" cx="18" cy="7" r="3.5"/><circle class="c" cx="31" cy="7" r="3.5"/></svg>`
// `claude-opus-5-5` as people say it; any other name as it is
const modelName = (id: string): string => id.replace(/^claude-([a-z])([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/, (_, a: string, b: string, n: string, m?: string) => `${a.toUpperCase()}${b} ${n}${m ? `.${m}` : ''}`)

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
// A worker reads as done after each turn, also one that only paused. It leaves its last step for the
// app to check off, so that one alone is taken as made; the rest stands as it was reported.
const madeOf = (w: Omit<Worker, 'from'>): number => (w.status === 'done' && w.stepDone >= w.stepTotal - 1 ? w.stepTotal : w.stepDone)
const shareOf = (w: Omit<Worker, 'from'>): number => (w.stepTotal ? Math.min(1, Math.max(0, madeOf(w) / w.stepTotal)) : w.status === 'done' ? 1 : 0.5)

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
        model: clip(a.model, 120),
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

// Reads what the shown worker's file gained since the last tick; answers whether that was all of it.
const pull = async ($: EngineInterface, id: string): Promise<boolean> => {
  if (follow?.id !== id) {
    follow = { id, offset: 0, rest: '', skip: new Set(), evals: new Map(), rows: [], plan: [] }
    await update($, rows, () => [])
    await update($, plan, () => [])
  }
  const f = follow
  const path = await findPath($, id)
  if (!path) return false
  const { size } = await $.fs.stat(path)
  if (size < f.offset) {
    follow = undefined
    return pull($, id)
  }
  if (size === f.offset) return true
  const length = Math.min(READ_MAX, size - f.offset)
  const isAll = length < READ_MAX
  const { base64 } = await $.fs.read(path, { as: 'bytes', offset: f.offset, length })
  const bytes = Uint8Array.fromBase64(base64)
  // Bytes are cut, not text, so the offset is exact whatever the file holds: whole
  // lines only, and a line over READ_MAX in pieces cut before a split character.
  let cut = bytes.lastIndexOf(10) + 1
  if (!cut) {
    if (isAll) return true
    cut = charStart(bytes)
  }
  f.offset += cut
  const whole = new TextDecoder().decode(bytes.subarray(0, cut))
  const parsed = parseChunk(f.rest, whole, f.skip, f.plan, f.evals)
  f.rest = parsed.rest
  f.plan = parsed.plan
  if (JSON.stringify(f.plan) !== JSON.stringify(await read($, plan))) await update($, plan, () => f.plan)
  if (!parsed.rows.length) return isAll
  const isFirst = !f.rows.length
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
  if (isFirst) scrollTo($, 'end')
  return isAll
}

// Where a chunk ends on a whole character: before a UTF-8 sequence the chunk cut short.
const charStart = (bytes: Uint8Array): number => {
  let k = bytes.length - 1
  while (k > 0 && bytes.length - k < 4 && (bytes[k] & 0xc0) === 0x80) k--
  const lead = bytes[k]
  const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1
  return k > 0 && bytes.length - k < need ? k : bytes.length
}

// At the end the pane keeps up with a growing chat until the person scrolls. So it is sent there
// when a chat opens and when they write, never for new messages.
const scrollTo = ($: EngineInterface, to: 'start' | 'end'): void =>
  void $.ui.scroll({ in: PANE, to }).catch(err => $.ui.log(`cli-agents: scroll to ${to}: ${String(err)}`, { to: 'debug' }))
const select = async ($: EngineInterface, id: string): Promise<void> => {
  await update($, selected, () => id)
  await update($, sent, () => '')
  // Drawn anew, its field holds what the person left in it and what came back, not what was once written into it
  const field = fields.get(id)
  const text = field ? wholeOf(field) : ''
  if (field) fields.set(id, { n: field.n, text, says: text })
  if (id) await update($, drafts, all => ({ ...all, [id]: { n: field?.n ?? all[id]?.n ?? 0, text: text || null } }))
  await update($, isPicking, () => false)
  await update($, opened, () => [])
  await update($, pages, () => 1)
  scrollTo($, id ? 'end' : 'start')
}
const syncWorkers = async ($: EngineInterface): Promise<Worker[]> => {
  const old = await read($, workers)
  const list = await listWorkers($, old)
  if (JSON.stringify(old) !== JSON.stringify(list)) await update($, workers, () => list)
  return list
}
// Whether the pane last stood beside the transcript, where any open seats it: a terminal of 110 columns or more
let isDocked = false
// the list is copied only while the pane is open, so it is brought up to date first
const openPane = async ($: EngineInterface, isTyped = false) => {
  await loadLooks($)
  await syncWorkers($)
  // From behind another one's tab an open brings it forward only if it is closed first. Not where a press would not
  // seat it again, nor on the desktop, which can show both: there `focus` asks, in vain once a pane has the keyboard
  const isBehind = (await $.ui.panes()).some(p => p.id === PANE && !p.isShown)
  const canClose = (isTyped || isDocked) && (await $.session.surfaces()).every(s => s === 'terminal')
  if (isBehind && canClose) await $.ui.close({ id: PANE })
  await $.ui.open({ id: PANE, title: (await words($)).title, ...(isBehind && !canClose && { focus: true }) })
}
const showWorker = async ($: EngineInterface, id: string): Promise<void> => {
  await select($, id)
  await openPane($)
  scrollTo($, 'end')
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
        if (list.some(w => w.id === sel) && (await pull($, sel)) && follow && !follow.isWhole) {
          follow.isWhole = true
          // Written only to draw the pane again, which a transcript with no messages yet does not
          await update($, rows, kept => [...kept])
        }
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
    await select($, '')
    await openPane($, true)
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
    const { Box, Text, Button, Input, Markdown } = ui
    // The terminal draws an empty Box for it: there the texts, with the state's glyph, are all
    const Svg = e.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : undefined
    isDocked = e.props.placement === 'dock'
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
    const card = (color: string, edge = color) => (Svg ? { borderStyle: 'round', borderColor: edge, backgroundColor: color, paddingX: 'md', paddingY: 'sm' } as const : {})
    const ground = ({ subject }: Look) => card(TINT[subject])
    const icon = (w: Worker, size: number, isStill = false) => {
      const look = lookOf(picks, w.project)
      const state = stateOf(w)
      return Svg && <Svg source={iconSvg({ ...look, state, from: w.from, to: shareOf(w), isStill })} alt={isStill ? '' : `${s.subjects[look.subject]}, ${s.states[state]}`} width={size} height={size} />
    }
    // With every step made, the note is of the last turn: a new message starts another
    const doing = (w: Worker) => (stateOf(w) === 'run' && !(w.stepTotal && w.stepDone >= w.stepTotal) && w.note) || s.states[stateOf(w)]
    const steps = (w: Worker) => (w.stepTotal ? s.steps(madeOf(w), w.stepTotal) : '')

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
    const allMine = await read($, mine)
    const isCut = isRead && !!follow?.isCut
    const isWhole = isRead && !!follow?.isWhole
    // Until a transcript that is there is read to its end, what was sent earlier would look unread
    const chat = isRead ? chatOf(allRows, isWhole || !paths.has(id) ? allMine.filter(m => m.to === id) : [], isCut) : []
    const isLastStep = shown.status === 'done' && !allSteps.some(p => p.status === 'pending')
    const todo = !isRead ? [] : isLastStep ? allSteps.map(p => ({ ...p, status: 'completed' as const })) : allSteps
    const note = await read($, sent)
    const isOpen = await read($, isPicking)
    const open = await read($, opened)
    const shownPages = await read($, pages)
    const quietly = (work: Promise<unknown>) => void work.catch(err => $.ui.log(`cli-agents: ${String(err)}`, { to: 'debug' }))
    const { n, text: held, isOut } = (await read($, drafts))[shown.id] ?? { n: 0, text: null }
    const hold = (text: string | null, at: number, isOut = false) => update($, drafts, all => ({ ...all, [shown.id]: { n: at, text, isOut } }))
    // Puts a text in a new field: in this one the cursor would stay where it was, in the middle of it. The terminal
    // remembers its place until it has drawn no field, so there that comes first
    const renew = (field: Field, text: string) => {
      fields.set(shown.id, { n: field.n + 1, text, says: field.says })
      return hold(text, field.n + 1, !Svg && field.text !== '')
    }
    if (isOut) quietly($.clock.sleep(30).then(() => hold(fields.get(shown.id)?.text ?? held, n)))
    const keep = async (field: Field): Promise<unknown> => {
      const { n: at, text, says, failed } = field
      const isLast = async (ms = REST_MS) => (await $.clock.sleep(ms), fields.get(shown.id) === field)
      fields.set(shown.id, field)
      if (failed !== undefined) {
        // The desktop had not cleared it yet: it is still there, with what was typed on
        if (field.sent !== undefined && !field.isCleared && says === failed + text) return fields.set(shown.id, { n: at, text: says, says })
        return (await isLast((text ? 3 : 1) * REST_MS)) && renew(field, wholeOf(field))
      }
      if (field.sent === undefined) return
      // The desktop is drawing the clear field right now, so the last letter is not in it
      if (field.isCleared && held !== null) return renew(field, text)
      if (!field.isCleared && !(await isLast())) return
      field.isCleared = true
      await hold(text, at)
      if (await isLast()) fields.set(shown.id, { n: at, text, says: text })
    }
    const readField = (says: string): Field => {
      const field = fields.get(shown.id) ?? { n, text: '', says: '' }
      // Typed into the field before, while the new one is on its way
      if (field.n > n) return { ...field, text: field.text + says.slice(field.says.length), says }
      if (field.sent !== undefined && says.startsWith(field.sent)) return { ...field, text: says.slice(field.sent.length), says }
      return { n, text: says, says, failed: field.failed }
    }
    const send = async (text: string) => {
      const at = new Date(await $.clock.now()).toISOString()
      let problem = ''
      try {
        const r = await $.session.send({ to: { sessionId: shown.id }, text })
        if ('isDelivered' in r && r.isDelivered) await update($, mine, all => [...all, { to: shown.id, text: clip(text.trim(), TEXT_MAX), at }].slice(-MINE_MAX))
        else problem = s.notDelivered(('reason' in r && r.reason) || s.noReason)
      } catch (err) {
        problem = s.notSent(String(err))
      }
      // The person may have gone to another worker meanwhile
      if ((await read($, selected)) === shown.id) {
        await update($, sent, () => clip(problem, TEXT_MAX))
        if (!problem) scrollTo($, 'end')
      }
      if (problem) {
        const field = fields.get(shown.id) ?? { n, text: '', says: '' }
        await keep({ ...field, failed: field.failed === undefined ? text : `${field.failed}\n${text}` })
      }
    }
    const { bodyColumns } = e.props
    const look = lookOf(picks, shown.project)
    // An icon is a project's, so there is none to swap before the project is known
    const canSwap = !!Svg && !!shown.project
    const isWide = !!Svg && bodyColumns >= 48
    // The free side of a bubble: a Box has no greatest width
    const side = isWide ? Math.floor(bodyColumns * 0.12) : 0
    const toggle = (key: string) => update($, opened, all => (all.includes(key) ? all.filter(k => k !== key) : [...all, key]))

    // On a dark card a button brings its own ink; the terminal has its own look for one
    const chip = (key: string, label: string, onPress: () => Promise<unknown>) =>
      Svg ? (
        <Button key={key} plain label={label} onPress={onPress}>
          <Box {...card(FAINT, CLEAR)} paddingX="sm" paddingY="xs">
            <Text {...ink}>{label}</Text>
          </Box>
        </Button>
      ) : (
        <Button key={key} label={label} onPress={onPress} />
      )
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

    const head = (mark: string, parts: string[]) => {
      const text = parts.filter(Boolean).join(' · ')
      return (
        text !== '' && (
          <Text size="footnote" dimColor>
            {Svg ? text : `${mark} ${text}`}
          </Text>
        )
      )
    }
    const bubble = (color: string, edge?: string) => (Svg ? card(color, edge) : ({ paddingLeft: 2 } as const))
    // What the worker says and does stands beside the column of its icon
    const beside = (key: string, face: RenderChildren, ...body: RenderChildren[]) => (
      <Box key={key} gap={isWide ? 'sm' : 0} marginRight={side}>
        {isWide && (
          <Box width={4} flexShrink={0} paddingTop={2} alignItems="flex-start">
            {face}
          </Box>
        )}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {body}
        </Box>
      </Box>
    )
    const incoming = (m: Extract<Item, { kind: 'in' }>) => {
      const isYou = m.by === 'person' && !m.isBrief
      const what = m.isBrief ? s.brief : s.incoming
      const who = isYou ? s.you : m.by === 'chat' ? `${what} ${s.chat(m.from)}` : (!m.isBrief && m.from) || what
      const isLong = isLongerThan(3, m.text, bodyColumns)
      const isShort = isLong && !open.includes(m.key)
      return (
        <Box key={m.key} flexDirection="column" alignItems={Svg ? 'flex-end' : 'stretch'} marginLeft={side}>
          {head('▶', [who, timeOf(m.at), m.isWaiting ? s.unread : ''])}
          <Box {...bubble(isYou ? MINE : QUIET[look.subject])}>
            <Text {...ink} wrap="wrap" maxLines={isShort ? 3 : undefined}>
              {isShort ? clip(m.text, 600) : m.text || s.picture}
            </Text>
          </Box>
          {isLong && <Button key={`whole-${m.key}`} plain dimColor label={isShort ? s.whole(m.isBrief) : s.less} onPress={() => toggle(m.key)} />}
        </Box>
      )
    }
    let indents = INDENTS_MAX
    // Opened, it takes `room` characters at most: the newest of its calls
    const workOf = ({ key, calls }: Extract<Item, { kind: 'work' }>, room: number) => {
      const isUnfolded = open.includes(key)
      const errors = calls.filter(c => c.result?.isError).length
      const label = `${isUnfolded ? '▾' : '▸'} ${s.calls(calls.filter(c => c.text !== undefined).length)}`
      // One Text for all of them: a node a call would be more than the desktop draws
      const all = (isUnfolded ? calls : []).flatMap(({ text, result }) => [
        ...(text === undefined ? [] : [{ text, isError: false }]),
        ...(result ? [{ text: `  ⎿ ${result.text.replace(/\n/g, '\n    ')}`, isError: result.isError }] : []),
      ])
      // 40 for what the Text around an error adds
      const lines = all.slice(all.findLastIndex(l => (room -= JSON.stringify(l).length + 40) < 0 || (l.text.startsWith('  ⎿ ') && (indents -= 4 * (l.text.split('\n').length - 1)) < 0)) + 1)
      if (lines.length < all.length) lines.unshift({ text: s.cut, isError: false })
      return beside(
        key,
        undefined,
        <Button key={`fold-${key}`} plain dimColor label={errors ? `${label}, ${s.errors(errors)}` : label} onPress={() => toggle(key)}>
          {label}
          {errors > 0 && <Text color="error"> · {s.errors(errors)}</Text>}
        </Button>,
        isUnfolded && (
          <Box {...bubble(NEUTRAL, CLEAR)}>
            <Text mono size="footnote" wrap="wrap">
              {lines.map((l, i) => {
                const line = `${i ? '\n' : ''}${l.text}`
                return l.isError ? <Text color="error">{line}</Text> : line
              })}
            </Text>
          </Box>
        ),
      )
    }
    // None while the icons to pick from take their place
    const faces = new Set(isOpen ? [] : chat.filter(m => m.kind === 'out' && m.isLast).slice(-FACES))
    const draw = (item: Item, room: number) => {
      if (item.kind === 'in') return incoming(item)
      if (item.kind === 'work') return workOf(item, room)
      if (item.kind === 'system') {
        return beside(
          item.key,
          undefined,
          <Text size="footnote" dimColor wrap="truncate-end">
            {item.text}
          </Text>,
        )
      }
      // In a row it is as wide as its text and never wider than the pane, also with a long path in it.
      // With more lines there may be a table or code, wider than the pane itself: it takes the whole width
      const isOneLine = !!Svg && !item.text.includes('\n')
      const answer = (
        <Box {...bubble(NEUTRAL, CLEAR)} {...(isOneLine ? { flexShrink: 1, minWidth: 0 } : {})} flexDirection="column">
          <Markdown text={item.text} />
        </Box>
      )
      return beside(
        item.key,
        faces.has(item) && icon(shown, 28, true),
        head('●', [Svg ? '' : s.agent, timeOf(item.at)]),
        isOneLine ? <Box>{answer}</Box> : answer,
      )
    }

    // The steps it reports, else those of its plan
    const [made, total] = shown.stepTotal ? [madeOf(shown), shown.stepTotal] : [todo.filter(p => p.status === 'completed').length, todo.length]
    const pieces = Math.min(total, PIECES)
    const lit = Math.round((made / total) * pieces)
    const pieceColor = (i: number) => (i < lit ? GLOW[look.subject] : i === lit && stateOf(shown) === 'run' ? `${GLOW[look.subject]}80` : FAINT)
    const isPlanOpen = todo.length > 0 && open.includes('plan')
    const field = (
      <Input
        // One a worker, or what is typed for one would stand in the field of the next
        key={`message-${shown.id}${n ? `-${n}` : ''}`}
        value={held ?? undefined}
        // By its code the desktop hands the keys on to it from the field it takes the place of
        autoFocus={Svg && n ? true : undefined}
        onInput={value => {
          const field = readField(value)
          if (field.n > n) quietly(hold(field.text, field.n))
          quietly(keep(field))
        }}
        // The desktop makes only a field of several lines as wide as its place, and one of a single line cuts a text of more
        rows={Svg || held?.includes('\n') ? 2 : 1}
        placeholder={s.message}
        submitLabel={s.send}
        // The send is not awaited: the terminal empties the field, and takes what is typed on, once this is done
        onSubmit={async value => {
          const { text, ...field } = readField(value)
          if (!text.trim()) return
          quietly(keep({ n: field.n, text: '', says: Svg ? value : '', sent: Svg ? value : undefined, failed: field.failed }))
          await hold(null, field.n)
          quietly(send(text))
        }}
      />
    )
    const top = (
      <Box flexDirection="column" gap={1}>
        <Button key="back" label={s.back} plain onPress={() => select($, '')} />
        <Box {...ground(look)} flexDirection={isWide ? 'row' : 'column'} alignItems={isWide ? 'center' : 'flex-start'} gap={Svg ? 2 : 0}>
          {icon(shown, 72)}
          <Box flexDirection="column" flexGrow={isWide ? 1 : 0} flexShrink={1} minWidth={0}>
            <Text {...ink} weight="bold" size="heading">
              {shown.title}
            </Text>
            <Text {...dim}>{[shown.project, modelName(shown.model)].filter(Boolean).join(' · ')}</Text>
          </Box>
          {canSwap && <Box flexShrink={0}>{chip('swap', isOpen ? s.close : s.swap, () => update($, isPicking, v => !v))}</Box>}
        </Box>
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
      </Box>
    )
    const end = (
      <Box {...ground(look)} flexDirection="column" gap={Svg ? 'sm' : 0}>
        <Box alignItems="center" gap={Svg ? 2 : 1}>
          {icon(shown, 44)}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} gap={Svg ? 'xs' : 0}>
            <Text {...ink} weight="semibold" wrap="wrap">
              {[Svg ? doing(shown) : `${GLYPH[shown.status]} ${doing(shown)}`, total > 0 && s.steps(made, total)].filter(Boolean).join(' · ')}
            </Text>
            {Svg && total > 0 && (
              <Box gap="xs">
                {Array.from({ length: pieces }, (_, i) => (
                  <Box key={`step-${i}`} {...card(pieceColor(i), CLEAR)} flexGrow={1} height={0.25} paddingX={0} paddingY={0} />
                ))}
              </Box>
            )}
          </Box>
          {todo.length > 0 && chip('plan', s.plan, () => toggle('plan'))}
        </Box>
        {isPlanOpen && (
          <Box flexDirection="column">
            {todo.map((p, i) => (
              <Text key={`p${i}`} {...(p.status === 'in_progress' ? ink : p.status === 'pending' ? soft : dim)} weight={p.status === 'in_progress' ? 'semibold' : 'regular'} wrap="wrap">
                {STEP_GLYPH[p.status]} {p.text}
              </Text>
            ))}
          </Box>
        )}
        {note && <Text {...ink}>{note}</Text>}
        {/* The field's text follows the theme, so its ground does too */}
        {Svg && (
          <Box {...card('userMessageBackground')} flexDirection="column" paddingX="xs" paddingY="xs">
            {field}
          </Box>
        )}
      </Box>
    )

    // The brief stays on top; of the rest the newest that the page and the desktop hold
    const brief = chat.find(m => m.kind === 'in' && m.isBrief)
    const rest = chat.filter(m => m !== brief)
    // The first drawn stays while newer ones come, up to a page of them, or a person who reads
    // the older ones would lose their place
    const since = rest.findIndex(m => m.key === follow?.since)
    const start = since >= 0 && rest.length - since < PAGE * (shownPages + 1) ? since : Math.max(0, rest.length - PAGE * shownPages)
    if (follow && isRead) follow.since = rest[start]?.key
    const wanted = rest.slice(start)
    const showOlder = () => {
      if (follow) follow.since = undefined
      return update($, pages, n => n + 1)
    }
    const briefing = brief && draw(brief, 0)
    const messages: RenderChildren[] = []
    let room = TREE_MAX - JSON.stringify([top, briefing, end]).length
    for (const item of [...wanted].reverse()) {
      if (room <= 0) break
      const drawn = draw(item, room)
      room -= JSON.stringify(drawn).length
      // What the person opened stays all the same, or it could not be shut again
      if (room < 0 && !open.includes(item.key)) break
      messages.unshift(drawn)
    }
    const isFull = messages.length < wanted.length
    const whole = (
      <Box flexDirection="column" gap={1}>
        {top}
        {/* On the terminal the messages scroll between the title and the field, where there is room for all three */}
        <Box flexDirection="column" gap={1} overflowY={!Svg && !isPlanOpen && e.props.scroll.bodyRows >= 20 ? 'scroll' : undefined}>
          {chat.length === 0 && !isWhole && <Text dimColor>{s.reading}</Text>}
          {briefing}
          {(isCut || isFull) && <Text dimColor>{s.cut}</Text>}
          {!isFull && start > 0 && <Button key="older" plain dimColor label={s.older} onPress={showOlder} />}
          {messages}
          {Svg &&
            stateOf(shown) === 'run' &&
            beside(
              'dots',
              undefined,
              <Box {...card(NEUTRAL, CLEAR)} alignSelf="flex-start">
                <Svg source={dotsSvg(GLOW[look.subject])} alt={s.states.run} width={36} height={12} />
              </Box>,
            )}
        </Box>
        {end}
      </Box>
    )
    // On the terminal a button that comes to stand before the field takes the keys from it: the field comes first
    // there and is drawn last. Tab and the arrows go round, so their order stays
    return Svg ? (
      whole
    ) : (
      <Box flexDirection="column-reverse">
        {!isOut && field}
        {whole}
      </Box>
    )
  })
}

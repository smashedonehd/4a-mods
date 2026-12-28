import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { AgentRun, AgentStatus, Flow, Panel, PlannedTask } from '../types'
import { endDisplay, registerDisplay, startDisplay, turnDisplay } from './display/register'

const flow = atom({ plugin: 'savvy-progress', key: 'flow' } as const, null)
const agents = atom({ plugin: 'savvy-progress', key: 'agents' } as const, [])
const panel = atom({ plugin: 'savvy-progress', key: 'panel' } as const, {
  isCompact: false,
  isDoneCollapsed: false,
  autoOpenedFor: '',
})
const now = atom({ plugin: 'savvy-progress', key: 'now' } as const, 0)
// What the main loop is doing, for its avatar's pose
const mainPose = atom({ plugin: 'savvy-progress', key: 'pose' } as const, 'wait')
// The wave whose band was dismissed, by the id of the run that was its first: the
// band without a reported plan stays away from every wave that run is in
const dismissed = atom({ plugin: 'savvy-progress', key: 'dismissed' } as const, '')
// The CLI worker whose transcript the person asked for (the cli-agents mod opens it)
const cliView = atom({ plugin: 'savvy-progress', key: 'cliView' } as const, null)
const cliMode = atom({ plugin: 'savvy-progress', key: 'cliMode' } as const, false)

const TOOL = 'mcp__savvy-progress__progress'
const STEP_TOOL = 'mcp__savvy-progress__step'
// Added to the end of every subagent's brief, so each row in the panel can show
// its steps. A savvy worker's system prompt words step reporting as a condition
// ("if the step tool appears among your tools") and they skip it even with the
// tool listed; the same request in the brief is followed. An agent whose tool
// list leaves the step tool out is told to skip it.
const STEP_BRIEF = `

Progress reporting: before any other work, call \`${STEP_TOOL}\` with \`total\` (your plan in 3-8 steps) and \`done: 0\`; call it again with \`done\` and a few-word \`note\` as each step finishes. It only draws a progress bar. If the tool is deferred, load it with ToolSearch first; if you have no such tool at all, skip this.`
// Beside each prompt the user types while CLI workers mode is on
const CLI_BRIEF = `CLI workers mode is on (savvy-progress). Before each Agent tool call, decide whether the task fits a CLI Code Mode worker instead. It fits only when all of these hold: this session has mcp__terminal__run_in_terminal; the task is self-contained work of several minutes or more that a written brief fully covers; you do not need its result inside this turn; it edits no file that you or another worker edits (the worker shares the checkout unless you give it a worktree). Anything else stays a normal subagent.
To start one: write the brief to a file, then run in a new terminal tab (PowerShell, cwd a full path):
$env:SAVVY_PROGRESS_PARENT = '<PARENT ID>'; $env:SAVVY_PROGRESS_TASK = '<title>'; $env:CLAUDE_CODE_EXPERIMENTAL_CODE_MODE = '1'; claude -n '<title>' --model <model id> --effort <effort> 'Read <brief path> and do what it says.'
Always pass --model and --effort; never leave the worker on the default model. The brief must say: before any other work call mcp__savvy-progress__step with total (3-8 steps), done 0 and task '<title>', and again as each step ends; when finished, report to the parent session with SendMessage. <title> is the task's title in \`progress\`, word for word.`
// How the prompt Cache Keeper sends after its clear begins: the mods share no code
const HANDOFF_LEAD = 'Handoff from my previous session'
const PANE = 'savvy-agents'
const TIERS: readonly string[] = ['fable', 'heavy', 'careful', 'medium', 'light']
// The tools' schemas are advice to the model, not a check: what a call may ask
// the band and the panel to draw is bounded here.
const MAX_TASKS = 200
const MAX_AFTER = 20
const MAX_TITLE = 120
const MAX_STEPS = 999
// A `step` report's number: a whole count up to MAX_STEPS; junk keeps the last one
const stepCount = (v: unknown, last = 0): number => {
  const n = Math.round(Number(v ?? last))
  return Number.isFinite(n) ? Math.min(MAX_STEPS, Math.max(0, n)) : last
}
// Violet is Savvy's colour; Plan Keeper's row above is blue
const ACCENT = '#8f8cf4'
// The lit >_ badge is green: violet on the dark chip was too hard to see
const BADGE_ON = '#4ade80'
// Top to bottom above the prompt; every other mod's row comes after these
export const BAND_ORDER = ['cache-keeper', 'plan-keeper', 'savvy-progress']
// The footer row the mods share: one Box keyed `footer`, its controls in this order whichever mod is outermost,
// what has no such key (the engine's mode labels) first. Same rule in plugin-toggles, prompt-translate and savvy-progress: change all three.
const FOOTER = ['cli', 'open', 'translate']
const footerRow = (drawn: any, mine: any): any[] => {
  const at = (c: any) => FOOTER.indexOf(c?.props?.key)
  const row = drawn?.props?.key === 'footer' ? (drawn.children ?? []) : [drawn]
  return [...row, mine].sort((a, b) => at(a) - at(b))
}
// Up to this many agents (runs and waiting tasks) each has its own segment of the
// bar; with more they get too thin to tell apart, and one plain bar says more
const STEP_MAX = 3
type ProgressInput = {
  title?: string
  finished?: boolean
  tasks?: { title?: string; tier?: string; after?: number[] }[]
}

// ---------------------------------------------------------------------------
// Language: the `language` option, else Claude Code's `language` setting, else the
// process locale; English when nothing says Hebrew or Russian.

type Lang = 'en' | 'ru' | 'he'

const STRINGS = {
  en: {
    pose: { think: 'thinking', write: 'working', wait: 'waiting for you', delegate: 'handing out tasks' },
    pane: 'Agents',
    row: { unresponsive: 'unresponsive', failed: 'failed', running: 'running', waiting: 'waiting', step: 'step', ended: 'ended' },
    cost: 'Cost',
    tokens: 'Tokens',
    time: 'Time',
    collapse: 'Collapse',
    transcript: 'Transcript',
    expand: 'Expand',
    running: 'Running',
    quiet: 'Not responding',
    finished: 'Finished',
    planned: 'Planned',
    empty: 'No subagents yet.',
    round: 'round',
    failed: 'error',
    after: 'after',
    tokensWord: 'tokens',
    agentsCount: 'agents',
    stepsCount: 'steps',
    isRunning: 'running',
    isFinished: 'finished',
    isPlanned: 'planned',
    opened: 'Agents panel opened.',
    closed: 'Agents panel closed.',
    cli: { on: 'CLI workers on.', off: 'CLI workers off.' },
    ctx: 'ctx',
    tier: { light: 'light', medium: 'medium', careful: 'careful', heavy: 'heavy', fable: 'fable', other: 'other' },
    effort: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
  },
  ru: {
    pose: { think: 'думает', write: 'работает', wait: 'ждёт тебя', delegate: 'раздаёт задачи' },
    pane: 'Агенты',
    row: { unresponsive: 'без ответа', failed: 'с ошибкой', running: 'в работе', waiting: 'в очереди', step: 'шаг', ended: 'завершено' },
    cost: 'Стоимость',
    tokens: 'Токены',
    time: 'Время',
    collapse: 'Свернуть',
    transcript: 'Транскрипт',
    expand: 'Развернуть',
    running: 'Работают',
    quiet: 'Не отвечают',
    finished: 'Завершены',
    planned: 'Запланированы',
    empty: 'Субагентов пока нет.',
    round: 'раунд',
    failed: 'ошибка',
    after: 'после',
    tokensWord: 'токенов',
    agentsCount: 'агентов',
    stepsCount: 'шагов',
    isRunning: 'работает',
    isFinished: 'завершён',
    isPlanned: 'запланирована',
    opened: 'Панель агентов открыта.',
    closed: 'Панель агентов закрыта.',
    cli: { on: 'CLI-воркеры включены.', off: 'CLI-воркеры выключены.' },
    ctx: 'ctx',
    tier: { light: 'light', medium: 'medium', careful: 'careful', heavy: 'heavy', fable: 'fable', other: 'other' },
    effort: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
  },
  he: {
    pose: { think: 'חושב', write: 'עובד', wait: 'מחכה לך', delegate: 'מחלק משימות' },
    pane: 'סוכנים',
    row: { unresponsive: 'ללא תגובה', failed: 'עם שגיאה', running: 'בעבודה', waiting: 'בהמתנה', step: 'צעד', ended: 'הסתיים' },
    cost: 'עלות',
    tokens: 'טוקנים',
    time: 'זמן',
    collapse: 'כיווץ',
    transcript: 'תמליל',
    expand: 'הרחבה',
    running: 'פועלים',
    quiet: 'לא מגיבים',
    finished: 'הסתיימו',
    planned: 'מתוכננים',
    empty: 'עדיין אין סוכנים.',
    round: 'סבב',
    failed: 'שגיאה',
    after: 'אחרי',
    tokensWord: 'טוקנים',
    agentsCount: 'סוכנים',
    stepsCount: 'צעדים',
    isRunning: 'פועל',
    isFinished: 'הסתיים',
    isPlanned: 'מתוכנן',
    opened: 'חלונית הסוכנים נפתחה.',
    closed: 'חלונית הסוכנים נסגרה.',
    cli: { on: 'עובדי CLI הופעלו.', off: 'עובדי CLI כובו.' },
    ctx: 'הקשר',
    tier: { light: 'קל', medium: 'בינוני', careful: 'זהיר', heavy: 'כבד', fable: 'פייבל', other: 'אחר' },
    effort: { low: 'נמוך', medium: 'בינוני', high: 'גבוה', xhigh: 'גבוה מאוד', max: 'מקסימלי' },
  },
} as const

// Module scope is fine here: session.start sets it again on every (re)load.
export let lang: Lang = 'en'
const tr = () => STRINGS[lang]

// Hebrew draws every row mirrored: crab and title on the right, numbers on the left.
export const isRtl = () => lang === 'he'

// Tier and effort words as shown; anything unknown shows as it came.
const tierWord = (tier: string): string => (tr().tier as Record<string, string>)[tier] ?? tier
const effortWord = (effort: string): string => (tr().effort as Record<string, string>)[effort] ?? effort

const isRussian = (v: unknown): boolean => typeof v === 'string' && /^(ru|russian|рус)/i.test(v.trim())
const isHebrew = (v: unknown): boolean => typeof v === 'string' && /^(he|iw|hebrew|עברית)/i.test(v.trim())
const langOf = (v: unknown): Lang => (isHebrew(v) ? 'he' : isRussian(v) ? 'ru' : 'en')

async function detectLang($: EngineInterface, option: unknown): Promise<Lang> {
  if (option === 'en' || option === 'ru' || option === 'he') return option
  try {
    const settings = (await $.settings.read()) as Record<string, unknown>
    if (typeof settings.language === 'string' && settings.language.trim()) return langOf(settings.language)
  } catch {
    // No settings: fall through to the locale.
  }
  const locale = (await $.env.get('LC_ALL')) || (await $.env.get('LC_MESSAGES')) || (await $.env.get('LANG'))
  return langOf(locale)
}

const blank = (): Flow => ({
  title: 'savvy-flow',
  isFinished: false,
  tasks: [],
})

// A new title starts a new flow. So do tasks over an ended list whose row a new wave has
// replaced (while the row still shows it, they reopen it), or over a finished flow with no list
const isNewFlow = (prev: Flow | null, input: ProgressInput, list: AgentRun[]): boolean =>
  !prev ||
  (input.title !== undefined && clip(input.title.trim(), MAX_TITLE) !== prev.title) ||
  (!!input.tasks?.length && isOver(prev) && !(prev.ran && isShown(prev, list)))

// One end of one run: a follow-up that works again ends anew, under a new key
const endKey = (a: AgentRun): string => `${a.id}@${a.endedAt}`
const isSkipped = (f: Flow, a: AgentRun): boolean => !!a.isPast || !!f.skip?.includes(endKey(a))

// Ended: a list that has its `ran`, or a finished flow that never had a list (not one only marked)
const isOver = (f: Flow): boolean => !!f.ran || (f.isFinished && !f.skip)

// No run since an ended list but its own: the row still shows it
const isShown = (f: Flow, list: AgentRun[]): boolean => list.every(a => f.ran?.includes(a.id) || isSkipped(f, a))

// Only a known tier is kept: the name is later a key into the tier tables.
const tierName = (v: string): string => {
  const t = v.replace(/^savvy-/, '').trim().toLowerCase()
  return TIERS.includes(t) ? t : ''
}

const cleanTasks = (tasks: ProgressInput['tasks']): PlannedTask[] | undefined =>
  tasks
    ?.filter(t => t.title?.trim())
    .slice(0, MAX_TASKS)
    .map(t => ({
      title: (t.title ?? '').trim(),
      tier: tierName(t.tier ?? ''),
      after: (t.after ?? []).filter(n => Number.isInteger(n) && n > 0).slice(0, MAX_AFTER),
    }))

const merge = (prev: Flow | null, input: ProgressInput, list: AgentRun[]): Flow => {
  // A new title means a new flow: never carry tasks over from an earlier one.
  const base = isNewFlow(prev, input, list) || !prev ? blank() : { ...blank(), ...prev }
  const tasks = cleanTasks(input.tasks) ?? base.tasks
  // Tasks reopen an ended list and take back a `finished`: there is work again
  const isFinished = !input.tasks?.length && base.isFinished
  return {
    ...base,
    ran: input.tasks?.length ? undefined : base.ran,
    title: clip(input.title?.trim() || base.title, MAX_TITLE),
    isFinished,
    tasks,
    // A list begins with its first tasks: a run that had ended by then is never counted
    skip: base.skip ?? (tasks.length ? list.filter(a => a.status !== 'running').map(endKey) : undefined),
  }
}

// Deterministic noise so the dither does not shimmer between redraws.
const noise = (x: number, y: number): number => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return s - Math.floor(s)
}

// The whole row is one SVG: the desktop wraps sibling elements onto new lines,
// so name, bar, count, note, percent and the crab live in one drawing; only the
// dismiss is a Button beside it. Laid out as Plan Keeper's row is, so the two read
// as one family.
const H = 22
const BAR_H = 16
const CRAB_W = 26
// The crab's drawing grid is 30 units wide, props included.
const CRAB_BOX = 30
const CELL = 3
const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',sans-serif"

const xml = (s: string): string =>
  s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

const clip = (s: string, max: number): string => (s.length > max ? s.slice(0, Math.max(1, max - 1)) + '…' : s)

// CJK, fullwidth forms and emoji advance about 1em; at 0.56em a Chinese title was sized at half its width and the bar drew over it.
// 中日韩文字、全角标点和 emoji 约占 1em；按 0.56em 算时中文标题宽度被低估近一半，进度条会压到标题上。
const WIDE =
  /[\u1100-\u115F\u2E80-\u303E\u3041-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA960-\uA97F\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF01-\uFF60\uFFE0-\uFFE6\u{1F300}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u

// Rough advance of system UI text, in em; good enough to size the title's slot.
const charEm = (ch: string): number =>
  WIDE.test(ch) ? 1 : /[\s.,:;'|!il1()[\]]/.test(ch) ? 0.3 : /[A-ZА-ЯЁmwшщжюМШЩЖЮ@%]/.test(ch) ? 0.72 : 0.56

const textWidth = (s: string, size: number): number => [...s].reduce((w, ch) => w + charEm(ch) * size, 0)

// Cuts `s` to fit `maxW` pixels, with an ellipsis when it had to cut.
const fitText = (s: string, size: number, maxW: number): string => {
  if (textWidth(s, size) <= maxW) return s
  let out = ''
  for (const ch of s) {
    if (textWidth(out + ch + '…', size) > maxW) break
    out += ch
  }
  return out + '…'
}

// What one segment of the bar holds: how far it is filled (0 to 1), and whether
// it is marked, as a failed run and an unresponsive worker are
type Seg = { fill: number; isMarked: boolean }

// One agent's steps on the row, done of total: a running run its report (none, 0/1);
// an ended run all of its total (none, 1/1); a waiting task (no run) 0/1. An
// unresponsive worker is running, so it keeps its last report. A CLI worker's
// record comes from another process, so its numbers are checked here too.
const shareOf = (a: AgentRun | undefined): [done: number, total: number] => {
  const total = a && Number.isFinite(a.stepTotal) && a.stepTotal! >= 1 ? Math.min(MAX_STEPS, Math.round(a.stepTotal!)) : 0
  if (!a) return [0, 1]
  if (a.status !== 'running') return [total || 1, total || 1]
  const done = Number.isFinite(a.stepDone) ? Math.round(a.stepDone!) : 0
  return total ? [Math.min(total, Math.max(0, done)), total] : [0, 1]
}

// A run's segment, filled to its share; a waiting task's (no run) is empty
const segOf = (a: AgentRun | undefined): Seg => {
  const [done, total] = shareOf(a)
  return { fill: done / total, isMarked: !!a && (a.status === 'failed' || !!a.unresponsive) }
}

const segsOf = (r: Row): Seg[] =>
  r.agents <= STEP_MAX ? Array.from({ length: r.agents }, (_, i) => segOf(r.runs[i])) : [{ fill: r.done / r.total, isMarked: false }]

const countOf = (r: Row): string => `${r.done}/${r.total} ${tr().stepsCount}`
// Rounded down, so a step not yet done never reads 100%; an agent that reported its last step reads full while it ends
const percentOf = (r: Row): string => `${Math.floor((100 * r.done) / r.total)}%`

// The one text at the right: an unresponsive worker, else failed runs, else a
// running worker's step (with segments) or the counts, else `ended`. With nothing
// at work and tasks still waiting it says nothing. A run's `name` is apart: a narrow
// row cuts it, never the `tail` after it.
const noteOf = (r: Row): { text: string; name: string; tail: string; isWarn: boolean } => {
  const s = tr().row
  // The panel's name for a run, clipped
  const nameOf = (a: AgentRun): string => clip(a.description || a.type, 24)
  const said = (tail: string, isWarn = false, name = '') => ({ text: name + tail, name, tail, isWarn })
  const [quiet, ...quieter] = r.runs.filter(a => a.unresponsive)
  if (quiet) {
    return quieter.length ? said(`${quieter.length + 1} ${s.unresponsive}`, true) : said(` ${s.unresponsive}`, true, nameOf(quiet))
  }
  const failed = r.runs.filter(a => a.status === 'failed').length
  if (failed) return said(`${failed} ${s.failed}`, true)
  const running = r.runs.filter(a => a.status === 'running')
  const waiting = r.agents - r.runs.length
  if (!running.length) return said(waiting ? '' : s.ended)
  const stepped = r.agents <= STEP_MAX ? running.find(a => (a.stepTotal ?? 0) >= 1) : undefined
  if (stepped) return said(`: ${s.step} ${shareOf(stepped).join('/')}`, false, nameOf(stepped))
  return said([`${running.length} ${s.running}`, ...(waiting ? [`${waiting} ${s.waiting}`] : [])].join(', '))
}

// The app presents its whole window anew for each frame in which a picture of it changes, whatever little that is. So all
// that moves in one picture changes in the same frames, on a beat of 8 a second: periods and delays are whole eighths of
// a second, and what lies between two keyframes goes in steps of one eighth.
// The bar's four groups, in eighths: from bright to faint, at work and ended, and how far in each starts
const TWINKLE = [[9, 13, 0], [11, 15, 6], [8, 18, 10], [13, 14, 3]] as const

// `isNested`: Plan Keeper's row is above this one
const rowSvg = (r: Row, W: number, isWorking: boolean, isNested: boolean): string => {
  const name = fitText(tr().pane, 13, Math.max(60, W * 0.4))
  const BAR_X = Math.round(16 + textWidth(name, 13) + 12)
  const ROOM = Math.max(60, W - BAR_X - 46 - CRAB_W)
  const note = noteOf(r)
  const noteRoom = ROOM * 0.4
  // What a bar cut to its floor leaves before the percent: the text never runs over it
  const maxNote = W - CRAB_W - 6 - textWidth(percentOf(r), 12.5) - 4 - (BAR_X + 60 + 8)
  const fitted = note.name
    ? fitText(note.name, 11, noteRoom - textWidth(note.tail, 11)) + note.tail
    : note.text && fitText(note.text, 11, noteRoom)
  const noteText = textWidth(fitted, 11) > maxNote ? '' : fitted
  const noteW = Math.round(textWidth(noteText, 11))
  const segs = segsOf(r)
  // Where each segment lies in a bar `w` wide, a gap between two, and where the
  // pill and the note go. The pill rides the head of the fill; a mark is no fill.
  const lay = (w: number, pillW: number) => {
    const spans = segs.map((seg, i) => {
      const x = Math.round((w * i) / segs.length) + (i ? 2 : 0)
      const end = Math.round((w * (i + 1)) / segs.length) - (i < segs.length - 1 ? 2 : 0)
      return { ...seg, x, end, head: x + Math.round((end - x) * seg.fill) }
    })
    const head = Math.max(0, ...spans.filter(p => !p.isMarked && p.head > p.x).map(p => p.head))
    const pillX = Math.max(0, Math.min(w - pillW, head - pillW))
    return { spans, head, pillX, noteX: pillX + pillW + 8 }
  }
  // The note is written into the bar's empty part; with no room there (a full bar,
  // a gap between segments or a mark in the way) the bar gives up its end and the
  // note follows it
  const place = (count: string) => {
    const pillW = Math.round(18 + count.length * 6.6)
    const inside = lay(ROOM, pillW)
    const noteEnd = inside.noteX + noteW + 6
    const isOutside = noteW > 0 && (noteEnd > ROOM || inside.spans.some(p => (p.x > inside.noteX && p.x < noteEnd) || (p.isMarked && p.end > inside.noteX)))
    const BAR_W = isOutside ? Math.max(60, ROOM - noteW - 10) : ROOM
    const laid = isOutside ? lay(BAR_W, pillW) : inside
    return { ...laid, count, pillW, BAR_W, noteX: isOutside ? BAR_W + 8 : laid.noteX }
  }
  // A narrow bar drops the unit, as Plan Keeper's does: the pill never outgrows it
  const whole = place(countOf(r))
  const { spans, head, pillX, noteX, count, pillW, BAR_W } = whole.pillW > whole.BAR_W ? place(`${r.done}/${r.total}`) : whole
  const y0 = (H - BAR_H) / 2
  // Positions are worked out left to right; right to left mirrors each box
  // inside the bar (`bx`) and across the row (`rx`). Text is never mirrored.
  const rtl = isRtl()
  const bx = (x: number, w: number): number => (rtl ? BAR_W - x - w : x)
  const rx = (x: number, w: number): number => (rtl ? W - x - w : x)

  // Dithered fill: sparse at the start, dense toward the head.
  const rows = Math.floor(BAR_H / CELL)
  const denseDots = (from: number, to: number) => {
    const dots: string[] = []
    const n = Math.floor((to - from) / CELL)
    for (let i = 0; i < n; i++) {
      const c = Math.floor(from / CELL) + i
      const density = 0.35 + 0.6 * Math.pow(i / Math.max(1, n), 1.2)
      for (let row = 0; row < rows; row++) {
        if (noise(c, row) < density) dots.push(`<rect class="t${Math.floor(noise(row, c) * 4)}" x="${bx(c * CELL + 1, 2)}" y="${row * CELL + 1}" width="2" height="2"/>`)
      }
    }
    return dots
  }
  const boxes = spans.map(p => `<rect x="${bx(p.x, p.end - p.x)}" width="${p.end - p.x}" height="${BAR_H}" rx="${BAR_H / 2}"/>`).join('')
  const dense = spans.map(p => (p.isMarked ? '' : denseDots(p.x, p.head).join(''))).join('')
  const marks = spans.map(p => (p.isMarked ? `<rect class="w" x="${bx(p.x, p.end - p.x)}" width="${p.end - p.x}" height="${BAR_H}"/>` : '')).join('')
  // The plain bar's ticks: one per step, past the fill and clear of the note
  const ticks: string[] = []
  if (r.agents > STEP_MAX && BAR_W / r.total >= 6) {
    for (let i = 1; i < r.total; i++) {
      const x = Math.round((BAR_W * i) / r.total)
      if (x > head + 4 && !(noteW && x > noteX - 6 && x < noteX + noteW + 6)) ticks.push(`<rect x="${bx(x, 1.5)}" y="${BAR_H / 2 - 4}" width="1.5" height="8" rx="0.75"/>`)
    }
  }

  const isEnded = r.done === r.total
  // `direction="rtl"` puts Hebrew words and numbers in reading order; `start` is then the right edge.
  const titleAt = rtl ? `x="${W - 16}" direction="rtl" text-anchor="start"` : 'x="16"'
  const noteAt = rtl ? `x="${BAR_W - noteX}" direction="rtl" text-anchor="start"` : `x="${noteX}"`
  const percentAt = rtl ? `x="${CRAB_W + 6}" y="${H / 2 + 4.5}"` : `x="${W - CRAB_W - 6}" y="${H / 2 + 4.5}" text-anchor="end"`
  const crabW = CRAB_BOX * 0.8
  // Under Plan Keeper's row an arrow, alone a dot
  const mark = isNested
    ? `<text x="${rtl ? W - 11 : 0}" y="${H / 2 + 4}" font-family="${FONT}" font-size="13" font-weight="600" fill="${ACCENT}">${rtl ? '↲' : '↳'}</text>`
    : `<circle cx="${rtl ? W - 5 : 5}" cy="${H / 2}" r="4" fill="${ACCENT}"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<style>
.t{fill:#1f1f1f}.m{fill:#8a8a8a}.k{fill:#e4e4e2}.tk{fill:#b4b4b0}.w{fill:#a86200}
@media (prefers-color-scheme: dark){.t{fill:#ececec}.m{fill:#9a9a9a}.k{fill:#2c2c2c}.tk{fill:#5a5a5a}.w{fill:#e0a23c}}
/* Pixels twinkle in four out-of-phase groups; an ended bar settles to a slow glow. */
${TWINKLE.map(([work, ended, lag], i) => `.t${i}{animation:tw ${(isEnded ? ended : work) / 4}s steps(${isEnded ? ended : work}) -${lag / 8}s infinite}`).join('')}
@keyframes tw{0%,100%{opacity:1}50%{opacity:${isEnded ? 0.8 : 0.3}}}
@media (prefers-reduced-motion: reduce){.t0,.t1,.t2,.t3{animation:none}}
</style>
<defs><clipPath id="sp">${boxes}</clipPath></defs>
${mark}
<text class="t" ${titleAt} y="${H / 2 + 4.5}" font-family="${FONT}" font-size="13" font-weight="500">${xml(name)}</text>
<g transform="translate(${rx(BAR_X, BAR_W)},${y0})">
<g class="k">${boxes}</g>
<g clip-path="url(#sp)">
<g fill="${ACCENT}">${dense}</g>
${marks}
<g class="tk">${ticks.join('')}</g>
</g>
<rect x="${bx(pillX, pillW)}" width="${pillW}" height="${BAR_H}" rx="${BAR_H / 2}" fill="${ACCENT}"/>
<text x="${bx(pillX, pillW) + pillW / 2}" y="${BAR_H / 2 + 4}" text-anchor="middle"${rtl ? ' direction="rtl"' : ''} font-family="${FONT}" font-size="11" font-weight="600" fill="#ffffff">${xml(count)}</text>
${noteText ? `<text class="${note.isWarn ? 'w' : 'm'}" ${noteAt} y="${BAR_H / 2 + 4}" font-family="${FONT}" font-size="11">${xml(noteText)}</text>` : ''}
</g>
<text class="m" ${percentAt} font-family="${FONT}" font-size="12.5" font-variant-numeric="tabular-nums">${percentOf(r)}</text>
${CRAB_CSS}${crab(rx(W - CRAB_W + 1, crabW), 0, 'other', false, isWorking, 0.8, rtl)}
</svg>`
}

// The terminal's bar: one run of blocks per segment, a mark as crosses
const barText = (r: Row, width: number): { text: string; color: string }[] => {
  const segs = segsOf(r)
  return segs.map((seg, i) => {
    const w = Math.max(1, Math.round((width * (i + 1)) / segs.length) - Math.round((width * i) / segs.length))
    const full = Math.round(w * seg.fill)
    return seg.isMarked ? { text: '✕'.repeat(w), color: 'yellow' } : { text: '█'.repeat(full) + '░'.repeat(w - full), color: ACCENT }
  })
}

// ---------------------------------------------------------------------------
// Agents panel: every subagent of the session, plus the tasks the flow planned.

const TIER_COLOR: Record<string, string> = {
  fable: '#7F77DD',
  heavy: '#D85A30',
  careful: '#BA7517',
  medium: '#378ADD',
  light: '#1D9E75',
  other: '#888780',
}

// What each savvy tier runs on, for planned tasks that have no run yet.
const colorOf = (tier: string): string => TIER_COLOR[tier] ?? '#888780'

const TIER_MODEL: Record<string, [model: string, effort: string]> = {
  fable: ['Fable', 'high'],
  heavy: ['Opus', 'xhigh'],
  careful: ['Opus', 'high'],
  medium: ['Opus', 'medium'],
  light: ['Opus', 'low'],
}

// "Opus · xhigh", with the effort word in the panel's language; '' for an unknown tier.
const tierModel = (tier: string): string => {
  const m = TIER_MODEL[tier]
  return m ? `${m[0]} · ${effortWord(m[1])}` : ''
}

// "Opus 5.5 · low" for a run, or just the model when no effort was seen.
const runModel = (a: AgentRun): string => (a.effort ? `${modelName(a.model)} · ${effortWord(a.effort)}` : modelName(a.model))

// USD per million tokens: input, output, cache read, cache write. The first row that
// matches a model id wins. A family's last row is its newest price and takes every release
// not named above it, so one that came after this table costs like the newest one here.
// When a price changes, name the older releases in a row of their own.
// The panel's cost is an estimate from the tokens; the cost the engine reports per agent
// is not read. The cache write here is the 1-hour rate (2x input); `costOf` prices the
// 5-minute ones.
type Price = [input: number, output: number, cacheRead: number, cacheWrite: number]

const HAIKU: Price = [0.1, 0.5, 0.01, 0.2]

// `5(?!-\d\d?\b)` is release 5 itself, also with a date after it, and not 5.x
const PRICES: [RegExp, Price][] = [
  [/(fable|mythos)-5(?!-\d\d?\b)/, [10, 50, 1, 20]],
  [/(fable|mythos)-5-1\b/, [10, 50, 0.25, 20]],
  [/fable|mythos/, [8, 40, 0.2, 16]],
  [/opus-4(?!-[5-8]\b)/, [15, 75, 1.5, 30]], // 4 and 4.1
  [/opus-(4|5(?!-\d\d?\b))/, [5, 25, 0.5, 10]],
  [/opus/, [4, 20, 0.2, 8]],
  [/sonnet-4/, [3, 15, 0.3, 6]],
  [/sonnet-5(?!-\d\d?\b)/, [2, 10, 0.2, 4]],
  [/sonnet/, [2, 10, 0.1, 4]],
  [/haiku-4/, [1, 5, 0.1, 2]],
  [/haiku/, HAIKU],
]

// Haiku 5.5 is priced by prompt length: a request whose prompt (input, cache reads and
// cache writes together) is over 100,000 tokens pays these prices instead.
const HAIKU_LONG_PROMPT = 100_000
const HAIKU_LONG: Price = [0.5, 2.5, 0.05, 1]

type Usage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  // The cache writes by lifetime: both parts, or neither where no write named one
  ephemeral_5m_input_tokens?: number
  ephemeral_1h_input_tokens?: number
}

const WRITE_5M = 1.25 // times the input price

const priceOf = (model: string, prompt: number): Price => {
  const id = model.toLowerCase().replaceAll('.', '-') // a gateway writes `opus-4.8`
  const price = PRICES.find(([re]) => re.test(id))?.[1] ?? [4, 20, 0.2, 8]
  return price === HAIKU && prompt > HAIKU_LONG_PROMPT ? HAIKU_LONG : price
}

// `isRequest` says the usage is one model request, which is what a prompt-length price
// is set by; a turn's sum is priced at the model's ordinary prices.
// The count of all cache writes is the measure, so no token is priced twice. With lifetimes
// named, the one-hour part is taken out of it and the rest costs the 5-minute rate, as in
// `/cost` (a few real requests name less than they wrote); with none named, all is one-hour.
const costOf = (model: string, u: Usage, isRequest: boolean): number => {
  const prompt = isRequest ? (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) : 0
  const [i, o, r, w] = priceOf(model, prompt)
  const writes = u.cache_creation_input_tokens || 0
  const hour = u.ephemeral_5m_input_tokens === undefined ? writes : Math.min(u.ephemeral_1h_input_tokens || 0, writes)
  return (
    ((u.input_tokens || 0) * i +
      (u.output_tokens || 0) * o +
      (u.cache_read_input_tokens || 0) * r +
      (writes - hour) * i * WRITE_5M +
      hour * w) /
    1e6
  )
}

// Haiku 4.5 and the Claude 3 models have a 200K window; the rest, Haiku 5.5 included, 1M.
const windowOf = (model: string): number => (/haiku-4|claude-3/i.test(model) ? 200_000 : 1_000_000)

// `savvy-careful`, or `savvy-flow:savvy-careful` when the agents ship in a plugin.
const tierOf = (type: string): string => {
  const bare = type.replace(/^[^:]*:/, '')
  const t = bare.replace(/^savvy-/, '').toLowerCase()
  return Object.hasOwn(TIER_COLOR, t) && bare.startsWith('savvy-') ? t : 'other'
}

const modelName = (id: string): string => {
  const m = /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(id)
  const [, family = '', major = '', minor] = m ?? []
  if (!family) return id.replace(/^claude-/, '').replace(/\[.*\]$/, '') || '—'
  return `${family.charAt(0).toUpperCase()}${family.slice(1).toLowerCase()} ${major}${minor ? '.' + minor : ''}`
}

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const fmtTokens = (n: number): string =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${Math.round(n)}`

const fmtCost = (usd: number): string => `$${usd < 10 ? usd.toFixed(2) : usd.toFixed(1)}`

const fmtTime = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

const elapsed = (a: AgentRun, at: number): number => (a.endedAt ?? Math.max(at, a.startedAt)) - a.startedAt

type Planned = PlannedTask & { n: number }

const plannedOf = (f: Flow | null, list: AgentRun[]): Planned[] => {
  if (!f || isOver(f)) return []
  const started = new Set([...(f.started ?? []), ...list.map(a => a.description)].map(norm))
  return (f.tasks ?? []).map((t, i) => ({ ...t, n: i + 1 })).filter(t => !started.has(norm(t.title)))
}

// Beside the handoff that brings a list back: the titles only a `progress` call had named
const listBrief = (title: string, left: Planned[]): string => `The task list "${title}" from before the clear is back in the agents panel (savvy-progress), so do not report it again. Its tasks not started yet:
${left.map(t => `- ${t.title}`).join('\n')}
This is not a request to start them: the handoff says what to do next. When you do start one, use its title here word for word as the Agent tool's \`description\` (or as a CLI worker's title), so the panel matches the run to its task. If the plan changes, send \`tasks\` to \`${TOOL}\` again with the title "${title}".`

// A finished run that works again (a follow-up sent to it) goes to the end of the
// list: it joins the current wave. Left in its old place it would reopen its own
// wave and pull every run since into it.
const resumedLast = (list: AgentRun[], id: string): AgentRun[] => {
  const i = list.findIndex(a => a.id === id && a.status !== 'running')
  return i < 0 ? list : [...list.slice(0, i), ...list.slice(i + 1), list[i]!]
}

// Which run of its task a new one is: one more than the runs that share its description.
const roundOf = (list: AgentRun[], description: string): number =>
  1 + list.filter(a => !a.isPast && norm(a.description) === norm(description) && description).length

// A linked session is still there after its turn, so the panel keeps the row of its last
// one that worked: nobody can write to the ids it had before a /clear of its own.
const isLastOfHost = (list: AgentRun[], a: AgentRun): boolean =>
  !!a.host && !list.some(b => b.host === a.host && (b.endedAt ?? Infinity) > (a.endedAt ?? 0))

type Listed = Awaited<ReturnType<EngineInterface['agent']['list']>>[number]

// Adds to `agents` a run for an agent the engine lists, unless it has one: the run it
// had before a /clear (taken out of `kept`: once it ends, a follow-up counts anew), else
// a new one whose time and tokens count from now.
const addUnseen = async ($: EngineInterface, info: Listed, model: string, kept: Map<string, AgentRun>): Promise<void> => {
  const at = await $.clock.now()
  await update($, agents, list => {
    if (list.some(a => a.agentId === info.id)) return list
    const run: AgentRun = kept.get(info.id) ?? {
      id: info.id,
      agentId: info.id,
      type: info.type,
      description: info.description,
      model,
      status: 'running',
      startedAt: at,
      contextTokens: 0,
      contextMax: windowOf(model),
      tokens: 0,
      costUsd: 0,
      steps: 0,
      round: roundOf(list, info.description),
    }
    return [...list, run].slice(-200)
  })
  kept.delete(info.id)
}

// The engine's own list of agents, empty when it cannot be read.
const listedAgents = ($: EngineInterface): Promise<Listed[]> => $.agent.list().catch(() => [])

// An agent at work that has no run (a follow-up woke one from before a /clear, or
// a skill runs in a fork, which starts with no `agent.spawn`) gets one, from what
// `$.agent.list()` says of it. An id that list does not name is a workflow's
// agent or a fork of the engine's own: no run.
const foundRun = async ($: EngineInterface, agentId: string, model: string, kept: Map<string, AgentRun>): Promise<void> => {
  if ((await read($, agents)).some(a => a.agentId === agentId)) return
  const info = (await listedAgents($)).find(a => a.id === agentId)
  if (info) await addUnseen($, info, model, kept)
}

type TurnUsage = Parameters<typeof costOf>[1]

// Ends the run of an agent at `at`. A run whose steps went unseen still gets the
// turn's own sum, when the turn reported one.
const endRun = async ($: EngineInterface, agentId: string, status: AgentStatus, at: number, usage?: TurnUsage & { model?: string }): Promise<void> => {
  await update($, agents, list =>
    list.map((a): AgentRun => {
      if (a.agentId !== agentId) return a
      const fallback = a.steps === 0 && usage
      return {
        ...a,
        status,
        // A late end of an ended run keeps its time: a list's `skip` is keyed by it
        endedAt: a.status === 'running' ? at : a.endedAt,
        ...(fallback
          ? {
              model: usage.model || a.model,
              tokens: usage.input_tokens + usage.output_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens,
              costUsd: costOf(usage.model || a.model, usage, false),
            }
          : {}),
      }
    }),
  )
  await update($, now, () => at)
}

// How the engine's end of an agent reads here. `idle` is between turns (a message
// wakes it), so it is not an end.
const ENGINE_END: Partial<Record<string, AgentStatus>> = { completed: 'done', failed: 'failed', killed: 'failed' }
// The engine is asked this often (in ticks) while a subagent runs: `turn.complete`
// is the usual end, this is for a run whose end never came.
const END_POLL_TICKS = 5
// A listing unanswered for this many ticks is given up, and another is asked
const LIST_GIVE_UP_TICKS = 30

// Ends the runs the engine lists as ended. A list that fails, is empty or does not
// name a run ends nothing. The list takes a moment: a run is ended only if it still
// runs, is the run that was asked about (not one spawned again under its id) and
// has the steps it had then (a turn that ended it meanwhile, or woke it again, has
// the last word).
const endListed = async ($: EngineInterface, asked: AgentRun[], isAwaited: () => boolean): Promise<void> => {
  const listed = await listedAgents($)
  // Given up while it was out: its answer is too old to end anything
  if (!isAwaited()) return
  const list = await read($, agents)
  for (const a of asked) {
    if (a.status !== 'running' || !a.agentId) continue
    const cur = list.find(r => r.id === a.id)
    if (cur?.status !== 'running' || cur.steps !== a.steps || cur.startedAt !== a.startedAt) continue
    const status = ENGINE_END[listed.find(i => i.id === a.agentId)?.status ?? '']
    if (status) await endRun($, a.agentId, status, await $.clock.now())
  }
}

// CLI workers (`claude -p` and the like started from this session's commands)
// run in a process of their own: no agentId, no `agent.spawn`. Each session sets
// SAVVY_PROGRESS_PARENT to its id for what it starts; a worker that has it
// reports into the shared store under `cli/<parent>/<its id>`, and the parent's
// tick turns those records into rows.
type CliRecord = {
  title: string
  model: string
  status: AgentStatus
  startedAt: number
  at: number
  endedAt?: number
  contextTokens: number
  tokens: number
  costUsd: number
  steps: number
  stepDone?: number
  stepTotal?: number
  stepNote?: string
  /** A session of the desktop app, which works again with each new turn. */
  isLinked?: boolean
  /** That session's `local_…` id, the same after its /clear; none from a version before 1.17.1. */
  host?: string
}

const CLI_PREFIX = 'cli/'
// A live worker writes at least this often (a heartbeat), so a quiet one is not taken for dead.
const CLI_BEAT_MS = 60_000
// A running worker with no write for this long has missed three beats: it shows apart
// as unresponsive (still running, not finished) until it writes again.
const CLI_QUIET_MS = 3 * CLI_BEAT_MS
// shortcut: a worker killed without its session.end stays running; after this long
// with no write its row shows failed (its key stays: a write brings it back). Raise it
// if a worker's process can stall longer than that.
const CLI_STALE_MS = 30 * 60_000
// A record no one wrote for this long has lost its parent: any session drops it.
const CLI_GC_MS = 24 * 3_600_000
// A /clear gives the session a new id while it keeps the old one for its workers:
// `root/<new id>` names the old, so a reload after the clear knows itself. One per chat:
// the next clear drops it.
const ROOT_PREFIX = 'root/'
// shortcut: a lineage with no clear and no start of its chat for this long is dropped by
// any chat's start; a reload then takes the chat for a worker, a new process takes its
// newest id. Raise it if chats run longer than that without a start.
const ROOT_GC_MS = 30 * 24 * 3_600_000
// CLI workers mode past a /clear, which empties the state: `mode/<selfId>` stands while it is on
const MODE_PREFIX = 'mode/'

// A session a chat starts with `start_session` gets its environment from the desktop app,
// so it names no parent. The app tells the chat the new session's `local_…` id, and the
// session has the same id in CLAUDE_CODE_HOST_SESSION_ID: the chat leaves `link/<that id>`
// and the session finds it there, after a reload, a restart or a /clear as well. The call
// itself is not touched: auto mode refuses one whose input changed after its review.
const LINK_PREFIX = 'link/'
const START_SESSION = 'mcp__ccd_session__start_session'
type Link = { parent: string; title: string; at: number }
// The app's words: the call's result, and its note in a prompt once the person has clicked a proposed card
const STARTED = /^Started session "(.+)" \(session_id: (local_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/g
const CLICKED = /<system-reminder>\nThe user started your proposal \w+ \("(.+)"\) as session (local_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/g
// A prompt with more notes than this is not the app's
const MAX_LINKS = 20

const cliBlank = (at: number): CliRecord => ({ title: '', model: '', status: 'running', startedAt: at, at, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0 })

// A power loss or a crash during a write can leave the store's file full of zero bytes, or
// empty, and every call on it then throws. Only such a file is replaced: any other damaged
// one may still be saved by hand. Called at a start alone, as such a crash ends every session.
const healStore = async ($: EngineInterface): Promise<void> => {
  try {
    await $.store.keys()
  } catch (err) {
    const file = /store file "?(.+?\.json)"? is malformed/.exec(String((err as Error)?.message ?? err))?.[1]
    try {
      if (file && /^\0*$/.test(await $.fs.read(file))) await $.fs.write(file, '{}')
    } catch {
      // The file is out of reach: CLI workers go unseen, the rest works as before
    }
  }
}

// A worker's write; the store's lock may time out, and reporting never breaks the worker's turn.
const cliWrite = async ($: EngineInterface, key: string, r: CliRecord): Promise<void> => {
  try {
    await $.store.set(key, r as never)
  } catch {
    // The next write or the heartbeat carries it
  }
}

// A CLI worker's side: its key ('' when the session is none), whether it shows yet
// (it has a title), and its record, kept in memory and written whole once it shows.
type CliWorker = { key: string; isOn: boolean; rec: CliRecord }

const cliSet = async ($: EngineInterface, w: CliWorker, fn: (r: CliRecord) => CliRecord): Promise<void> => {
  const at = await $.clock.now()
  w.rec = { ...fn(w.rec), at }
  if (w.isOn) await cliWrite($, w.key, w.rec)
}

// A chat with a panel of its own, which its workers report to: a linked session is one
// too, beside reporting to the chat that started it. Its record is kept in memory from
// its first turn, as its link may come later.
const isChat = (w: CliWorker): boolean => !w.key || !!w.rec.isLinked

// The sessions the app says it started for this chat
const leaveLinks = async ($: EngineInterface, w: CliWorker, said: RegExp, text: string, parent: string): Promise<void> => {
  if (!parent || !isChat(w)) return
  try {
    for (const [, title = '', host] of [...text.matchAll(said)].slice(0, MAX_LINKS)) {
      const key = `${LINK_PREFIX}${host}`
      // A note pasted from another chat does not take that chat's session
      const old = (await $.store.get(key)) as Link | undefined
      if (old && old.parent !== parent) continue
      const link: Link = { parent, title: title.slice(0, MAX_TITLE), at: await $.clock.now() }
      await $.store.set(key, link as never)
    }
  } catch {
    // The store is out of reach: that session goes unseen
  }
}

// Makes this chat a worker of the chat that left it a link. The variable for what it
// starts keeps its own id: those workers show in its own panel.
const takeLink = async ($: EngineInterface, w: CliWorker, selfId: string, isStart = false): Promise<void> => {
  if (w.key || !selfId) return
  try {
    const host = await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')
    if (!host) return
    const linkKey = `${LINK_PREFIX}${host}`
    const link = (await $.store.get(linkKey)) as Link | undefined
    if (!link || link.parent === selfId) return
    // The live id, not the one kept over a /clear: the transcript and messages go by it
    const key = `${CLI_PREFIX}${link.parent}/${await $.session.id()}`
    const stored = (await $.store.get(key)) as CliRecord | undefined
    const model = await $.session.model()
    // A tool that ran outside a turn leaves the pose at work too. So a record that has ended stays ended until the
    // next turn starts, and so does a missing one at the module's start or a /clear: the chat has read its end
    const isRunning = (await read($, mainPose)) !== 'wait' && (stored ? stored.status === 'running' && !stored.endedAt : !isStart)
    const at = await $.clock.now()
    // A turn began before the link came: what it did so far is in memory
    const isLate = w.rec.startedAt > 0
    const mine: CliRecord = { ...w.rec, title: link.title, model: w.rec.model || model }
    // Else it goes on from the store. With nothing there in the middle of a turn, whose start this module did not see, it counts from now
    const rec: CliRecord = isLate ? mine : { ...(stored ?? { ...mine, startedAt: isRunning ? at : 0 }), status: isRunning ? 'running' : 'done' }
    w.key = key
    w.isOn = true
    // Between turns it writes nothing, so a stored record a crash left running is not kept alive
    w.rec = { ...rec, isLinked: true, host }
    if (isLate) await cliSet($, w, r => r)
    await $.store.set(linkKey, { ...link, at } as never)
  } catch {
    // The store is out of reach: the next look finds the link
  }
}

// Drops records whose parent is long gone.
const cliCollect = async ($: EngineInterface): Promise<void> => {
  const at = await $.clock.now()
  for (const key of await $.store.keys()) {
    // shortcut: a session with no start, clear or turn-on for 30 days loses its kept mode at its next clear; refresh `mode/` on each turn if that bites
    const ttl = key.startsWith(CLI_PREFIX) ? CLI_GC_MS : [ROOT_PREFIX, MODE_PREFIX, LINK_PREFIX].some(p => key.startsWith(p)) ? ROOT_GC_MS : 0
    if (!ttl) continue
    const r = (await $.store.get(key)) as { at?: number } | undefined
    if (!r || !(at - (r.at ?? 0) < ttl)) await $.store.delete(key)
  }
}

// The parent's side: this session's workers' records as rows; a finished one's key
// goes, but a linked session's stays during a /clear (`isClearing`), which may take the
// row just drawn. True when it found any.
const cliIngest = async ($: EngineInterface, self: string, isClearing: () => boolean): Promise<boolean> => {
  const prefix = `${CLI_PREFIX}${self}/`
  const keys = (await $.store.keys()).filter(k => k.startsWith(prefix))
  if (!keys.length) return false
  const at = await $.clock.now()
  const tasks = (await read($, flow))?.tasks ?? []
  for (const key of keys) {
    const r = (await $.store.get(key)) as CliRecord | undefined
    if (!r) continue
    const stale = r.status === 'running' && at - r.at > CLI_STALE_MS
    const status: AgentStatus = stale ? 'failed' : r.status
    const tier = tasks.find(t => norm(t.title) === norm(r.title))?.tier
    const id = `cli:${key.slice(prefix.length)}`
    const endedAt = status === 'running' ? undefined : (r.endedAt ?? r.at)
    await update($, agents, list => {
      const old = list.find(a => a.id === id)
      // A kept row that works again: a turn too short to be seen running has an end of its own
      const isAgain = old?.isPast && old.endedAt !== endedAt
      const run: AgentRun = {
        id,
        type: tier ? `savvy-${tier}` : 'cli',
        description: r.title,
        model: r.model,
        status,
        startedAt: r.startedAt,
        endedAt,
        ...(status === 'running' && at - r.at > CLI_QUIET_MS ? { unresponsive: true } : {}),
        contextTokens: r.contextTokens,
        contextMax: windowOf(r.model),
        tokens: r.tokens,
        costUsd: r.costUsd,
        steps: r.steps,
        round: old && !isAgain ? old.round : roundOf(list, r.title),
        stepDone: r.stepDone,
        stepTotal: r.stepTotal,
        stepNote: r.stepNote,
        host: r.host,
        isPast: isAgain ? undefined : old?.isPast,
      }
      if (old && JSON.stringify(old) === JSON.stringify(run)) return list
      // An id from before a /clear does not come back over the kept row, nor one a crash left over any newer row
      if (!old && r.host && list.some(a => a.host === r.host && (a.isPast || stale) && (a.endedAt ?? Infinity) > (endedAt ?? Infinity))) return list
      // A session has one kept row: its new id takes the place
      const kept = old ? undefined : list.find(a => a.isPast && a.host === r.host)
      const rows = (r.isLinked && status === 'running') || isAgain ? resumedLast(list, id) : list
      return old ? rows.map(a => (a.id === id ? run : a)) : [...list.filter(a => a !== kept), run].slice(-200)
    })
    if (isClearing() && r.host) continue
    // Only the record just drawn: a linked session's next turn may have written the key again
    if (r.status !== 'running' && ((await $.store.get(key)) as CliRecord | undefined)?.status !== 'running') await $.store.delete(key)
  }
  await update($, now, () => at)
  return true
}

// This session's workers read now; a worker has none to read
const readWorkers = ($: EngineInterface, w: CliWorker, selfId: string, isClearing = () => false): Promise<boolean> =>
  isChat(w) && selfId ? cliIngest($, selfId, isClearing).catch(() => false) : Promise.resolve(false)

// Plan Keeper's published state, read only: the mods share no code
const PLAN_REF = { plugin: 'plan-keeper', key: 'plan' } as const
const TASKS_REF = { plugin: 'plan-keeper', key: 'tasks' } as const
const PREFS_REF = { plugin: 'plan-keeper', key: 'prefs' } as const
// A checkbox item, as Plan Keeper counts them
const PLAN_BOX = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s/m

// Whether Plan Keeper draws its Tasks row above this one, as far as its state
// tells; false when that cannot be read
const hasPlanRow = async ($: EngineInterface): Promise<boolean> => {
  try {
    const prefs = (await $.state.get(PREFS_REF as never)).value as { hidden?: boolean; off?: boolean; listGone?: boolean } | undefined
    if (prefs?.hidden || prefs?.off) return false
    const tasks: unknown = (await $.state.get(TASKS_REF as never)).value
    if (Array.isArray(tasks) && tasks.length && !prefs?.listGone) return true
    const path = ((await $.state.get(PLAN_REF as never)).value as { path?: unknown } | null | undefined)?.path
    return typeof path === 'string' && PLAN_BOX.test(String(await $.fs.read(path)))
  } catch {
    return false
  }
}

// The current wave: the runs since the last moment none was running. A run begins
// a wave when every run before it had ended by its start; one still running never
// has. Worked out from the list at each draw, so nothing is kept per run.
const waveOf = (all: AgentRun[]): AgentRun[] => {
  const list = all.filter(a => !a.isPast)
  let from = 0
  let end = -Infinity
  list.forEach((a, i) => {
    if (a.startedAt > end) from = i
    end = Math.max(end, a.status === 'running' ? Infinity : (a.endedAt ?? a.startedAt))
  })
  return list.slice(from)
}

// The runs the row counts: an open list's runs since it began; an ended list's runs
// until a run that is not one of them; else the current wave (`isWave`)
const countedRuns = (f: Flow | null, list: AgentRun[]): { runs: AgentRun[]; isWave: boolean } => {
  if (f?.skip) {
    const ran = f.ran
    if (!ran) return { runs: list.filter(a => !isSkipped(f, a)), isWave: false }
    if (isShown(f, list)) return { runs: list.filter(a => ran.includes(a.id)), isWave: false }
  }
  return { runs: waveOf(list), isWave: true }
}

// The one unit: steps done out of steps, summed over the agents handed out (the
// counted runs and, in an open list, the tasks none of them carries), each its
// `shareOf`. Only engine events and `step` reports move it, nothing sent through
// `progress`. The ✕ hides a wave; a reported list it drops.
type Row = { runs: AgentRun[]; agents: number; done: number; total: number }

const rowOf = (f: Flow | null, list: AgentRun[], hidden: string): Row | null => {
  const { runs, isWave } = countedRuns(f, list)
  if (!runs.length || (isWave && runs.some(a => a.id === hidden))) return null
  const agents = runs.length + plannedOf(f, runs).length
  const shares = Array.from({ length: agents }, (_, i) => shareOf(runs[i]))
  return { runs, agents, done: shares.reduce((n, s) => n + s[0], 0), total: shares.reduce((n, s) => n + s[1], 0) }
}

const totals = (list: AgentRun[], at: number) => {
  const cost = list.reduce((s, a) => s + a.costUsd, 0)
  const tokens = list.reduce((s, a) => s + a.tokens, 0)
  const start = Math.min(...list.map(a => a.startedAt))
  const end = Math.max(...list.map(a => a.endedAt ?? Math.max(at, a.startedAt)))
  return { cost, tokens, time: list.length ? end - start : 0 }
}

// --- desktop drawings: each row is one SVG, as the band above the prompt is.

// The pane's backdrop: a dotted grid as tall as the content laid over it; the
// row SVGs are transparent, so it shows through between their marks.
const GRID_STEP = 16
// A Text or Button row on the desktop is about 20px; the grid errs taller.
const LINE_H = 24
// The engine refuses an Svg taller than 4096px, so a long grid is stacked from
// tiles of at most this height; a multiple of GRID_STEP keeps the dots aligned.
const GRID_TILE = 4096
const gridTiles = (H: number) => Array.from({ length: Math.ceil(H / GRID_TILE) }, (_, i) => Math.min(GRID_TILE, H - i * GRID_TILE))
const gridSvg = (W: number, H: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<style>.d{fill:#d9d8d4}@media (prefers-color-scheme: dark){.d{fill:#3a3a38}}</style>
<defs><pattern id="g" width="${GRID_STEP}" height="${GRID_STEP}" patternUnits="userSpaceOnUse"><circle class="d" cx="${GRID_STEP / 2}" cy="${GRID_STEP / 2}" r="1"/></pattern></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/>
</svg>`

const PANE_CSS = `<style>
.t{fill:#1f1f1f}.s{fill:#6b6b68}.m{fill:#9a9a96}.k{fill:#ecebe8}.ln{stroke:#e4e4e1}.tile{fill:#f4f3f0}
@media (prefers-color-scheme: dark){.t{fill:#ececec}.s{fill:#a8a8a4}.m{fill:#7d7d79}.k{fill:#2c2c2b}.ln{stroke:#333331}.tile{fill:#262625}}
.live{animation:p 1.5s steps(6) infinite}@keyframes p{50%{opacity:.3}}
@media (prefers-reduced-motion: reduce){.live{animation:none}}
</style>`

// Pixel Clawd from DockCrab (Clawdy): a 24×18 crab on a 30×28 grid, one costume per tier.
// The body keeps the brand clay; the tier's color lives in the costume's accent.
const CLAY = '#D97757'
const INK = '#1F1E1D'

// `cls` puts a pixel in a named group: `bd` (the default) is the body and its
// costume, `la`/`lb` the leg pairs, anything else a prop with its own motion.
type Fill = (x: number, y: number, w: number, h: number, c: string, cls?: string) => void

const stamp = (f: Fill, x: number, y: number, rows: string[], map: Record<string, string>, cls?: string): void =>
  rows.forEach((row, dy) => [...row].forEach((ch, dx) => map[ch] && f(x + dx, y + dy, 1, 1, map[ch] ?? '', cls)))

// `armCls` lets a raised claw travel with the prop it holds.
const crabBody = (f: Fill, armFront = 0, armCls?: string): void => {
  f(7, 10, 16, 12, CLAY)
  f(3, 14, 4, 4, CLAY)
  f(23, 14 + armFront, 4, 4, CLAY, armCls)
  f(9, 12, 2, 2, INK)
  f(19, 12, 2, 2, INK)
  f(7, 22, 2, 4, CLAY, 'la')
  f(17, 22, 2, 4, CLAY, 'la')
  f(11, 22, 2, 4, CLAY, 'lb')
  f(21, 22, 2, 4, CLAY, 'lb')
}

// Pure CSS, on the beat (see TWINKLE). Periods divide one second, so the
// once-a-second redraw of a running row restarts them in phase. Every crab walks;
// each costume adds its prop's own motion on top.
const CRAB_CSS = `<style>
.run .la{animation:st .5s steps(1) infinite}.run .lb{animation:st .5s steps(1) infinite -.25s}
.run .bd{animation:bob .5s steps(1) infinite -.125s}
.run g{transform-box:fill-box}
@keyframes st{50%{transform:translateY(-1px)}}@keyframes bob{50%{transform:translateY(1px)}}
.c-fable.run{animation:float 1s steps(4) infinite}
.c-fable.run .la,.c-fable.run .lb,.c-fable.run .bd{animation:none}
.c-fable.run .ant{animation:blink 1s steps(1) infinite}
.c-fable.run .star{animation:blink .5s steps(1) infinite -.25s}
@keyframes float{50%{transform:translateY(-2px)}}@keyframes blink{50%{opacity:.15}}
.c-heavy.run .it{animation:scan 1s steps(1) infinite}
.c-heavy.run .gl{animation:blink 1s steps(1) infinite -.5s}
@keyframes scan{25%{transform:translate(-1px,1px)}50%{transform:translate(-2px,2px)}75%{transform:translate(-1px,1px)}}
.c-careful.run .it{transform-origin:100% 100%;animation:twist .5s steps(2) infinite}
@keyframes twist{50%{transform:rotate(-35deg)}}
.c-medium.run .pan{transform-origin:0 50%;animation:tilt 1s steps(2) infinite}
.c-medium.run .egg{animation:flip 1s steps(3) infinite}
@keyframes tilt{25%{transform:rotate(-12deg)}37.5%{transform:rotate(-12deg);animation-timing-function:steps(5)}}@keyframes flip{37.5%{transform:translateY(-5px) scaleY(-1)}75%,100%{transform:none}}
.c-light.run .la{animation-duration:.25s}.c-light.run .lb{animation-duration:.25s;animation-delay:-.125s}
.c-light.run .flag{transform-origin:0 50%;animation:wave .25s steps(1) infinite}
@keyframes wave{50%{transform:skewY(-12deg) scaleX(.85)}}
.c-explore.run .it{transform-origin:50% 100%;animation:fence .5s steps(2) infinite}
@keyframes fence{50%{transform:rotate(25deg)}}
.c-judge.run .it{transform-origin:50% 100%;animation:strike .5s steps(1) infinite}
@keyframes strike{50%{transform:rotate(-30deg)}}
.c-accountant.run .sc{animation:blink .5s steps(1) infinite}
.c-analyst.run .it{transform-origin:50% 100%;animation:rise 1s steps(1) infinite}
@keyframes rise{50%{transform:scaleY(.6)}}
.c-photographer .fl{opacity:0}.c-photographer.run .fl{animation:flash 1s steps(1) infinite}
@keyframes flash{0%,75%{opacity:0}87.5%{opacity:1}}
.c-writer.run .it{animation:scribble .5s steps(1) infinite}
@keyframes scribble{25%{transform:translate(-1px,1px)}50%{transform:translate(0,1px)}75%{transform:translate(-1px,0)}}
.c-factcheck.run .k1{animation:tick 1s steps(1) infinite}.c-factcheck.run .k2{animation:tick 1s steps(1) infinite -.625s}.c-factcheck.run .k3{animation:tick 1s steps(1) infinite -.375s}
@keyframes tick{0%{opacity:.15}37.5%{opacity:1}}
.c-caveman.run .it{transform-origin:50% 100%;animation:strike .5s steps(1) infinite}
.c-architect.run .bl{animation:blink 1s steps(1) infinite}
.c-courier.run .it{animation:fly .5s steps(2) infinite}
@keyframes fly{50%{transform:translate(1px,-2px)}}
@media (prefers-reduced-motion: reduce){.run,.run g{animation:none!important}}
</style>`

// Round reading glasses over the eyes, for the desk roles
const glasses = (f: Fill): void => stamp(f, 8, 11, ['kkkk......kkkk', 'k..kkkkkkkk..k', 'k..k......k..k', 'kkkk......kkkk'], { k: '#2B2A28' })

// The accent of each role costume (a tier costume takes its tier's colour)
const ROLE_ACCENT: Record<string, string> = {
  judge: '#5B6B8C', accountant: '#2E8B57', analyst: '#3FB950', photographer: '#8B2E3A',
  writer: '#B04A8C', factcheck: '#3B9C5F', caveman: '#9A6A3A', architect: '#2F6FB5', courier: '#C9772B',
}

const COSTUMES: Record<string, (f: Fill, t: string) => void> = {
  // Fable: astronaut in a glass dome; floats instead of walking, the antenna and the star blink.
  fable: (f, t) => {
    crabBody(f)
    f(6, 7, 18, 1, '#E6E8EE'); f(5, 8, 1, 14, '#E6E8EE'); f(24, 8, 1, 14, '#E6E8EE'); f(6, 22, 18, 1, '#C9CCD2')
    f(6, 8, 18, 14, 'rgba(169,214,245,.32)'); f(8, 9, 2, 1, '#fff'); f(8, 10, 1, 2, '#fff')
    f(14, 4, 2, 3, '#C9CCD2'); f(14, 2, 2, 2, t, 'ant'); f(13, 18, 4, 2, t)
    f(27, 3, 1, 3, '#F5C542', 'star'); f(26, 4, 3, 1, '#F5C542', 'star')
  },
  // Heavy: detective with a deerstalker; the magnifier sweeps and glints.
  heavy: (f, t) => {
    crabBody(f, -4, 'it')
    stamp(f, 6, 3, ['......bbbbbb......', '....bbcbbcbbbb....', '...bbbbbbbbbbbb...', '..bcbbcbbcbbcbbb..', '.bbbbbbbbbbbbbbbb.', 'dddddddddddddddddd'], { b: '#7A4A26', c: '#A0703F', d: '#5A3519' })
    f(6, 9, 18, 1, t)
    stamp(f, 23, 1, ['.kkk.', 'k...k', 'k...k', 'k...k', '.kkk.'], { k: '#3A3A3C' }, 'it')
    f(24, 2, 3, 3, 'rgba(169,214,245,.7)', 'it'); f(25, 6, 1, 4, '#7A4A26', 'it'); f(24, 2, 1, 1, '#fff', 'gl')
  },
  // Careful: engineer in a hard hat; the wrench turns a bolt.
  careful: (f, t) => {
    crabBody(f)
    stamp(f, 6, 4, ['.....yyyyyyyy.....', '...yyyyyhhyyyyy...', '..yyyyyyhhyyyyyy..', '..yyyyyyhhyyyyyy..', '.yyyyyyyhhyyyyyyy.', 'dddddddddddddddddd'], { y: '#F5C542', h: '#FBE08A', d: '#C99A1E' })
    f(13, 5, 4, 2, t)
    stamp(f, 0, 10, ['.s.s', 'sss.', '.s..', '.s..'], { s: '#8E929A' }, 'it')
  },
  // Medium: chef, the toque traced from DockCrab's Sprites.chefHat; tosses the omelette.
  medium: (f, t) => {
    crabBody(f, -4, 'pan')
    stamp(f, 6, 0, ['........lll.......', '.......lllll......', '.wwwwgwwwwwwgwwwww', 'wwwwwwwwwwwwwwwwww', 'wwwwwwwwwwwwwwwwww', 'wwwwwgwwwwwggwwwww', '.wwwwgwwwwwggwwwww', '.dddbbbbbbbbbbbbb.', '.dddbbbbbbbbbbbbb.', '.dddbbbbbbbbbbbbb.'], { w: '#F4F3EE', l: '#F7F6F2', g: '#D2D1C8', b: t, d: '#B45F43' })
    f(22, 8, 7, 2, '#4A4A48', 'pan'); f(26, 10, 1, 1, '#4A4A48', 'pan'); f(24, 7, 3, 1, '#F5B731', 'egg')
  },
  // Light: racer in a helmet; runs at double pace, the checkered flag flutters.
  light: (f, t) => {
    crabBody(f, -4)
    stamp(f, 6, 5, ['....rrrrrrrrrr....', '..rrrrrrwwrrrrrr..', '.rrrrrrrwwrrrrrrr.', '.rrrrrrrwwrrrrrrr.', '.rrrrrrrwwrrrrrrr.', '.kkkkkkkkkkkkkkkkr'], { r: t, w: '#F8F6F1', k: INK })
    f(25, 1, 1, 9, '#8E929A')
    stamp(f, 26, 1, ['wkwk', 'kwkw', 'wkwk'], { w: '#F8F6F1', k: INK }, 'flag')
  },
  // Explore: pirate scouting the code; the cutlass fences.
  explore: f => {
    crabBody(f)
    stamp(f, 5, 3, ['.kk..............kk.', '.kkk....kkkk....kkk.', '..kkkkkkkwwkkkkkkk..', '..kkkkkkkkkkkkkkkk..', '.gggggggggggggggggg.'], { k: '#55514C', w: '#F8F6F1', g: '#F5C542' })
    f(7, 11, 11, 1, INK); f(18, 11, 4, 3, INK)
    f(27, 6, 1, 9, '#C9CCD2', 'it'); f(26, 15, 3, 1, '#7A4A26', 'it')
  },
  // Reviewer or judge: barrister's wig; the gavel strikes.
  judge: f => {
    crabBody(f, -4, 'it')
    stamp(f, 6, 4, ['...wwwwwwwwwwww...', '..wcwwcwwcwwcwwcw.', '.wwwwwwwwwwwwwwwww', '.cwwcwwcwwcwwcwwcw', 'wwwwwwwwwwwwwwwwww', 'ww..............ww', 'cw..............wc', 'ww..............ww', 'cw..............wc'], { w: '#EDEBE4', c: '#C9C6BC' })
    stamp(f, 23, 3, ['bbbbbb', 'brrrrb', 'bbbbbb', '..d...', '..d...', '..d...', '..d...'], { b: '#7A4A26', r: '#A0703F', d: '#5A3519' }, 'it')
  },
  // Admin and invoices: green visor and reading glasses; the calculator's display blinks.
  accountant: (f, t) => {
    crabBody(f)
    stamp(f, 6, 7, ['....vvvvvvvvvv....', '..vvvvvvvvvvvvvv..', 'dddddddddddddddddd'], { v: t, d: '#1F6B43' })
    glasses(f)
    stamp(f, 23, 6, ['dddddd', 'dsssdd', 'dddddd', 'dbdbdd', 'dddddd', 'dbdbdd', 'dddddd', '.dddd.'], { d: '#3A3A3C', b: '#BDBDB8', s: '#9FD8A8' })
    f(24, 7, 3, 1, '#E8FFE8', 'sc')
  },
  // Marketing analyst: a bowler; the chart's bars rise and fall.
  analyst: (f, t) => {
    crabBody(f)
    stamp(f, 7, 3, ['....hhhhhhhh....', '...hbbbbbbbbb...', '...bbbbbbbbbb...', '...bbbbbbbbbb...', '...rrrrrrrrrr...', 'hbbbbbbbbbbbbbbh'], { b: '#56524D', h: '#7A756F', r: '#B03A3A' })
    stamp(f, 23, 2, ['wwwwwww', 'w.....w', 'w.....w', 'w.....w', 'w.....w', 'w.....w', 'wwwwwww', '...k...', '...k...', '...k...', '...k...', '...k...'], { w: '#E6E8EE', k: '#7A7A78' })
    stamp(f, 24, 3, ['....g', '..g.g', '..g.g', 'g.g.g', 'g.g.g'], { g: t }, 'it')
  },
  // Photographer and editor: beret; the camera flashes.
  photographer: (f, t) => {
    crabBody(f, -4)
    stamp(f, 6, 5, ['.......pp.........', '...pppppppppppp....', '.pppppppppppppppp..', 'pppppppppppppppppp.', '.dddddddddddddddd..'], { p: t, d: '#5E1E27' })
    stamp(f, 21, 4, ['..kk.....', 'kkkkkkkkk', 'kggkkkkkk', 'kggklllkk', 'kkkklllkk', 'kkkkkkkkk'], { k: '#5A5754', g: '#8E8B86', l: '#7FB6E0' })
    f(22, 3, 2, 1, '#FFF3B0', 'fl')
    stamp(f, 20, 0, ['y...y', '.y.y.', 'y...y'], { y: '#FFF3B0' }, 'fl')
  },
  // Writer: a bow and a quill; the quill scribbles on the page.
  writer: (f, t) => {
    crabBody(f, -4, 'it')
    stamp(f, 12, 5, ['pp...pp', 'ppp.ppp', '.ppppp.', 'ppp.ppp', 'pp...pp'], { p: t })
    f(1, 11, 6, 8, '#F4F3EE'); f(2, 13, 4, 1, '#9a9a96'); f(2, 15, 4, 1, '#9a9a96'); f(2, 17, 3, 1, '#9a9a96')
    stamp(f, 24, 0, ['....f', '...ff', '..fff', '.fff.', 'fff..', 'ff...', 'f....', 'k....', 'k....'], { f: '#F4F3EE', k: '#3A3A3C' }, 'it')
  },
  // Fact-checker: glasses and a clipboard; the ticks appear one by one.
  factcheck: (f, t) => {
    crabBody(f)
    glasses(f)
    stamp(f, 22, 4, ['..kk...', 'bbbbbbb', 'bwwwwwb', 'bwwwwwb', 'bwwwwwb', 'bwwwwwb', 'bwwwwwb', 'bwwwwwb', 'bbbbbbb'], { b: '#8B5A2B', w: '#F4F3EE', k: '#7A7A78' })
    f(25, 6, 3, 1, '#9a9a96'); f(25, 8, 3, 1, '#9a9a96'); f(25, 10, 3, 1, '#9a9a96')
    f(23, 6, 1, 1, t, 'k1'); f(23, 8, 1, 1, t, 'k2'); f(23, 10, 1, 1, t, 'k3')
  },
  // Caveman crew: shaggy hair; the club swings.
  caveman: (f, t) => {
    crabBody(f, -4, 'it')
    stamp(f, 6, 6, ['..h.hh.h.hh.h.hh..', '.hhhhhhhhhhhhhhhh.', 'hhhhhhhhhhhhhhhhhh', 'hhhhhhhhhhhhhhhhhh', 'h.h............h.h'], { h: '#5A3519' })
    f(10, 7, 4, 1, '#EDEBE4'); f(9, 6, 1, 3, '#EDEBE4'); f(14, 6, 1, 3, '#EDEBE4')
    stamp(f, 24, 0, ['.bbb.', 'bbbbb', 'bcbbb', 'bbbbb', '.bbb.', '..b..', '..b..', '..b..', '..b..', '..b..'], { b: t, c: '#C4935C' }, 'it')
  },
  // Planner: a pencil on the head and a blueprint; its lines are drawn in.
  architect: (f, t) => {
    crabBody(f, -4)
    f(8, 8, 11, 2, '#F5C542'); f(19, 8, 1, 2, '#E8C9A0'); f(20, 8, 1, 2, '#3A3A3C'); f(7, 8, 1, 2, '#E58FA0')
    stamp(f, 22, 1, ['bbbbbbb', 'bllllbb', 'blbbblb', 'blbbblb', 'bllllbb', 'bbbblbb', 'bbbbbbb', 'ccccccc'], { b: t, l: '#BFD8F2', c: '#1E4E86' })
    f(23, 2, 4, 1, '#FFFFFF', 'bl')
  },
  // Web fetcher: courier cap; the envelope flies.
  courier: (f, t) => {
    crabBody(f, -4)
    stamp(f, 6, 5, ['....cccccccc.......', '..cccccccccccc.....', '.cccccwwwcccccc....', '.cccccccccccccc....', 'ddddddddddddddddddd'], { c: t, w: '#F4F3EE', d: '#8A4E18' })
    stamp(f, 23, 4, ['wwwwww', 'wkwwkw', 'wwkkww', 'wwwwww'], { w: '#F4F3EE', k: '#9a9a96' }, 'it')
  },
  other: f => crabBody(f),
}

// Who the person's own folders and agents are, from a file only they have:
// `{ "<folder or agent name>": { "look": "analyst", "name": "Ada" } }`
type Own = { look: string; name: string }
let own: Map<string, Own> | undefined

// Claude Code's own folder, as connector-trim finds it: CLAUDE_CONFIG_DIR when set, else
// .claude at home; a USERPROFILE that is no Windows path (WSL hands one over) is not it.
const configDir = async ($: EngineInterface): Promise<string> => {
  const [profile = '', home = '', config = ''] = await Promise.all([$.env.get('USERPROFILE'), $.env.get('HOME'), $.env.get('CLAUDE_CONFIG_DIR')])
  if (config) return config.replace(/\\/g, '/').replace(/\/+$/, '')
  return `${(/^[A-Za-z]:[\\/]/.test(profile) ? profile : home || profile).replace(/\\/g, '/').replace(/\/+$/, '')}/.claude`
}

// Read once per load of the mod, at the pane's first drawing
const loadOwn = async ($: EngineInterface): Promise<void> => {
  if (own) return
  const found = new Map<string, Own>()
  try {
    const text = await $.fs.read(`${await configDir($)}/mods-data/savvy-progress-personas.json`)
    // PowerShell and Notepad can save it with a byte order mark
    const raw = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, Partial<Own> | null>
    for (const [key, v] of Object.entries(raw ?? {})) {
      // The engine refuses a drawing whose alt text holds a control character
      const name = typeof v?.name === 'string' ? v.name.replace(/\p{Cc}/gu, ' ').trim() : ''
      if (name && typeof v?.look === 'string' && Object.hasOwn(PERSONAS, v.look)) {
        found.set(key.toLowerCase(), { look: v.look, name: clip(name, MAX_TITLE) })
      }
    }
  } catch {
    // No such file, or no JSON in it: every chat is Claude's
  }
  own = found
}

// Which costume a run wears: a savvy tier; else the look the person's file gives it;
// else a role read from the agent's name (reviewer, writer, Plan, web-fetch, ...); else
// the tier its model and effort match (Opus medium cooks, Opus high engineers, Sonnet races).
const roleOf = (type: string): string => {
  const n = String(type || '').replace(/^[^:]*:/, '').toLowerCase()
  const look = own?.get(n)?.look
  if (look && look !== 'claude') return look
  if (n === 'explore') return 'explore'
  if (/review|judge|critic/.test(n)) return 'judge'
  if (/fact.?check/.test(n)) return 'factcheck'
  if (/invoice|faktur|admin|account/.test(n)) return 'accountant'
  if (/marketing|analyst|\bads\b/.test(n)) return 'analyst'
  if (/publish|photo|video|film/.test(n)) return 'photographer'
  if (/writer|copywrit/.test(n)) return 'writer'
  if (/cave/.test(n)) return 'caveman'
  if (/^plan$|planner|architect/.test(n)) return 'architect'
  if (/fetch|courier/.test(n)) return 'courier'
  return ''
}
const tierFromModel = (model: string, effort = ''): string => {
  const m = String(model || '').toLowerCase()
  if (/fable/.test(m)) return 'fable'
  if (/haiku|sonnet/.test(m)) return 'light'
  if (/opus/.test(m)) return effort === 'xhigh' || effort === 'max' ? 'heavy' : effort === 'high' ? 'careful' : 'medium'
  return 'other'
}

const costumeOf = (a: { type: string; model?: string; effort?: string }): string => {
  const tier = tierOf(a.type)
  if (tier !== 'other') return tier
  return roleOf(a.type) || tierFromModel(a.model ?? '', a.effort)
}

// --- the main agent's avatar: one dressed crab per persona at the top of the
// pane, in a pose that follows what the main loop is doing.

export type Pose = 'think' | 'write' | 'wait' | 'delegate'

// A jacket over the lower body: lapels in a V, the shirt between
const jacket = (f: Fill, coat: string, shirt: string, lapel = coat, buttons = ''): void => {
  f(7, 16, 16, 6, coat)
  f(3, 14, 4, 4, coat)
  stamp(f, 12, 15, ['ssssss', 'lsssl.', '.lssl.', '..ll..'], { s: shirt, l: lapel })
  if (buttons) {
    f(13, 20, 1, 1, buttons)
    f(16, 20, 1, 1, buttons)
  }
}

type Persona = {
  accent: string
  // Drawn behind the body (a cape)
  back?: (f: Fill) => void
  // Head and outfit, over the body
  dress: (f: Fill) => void
  // What the claw holds while the agent works, its top left at x, y
  tool: (f: Fill, x: number, y: number) => void
}

const PERSONAS: Record<string, Persona> = {
  // Any main chat without a persona: crown, royal cape, a baton
  claude: {
    accent: '#D4A017',
    back: f => {
      f(5, 13, 20, 11, '#9E2B2B')
      f(5, 23, 20, 1, '#F2EFE6')
      for (const x of [6, 12, 18, 23]) f(x, 23, 1, 1, INK)
    },
    dress: f => {
      f(7, 15, 16, 2, '#F2EFE6')
      f(9, 15, 1, 1, INK)
      f(14, 16, 1, 1, INK)
      f(19, 15, 1, 1, INK)
      f(7, 17, 16, 5, '#7A2E8C')
      f(14, 17, 2, 5, '#D4A017')
      stamp(f, 9, 3, ['g...g..g...g', 'gg.ggggggg.g', 'gggrgggbgggg', 'gggggggggggg', 'gwgwgwgwgwgw'], { g: '#D4A017', r: '#C0392B', b: '#2E6FD8', w: '#F2EFE6' })
    },
    tool: (f, x, y) => {
      f(x, y, 1, 6, '#2B2A28')
      f(x, y - 1, 1, 1, '#F2EFE6')
    },
  },
  // Marketing
  analyst: {
    accent: '#3FB950',
    dress: f => {
      f(7, 8, 16, 3, '#2F3A33')
      f(7, 16, 16, 6, '#34403A')
      f(3, 14, 4, 4, '#34403A')
      f(7, 21, 16, 1, '#26302B')
      f(11, 16, 1, 3, '#E6E8EE')
      f(18, 16, 1, 3, '#E6E8EE')
      stamp(f, 12, 17, ['....ggg', '.....gg', '...g.g.', '..gg...', 'gg.....'], { g: '#3FB950' })
      stamp(f, 6, 6, ['...bbbbbbbbbb...', '.bb..........bb.', 'b..............b', 'b..............b'], { b: '#2B2A28' })
      f(5, 10, 3, 4, '#2B2A28')
      f(22, 10, 3, 4, '#2B2A28')
      f(6, 11, 1, 2, '#3FB950')
      f(23, 14, 1, 1, '#2B2A28')
      f(19, 15, 4, 1, '#2B2A28')
      f(18, 15, 1, 1, '#E04A3A')
    },
    tool: (f, x, y) => stamp(f, x - 1, y, ['dddddd', 'dwwwwd', 'dwwwgd', 'dwgwgd', 'dggggd', 'dddddd'], { d: '#2B2A28', w: '#EAF2EE', g: '#3FB950' }),
  },
  // Paperwork
  accountant: {
    accent: '#2E8B57',
    dress: f => {
      stamp(f, 6, 5, ['.....hhhhhhhh.....', '...hhhhhhhhhhhh...', '..hhhhhlhhhhhhhh..', '.hhhhhllhhhhhhhhh.', '.hhhhh.....hhhhhh.', 'hhh............hhh', 'hhh.............hh', 'hh..............hh', 'hh..............hh', 'hhh............hhh', '.hh............hh.'], { h: '#4A2C1E', l: '#7A4A30' })
      stamp(f, 8, 11, ['gggg......gggg', 'g..gggggggg..g', 'g..g......g..g', 'gggg......gggg'], { g: '#C9A24A' })
      f(13, 15, 4, 1, '#C25A6E')
      jacket(f, '#1E6B52', '#F6F1E7', '#15503D', '#C9A24A')
      f(7, 15, 1, 1, '#E8C35A')
      f(22, 15, 1, 1, '#E8C35A')
      f(13, 16, 4, 1, '#E8C35A')
      f(14, 17, 2, 1, '#E8C35A')
    },
    tool: (f, x, y) => stamp(f, x - 1, y, ['gggggg', 'gwwwwg', 'gwrrwg', 'gwwwwg', 'gwkkwg', 'gggggg'], { g: '#E8C35A', w: '#FFF7F7', r: '#C25A6E', k: '#9a9a96' }),
  },
  // Photos and video
  photographer: {
    accent: '#8B2E3A',
    dress: f => {
      jacket(f, '#3E5A80', '#2B2A28', '#2F4766', '#C9A24A')
      for (let i = 0; i < 7; i++) f(9 + i, 15 + i, 1, 1, '#5A3519')
      stamp(f, 15, 18, ['kkkkkk', 'kgglkk', 'kkkkkk'], { k: '#2E2C2A', g: '#8E8B86', l: '#7FB6E0' })
      f(7, 15, 16, 2, '#8B2E3A')
      f(20, 16, 2, 4, '#8B2E3A')
      f(20, 19, 2, 1, '#6A1F2A')
      stamp(f, 7, 3, ['.......pp.......', '.....pppppp.....', '...pppppppppp...', '..pppppppppppp..', '.pppppppppppppp.', 'dddddddddddddddd', 'dd.dd.dd.dd.dd.d'], { p: '#D9A532', d: '#B5861F' })
    },
    tool: (f, x, y) => stamp(f, x - 1, y, ['.kk...', 'kkkkkk', 'kglllk', 'kklllk', 'kkkkkk'], { k: '#2E2C2A', g: '#8E8B86', l: '#7FB6E0' }),
  },
  // Texts
  writer: {
    accent: '#B04A8C',
    dress: f => {
      f(7, 16, 16, 6, '#6B2A5E')
      f(6, 20, 18, 3, '#6B2A5E')
      f(3, 14, 4, 4, '#6B2A5E')
      f(9, 18, 12, 1, '#8A3A7A')
      stamp(f, 9, 15, ['w.w.w.w.w.w.', '.www.ww.www.'], { w: '#F4F3EE' })
      f(14, 17, 2, 2, '#E8C35A')
      f(14, 17, 1, 1, '#B04A8C')
      stamp(f, 3, 2, ['..................ff....', '................ffff....', '.......pppppppp.fff.....', '......pppppppppff.......', '......rrrrrrrrrr........', 'pppppppppppppppppppppp..', '.pppppppppppppppppppp...'], { p: '#3E1F38', r: '#B04A8C', f: '#E9D9F0' })
    },
    tool: (f, x, y) => stamp(f, x, y - 3, ['...f', '..ff', '.ff.', 'ff..', 'k...', 'k...'], { f: '#F4F3EE', k: '#3A3A3C' }),
  },
}

// Whose chat this is, by the folder it runs in: the innermost one the person's
// file names, or a worktree under it; anything else is Claude's
const personaOf = (root: string): Own => {
  const parts = String(root || '').toLowerCase().split(/[\\/]+/)
  return own?.get(parts.findLast(p => own?.has(p)) ?? '') ?? { look: 'claude', name: 'Claude' }
}

// The pose a tool call of the main loop puts it in
const WORK_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell', 'MultiEdit'])
const poseOfTool = (tool: string): Pose => (tool === 'Agent' || tool === 'Task' ? 'delegate' : WORK_TOOLS.has(tool) ? 'write' : 'think')

// Only a change is written, so the pane redraws seldom
async function setPose($: EngineInterface, next: Pose): Promise<void> {
  if ((await read($, mainPose)) !== next) await update($, mainPose, () => next)
}

// While subagents run, the main agent hands out tasks whatever its own loop does
const shownPose = (stored: Pose, running: number): Pose => (running > 0 && stored !== 'wait' ? 'delegate' : stored)

// What the right claw does in each pose, and what floats beside it
const POSE_DRAW: Record<Pose, (f: Fill, p: Persona) => void> = {
  think: f => {
    f(19, 16, 4, 4, CLAY)
    f(29, 9, 2, 2, '#BDBDB8', 'b1')
    f(31, 5, 3, 3, '#BDBDB8', 'b2')
    stamp(f, 30, -2, ['.wwww.', 'wwwwww', 'wkwkww', 'wwwwww', '.wwww.'], { w: '#E6E4DD', k: '#6b6a66' }, 'b3')
  },
  write: (f, p) => {
    f(23, 14, 4, 4, CLAY, 'it')
    p.tool((x, y, w, h, c) => f(x, y, w, h, c, 'it'), 27, 10)
  },
  wait: f => {
    f(23, 9, 4, 4, CLAY, 'wv')
    f(24, 13, 2, 2, CLAY, 'wv')
    stamp(f, 28, 0, ['.wwwwww.', 'wwwkkwww', 'wwwwwkww', 'wwwwkwww', 'wwwwwwww', 'wwwwkwww', '.wwwwww.', '..w.....', '.w......'], { w: '#FFF6D6', k: '#B5861F' }, 'q')
  },
  delegate: f => {
    f(23, 15, 6, 3, CLAY)
    for (const [cls, x, y] of [['e1', 31, 12], ['e2', 33, 17], ['e3', 31, 22]] as const) stamp(f, x, y, ['wwww', 'wkkw', 'wwww'], { w: '#F4F3EE', k: '#9a9a96' }, cls)
  },
}

const AVATAR_CSS = `<style>
.av g{transform-box:fill-box}
.av .la{animation:st .5s steps(1) infinite}.av .lb{animation:st .5s steps(1) infinite -.25s}
.p-write .bd,.p-delegate .bd{animation:bob .5s steps(1) infinite -.125s}
.p-think .la,.p-think .lb,.p-wait .la,.p-wait .lb{animation:none}
.p-think .b1{animation:pop 2.5s steps(1) infinite}.p-think .b2{animation:pop 2.5s steps(1) infinite .375s}.p-think .b3{animation:pop 2.5s steps(1) infinite .75s}
@keyframes pop{0%{opacity:0}10%{opacity:1}85%{opacity:1}95%{opacity:0}}
.p-write .it{animation:scribble .5s steps(1) infinite}
.p-wait .wv{transform-origin:50% 100%;animation:hail .5s steps(1) infinite}
@keyframes hail{50%{transform:rotate(-20deg)}}
.p-wait .q{animation:nod 1.25s steps(5) infinite}@keyframes nod{50%{transform:translateY(-1px)}}
.p-delegate .e1,.p-delegate .e2,.p-delegate .e3{animation:send 1.5s steps(3) infinite}
.p-delegate .e2{animation-delay:-.5s}.p-delegate .e3{animation-delay:-1s}
@keyframes send{0%{transform:translate(-4px,0);opacity:0}25%{transform:translate(-1.5px,-.75px);opacity:1;animation-timing-function:steps(9)}100%{transform:translate(6px,-3px);opacity:0}}
@media (prefers-reduced-motion: reduce){.av,.av g{animation:none!important}}
</style>`

// The avatar on a 42x34 grid (the crab at 5,4), placed at x, y and scaled;
// mirrored inside its own box in Hebrew
const AVATAR_BOX = 42
const avatar = (x: number, y: number, persona: string, pose: Pose, scale: number, mirror = false): string => {
  const p = PERSONAS[persona] ?? (PERSONAS.claude as Persona)
  const groups = new Map<string, string[]>([['bd', []]])
  const f: Fill = (cx, cy, w, h, c, cls = 'bd') => {
    if (!groups.has(cls)) groups.set(cls, [])
    groups.get(cls)?.push(`<rect x="${cx + 5}" y="${cy + 4}" width="${w}" height="${h}" fill="${c}"/>`)
  }
  p.back?.(f)
  f(7, 10, 16, 12, CLAY)
  f(3, 14, 4, 4, CLAY)
  f(9, 12, 2, 2, INK)
  f(19, 12, 2, 2, INK)
  f(7, 22, 2, 4, CLAY, 'la')
  f(17, 22, 2, 4, CLAY, 'la')
  f(11, 22, 2, 4, CLAY, 'lb')
  f(21, 22, 2, 4, CLAY, 'lb')
  p.dress(f)
  POSE_DRAW[pose](f, p)
  const group = (cls: string) => `<g class="${cls}">${(groups.get(cls) ?? []).join('')}</g>`
  const props = [...groups.keys()].filter(k => k !== 'bd' && k !== 'la' && k !== 'lb')
  const place = mirror ? `translate(${x + AVATAR_BOX * scale},${y}) scale(${-scale},${scale})` : `translate(${x},${y}) scale(${scale})`
  return `<g transform="${place}" shape-rendering="crispEdges"><g class="av p-${pose} a-${persona}"><g class="bd">${(groups.get('bd') ?? []).join('')}${props.map(group).join('')}</g>${group('la')}${group('lb')}</g></g>`
}

const AVATAR_H = 74
const AVATAR_SCALE = 2

// The pane's top row: the main agent, its name and what it is doing
const avatarSvg = (W: number, who: Own, pose: Pose): string => {
  const p = PERSONAS[who.look] ?? (PERSONAS.claude as Persona)
  const boxW = AVATAR_BOX * AVATAR_SCALE
  const textX = boxW + 10
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${AVATAR_H}" viewBox="0 0 ${W} ${AVATAR_H}">${PANE_CSS}${CRAB_CSS}${AVATAR_CSS}
${avatar(mx(W, 0, boxW), 2, who.look, pose, AVATAR_SCALE, isRtl())}
<text class="t" ${startText(W, textX, 32)} font-family="${FONT}" font-size="15" font-weight="600">${xml(fitText(who.name, 15, W - textX))}</text>
<text ${startText(W, textX, 51)} font-family="${FONT}" font-size="12"><tspan fill="${p.accent}">●</tspan><tspan class="s"> ${xml(tr().pose[pose])}</tspan></text>
</svg>`
}

const CRAB_SCALE = 1.1

// Body and props nest inside `bd` so a prop rides the bob and adds its own motion;
// legs stay outside it and step on their own. `mirror` flips the crab inside its
// own box (x .. x + CRAB_BOX * scale) so it faces left.
const crab = (x: number, y: number, costume: string, dim = false, isWalking = false, scale = CRAB_SCALE, mirror = false): string => {
  const groups = new Map<string, string[]>([['bd', []]])
  const f: Fill = (cx, cy, w, h, c, cls = 'bd') => {
    if (!groups.has(cls)) groups.set(cls, [])
    groups.get(cls)?.push(`<rect x="${cx}" y="${cy}" width="${w}" height="${h}" fill="${c}"/>`)
  }
  const draw = COSTUMES[costume] ?? ((g: Fill) => crabBody(g))
  draw(f, ROLE_ACCENT[costume] ?? colorOf(costume))
  const group = (cls: string) => `<g class="${cls}">${(groups.get(cls) ?? []).join('')}</g>`
  const props = [...groups.keys()].filter(k => k !== 'bd' && k !== 'la' && k !== 'lb')
  const body = `<g class="bd">${(groups.get('bd') ?? []).join('')}${props.map(group).join('')}</g>`
  const place = mirror ? `translate(${x + CRAB_BOX * scale},${y}) scale(${-scale},${scale})` : `translate(${x},${y}) scale(${scale})`
  return `<g transform="${place}" opacity="${dim ? 0.45 : 1}" shape-rendering="crispEdges"><g class="c-${costume}${isWalking ? ' run' : ''}">${body}${group('la')}${group('lb')}</g></g>`
}

// What a row's mark and group show: a running worker that went quiet is its own state.
const stateOf = (a: AgentRun): string => (a.unresponsive ? 'quiet' : a.status)

const statusMark = (x: number, y: number, status: string, color: string): string => {
  if (status === 'quiet') return `<circle cx="${x}" cy="${y}" r="4" fill="none" stroke="#C9A227" stroke-width="1.8" stroke-dasharray="2.4 2.4"/>`
  if (status === 'running') return `<circle class="live" cx="${x}" cy="${y}" r="3.5" fill="${color}"/>`
  if (status === 'done') return `<path d="M${x - 5} ${y}l3.5 3.5 6.5-7" fill="none" stroke="#3B9C5F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
  if (status === 'failed') return `<path d="M${x - 4} ${y - 4}l8 8M${x + 4} ${y - 4}l-8 8" stroke="#D0453F" stroke-width="1.8" stroke-linecap="round"/>`
  return `<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="#9a9a96" stroke-width="1.4"/><path d="M${x} ${y - 2.5}v2.8l1.8 1.2" fill="none" stroke="#9a9a96" stroke-width="1.4" stroke-linecap="round"/>`
}

// Panel rows are laid out left to right; in Hebrew each box mirrors across the
// row (`mx`) and text hugs the mirrored side. `words` text may hold Hebrew and
// takes `direction="rtl"` (whose `start` is the right edge); numbers stay
// left to right so "≈$0.25" keeps its order.
const mx = (W: number, x: number, w = 0): number => (isRtl() ? W - x - w : x)

// Text that starts at x: left-aligned, or right-aligned at the mirrored x.
const startText = (W: number, x: number, y: number, words = true): string =>
  !isRtl()
    ? `x="${x}" y="${y}"`
    : `x="${W - x}" y="${y}"${words ? ' direction="rtl" text-anchor="start"' : ' text-anchor="end"'}`

// Text that ends at x: right-aligned, or left-aligned at the mirrored x.
const endText = (W: number, x: number, y: number, words = false): string =>
  !isRtl() ? `x="${x}" y="${y}" text-anchor="end"` : `x="${W - x}" y="${y}"${words ? ' direction="rtl" text-anchor="end"' : ''}`

const crabWidth = (scale: number): number => Math.round(CRAB_BOX * scale * 100) / 100

// A panel crab at x in a row of width W: on the mirrored side and facing left in Hebrew.
const rowCrab = (W: number, x: number, y: number, costume: string, dim = false, isWalking = false): string =>
  crab(mx(W, x, crabWidth(CRAB_SCALE)), y, costume, dim, isWalking, CRAB_SCALE, isRtl())

const svg = (W: number, H: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${PANE_CSS}${CRAB_CSS}${body}</svg>`

// The pane's own title already says "Agents": the header names the flow, if any.
const headerSvg = (W: number, title: string, t: ReturnType<typeof totals>): string => {
  const s = tr()
  const gap = 6
  const tw = (W - gap * 2) / 3
  const top = title ? 28 : 0
  const tile = (i: number, k: string, v: string) =>
    `<rect class="tile" x="${mx(W, i * (tw + gap), tw)}" y="${top}" width="${tw}" height="40" rx="8"/>
<text class="s" ${startText(W, i * (tw + gap) + 9, top + 16)} font-family="${FONT}" font-size="11">${k}</text>
<text class="t" ${startText(W, i * (tw + gap) + 9, top + 33, false)} font-family="${FONT}" font-size="15" font-weight="600" font-variant-numeric="tabular-nums">${v}</text>`
  return svg(
    W,
    headerHeight(title),
    `${title ? `<text class="t" ${startText(W, 0, 15)} font-family="${FONT}" font-size="14" font-weight="600">${xml(fitText(title, 14, W))}</text>` : ''}
${tile(0, s.cost, '≈' + fmtCost(t.cost))}${tile(1, s.tokens, fmtTokens(t.tokens))}${tile(2, s.time, fmtTime(t.time))}`,
  )
}

const headerHeight = (title: string): number => (title ? 72 : 44)

// The task's own progress when the worker reports steps; a finished run is full.
const progressOf = (a: AgentRun): number | null => {
  if (a.status === 'done') return 1
  if (a.stepTotal) return Math.min(1, (a.stepDone ?? 0) / a.stepTotal)
  return null
}

// The reported steps; a finished run counts all of them, its last note gone,
// so the text agrees with its full bar even when the worker stopped reporting.
const stepsOf = (a: AgentRun, sep: string): string => {
  if (!a.stepTotal) return ''
  if (a.status === 'done') return `${a.stepTotal}/${a.stepTotal}`
  return `${a.stepDone ?? 0}/${a.stepTotal}${a.stepNote ? sep + a.stepNote : ''}`
}

const ctxOf = (a: AgentRun): number => (a.contextMax ? Math.min(100, Math.round((a.contextTokens / a.contextMax) * 100)) : 0)

const agentSvg = (W: number, a: AgentRun, at: number): string => {
  const s = tr()
  const tier = tierOf(a.type)
  const color = colorOf(tier)
  const ctx = ctxOf(a)
  const textW = W - 42 - 22
  const meta = [runModel(a)]
  if (a.round > 1) meta.push(`${s.round} ${a.round}`)
  if (a.status === 'failed') meta.push(s.failed)
  if (a.unresponsive) meta.push(s.quiet)
  const barW = textW
  const progress = progressOf(a)
  const stats = `${s.ctx} ${ctx}% · ${fmtTokens(a.contextTokens)}  ≈${fmtCost(a.costUsd)}  ${fmtTime(elapsed(a, at))}`
  const steps = stepsOf(a, ' · ')
  const stepsW = Math.max(0, barW - textWidth(stats, 11) - 12)
  // Without reported steps the bar falls back to the context, drawn grey.
  const fillW = Math.round(barW * (progress ?? ctx / 100))
  return svg(
    W,
    66,
    `${rowCrab(W, 0, 14, costumeOf(a), false, stateOf(a) === 'running')}
<text class="t" ${startText(W, 42, 18)} font-family="${FONT}" font-size="13" font-weight="600">${xml(fitText(a.description || a.type, 13, textW))}</text>
<text ${startText(W, 42, 34)} font-family="${FONT}" font-size="11"><tspan fill="${color}">${xml(tier === 'other' ? a.type : tierWord(tier))}</tspan><tspan class="s">  ${xml(meta.join('  ·  '))}</tspan></text>
${steps && stepsW > 30 ? `<text class="t" ${startText(W, 42, 49)} font-family="${FONT}" font-size="11" font-variant-numeric="tabular-nums">${xml(fitText(steps, 11, stepsW))}</text>` : ''}
<text class="s" ${endText(W, 42 + barW, 49, true)} font-family="${FONT}" font-size="11" font-variant-numeric="tabular-nums">${stats}</text>
<rect class="k" x="${mx(W, 42, barW)}" y="55" width="${barW}" height="4" rx="2"/><rect${progress === null ? ' class="m"' : ''} x="${mx(W, 42, fillW)}" y="55" width="${fillW}" height="4" rx="2"${progress === null ? '' : ` fill="${color}"`}/>
${statusMark(mx(W, W - 8), 16, stateOf(a), color)}
<line class="ln" x1="0" y1="65.5" x2="${W}" y2="65.5"/>`,
  )
}

const plannedSvg = (W: number, p: Planned): string => {
  const tier = p.tier in TIER_COLOR ? p.tier : 'other'
  const color = colorOf(tier)
  const textW = W - 42 - 22
  const meta = [tierModel(tier)]
  if (p.after.length) meta.push(`${tr().after} ${p.after.join(', ')}`)
  return svg(
    W,
    46,
    `${rowCrab(W, 0, 6, tier, true)}
<text class="s" ${startText(W, 42, 18)} font-family="${FONT}" font-size="13" font-weight="600">${xml(fitText(`${p.n}. ${p.title}`, 13, textW))}</text>
<text ${startText(W, 42, 34)} font-family="${FONT}" font-size="11"><tspan fill="${color}">${xml(tierWord(tier))}</tspan><tspan class="m">  ${xml(meta.filter(Boolean).join('  ·  '))}</tspan></text>
${statusMark(mx(W, W - 8), 16, 'planned', color)}
<line class="ln" x1="0" y1="45.5" x2="${W}" y2="45.5"/>`,
  )
}

const compactSvg = (W: number, list: AgentRun[], planned: Planned[], t: ReturnType<typeof totals>): string => {
  const icons = [
    ...list.filter(a => stateOf(a) === 'running').map(a => ({ k: costumeOf(a), c: colorOf(tierOf(a.type)), s: 'running', dim: false })),
    ...list.filter(a => stateOf(a) !== 'running').map(a => ({ k: costumeOf(a), c: colorOf(tierOf(a.type)), s: stateOf(a), dim: false })),
    ...planned.map(p => ({ k: p.tier in TIER_COLOR ? p.tier : 'other', c: colorOf(p.tier), s: 'planned', dim: true })),
  ]
  const fit = Math.max(1, Math.floor((W - 150) / 36))
  const shown = icons.slice(0, fit)
  const more = icons.length - shown.length
  const body = shown
    .map((ic, i) => rowCrab(W, i * 36, 0, ic.k, ic.dim, ic.s === 'running') + (ic.s === 'running' ? `<circle class="live" cx="${mx(W, i * 36 + 32)}" cy="4" r="3" fill="${ic.c}"/>` : ''))
    .join('')
  const x = shown.length * 36 + (more ? 4 : 0)
  return svg(
    W,
    32,
    `${body}${more ? `<text class="s" ${startText(W, x, 21, false)} font-family="${FONT}" font-size="12">+${more}</text>` : ''}
<text class="s" ${endText(W, W, 21)} font-family="${FONT}" font-size="12" font-variant-numeric="tabular-nums">≈${fmtCost(t.cost)} · ${fmtTokens(t.tokens)} · ${fmtTime(t.time)}</text>`,
  )
}

// --- terminal drawing: the same rows in text.

const ctxBar = (pct: number, width: number): string => {
  const filled = Math.round((width * pct) / 100)
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled))
}

const STATUS_GLYPH: Record<string, string> = { running: '●', quiet: '◌', done: '✓', failed: '✗', planned: '◷' }

// Opens the agents pane, or closes it when it is up; true when it ends up open.
async function togglePane($: EngineInterface): Promise<boolean> {
  const isOpen = (await $.ui.panes()).some(p => p.id === PANE)
  if (isOpen) {
    await $.ui.close({ id: PANE })
    return false
  }
  await openPane($)
  return true
}

// Opens the agents pane, or brings it forward from behind another tab
export async function openPane($: EngineInterface): Promise<void> {
  const at = await $.clock.now()
  await update($, now, () => at)
  await $.ui.open({ id: PANE, title: tr().pane })
}

// Flips CLI workers mode for the footer and pane buttons and /cli-workers; true when it ends up on.
export async function flipCli($: EngineInterface, selfId: string): Promise<boolean> {
  const isOn = await update($, cliMode, v => !v)
  await keepCli($, selfId, isOn)
  return isOn
}

async function keepCli($: EngineInterface, selfId: string, isOn: boolean): Promise<void> {
  if (!selfId) return
  try {
    if (isOn) await $.store.set(`${MODE_PREFIX}${selfId}`, { at: await $.clock.now() } as never)
    else await $.store.delete(`${MODE_PREFIX}${selfId}`)
  } catch {
    // The store is out of reach: the next clear may find the mode as it was before this flip
  }
}

// The mode as this session left it, put back where a clear dropped the state.
async function restoreCli($: EngineInterface, selfId: string): Promise<void> {
  let isOn = await read($, cliMode)
  try {
    if (!isOn && selfId && (await $.store.get(`${MODE_PREFIX}${selfId}`))) isOn = await update($, cliMode, () => true)
  } catch {
    // The store is out of reach: the mode is off
  }
  // Also a mode an older version turned on, which the store does not hold yet
  if (isOn) await keepCli($, selfId, true)
}

async function autoOpen($: EngineInterface, key: string): Promise<void> {
  const p = await read($, panel)
  if (p.autoOpenedFor === key) return
  await update($, panel, prev => ({ ...prev, autoOpenedFor: key }))
  void $.ui.open({ id: PANE, title: tr().pane })
}

// What the Agents row counts now, null when it is not drawn, and the runs: for the display
export async function agentsNow($: EngineInterface): Promise<{ row: Row | null; runs: AgentRun[] }> {
  const [runs, reported, hidden] = await Promise.all([read($, agents), read($, flow), read($, dismissed)])
  return { row: rowOf(reported, runs, hidden), runs }
}

// This session's id
export let selfId = ''

export const register: Register = (on, options) => {
  // For a CLI worker, its key in the store ('' when it is none) and whether it shows
  // a row yet (it has a task title, or has reported a step).
  // The store's key of this chat's `root/` record; '' before its first /clear
  let rootKey = ''
  let cliTask = ''
  const w: CliWorker = { key: '', isOn: false, rec: cliBlank(0) }
  // A linked session was asked for its steps, as a subagent's brief does
  let isBriefed = false
  let isInteractive = true
  let ticks = 0
  let cliSeen = false
  // A listing still pending is not asked for again: the number of the one awaited
  // (0 when none) and the tick it was asked on
  let listings = 0
  let awaited = 0
  let awaitedSince = 0
  // What the last /clear took from the state: the runs then at work, the linked sessions'
  // last rows, and the open list, which waits here for Cache Keeper's handoff until the
  // fresh chat's first turn
  const keptRuns = new Map<string, AgentRun>()
  let keptLinked: AgentRun[] = []
  let keptList: Flow | null = null
  // From the old session's end to the new one's start
  let isClearing = false

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    lang = await detectLang($, options.language)
    await $.tool.register({
      name: 'progress',
      description:
        'Name the planned worker tasks for the progress bar above the prompt and the agents panel. ' +
        'Call it once, before the first subagent starts, with `title` and `tasks`; send `tasks` again under the same `title` when the plan changes. ' +
        'The bar counts ended runs itself, so send no counts and no closing call. ' +
        'For the main session only: a call from a subagent is ignored (workers report with `step`).',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short name of the overall task, a few words.' },
          // Old callers still send these: the 1.10.0 definitions, so a client takes their call as before
          total: { type: 'integer', minimum: 0, description: 'Legacy: accepted and ignored.' },
          done: { type: 'integer', minimum: 0, description: 'Legacy: accepted and ignored.' },
          phase: { type: 'string', enum: ['plan', 'design', 'delegate', 'review', 'close'], description: 'Legacy: accepted and ignored.' },
          finished: { type: 'boolean', description: 'Legacy, no longer needed: still accepted, true still marks the list to end with the turn.' },
          tasks: {
            type: 'array',
            description:
              'The planned worker tasks in order, numbered from 1. Each title must equal the Agent tool `description` the task will be delegated with, so the panel can match runs to tasks.',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'A few words; reused verbatim as the Agent description.' },
                tier: { type: 'string', enum: [...TIERS] },
                after: { type: 'array', items: { type: 'integer' }, description: 'Numbers of the tasks this one waits for.' },
              },
              required: ['title', 'tier'],
            },
          },
        },
      },
    })
    await $.tool.register({
      name: 'step',
      description:
        'For savvy-flow workers: report progress on your own task to the agents panel. ' +
        'Right after reading the brief, call it with `total` (your plan in 3-8 steps) and `done: 0`; ' +
        'call it again as each step finishes. Cheap and silent: it only draws a bar.',
      inputSchema: {
        type: 'object',
        properties: {
          done: { type: 'integer', minimum: 0, description: 'Steps finished so far.' },
          total: { type: 'integer', minimum: 1, description: 'Steps planned; may change if the plan changes.' },
          note: { type: 'string', description: 'The step in progress, a few words.' },
          task: {
            type: 'string',
            description: 'Only for a worker started as a separate `claude` process: the task title the orchestrator gave it, verbatim.',
          },
        },
        required: ['done'],
      },
      // In every agent's tool list, not behind ToolSearch: workers do not go looking for it.
      isDeferred: false,
    })
    await $.command.register({
      name: 'agents-info',
      description: 'Show or hide the panel of subagents: running, finished and planned, with model, context, cost and time',
    })
    await $.command.register({
      name: 'cli-workers',
      description: 'Turn CLI workers mode on or off: while on, each prompt you type asks Claude to start suitable subagent tasks as CLI Code Mode workers',
    })

    await healStore($)
    await startDisplay($)
    try {
      isInteractive = e.isInteractive
      selfId = await $.session.id()
      const parent = await $.env.get('SAVVY_PROGRESS_PARENT')
      // This session after a /clear: it goes on under its old id, in a new process too, where the variable is gone
      const root = (await $.store.get(`${ROOT_PREFIX}${selfId}`)) as { id?: unknown } | undefined
      if (typeof root?.id === 'string' && root.id && (!parent || root.id === parent)) selfId = root.id
      // A worker keeps the variable: what it starts in turn reports to the same parent.
      w.key = parent && parent !== selfId ? `${CLI_PREFIX}${parent}/${selfId}` : ''
      if (!w.key) await $.env.set('SAVVY_PROGRESS_PARENT', selfId)
      if (w.key) {
        cliTask = (await $.env.get('SAVVY_PROGRESS_TASK'))?.trim() ?? ''
        // Its own children are not this task
        await $.env.set('SAVVY_PROGRESS_TASK', undefined)
        // After a reload the record so far is in the store
        // shortcut: not once the chat has read a turn's end: reloaded between turns, a worker in a terminal reads ended until its next `step`, counts from zero and has no title but that step's `task`; keep the record in `$.state` if that bites
        const stored = (await $.store.get(w.key)) as CliRecord | undefined
        w.rec = stored ?? cliBlank(await $.clock.now())
        w.isOn = w.isOn || !!cliTask || stored !== undefined
        const model = await $.session.model()
        await cliSet($, w, r => ({ ...r, title: r.title || cliTask || 'CLI worker', model: r.model || model }))
      } else {
        // Its 30 days begin again, or the cleanup below drops it while this chat goes by it
        if (root?.id === selfId) {
          rootKey = `${ROOT_PREFIX}${await $.session.id()}`
          await $.store.set(rootKey, { id: selfId, at: await $.clock.now() } as never)
        }
        await cliCollect($)
        await takeLink($, w, selfId, true)
      }
    } catch {
      // No id or env here: CLI workers go unseen, the rest works as before
    }

    // Ticks the running agents' clocks; quiet when nothing runs.
    $.clock.every(1000, () => {
      void (async () => {
        ticks++
        // A worker beats; a parent reads each second while it has workers, else every fifth
        if (w.isOn && w.rec.status === 'running' && ticks % (CLI_BEAT_MS / 1000) === 0) await cliSet($, w, r => r)
        // The app may tell the chat of a session only once that one is at work
        if (ticks % 5 === 0) await takeLink($, w, selfId)
        if (cliSeen || ticks % 5 === 0) cliSeen = await readWorkers($, w, selfId, () => isClearing)
        if (awaited && ticks - awaitedSince >= LIST_GIVE_UP_TICKS) awaited = 0
        const list = await read($, agents)
        if (!list.some(a => a.status === 'running')) return
        if (!awaited && ticks % END_POLL_TICKS === 0 && list.some(a => a.status === 'running' && a.agentId)) {
          const mine = (awaited = ++listings)
          awaitedSince = ticks
          try {
            await endListed($, list, () => awaited === mine)
          } finally {
            if (awaited === mine) awaited = 0
          }
        }
        const at = await $.clock.now()
        await update($, now, () => at)
      })()
    })
    await restoreCli($, selfId)
    // An older version may have left its status line lit
    await $.ui.status(undefined)
    return started
  })

  on('command.run', { command: 'agents-info' }, async ($, e) => {
    // `/agents-info open` opens the panel without toggling it.
    if ((e.args ?? '').trim() === 'open') {
      await openPane($)
      return { text: tr().opened }
    }
    const isOpen = await togglePane($)
    return { text: isOpen ? tr().opened : tr().closed }
  })

  on('command.run', { command: 'cli-workers' }, async $ => {
    await $.ui.toast((await flipCli($, selfId)) ? tr().cli.on : tr().cli.off)
    return {}
  })

  // Cache Keeper's handoff goes on with the work of the cleared chat, so its open list comes
  // back once that prompt is in, unless nothing of it is left. The prompts it held during the
  // clear come from it too: the text tells them apart.
  // Only the user's own prompt (typed here or through Remote Control) in a session that is no worker gets the CLI brief
  on('prompt.submit', async ($, e, next) => {
    const isHandoff = e.origin.kind === 'plugin' && /^cache-keeper(?:@|$)/.test(e.origin.name) && e.text.startsWith(HANDOFF_LEAD)
    await takeLink($, w, selfId)
    await leaveLinks($, w, CLICKED, e.text, selfId)
    const isAsked = selfId && isChat(w) && (e.origin.kind === 'composer' || e.origin.kind === 'bridge') && !e.isMeta && !e.command && (await read($, cliMode))
    let brief = isAsked ? CLI_BRIEF.replace('<PARENT ID>', () => selfId) : ''
    let list = isHandoff ? keptList : null
    if (list) {
      // A CLI worker that reported just now has started its task
      await readWorkers($, w, selfId)
      const { runs } = countedRuns(list, await read($, agents))
      const left = plannedOf(list, runs)
      if (left.length) brief = listBrief(list.title, left)
      else if (!runs.length) list = null
    }
    const isUnbriefed = w.rec.isLinked && !isBriefed && !e.isMeta && !e.command
    if (isUnbriefed) isBriefed = true
    const notes = [brief, isUnbriefed && !e.text.includes(STEP_TOOL) ? STEP_BRIEF.trim() : ''].filter(Boolean)
    const entered = await next(notes.length ? { ...e, context: [...(e.context ?? []), ...notes] } : e)
    if (list && entered.drop === undefined) await update($, flow, () => list)
    return entered
  })

  on('tool.call', { tool: TOOL }, async ($, e) => {
    // The flow is the main session's: a call from a worker's loop carries its agentId
    // and changes nothing, or any subagent could rename, finish or reset the flow.
    if (e.agentId) return { result: 'ignored: only the main session reports the flow' }
    const input = e as unknown as ProgressInput
    // `finished` changes nothing the row shows: it marks an open list to end at the next
    // main turn end, and whatever else the call carries is left alone
    if (input.finished === true) {
      await update($, flow, f => f && { ...f, isFinished: true })
      return { result: 'ok' }
    }
    // A worker that ended just now, not read yet, ended before this list
    if (input.tasks?.length) await readWorkers($, w, selfId)
    const list = await read($, agents)
    const from = await read($, flow)
    const isTitled = input.title !== undefined && isNewFlow(from, input, list)
    const at = isTitled ? await $.clock.now() : undefined
    const next = await update($, flow, p => {
      const merged = merge(p, input, list)
      return at === undefined ? merged : { ...merged, began: at }
    })
    if (input.tasks?.length) {
      // A titled flow's list starts the panel clean, its title sent first or with it: what
      // had ended when the flow began goes, runs at work or ended since stay, and so does
      // a linked session's last row, as past.
      const began = isTitled || !from?.skip ? next?.began : undefined
      if (began !== undefined)
        await update($, agents, l =>
          l.flatMap(a => {
            if (a.status === 'running' || (a.endedAt ?? 0) > began) return a
            return isLastOfHost(l, a) ? { ...a, isPast: true } : []
          }),
        )
      if (next) await autoOpen($, next.title)
    }
    return { result: 'ok' }
  })

  on('tool.call', { tool: START_SESSION }, async ($, e, next) => {
    const ran = await next(e)
    // Another machine's sessions have a store of their own
    if (e.target !== 'cloud' && e.target !== 'ssh') await leaveLinks($, w, STARTED, ran.text ?? '', selfId)
    return ran
  })

  // A worker's own progress: the call runs in the worker's loop, so agentId names it.
  on('tool.call', { tool: STEP_TOOL }, async ($, e) => {
    const input = e as unknown as { done?: number; total?: number; note?: string }
    const agentId = e.agentId
    if (!agentId) await takeLink($, w, selfId)
    if (!agentId && w.key) {
      // A CLI worker: its report goes to the parent through the store
      const task = (e as unknown as { task?: string }).task?.trim()
      const model = await $.session.model()
      w.isOn = true
      await cliSet($, w, r => {
        const total = stepCount(input.total, r.stepTotal)
        const done = stepCount(input.done, r.stepDone)
        return {
          ...r,
          title: (task || r.title || cliTask || 'CLI worker').slice(0, MAX_TITLE),
          model: r.model || model,
          stepTotal: total,
          stepDone: total ? Math.min(total, done) : done,
          stepNote: input.note?.trim() || undefined,
        }
      })
      return { result: 'ok' }
    }
    if (!agentId) return { result: 'ignored: only subagents report steps' }
    let matched = false
    await update($, agents, list =>
      list.map(a => {
        if (a.agentId !== agentId) return a
        matched = true
        const total = stepCount(input.total, a.stepTotal)
        const done = stepCount(input.done, a.stepDone)
        return { ...a, stepTotal: total, stepDone: total ? Math.min(total, done) : done, stepNote: input.note?.trim() || undefined }
      }),
    )
    return { result: matched ? 'ok' : `ignored: no panel row for agent ${agentId}` }
  })

  // The main loop's pose: a model turn thinks, a tool that changes something
  // works, launching a subagent hands out tasks, the end of a turn waits for
  // the person. A prompt alone moves nothing: one dropped before its turn
  // would leave the avatar thinking while idle.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      // A fresh chat that starts with no handoff is on another topic
      keptList = null
      await turnDisplay($)
      await setPose($, 'think')
      if (isChat(w) || isInteractive) {
        const at = await $.clock.now()
        await cliSet($, w, r => ({ ...r, status: 'running', startedAt: r.startedAt || at, endedAt: undefined }))
      }
    }
    return next(e)
  })
  on('tool.call', async ($, e, next) => {
    if (e.agentId === undefined) await setPose($, poseOfTool(String(e.tool)))
    return next(e)
  })

  // A reported list is not carried over a /clear: the row is then the runs still at work.
  // An open one is kept aside for a handoff, with the titles its runs had started.
  on('session.end', async ($, e, next) => {
    // A linked session goes on under a new id after a clear; between turns its end, or that of a worker in a terminal, is told already
    if (w.isOn && (w.rec.isLinked || isInteractive ? w.rec.status === 'running' : e.reason !== 'clear')) {
      try {
        const at = await $.clock.now()
        await cliSet($, w, r => (r.status === 'running' ? { ...r, status: 'done', endedAt: at } : r))
      } catch {
        // The end's short bound ran out: the parent closes the row when it goes stale
      }
    }
    if (e.reason === 'clear') {
      isClearing = true
      keptRuns.clear()
      keptLinked = []
      keptList = null
      try {
        const runs = await read($, agents)
        const f = await read($, flow)
        for (const a of runs) if (a.status === 'running' && a.agentId) keptRuns.set(a.agentId, a)
        // One at work comes back from the store
        keptLinked = runs.filter(a => a.status !== 'running' && isLastOfHost(runs, a)).map(a => ({ ...a, isPast: true }))
        if (f?.skip && !f.isFinished) keptList = { ...f, started: [...(f.started ?? []), ...countedRuns(f, runs).runs.map(a => a.description)] }
        await update($, flow, () => null)
      } catch {
        // The end's short bound ran out: the engine's own clear takes the state
      }
    }
    await endDisplay($, e.reason)
    return next(e)
  })

  // /clear starts a new session in the same process: the runs are gone, the agents
  // are not, and no `session.start` fires. The ones still at work get their run back at
  // once, not at their next model request. One with no run before the clear gets a new
  // one, and its model shows with that request.
  on('classic.SessionStart', { source: ['clear'] }, async ($, e, next) => {
    isClearing = false
    // Each linked session's last row comes back, unless a newer one was read meanwhile
    await update($, agents, list => {
      const past = keptLinked.filter(a => isLastOfHost(list, a))
      return [...past, ...list.filter(b => !past.some(a => a.host === b.host))]
    })
    // The next clear's end may run out of time before it gets here
    keptLinked = []
    // The id stays the old one (workers report to it); a reload must know it is ours
    if (isChat(w) && selfId) {
      Object.assign(w, { key: '', isOn: false, rec: cliBlank(0) })
      isBriefed = false
      try {
        const key = `${ROOT_PREFIX}${await $.session.id()}`
        await $.store.set(key, { id: selfId, at: await $.clock.now() } as never)
        const old = rootKey
        rootKey = key
        if (old && old !== key) await $.store.delete(old)
      } catch {
        // With no new record, a reload after this clear takes the session for a worker; an old one left goes after its 30 days
      }
      await takeLink($, w, selfId, true)
    }

    // A teammate in a pane of its own runs no loop here, and a dead pane leaves it
    // "running": it waits for an event of its own.
    for (const info of await listedAgents($)) {
      if (ENGINE_END[info.status]) keptRuns.delete(info.id)
      if (!info.teammateId && (info.status === 'running' || info.status === 'waiting' || info.status === 'pending')) await addUnseen($, info, '', keptRuns)
    }
    await restoreCli($, selfId)
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    // A resumed run's prompt is not the engine's to change, and a workflow's
    // agents answer to their script: both keep their prompt as it is
    const isUnbriefed = !e.resume && !e.workflow && !e.prompt.includes(STEP_TOOL)
    const started = await next(isUnbriefed ? { ...e, prompt: e.prompt + STEP_BRIEF } : e)
    if (started.deny !== undefined) return started

    const at = await $.clock.now()
    await update($, agents, list => {
      const round = roundOf(list, e.description)
      const run: AgentRun = {
        id: started.agentId ?? e.tool_use_id,
        agentId: started.agentId,
        type: e.subagentType,
        description: e.description,
        model: started.model,
        status: 'running',
        startedAt: at,
        contextTokens: 0,
        contextMax: windowOf(started.model),
        tokens: 0,
        costUsd: 0,
        steps: 0,
        round,
      }
      return [...list.filter(a => a.id !== run.id), run].slice(-200)
    })
    await update($, now, () => at)
    if (e.subagentType.startsWith('savvy-')) {
      const f = await read($, flow)
      await autoOpen($, f && !isOver(f) ? f.title : 'savvy-flow')
    } else if (options.autoOpen === 'any') {
      await autoOpen($, 'any-agent')
    }
    return started
  })

  // Each model request: the main loop's thinks again; a subagent's brings its
  // live context, tokens and cost.
  on('turn.step', async function* ($, e, next) {
    // Back to thinking once a tool's result goes to the model
    if (e.agentId === undefined) await setPose($, 'think')
    const result = yield* next(e)
    const agentId = e.agentId
    const usage = result.usage
    // A worker counts from its first request, whether it shows yet or not
    if (!agentId && usage) {
      const model = usage.model || e.model
      await cliSet($, w, r => ({
        ...r,
        model,
        contextTokens: (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.output_tokens || 0),
        tokens: r.tokens + (usage.input_tokens || 0) + (usage.output_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0),
        costUsd: r.costUsd + costOf(model, usage, true),
        steps: r.steps + 1,
      }))
    }
    if (!agentId || !usage) return result

    const model = usage.model || e.model
    await foundRun($, agentId, model, keptRuns)
    await update($, agents, list =>
      resumedLast(list, agentId).map((a): AgentRun =>
        a.agentId !== agentId
          ? a
          : {
              ...a,
              model,
              effort: typeof e.effort === 'string' ? e.effort : a.effort,
              status: 'running',
              endedAt: undefined,
              contextTokens:
                (usage.input_tokens || 0) +
                (usage.cache_read_input_tokens || 0) +
                (usage.cache_creation_input_tokens || 0) +
                (usage.output_tokens || 0),
              contextMax: windowOf(model),
              tokens:
                a.tokens +
                (usage.input_tokens || 0) +
                (usage.output_tokens || 0) +
                (usage.cache_read_input_tokens || 0) +
                (usage.cache_creation_input_tokens || 0),
              costUsd: a.costUsd + costOf(model, usage, true),
              steps: a.steps + 1,
            },
      ),
    )
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const agentId = e.agentId
    if (!agentId) {
      await setPose($, 'wait')
      // Nobody will start the waiting tasks now: with no run active the list ends. A
      // worker just started and not read yet is active; an unresponsive one is too. A
      // list with no counted run waits (this may be the plan's approval), unless `finished`.
      await readWorkers($, w, selfId)
      const runs = await read($, agents)
      if (!runs.some(a => a.status === 'running'))
        await update($, flow, f => {
          if (!f?.skip || f.ran) return f
          const ran = countedRuns(f, runs).runs.map(a => a.id)
          return ran.length || f.isFinished ? { ...f, isFinished: true, ran } : f
        })
    }
    // A `claude -p` worker's one turn is its work: done here, as its exit may cut session.end short.
    // So is each turn of a linked session or of a worker in a terminal, until the next one starts.
    if (!agentId && (isChat(w) || w.isOn)) {
      const at = await $.clock.now()
      await cliSet($, w, r => ({ ...r, status: e.reason === 'answer' ? 'done' : 'failed', endedAt: at }))
    }
    if (agentId) {
      // A late end of a run the list cleared from the panel does not bring it back as a new one
      const isCleared = (await read($, flow))?.skip?.some(k => k.startsWith(`${agentId}@`))
      if (!isCleared) await foundRun($, agentId, e.usage?.model || '', keptRuns)
      await endRun($, agentId, e.reason === 'answer' ? 'done' : 'failed', await $.clock.now(), e.usage)
    }
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const s = tr()
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const list = await read($, agents)
    const f = await read($, flow)
    const p: Panel = await read($, panel)
    const at = Math.max(await read($, now), ...list.map(a => a.startedAt), 0)

    const running = list.filter(a => stateOf(a) === 'running').reverse()
    const quiet = list.filter(a => a.unresponsive).reverse()
    const finished = list.filter(a => a.status !== 'running').reverse()
    const planned = plannedOf(f, countedRuns(f, list).runs)
    const t = totals(list.filter(a => !a.isPast), at)
    // The pane's title says "Agents"; inside, only the flow's own name.
    const title = f && !isOver(f) ? f.title : ''

    const toggleCompact = (
      <Button
        key="compact"
        label={p.isCompact ? s.expand : s.collapse}
        plain
        onPress={() => update($, panel, prev => ({ ...prev, isCompact: !prev.isCompact }))}
      />
    )
    const isCli = await read($, cliMode)
    // One row, so the desktop grid's row count stays as it was
    const controls = (
      <Box key="controls" flexDirection="row" gap={1}>
        {toggleCompact}
        <Button key="cli" label={isCli ? s.cli.on : s.cli.off} plain dimColor={!isCli} onPress={() => flipCli($, selfId)}>
          <Text color={isCli ? BADGE_ON : undefined} bold={isCli} dimColor={!isCli}>
            {'>_'}
          </Text>
        </Button>
      </Box>
    )
    const toggleDone = (
      <Button
        key="done"
        label={`${p.isDoneCollapsed ? (isRtl() ? '◂' : '▸') : '▾'} ${s.finished} · ${finished.length}`}
        plain
        onPress={() => update($, panel, prev => ({ ...prev, isDoneCollapsed: !prev.isDoneCollapsed }))}
      />
    )
    // A CLI worker's row opens its transcript in the cli-agents mod's pane
    const transcript = (a: AgentRun) =>
      a.id.startsWith('cli:') ? (
        <Button
          key={`transcript-${a.id}`}
          label={`${s.transcript} ›`}
          plain
          onPress={() => update($, cliView, () => ({ id: a.id.slice(4), at }))}
        />
      ) : null
    const cliRows = (rows: AgentRun[]) => rows.filter(a => a.id.startsWith('cli:')).length
    const isEmpty = list.length === 0 && planned.length === 0
    const summary = `≈${fmtCost(t.cost)}, ${fmtTokens(t.tokens)} ${s.tokensWord}, ${fmtTime(t.time)}`

    if (e.surface === 'desktop' && 'Svg' in ui) {
      await loadOwn($)
      const { Svg } = ui
      const W = Math.max(240, Math.min(900, (e.props.bodyColumns || 40) * 8 - 8))
      const section = (key: string, text: string) => (
        <Text key={key} dimColor>
          {text}
        </Text>
      )

      // In Hebrew the column hugs the right edge: section heads and buttons right-aligned.
      const align = isRtl() ? 'flex-end' : undefined
      if (p.isCompact) {
        return (
          <Box flexDirection="column" gap={1} alignItems={align}>
            <Svg source={compactSvg(W, list, planned, t)} alt={`${list.length} ${s.agentsCount}, ${summary}`} width={W} height={32} />
            {controls}
          </Box>
        )
      }
      // The main agent's avatar: whose chat this is and what it is doing
      const who = personaOf(await $.session.root().catch(() => ''))
      const bossPose = shownPose(await read($, mainPose), running.length)
      const boss = `${who.name}: ${s.pose[bossPose]}`
      const shownDone = p.isDoneCollapsed ? 0 : finished.length
      const lines = 1 + (isEmpty ? 1 : 0) + (running.length > 0 ? 1 : 0) + (quiet.length > 0 ? 1 : 0) + (finished.length > 0 ? 1 : 0) + (planned.length > 0 ? 1 : 0)
      const buttons = cliRows(running) + cliRows(quiet) + (p.isDoneCollapsed ? 0 : cliRows(finished))
      const gridH = AVATAR_H + headerHeight(title) + (lines + buttons) * LINE_H + (running.length + quiet.length + shownDone) * 66 + planned.length * 46
      return (
        <Box flexDirection="column">
          {/* The grid sizes the pane; the content is placed over it, as an
              absolute Box paints over the siblings before it. */}
          {gridTiles(gridH).map((tileH, i) => (
            <Svg key={`grid-${i}`} source={gridSvg(W, tileH)} alt="dotted grid" width={W} height={tileH} />
          ))}
          <Box flexDirection="column" position="absolute" top={0} left={0} right={0} alignItems={align}>
            <Svg key="boss" source={avatarSvg(W, who, bossPose)} alt={boss} width={W} height={AVATAR_H} />
            <Svg source={headerSvg(W, title, t)} alt={title ? `${title}: ${summary}` : summary} width={W} height={headerHeight(title)} />
            {controls}
            {isEmpty && <Text dimColor>{s.empty}</Text>}
            {running.length > 0 && section('h-run', `${s.running} · ${running.length}`)}
            {running.flatMap(a => [
              <Svg key={a.id} source={agentSvg(W, a, at)} alt={`${a.description}: ${modelName(a.model)}, ${s.isRunning}`} width={W} height={66} />,
              transcript(a),
            ])}
            {quiet.length > 0 && section('h-quiet', `${s.quiet} · ${quiet.length}`)}
            {quiet.flatMap(a => [
              <Svg key={a.id} source={agentSvg(W, a, at)} alt={`${a.description}: ${modelName(a.model)}, ${s.quiet}`} width={W} height={66} />,
              transcript(a),
            ])}
            {finished.length > 0 && toggleDone}
            {!p.isDoneCollapsed &&
              finished.flatMap(a => [
                <Svg key={a.id} source={agentSvg(W, a, at)} alt={`${a.description}: ${modelName(a.model)}, ${s.isFinished}`} width={W} height={66} />,
                transcript(a),
              ])}
            {planned.length > 0 && section('h-plan', `${s.planned} · ${planned.length}`)}
            {planned.map(pl => (
              <Svg key={`plan-${pl.n}`} source={plannedSvg(W, pl)} alt={`${pl.n}. ${pl.title}: ${s.isPlanned}`} width={W} height={46} />
            ))}
          </Box>
        </Box>
      )
    }

    // Terminal: the same content in text rows.
    const cols = Math.max(24, e.props.bodyColumns || 40)
    const barW = Math.max(6, Math.min(20, cols - 34))
    const row = (a: AgentRun) => {
      const tier = tierOf(a.type)
      const color = colorOf(tier)
      const ctx = ctxOf(a)
      const progress = progressOf(a)
      const model = runModel(a)
      const steps = a.stepTotal ? `${stepsOf(a, ' ')} · ` : ''
      return (
        <Box key={a.id} flexDirection="column" marginBottom={1}>
          <Box flexDirection="row" gap={1}>
            <Text color={color}>▣</Text>
            <Text bold wrap="truncate-end">
              {a.description || a.type}
            </Text>
            <Text color={a.status === 'failed' ? 'red' : a.status === 'done' ? 'green' : a.unresponsive ? 'yellow' : color}>{STATUS_GLYPH[stateOf(a)]}</Text>
          </Box>
          <Text dimColor wrap="truncate-end">
            {'  '}
            {tier === 'other' ? a.type : tierWord(tier)} · {model}
            {a.round > 1 ? ` · ${s.round} ${a.round}` : ''}
          </Text>
          <Text wrap="truncate-end">
            {'  '}
            {progress === null ? <Text dimColor>{ctxBar(ctx, barW)}</Text> : <Text color={color}>{ctxBar(progress * 100, barW)}</Text>}
            <Text dimColor>
              {' '}
              {steps}{s.ctx} {ctx}% · {fmtTokens(a.contextTokens)} ≈{fmtCost(a.costUsd)} {fmtTime(elapsed(a, at))}
            </Text>
          </Text>
          {transcript(a)}
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" justifyContent="space-between">
          <Text bold wrap="truncate-end">
            {title}
          </Text>
          {controls}
        </Box>
        <Text dimColor>
          ≈{fmtCost(t.cost)} · {fmtTokens(t.tokens)} {s.tokensWord} · {fmtTime(t.time)}
        </Text>
        {p.isCompact ? (
          <Text wrap="truncate-end">
            {[...running, ...quiet, ...finished].map(a => (
              <Text key={a.id} color={colorOf(tierOf(a.type))}>
                {STATUS_GLYPH[stateOf(a)]}{' '}
              </Text>
            ))}
            {planned.map(pl => (
              <Text key={`plan-${pl.n}`} dimColor>
                ◷{' '}
              </Text>
            ))}
          </Text>
        ) : (
          <Box flexDirection="column" marginTop={1}>
            {isEmpty && <Text dimColor>{s.empty}</Text>}
            {running.length > 0 && <Text dimColor>{s.running} · {running.length}</Text>}
            {running.map(row)}
            {quiet.length > 0 && <Text dimColor>{s.quiet} · {quiet.length}</Text>}
            {quiet.map(row)}
            {finished.length > 0 && toggleDone}
            {!p.isDoneCollapsed && finished.map(row)}
            {planned.length > 0 && <Text dimColor>{s.planned} · {planned.length}</Text>}
            {planned.map(pl => {
              const tier = pl.tier in TIER_COLOR ? pl.tier : 'other'
              return (
                <Box key={`plan-${pl.n}`} flexDirection="column" marginBottom={1}>
                  <Text dimColor wrap="truncate-end">
                    <Text color={colorOf(tier)}>▢</Text> {pl.n}. {pl.title} ◷
                  </Text>
                  <Text dimColor wrap="truncate-end">
                    {'  '}
                    {tierWord(tier)} · {tierModel(tier)}
                    {pl.after.length ? ` · ${s.after} ${pl.after.join(', ')}` : ''}
                  </Text>
                </Box>
              )
            })}
          </Box>
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const [drawn, isOn] = await Promise.all([next(e), read($, cliMode)])
    return (
      <Box key="footer" gap={1}>
        {footerRow(
          drawn,
          <Button key="cli" label={isOn ? tr().cli.on : tr().cli.off} dimColor={!isOn} onPress={() => flipCli($, selfId)}>
            <Text color={isOn ? BADGE_ON : undefined} bold={isOn} dimColor={!isOn}>
              {'>_'}
            </Text>
          </Button>,
        )}
      </Box>
    )
  })

  // The Agents row hangs under Plan Keeper's Tasks row, whatever order the mods load in
  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) => {
    const rank = (plugin: string) => {
      const i = BAND_ORDER.indexOf(plugin.split('@')[0] ?? '')
      return i < 0 ? BAND_ORDER.length : i
    }
    return next({ ...e, props: { ...e.props, rows: [...e.props.rows].sort((a, b) => rank(a.plugin) - rank(b.plugin)) } })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const [list, reported, hidden] = await Promise.all([read($, agents), read($, flow), read($, dismissed)])
    const r = rowOf(reported, list, hidden)
    if (r === null || e.props.hasSurvey) return next(e)
    // Draw this row with the other mods' bands beneath it. Claude Code's own placeholder ({ type: 'engine' }) is
    // never nested: the desktop drops a band that nests it. Same rule in cache-keeper, plan-keeper,
    // prompt-translate and savvy-progress: change all four.
    const drawn = await Promise.resolve(next(e)).catch(() => null)
    const below = drawn && typeof drawn === 'object' && (drawn as { type?: string }).type !== 'engine' ? drawn : null

    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const isWorking = list.some(a => a.status === 'running')
    const isNested = await hasPlanRow($)
    const note = noteOf(r)
    const dismiss = (
      <Button
        key="savvy-dismiss"
        label="✕"
        plain
        role="dismiss"
        onPress={async () => {
          await update($, flow, () => null)
          // Read at the press: a wave may have begun since this row was drawn
          const runs = await read($, agents)
          await update($, dismissed, () => waveOf(runs)[0]?.id ?? '')
        }}
      />
    )

    // The terminal's element table is completed with an `Svg` that draws nothing: test the surface too.
    if (e.surface !== 'terminal' && 'Svg' in ui) {
      const { Svg } = ui
      // About 8 CSS px per reported column; the rest is the dismiss and its gap.
      // No floor above the slot: a row wider than it would wrap.
      const width = Math.max(180, Math.min(1600, (e.props.bodyColumns || 100) * 8 - 64))
      const alt = [`${tr().pane}: ${countOf(r)}`, percentOf(r), ...(note.text ? [note.text] : [])].join(', ')
      return (
        <Box flexDirection="column">
          <Box flexDirection={isRtl() ? 'row-reverse' : 'row'} alignItems="center" gap={1}>
            <Svg source={rowSvg(r, width, isWorking, isNested)} alt={alt} width={width} height={H} />
            {dismiss}
          </Box>
          {below}
        </Box>
      )
    }

    const cols = e.props.bodyColumns
    const titleW = tr().pane.length + 4
    const width = Math.max(6, Math.min(40, cols - titleW - 32 - note.text.length))
    const bar = barText(r, width)
    // A run's name is cut to what the row leaves beside the words after it: the other
    // texts, the two one-cell marks, six gaps and the note's own "· "
    const used = titleW + bar.reduce((n, p) => n + p.text.length, bar.length - 1) + countOf(r).length + percentOf(r).length + 2 + 12 + 2
    const noteText = note.name ? clip(note.name, cols - used - note.tail.length) + note.tail : note.text
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" gap={2}>
          <Box width={titleW} flexShrink={0}>
            <Text color={ACCENT}>{isNested ? '↳ ' : '● '}</Text>
            <Text wrap="truncate-end">{tr().pane}</Text>
          </Box>
          <Box key="bar" flexDirection="row" flexShrink={0} gap={1}>
            {bar.map((p, i) => (
              <Text key={`bar-${i}`} color={p.color}>
                {p.text}
              </Text>
            ))}
          </Box>
          <Text bold>{countOf(r)}</Text>
          {note.text ? (
            <Text color={note.isWarn ? 'yellow' : undefined} dimColor={!note.isWarn} wrap="truncate-end">
              · {noteText}
            </Text>
          ) : null}
          <Text dimColor>{percentOf(r)}</Text>
          <Text color={CLAY}>▣</Text>
          {dismiss}
        </Box>
        {below}
      </Box>
    )
  })

  registerDisplay(on)
}

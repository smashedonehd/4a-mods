import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// How the row looks: `Agents`, a segment per agent up to three, the count in a
// pill, one text at the right, and the mark that says what stands above it.

const PLUGIN = 'savvy-progress'
const PROGRESS = 'mcp__savvy-progress__progress'
const STEP = 'mcp__savvy-progress__step'
const band = { hasSurvey: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {}, isCollapsed: false }

function session(on: On) {
  const clock = { now: Date.parse('2026-12-19T10:00:00Z') }
  on('clock.now', () => ({ value: clock.now }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.render', () => ({ type: 'Box', props: {}, children: [] }) as never)
  on('agent.spawn', (_$, e) => ({ model: 'claude-opus-5-5', agentId: (e as { tool_use_id: string }).tool_use_id }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  return clock
}

const spawn = ($: Engine, id: string, description = `Task ${id}`) =>
  $.agent.spawn({ tool_use_id: id, prompt: 'p', description, subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: false, fork: false } as never)
const finish = ($: Engine, id: string, reason = 'answer') =>
  ($.turn.complete as (e: unknown) => Promise<unknown>)({ agentId: id, reason, answer: 'ok' })
const report = ($: Engine, id: string, done: number, total: number) => $.tool.call({ tool: STEP, agentId: id, done, total } as never)
const plan = ($: Engine, n: number) =>
  $.tool.call({ tool: PROGRESS, title: 'Ship it', tasks: Array.from({ length: n }, (_, i) => ({ title: `Task ${i + 1}`, tier: 'light' })) } as never)

// The desktop row: its alt and its drawing, null when no band draws
async function desktop($: Engine) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: band })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  return svg ? { alt: String(svg.props.alt), source: String(svg.props.source) } : null
}

// The terminal row: its texts and the segments of its bar
async function terminal($: Engine) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: band })
  const texts = await ui.findAll({ type: 'Text' })
  const button = await ui.find({ key: 'savvy-agents' })
  const dismiss = await ui.find({ key: 'savvy-dismiss' })
  await ui.unmount()
  const all = texts.map(el => String(el.text ?? ''))
  const segs = texts
    .filter(el => /^[█░✕]+$/.test(String(el.text ?? '')))
    .map(el => ({ color: String(el.props.color), text: String(el.text) }))
  const filled = segs.map(s => [...s.text].filter(c => c === '█').length / s.text.length)
  return { all, segs, filled, button, dismiss }
}

// The segments' boxes in the bar, and the bar's width
const boxes = (source: string) =>
  [...(/<g class="k">(.*?)<\/g>/.exec(source)?.[1] ?? '').matchAll(/<rect x="([\d.-]+)" width="(\d+)"/g)].map(m => ({ x: Number(m[1]), w: Number(m[2]) }))
const barW = (source: string) => Math.max(...boxes(source).map(b => b.x + b.w))
const noteOf = (source: string) => {
  const m = /<text class="([mw])" x="([\d.-]+)"[^>]*y="12"[^>]*>([^<]*)<\/text>/.exec(source)
  return m ? { isWarn: m[1] === 'w', x: Number(m[2]), text: m[3] } : null
}

// ---- name, unit, what the row is not ----

test('row: it is named Agents and counts steps, never the flow’s title', async ($, on) => {
  session(on)
  await plan($, 2)
  await spawn($, '1')
  const d = await desktop($)
  expect(d?.alt).toBe('Agents: 0/2 steps, 0%, 1 running, 1 waiting')
  expect(d?.source).toContain('>Agents</text>')
  expect(d?.source).toContain('>0/2 steps</text>')
  expect(d?.source).not.toContain('Ship it')
  const t = await terminal($)
  expect(t.all).toContain('Agents')
  expect(t.all).toContain('0/2 steps')
  expect(t.all.join(' ')).not.toMatch(/Ship it|Tasks|Steps|Subagents/)
  // The crew button is gone, the dismiss stays
  expect(t.button).toBeUndefined()
  expect(t.dismiss).toBeDefined()
  expect(t.all).toContain('0%')
})

test('row: a phase alone draws no row', async ($, on) => {
  session(on)
  await $.tool.call({ tool: PROGRESS, title: 'Ship it', phase: 'design' } as never)
  expect(await desktop($)).toBeNull()
})

// ---- the bar ----

test('row: up to three agents each has a segment, filled by its steps or its end', async ($, on) => {
  session(on)
  await plan($, 3)
  await spawn($, '1')
  await spawn($, '2')
  await report($, '2', 5, 8)
  let t = await terminal($)
  // Running without steps, running at 5/8, waiting
  expect(t.segs.length).toBe(3)
  expect(t.filled[0]).toBe(0)
  expect(t.filled[1]).toBeGreaterThan(0.5)
  expect(t.filled[1]).toBeLessThan(0.75)
  expect(t.filled[2]).toBe(0)
  expect(boxes((await desktop($))?.source ?? '').length).toBe(3)
  await finish($, '1')
  t = await terminal($)
  expect(t.filled[0]).toBe(1)
  expect(new Set(t.segs.map(s => s.color))).toEqual(new Set(['#8f8cf4']))
})

test('row: more than three agents draw one plain bar, filled to done of total', async ($, on) => {
  session(on)
  for (const id of ['a', 'b', 'c', 'd']) await spawn($, id)
  await report($, 'b', 1, 2)
  await finish($, 'a')
  const t = await terminal($)
  expect(t.segs.length).toBe(1)
  // Steps: a ended 1/1, b at 1/2, c and d unreported 0/1 each
  expect(Math.abs((t.filled[0] ?? 0) - 0.4)).toBeLessThan(0.05)
  expect(t.all).toContain('2/5 steps')
  const d = await desktop($)
  expect(d?.alt).toBe('Agents: 2/5 steps, 40%, 3 running')
  const source = d?.source ?? ''
  expect(boxes(source).length).toBe(1)
  // One tick per step past the fill
  expect((/<g class="tk">(.*?)<\/g>/.exec(source)?.[1]?.match(/<rect/g) ?? []).length).toBeGreaterThan(0)
})

test('row: a failed run is marked on its segment', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await finish($, 'a', 'error')
  const t = await terminal($)
  expect(t.segs[0]?.text).toMatch(/^✕+$/)
  expect(t.segs[0]?.color).toBe('yellow')
  const source = (await desktop($))?.source ?? ''
  const [first] = boxes(source)
  expect(source).toContain(`<rect class="w" x="${first?.x}" width="${first?.w}"`)
})

// ---- the one text at the right ----

test('row: a running worker’s step with segments, the counts with the plain bar', async ($, on) => {
  session(on)
  await spawn($, 'a', 'reviewer')
  await spawn($, 'b')
  expect((await desktop($))?.alt).toBe('Agents: 0/2 steps, 0%, 2 running')
  await report($, 'a', 5, 8)
  expect((await desktop($))?.alt).toBe('Agents: 5/9 steps, 55%, reviewer: step 5/8')
  expect((await terminal($)).all).toContain('· reviewer: step 5/8')
  await plan($, 8)
  await report($, 'a', 6, 8)
  // 6/8, the unreported run 0/1, eight waiting tasks 0/1 each
  expect((await desktop($))?.alt).toBe('Agents: 6/17 steps, 35%, 2 running, 8 waiting')
})

test('row: a failed run is told ahead of the step, in the warning colour', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await report($, 'b', 1, 4)
  await finish($, 'a', 'error')
  const source = (await desktop($))?.source ?? ''
  expect(noteOf(source)).toMatchObject({ text: '1 failed', isWarn: true })
  expect((await terminal($)).all).toContain('· 1 failed')
})

test('row: ended when all ended clean; nothing when nothing works and tasks wait', async ($, on) => {
  session(on)
  await plan($, 3)
  await spawn($, '1')
  await finish($, '1')
  expect((await desktop($))?.alt).toBe('Agents: 1/3 steps, 33%')
  await ($.turn.complete as (e: unknown) => Promise<unknown>)({ reason: 'answer', answer: 'ok' })
  const d = await desktop($)
  expect(d?.alt).toBe('Agents: 1/1 steps, 100%, ended')
  expect(noteOf(d?.source ?? '')).toMatchObject({ text: 'ended', isWarn: false })
})

test('row: the text is written into the bar’s empty part, and after the bar when it is full', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await spawn($, 'c')
  const open = (await desktop($))?.source ?? ''
  expect(noteOf(open)?.x).toBeLessThan(barW(open))
  for (const id of ['a', 'b', 'c']) await finish($, id)
  const full = (await desktop($))?.source ?? ''
  expect(noteOf(full)?.text).toBe('ended')
  expect(noteOf(full)?.x).toBeGreaterThan(barW(full))
  expect(barW(full)).toBeLessThan(barW(open))
})

test('row: with segments, text that would cross a gap follows the bar', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b', 'a reviewer with a long name')
  await spawn($, 'c')
  await finish($, 'a')
  await report($, 'b', 7, 8)
  const source = (await desktop($))?.source ?? ''
  expect(noteOf(source)?.x).toBeGreaterThan(barW(source))
})

test('row: the text never lies over a marked segment', async ($, on) => {
  session(on)
  for (const id of ['a', 'b', 'c']) await spawn($, id)
  await finish($, 'c', 'error')
  const source = (await desktop($))?.source ?? ''
  expect(noteOf(source)?.x).toBeGreaterThan(barW(source))
  // A mark is no fill: with nothing filled the pill stays at the start
  expect(source).toMatch(/<rect x="0" width="\d+" height="16" rx="8" fill=/)
})

test('row: the pill rides the head of the fill', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await report($, 'a', 3, 4)
  const source = (await desktop($))?.source ?? ''
  const x = Number(/<rect x="([\d.-]+)" width="(\d+)" height="16" rx="8" fill=/.exec(source)?.[1])
  const w = Number(/<rect x="[\d.-]+" width="(\d+)" height="16" rx="8" fill=/.exec(source)?.[1])
  expect(x + w).toBe(Math.round((barW(source) * 3) / 4))
})

test('row: the percent is rounded down, 100% only once every step is done', async ($, on) => {
  session(on)
  for (const id of ['a', 'b', 'c']) await spawn($, id)
  for (const id of ['a', 'b']) await finish($, id)
  expect((await terminal($)).all).toContain('66%')
})

// ---- languages ----

for (const [lang, unit, running, ended] of [
  ['ru_RU.UTF-8', '1/2 шагов', '1 в работе', 'завершено'],
  ['he_IL.UTF-8', '1/2 צעדים', '1 בעבודה', 'הסתיים'],
] as const) {
  test(`row: every word is in the language (${lang})`, async ($, on) => {
    session(on)
    mock.env(on, { LANG: lang })
    on('settings.read', async () => ({ value: {} }) as never)
    on('session.start', async () => ({ cwd: '/repo' }) as never)
    on('tool.register', () => ({ value: {} }) as never)
    on('command.register', () => ({ value: {} }) as never)
    await $.session.start({ source: 'startup', cwd: '/repo', surface: 'desktop', isInteractive: true } as never)
    await spawn($, 'a')
    await spawn($, 'b')
    await finish($, 'a')
    let d = await desktop($)
    expect(d?.alt).toContain(unit)
    expect(d?.alt).toContain(running)
    const isRtl = lang.startsWith('he')
    expect(d?.source.includes('direction="rtl" text-anchor="start"')).toBe(isRtl)
    if (isRtl) {
      // Mirrored: the ended first segment lies at the right end of the bar
      const [first, second] = boxes(d?.source ?? '')
      expect(first?.x).toBeGreaterThan(second?.x ?? 0)
    }
    await finish($, 'b')
    d = await desktop($)
    expect(d?.alt).toContain(ended)
  })
}

for (const [lang, failed, waiting, step] of [
  ['ru_RU.UTF-8', '1 с ошибкой', '8 в очереди', 'a: шаг 5/8'],
  ['he_IL.UTF-8', '1 עם שגיאה', '8 בהמתנה', 'a: צעד 5/8'],
] as const) {
  test(`row: failed, waiting and step are in the language (${lang})`, async ($, on) => {
    session(on)
    mock.env(on, { LANG: lang })
    on('settings.read', async () => ({ value: {} }) as never)
    on('session.start', async () => ({ cwd: '/repo' }) as never)
    on('tool.register', () => ({ value: {} }) as never)
    on('command.register', () => ({ value: {} }) as never)
    await $.session.start({ source: 'startup', cwd: '/repo', surface: 'desktop', isInteractive: true } as never)
    await spawn($, 'a', 'a')
    await report($, 'a', 5, 8)
    expect((await desktop($))?.alt).toContain(step)
    await plan($, 8)
    expect((await desktop($))?.alt).toContain(waiting)
    await finish($, 'a', 'error')
    expect((await desktop($))?.alt).toContain(failed)
  })
}

// ---- narrow rows ----

const LONG = 'Independent review of the branch'
const narrow = (cols: number) => ({ ...band, bodyColumns: cols })

test('row: a long name is clipped, and a narrow desktop row cuts it, never the step', async ($, on) => {
  session(on)
  await spawn($, 'a', LONG)
  await report($, 'a', 5, 8)
  // The panel's name, clipped to 24
  expect((await desktop($))?.alt).toBe('Agents: 5/8 steps, 62%, Independent review of t…: step 5/8')
  for (const cols of [60, 80]) {
    const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: narrow(cols) })
    const note = noteOf(String((await ui.find({ type: 'Svg' }))?.props.source))?.text
    await ui.unmount()
    expect(note).toMatch(/^Ind.*…: step 5\/8$/)
    // Cut to the room, shorter than the 24 the panel's name is clipped to
    if (cols === 60) expect(note?.length).toBeLessThan(28)
  }
})

test('row: a narrow terminal row cuts the name, never the step', async ($, on) => {
  session(on)
  await spawn($, 'a', LONG)
  await report($, 'a', 5, 8)
  for (const [cols, note] of [
    [100, '· Independent review of t…: step 5/8'],
    [80, '· Independent review of t…: step 5/8'],
    [70, /^· Ind.*…: step 5\/8$/],
  ] as const) {
    const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: narrow(cols) })
    const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
    await ui.unmount()
    const said = texts.find(s => s.startsWith('· ')) ?? ''
    expect(said).toMatch(note)
    // The texts, `Agents` in its 10 cells, the ✕ and six gaps of 2 fit the row
    const rest = texts.filter(s => !['● ', 'Agents'].includes(s)).join('').length
    expect(10 + rest + 1 + 12).toBeLessThanOrEqual(cols)
    if (cols === 70) expect(said.length).toBeLessThan(30)
  }
})

test('row: a bar narrower than the pill drops the unit', async ($, on) => {
  session(on)
  await spawn($, 'a')
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: narrow(30) })
  const source = String((await ui.find({ type: 'Svg' }))?.props.source)
  await ui.unmount()
  expect(source).toContain('>0/1</text>')
  expect(source).not.toContain('0/1 steps')
  expect((await desktop($))?.source).toContain('>0/1 steps</text>')
})

test('row: the desktop has no crew button either', async ($, on) => {
  session(on)
  await spawn($, 'a')
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: band })
  const buttons = await ui.findAll({ type: 'Button' })
  await ui.unmount()
  expect(buttons.map(b => b.key)).toEqual(['savvy-dismiss'])
})

// ---- the mark ----

const BOXED = '# Plan\n\n- [ ] one\n- [x] two\n'
const prefs = { hidden: false, off: false, listGone: false }

// Plan Keeper's state as it publishes it, and its plan file
function planKeeper(on: On, state: Record<string, unknown>, file: string | null = BOXED) {
  on('state.get', (_$, e, next) => ((e.plugin as string) === 'plan-keeper' ? ({ value: { value: state[e.key], version: 1 } } as never) : next(e)))
  on('fs.read', () => {
    if (file === null) throw new Error('gone')
    return { value: file } as never
  })
}

const tasks = [{ text: 'one', status: 'pending' }]
const atPath = { path: '/p/plan.md', why: 'named' }
for (const [name, state, file, mark] of [
  ['a task list', { tasks, prefs }, null, '↳'],
  ['a task list, no prefs saved', { tasks }, null, '↳'],
  ['a plan with items and no list', { plan: atPath, prefs }, BOXED, '↳'],
  ['nothing published', {}, BOXED, '●'],
  ['a list whose row went', { tasks, prefs: { ...prefs, listGone: true } }, null, '●'],
  ['a hidden band', { tasks, plan: atPath, prefs: { ...prefs, hidden: true } }, BOXED, '●'],
  ['tracking stopped', { tasks, plan: atPath, prefs: { ...prefs, off: true } }, BOXED, '●'],
  ['a plan without items', { plan: atPath, prefs }, 'prose only\n', '●'],
  ['a plan file that cannot be read', { plan: atPath, prefs }, null, '●'],
  ['garbage', { tasks: 'x', plan: 7, prefs: 'y' }, BOXED, '●'],
] as const) {
  test(`row: the mark with ${name} is ${mark}`, async ($, on) => {
    session(on)
    planKeeper(on, state, file)
    await spawn($, 'a')
    const t = await terminal($)
    expect(t.all).toContain(`${mark} `)
    const source = (await desktop($))?.source ?? ''
    expect(source.includes('>↳</text>')).toBe(mark === '↳')
    expect(source.includes('<circle cx="5"')).toBe(mark === '●')
  })
}

test('row: on a very narrow desktop row the text never runs over the percent', async ($, on) => {
  session(on)
  await spawn($, 'a', LONG)
  await report($, 'a', 5, 8)
  // The mod's own width estimate, at the note's 11px
  const width = (s: string) => [...s].reduce((w, ch) => w + 11 * (/[\s.,:;'|!il1()[\]]/.test(ch) ? 0.3 : /[A-Zmw%]/.test(ch) ? 0.72 : ch === '…' ? 0.56 : 0.56), 0)
  const said: string[] = []
  for (const cols of [48, 44, 36, 30]) {
    const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: narrow(cols) })
    const source = String((await ui.find({ type: 'Svg' }))?.props.source)
    await ui.unmount()
    const note = noteOf(source)
    said.push(note?.text ?? '')
    if (!note) continue
    const barX = Number(/<g transform="translate\(([\d.]+),/.exec(source)?.[1])
    // The percent is right-anchored at its x; "62%" is 3 characters at 12.5px
    const percent = Number(/<text class="m" x="([\d.]+)"[^>]*text-anchor="end"/.exec(source)?.[1]) - width('62%') * (12.5 / 11)
    expect(barX + note.x + width(note.text ?? '')).toBeLessThanOrEqual(percent)
  }
  // The name goes first, then the whole text
  expect(said[0]).toMatch(/^I.*…: step 5\/8$/)
  expect(said[1]).toBe('…: step 5/8')
  expect(said[3]).toBe('')
})

test('row: at 38 and 30 columns neither a step nor a count runs over the percent', async ($, on) => {
  session(on)
  await spawn($, 'a', LONG)
  await report($, 'a', 5, 8)
  const at = async (cols: number) => {
    const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: narrow(cols) })
    const source = String((await ui.find({ type: 'Svg' }))?.props.source)
    await ui.unmount()
    return noteOf(source)?.text ?? ''
  }
  expect(await at(38)).toBe('')
  await finish($, 'a')
  for (const id of ['b', 'c', 'd', 'e']) await spawn($, id)
  expect(await at(30)).toBe('')
})

test('row: a run that ended short of its steps fills its segment', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await report($, 'a', 1, 8)
  await finish($, 'a')
  expect((await terminal($)).filled[0]).toBe(1)
})

// ---- the steps ----

test('row: one agent at step 5 of 8 and one unreported read 5/9 steps, the same in the alt, the pill and the terminal', async ($, on) => {
  session(on)
  await spawn($, 'a', 'reviewer')
  await spawn($, 'b')
  await report($, 'a', 5, 8)
  const d = await desktop($)
  // Rounded down: 5/9 is 55.6%
  expect(d?.alt).toBe('Agents: 5/9 steps, 55%, reviewer: step 5/8')
  expect(d?.source).toContain('>5/9 steps</text>')
  expect(d?.source).toContain('>55%</text>')
  // Two agents: segments, no per-step ticks
  expect(/<g class="tk">(.*?)<\/g>/.exec(d?.source ?? '')?.[1]).toBe('')
  const t = await terminal($)
  expect(t.all).toContain('5/9 steps')
  expect(t.all).toContain('55%')
  expect(t.all).toContain('· reviewer: step 5/8')
})

test('row: a run that ended without a report counts 1/1', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await report($, 'b', 2, 4)
  await finish($, 'a')
  expect((await desktop($))?.alt).toBe('Agents: 3/5 steps, 60%, Task b: step 2/4')
  expect((await terminal($)).all).toContain('3/5 steps')
})

test('row: a failed run counts all of its steps and stays amber', async ($, on) => {
  session(on)
  await spawn($, 'a')
  await spawn($, 'b')
  await report($, 'a', 2, 6)
  await finish($, 'a', 'error')
  const d = await desktop($)
  expect(d?.alt).toBe('Agents: 6/7 steps, 85%, 1 failed')
  expect(noteOf(d?.source ?? '')).toMatchObject({ text: '1 failed', isWarn: true })
  const [first] = boxes(d?.source ?? '')
  expect(d?.source).toContain(`<rect class="w" x="${first?.x}" width="${first?.w}"`)
  const t = await terminal($)
  expect(t.segs[0]).toMatchObject({ color: 'yellow' })
  expect(t.all).toContain('6/7 steps')
})

test('row: when every agent ended the row reads full, whatever they reported', async ($, on) => {
  session(on)
  for (const id of ['a', 'b', 'c', 'd']) await spawn($, id)
  await report($, 'a', 1, 8)
  await report($, 'b', 3, 3)
  for (const id of ['a', 'b', 'c', 'd']) await finish($, id)
  // 8 + 3 + 1 + 1
  expect((await desktop($))?.alt).toBe('Agents: 13/13 steps, 100%, ended')
  expect((await terminal($)).filled).toEqual([1])
})

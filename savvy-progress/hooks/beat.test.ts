import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// The desktop app presents its whole window anew for each frame in which a picture changes: all that moves without end in
// one picture changes in the same frames, 8 a second.

const PLUGIN = 'savvy-progress'
const FPS = 8
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } as const
const band = { hasSurvey: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {}, isCollapsed: false }

function session(on: On) {
  on('clock.now', () => ({ value: Date.parse('2026-12-27T10:00:00Z') }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.render', () => ({ type: 'Box', props: {}, children: [] }) as never)
  on('agent.spawn', (_$, e) => ({ model: 'claude-opus-5-5', agentId: (e as { tool_use_id: string }).tool_use_id }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
}

async function pictures($: Engine, component: 'Pane' | 'AbovePrompt'): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component, ...(component === 'Pane' ? { requestId: 'savvy-agents', props: pane } : { props: band }) } as never)
  const svgs = (await ui.findAll({ type: 'Svg' })).map(el => String(el.props.source))
  await ui.unmount()
  return svgs
}

type Stop = { at: number; style: Record<string, string> }
const stopsOf = (keyframes: string): Stop[] =>
  [...keyframes.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .flatMap(([, ats = '', style = '']) => ats.split(',').map(at => ({ at: at === 'from' ? 0 : at === 'to' ? 100 : parseFloat(at), style: Object.fromEntries(style.split(';').map(d => d.split(':') as [string, string])) })))
    .sort((a, b) => a.at - b.at)
const isOff = (beats: number) => !(Math.abs(beats - Math.round(beats)) < 0.001)
// What of one endless animation is not on a beat of `fps` a second: its period, its delay, or a stretch between two
// keyframes that is no whole number of beats or whose steps are none
const faultsOf = (animation: string, stops: Stop[], fps: number): string[] => {
  const [length = NaN, delay = 0] = [...animation.matchAll(/(-?[\d.]+)s\b/g)].map(m => Number(m[1]) * fps)
  const faults = isOff(length) || isOff(delay) ? ['period or delay'] : []
  if (animation.includes('alternate') && !animation.includes('jump-none')) faults.push('never at its far end')
  for (const property of new Set(stops.flatMap(s => Object.keys(s.style)))) {
    if (property === 'animation-timing-function') continue
    const own = [{ at: 0, style: {} }, ...stops, { at: 100, style: {} }].filter((s: Stop, i, all) => property in s.style || (i === 0 && !(property in stops[0]!.style && stops[0]!.at === 0)) || (i === all.length - 1 && !(property in stops.at(-1)!.style && stops.at(-1)!.at === 100))) as Stop[]
    own.slice(1).forEach((to, i) => {
      const from = own[i]!
      if (from.style[property] === to.style[property]) return
      const beats = ((to.at - from.at) / 100) * length
      const timing = from.style['animation-timing-function'] ?? animation
      const steps = timing.includes('step-end') ? 1 : Number(/steps\((\d+)/.exec(timing)?.[1])
      if (isOff(beats) || isOff(beats / steps)) faults.push(`${property} from ${from.at}%: ${beats} beats in ${steps} steps`)
    })
  }
  return faults
}

// Every endless animation in a picture's css, for every costume and pose, and what is wrong with each
const endless = (svg: string): [animation: string, faults: string[]][] => {
  const css = [...svg.matchAll(/<style>([^<]+)<\/style>/g)].map(m => m[1]).join('').replace(/\/\*.*?\*\//g, '')
  const keyframes = Object.fromEntries([...css.matchAll(/@keyframes ([\w-]+)\{((?:[^{}]+\{[^{}]*\})+)\}/g)].map(m => [m[1], m[2]!]))
  const rules = [...css.replace(/@keyframes [\w-]+\{(?:[^{}]+\{[^{}]*\})+\}/g, '').matchAll(/\{([^{}]*)\}/g)].map(m => m[1]!)
  return rules.flatMap(style => {
    const animation = /animation:([^;]*\binfinite\b[^;]*)/.exec(style)?.[1]
    const own = [...style.matchAll(/animation-(?:duration|delay):([^;]+)/g)].map((m): [string, string[]] => [m[0], isOff(parseFloat(m[1]!) * FPS) ? ['period or delay'] : []])
    return animation ? [[animation, faultsOf(animation, stopsOf(keyframes[animation.split(' ')[0]!] ?? ''), FPS)] as [string, string[]], ...own] : own
  })
}
const faults = (svgs: string[]) => [...new Set(svgs.flatMap(endless).flatMap(([animation, found]) => found.map(f => `${animation}: ${f}`)))]

test('desktop pictures: all that moves in the row and in the pane changes on one beat', async ($, on) => {
  session(on)
  await $.agent.spawn({ tool_use_id: 'a', prompt: 'p', description: 'Task a', subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: false, fork: false } as never)
  const row = await pictures($, 'AbovePrompt')
  const inPane = await pictures($, 'Pane')
  await ($.turn.complete as (e: unknown) => Promise<unknown>)({ agentId: 'a', reason: 'answer', answer: 'ok' })
  const ended = await pictures($, 'AbovePrompt')
  expect(faults([...row, ...inPane, ...ended])).toEqual([])
  // Or the check would have nothing to look at: the bar's four groups, the running mark, the crabs' and the avatar's own
  for (const svg of [...row, ...ended]) expect(endless(svg).filter(([a]) => a.startsWith('tw ')).length).toBe(4)
  const names = new Set(inPane.flatMap(endless).map(([a]) => a.split(' ')[0]))
  for (const name of ['p', 'st', 'float', 'flip', 'flash', 'tick', 'pop', 'nod', 'send']) expect(names.has(name), name).toBe(true)
})

import { expect, test } from 'claude-code/testing'

import type { IconState } from '../../types'

import { iconSvg, STYLE_IDS, SUBJECTS } from './index'

const STATES: IconState[] = ['run', 'quiet', 'done', 'fail']
// no step, a step, and the whole way, where the most parts are drawn twice
const SHARES = [[0, 0], [0.4, 0.6], [0, 1], [1, 1]] as const

test('icons: every style, subject and state is a whole svg of its own', () => {
  const problems: string[] = []
  for (const style of STYLE_IDS)
    for (const subject of SUBJECTS)
      for (const state of STATES)
        for (const [from, to] of SHARES) {
          const args = { style, subject, state, from, to }
          const svg = iconSvg(args)
          const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]))
          const css = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*><style>([^<&]+)<\/style>/.exec(svg)?.[1] ?? ''
          const checks: Record<string, boolean> = {
            'xmlns and css': css.includes('@keyframes'),
            'under 20,000 characters': svg.length < 20_000,
            'the same on a second call': iconSvg(args) === svg,
            'nothing foreign': !/<script|<text|foreignObject|<image|@import|(href="|url\()(?!#)/.test(svg),
            'no broken value': !/undefined|NaN|Infinity/.test(svg),
            'ids used once': ids.size === [...svg.matchAll(/ id="/g)].length,
            'every link has its id': [...svg.matchAll(/(?:url\(|href=")#([^")]+)/g)].every(m => ids.has(m[1] ?? '')),
            'every animation has its keyframes': [...css.matchAll(/animation:(?!none)([\w-]+)/g)].every(m => css.includes(`@keyframes ${m[1]}{`)),
          }
          for (const [name, isFine] of Object.entries(checks)) if (!isFine) problems.push(`${style} ${subject} ${state} ${from}-${to}: ${name}`)
        }
  expect(problems).toEqual([])
})

test('icons: one that is done with steps left is filled as far as they were made', () => {
  const done = (style: (typeof STYLE_IDS)[number], to: number) => iconSvg({ style, subject: 'cabin', state: 'done', from: to, to })
  for (const style of ['orbs', 'neon', 'signs'] as const) expect(done(style, 0.4), style).toContain('--to:0.4')
  expect([0.4, 1].map(to => done('blocks', to).includes('class="ghost next"')), 'the parts still to come').toEqual([true, false])
})

test('icons: the done mark waits for its entrance only when a step was just made', () => {
  for (const [style, mark] of [['signs', 'check'], ['blocks', 'token']] as const) {
    const done = (from: number) => iconSvg({ style, subject: 'cabin', state: 'done', from, to: 1 })
    expect(done(1)).toContain(' class="done" ')
    expect(done(0.8)).toContain(' class="done step" ')
    expect([...done(1).matchAll(new RegExp(`(\\S+) \\.${mark}\\{animation`, 'g'))].map(m => m[1])).toEqual(['.step'])
  }
})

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
    const own: Stop[] = stops.filter(s => property in s.style)
    // Where a property is not named at an end, the loop starts or stops at the element's own value
    if (own[0]!.at > 0) own.unshift({ at: 0, style: {} })
    if (own.at(-1)!.at < 100) own.push({ at: 100, style: {} })
    own.slice(1).forEach((to, i) => {
      const from = own[i]!
      if (from.style[property] === to.style[property]) return
      const beats = ((to.at - from.at) / 100) * length
      const timing = from.style['animation-timing-function'] ?? animation
      const steps = timing.includes('step-end') ? 1 : Number(/steps\((\d+)[,)]/.exec(timing)?.[1])
      if (isOff(beats) || isOff(beats / steps)) faults.push(`${property} from ${from.at}%: ${beats} beats in ${steps} steps`)
    })
  }
  return faults
}

// The endless animations of a picture that reach something in it, and what is wrong with each
const endless = (svg: string, fps: number): [animation: string, faults: string[]][] => {
  const css = /<style>([^<]+)<\/style>/.exec(svg)?.[1] ?? ''
  const keyframes = Object.fromEntries([...css.matchAll(/@keyframes ([\w-]+)\{((?:[^{}]+\{[^{}]*\})+)\}/g)].map(m => [m[1], m[2]!]))
  const tags = [...svg.matchAll(/<[^>]* class="([^"]*)"[^>]*>/g)].map(m => ({ classes: m[1]!.split(' '), style: /style="([^"]*)"/.exec(m[0])?.[1] ?? '' }))
  const all = new Set(tags.flatMap(t => t.classes))
  const rules = [...css.replace(/@keyframes [\w-]+\{(?:[^{}]+\{[^{}]*\})+\}/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  return rules.flatMap(([, selectors = '', style = '']) => {
    const reached = selectors.split(',').map(s => [...s.matchAll(/\.([\w-]+)/g)].map(m => m[1]!)).filter(names => names.every(n => all.has(n)))
    if (!reached.length) return []
    const delay = /animation-delay:([^;]+)/.exec(style)?.[1]
    const late: [string, string[]][] = delay ? [[`${selectors.trim()} ${delay}`, isOff(parseFloat(delay) * fps) ? ['delay'] : []]] : []
    const animation = /animation:([^;]*\binfinite\b[^;]*)/.exec(style)?.[1]
    if (!animation) return late
    // A part of an orb has its numbers in its own style
    const own = animation.includes('var(') ? tags.filter(t => reached.some(names => t.classes.includes(names.at(-1)!))).map(t => animation.replace(/var\((--\w+)\)/g, (_, name) => new RegExp(`${name}:([^;]+)`).exec(t.style)?.[1] ?? '')) : [animation]
    return [...late, ...own.map((a): [string, string[]] => [a, faultsOf(a, stopsOf(keyframes[a.split(' ')[0]!] ?? ''), fps)])]
  })
}

test('icons: all that moves without end in one picture changes on one beat', () => {
  // What travels looks choppy at 8 a second: these have 16
  const isFast = (style: string, subject: string, state: IconState) =>
    style === 'signs' ? state === 'run' && subject !== 'cabin' : style === 'orbs' && (state === 'run' || state === 'fail') && (subject === 'van' || subject === 'terminal')
  const problems: string[] = []
  const still = new Set(STYLE_IDS.flatMap(style => STATES.map(state => `${style} ${state}`)))
  for (const style of STYLE_IDS)
    for (const subject of SUBJECTS)
      for (const state of STATES)
        for (const [from, to] of SHARES) {
          const moving = endless(iconSvg({ style, subject, state, from, to }), isFast(style, subject, state) ? 16 : 8)
          if (moving.length) still.delete(`${style} ${state}`)
          for (const [animation, faults] of moving) for (const fault of faults) problems.push(`${style} ${subject} ${state}, ${animation}: ${fault}`)
        }
  expect([...new Set(problems)]).toEqual([])
  // Or the check would have nothing to look at
  expect([...still]).toEqual(['neon done', 'blocks done', 'signs done', 'signs fail'])
})

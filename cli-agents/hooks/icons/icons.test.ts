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

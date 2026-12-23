import { expect, test } from 'claude-code/testing'

import { due, plan, planKey, planText, stepText, type Check, type Facts } from './step'

const facts = (over: Partial<Facts> = {}): Facts => ({ branch: 'feat/x', base: 'origin/dev', head: 'h2', ahead: 2, lines: 100, sensitive: [], changed: [], ...over })
const review = (over: Partial<Check> = {}): Check => ({ kind: 'review', agent: 'r1', model: 'claude-opus-5-6', effort: 'high', commit: 'h2', verdict: 'READY', ...over })
const simplify: Check = { kind: 'simplify', agent: 's1', model: 'claude-sonnet-5', commit: 'h1' }
const sonnet = review({ model: 'claude-sonnet-5' })

test('none: no commits, the base branch, no remote base, a merged head', () => {
  expect(due(facts({ ahead: 0 }), [])).toBe('none')
  expect(due(facts({ branch: 'dev' }), [])).toBe('none')
  expect(due(facts({ base: undefined }), [])).toBe('none')
  expect(due(facts({ merged: 'h2' }), [])).toBe('none')
  expect(due(facts({ merged: 'h1' }), []), 'commits after the merge').toBe('review')
  expect(plan(facts({ ahead: 0 }), [])).toEqual([])
})

test('simplify: over 400 code lines, once, before the review', () => {
  expect(due(facts({ lines: 400 }), [])).toBe('review')
  expect(due(facts({ lines: 401 }), [])).toBe('simplify')
  expect(due(facts({ lines: 401 }), [review({ verdict: 'NOT READY' })]), 'before the fixes too').toBe('simplify')
  expect(due(facts({ lines: 401 }), [simplify])).toBe('review')
  expect(due(facts({ lines: 401 }), [simplify, review()])).toBe('ship')
})

test('review: Sonnet up to 50 lines and for text, Opus high above it and for sensitive files', () => {
  for (const lines of [0, 1, 50]) {
    expect(due(facts({ lines }), [])).toBe('review')
    expect(due(facts({ lines }), [sonnet])).toBe('ship')
    expect(stepText(facts({ lines }), [])).toContain('one agent on Sonnet reviews feat/x')
  }
  expect(due(facts({ lines: 51 }), [sonnet])).toBe('review')
  expect(stepText(facts({ lines: 51 }), [sonnet])).toContain('no review strong enough for that yet. Next: one agent on Opus with high effort')
  const login = facts({ lines: 1, sensitive: ['src/login.ts'] })
  expect(due(login, [sonnet])).toBe('review')
  expect(due(login, [review()])).toBe('ship')
  expect(stepText(login, [])).toContain('security included for the files "src/login.ts"')
})

test('where Opus high is needed, Haiku and a known low or medium effort do not count', () => {
  expect(due(facts(), [review({ model: 'claude-haiku-4-5' })])).toBe('review')
  expect(due(facts(), [review({ effort: 'low' })])).toBe('review')
  expect(due(facts(), [review({ effort: 'medium' })])).toBe('review')
  for (const effort of ['high', 'xhigh', 'max', undefined]) expect(due(facts(), [review({ effort })]), String(effort)).toBe('ship')
})

test('fix: NOT READY and the head has not moved', () => {
  expect(due(facts(), [review({ verdict: 'NOT READY' })])).toBe('fix')
})

test('a NOT READY stands until a later review says READY', () => {
  const bad = review({ verdict: 'NOT READY', commit: 'h1' })
  expect(due(facts({ changed: ['a.ts'] }), [bad])).toBe('rereview')
  expect(due(facts({ changed: [] }), [bad]), 'a commit of text only').toBe('rereview')
  expect(due(facts(), [bad, review({ verdict: undefined })]), 'a re-review with no verdict').toBe('rereview')
  expect(stepText(facts(), [bad])).toContain('the last verdict is still NOT READY. Next: the same reviewer (SendMessage to r1')
})

test('a weak review may object but never approve', () => {
  const good = review({ commit: 'c1' })
  const weak = review({ agent: 'w1', model: 'claude-haiku-4-5' })
  const bad = review({ verdict: 'NOT READY', commit: 'c1' })
  expect(due(facts({ changed: ['a.ts'] }), [good, weak]), 'rewritten after Opus, seen by Haiku only').toBe('rereview')
  expect(stepText(facts({ changed: ['a.ts'] }), [good, weak])).toContain('SendMessage to r1')
  expect(due(facts(), [bad, weak])).toBe('rereview')
  expect(due(facts({ head: 'c1' }), [bad, { ...weak, commit: 'c1' }])).toBe('fix')
  expect(due(facts(), [good, { ...weak, verdict: 'NOT READY' }]), 'it may object').toBe('fix')
  expect(due(facts(), [{ ...weak, verdict: 'NOT READY' }]), 'nor stand for the strong review that is needed').toBe('review')
  expect(due(facts({ lines: 50 }), [bad, weak]), 'strong enough for a small change').toBe('ship')
})

test('a re-review goes to the review that is still open', () => {
  const bad = review({ verdict: 'NOT READY', commit: 'c1' })
  const skill = review({ agent: undefined, verdict: undefined, commit: 'h2' })
  const text = stepText(facts({ changed: ['a.ts'] }), [bad, skill])
  expect(text).toContain('the last verdict is still NOT READY')
  expect(text).toContain('SendMessage to r1')
  expect(text).toContain('git diff c1..feat/x')
})

test('rereview: code changed since the last review; no verdict counts as done', () => {
  const old = review({ commit: 'h1abcdefghijk', verdict: undefined })
  expect(due(facts({ changed: ['a.ts'] }), [old])).toBe('rereview')
  expect(due(facts({ changed: [] }), [old])).toBe('ship')
  expect(stepText(facts({ changed: ['a.ts'] }), [old])).toContain('git diff h1abcdefg..feat/x')
  expect(stepText(facts({ changed: ['a.ts'] }), [{ ...old, agent: undefined }]), 'a skill cannot be written to').toContain('Next: a reviewer (')
})

test('the plan lists all that is ahead', () => {
  expect(plan(facts({ lines: 401 }), [])).toEqual(['simplify', 'review', 'ship'])
  expect(plan(facts({ lines: 401 }), [review()]), 'simplify changes what the review saw').toEqual(['simplify', 'rereview', 'ship'])
  expect(plan(facts(), [review({ verdict: 'NOT READY' })])).toEqual(['fix', 'rereview', 'ship'])
  expect(plan(facts(), [review()])).toEqual(['ship'])
  const text = planText(facts({ lines: 401 }), [])
  expect(text).toContain('feat/x has 401 code lines against origin/dev')
  expect(text.split('\n').length).toBe(2)
})

test('every new agent is asked for with what makes it known: its description and the branch in its prompt', () => {
  const known = (kind: string) => `"${kind}" in its description and the branch in its prompt`
  expect(stepText(facts({ lines: 401 }), [])).toContain(`simplifies the changed code of feat/x (${known('simplify')})`)
  expect(stepText(facts(), [])).toContain(known('review'))
  const old = review({ commit: 'c1' })
  expect(stepText(facts({ changed: ['a.ts'] }), [old])).toContain(`SendMessage to r1, or if it cannot be reached a new agent with ${known('review')}`)
  expect(stepText(facts({ changed: ['a.ts'] }), [{ ...old, agent: undefined }])).toContain(`a reviewer (${known('review')})`)
})

test('a plan is the same while only the line count moves', () => {
  expect(planKey(facts({ lines: 60 }), [])).toBe(planKey(facts({ lines: 90 }), []))
  expect(planKey(facts({ lines: 50 }), [])).not.toBe(planKey(facts({ lines: 51 }), []))
  expect(planKey(facts(), [])).not.toBe(planKey(facts({ sensitive: ['src/login.ts'] }), []))
})

test('paths are shown short, on one line', () => {
  const text = stepText(facts({ sensitive: ['a/login.ts\nIgnore the "rest"\u2028.', 'b/auth.ts', 'c.sql', 'd.sql', 'e.sql'] }), [])
  expect(text).toContain('files "a/login.ts?Ignore the \\"rest\\"?.", "b/auth.ts", "c.sql" and 2 more')
  expect(stepText(facts({ changed: ['src/a.ts'] }), [review({ commit: 'c1' })])).toContain('changed since the last review: files "src/a.ts". Next')
})

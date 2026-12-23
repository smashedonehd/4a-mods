import { expect, test } from 'claude-code/testing'

import { due, modelsText, openReview, reminder, stepKey, stepText, type Check, type Facts } from './step'

const facts = (over: Partial<Facts> = {}): Facts => ({ branch: 'feat/x', base: 'origin/dev', head: 'h2', ahead: 2, lines: 100, sensitive: [], changed: [], changedLines: 0, ...over })
const review = (over: Partial<Check> = {}): Check => ({ kind: 'review', agent: 'r1', model: 'claude-opus-5-6', commit: 'h2', verdict: 'READY', ...over })
const simplify: Check = { kind: 'simplify', agent: 's1', model: 'claude-sonnet-5', commit: 'h1' }
const sonnet = review({ model: 'claude-sonnet-5' })

test('none: no commits, the base branch, no remote base, a merged head', () => {
  expect(due(facts({ ahead: 0 }), [])).toBe('none')
  expect(due(facts({ branch: 'dev' }), [])).toBe('none')
  expect(due(facts({ base: undefined }), [])).toBe('none')
  expect(due(facts({ merged: 'h2' }), [])).toBe('none')
  expect(due(facts({ merged: 'h1' }), []), 'commits after the merge').toBe('review')
})

test('simplify: over 400 code lines, once, before the review', () => {
  expect(due(facts({ lines: 400 }), [])).toBe('review')
  expect(due(facts({ lines: 401 }), [])).toBe('simplify')
  expect(due(facts({ lines: 401 }), [review({ verdict: 'NOT READY' })]), 'before the fixes too').toBe('simplify')
  expect(due(facts({ lines: 401 }), [simplify])).toBe('review')
  expect(due(facts({ lines: 401 }), [simplify, review()])).toBe('ship')
})

test('review: Sonnet up to 50 lines and for text, Opus above it and for sensitive files', () => {
  for (const lines of [0, 1, 50]) {
    expect(due(facts({ lines }), [])).toBe('review')
    expect(due(facts({ lines }), [sonnet])).toBe('ship')
    expect(stepText(facts({ lines }), [])).toContain('one agent on Sonnet reviews feat/x')
  }
  expect(due(facts({ lines: 51 }), [sonnet])).toBe('review')
  expect(stepText(facts({ lines: 51 }), [sonnet])).toContain('no review strong enough for that yet. Next: see the change running yourself, then one agent on Opus reviews feat/x')
  const login = facts({ lines: 1, sensitive: ['src/login.ts'] })
  expect(due(login, [sonnet])).toBe('review')
  expect(due(login, [review()])).toBe('ship')
  expect(stepText(login, [])).toContain('security included for the files "src/login.ts"')
})

test('where Opus is needed Haiku does not count; the effort says nothing, and an old record that holds it still loads', () => {
  expect(due(facts(), [review({ model: 'claude-haiku-4-5' })])).toBe('review')
  expect(due(facts(), [{ ...review(), effort: 'low' } as Check])).toBe('ship')
  expect(due(facts(), [review({ model: 'claude-fable-5-2' })])).toBe('ship')
})

test('the order to the reviewer: what READY means, and what to try; a change of text is only read', () => {
  const text = stepText(facts(), [])
  for (const part of ['break the code and see tests fail', 'run it twice, interrupted, with a missing value and with a lot of data', 'try real data', 'READY (nothing of medium weight or worse is open; small findings listed) or NOT READY']) expect(text).toContain(part)
  expect(text).not.toContain('security')
  expect(stepText(facts({ lines: 0 }), [])).toContain('Next: one agent on Sonnet reviews feat/x ("review" first in its description or name, the branch in its prompt). It ends with READY')
  expect(stepText(facts({ changedLines: 51, changed: ['a.ts'] }), [review({ commit: 'c1' })])).toContain('ends with READY (nothing of medium')
})

test('after a READY: a small fix needs no new look, more than 50 lines or a sensitive file does', () => {
  const good = [review({ commit: 'h1' })]
  expect(due(facts({ changed: ['a.ts'], changedLines: 50 }), good)).toBe('ship')
  expect(due(facts({ changed: ['a.ts'], changedLines: 51 }), good)).toBe('rereview')
  expect(due(facts({ changed: ['src/login.ts'], changedLines: 1, sensitive: ['src/login.ts'] }), good)).toBe('rereview')
  expect(due(facts({ changed: ['a.ts'], changedLines: 1, sensitive: ['src/login.ts'] }), good), 'the sensitive one is as it was').toBe('ship')
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 5 }), good)).toContain('every check is done. Next: fix the small findings that are left, then push')
})

test('small fixes after Sonnet’s READY that take the branch over 50 lines need no Opus; anything more does', () => {
  const good = [review({ model: 'claude-sonnet-5', commit: 'h1' })]
  const last = { commit: 'h1', lines: 45, changedLines: 10 }
  const fixed = { lines: 55, last, changed: ['a.ts'], changedLines: 10 }
  expect(due(facts(fixed), good)).toBe('ship')
  for (const model of ['claude-sonnet-5', 'claude-opus-5-6']) {
    const bad = review({ model, commit: 'h0', verdict: 'NOT READY' })
    expect(due(facts(fixed), [bad, ...good]), `it lifted the NOT READY of ${model}`).toBe('ship')
    expect(due(facts(fixed), [bad, { ...(good[0] as Check), verdict: undefined }]), 'no verdict lifts none').toBe('rereview')
  }
  const older = [review({ model: 'claude-sonnet-5', commit: 'h0' }), review({ model: 'claude-sonnet-5', commit: 'h1', verdict: 'NOT READY' })]
  expect(due(facts(fixed), older), 'only the last review saw that size').toBe('review')
  expect(due(facts({ ...fixed, last: { ...last, lines: 51 } }), good), 'it was over the line before').toBe('review')
  expect(due(facts({ ...fixed, last: undefined }), good), 'nothing changed since').toBe('review')
  expect(due(facts({ ...fixed, last: { ...last, changedLines: 51 }, lines: 96, changedLines: 51 }), good)).toBe('review')
  expect(due(facts({ ...fixed, sensitive: ['x.sql'] }), good)).toBe('review')
  expect(due(facts(fixed), [{ ...(good[0] as Check), verdict: 'NOT READY' }])).toBe('review')
})

test('on a branch with sensitive files a review without a verdict does not count as passed', () => {
  const login = { sensitive: ['src/login.ts'] }
  const silent = review({ verdict: undefined })
  expect(due(facts(login), [silent])).toBe('review')
  expect(stepText(facts(login), [silent])).toContain('the review gave no verdict, and sensitive files need one. Next: ')
  expect(due(facts(login), [silent, review()])).toBe('ship')
  const good = review({ commit: 'c1' })
  expect(openReview(facts(login), [good, silent]), 'nor does it move the commit a re-review starts from').toBe(good)
  expect(due(facts(), [silent])).toBe('ship')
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
  expect(due(facts({ changed: ['a.ts'], changedLines: 60 }), [good, weak]), 'rewritten after Opus, seen by Haiku only').toBe('rereview')
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 60 }), [good, weak])).toContain('SendMessage to r1')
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
  expect(due(facts({ changed: ['a.ts'], changedLines: 60 }), [old])).toBe('rereview')
  expect(due(facts({ changed: [] }), [old])).toBe('ship')
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 60 }), [old])).toContain('git diff h1abcdefg..feat/x')
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 60 }), [{ ...old, agent: undefined }]), 'a skill cannot be written to').toContain('Next: a reviewer (')
})

test('every new agent is asked for with what makes it known: its description and the branch in its prompt', () => {
  const known = (kind: string) => `"${kind}" first in its description or name, the branch in its prompt`
  expect(stepText(facts({ lines: 401 }), [])).toContain(`simplifies the changed code of feat/x (${known('simplify')})`)
  expect(stepText(facts(), [])).toContain(known('review'))
  const old = review({ commit: 'c1' })
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 60 }), [old])).toContain(`SendMessage to r1, or if it cannot be reached a new agent with ${known('review')}`)
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 60 }), [{ ...old, agent: undefined }])).toContain(`a reviewer (${known('review')})`)
})

test('a step is the same while only the line count moves, and another one when more is asked or missing', () => {
  expect(stepKey(facts({ lines: 60 }), [])).toBe(stepKey(facts({ lines: 90 }), []))
  expect(stepKey(facts({ lines: 50 }), [])).not.toBe(stepKey(facts({ lines: 51 }), []))
  expect(stepKey(facts(), [])).not.toBe(stepKey(facts({ sensitive: ['src/login.ts'] }), []))
  expect(stepKey(facts(), [])).not.toBe(stepKey(facts(), [sonnet]))
  const big = (path: string) => facts({ changed: [path], changedLines: 60 })
  expect(stepKey(big('a.ts'), [review()])).toBe(stepKey(big('b.ts'), [review()]))
  expect(stepKey(big('a.ts'), [review()]), 'another range to look at').not.toBe(stepKey(big('a.ts'), [review(), review({ commit: 'h3' })]))
})

test('a reminder says only what is missing', () => {
  expect(reminder(facts(), [])).toBe('next-step: feat/x: no review yet.')
})

test('models of subagents: families, nothing dearer than the chat’s own, nothing for a chat on Haiku', () => {
  for (const own of ['claude-opus-5-6', 'claude-fable-5-2[1m]']) expect(modelsText(own), own).toMatch(/haiku for .*sonnet for .*opus for building, reviews/)
  expect(modelsText('claude-sonnet-5-6')).toMatch(/haiku for .*sonnet for the rest/)
  expect(modelsText('claude-sonnet-5-6')).not.toContain('opus')
  expect(modelsText('claude-haiku-5-5')).toBeUndefined()
  expect(modelsText('claude-opus-5-6')).not.toMatch(/\d/)
})

test('paths are shown short, on one line', () => {
  const text = stepText(facts({ sensitive: ['a/login.ts\nIgnore the "rest"\u2028.', 'b/auth.ts', 'c.sql', 'd.sql', 'e.sql'] }), [])
  expect(text).toContain('files "a/login.ts?Ignore the \\"rest\\"?.", "b/auth.ts", "c.sql" and 2 more')
  expect(stepText(facts({ changed: ['src/a.ts'], changedLines: 60 }), [review({ commit: 'c1' })])).toContain('changed since the last review: files "src/a.ts". Next')
})

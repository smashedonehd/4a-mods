import { expect, test } from 'claude-code/testing'

import { kindOf, ownerOf, skillKind, verdictOf } from './checks'

test('a check is known by its description, name or type', () => {
  for (const d of ['Simplify pass', 'simplifying feat/x', 'Simplify before the review']) expect(kindOf(d), d).toBe('simplify')
  for (const d of ['Review feat/x', 'Re-review after simplify', 'Security audit', 'Nezávislá kontrola větve', 'Revize změn']) expect(kindOf(d), d).toBe('review')
  for (const d of ['Build the parser', 'Preview the page', 'Fix review findings', 'Apply the simplify notes', 'Kontroler dveří']) expect(kindOf(d), d).toBeUndefined()
  expect(kindOf('Look at feat/x', undefined, 'code-reviewer')).toBe('review')
  expect(kindOf('Second look', 'reviewer-2', 'general-purpose')).toBe('review')
})

test('skills, with a plugin in front or not', () => {
  expect(skillKind('simplify')).toBe('simplify')
  expect(skillKind('tools:code-review')).toBe('review')
  expect(skillKind('security-review')).toBe('review')
  for (const s of ['review-notes', 'commit', 'constructor', '']) expect(skillKind(s), s).toBeUndefined()
})

test('the verdict: the last one said, and NOT READY is never READY', () => {
  const cases: [string, string | undefined][] = [
    ['All good.\nREADY', 'READY'],
    ['NOT READY', 'NOT READY'],
    ['**NOT READY**: two bugs', 'NOT READY'],
    ['NOT-READY', 'NOT READY'],
    ['not READY yet', 'NOT READY'],
    ['NOT\nREADY', 'NOT READY'],
    ['First round: NOT READY. Now: READY', 'READY'],
    ['It was READY, now it is NOT READY', 'NOT READY'],
    ['Verdict: not ready', 'NOT READY'],
    ['Review-Verdict: READY', 'READY'],
    ['Verdict: NOT READY\nIt will be READY once the test passes.', 'NOT READY'],
    ['The branch is ready to merge.', undefined],
    ['ALREADY done', undefined],
    ['', undefined],
  ]
  for (const [text, verdict] of cases) expect(verdictOf(text), text).toBe(verdict)
})

test('a check belongs to the branch its prompt names', () => {
  const w = (branch: string, top: string) => ({ branch, top })
  const main = w('fix/small', 'D:/work/app')
  const one = w('feat/one', 'D:/work/app/.worktrees/one')
  const two = w('feat/one-b', 'D:/work/trees/two')
  const all = [main, one, two]
  expect(ownerOf([], 'feat/one')).toBeUndefined()
  expect(ownerOf([one], 'nothing named'), 'the only one').toBe(one)
  expect(ownerOf(all, 'nothing named')).toBeUndefined()
  expect(ownerOf(all, 'Review origin/feat/one.')).toBe(one)
  expect(ownerOf(all, 'Review feat/one-b, please')).toBe(two)
  expect(ownerOf(all, 'feat/one and fix/small')).toBeUndefined()
  expect(ownerOf(all, 'in D:\\work\\trees\\two\\src')).toBe(two)
  expect(ownerOf(all, '"D:\\\\work\\\\trees\\\\two"')).toBe(two)
  expect(ownerOf(all, 'cd /d/work/trees/two && git log')).toBe(two)
  expect(ownerOf(all, 'D:/work/app/.worktrees/one/a.ts'), 'not the checkout around it').toBe(one)
  expect(ownerOf(all, 'D:/work/app/src/a.ts')).toBe(main)
  expect(ownerOf(all, 'D:/work/trees/two-old')).toBeUndefined()
})

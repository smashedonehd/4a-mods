import { expect, test } from 'claude-code/testing'

import { kindOf, namedIn, sessionKind, skillKind, verdictOf } from './checks'

test('a check is known by its description, name or type', () => {
  for (const d of ['Simplify pass', 'simplifying feat/x', 'Simplify before the review']) expect(kindOf(d), d).toBe('simplify')
  for (const d of ['Review feat/x', 'Re-review after simplify', 'Security audit', 'Nezávislá kontrola větve', 'Revize změn']) expect(kindOf(d), d).toBe('review')
  for (const d of ['Build the parser', 'Preview the page', 'Fix review findings', 'Apply the simplify notes', 'Kontroler dveří']) expect(kindOf(d), d).toBeUndefined()
  expect(kindOf('Look at feat/x', undefined, 'code-reviewer')).toBe('review')
  expect(kindOf('Second look', 'reviewer-2', 'general-purpose')).toBe('review')
})

test('a session is a check by the first word of its name only', () => {
  for (const n of ['Review feat/x', 'Re-review feat/x', 'Rereview', '"review" x']) expect(sessionKind(n), n).toBe('review')
  expect(sessionKind('Simplify feat/x')).toBe('simplify')
  for (const n of ['', 'Docker Audit', 'Audit ERP', 'Security review', 'Preview the page', 'Please review it', 'Fix review findings']) expect(sessionKind(n), n).toBeUndefined()
})

test('a very long line is read at once', () => {
  const started = Date.now()
  for (const line of ['1', 'a', 'a ', '* ', 'NOT ', 'verdict ', '1:']) expect(verdictOf(line.repeat(200_000)), line).toBeUndefined()
  expect(verdictOf(`${'1'.repeat(200_000)}\nVerdict: NOT READY`)).toBe('NOT READY')
  expect(Date.now() - started).toBeLessThan(2_000)
})

test('builders are no reviewers, and the simplify skill’s reviewers simplify', () => {
  for (const d of [
    'Build review gate', 'Add review comments', 'Create the audit log', 'Write review tests', 'Writing the review page', 'Extend review rules', 'Update review docs', 'Refactor review code', 'Remove the audit table',
    'Task 3: Build the review gate', 'Address review', 'Přidej kontrolu vstupu', 'Vytvoř revizní tabulku', 'Napiš testy ke kontrole', 'Doplnění kontroly', 'Uprav kontrolu',
  ]) {
    expect(kindOf(d), d).toBeUndefined()
  }
  for (const d of ['Reuse review', 'Efficiency review', 'Altitude review', 'Simplification review']) expect(kindOf(d), d).toBe('simplify')
  for (const d of ['Fixes re-review', 'Fix-check: review feat/x', 'Review: add tests', 'Additional review', 'Implementation review', 'Integration review', 'Correctness review', 'Design review', 'Review of the update', 'Review efficiency of feat/x']) expect(kindOf(d), d).toBe('review')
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
    ['Verdict: NOT READY\n1. A bug\nWith 1 fixed the verdict is READY.', 'NOT READY'],
    ['Verdict: NOT READY (the last round was READY)', 'NOT READY'],
    ['Verdict: READY (the last round was NOT READY)', 'READY'],
    ['NOT YET READY', 'NOT READY'],
    ['**Final** verdict: NOT READY\nThen READY', 'NOT READY'],
    ['Verdikt: NOT READY\nPo opravě bude READY.', 'NOT READY'],
    ['**Závěrečný verdikt:** NOT READY\nThen READY', 'NOT READY'],
    ['## Final Review-Verdict: NOT READY\nThen READY', 'NOT READY'],
    ['Verdict: NOT READY\n\nSecond round\nVerdict: READY', 'READY'],
    ['Verdict:\n\n**NOT READY**\nOnce fixed it is READY.', 'NOT READY'],
    ['READY\nMy verdict on the tests: they are fine.', 'READY'],
    ['Verdict: NOT READY\nPrevious verdict: READY', 'NOT READY'],
    ['NOT READY\nPrevious verdict: READY', 'NOT READY'],
    ['Earlier verdict:\nNOT READY\n\nREADY\n\nThanks.', 'READY'],
    ['READY\nLast round’s verdict: NOT READY', 'READY'],
    ["Verdict: READY\n- The last round's verdict: NOT READY", 'READY'],
    ['Verdikt: READY\nPředchozí verdikt: NOT READY', 'READY'],
    ['READY\n**Minulý verdikt:** NOT READY', 'READY'],
    ['Previous verdict: READY, now NOT READY', 'NOT READY'],
    [`${'A long paragraph. '.repeat(30)}NOT READY`, 'NOT READY'],
    ['Verdict: not quite ready', 'NOT READY'],
    ["Verdict: isn't ready", 'NOT READY'],
    ['Verdict: isn’t yet READY', 'NOT READY'],
    ['Verdikt: není READY', 'NOT READY'],
    ['**Verdict:** cannot be called ready', 'NOT READY'],
    ['Verdict: NOT_READY', 'NOT READY'],
    ['Verdict: not a single finding, READY', 'READY'],
    ['Verdict: nothing found, ready', 'READY'],
    ["feat/x isn't READY", 'NOT READY'],
    ['It is not blocked any more. READY', 'READY'],
    ['The branch is ready to merge.', undefined],
    ['ALREADY done', undefined],
    ['', undefined],
  ]
  for (const [text, verdict] of cases) expect(verdictOf(text), text).toBe(verdict)
})

test('the branch a prompt names, by name or folder', () => {
  const w = (branch: string, top?: string, over = {}) => ({ repo: 'R', branch, top, isBase: false, ...over })
  const dev = w('dev', 'D:/work/app', { isBase: true })
  const main = w('main')
  const docs = w('docs')
  const small = w('fix/small', 'D:/work/small')
  const one = w('feat/one', 'D:/work/app/.worktrees/one')
  const two = w('feat/one-b', 'D:/work/trees/two')
  const inside = w('feat/in', 'D:/work/small/.trees/in')
  const all = [dev, main, docs, small, one, two, inside, w('feat/remote', undefined, { isRemote: true })]
  const cases: [string, unknown][] = [
    ['nothing named, in the main checkout, docs too', undefined],
    ['Review origin/feat/one.', one],
    ['Review feat/one-b, please', two],
    ['git diff main..feat/one', one],
    ['git diff origin/main...feat/one', one],
    ['feat/one and fix/small', null],
    ['feat/one in D:/work/app/.worktrees/one, branched off fix/small', one],
    ['the branch docs', docs],
    ['Review `docs`', docs],
    ['in D:\\work\\trees\\two\\src', two],
    ['"D:\\\\work\\\\trees\\\\two"', two],
    ['cd /d/work/trees/two && git log', two],
    ['D:/work/app/.worktrees/one/a.ts', one],
    ['D:/work/trees/two, never D:/work/app', two],
    ['D:/work/app/src/a.ts', null],
    ['D:/work/trees/two and D:/work/small', null],
    ['D:/work/small/.trees/in/a.ts', inside],
    ['Review origin/feat/remote', null],
    ['feat/remote in D:/work/small', null],
    ['D:/work/trees/two-old', undefined],
  ]
  for (const [text, found] of cases) expect(namedIn(all, text), text).toBe(found as never)
  expect(namedIn([], 'feat/one')).toBeUndefined()
  const twin = w('feat/one', 'D:/other', { repo: 'S' })
  expect(namedIn([one, twin], 'feat/one')).toBe(null)
  expect(namedIn([one, twin], 'feat/one', 'S'), 'the repository at hand').toBe(twin)
})

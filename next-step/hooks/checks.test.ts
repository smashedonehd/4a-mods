import { expect, test } from 'claude-code/testing'

import { kindOf, nameIn, namedIn, namesPr, notesIn, renamedIn, sessionKind, skillKind, verdictOf } from './checks'

test('a check is known by its description, name or type', () => {
  for (const d of ['Simplify pass', 'simplifying feat/x', 'Simplify before the review']) expect(kindOf(d), d).toBe('simplify')
  for (const d of ['Review feat/x', 'Re-review after simplify', 'Security audit', 'Nezávislá kontrola větve', 'Revize změn']) expect(kindOf(d), d).toBe('review')
  for (const d of ['Build the parser', 'Preview the page', 'Fix review findings', 'Apply the simplify notes', 'Kontroler dveří']) expect(kindOf(d), d).toBeUndefined()
  expect(kindOf('Look at feat/x', undefined, 'code-reviewer')).toBe('review')
  expect(kindOf('Second look', 'reviewer-2', 'general-purpose')).toBe('review')
})

test('a session is a check by the first word of its name only', () => {
  for (const n of ['Review feat/x', 'Re-review: feat/x', 'Rereview', '"review" x']) expect(sessionKind(n), n).toBe('review')
  expect(sessionKind('Simplify feat/x')).toBe('simplify')
  for (const n of ['', 'Reviews page', 'Reviewer app', 'Review-tool', 'Simplifying it', 'Docker Audit', 'Audit ERP', 'Security review', 'Preview the page', 'Please review it', 'Fix review findings']) expect(sessionKind(n), n).toBeUndefined()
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
    ['First round: NOT READY. Now: READY', 'NOT READY'],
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
    ['Verdict: not *quite* ready', 'NOT READY'],
    ['Verdict: the branch is not ready', 'NOT READY'],
    ['Verdict: ✅ **READY**', 'READY'],
    ['Verdict: far from ready', undefined],
    ['Verdict: not a single finding, READY', undefined],
    ['Verdict: blocked by one finding\nThe tests are READY', undefined],
    ['NOT READY\nVerdict: see above', 'NOT READY'],
    ['Verdict: READY once the two findings are fixed', undefined],
    ['Verdict: READY. After the merge, watch the log.', 'READY'],
    ['feat/x is READY once the findings are fixed.', undefined],
    ['Once the findings are fixed, feat/x is READY.', undefined],
    ['feat/x bude READY, až se to opraví.', undefined],
    ['The first round was READY.\nfeat/x is READY as soon as that is fixed.', undefined],
    ['NOT READY\nIt is READY when that is fixed.', 'NOT READY'],
    ['feat/x is far from READY', undefined],
    ['When it runs twice nothing breaks. READY', 'READY'],
    ["feat/x isn't READY", 'NOT READY'],
    ['It is not blocked any more. READY', 'READY'],
    ['The branch is ready to merge.', undefined],
    ['ALREADY done', undefined],
    ['', undefined],
    ['Verdict: with that open this branch is NOT\nREADY.', 'NOT READY'],
    ['Review-Verdict: **NOT**\n**READY**\n\nTwo findings.', 'NOT READY'],
    ['Verdict:\n\nNOT\nREADY', 'NOT READY'],
    ['Verdict: one thing I did not\nVerdict: READY', 'READY'],
    ['Previous verdict: NOT\nREADY', 'NOT READY'],
    // Alone on its line it weighs like a label, wherever it stands
    ['**NOT READY**\n\nI changed nothing.\n- In the lab: note, NOT READY, fix, READY from the same reviewer.', 'NOT READY'],
    ['A reviewer said NOT READY, another one READY, and the lock stays.\n\n**READY**', 'READY'],
    ['READY.\n\nThe rule was "NOT READY only for a real bug".', 'READY'],
    ['## NOT READY\n\nThen the second round.\n\n## READY', 'READY'],
    ['READY\n\nVerdict: NOT READY', 'NOT READY'],
    ['Verdict: NOT READY\n\nWhat the gate prints:\n```\nREADY\n```', 'NOT READY'],
    ['Verdict: NOT READY\n\n```\nnpm test\n```\n\nFixed and looked at again.\n\nREADY', 'READY'],
    ['The first round was NOT READY.\n\n```\nREADY\n```', 'READY'],
    ['Verdict: NOT READY\n\nThe fix was looked at.\n\n✅ READY', 'READY'],
    ['READY?\nNo: NOT READY, for two bugs.', 'NOT READY'],
    // Without either, a refusal stands: the READY beside it tells of another time, or of what comes after the fix
    ['**Re-review of a..b: NOT READY.** One finding blocks it.\nWith it fixed, I would call it READY.', 'NOT READY'],
    ['## Verdict for PR 5: NOT READY\nIt has no `Review-Verdict: READY` line.', 'NOT READY'],
    ['fix/a: NOT READY. A timeout is missing.\nfix/b: READY', 'NOT READY'],
  ]
  for (const [text, verdict] of cases) expect(verdictOf(text), text).toBe(verdict)
})

test('a session is asked about the one branch named by its own name, never by a path', () => {
  const w = (branch: string, top?: string, over = {}) => ({ repo: 'R', branch, top, isBase: false, ...over })
  const one = w('feat/one', 'D:/work/one')
  const all = [w('dev', 'D:/work/app', { isBase: true }), one, w('fix-two', 'D:/work/fix-two'), w('feat/far', undefined, { isRemote: true })]
  for (const text of ['Review feat/one', 'Review origin/feat/one against dev', 'feat/one, in D:/work/fix-two']) expect(nameIn(all, text), text).toBe(one as never)
  for (const text of ['Read D:/work/one/brief.md', 'Read D:\\work\\fix-two\\brief.md', 'Read ../fix-two/brief.md', 'Review feat/one and fix-two', 'Review feat/zzz', 'Review origin/feat/far', 'Review PR 12', '']) {
    expect(nameIn(all, text), text).toBeUndefined()
  }
  expect(nameIn([one, w('feat/one', undefined, { repo: 'S' })], 'Review feat/one'), 'in two repositories').toBeUndefined()
})

test('a pull request by its number', () => {
  for (const t of ['Review PR 12', 'Review PR #12.', 'the pull request 12', 'https://github.com/o/r/pull/12', '12', '#12']) expect(namesPr(t), t).toBe(true)
  for (const t of ['', 'Review the 12 files', 'git pull', 'APR 12', 'Fix it in 2 steps']) expect(namesPr(t), t).toBe(false)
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
  // To a check that ran before
  for (const text of ['Look again, in D:/work/trees/two now.', 'PR 12 is fixed']) expect(renamedIn(all, text, 'R'), text).toBeUndefined()
  for (const [text, found] of [['feat/one-b is fixed', two], ['feat/one and fix/small', null], ['origin/feat/remote', null]] as const) expect(renamedIn(all, text, 'R'), text).toBe(found)
  for (const [text, found] of [['feat/one', one], ['feat/one in D:/other', twin]] as const) expect(renamedIn([one, twin], text, 'R'), text).toBe(found)
})

test('Claude’s own folder names its branch like any other; what may be a note in it is told apart from what is used there', () => {
  const w = (branch: string, top: string, repo = 'R') => ({ repo, branch, top, isBase: false })
  const home = w('main', 'C:/Users/u/.claude', 'H')
  const inside = w('fix/h', 'C:/Users/u/.claude/worktrees/h', 'H')
  const one = w('feat/one', 'D:/work/one')
  const all = [home, inside, one]
  expect(namedIn(all, 'Review C:/Users/u/.claude/hooks/a.py, all of it.')).toBe(home)
  expect(namedIn(all, 'Review C:/Users/u/.claude/hooks/a.py. It came from D:/work/one.')).toBe(null)
  expect(namedIn(all, 'Read C:/Users/u/.claude/notes/BRIEF.md. Review feat/one.')).toBe(one)
  expect(namedIn(all, 'Look at C:\\Users\\u\\.claude\\worktrees\\h\\hooks')).toBe(inside)
  const paths = (text: string, top = home.top) => notesIn(text, top).map(n => n.path)
  for (const text of ['Read C:/Users/u/.claude/notes/x/BRIEF.md.', 'Read "C:\\Users\\u\\.claude\\notes\\x\\BRIEF.md"', '{"file":"c:\\\\users\\\\u\\\\.claude\\\\notes\\\\x\\\\BRIEF.md"}', 'cat /c/Users/u/.claude/notes/x/BRIEF.md, then']) expect(paths(text), text).toEqual(['notes/x/BRIEF.md'])
  expect(paths('C:/Users/u/.claude/skills/x/run.py, C:/Users/u/.claude/hooks/a.py and C:/Users/u/.claude/agents')).toEqual([])
  expect(paths('D:/work/one/notes/a.md', one.top), 'any other folder has none').toEqual([])
  expect(notesIn('In /home/u/.claude/plans/a.md', '/home/u/.claude')).toEqual([{ said: '/home/u/.claude/plans/a.md', path: 'plans/a.md' }])
})

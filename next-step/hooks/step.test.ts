import { expect, test } from 'claude-code/testing'

import { due, isForLater, isLocked, isPressing, isQuiet, lockText, modelsText, once, openReview, passRanges, reminder, stepKey, stepText, type Check, type Facts } from './step'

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

test('simplify: over 400 code lines, before the review', () => {
  expect(due(facts({ lines: 400 }), [])).toBe('review')
  expect(due(facts({ lines: 401 }), [])).toBe('simplify')
  expect(due(facts({ lines: 401 }), [review({ verdict: 'NOT READY', commit: 'h1' })]), 'before the re-review').toBe('simplify')
  expect(due(facts({ lines: 401 }), [simplify])).toBe('review')
  expect(due(facts({ lines: 401 }), [simplify, review()])).toBe('ship')
})

const passed = (lines: number, over: Partial<Facts> = {}, fixes: number[] = []) => facts({ lines: 1000, sincePass: { lines, fixes }, ...over })

test('simplify comes back: over 400 new lines at once, over 200 before the merge of a branch over 400', () => {
  const done = [simplify, review()]
  for (const [lines, whole, step, pressing] of [
    [401, 1000, 'simplify', true],
    [400, 1000, 'simplify', false],
    [201, 1000, 'simplify', false],
    [200, 1000, 'ship', false],
    [201, 400, 'ship', false],
    [401, 400, 'simplify', true],
  ] as const) {
    const f = passed(lines, { lines: whole })
    expect([due(f, done), isPressing(f, done)], `${lines} new of ${whole}`).toEqual([step, pressing])
  }
  expect(isPressing(facts({ lines: 401 }), []), 'the first pass').toBe(true)
  expect(due(facts({ lines: 1000 }), done), 'the commit of the pass is gone').toBe('ship')
})

test('fixes after a review ask for no simplify pass, unless they are a piece of work themselves', () => {
  const done = [simplify, review()]
  expect(due(passed(200, {}, [250]), done)).toBe('ship')
  expect(due(passed(201, {}, [250]), done)).toBe('simplify')
  expect(due(passed(190, {}, [100, 100]), done), 'two rounds').toBe('ship')
  expect(due(passed(0, {}, [400]), done)).toBe('ship')
  expect(due(passed(0, {}, [401]), done)).toBe('simplify')
  expect(stepText(passed(100, {}, [401, 50]), done), 'only the large round').toContain('501 code lines are new')
})

test('which changes since a pass are fixes: from a NOT READY to the next verdict', () => {
  const bad = (commit: string) => review({ verdict: 'NOT READY', commit })
  const pass = (commit: string): Check => ({ ...simplify, commit })
  expect(passRanges(facts(), [review()])).toBeUndefined()
  expect(passRanges(facts(), [pass('p0'), bad('c1'), pass('p1')]), 'refused before the last pass, fixed after it').toEqual({ from: 'p1', work: [], fixes: [{ from: 'p1', to: undefined }] })
  expect(passRanges(facts(), [bad('c0'), review({ commit: 'c1' }), pass('p1')])).toEqual({ from: 'p1', work: [{ from: 'p1', to: undefined }], fixes: [] })
  expect(passRanges(facts(), [pass('p1'), bad('c1'), review({ commit: 'c2', verdict: undefined }), bad('c3'), review({ commit: 'c4' }), bad('c5')])).toEqual({
    from: 'p1',
    work: [{ from: 'p1', to: 'c1' }, { from: 'c4', to: 'c5' }],
    fixes: [{ from: 'c1', to: 'c3' }, { from: 'c3', to: 'c4' }, { from: 'c5', to: undefined }],
  })
  expect(passRanges(facts(), [pass('p1'), review({ commit: 'c1' }), review({ commit: 'c2' })]), 'a READY that lifts nothing splits nothing').toEqual({ from: 'p1', work: [{ from: 'p1', to: undefined }], fixes: [] })
})

/** A look from one time to another. */
const seen = (commit: string, verdict: Check['verdict'], begun: number, done: number) => review({ commit, verdict, begun, done })
/** The same by another reviewer. */
const another = (...look: Parameters<typeof seen>) => ({ ...seen(...look), agent: 'r2' })

test('looks at the same time: what overlaps with a refusal ends no fix, what began during a pass begins where that ended', () => {
  const pass = { ...simplify, commit: 'p1', begun: 10, done: 20 }
  const fixing = { from: 'p1', work: [{ from: 'p1', to: 'c1' }], fixes: [{ from: 'c1', to: undefined }] }
  expect(passRanges(facts(), [pass, seen('c1', 'NOT READY', 30, 40), another('c1', 'READY', 31, 41)])).toEqual(fixing)
  expect(passRanges(facts(), [pass, seen('c1', 'NOT READY', 30, 40), seen('c2', 'READY', 40, 50)])?.fixes, 'one after it does').toEqual([{ from: 'c1', to: 'c2' }])
  expect(passRanges(facts(), [pass, seen('c0', 'NOT READY', 19, 40)])).toEqual({ from: 'p1', work: [], fixes: [{ from: 'p1', to: undefined }] })
  expect(passRanges(facts(), [seen('c0', 'NOT READY', 1, 5), another('c0', 'READY', 2, 6), pass])?.fixes, 'before the pass too').toEqual([{ from: 'p1', to: undefined }])
  expect(passRanges(facts(), [seen('c0', 'NOT READY', 1, 5), pass, another('c0', 'READY', 2, 21)])?.fixes).toEqual([{ from: 'p1', to: undefined }])
})

test('the one that refused lifts its own refusal whenever it began; two that nobody can name are not the same one', () => {
  const bad = seen('c1', 'NOT READY', 1, 10)
  const good = seen('h2', 'READY', 1, 20)
  expect(due(facts(), [bad, good])).toBe('ship')
  expect(due(facts(), [{ ...bad, agent: undefined, session: 's1' }, { ...good, agent: undefined, session: 's1' }])).toBe('ship')
  for (const other of [{ agent: 'r2' }, { agent: undefined }, { agent: undefined, session: 's1' }]) expect(due(facts(), [bad, { ...good, ...other }])).toBe('rereview')
  expect(due(facts(), [{ ...bad, agent: undefined }, { ...good, agent: undefined }])).toBe('rereview')
  expect(due(facts(), [{ ...bad, agent: undefined, session: 's1' }, { ...good, agent: undefined, session: 's2' }])).toBe('rereview')
})

test('a READY lifts a refusal only when it began after that was reported', () => {
  const bad = seen('c1', 'NOT READY', 1, 10)
  expect(due(facts({ head: 'c1' }), [bad, another('c1', 'READY', 2, 11)])).toBe('fix')
  expect(stepText(facts({ head: 'c1' }), [bad, another('c1', 'READY', 2, 11)])).toContain('a review said NOT READY, and a READY that began before that does not lift it. Next: fix')
  expect(stepText(facts(), [bad, another('h2', 'READY', 9, 11)])).toContain('a review said NOT READY, and a READY that began before that does not lift it. Next: the same reviewer')
  expect(due(facts(), [bad, seen('h2', 'READY', 10, 20)])).toBe('ship')
  expect(due(facts({ head: 'c1' }), [seen('c1', 'READY', 2, 9), bad]), 'the refusal came last').toBe('fix')
  expect(due(facts(), [bad, seen('h2', 'NOT READY', 10, 20), another('h2', 'READY', 15, 25)]), 'a later refusal').toBe('fix')
  expect(due(facts(), [bad, seen('c1', 'READY', 2, 11), seen('h2', 'READY', 12, 20)]), 'the look after the fix').toBe('ship')
  for (const old of [review({ commit: 'c1', verdict: 'NOT READY' }), bad]) expect(due(facts(), [old, review()]), 'no times, as in records of 0.2.1').toBe('ship')
  expect(due(facts(), [review({ commit: 'c1', verdict: 'NOT READY' }), seen('h2', 'READY', 1, 2)])).toBe('ship')
})

test('what a review refused is fixed first; whatever waits over 400 lines makes the step pressing', () => {
  const bad = (commit: string) => [simplify, review({ commit, verdict: 'NOT READY' })]
  const step = (f: Facts, checks: Check[]) => [due(f, checks), isPressing(f, checks), isForLater(f, checks)]
  expect(step(passed(201), bad('h2')), 'nothing fixed yet').toEqual(['fix', false, false])
  expect(step(passed(401), bad('h2')), 'a pass waits behind it').toEqual(['fix', true, false])
  expect(step(facts({ lines: 401 }), bad('h2').slice(1)), 'the first pass too').toEqual(['fix', true, false])
  expect(step(passed(201), bad('h1')), 'a refusal is no matter for later').toEqual(['simplify', false, false])
  expect(step(passed(201), [simplify]), 'the first review waits behind the pass').toEqual(['simplify', true, false])
  expect(step(passed(201, { changedLines: 401, changed: ['a.ts'] }), [simplify, review({ commit: 'h1' })]), 'a re-review does').toEqual(['simplify', true, false])
  expect(step(passed(201, { changedLines: 400, changed: ['a.ts'] }), [simplify, review({ commit: 'h1' })])).toEqual(['simplify', false, true])
  expect(due(passed(201), [simplify, { ...sonnet, verdict: 'NOT READY' }]), 'refused by one too weak to approve').toBe('fix')
  expect(due(facts(), [{ ...sonnet, verdict: 'NOT READY', commit: 'h1' }]), 'its finding is fixed: now one that may approve').toBe('review')
  expect(isPressing(facts({ lines: 401, skipped: 'h2' }), [])).toBe(false)
  expect(stepText(passed(201), [simplify]), 'the whole branch, as only the review presses').toContain('Before you go on: one agent on Sonnet simplifies all the changed code of feat/x (')
})

test('the order for a simplify pass: the new code during the work, the whole branch first and last, compared with the project', () => {
  const later = [{ ...simplify, commit: 'p1abcdefghijk' }, review()]
  const now = stepText(passed(450), later, 'When finished')
  expect(now).toContain('450 code lines are new since the last simplify pass. Before you go on: one agent on Sonnet simplifies the new code of feat/x, `git diff p1abcdefg..feat/x`, ("simplify" first')
  expect(stepText(passed(250), later, 'When finished')).toContain('250 code lines are new since the last simplify pass. When finished: one agent on Sonnet simplifies all the changed code of feat/x (')
  for (const text of [now, stepText(facts({ lines: 401 }), [])]) {
    for (const part of ['commits its changes itself', 'every new function, component and type with the whole project, the rest of the branch included', 'is it there already', 'done in another way', 'fit the code around it', 'uses what is there', "edits only this branch's code", 'reports what older code would need', 'lists what it compared each with']) expect(text).toContain(part)
  }
})

test('reviews by pieces: a first one or a re-review over 400 lines is due before going on, a smaller one only before the merge', () => {
  const good = [simplify, review({ commit: 'c1' })]
  const bad = [simplify, review({ commit: 'c1', verdict: 'NOT READY' })]
  const since = (changedLines: number, over: Partial<Facts> = {}) => passed(0, { changed: ['a.ts'], changedLines, ...over })
  const state = (f: Facts, checks: Check[]) => [due(f, checks), isPressing(f, checks), isForLater(f, checks)]
  expect(state(since(50), good)).toEqual(['ship', false, false])
  expect(state(since(51), good)).toEqual(['rereview', false, true])
  expect(state(since(400), good)).toEqual(['rereview', false, true])
  expect(state(since(401), good)).toEqual(['rereview', true, false])
  expect(state(since(1, { sensitive: ['a.ts'] }), good), 'a sensitive file').toEqual(['rereview', false, true])
  expect(state(since(1), bad), 'a NOT READY is no matter for later').toEqual(['rereview', false, false])
  expect(state(since(0), [simplify]), 'the first review of a large branch').toEqual(['review', true, false])
  expect(state(facts({ lines: 400 }), [])).toEqual(['review', false, false])
  expect(state(passed(201), good)).toEqual(['simplify', false, true])
  expect(stepText(since(401), good, 'When finished')).toContain('Before you go on: the same reviewer')
  expect(stepText(since(400), good, 'When finished')).toContain('When finished: the same reviewer')
})

/** Every mix of sizes, files and checks. */
const states = function* (): Generator<[Facts, Check[]]> {
  const looks = [[], [review()], [review({ verdict: 'NOT READY' })], [review({ commit: 'c1', verdict: 'NOT READY' })], [review({ verdict: undefined })], [sonnet], ...[1, 5].flatMap(begun => ['c1', 'h2'].map(commit => [seen(commit, 'NOT READY', 1, 5), another('h2', 'READY', begun, 9)]))]
  for (const lines of [0, 50, 51, 400, 401])
    for (const pass of [undefined, 0, 200, 201, 401])
      for (const changedLines of [0, 50, 51, 401])
        for (const sensitive of [[], ['a.ts']])
          for (const over of [{}, { skipped: 'h2' }, { skipped: 'h1' }, { merged: 'h2' }, { ahead: 0 }, { base: undefined }] as Partial<Facts>[])
            for (const look of looks)
              yield [facts({ lines, changedLines, changed: changedLines ? ['a.ts'] : [], sensitive, sincePass: pass === undefined ? undefined : { lines: pass, fixes: pass === 200 ? [401] : [] }, ...over }), [...(pass === undefined ? [] : [simplify]), ...look]]
}

test('the text says to ship exactly when the lock lets the merge through', () => {
  const seen = new Set<string>()
  for (const [f, checks] of states()) {
    const step = due(f, checks)
    seen.add(step)
    if (step === 'none') expect(isLocked(f, checks)).toBe(false)
    else expect(stepText(f, checks).includes('push, PR and merge as'), JSON.stringify([f, checks])).toBe(!isLocked(f, checks))
  }
  expect([...seen].sort()).toEqual(['fix', 'none', 'rereview', 'review', 'ship', 'simplify'])
})

test('what the person let through is shipped at that commit only', () => {
  expect(due(facts({ skipped: 'h2' }), [])).toBe('ship')
  expect(stepText(facts({ skipped: 'h2' }), [])).toContain('the person lets it be merged as it is. Next: push, PR and merge')
  expect(due(facts({ skipped: 'h1' }), [])).toBe('review')
  expect(due(facts({ skipped: 'h2', merged: 'h2' }), [])).toBe('none')
})

test('doing what is asked ends in a merge, also when a pass rewrites 500 lines and a fix 250', () => {
  // A branch as a row of commits with the lines each changed; a check stands at the commit it saw
  for (const work of [40, 450, 2500])
    for (const rewrite of [0, 60, 500])
      for (const fix of [10, 250, 400])
        for (const refusals of [0, 1, 3]) {
          const commits = [work]
          const checks: Check[] = []
          const at = (c: string) => Number(c.slice(1))
          const between = (from: string, to = `c${commits.length}`) => commits.slice(at(from), at(to)).reduce((a, b) => a + b, 0)
          const f0 = facts()
          const now = (): Facts => {
            const head = `c${commits.length}`
            const pass = passRanges(f0, checks)
            const f = facts({ head, lines: work, ...(pass && { sincePass: { lines: pass.work.reduce((n, r) => n + between(r.from, r.to), 0), fixes: pass.fixes.map(r => between(r.from, r.to)) } }) })
            const open = openReview(f, checks)
            const changedLines = open ? between(open.commit) : 0
            return { ...f, changedLines, changed: changedLines ? ['a.ts'] : [] }
          }
          const steps: string[] = []
          let left = refusals
          for (let step = due(now(), checks); step !== 'ship'; step = due(now(), checks)) {
            steps.push(step)
            const why = `${JSON.stringify({ work, rewrite, fix, refusals })}: ${steps.join(' ')}`
            expect(steps.length, why).toBeLessThan(12)
            if (step === 'simplify') {
              if (rewrite) commits.push(rewrite)
              checks.push({ ...simplify, commit: `c${commits.length}` })
            } else if (step === 'fix') commits.push(fix)
            else checks.push(review({ commit: `c${commits.length}`, verdict: left-- > 0 ? 'NOT READY' : 'READY' }))
          }
          expect(steps.filter(s => s === 'simplify').length, steps.join(' ')).toBe(work > 400 ? 1 : 0)
        }
})

test('a denied merge: what is missing, what records a check that ran, and who lets it through', () => {
  const text = lockText(facts(), [], 5)
  for (const part of ['PR #5 was not merged', 'denied until that is done', 'it was not recorded', 'reloaded', 'workflow or another tool', 'no clear verdict', 'it committed on the branch itself', 'its description and name did not say "review"', 'Ask the same agent again, with feat/x in the message: that is recorded, unless it ran in a workflow or another tool, was not called "review" or committed on the branch', 'So is a new agent ("review" first in its description or name, the branch in its prompt', 'Only the person', '`/next-step skip feat/x`', 'Never ask for that only to save time']) expect(text).toContain(part)
  const pass = lockText(facts({ lines: 401 }), [], 5)
  expect(pass).toContain('"simplify" first in its description')
  expect(pass).toContain('its description and name did not say "simplify"')
  for (const part of ['READY', 'committed on']) expect(pass).not.toContain(part)
})

test('a denied merge under a refusal: the fix first, and no new agent as a way round it', () => {
  const bad = review({ commit: 'c1', verdict: 'NOT READY' })
  for (const f of [facts(), facts({ head: 'c1' })]) {
    const text = lockText(f, [bad], 5)
    expect(text).toContain('Ask the same reviewer (SendMessage to r1) again once it is fixed, with feat/x in the message')
    expect(text).toContain('Another opinion without the fix is no way round it; if a finding is wrong, tell that reviewer why. If it cannot be reached, say why in a comment in the code, commit that and have a reviewer on Opus ("review" first in its description or name, the branch in its prompt) look at it.')
    expect(text).not.toContain('new agent')
  }
  const nobody = lockText(facts(), [{ ...bad, agent: undefined }], 5)
  expect(nobody, 'one that cannot be asked').toContain('Have a reviewer on Opus ("review" first in its description or name, the branch in its prompt) look at the fix: that is recorded')
  expect(nobody).not.toContain('the same reviewer')
  expect(lockText(passed(401), [simplify, bad], 5), 'a pass is missing').toContain('Ask the same agent again, with feat/x in the message: that is recorded, unless it ran in a workflow or another tool or was not called "simplify". So')
})

test('a denied merge after a review that does not count: only a new one that does is named', () => {
  const login = facts({ lines: 5, sensitive: ['src/login.ts'] })
  for (const [f, last] of [[facts(), sonnet], [login, sonnet], [login, review({ agent: undefined, verdict: undefined })]] as const) {
    const text = lockText(f, [last], 5)
    expect(text).toContain('The review that ran does not count here. A new one does, by an agent on Opus ("review" first in its description or name, the branch in its prompt) that ends with READY or NOT READY.\nOnly the person')
    for (const part of ['the same agent', 'not recorded']) expect(text).not.toContain(part)
  }
  expect(lockText(login, [review({ verdict: undefined })], 5), 'one that gave no verdict can still give it').toContain('Ask the same agent again')
  expect(lockText(facts({ lines: 401 }), [sonnet], 5), 'a pass is due first').toContain('"simplify" first')
})

test('doing what the texts say lifts a refusal, also that of a reviewer too weak to approve', () => {
  const weak = (model: string) => review({ agent: 'w1', model, commit: 'c1', verdict: 'NOT READY' })
  for (const lines of [40, 100])
    for (const model of ['claude-haiku-4-5', 'claude-sonnet-5', 'claude-opus-5-6'])
      for (const before of [[], [review({ commit: 'c0' })]]) {
        const checks = [...before, weak(model)]
        const f = facts({ lines, changed: ['a.ts'], changedLines: 5 })
        for (const text of [lockText(f, checks, 5), ...(due(f, checks) === 'rereview' ? [stepText(f, checks)] : [])]) {
          const isSame = text.includes('SendMessage to w1')
          if (!isSame) expect(text).toContain(`a reviewer on ${lines > 50 ? 'Opus' : 'Sonnet'} (`)
          const next = review({ agent: isSame ? 'w1' : 'n1', model: isSame ? model : lines > 50 ? 'claude-opus-5-6' : 'claude-sonnet-5' })
          expect(due(facts({ lines }), [...checks, next]), `${lines} ${model} ${before.length}: ${text}`).toBe('ship')
        }
      }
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
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 5 }), good)).toContain('every check is done. Next: fix the small findings that are left (no new review for that, unless the fix is over 50 lines, tests included, or in a sensitive file: then the same reviewer looks once more). If the project has tests, a fix of logic starts with a failing one there, not in a scratch script; then the fix makes it pass. It stays in the project, and no test is deleted or weakened just to get green; changes of look or text need none. Tell a subagent that fixes logic the same. Then push, PR and merge as')
})

test('an order to fix asks for a test, once in a message; no other text does', () => {
  const asks = (text: string) => text.split('a fix of logic starts with a failing one there').length - 1
  for (const [f, checks] of states()) {
    const step = due(f, checks)
    if (step === 'none') continue
    const isFix = step === 'fix' || (step === 'ship' && f.skipped !== f.head)
    expect(asks(`${stepText(f, checks)}\n${lockText(f, checks, 5)}`), JSON.stringify([f, checks])).toBe(isFix ? 1 : 0)
  }
  expect(asks(stepText(whole(), [part(review({ verdict: 'NOT READY' }))])), 'a fix and the check behind it').toBe(1)
  const fix = stepText(facts(), [review({ verdict: 'NOT READY' })])
  expect(fix).toContain('Next: fix what the review found, the small findings too, and commit. If the project has tests, a fix of logic starts with a failing one there, not in a scratch script; then the fix makes it pass. It stays in the project, and no test is deleted or weakened just to get green; changes of look or text need none. Tell a subagent that fixes logic the same. A re-review follows.')
  const ship = stepText(facts(), [review()])
  expect(once(['a', fix, ship]).map(asks), 'two branches at a time').toEqual([0, 1, 0])
  expect(once(['a', fix, ship])[2]).toContain('looks once more). Then push, PR and merge as')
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
  expect(due(facts(), [{ ...weak, verdict: 'NOT READY' }]), 'also as the only one').toBe('fix')
  expect(due(facts(), [{ ...weak, verdict: 'NOT READY', commit: 'c1' }]), 'nor stand for the strong review that is needed').toBe('review')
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
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 60 }), [{ ...old, agent: undefined }]), 'a skill cannot be written to').toContain('Next: a reviewer on Opus (')
})

test('every new agent is asked for with what makes it known: its description and the branch in its prompt', () => {
  const known = (kind: string) => `"${kind}" first in its description or name, the branch in its prompt`
  expect(stepText(facts({ lines: 401 }), [])).toContain(`simplifies all the changed code of feat/x (${known('simplify')}) and commits its changes itself.`)
  expect(stepText(facts(), [])).toContain(known('review'))
  const old = review({ commit: 'c1' })
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 60 }), [old])).toContain(`SendMessage to r1, or if it cannot be reached a new agent with ${known('review')}`)
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 60 }), [{ ...old, agent: undefined }])).toContain(`a reviewer on Opus (${known('review')})`)
})

test('a step is the same while only the line count moves, and another one when more is asked or missing', () => {
  expect(stepKey(facts({ lines: 60 }), [])).toBe(stepKey(facts({ lines: 90 }), []))
  expect(stepKey(facts({ lines: 50 }), [])).not.toBe(stepKey(facts({ lines: 51 }), []))
  expect(stepKey(facts(), [])).not.toBe(stepKey(facts({ sensitive: ['src/login.ts'] }), []))
  expect(stepKey(facts(), [])).not.toBe(stepKey(facts(), [sonnet]))
  expect(stepKey(passed(250), [simplify, review()]), 'the pass that is due now is another one').not.toBe(stepKey(passed(450), [simplify, review()]))
  expect(stepKey(passed(250), [simplify]), 'a pass later').not.toBe(stepKey(passed(250), [simplify, { ...simplify, commit: 'p2' }]))
  expect(stepKey(facts({ changedLines: 60, changed: ['a.ts'] }), [review()]), 'pressing').not.toBe(stepKey(facts({ changedLines: 401, changed: ['a.ts'] }), [review()]))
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

test('another reviewer’s READY on the commit that was refused lifts nothing; on a newer one it does', () => {
  const bad = seen('h2', 'NOT READY', 1, 10)
  const other = another('h2', 'READY', 20, 30)
  expect(due(facts(), [bad, other])).toBe('fix')
  expect(isLocked(facts(), [bad, other])).toBe(true)
  expect(stepText(facts(), [bad, other])).toContain('a review said NOT READY, and a READY of another reviewer on the same commit does not lift it. Next: fix')
  expect(due(facts(), [bad, other, seen('h2', 'READY', 40, 50)]), 'the one that refused may think again').toBe('ship')
  const fixed = facts({ head: 'h3' })
  expect(due(fixed, [bad, other])).toBe('rereview')
  expect(due(fixed, [bad, other, another('h3', 'READY', 40, 50)])).toBe('ship')
  expect(due(facts(), [{ ...bad, begun: undefined, done: undefined }, { ...other, begun: undefined, done: undefined }]), 'no times').toBe('fix')
  expect(passRanges(facts(), [{ ...simplify, commit: 'p1' }, bad, other])?.fixes, 'the fix goes on').toEqual([{ from: 'h2', to: undefined }])
  expect(lockText(facts(), [{ ...bad, agent: undefined }], 5), 'nobody to tell why').toContain('if a finding is wrong, say why in a comment in the code, commit that and have the reviewer look at it.')
})

/** A branch that is counted from `f1`. */
const long = (over: Partial<Facts> = {}) => facts({ from: 'f1abcdefghijk', ...over })
/** What a prompt has to name to be about all of it. */
const RANGE = '`origin/dev...feat/x` and the folder of its checkout'

test('a branch counted from where it was first seen: nothing is due there, unless a review refused it', () => {
  const f = long({ from: 'h2', lines: 0 })
  expect([due(f, []), isLocked(f, [])]).toEqual(['none', false])
  expect(due(f, [review()])).toBe('none')
  expect(due(f, [review({ verdict: 'NOT READY' })])).toBe('fix')
  expect(due(f, [review({ verdict: 'NOT READY', commit: 'h1' })])).toBe('rereview')
})

test('a branch counted from where it was first seen: the merge hears of all, the chat of a piece of work, a sensitive file or a refusal', () => {
  const good = [simplify, review({ commit: 'h1' })]
  const login = { sensitive: ['src/login.ts'] }
  for (const [f, checks, quiet, why] of [
    [long(), [], true, 'less than a piece of work'],
    [long({ lines: 0 }), [], true, 'text only'],
    [long({ lines: 401 }), [], false, 'a pass is due'],
    [long({ lines: 401 }), [simplify], false, 'then the review'],
    [long({ lines: 3, ...login }), [], false, 'a sensitive file'],
    [long({ lines: 900, sincePass: { lines: 300, fixes: [] }, changed: ['a.ts'], changedLines: 300, ...login }), good, true, 'the sensitive one was seen'],
    [long({ lines: 900, changed: ['src/login.ts'], changedLines: 1, ...login }), good, false, 'the sensitive one changed'],
    [long({ lines: 900, changed: ['a.ts'], changedLines: 401 }), good, false, 'a re-review of a piece'],
    [long(), [review({ verdict: 'NOT READY' })], false, 'refused'],
    [facts(), [], false, 'any other branch'],
  ] as const) {
    expect(isQuiet(f, checks), why).toBe(quiet)
    expect(isLocked(f, checks), `${why}: the lock`).toBe(true)
  }
  expect(isQuiet(long(), good), 'nothing is missing').toBe(true)
})

test('a branch counted from where it was first seen: every text names what is new, never the whole branch', () => {
  const known = (kind: string) => `("${kind}" first in its description or name, the branch and the folder of its checkout in its prompt)`
  const from = '`git diff f1abcdefg..feat/x`'
  expect(stepText(long({ lines: 401 }), [])).toContain(`feat/x (401 code lines since f1abcdefg, where the count of this branch begins): over 400 and no simplify pass yet. Before you go on: one agent on Sonnet simplifies the new code of feat/x, ${from}, ${known('simplify')}`)
  expect(stepText(long(), [])).toContain(`one agent on Opus reviews the new code of feat/x, ${from}, ${known('review')}`)
  const again = long({ lines: 900, sincePass: { lines: 450, fixes: [] } })
  expect(stepText(again, [{ ...simplify, commit: 'p1abcdefghijk' }, review()]), 'from the last pass').toContain('`git diff p1abcdefg..feat/x`')
  expect(due({ ...again, sincePass: { lines: 400, fixes: [] } }, [simplify, review()]), 'less than a piece asks for no other pass').toBe('ship')
  const merged = '`git log -p --first-parent --no-merges '
  expect(stepText(long({ lines: 401, hasMerges: true }), []), 'without what a merge brought in').toContain(`the new code of feat/x, ${merged}f1abcdefg..feat/x\`,`)
  expect(stepText(long({ changed: ['a.ts'], changedLines: 401, hasMerges: true }), [{ ...review({ commit: 'c1' }), isPartial: true }])).toContain(`${known('review').slice(1, -1)}) looks at ${merged}c1..feat/x\``)
  expect(lockText(long(), [], 5)).toContain(known('review'))
})

test('a look at what came since a check of all of a long branch makes it one of all of it: the order names that range and leaves out no merge', () => {
  const f = long({ lines: 900, hasMerges: true, changed: ['a.ts'], changedLines: 401 })
  const passed = { ...simplify, commit: 'p1' }
  const again = { ...f, sincePass: { lines: 450, fixes: [] } }
  for (const isPartial of [undefined, true] as const) {
    const said = (kind: string, from: string) => (isPartial ? [`"${kind}" first in its description or name, the branch and`, `\`git log -p --first-parent --no-merges ${from}..feat/x\``] : [`"${kind}" first in its description or name, ${RANGE} in its prompt`, `\`git diff ${from}..feat/x\``])
    for (const text of said('simplify', 'p1')) expect(stepText(again, [{ ...passed, isPartial }, review()])).toContain(text)
    for (const agent of ['r1', undefined]) for (const text of said('review', 'c1')) expect(stepText(f, [passed, { ...review({ commit: 'c1' }), agent, isPartial }]), String(agent)).toContain(text)
  }
  const stored = ['abcdefabcdef']
  expect(stepText({ ...again, stored }, [passed, review()]), 'the count is without it, the look is not').toContain('without abcdefabc: over 5000 lines in one commit): 450 code lines are new since the last simplify pass. Before you go on: one agent on Sonnet simplifies the new code of feat/x, `git diff p1..feat/x` (the large commit too), (')
  expect(stepText({ ...f, stored }, [passed, { ...review({ commit: 'c1' }), isPartial: true }])).not.toContain('the large commit too')
  expect(stepText(facts({ changed: ['a.ts'], changedLines: 401 }), [simplify, review({ commit: 'c1' })]), 'any other branch').not.toContain('...')
})

/** All of a long-lived branch, as a merge is judged. */
const whole = (over: Partial<Facts> = {}) => facts({ isWhole: true, lines: 6450, ...over })
const part = (c: Check): Check => ({ ...c, isPartial: true })

test('all of a long branch: checks of what was new there are no checks of it, but a refusal is one, and goes when its reviewer says so', () => {
  const bad = part(review({ verdict: 'NOT READY', commit: 'h1' }))
  for (const [checks, step, why] of [
    [[], 'simplify', 'nothing'],
    [[part(simplify), part(review())], 'simplify', 'a pass and a review of what was new'],
    [[simplify, part(review())], 'review', 'a pass of all'],
    [[part(simplify), review()], 'simplify', 'a review of all'],
    [[simplify, review()], 'ship', 'both of all'],
    [[simplify, review({ commit: 'h1' }), part(simplify), part(review())], 'ship', 'then of what was new since'],
    [[simplify, review(), part(review({ verdict: 'NOT READY' }))], 'fix', 'refused since'],
    [[simplify, review({ commit: 'h0' }), bad], 'rereview', 'fixed since'],
    [[simplify, review({ commit: 'h0' }), bad, part(review())], 'ship', 'and lifted'],
    [[simplify, bad, part(review())], 'review', 'lifted, but all of it was never seen'],
    [[simplify, bad, { ...review(), agent: 'r2' }], 'ship', 'a review of all lifts it too'],
    [[simplify, { ...sonnet, commit: 'h1' }, part(review())], 'review', 'a weak review of all, a strong one of what was new'],
  ] as [Check[], string, string][])
    expect(due(whole(), checks), why).toBe(step as never)
  const f = long({ lines: 450 })
  expect(due(f, [part(simplify), part(review())]), 'for the notes they count').toBe('ship')
  expect(due(facts({ lines: 450 }), [part(simplify), part(review())]), 'and where nothing else is there').toBe('ship')
})

test('all of a long branch: the texts say so and name the range that makes a check one of all of it', () => {
  const known = (kind: string) => `("${kind}" first in its description or name, ${RANGE} in its prompt)`
  const checks = [part(simplify), part(review())]
  expect(stepText(whole(), checks)).toContain(`feat/x (6450 code lines against origin/dev): over 400 and no simplify pass over all of it yet. Before you go on: one agent on Sonnet simplifies all the changed code of feat/x ${known('simplify')}`)
  expect(stepText(whole(), [simplify, part(review())])).toContain(`no review of all of it yet. Before you go on: see the change running yourself, then one agent on Opus reviews all of feat/x, old and new, ${known('review')}`)
  for (const [given, kind] of [[checks, 'simplify'], [[simplify, part(review())], 'review'], [[part(review({ commit: 'h1', verdict: 'NOT READY' }))], 'simplify']] as [Check[], string][]) {
    const text = lockText(whole(), given, 5)
    for (const said of ['If you know that one went over all of it, it was not recorded as one of all of it: ', `or its prompt did not name ${RANGE}. Ask the same agent again, with ${RANGE} in the message: that is recorded`, `So is a new agent ${known(kind)} that goes over it once more`]) expect(text, kind).toContain(said)
  }
  const fixed = [simplify, review({ commit: 'h1', verdict: 'NOT READY' })]
  expect(stepText(whole(), fixed), 'a new one that looks at the fix').toContain(`the same reviewer (SendMessage to r1, or if it cannot be reached a new agent with "review" first in its description or name, ${RANGE} in its prompt) looks at \`git diff h1..feat/x\``)
  expect(lockText(whole(), fixed, 5)).toContain(`Ask the same reviewer (SendMessage to r1) again once it is fixed, with ${RANGE} in the message`)
  const newer = [simplify, review({ commit: 'h0' }), part(review({ agent: 'p1', commit: 'h1', verdict: 'NOT READY' }))]
  expect(stepText(whole(), newer), 'one that saw only what was new').toContain('SendMessage to p1')
  expect(stepText(whole(), newer), 'from the last look at all of it').toContain('looks at `git diff h0..feat/x`')
  expect(stepKey(whole(), []), 'told in full, though the notes named the same step').not.toBe(stepKey(long({ lines: 6450 }), []))
  const done = stepText(long(), [review()])
  expect(done).toContain('every check of what is new is done. Next: fix the small findings')
  expect(done).toContain("Then push as the person's or the project's rules say. A merge is judged by all of feat/x, also by what was there before.")
  expect(stepText(long({ skipped: 'h2' }), []), 'let through').toContain('Next: push, PR and merge as')
})

test('all of a long branch, refused by one that saw only what was new: a review of all of it is asked for with the fix, and no look at the fix takes its place', () => {
  const bad = (commit: string) => part(review({ agent: 'p1', commit, verdict: 'NOT READY' }))
  const all = `a reviewer on Opus ("review" first in its description or name, ${RANGE} in its prompt) goes over all of feat/x, old and new, and ends with READY or NOT READY. Its READY lifts the refusal too.`
  const text = (f: Facts, checks: Check[]) => `${stepText(f, checks)}\n${lockText(f, checks, 5)}`
  const first = text(whole(), [bad('h2')])
  expect(first).toContain(`the last review said NOT READY. Before you go on: fix what the review found, the small findings too, and commit. If the project has tests, a fix of logic starts with a failing one there, not in a scratch script; then the fix makes it pass. It stays in the project, and no test is deleted or weakened just to get green; changes of look or text need none. Tell a subagent that fixes logic the same. Then one agent on Sonnet simplifies all the changed code of feat/x ("simplify" first in its description or name, ${RANGE} in its prompt)`)
  expect(first).toContain(`After the fix and the simplify pass ${all}`)
  const passed = text(whole(), [simplify, bad('h2')])
  expect(passed).toContain('fixes logic the same. Then see the change running yourself, then one agent on Opus reviews all of feat/x, old and new,')
  expect(passed).toContain(`After the fix ${all}`)
  const fixed = text(whole(), [simplify, bad('h1')])
  expect(fixed).toContain('no review of all of it yet')
  expect(fixed).toContain(`After the fix ${all}`)
  for (const said of [first, passed, fixed]) for (const other of ['SendMessage', 'A re-review follows', 'the same agent', 'look at the fix:']) if (said !== first || other !== 'the same agent') expect(said).not.toContain(other)
  // On top of a review of all of it a look at everything since is enough, a merge from between included
  const since = [simplify, review({ commit: 'h0' }), bad('h2')]
  expect(stepText(whole(), since)).toContain('fixes logic the same. Then the same reviewer (SendMessage to p1, or if it cannot be reached a new agent with "review" first')
  expect(stepText(whole(), since)).toContain('looks at `git diff h0..feat/x` and ends with READY')
  expect(lockText(whole(), since, 5)).toContain(`Ask the same reviewer (SendMessage to p1) to look at \`git diff h0..feat/x\` once it is fixed, with ${RANGE} in the message: that is recorded.`)
  expect(lockText(whole(), since, 5)).toContain(`commit that and have a reviewer on Opus ("review" first in its description or name, ${RANGE} in its prompt) look at that diff.`)
  expect(lockText(whole(), [...since.slice(0, 2), { ...bad('h2'), agent: undefined }], 5)).toContain('in its prompt) look at `git diff h0..feat/x`: that is recorded.')
  for (const [f, c] of [[facts(), review()], [whole(), review()], [long(), part(review())]] as [Facts, Check][]) expect(stepText(f, [simplify, { ...c, verdict: 'NOT READY' }]), 'any other refusal').toContain('fixes logic the same. A re-review follows.')
})

test('all of a long branch, refused by one that saw all of it: a READY for what is new does not lift that, and the reason says why', () => {
  const bad = review({ commit: 'h1', verdict: 'NOT READY', begun: 1, done: 2 })
  const good = part(review({ agent: 'p1', begun: 3, done: 4 }))
  expect(stepText(whole(), [simplify, bad, good])).toContain('a review said NOT READY, and a READY of one that was asked only about what is new does not lift it. Next: the same reviewer (SendMessage to r1,')
  expect(stepText(whole(), [simplify, { ...bad, commit: 'h2' }, { ...good, agent: 'r1' }]), 'on the refused commit').toContain('a READY of one that was asked only about what is new does not lift it. Next: fix')
  expect(stepText(whole(), [simplify, { ...bad, commit: 'h2' }, review({ agent: 'r2', begun: 3, done: 4 })])).toContain('a READY of another reviewer on the same commit does not lift it')
  expect(stepText(whole(), [simplify, { ...bad, done: 5 }, good])).toContain('a READY that began before that does not lift it')
})

test('doing what a denied merge asks of a long branch ends in the merge, whatever was checked before', () => {
  const partial = [[], [part(simplify)], [part(simplify), part(review({ commit: 'c0' }))], [part(review({ commit: 'c0', verdict: 'NOT READY' }))], [part(simplify), part(review({ commit: 'c1', verdict: 'NOT READY' }))]] as Check[][]
  for (const before of partial)
    for (const refusals of [0, 1, 2]) {
      const checks = [...before]
      let head = 1
      let left = refusals
      const steps: string[] = []
      const now = () => {
        const f = whole({ head: `c${head}`, sincePass: { lines: 0, fixes: [] } })
        const open = openReview(f, checks)
        return open && open.commit !== f.head ? { ...f, changed: ['a.ts'], changedLines: 10 } : f
      }
      for (let step = due(now(), checks); step !== 'ship'; step = due(now(), checks)) {
        steps.push(step)
        expect(steps.length, `${JSON.stringify(before)} ${refusals}: ${steps.join(' ')}`).toBeLessThan(12)
        const text = `${stepText(now(), checks)}\n${lockText(now(), checks, 5)}`
        const isAll = text.includes('`origin/dev...feat/x`')
        if (!checks.some(c => c.kind === 'review' && !c.isPartial)) expect(text, 'nobody saw all of it yet, whom to go back to?').not.toContain('SendMessage')
        if (step === 'fix') head++
        else if (step === 'simplify') checks.push({ ...simplify, commit: `c${head}`, ...(isAll ? {} : { isPartial: true }) })
        else checks.push(review({ agent: /SendMessage to (\w+)/.exec(text)?.[1] ?? 'n1', commit: `c${head}`, verdict: left-- > 0 ? 'NOT READY' : 'READY', ...(isAll ? {} : { isPartial: true }) }))
      }
    }
})

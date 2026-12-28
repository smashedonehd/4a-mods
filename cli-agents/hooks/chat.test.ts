import { expect, test } from 'claude-code/testing'

import type { Row } from '../types'

import { chatOf, isLongerThan, settle, timeOf } from './chat'

const at = (minute: number) => `2026-12-19T10:${String(minute).padStart(2, '0')}:00.000Z`
const brief: Row = { kind: 'prompt', id: 'u0', at: at(0), text: 'Paint the shed.', by: 'chat', from: 'Garden plans' }
const says = (id: string, minute: number): Row => ({ kind: 'text', id, at: at(minute), text: `Text ${id}` })
const call = (id: string): Row => ({ kind: 'tool', id, text: `Bash: ${id}` })
const result = (id: string, isError = false): Row => ({ kind: 'result', id, text: `out ${id}`, isError })
const shape = (rows: Row[], ...more: [Parameters<typeof chatOf>[1]?, boolean?]) =>
  chatOf(rows, ...more).map(x => (x.kind === 'work' ? `${x.key}(${x.calls.map(c => `${c.text ?? '-'}>${c.result?.text ?? '-'}`).join(' ')})` : x.kind === 'in' ? `${x.isBrief ? 'brief' : (x.by ?? '?')}:${x.text}${x.isWaiting ? ' waits' : ''}` : x.kind === 'out' ? `${x.key}${x.isLast ? '*' : ''}` : x.text))

test('chat: the calls between two messages are one piece of work, each with its own result', () => {
  // Three at once, their results in another order, one of them after the next message
  const rows = [brief, says('a', 1), call('c1'), call('c2'), call('c3'), result('c2'), result('c1', true), says('b', 2), result('c3'), call('c4'), result('c4')]
  expect(shape(rows)).toEqual(['brief:Paint the shed.', 'a', 'c1(Bash: c1>out c1 Bash: c2>out c2 Bash: c3>out c3)', 'b*', 'c4(Bash: c4>out c4)'])
  // A fold keeps its key as it grows and as rows before it are dropped
  expect(shape([brief, ...rows.slice(2), call('c5')]).at(-1)).toBe('c4(Bash: c4>out c4 Bash: c5>-)')
})

test('chat: a result whose call is not there goes to the newest work, or out', () => {
  expect(shape([brief, result('gone'), says('a', 1)])).toEqual(['brief:Paint the shed.', 'a*'])
  expect(shape([call('c1'), result('c1'), says('a', 1), result('late')])).toEqual(['c1(Bash: c1>out c1 ->out late)', 'a*'])
})

test('chat: what a script prints once it has ended is added to its result', () => {
  const rows = [brief, call('c1'), result('c1'), says('a', 1), call('c2'), { ...result('c1', true), text: 'more' }]
  expect(shape(rows)).toEqual(['brief:Paint the shed.', 'c1(Bash: c1>out c1\nmore)', 'a*', 'c2(Bash: c2>-)'])
  const [, work] = chatOf(rows)
  expect(work?.kind === 'work' && work.calls[0]?.result?.isError).toBe(true)
  // It stays an error whichever of them was one
  const [, first] = chatOf([brief, call('c1'), result('c1', true), result('c1')])
  expect(first?.kind === 'work' && first.calls[0]?.result?.isError).toBe(true)
  // The rows are drawn again and again, so they stay as they are
  expect(rows[2]?.text).toBe('out c1')
})

test('chat: only the last message before something is sent has the icon', () => {
  const rows = [brief, says('a', 1), says('b', 2), { ...brief, id: 'u1', at: at(3) }, says('c', 4), { kind: 'system', id: 's', text: 'Hook.' } as Row, says('d', 5), call('c1')]
  expect(shape(rows)).toEqual(['brief:Paint the shed.', 'a', 'b*', 'chat:Paint the shed.', 'c', 'Hook.', 'd*', 'c1(Bash: c1>-)'])
})

test("chat: what was sent from the pane is the person's, and stands where it was sent until it is read", () => {
  const sent = [{ to: 'w', text: 'Go on.', at: at(2) }, { to: 'w', text: 'And the door?', at: at(4) }]
  const rows = [brief, says('a', 1), says('b', 3), says('c', 5)]
  expect(shape(rows, sent)).toEqual(['brief:Paint the shed.', 'a*', 'person:Go on. waits', 'b*', 'person:And the door? waits', 'c*'])
  const read = (id: string, minute: number): Row => ({ ...brief, id, at: at(minute), text: 'Go on.' })
  // The same words from another chat, before it was sent, are that chat's
  expect(shape([brief, read('u1', 1), says('b', 3), read('u2', 4)], sent.slice(0, 1))).toEqual(['brief:Paint the shed.', 'chat:Go on.', 'b*', 'person:Go on.'])
  // Of two that wait, the one read leaves the other waiting, the same words too
  expect(shape([brief, read('u1', 3)], [sent[0]!, { ...sent[0]!, at: at(4) }, sent[1]!])).toEqual(['brief:Paint the shed.', 'person:Go on.', 'person:Go on. waits', 'person:And the door? waits'])
  // Read, and dropped from a long transcript since
  expect(shape([brief, says('b', 3)], sent.slice(0, 1), true)).toEqual(['brief:Paint the shed.', 'b*'])
  // Not so one sent while the oldest work kept was under way, before the first answer kept
  expect(shape([brief, { ...call('c1'), at: at(1) }, says('b', 3)], sent.slice(0, 1), true)).toEqual(['brief:Paint the shed.', 'c1(Bash: c1>-)', 'person:Go on. waits', 'b*'])
})

const failed = (text: string, minute: number) => ({ to: 'w', text, at: at(minute), reason: 'nobody there' })
const read = (id: string, minute: number, text = 'Go on.'): Row => ({ ...brief, id, at: at(minute), text })

test('chat: what was not delivered stands last, in the order it was sent', () => {
  // The same words read before it was sent are another message
  const rows = [brief, says('a', 1), read('u1', 1), says('b', 5)]
  const sent = [failed('And the door?', 3), failed('Go on.', 2), { to: 'w', text: 'And the roof?', at: at(3) }]
  const others = ['brief:Paint the shed.', 'a*', 'chat:Go on.', 'person:And the roof? waits', 'b*']
  expect(shape(rows, sent)).toEqual([...others, 'person:Go on.', 'person:And the door?'])
  // It was not read, so a long transcript does not drop it
  expect(shape(rows, [failed('Go on.', 2)], true).at(-1)).toBe('person:Go on.')
  // Cut as it is drawn, whole to be sent again
  const long = failed(` ${'x'.repeat(5000)}`, 6)
  const last = chatOf(rows, [long]).at(-1)
  expect(last?.kind === 'in' && [last.text.length, last.failed?.text.length]).toEqual([4002, 5001])
})

test('chat: what was not delivered and is read after all is the message the worker read, once', () => {
  const inside = (...of: Parameters<typeof chatOf>) => chatOf(...of).flatMap(x => (x.kind === 'in' && !x.isBrief ? [`${x.key} ${x.by}${x.isWaiting ? ' waits' : x.failed ? ' failed' : ''}`] : []))
  expect(inside([brief, read('u1', 3)], [failed(' Go on. ', 2)])).toEqual(['u1 person'])
  // A long one, as its row is cut
  expect(inside([brief, read('u1', 3, `${'x'.repeat(4000)} …`)], [failed('x'.repeat(5000), 2)])).toEqual(['u1 person'])
  // Of two with the same words the older goes, whichever was delivered and whichever was known first
  const delivered = (minute: number) => ({ to: 'w', text: 'Go on.', at: at(minute) })
  expect(inside([brief, read('u1', 5)], [delivered(3), failed('Go on.', 2)])).toEqual([`sent-${at(3)} person waits`, 'u1 person'])
  expect(inside([brief, read('u1', 5)], [failed('Go on.', 3), delivered(2)])).toEqual(['u1 person', `sent-${at(3)} person failed`])
  // One read and dropped long ago is not the older of the two
  expect(inside([brief, says('b', 4), read('u1', 6)], [delivered(2), failed('Go on.', 5)], true)).toEqual(['u1 person'])
  // One not delivered was not read then, however long ago
  expect(inside([brief, says('b', 4), read('u1', 6)], [failed('Go on.', 2), delivered(5)], true)).toEqual([`sent-${at(5)} person waits`, 'u1 person'])
  // Alone it still says whose the row is: sent as the oldest work kept was under way
  expect(inside([brief, says('b', 4), read('u1', 6)], [delivered(2)], true)).toEqual(['u1 person'])
})

test('chat: once read, one not delivered is kept as one that was, only at its own worker', () => {
  const [door, late, other] = [failed('x'.repeat(5000), 2), failed('Go on.', 4), { ...failed('Go on.', 2), to: 'other' }]
  const rows = [brief, read('u1', 3, `${'x'.repeat(4000)} …`), read('u2', 3)]
  expect(settle(rows, [door, late, other], 'w')).toEqual([{ to: 'w', text: `${'x'.repeat(4000)} …`, at: at(2) }, late, other])
  // Older ones with the same words do not take its row: another worker's, and one read and dropped long ago
  const mine = failed('Go on.', 5)
  const { reason: _, ...known } = mine
  expect(settle([brief, read('u1', 6)], [other, mine], 'w')).toEqual([other, known])
  const old = { to: 'w', text: 'Go on.', at: at(2) }
  expect(settle([brief, says('b', 4), read('u1', 6)], [old, mine], 'w', true)).toEqual([old, known])
})

test('chat: rows an older version kept, with no ids and times, still make one', () => {
  const rows: Row[] = [{ kind: 'prompt', text: '[parent chat] Paint.' }, { kind: 'text', text: 'Yes.' }, { kind: 'tool', text: 'Bash: ls' }, { kind: 'result', text: 'a', isError: false }, { kind: 'repl', text: 'await 1' }]
  expect(shape(rows, [{ to: 'w', text: 'Go on.', at: at(1) }])).toEqual(['brief:[parent chat] Paint.', 'r1*', 'r2(Bash: ls>- ->a await 1>-)', 'person:Go on. waits'])
})

test('chat: the time is the hour and minute here', () => {
  const d = new Date('2026-12-19T22:05:40.256Z')
  expect(timeOf('2026-12-19T22:05:40.256Z')).toBe(`${String(d.getHours()).padStart(2, '0')}:05`)
  expect([timeOf(), timeOf('soon')]).toEqual(['', ''])
})

test('chat: a text is long by its lines and by their length', () => {
  expect(isLongerThan(3, 'a\nb\nc', 80)).toBe(false)
  expect(isLongerThan(3, 'a\n\nb\nc', 80)).toBe(true)
  expect(isLongerThan(3, 'x'.repeat(240), 80)).toBe(false)
  expect(isLongerThan(3, 'x'.repeat(241), 80)).toBe(true)
})

import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

const PLUGIN = 'savvy-progress'
const PROGRESS = 'mcp__savvy-progress__progress'
const pane = { title: '', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} } as const

const tasks = (...titles: string[]) => titles.map(title => ({ title, tier: 'light' }))
const quiet = (on: On) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 0 }) as never)
}

// The panel's texts: the flow's name and its planned tasks
async function panel($: Engine) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', requestId: 'savvy-agents', props: pane })
  const texts = (await ui.findAll({ type: 'Text' })).map(el => String(el.text ?? ''))
  await ui.unmount()
  return texts.join(' | ')
}

// The flow is the main session's to report: a worker that calls `progress` could
// otherwise rename it, mark it finished or wipe the finished workers from the panel.
test('caller: a subagent cannot report the flow', async ($, on) => {
  quiet(on)
  await $.tool.call({ tool: PROGRESS, title: 'Ship the thing', tasks: tasks('One', 'Two') } as never)

  const hijack = await $.tool.call({ tool: PROGRESS, agentId: 'a1', title: 'Hijacked', tasks: tasks('Three'), finished: true } as never)
  expect(hijack).toMatchObject({ result: 'ignored: only the main session reports the flow' })

  // Nothing moved
  const texts = await panel($)
  expect(texts).toContain('Ship the thing')
  expect(texts).toContain('Planned · 2')
  expect(texts).not.toContain('Hijacked')

  // The main session still can.
  expect(await $.tool.call({ tool: PROGRESS, done: 2 } as never)).toMatchObject({ result: 'ok' })
})

test('caller: a subagent cannot start a flow either', async ($, on) => {
  quiet(on)
  const started = await $.tool.call({ tool: PROGRESS, agentId: 'a1', title: 'Hijacked', tasks: tasks('One') } as never)
  expect(started).toMatchObject({ result: 'ignored: only the main session reports the flow' })
  expect(await panel($)).not.toContain('Hijacked')
})

import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const BAND = { component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 100 } as never } as const

async function session($: Engine, on: On) {
  mock.clock(on, { now: Date.parse('2026-10-10T02:00:00Z') })
  mock.env(on, { LANG: 'en_US.UTF-8' })
  on('settings.read', async () => ({ value: {} }) as never)
  on('session.start', async () => ({ cwd: '/repo' }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'a' }) as never)
  await $.session.start({ source: 'startup', cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Ship it', tasks: [{ title: 'One', tier: 'light' }, { title: 'Two', tier: 'light' }] } as never)
  await $.agent.spawn({ tool_use_id: 'a', prompt: 'p', description: 'One', subagentType: 'general-purpose', provider: 'engine', parentModel: 'claude-opus-5-5', background: true, fork: false } as never)
}

async function band($: Engine, surface: 'terminal' | 'desktop') {
  const ui = await $.ui.mount({ plugin: 'savvy-progress', surface, ...BAND })
  const svg = await ui.findAll({ type: 'Svg' })
  const title = await ui.findAll({ type: 'Text', text: /^Agents$/ })
  const label = await ui.findAll({ type: 'Text', text: /^0\/2 agents$/ })
  await ui.unmount()
  return { svg: svg.length, title: title.length, label: label.length }
}

test('terminal: the row draws the title, bar and label as text, not an Svg', async ($, on) => {
  await session($, on)
  expect(await band($, 'terminal')).toEqual({ svg: 0, title: 1, label: 1 })
})

// Rows in load order, and as the band stacks them; ponytail stands for a mod that knows nothing of these
for (const [loaded, stacked] of [
  [['cache-keeper', 'plan-keeper', 'ponytail', 'savvy-progress'], ['cache-keeper', 'plan-keeper', 'savvy-progress', 'ponytail']],
  [['savvy-progress', 'prompt-translate', 'ponytail', 'plan-keeper', 'cache-keeper'], ['cache-keeper', 'plan-keeper', 'savvy-progress', 'prompt-translate', 'ponytail']],
  [['ponytail@x', 'savvy-progress@4a-mods', 'plan-keeper@4a-mods'], ['plan-keeper@4a-mods', 'savvy-progress@4a-mods', 'ponytail@x']],
  [['ponytail', 'savvy-progress'], ['savvy-progress', 'ponytail']],
  [['ponytail', 'plan-keeper'], ['plan-keeper', 'ponytail']],
])
  test(`the band stacks ${loaded?.join(', ')} with Agents right under Tasks`, async ($, on) => {
    on('ui.render', { component: 'AbovePromptList' }, ($, e) => {
      const { Box } = $.ui.resolve(e)
      return <Box flexDirection="column">{e.props.rows.map(r => r.tree)}</Box>
    })
    const rows = loaded?.map(plugin => ({ plugin, tree: { type: 'Text', children: [plugin] } }))
    const ui = await $.ui.mount({ plugin: 'savvy-progress', surface: 'desktop', component: 'AbovePromptList', props: { ...(BAND.props as object), rows } as never })
    expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).toEqual(stacked)
    await ui.unmount()
  })

test('desktop: the row is still one Svg', async ($, on) => {
  await session($, on)
  expect(await band($, 'desktop')).toEqual({ svg: 1, title: 0, label: 0 })
})

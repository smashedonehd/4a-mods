import type { Plugin } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'

// The other two mods, as they draw in the footer: an inline plugin closes over nothing, so each is a copy of the shared rule
const dot: Plugin = {
  name: 'dot',
  register(on) {
    on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
      const { Box, Button } = $.ui.resolve(e)
      const drawn = (await next(e)) as any
      const at = (c: any) => ['cli', 'open', 'translate'].indexOf(c?.props?.key)
      const row: any[] = drawn?.props?.key === 'footer' ? drawn.children : [drawn]
      return Box({ key: 'footer', gap: 1, children: [...row, Button({ key: 'cli', label: 'CLI', onPress: () => $.ui.toast('CLI') })].sort((a, b) => at(a) - at(b)) })
    })
  },
}
const english: Plugin = {
  name: 'english',
  register(on) {
    on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
      const { Box, Button } = $.ui.resolve(e)
      const drawn = (await next(e)) as any
      const at = (c: any) => ['cli', 'open', 'translate'].indexOf(c?.props?.key)
      const row: any[] = drawn?.props?.key === 'footer' ? drawn.children : [drawn]
      return Box({ key: 'footer', gap: 1, children: [...row, Button({ key: 'translate', label: 'EN', onPress: () => $.ui.toast('EN') })].sort((a, b) => at(a) - at(b)) })
    })
  },
}

// This mod at each place in the chain, the others in both orders around it: all six nestings, then one or both missing
const CHAINS: [outer: Plugin[], inner: Plugin[]][] = [
  [[], [dot, english]],
  [[], [english, dot]],
  [[dot], [english]],
  [[english], [dot]],
  [[dot, english], []],
  [[english, dot], []],
  [[], [dot]],
  [[dot], []],
  [[], [english]],
  [[english], []],
  [[], []],
]
for (const [outer, inner] of CHAINS) {
  const names = [...outer.map(p => p.name), 'toggles', ...inner.map(p => p.name)]
  const plugins = [...outer.map(p => ({ ...p, tier: 'prepend' as const })), ...inner.map(p => ({ ...p, tier: 'append' as const }))]
  test(`footer order with ${names.join(' over ')}`, { plugins }, async ($, on) => {
    const opened: unknown[] = []
    on('ui.panes', () => ({ value: [] }))
    on('ui.open', (_, e): any => {
      opened.push(e.id)
      return { value: { isPlaced: true } }
    })
    const ui = await $.ui.mount({ plugin: 'plugin-toggles', surface: 'desktop', component: 'SessionMode', props: { modes: [] } })
    const rows = (await ui.findAll({ key: 'footer' })) as any[]
    expect(rows.length).toBe(1)
    expect(rows[0].children.map((c: any) => c.props?.key ?? 'modes')).toEqual(['modes', ...['cli', 'open', 'translate'].filter(k => k === 'open' || plugins.some(p => p.name === (k === 'cli' ? 'dot' : 'english')))])
    expect((await ui.find({ key: 'open' }))?.props.label).toBe('⚙ Toggles')
    await ui.press({ key: 'open' })
    expect(opened).toEqual(['plugin-toggles'])
    await ui.unmount()
  })
}

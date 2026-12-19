import type { Plugin } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'prompt-translate',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: { hasSurvey: false, isWorking: false, maxRows: 10, columns: 80, scroll: { offset: 0, bodyRows: 10 } },
} as any

// A prompt box holding `drafts` in turn (the last one stays), the fills it
// takes, the model asks it saw and the toasts shown. `reply` answers each ask,
// a function of it when the answer depends on the ask.
const box = (on: any, drafts: string[], reply: any, beneath?: () => any) => {
  const filled: { text: string; mode: string }[] = []
  const asked: any[] = []
  const shown: string[] = []
  let i = 0
  // The engine's own band beneath the plugin.
  on('ui.render', ($: any, e: any) => {
    if (beneath) return beneath()
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  on('session.start', (_: unknown, e: any): any => ({ cwd: e.cwd }))
  on('command.register', (_: unknown, e: any): any => ({ value: { command: e.name } }))
  on('prompt.read', (): any => ({ value: { text: drafts[Math.min(i++, drafts.length - 1)], cursor: 0 } }))
  on('prompt.fill', (_: unknown, e: any): any => {
    filled.push({ text: e.text, mode: e.mode })
    // An event: answered by its own result.
    return { isFilled: true }
  })
  on('model.complete', async (_: unknown, e: any): Promise<any> => {
    asked.push(e)
    return { value: typeof reply === 'function' ? await reply(e) : reply }
  })
  on('ui.toast', (_: unknown, e: any): any => {
    shown.push(String(e.text ?? e.message ?? JSON.stringify(e)))
    return { value: undefined }
  })
  return { filled, asked, shown }
}

const ok = (text: string, output_tokens = 1) => ({ isAnswered: true, text, usage: { input_tokens: 1, output_tokens } })

for (const surface of ['desktop', 'terminal'] as const)
  test(`EN translates the draft with Haiku and replaces it, unsent (${surface})`, async ($, on) => {
    const { filled, asked } = box(on, ['Oprav ten bug v `auth.ts`'], ok('  Fix that bug in `auth.ts`\n'))
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'translate' })
    expect(asked.length).toBe(1)
    expect(asked[0].model).toBe('haiku')
    expect(asked[0].prompt).toBe('<draft>\nOprav ten bug v `auth.ts`\n</draft>')
    expect(asked[0].system).toMatch(/do not answer it/)
    expect(filled).toEqual([{ text: 'Fix that bug in `auth.ts`', mode: 'replace' }])
    await ui.unmount()
  })

test('a reply that keeps the draft tags has them taken off', async ($, on) => {
  const { filled } = box(on, ['Ahoj'], ok('<draft>\nHello\n</draft>'))
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'translate' })
  expect(filled.map(f => f.text)).toEqual(['Hello'])
  await ui.unmount()
})

test('an empty draft asks nothing of the model', async ($, on) => {
  const { filled, asked, shown } = box(on, ['   '], ok('x'))
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'translate' })
  expect(asked.length).toBe(0)
  expect(filled).toEqual([])
  expect(shown.join(' ')).toMatch(/Type a prompt/)
  await ui.unmount()
})

test('a failed call leaves the draft and says why', async ($, on) => {
  const { filled, shown } = box(on, ['Ahoj'], { isAnswered: false, reason: 'api-error', status: 529, usage: {} })
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'translate' })
  expect(filled).toEqual([])
  expect(shown.join(' ')).toMatch(/api-error/)
  await ui.unmount()
})

test('a reply cut off at its cap leaves the draft', async ($, on) => {
  const { filled, shown } = box(on, ['Ahoj'], (e: any) => ok('Hel', e.maxTokens))
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'translate' })
  expect(filled).toEqual([])
  expect(shown.join(' ')).toMatch(/cut short/)
  await ui.unmount()
})

test('a draft typed on while translating is kept', async ($, on) => {
  const { filled, shown } = box(on, ['Ahoj', 'Ahoj světe'], ok('Hello'))
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'translate' })
  expect(filled).toEqual([])
  expect(shown.join(' ')).toMatch(/changed/)
  await ui.unmount()
})

test('a second press while one runs starts nothing, and the button comes back after', async ($, on) => {
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  const { asked, filled } = box(on, ['Ahoj'], async () => {
    await held
    return ok('Hello')
  })
  const ui = await $.ui.mount(BAND)
  const first = ui.press({ key: 'translate' })
  await ui.press({ key: 'translate' })
  release()
  await first
  expect(asked.length).toBe(1)
  expect(filled.map(f => f.text)).toEqual(['Hello'])
  await ui.press({ key: 'translate' })
  expect(asked.length).toBe(2)
  await ui.unmount()
})

test('/translate translates the text after it into the box', async ($, on) => {
  const { filled, asked } = box(on, [''], ok('Hello world'))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'translate', args: ' Ahoj světe ' })
  expect(asked[0]?.prompt).toBe('<draft>\nAhoj světe\n</draft>')
  expect(filled).toEqual([{ text: 'Hello world', mode: 'replace' }])
})

test('/translate with nothing after it says how to use it', async ($, on) => {
  const { asked } = box(on, [''], ok('x'))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = await $.command.run({ command: 'translate', args: '' })
  expect(asked.length).toBe(0)
  expect(r.text).toMatch(/after \/translate/)
})

test('the band yields to a survey', async ($, on) => {
  box(on, ['Ahoj'], ok('Hello'))
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey: true } })
  expect(await ui.find({ type: 'Button', key: 'translate' })).toBeFalsy()
  await ui.unmount()
})

// EN never takes a column beside the other bands: it sits on a line of its own
// at the end. Claude Code's own placeholder (how the harness hands the bands
// beneath), or a band beneath that fails, is never nested: the column then
// holds EN's row alone.
for (const [name, beneath] of [
  ['the engine placeholder', () => ({ type: 'engine', ref: 0 })],
  ['a band beneath that throws', () => { throw new Error('boom') }],
] as const)
  test(`EN stands alone over ${name}`, async ($, on) => {
    box(on, ['Ahoj'], ok('Hello'), beneath)
    const ui = await $.ui.mount(BAND)
    const [root, row, ...rest] = (await ui.findAll({ type: 'Box' })) as any[]
    expect(rest).toEqual([])
    expect(root.children.length).toBe(1)
    expect(row.props).toEqual({ flexDirection: 'row', justifyContent: 'flex-end' })
    expect((await ui.find({ key: 'translate' }))?.props.label).toBe('🌐 EN')
    await ui.unmount()
  })

const FOOT = {
  plugin: 'prompt-translate',
  component: 'SessionMode',
  surface: 'desktop',
  props: { modes: [] },
  viewport: { columns: 100, rows: 40 },
} as any

// On the desktop EN is a button in the footer, and the line above the prompt goes.
test('desktop: EN sits in the footer, a press translates, no line above', async ($, on) => {
  const { filled } = box(on, ['Ahoj'], ok('Hello'))
  const foot = await $.ui.mount(FOOT)
  expect((await foot.find({ type: 'Button', key: 'translate' }))?.props).toMatchObject({ label: '🌐 EN', dimColor: false })
  await foot.press({ key: 'translate' })
  expect(filled).toEqual([{ text: 'Hello', mode: 'replace' }])
  const band = await $.ui.mount(BAND)
  expect(await band.find({ type: 'Button', key: 'translate' })).toBeFalsy()
  await Promise.all([foot.unmount(), band.unmount()])
})

test('desktop: EN in the footer is dim and says Translating while a translation runs', async ($, on) => {
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  box(on, ['Ahoj'], async () => {
    await held
    return ok('Hello')
  })
  const foot = await $.ui.mount(FOOT)
  const press = foot.press({ key: 'translate' })
  const props = async () => (await foot.find({ key: 'translate' }))?.props
  for (let i = 0; i < 50 && !(await props())?.dimColor; i++);
  // The desktop draws a dim button at full strength under the pointer: the label says it too
  expect(await props()).toMatchObject({ dimColor: true, label: '🌐 Translating…' })
  release()
  await press
  expect(await props()).toMatchObject({ dimColor: false, label: '🌐 EN' })
  await foot.unmount()
})

// A band already drawn redraws when the footer takes EN or gives it back.
test('a desktop band already drawn drops EN once the footer has it, and takes it back when the chat is too narrow', async ($, on) => {
  box(on, ['Ahoj'], ok('Hello'))
  const band = await $.ui.mount(BAND)
  expect(await band.find({ type: 'Button', key: 'translate' })).toBeTruthy()
  const foot = await $.ui.mount(FOOT)
  expect(await band.find({ type: 'Button', key: 'translate' })).toBeFalsy()
  const narrow = await $.ui.mount({ ...FOOT, viewport: { columns: 59, rows: 40 } })
  expect(await narrow.find({ key: 'translate' })).toBeFalsy()
  expect((await band.find({ type: 'Button', key: 'translate' }))?.props.label).toBe('🌐 EN')
  await Promise.all([band.unmount(), foot.unmount(), narrow.unmount()])
})

test('the terminal draws no EN in the footer and keeps it above the prompt', async ($, on) => {
  box(on, ['Ahoj'], ok('Hello'))
  // Even with the desktop's footer holding it at the same time.
  const desk = await $.ui.mount(FOOT)
  const foot = await $.ui.mount({ ...FOOT, surface: 'terminal' })
  expect(await foot.find({ key: 'translate' })).toBeFalsy()
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await band.find({ key: 'translate' }))?.props.label).toBe('🌐 EN')
  await Promise.all([desk.unmount(), foot.unmount(), band.unmount()])
})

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
const toggles: Plugin = {
  name: 'toggles',
  register(on) {
    on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
      const { Box, Button } = $.ui.resolve(e)
      const drawn = (await next(e)) as any
      const at = (c: any) => ['cli', 'open', 'translate'].indexOf(c?.props?.key)
      const row: any[] = drawn?.props?.key === 'footer' ? drawn.children : [drawn]
      return Box({ key: 'footer', gap: 1, children: [...row, Button({ key: 'open', label: 'Toggles', onPress: () => $.ui.toast('Toggles') })].sort((a, b) => at(a) - at(b)) })
    })
  },
}

// This mod at each place in the chain, the others in both orders around it: all six nestings, then one or both missing
const CHAINS: [outer: Plugin[], inner: Plugin[]][] = [
  [[], [dot, toggles]],
  [[], [toggles, dot]],
  [[dot], [toggles]],
  [[toggles], [dot]],
  [[dot, toggles], []],
  [[toggles, dot], []],
  [[], [dot]],
  [[dot], []],
  [[], [toggles]],
  [[toggles], []],
  [[], []],
]
for (const [outer, inner] of CHAINS) {
  const names = [...outer.map(p => p.name), 'translate', ...inner.map(p => p.name)]
  const plugins = [...outer.map(p => ({ ...p, tier: 'prepend' as const })), ...inner.map(p => ({ ...p, tier: 'append' as const }))]
  test(`footer order with ${names.join(' over ')}`, { plugins }, async ($, on) => {
    const { filled } = box(on, ['Ahoj'], ok('Hello'))
    const ui = await $.ui.mount(FOOT)
    const rows = (await ui.findAll({ key: 'footer' })) as any[]
    expect(rows.length).toBe(1)
    expect(rows[0].children.map((c: any) => c.props?.key ?? 'modes')).toEqual(['modes', ...['cli', 'open', 'translate'].filter(k => k === 'translate' || plugins.some(p => p.name === (k === 'cli' ? 'dot' : 'toggles')))])
    await ui.press({ key: 'translate' })
    expect(filled.map(f => f.text)).toEqual(['Hello'])
    await ui.unmount()
  })
}

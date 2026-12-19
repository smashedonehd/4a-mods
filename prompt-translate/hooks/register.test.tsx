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

const BESIDE = {
  plugin: 'prompt-translate',
  component: 'BesidePrompt',
  surface: 'desktop',
  props: { maxColumns: 20, floatRows: 0, floatColumns: 0, isWorking: false },
} as any

// On the desktop EN is a cell beside the message box, pressed with the pointer,
// and the line above the prompt goes.
test('desktop: EN sits beside the prompt, a click translates, no line above', async ($, on) => {
  const { filled } = box(on, ['Ahoj'], ok('Hello'))
  const cell: any = await $.ui.mount(BESIDE) // `pointer` is missing from some builds' Mounted type
  expect((await cell.find({ type: 'Client', key: 'translate' }))?.props.module).toMatch(/en\.tsx$/)
  await cell.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  expect(filled).toEqual([{ text: 'Hello', mode: 'replace' }])
  const band = await $.ui.mount(BAND)
  expect(await band.find({ type: 'Button', key: 'translate' })).toBeFalsy()
  await band.unmount()
  // A gutter too narrow for EN: no cell, and the line above comes back.
  const narrow = await $.ui.mount({ ...BESIDE, props: { ...BESIDE.props, maxColumns: 3 } })
  expect(await narrow.find({ type: 'Client', key: 'translate' })).toBeFalsy()
  const back = await $.ui.mount(BAND)
  expect((await back.find({ key: 'translate' }))?.props.label).toBe('🌐 EN')
  await Promise.all([cell.unmount(), narrow.unmount(), back.unmount()])
})

test('a right click, a pointer down or a post that is no press translates nothing', async ($, on) => {
  const { asked } = box(on, ['Ahoj'], ok('Hello'))
  const cell: any = await $.ui.mount(BESIDE) // `pointer` is missing from some builds' Mounted type
  await cell.pointer({ type: 'down', x: 1, y: 0, button: 'left' })
  await cell.pointer({ type: 'up', x: 1, y: 0, button: 'right' })
  await cell.post({ other: true })
  expect(asked.length).toBe(0)
  await cell.unmount()
})

// A band already drawn redraws when the desktop cell starts or stops fitting.
test('a desktop band already drawn drops EN once the cell fits, and takes it back', async ($, on) => {
  box(on, ['Ahoj'], ok('Hello'))
  const band = await $.ui.mount(BAND)
  expect(await band.find({ type: 'Button', key: 'translate' })).toBeTruthy()
  const cell = await $.ui.mount(BESIDE)
  expect(await band.find({ type: 'Button', key: 'translate' })).toBeFalsy()
  await cell.redraw({ ...BESIDE.props, maxColumns: 4 })
  expect(await cell.find({ type: 'Client', key: 'translate' })).toBeFalsy()
  expect(await band.find({ type: 'Button', key: 'translate' })).toBeTruthy()
  await Promise.all([band.unmount(), cell.unmount()])
})

test('the terminal draws no cell beside the prompt and keeps EN above it', async ($, on) => {
  box(on, ['Ahoj'], ok('Hello'))
  // Even with the desktop cell fitting at the same time.
  const desk = await $.ui.mount(BESIDE)
  const cell = await $.ui.mount({ ...BESIDE, surface: 'terminal' })
  expect(await cell.find({ type: 'Client', key: 'translate' })).toBeFalsy()
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await band.find({ key: 'translate' }))?.props.label).toBe('🌐 EN')
  await Promise.all([desk.unmount(), cell.unmount(), band.unmount()])
})

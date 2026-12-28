import type { EngineInterface, On, SessionUsage } from 'claude-code'

import { agentsNow, flipCli, lang, openPane, selfId } from '../register'
import { chooser, NO_SKIN } from './chooser'
import { stateOf, tokensOf } from './facts'
import type { Agents, Shared, State } from './facts'
import { altOf } from './kit.mjs'
import { clean, planIn } from './look'
import type { Drawn, Told } from './ruler'
import { SKINS, skinOf } from './skins.mjs'
import type { Draw, Face, Settings } from './skins.mjs'
import { WORDS } from './words'

// The display above the prompt: one picture in place of the rows of cache-keeper, plan-keeper and this mod, drawn in the skin the person
// chose on the tab Skins of the Toggles pane. Without a skin the rows stay as they are

const words = () => WORDS[lang]

const WRAP_UP = 'mcp__ccd_turn__wrap_up'
const TOGGLES = 'plugin-toggles'
// The place in its pane, on its open tab Skins, for the choice
const SLOT = 'skins-slot'
// Its open tab, which it alone writes
const TAB_REF = { plugin: 'plugin-toggles', key: 'tab' } as const
// It opens its pane on the tab named here
const ASK_TAB_REF = { plugin: 'savvy-progress', key: 'togglesTab' } as const
const SKIN_REF = { plugin: 'savvy-progress', key: 'skin' } as const
const QUESTION_REF = { plugin: 'savvy-progress', key: 'question' } as const
// Rung by a click: a write draws again what read it while it was drawn, and no other instance
const BELL_REF = { plugin: 'savvy-progress', key: 'bell' } as const
// A press for the mod whose thing it is
const PRESS_REF = { plugin: 'savvy-progress', key: 'press' } as const
const SHARED_REF = { plugin: 'cache-keeper', key: 'shared' } as const
const CLI_REF = { plugin: 'savvy-progress', key: 'cliMode' } as const

const LINE = 300 // px of the line that tells how large a cell is
const CELL = 7.56, ROW = 20.2 // px of a cell and of a row until they are measured
const BLANK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'
// How many times larger than what they measure the ruler and the glass are: sizes come in whole cells. The app takes no percentage of four digits
const ZOOM = 9
const LARGE = `${ZOOM * 100}%`
// ms for which the whole picture lies over a new frame: that one takes some 70 to load, and what moves would be missing meanwhile
const COVER = 400
// ms between two clicks in one place from which on the second one is meant, as Windows has it
const DOUBLE = 500

// The commands behind the presses, for a mod that does not take them, whose they are, and what a toast calls each
const COMMANDS: Record<string, (value: string) => [name: string, args: string, owner: string, label: string]> = {
  auto: v => ['cache', `handoff auto ${v}`, 'cache-keeper', words().auto(v)],
  warm: v => ['keepwarm', v, 'cache-keeper', words().warm(v)],
  handoff: () => ['handoff', '', 'cache-keeper', words().handoff],
  plan: () => ['plan-keeper', '', 'plan-keeper', words().plan],
  cliAgents: () => ['cli-agents', '', 'cli-agents', words().cliAgents],
}
// The name of a thing in the picture: of its Client and of the hover it shares with its light
// The skin is in it too, so that a click meant for the last picture does nothing in the next; the first skin goes without
const spot = (key: string, pic = last) => `z-${pic?.face}-${key}${pic && pic.skin !== SKINS[0]!.id ? `-${pic.skin}` : ''}`
const FACES: Record<string, Face> = { back: 'main', cache: 'cache', context: 'handoff', offerAt: 'handoff', auto: 'handoff', ask: 'ask' }

// Nothing chosen, or an id nobody knows: no skin
const knownOf = (id: unknown) => (SKINS.some(k => k.id === id) ? (id as string) : NO_SKIN.id)
const wordsOf = (err: unknown) => String((err as Error)?.message ?? err).split('\n')[0]!.slice(0, 160)
async function offerRow($: any) {
  return (await $.config.list()).find((r: any) => r.key.startsWith('cache-keeper') && r.key.endsWith('.handoffOfferAt'))
}

// What the person was asked last
let ask = ''
// Set in this copy of the mod. Until then the question in the state is the right one: after a reload the copy before still ends its dialogs
let isOwnAsk = false
// What the other mods and the store hold, read again every 5 s: no command started here changes it
let readAt = 0
let firstRead: Promise<unknown> | undefined
let offer: string | undefined
let options: readonly string[] = []
// What the person sees now
let face: Face = 'main'
let question = ''
let isClosed = false
// The rows of the mods under the display
let hasRows = false
// The low form; the other faces are always drawn whole, and Back leads to the low one again
let isCompact = false
const isLow = () => isCompact && face === 'main'
// The end of keep warm that was told last, undefined before the first one, and how many hours it was set for, 0 when that is not known
let warmUntil: number | undefined
let hours = 0
let isWorking = false
// The chosen display, for all chats, undefined until the store was read, and how many times one was chosen in this chat
let skin: string | undefined
let picks = 0
const isOn = () => skin !== undefined && skin !== NO_SKIN.id
// What the band drew last, for the small pictures of the choice
let drawnState: State | undefined
let now = 0
// The picture, and the light of each of its zones, drawn ahead: the app itself shows the one under the pointer
// `frame`: what moves in it, drawn at the time `since`; `key`: all it was drawn from but the time
let last: (Omit<ReturnType<Draw>, 'light' | 'parts'> & { key: string; skin: string; face: Face; low: boolean; under?: string; frame?: string; over?: string; since: number; alt: string; lights: string[] }) | undefined
// A picture or a frame without the delays of what moves, the only place where the clock is in it: two that are the same so show the same
const timeless = (svg = '') => svg.replace(/(steps\(\d+\) |animation-delay:)-[\d.]+s/g, '$1')
// What the band read last, for the drawing a click asks for: that one does not wait
type Read = [usage: SessionUsage, agents: Agents, cli: boolean, shared: Shared | undefined]
let lastRead: Read | undefined
let isClicked = false
const failed = new Set<string>() // the displays that threw, each told once
let lastClick = '' // what was clicked, and when
// The press that counted last: when, where its thing stood, in a picture how high and wide and with what under it. Without a place: the button
// that brings the display back
type Press = { x: number; y: number; w: number; h: number; at: number; high: number; width: number; hasRows: boolean }
let pressed = {} as Press
// The width of the picture in px: 8 to a cell until the ruler and the glass have told, then corrected twice at most for each width of the band
let width = 0
let bodyColumns = 0
let fixes = 0
let cell = 0
let row = 0
let columns = 0
let rows = 0

// The rest of a double click: it would undo the first, or press what that brought under the pointer. It is told by its place. A picture of another
// height, or with other rows under it, has moved nobody knows how far, so left and right alone count; in one of another width nothing does
const isRest = (it: Press) => Math.abs(it.at - pressed.at) < DOUBLE && (it.width !== pressed.width ||
  it.x < pressed.x + pressed.w && pressed.x < it.x + it.w && (it.high !== pressed.high || it.hasRows !== pressed.hasRows || it.y < pressed.y + pressed.h && pressed.y < it.y + it.h))

async function ring($: any) {
  await $.state.set(BELL_REF, Math.random()).catch(() => $.ui.invalidate('ui.render'))
}
async function publish($: any) {
  await $.state.set(SKIN_REF, skin ?? NO_SKIN.id)
}
// Without a skin nobody sees the question: it is only remembered here
async function setAsk($: any, words: string) {
  ask = words
  isOwnAsk = true
  if (isOn()) await $.state.set(QUESTION_REF, words).catch(() => {})
}
async function takeAsk($: any) {
  if (isOwnAsk) return
  const held = await $.state.get(QUESTION_REF).catch(() => undefined)
  if (isOwnAsk || !held) return
  const was = ask
  ask = clean(held.value)
  if (ask !== was && face === 'ask') face = 'main'
}

// What the settings and the store hold: true when some of it is new
async function readOthers($: any) {
  readAt = await $.clock.now()
  const picksThen = picks
  const [set, kept] = await Promise.all([offerRow($).catch(() => null), $.store.get('skin').catch(() => skin)])
  const was = JSON.stringify([offer, options])
  if (picks === picksThen && knownOf(kept) !== skin) {
    skin = knownOf(kept)
    // Later: nothing may be written while something is drawn, and the first reading is made then
    $.clock.after(0, () => void publish($).catch(() => {}))
  }
  // Null: the settings cannot be read now, which says nothing
  if (set !== null) [offer, options] = set ? [String(set.value ?? ''), set.options ?? []] : [undefined, []]
  return JSON.stringify([offer, options]) !== was
}
// Only the first drawing waits for what the others hold; later it is read beside the drawing, which is asked for again when it is new
async function readFirst($: any) {
  await (firstRead ??= Promise.all([readOthers($).catch(() => {}), $.store.get('compact').then((v: unknown) => { isCompact = v === true }).catch(() => {})]))
}

// The store first: a read of it that began before is then told by `picks`, and one that begins later finds the new choice
async function setSkin($: any, id: string) {
  try {
    await $.store.set('skin', id)
  } catch (err) {
    $.ui.toast(words().unchanged(wordsOf(err)), { timeoutMs: 8000 })
    return
  }
  skin = knownOf(id)
  picks++
  await $.state.set(QUESTION_REF, isOn() ? ask : '').catch(() => {})
  await publish($)
}

// The app opens the pane behind a tab of its own that is in front, and no call tells that or brings the pane out.
// But it draws only what is on screen: not drawn since the press (`was`, the count then), the pane is behind
let draws = 0
let looks = 0
// A command waits for the end of the turn. A plugin-toggles that hears this write opens its pane at once, and writes its own `tab` with it
async function openSkins($: any) {
  const was = draws, mine = ++looks // of quick presses only the last one tells
  const { version } = await $.state.get(TAB_REF)
  await $.state.set(ASK_TAB_REF, 'skins')
  $.ui.invalidate('ui.render') // on screen it is drawn again, also with nothing new in it
  $.clock.after(1500, () => void (async () => {
    if (mine !== looks) return
    if ((await $.state.get(TAB_REF)).version === version) $.ui.toast(words().noToggles, { timeoutMs: 8000 })
    else if (draws === was) $.ui.toast(words().behind)
  })())
}

async function setOffer($: any, value: string) {
  try {
    const row = await offerRow($)
    if (!row) return $.ui.toast(words().missing(words().offer(value)))
    const r = await $.config.set({ key: row.key, value })
    if (r?.deny) throw new Error(r.deny)
    offer = String((await offerRow($))?.value)
  } catch (err) {
    $.ui.toast(`${words().offer(value)}: ${wordsOf(err)}`, { timeoutMs: 8000 })
  }
}

// The mod whose thing it is hears the write, passes on '' in its place and acts at once, in a running turn too. One that is off, or too old, leaves it
async function isTaken($: any, press: string) {
  try {
    await $.state.set(PRESS_REF, press)
    if ((await $.state.get(PRESS_REF)).value === '') return true
  } catch {}
  await $.state.set(PRESS_REF, '').catch(() => {})
  return false
}

// A command runs only once the chat is idle, and the app drops a press after 10 s: it is started once the press is over, never awaited in it
const waiting = new Set<string>()
async function run($: any, what: string, value: string) {
  const [name, args, owner, label] = COMMANDS[what]!(value)
  const line = `/${name} ${args}`
  if (waiting.has(line)) return $.ui.toast(words().isWaiting(label))
  waiting.add(line)
  let command: string | undefined
  if (!(await isTaken($, `${what}:${value}`))) {
    // cache-keeper puts ck- before a name that was taken; one of these names may as well be another mod's
    const own = (await $.command.list().catch(() => [])).filter((c: any) => c.source === 'plugin' && (c.plugin ?? owner).split('@')[0] === owner).map((c: any) => c.name)
    command = [`ck-${name}`, name].find(n => own.includes(n))
    if (!command) {
      waiting.delete(line)
      return $.ui.toast(words().missing(label))
    }
    if (isWorking) $.ui.toast(words().waits(label))
  }
  $.clock.after(0, () => void (async () => {
    try {
      if (command) await $.command.run({ command, args })
    } catch (err) {
      $.ui.toast(`${label}: ${wordsOf(err)}`, { timeoutMs: 8000 })
    } finally {
      waiting.delete(line)
      await ring($)
    }
  })())
}

// The one way of every click in the picture and every press of a button
async function act($: any, key: string, isPicture: boolean) {
  const [what = '', value = ''] = key.replace(/^keep:/, 'warm:').split(':')
  // What these write draws again what shows it
  if (what === 'skin') return setSkin($, value)
  if (what === 'settings') return openSkins($)
  if (what === 'agents') return openPane($)
  if (what === 'cli') return flipCli($, selfId)
  // With the offer off no turn's end starts a handoff, and auto on changes nothing: its face says so and has the choice
  if (COMMANDS[what] && !(key === 'auto:on' && offer === 'off')) return run($, what, value)
  if (what === 'offer') await setOffer($, value)
  // On a picture that is about to go, whose successor takes its time: a second click there would undo the first
  else if (isPicture && (last?.skin !== skin || last?.face !== face || last?.low !== isLow())) return
  else if (what === 'size' || (what === 'wheel' && isLow())) {
    isCompact = !isLow()
    face = 'main'
    void $.store.set('compact', isCompact).catch(() => {})
  } else if (what === 'wheel') face = face === 'main' ? 'more' : 'main'
  else if (what === 'rows') hasRows = !hasRows
  else if (what === 'close' || what === 'open') isClosed = what === 'close'
  // What opened a face closes it again, but not auto: with the offer off it leads to the choice, wherever it is pressed
  else face = FACES[what] === face && what !== 'auto' ? 'main' : FACES[what] ?? face
  if (what === 'ask') question = ask
  isClicked = isPicture
  await ring($)
}

// Answered, or gone with its chat. `behind`: the question that waited behind that one
async function endAsk($: any, behind = '') {
  if (ask === behind && face !== 'ask') return
  if (face === 'ask') face = 'main'
  await setAsk($, behind)
  if (isOn()) await ring($)
}

// Called by the mod's own hooks: an event without a matcher takes one hook of a mod
export async function startDisplay($: EngineInterface) {
  const kept = await $.store.get('skin').catch(async () => (await $.state.get(SKIN_REF)).value).catch(() => undefined)
  if (!picks) skin = knownOf(kept)
  if (isOn()) await takeAsk($)
  await publish($).catch(() => {})
}
// A turn of the chat itself, not of an agent
export async function turnDisplay($: EngineInterface) {
  await endAsk($)
}
export async function endDisplay($: EngineInterface, reason: string) {
  // Turned off: plugin-toggles offers the tab Skins no longer
  if (reason === 'unload') return void (await $.state.set(SKIN_REF, '').catch(() => {}))
  // Another conversation comes, and the question goes with this one. The end is short: nothing is written
  ask = ''
  isOwnAsk = true
  if (face === 'ask') face = 'main'
}

export function registerDisplay(on: On) {
  // A /clear, a /resume and a /branch empty the state, and no session.start follows
  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    await publish($).catch(() => {})
    return next(e)
  })

  // What is wanted from the person: the question of the wrap-up box, of a question dialog, or a permission
  // The calls of agents come here too (`agentId`), and none of them ends or replaces the question of the chat
  on('tool.call', { tool: WRAP_UP }, async ($, e, next) => {
    if (e.agentId === undefined) await setAsk($, clean((e as { ask?: unknown }).ask))
    return next(e)
  })
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    // The dialog of an agent only stands in front of it
    const behind = e.agentId === undefined ? '' : ask
    const mine = clean((e as { questions?: { question?: string }[] }).questions?.[0]?.question)
    await setAsk($, mine)
    if (isOn()) await ring($)
    try {
      return await next(e)
    } finally {
      if (e.agentId === undefined || ask === mine) await endAsk($, behind)
    }
  })

  // Runs only where the band is really drawn, so its word proves that the app took the tree
  on('ui.message', async ($, e, next) => {
    let isNew = false
    if (e.element === 'ruler') {
      const wide = (LINE * ZOOM) / (e.data as Told).columns
      isNew = Math.abs(wide - (cell || CELL)) > 0.02
      cell = wide
    } else if (e.element === 'glass') {
      const told = e.data as Told
      if (columns === told.columns / ZOOM && rows === told.rows / ZOOM) return {}
      ;[columns, rows] = [told.columns / ZOOM, told.rows / ZOOM]
      // Only whole rows are told, so half of one more is the best guess
      const high = (told.px * ZOOM) / (told.rows + 0.5)
      isNew = Math.abs(high - (row || ROW)) > 0.2
      row = high
    } else {
      // A thing in the picture. One of a face that is gone by now does nothing
      const zone = last?.zones.find(z => spot(z.key) === e.element)
      if (!zone) return next(e)
      const { clickedAt } = e.data as { clickedAt: number }
      // The same click told twice
      if (`${e.element} ${clickedAt}` === lastClick) return {}
      lastClick = `${e.element} ${clickedAt}`
      const press = { ...zone, at: clickedAt, high: last!.high, width, hasRows }
      if (isRest(press)) return {}
      pressed = press
      await act($, zone.key, true)
      return {}
    }
    const real = Math.round(columns * cell)
    if (real > 0 && Math.abs(real - width) > 2 && fixes < 2) {
      fixes++
      width = real
      isNew = true
    }
    // The tab Skins goes by the size of a cell too, and does not hear the bell
    if (isNew && e.element === 'ruler') $.ui.invalidate('ui.render')
    else if (isNew) await ring($)
    return {}
  })

  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const asked = $.state.get(SKIN_REF).catch(() => undefined)
    const kept = isOn() ? undefined : await asked
    skin ??= kept?.value === undefined ? undefined : knownOf(kept.value)
    if (!isOn()) {
      last = drawnState = undefined
      return next(e)
    }
    // All that a drawing asks of the host it asks at once: a click waits for each trip that comes after another.
    // These are waited for on every way out: a read that ends after the drawing is not heard, and the next click would show nothing
    const heard = Promise.all([$.clock.now(), asked, $.state.get(BELL_REF).catch(() => {}), takeAsk($)]).then(([at]) => { now = at })
    const before = isClicked ? lastRead : undefined
    isClicked = false
    // Without the band its frame goes too: the next drawing makes a new one, with its cover
    const without = async () => { last = undefined; await heard; return next(e) }
    const plan = planIn(e.props.rows)
    if (e.props.hasSurvey || plan === null) return without()

    isWorking = e.props.isWorking
    await readFirst($)
    if (!isOn()) return without()
    const under = hasRows ? e.props.rows : e.props.rows.filter(r => !/^(cache-keeper|plan-keeper|savvy-progress)(@|$)/.test(r.plugin))
    const askUnder = async () => under.length > 0 && (await next({ ...e, props: { ...e.props, rows: under } }))
    // Asked for ahead, so that a click does not wait for them after its drawing; one that fails is told where it is awaited
    const early = isClosed ? undefined : askUnder()
    early?.catch(() => {})
    const states = Promise.all([
      agentsNow($).catch((): Agents => ({ row: null, runs: [] })),
      $.state.get(CLI_REF).then(r => r.value === true, () => false),
      // Null: Cache Keeper was turned off, and nobody tells
      $.state.get(SHARED_REF as never).then(r => (r.value ?? undefined) as Shared | undefined, () => undefined),
    ])
    const reading: Promise<Read> = Promise.all([$.session.usage(), states, heard]).then(([usage, held]) => [usage, ...held])
    const stateWith = ([usage, agents, , shared]: Read) => stateOf({ usage, now, offerAt: tokensOf(offer), isWorking, ask, plan, agents, shared })
    // What a drawing shows of a reading
    const shownOf = (read: Read) => JSON.stringify([stateWith(read), read[2], read[3]])
    void reading.then(read => {
      lastRead = read
      if (before && shownOf(read) !== shownOf(before)) return ring($)
    }).catch(() => {})
    await heard
    if (now - readAt > 5000) {
      readAt = now
      $.clock.after(0, () => void readOthers($).then(isNew => (isNew ? ring($) : undefined)).catch(() => {}))
    }
    const read = before ?? await reading, [, , cli, shared] = read
    const state: State = drawnState = stateWith(read)

    const { Box, Button, Client, Svg } = $.ui.resolve(e)
    if (isClosed) {
      return (
        <Box flexDirection="column" rowGap="xs">
          {await without()}
          <Box><Button key="open" plain dimColor onPress={() => { pressed = { at: Date.now() } as Press; return act($, 'open', false) }}>{words().show}</Button></Box>
        </Box>
      )
    }

    if (bodyColumns !== e.props.bodyColumns) {
      bodyColumns = e.props.bodyColumns
      fixes = 0
      if (!columns) width = bodyColumns * 8
    }
    const w = Math.max(440, Math.min(1100, width))
    const until = shared && (shared.warmUntil > now ? new Date(shared.warmUntil).toTimeString().slice(0, 5) : '')
    // Whoever sets keep warm, a press or a command in the chat, sets it for whole hours: an end that changes tells them, for they have just begun.
    // The first one told may be hours old
    if (shared && shared.warmUntil !== warmUntil) {
      const left = (shared.warmUntil - now) / 3_600_000
      hours = warmUntil !== undefined && Math.abs(left - Math.round(left)) < 1 / 60 ? Math.round(left) : 0
      warmUntil = shared.warmUntil
    }
    const set: Settings = { options, offer: offer ?? '', auto: shared?.auto, until, hours, cli, rows: hasRows, question }
    // The drawing stays the same string until something in it changes, so the app keeps the picture; a new one goes on turning where that one was
    // A click may change the face while this waits, and a choice the skin: one drawing holds to one of each
    const shown = face, low = isLow(), { id, name, draw } = skinOf(skin)
    const tell = (err: unknown) => {
      if (!failed.has(id)) $.ui.toast(words().failed(words().skins[id] ?? name, wordsOf(err)), { timeoutMs: 8000 })
      failed.add(id)
    }
    const paint = async (draw: Draw) => {
      const key = JSON.stringify([id, shown, low, w, state, set])
      if (last?.key === key) return last
      const { light, parts, ...drawn } = draw(state, w, { face: shown, set, low, clock: now })
      // Another figure may look the same, such as a few tokens more
      if (last?.face === shown && last.skin === id && timeless(last.svg) === timeless(drawn.svg)) return last = { ...last, key }
      // A frame is loaded anew with every new string, so the one that is there stays for as long as nothing in it is new
      const cut = parts(), kept = cut && timeless(last?.frame) === timeless(cut.frame) ? last : undefined
      if (cut && !kept) $.clock.after(COVER, () => void ring($))
      const lightOf = (key: string) => {
        try {
          return light(key)
        } catch (err) {
          tell(err)
          return BLANK
        }
      }
      return last = { ...drawn, ...cut, frame: kept?.frame ?? cut?.frame, since: kept?.since ?? now, key, skin: id, face: shown, low, alt: altOf(state), lights: drawn.zones.map(z => lightOf(z.key)) }
    }
    // The first display stands in for one that throws, under the name of the chosen one: its clicks count as clicks on that
    const pic = await paint(draw).catch(err => {
      tell(err)
      return paint(SKINS[0]!.draw)
    })
    const px = Math.round(pic.high * (width / w))
    const [others] = await Promise.all([early ?? askUnder(), states])
    // From the units of the drawing to cells and rows, which may be parts of one
    const [across, down] = [(n: number) => +((n * width) / w / (cell || CELL)).toFixed(3), (n: number) => +((n * width) / w / (row || ROW)).toFixed(3)]
    const above = (source: string, isInteractive?: true) => <Box position="absolute" top={0} left={0} width="100%" flexDirection="column"><Svg isInteractive={isInteractive} source={source} alt="" width={4096} height={px} /></Box>
    return (
      <Box flexDirection="column" rowGap="xs">
        {/* "transparent" is no colour to the app, it takes that of the letters: a light line */}
        <Box flexDirection="column" borderStyle="round" borderColor="#00000000" padding={0} overflow="hidden">
          {/* What moves lies in a frame, where the graphics card moves it by itself: in a picture every step is painted anew */}
          <Svg source={pic.under ?? pic.svg} alt={pic.alt} width={4096} height={px} />
          {pic.frame && above(pic.frame, true)}
          {pic.over && above(pic.over)}
          {pic.frame && now - pic.since < COVER && above(pic.svg)}
          {/* The app shows each of these while the pointer is on the thing of the same scope: no hook runs, so it is there at once.
              The app passes over a scope that restyles nothing, so each thing below names the `top` it has anyway */}
          {pic.zones.map((z, i) => (
            <Box position="absolute" top={0} left={0} width="100%" flexDirection="column" display="none" hover={{ scope: spot(z.key, pic), display: 'flex' }}><Svg source={pic.lights[i]!} alt="" width={4096} height={px} /></Box>
          ))}
          <Box position="absolute" top={0} left={0} flexDirection="column">
            <Svg source={BLANK} alt="" width={LINE} height={1} />
            <Box position="absolute" top={0} left={0} width={LARGE}><Client key="ruler" module="./ruler.tsx" width="100%" props={{ px: 1 } satisfies Drawn} /></Box>
          </Box>
          {/* With a height in cells the app lets the Client grow to the whole Box, and the least height then makes it as high as the picture */}
          <Box position="absolute" top={0} left={0} width={LARGE} height={1} minHeight={LARGE} flexDirection="column">
            <Client key="glass" module="./ruler.tsx" width="100%" flexGrow={1} props={{ px } satisfies Drawn} />
          </Box>
          {pic.zones.map(z => (
            <Box position="absolute" top={down(z.y)} left={across(z.x)} width={across(z.w)} height={down(z.h)} flexDirection="column" hover={{ scope: spot(z.key, pic), top: down(z.y) }}>
              <Client key={spot(z.key, pic)} module="./touch.tsx" width="100%" flexGrow={1} props={{ columns: across(z.w), rows: down(z.h) }} />
            </Box>
          ))}
        </Box>
        {others}
      </Box>
    )
  })

  // The choice of the display, on the tab Skins of plugin-toggles. That one hands on `next` there and puts the answer into its place for it.
  // It stands above this mod when both come from the marketplace, and beneath it when this one comes from a folder of mods
  on('ui.render', { plugin: '*', component: 'Pane', requestId: TOGGLES }, async ($, e, next) => {
    if (e.surface === 'desktop') draws++ // as it begins: one under way at a press is no sign of what came after
    const pane = (await next(e)) as any
    if (e.surface !== 'desktop' || e.props.placement === 'widget') return pane
    const isBeneath = !pane || pane.type === 'engine'
    const at = isBeneath ? -1 : (pane.children ?? []).findIndex((c: any) => c?.props?.key === SLOT)
    // Another of its tabs is open
    if (!isBeneath && at < 0) return pane
    // Not the bell: every click in the display and every new frame would draw all the small pictures again
    await $.state.get(SKIN_REF).catch(() => {})
    await readFirst($)
    const state = drawnState ?? stateOf({ usage: await $.session.usage(), now: await $.clock.now(), offerAt: tokensOf(offer), isWorking, ask, agents: { row: null, runs: [] } })
    const section = chooser($.ui.resolve(e), { skins: [NO_SKIN, ...SKINS], chosen: skin ?? NO_SKIN.id, state, columns: e.props.bodyColumns, cell: cell || CELL, words: words(), isRtl: lang === 'he', choose: id => act($, `skin:${id}`, false) })
    return (isBeneath ? section : { ...pane, children: pane.children.with(at, { ...pane.children[at], children: [section] }) }) as never
  }).catch((_$, e, next) => next(e))
}

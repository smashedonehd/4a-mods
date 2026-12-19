import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Row, Worker, WorkerStatus } from '../types'
import { parseChunk } from './parse'

const PANE = 'cli-agents'
// The engine draws the first 100,000 characters of a pane's texts; the newest rows are
// kept within this, which also stays under the state limit even fully JSON-escaped.
const DRAW_MAX = 80_000
// And at most this many rows: a row is up to 3 nodes, a pane at most 20,000.
const ROWS_MAX = 2_000
// The most one tick reads of a transcript; a larger backlog comes over the next ticks.
// its base64 answer is exactly 4 MiB, the most fs.read answers
const READ_MAX = 3 << 20

// savvy-progress's CLI workers, copied only when they change: its `agents` is rewritten
// every second, and a pane that read it would redraw all its rows as often
const workers = atom({ plugin: 'cli-agents', key: 'workers' } as const, [])
const selected = atom({ plugin: 'cli-agents', key: 'selected' } as const, '')
const rows = atom({ plugin: 'cli-agents', key: 'rows' } as const, [])
const sent = atom({ plugin: 'cli-agents', key: 'sent' } as const, '')
// savvy-progress lists the CLI workers and says which one the person asked for
const savvyAgents = { plugin: 'savvy-progress', key: 'agents' } as const
const savvyView = { plugin: 'savvy-progress', key: 'cliView' } as const

// The follower of the shown worker's transcript file; it starts over on a reload or another pick.
type Follow = { id: string; offset: number; rest: string; skip: Set<string>; rows: Row[] }
let follow: Follow | undefined
const paths = new Map<string, string>()
// When a transcript was last looked for in vain; it is looked for again after MISS_MS.
const misses = new Map<string, number>()
const MISS_MS = 10_000
let viewVersion = -1
// A tick still reading; the next one skips, so two never read the same bytes.
let busy = false

const GLYPH: Record<WorkerStatus, string> = { running: '●', done: '✓', failed: '✕' }

// Claude Code's own folder, as connector-trim finds it: CLAUDE_CONFIG_DIR when set, else
// .claude at home; a USERPROFILE that is no Windows path (WSL hands one over) is not it.
const configDir = async ($: EngineInterface): Promise<string> => {
  const [profile = '', home = '', config = ''] = await Promise.all([$.env.get('USERPROFILE'), $.env.get('HOME'), $.env.get('CLAUDE_CONFIG_DIR')])
  if (config) return config.replace(/\\/g, '/').replace(/\/+$/, '')
  return `${(/^[A-Za-z]:[\\/]/.test(profile) ? profile : home || profile).replace(/\\/g, '/').replace(/\/+$/, '')}/.claude`
}

// Finds `<id>.jsonl` under ~/.claude/projects; a worker runs in a project folder of its own.
const findPath = async ($: EngineInterface, id: string): Promise<string> => {
  const known = paths.get(id)
  if (known) return known
  const now = await $.clock.now()
  if (now - (misses.get(id) ?? -Infinity) < MISS_MS) return ''
  const root = `${await configDir($)}/projects`
  const dirs = (await $.fs.list(root).catch(() => [])).filter(d => d.kind !== 'file')
  const candidates = dirs.map(d => `${root}/${d.name}/${id}.jsonl`)
  const found = await Promise.all(candidates.map(p => $.fs.exists(p).catch(() => false)))
  const p = candidates[found.indexOf(true)]
  if (p) paths.set(id, p)
  else misses.set(id, now)
  return p ?? ''
}

const listWorkers = async ($: EngineInterface): Promise<Worker[]> => {
  const { value = [] } = await $.state.get(savvyAgents)
  return value
    .filter(a => a.id.startsWith('cli:'))
    .map(a => ({ id: a.id.slice(4), title: (a.description || 'CLI worker').slice(0, 120), model: a.model, status: a.status }))
    .reverse()
}

// Reads what the shown worker's file gained since the last tick.
const pull = async ($: EngineInterface, id: string): Promise<void> => {
  if (follow?.id !== id) {
    follow = { id, offset: 0, rest: '', skip: new Set(), rows: [] }
    await update($, rows, () => [])
  }
  const f = follow
  const path = await findPath($, id)
  if (!path) return
  const { size } = await $.fs.stat(path)
  if (size < f.offset) Object.assign(f, { offset: 0, rest: '', rows: [] })
  if (size === f.offset) return
  const length = Math.min(READ_MAX, size - f.offset)
  const { base64 } = await $.fs.read(path, { as: 'bytes', offset: f.offset, length })
  const bytes = Uint8Array.fromBase64(base64)
  // Bytes are cut, not text, so the offset is exact whatever the file holds: whole
  // lines only, and a line over READ_MAX in pieces cut before a split character.
  let cut = bytes.lastIndexOf(10) + 1
  if (!cut) {
    if (length < READ_MAX) return
    cut = charStart(bytes)
  }
  f.offset += cut
  const whole = new TextDecoder().decode(bytes.subarray(0, cut))
  const parsed = parseChunk(f.rest, whole, f.skip)
  f.rest = parsed.rest
  if (!parsed.rows.length) return
  const all = [...f.rows, ...parsed.rows]
  const floor = Math.max(0, all.length - ROWS_MAX)
  let i = all.length
  for (let n = 0; i > floor && (n += all[i - 1].text.length + 4) <= DRAW_MAX; ) i--
  f.rows = all.slice(i)
  await update($, rows, () => f.rows)
}

// The picked worker while savvy-progress still lists it, else the newest one
const pickOf = (list: Worker[], sel: string): string => (list.some(w => w.id === sel) ? sel : list[0]?.id ?? '')

// Where a chunk ends on a whole character: before a UTF-8 sequence the chunk cut short.
const charStart = (bytes: Uint8Array): number => {
  let k = bytes.length - 1
  while (k > 0 && bytes.length - k < 4 && (bytes[k] & 0xc0) === 0x80) k--
  const lead = bytes[k]
  const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1
  return k > 0 && bytes.length - k < need ? k : bytes.length
}

const select = async ($: EngineInterface, id: string): Promise<void> => {
  await update($, selected, () => id)
  await update($, sent, () => '')
}
const syncWorkers = async ($: EngineInterface): Promise<Worker[]> => {
  const [list, old] = await Promise.all([listWorkers($), read($, workers)])
  if (JSON.stringify(old) !== JSON.stringify(list)) await update($, workers, () => list)
  return list
}
// the list is copied only while the pane is open, so it is brought up to date first
const openPane = async ($: EngineInterface) => {
  await syncWorkers($)
  await $.ui.open({ id: PANE, title: 'CLI agents' })
}
const showWorker = async ($: EngineInterface, id: string): Promise<void> => {
  await select($, id)
  await openPane($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'cli-agents', description: "Show a CLI worker's transcript, Code Mode steps included, and message it" })
    $.clock.every(1000, () => {
      if (busy) return
      busy = true
      void (async () => {
        // A Transcript press in savvy-progress the hook below did not see
        const view = await $.state.get(savvyView)
        if (viewVersion < 0) viewVersion = view.version
        else if (view.version > viewVersion) {
          viewVersion = view.version
          if (view.value?.id) await showWorker($, view.value.id)
        }
        if (!(await $.ui.panes()).some(p => p.id === PANE)) return
        const [list, sel] = await Promise.all([syncWorkers($), read($, selected)])
        const pick = pickOf(list, sel)
        if (pick) await pull($, pick)
      })()
        .catch(err => $.ui.log(`cli-agents: ${String(err)}`, { to: 'debug' }))
        .finally(() => {
          busy = false
        })
    })
    return next(e)
  })

  on('command.run', { command: 'cli-agents' }, async $ => {
    await openPane($)
    return { text: 'CLI agents pane opened.' }
  })

  // savvy-progress's Transcript button: opened in the press's own dispatch
  on('state.set', { plugin: 'savvy-progress', key: 'cliView' }, async ($, e, next) => {
    const done = await next(e)
    const id = (e.value as { id?: string } | null)?.id
    if (id) {
      viewVersion = done.version
      await showWorker($, id)
    }
    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input, Code, Markdown } = $.ui.resolve(e)
    const list = await read($, workers)
    const pick = pickOf(list, await read($, selected))
    const shown = list.find(w => w.id === pick)
    const drawn = follow?.id === pick ? await read($, rows) : []
    const note = await read($, sent)

    if (!list.length) {
      return (
        <Box flexDirection="column">
          <Text dimColor>No CLI workers yet. Start one with SAVVY_PROGRESS_PARENT set to this session's id (see the cli-agents README); savvy-progress lists it and it shows here.</Text>
        </Box>
      )
    }
    const firstPrompt = drawn.findIndex(r => r.kind === 'prompt')
    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {list.map(w => (
            w.id === pick ? (
              <Button key={`w-${w.id}`} label={`${GLYPH[w.status]} ${w.title}`} onPress={() => select($, w.id)} />
            ) : (
              <Button key={`w-${w.id}`} label={`${GLYPH[w.status]} ${w.title}`} plain onPress={() => select($, w.id)} />
            )
          ))}
        </Box>
        {shown && (
          <Text dimColor>
            Model {shown.model || '?'} · {shown.status}
          </Text>
        )}
        {drawn.length === 0 && <Text dimColor>Reading the transcript…</Text>}
        {drawn.map((r, i) =>
          r.kind === 'prompt' ? (
            <Box key={`r${i}`} borderStyle="round" paddingX={1}>
              <Text wrap="wrap">{i === firstPrompt ? r.text : `▶ ${r.text}`}</Text>
            </Box>
          ) : r.kind === 'text' ? (
            <Markdown key={`r${i}`} text={r.text} />
          ) : r.kind === 'repl' ? (
            <Code key={`r${i}`} source={r.text} language="javascript" />
          ) : r.kind === 'tool' ? (
            <Text key={`r${i}`} dimColor wrap="truncate-end">
              ↳ {r.text}
            </Text>
          ) : (
            <Text key={`r${i}`} dimColor color={r.isError ? 'red' : undefined} wrap="wrap">
              ⎿ {r.text}
            </Text>
          ),
        )}
        {note && <Text dimColor>{note}</Text>}
        {shown && (
          <Input
            key="message"
            placeholder="Message this agent"
            submitLabel="send"
            onSubmit={async text => {
              if (!text.trim()) return
              try {
                const r = await $.session.send({ to: { sessionId: shown.id }, text })
                await update($, sent, () => ('isDelivered' in r && r.isDelivered ? `Sent to ${shown.title}.` : `Not delivered: ${'reason' in r ? r.reason : 'no reason given'}`))
              } catch (err) {
                await update($, sent, () => `Not sent: ${String(err)}`)
              }
            }}
          />
        )}
      </Box>
    )
  })
}

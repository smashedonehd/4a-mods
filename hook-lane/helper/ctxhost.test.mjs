// Run: node hook-lane/helper/ctxhost.test.mjs
// The helper on a made-up hook that reads and writes the way context-mode's does.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, parse } from 'node:path'
import { fileURLToPath } from 'node:url'

const HOOK = `
const { read, writeSync, realpathSync } = process.getBuiltinModule('node:fs')
const piece = Buffer.alloc(16) // small, so that a body takes several reads
const parts = []
for (let n; (n = await new Promise((ok, no) => read(0, piece, 0, piece.length, null, (e, n) => (e ? no(e) : ok(n))))) > 0;) parts.push(Buffer.from(piece.subarray(0, n)))
const { say, crash, refuse } = JSON.parse(Buffer.concat(parts).toString('utf8'))
if (crash) throw new Error('made up')
if (refuse) { process.stderr.write(refuse); process.exitCode = 2 }
else writeSync(1, Buffer.from(JSON.stringify({ say, session: process.env.CLAUDE_CODE_SESSION_ID, args: process.argv.slice(2), clock: performance.now(), folder: process.cwd(), stands: realpathSync.native('.') })))
`
const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'hook-lane-')))
writeFileSync(join(dir, 'hook.mjs'), HOOK)
const helper = spawn(process.execPath, [fileURLToPath(new URL('./ctxhost.mjs', import.meta.url)), 'hook.mjs'], { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'] })
const gone = new Promise((ok) => helper.on('exit', ok))
const late = setTimeout(() => { console.error('no answer in 20 s'); helper.kill(); process.exitCode = 1 }, 20_000)
async function* lines() { // not readline: it splits at U+2028 too
  let rest = ''
  for await (const part of helper.stdout.setEncoding('utf8')) {
    const all = (rest + part).split('\n')
    rest = all.pop()
    yield* all
  }
}
const answers = lines()
const put = (id, body, session) => helper.stdin.write(JSON.stringify({ id, body: JSON.stringify(body), session }) + '\n')
const next = async () => JSON.parse((await answers.next()).value)
const heard = async () => { const { id, code, stdout } = await next(); const { clock, folder, stands, ...rest } = JSON.parse(stdout); return { id, code, clock, folder, stands, rest } }
const args = ['--agent', 'claude-code']

try {
  put(7, { say: 'one' }, 'chat-a')
  put(8, { say: 'Příliš žluťoučký kůň' }, 'chat-b')
  const first = await heard(), second = await heard()
  assert.deepEqual([first.id, first.code, first.rest], [7, 0, { say: 'one', session: 'chat-a', args }])
  assert.deepEqual([second.id, second.code, second.rest], [8, 0, { say: 'Příliš žluťoučký kůň', session: 'chat-b', args }])

  put(9, { refuse: 'no, because' })
  assert.deepEqual(await next(), { id: 9, code: 2, stdout: '', stderr: 'no, because' })

  put(10, { crash: true })
  const crashed = await next()
  assert.equal(crashed.id, 10)
  assert.match(crashed.failed, /made up/)

  const asked = performance.now()
  put(11, { say: 'a\u2028b' }) // and the helper lives on after the crash
  const last = await heard()
  assert.equal(last.rest.say, 'a\u2028b')
  assert.ok(last.clock <= performance.now() - asked, `the clock of a hook starts with its question, not with the helper: ${last.clock}`)

  put(12, { say: 'where', cwd: dir })
  const { folder, stands } = await heard()
  assert.equal(folder, dir, 'a hook looks from the folder of its question')
  assert.equal(stands, parse(dir).root, 'and the helper keeps no folder in use: Windows would not delete it')

  helper.stdin.end()
  assert.equal(await gone, 0, 'it ends with its input')
  console.log('ctxhost: all checks passed')
} finally {
  clearTimeout(late)
  helper.kill()
  await gone
  rmSync(dir, { recursive: true, force: true })
}

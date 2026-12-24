// One resident node process that answers context-mode's hooks, so a tool call starts nothing.
// It runs the plugin's own hook.mjs, unchanged, each time in a fresh worker thread (like a new process).
// In: one JSON line { id, body, session } on stdin. Out: one line { id, code, stdout, stderr }, or { id, failed } when the hook could not run.
// node ctxhost.mjs <path of hook.mjs>
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'

const hook = pathToFileURL(process.argv[2]).href
// Windows does not delete a folder some process stands in, and the one this was started in can be a worktree.
process.chdir('/')
// The hook reads descriptor 0 and writes descriptor 1 directly; in a worker both would be the host's own.
const boot = `
const { workerData, parentPort } = require('node:worker_threads')
const get = process.getBuiltinModule.bind(process), fs = get('node:fs')
// A worker's clock runs from the host's start; the hook allows itself one second from 0 to store an output, so it stopped after the first piece.
const clock = performance.now.bind(performance), t0 = clock(); performance.now = () => clock() - t0
let left = Buffer.from(workerData.body), out = [], err = []
const shim = { ...fs,
  read(fd, buf, off, len, pos, cb) {
    if (fd !== 0) return fs.read(fd, buf, off, len, pos, cb)
    const n = left.copy(buf, off, 0, len); left = left.subarray(n); setImmediate(cb, null, n, buf)
  },
  writeSync(fd, data, off = 0, len = data.length - off, pos) {
    if (fd !== 1) return fs.writeSync(fd, data, off, len, pos)
    out.push(Buffer.from(data.subarray(off, off + len))); return len
  } }
process.getBuiltinModule = (m) => (m === 'node:fs' || m === 'fs' ? shim : get(m))
process.stderr.write = (t) => (err.push(String(t)), true)
process.argv = [process.argv[0], workerData.path, '--agent', 'claude-code']
// The hook's own process would stand in the chat's folder; 2.2.17 and 2.2.22 look for a relative CONTEXT_MODE_DATA_DIR from there.
process.cwd = () => JSON.parse(workerData.body).cwd
process.on('exit', (code) => parentPort.postMessage({ code: process.exitCode ?? code ?? 0, stdout: Buffer.concat(out).toString('utf8'), stderr: err.join('') }))
import(workerData.hook)
`
// One question after another: context-mode names its queue files by process id and time, so two at once in one process overwrite each other's
// (measured: 3 of 288 parallel outputs came back uncut; one by one none).
// Split at \n alone: readline also splits at U+2028, which JSON leaves as it is.
async function* lines() {
  let rest = ''
  for await (const part of process.stdin.setEncoding('utf8')) {
    const all = (rest + part).split('\n')
    rest = all.pop()
    yield* all
  }
}
for await (const line of lines()) {
  const { id, body, session } = JSON.parse(line)
  let said
  const w = new Worker(boot, { eval: true, workerData: { body, hook, path: process.argv[2] },
    env: session ? { ...process.env, CLAUDE_CODE_SESSION_ID: session } : process.env })  // the chat gets a new id after /clear
  w.on('message', (m) => { said = m })
  w.on('error', (e) => { said = { failed: String(e) } })
  await new Promise((done) => w.on('exit', done))
  process.stdout.write(JSON.stringify({ id, ...(said ?? { failed: 'no answer' }) }) + '\n')
}

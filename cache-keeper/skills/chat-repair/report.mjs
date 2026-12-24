#!/usr/bin/env node
// Turns the findings about a chat into one page that loads nothing from outside. findings.example.json shows every field.
// Run: node report.mjs <findings.json> <page.html> [<folder of the history>]     with the folder: names every quote that is not in it
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { redact } from '../../hooks/handoff.mjs'

export const STATES = ['proposed', 'repairing', 'repaired', 'needsUser']
const LABELS = ['wanted', 'counts', 'cases', 'noCases', 'userSaid', 'did', 'why', 'evidence', 'repair', 'questions', 'folded', 'right', 'replaced', 'replacedBy', 'noPicture', ...STATES]
const PICTURE = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp', gif: 'gif' }
const PICTURE_MAX = 2 * 2 ** 20, PAGE_MAX = 12 * 2 ** 20 // bytes
const CASE = ['title', 'words', 'when', 'did', 'why', 'repair', 'state']

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
// Only web addresses become links, whatever else the text holds.
const rich = s => String(s ?? '').split(/(https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]])/).map((t, i) => i % 2 ? `<a href="${esc(t)}">${esc(t)}</a>` : esc(t)).join('').replace(/\n/g, '<br>')

/** What is missing or misspelt in the findings, one line each. */
export function problems(f) {
  const out = []
  const text = v => (typeof v === 'string' && v.trim() !== '') || Number.isFinite(v)
  const need = (o, keys, where) => { for (const k of keys) if (!text(o?.[k])) out.push(`${where}${k} is missing or not a text`) }
  need(f, ['lang', 'title', 'search', 'wanted'], '')
  need(f?.labels, LABELS, 'labels.')
  for (const k of ['counts', 'cases', 'questions', 'right', 'replaced']) if (!Array.isArray(f?.[k])) out.push(`${k} must be a list`)
  if (![undefined, 'light', 'dark'].includes(f?.theme)) out.push('theme must be light or dark')
  if (out.length) return out
  f.counts.forEach((c, i) => need(c, ['number', 'label'], `counts[${i}].`))
  f.cases.forEach((c, i) => {
    need(c, CASE, `cases[${i}].`)
    if (!STATES.includes(c?.state)) out.push(`cases[${i}].state must be one of ${STATES.join(', ')}`)
    if (!Array.isArray(c?.evidence) || !c.evidence.length || !c.evidence.every(e => text(e) || (text(e?.picture) && text(e.caption)))) out.push(`cases[${i}].evidence must be a list of texts and of { picture, caption }`)
  })
  f.questions.forEach((q, i) => need(q, ['question', 'why'], `questions[${i}].`))
  need(f.right, f.right.keys(), 'right.')
  f.replaced.forEach((r, i) => need(r, ['words', 'when', 'by'], `replaced[${i}].`))
  return out
}

/** The quotes that are not the user's: those that stand nowhere in the history of this folder, and those that only an unconfirmed lead has. */
export function strayQuotes(f, dir) {
  const plain = s => String(s).replace(/\s+/g, ' ').trim()
  const files = fs.readdirSync(dir).filter(n => /^history-\d+\.md$/.test(n)).sort()
  if (!files.length) throw new Error(`no history files in ${dir}`)
  const own = [], leads = []
  let words = []
  for (const line of files.flatMap(n => fs.readFileSync(path.join(dir, n), 'utf8').split('\n'))) {
    if (/^(?:###|~) /.test(line)) (line[0] === '~' ? leads : own).push(words = [])
    else if (line.startsWith('>')) words.push(line.slice(1))
  }
  const said = (list, words) => list.some(w => plain(w.join('\n')).includes(plain(redact(words).text)))
  const all = ['cases', 'replaced'].flatMap(k => f[k].map((c, i) => ({ name: `${k}[${i}]`, words: c.words }))).filter(q => !said(own, q.words))
  return { missing: all.filter(q => !said(leads, q.words)).map(q => q.name), unconfirmed: all.filter(q => said(leads, q.words)).map(q => q.name) }
}

// The page may be published: no key or password from a transcript goes on it.
const clean = v => typeof v === 'string' ? redact(v).text : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'picture' ? x : clean(x)])) : v

// Light unless the findings ask for dark: a document on black is hard to read for many.
const css = theme => `
:root{color-scheme:${theme};--bg:light-dark(#fff,#0f1217);--ink:light-dark(#10131a,#eceef2);--soft:light-dark(#565c68,#a3abb9);--line:light-dark(#d5d8de,#333a47);--off:light-dark(#c1121f,#ff7a80);--plan:light-dark(#0b4f8a,#86bdf0);--field:light-dark(#0b4f8a,#0c3660)}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 Charter,"Iowan Old Style",Cambria,Georgia,serif;overflow-wrap:anywhere}
.band{padding:clamp(28px,4vw,56px) max(5vw,16px)}.band>*{max-width:1160px;margin-inline:auto}
h1{font-size:clamp(32px,5vw,52px);line-height:1.05;font-weight:600;margin-block:0 20px;text-wrap:balance}
h2{font-size:clamp(25px,3vw,34px);line-height:1.1;font-weight:600;margin-block:0 20px}h3{font-size:22px;line-height:1.25;margin:0 0 12px}
a{color:var(--plan)}:focus-visible{outline:3px solid var(--off);outline-offset:2px}
.wanted{font-size:20px;line-height:1.45}.wanted p{max-width:66ch;margin:0}.wanted small,dt,.when{font-size:15px;color:var(--soft)}
.counts{display:flex;flex-wrap:wrap;gap:16px 44px;padding:0;margin-block:32px;list-style:none}.counts b{display:block;font-size:44px;line-height:1;font-weight:600}
.route{display:flex}.route a{flex:1;color:var(--off);text-align:center;font-size:15px;text-decoration:none}.route svg{display:block;width:100%;height:clamp(96px,16vw,170px)}
.route path{fill:none;stroke:currentColor;stroke-width:4;vector-effect:non-scaling-stroke}.route .plan{color:var(--plan)}.route .repaired{color:var(--plan)}.route .repairing path:last-child{stroke-dasharray:7 6}
.case{display:grid;grid-template-columns:200px minmax(0,1fr);gap:8px 40px;border-top:1px solid var(--line);padding-block:32px;scroll-margin-top:12px}
.no{font-size:44px;line-height:1;color:var(--off)}.state{display:block;margin-top:8px;font-weight:600;color:var(--off)}.repaired .no,.repaired .state{color:var(--plan)}
blockquote{margin:0 0 18px;font-size:20px;line-height:1.4;max-width:62ch}blockquote p{margin:0}blockquote p::before{content:open-quote}blockquote p::after{content:close-quote}
dl{margin:0}dd{margin:0 0 14px}dd ul,.repair,dd p{max-width:72ch}dd p{margin:0}
.pictures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:12px}figure{margin:0}figure img{display:block;width:100%;height:auto;border:1px solid var(--line)}figcaption{font-size:15px;color:var(--soft);margin-top:6px}dd ul{margin:0;padding-left:20px}.repair{font-weight:600}
.ask{background:var(--field);color:#fff}.ask li{max-width:70ch;margin-bottom:18px;font-size:20px;line-height:1.4}.ask ol{padding-left:28px;margin-bottom:0}.ask p{font-size:16px;margin:4px 0 0}.ask a{color:#fff}
summary{cursor:pointer;font-size:20px;min-height:44px;display:flex;align-items:center;gap:10px}summary::before{content:"+";font-size:28px;color:var(--plan)}details[open] summary::before{content:"−"}
.fold li{max-width:72ch;margin-bottom:10px}
@media(max-width:700px){.pictures{grid-template-columns:minmax(0,1fr)}.case{grid-template-columns:minmax(0,1fr)}.head{display:flex;align-items:baseline;gap:14px}.no{font-size:34px}.counts{gap:16px 28px}.counts b{font-size:34px}}
`

// The plan is the straight line; each case leaves it, and a repaired one comes back.
const LEAVES = 'M20 12C46 12 50 40 50 88', RETURNS = 'M16 12C40 12 34 80 50 80S60 12 84 12'

/** The page. Paths of pictures are taken from the folder dir; those left out are added to leftOut. */
export function page(findings, dir = '.', leftOut = []) {
  const f = clean(findings)
  let room = PAGE_MAX - 2 ** 20 // the rest is for the text
  const L = Object.fromEntries(Object.entries(f.labels).map(([k, v]) => [k, esc(v)]))
  const items = (list, show) => list.map(x => `<li>${show(x)}</li>`).join('')
  const picture = ({ picture: name, caption }) => {
    const file = path.resolve(dir, String(name)), type = PICTURE[path.extname(file).slice(1).toLowerCase()]
    const size = fs.statSync(file, { throwIfNoEntry: false })?.size, fits = type && size && size <= PICTURE_MAX && size * 4 / 3 < room
    if (fits) room -= size * 4 / 3
    else leftOut.push(name)
    return `<figure>${fits ? `<img src="data:image/${type};base64,${fs.readFileSync(file, 'base64')}" alt="${esc(caption)}">` : `<p>${L.noPicture} ${esc(path.basename(file))}</p>`}<figcaption>${rich(caption)}</figcaption></figure>`
  }
  const evidence = list => {
    const texts = list.filter(e => !e.picture), pictures = list.filter(e => e.picture)
    return (texts.length ? `<ul>${items(texts, rich)}</ul>` : '') + (pictures.length ? `<div class="pictures">${pictures.map(picture).join('')}</div>` : '')
  }
  const route = f.cases.map((c, i) => `<a class="${c.state}" href="#case-${i + 1}" title="${esc(c.title)}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="plan" d="M0 12H100"/><path d="${c.state === 'repaired' ? RETURNS : LEAVES}"/></svg>${f.cases.length > 14 ? '' : i + 1}</a>`).join('')
  const cases = f.cases.map((c, i) => `<article class="case ${c.state}" id="case-${i + 1}">
<div class="head"><span class="no">${i + 1}</span><span class="state">${L[c.state]}</span></div>
<div><h3>${esc(c.title)}</h3>
<blockquote><p>${rich(c.words)}</p><span class="when">${L.userSaid} ${esc(c.when)}</span></blockquote>
<dl><dt>${L.did}</dt><dd><p>${rich(c.did)}</p></dd><dt>${L.why}</dt><dd><p>${rich(c.why)}</p></dd><dt>${L.evidence}</dt><dd>${evidence(c.evidence)}</dd><dt>${L.repair}</dt><dd class="repair">${rich(c.repair)}</dd></dl></div>
</article>`).join('\n')
  const fold = (title, list) => list ? `<h3>${title}</h3><ul>${list}</ul>` : ''
  const folded = fold(L.right, items(f.right, rich)) + fold(L.replaced, items(f.replaced, r => `${rich(r.words)} <span class="when">${esc(r.when)}</span><br><span class="when">${L.replacedBy}</span> ${rich(r.by)}`))
  return `<!DOCTYPE html>
<html lang="${esc(f.lang)}">
<head>
<meta charset="utf-8">
<title>${esc(f.title)}</title>
<meta name="claude:search" content="${esc(f.search)}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>${css(f.theme ?? 'light')}</style>
</head>
<body>
<header class="band">
<h1>${esc(f.title)}</h1>
<div class="wanted"><small>${L.wanted}</small><p>${rich(f.wanted)}</p></div>
<ul class="counts" aria-label="${L.counts}">${items(f.counts, c => `<b>${esc(c.number)}</b>${esc(c.label)}`)}</ul>
${route && `<nav class="route" aria-label="${L.cases}">${route}</nav>`}
</header>
<main>
<section class="band"><h2>${L.cases}</h2>
${cases || `<p>${L.noCases}</p>`}
</section>
${f.questions.length ? `<section class="band ask"><h2>${L.questions}</h2><ol>${items(f.questions, q => `${rich(q.question)}<p>${rich(q.why)}</p>`)}</ol></section>` : ''}
${folded && `<section class="band fold"><details><summary>${L.folded}</summary>${folded}</details></section>`}
</main>
</body>
</html>
`
}

function main([from, to, historyDir]) {
  if (!from || !to) return console.error('Usage: node report.mjs <findings.json> <page.html> [<folder of the history>]'), 1
  try {
    const f = JSON.parse(fs.readFileSync(from, 'utf8').trim()) // trim also takes a byte order mark off
    const wrong = problems(f)
    if (wrong.length) return console.error(`${from} is not complete:\n${wrong.slice(0, 20).join('\n')}`), 1
    const { missing, unconfirmed } = historyDir ? strayQuotes(f, historyDir) : { missing: [], unconfirmed: [] }, leftOut = []
    fs.writeFileSync(to, page(f, path.dirname(from), leftOut))
    console.log(`${to}: ${f.cases.length} cases, ${f.questions.length} questions`)
    if (missing.length) console.log(`These words are not in the history. Quote the user exactly and build the page again: ${missing.join(', ')}`)
    if (unconfirmed.length) console.log(`These words are only in an unconfirmed lead, not in a message of the user to this chat: ${unconfirmed.join(', ')}`)
    if (leftOut.length) console.log(`Pictures left out (missing, over 2 MB, of another kind, or the page is full): ${leftOut.join(', ')}`)
    return 0
  } catch (e) { return console.error(`No page: ${e.message}`), 1 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2))

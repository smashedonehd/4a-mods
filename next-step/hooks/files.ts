// Which files of a diff are code, and which are sensitive

export type Changed = { path: string; lines: number }

// Anything not listed here counts as code, so an unknown language asks for more review, not less
const NOT_CODE = new Set(
  `mo ico png jpg jpeg gif webp tga wav mp3 ogg mp4 webm ttf otf woff woff2
  md mdx mdc txt rst adoc log pdf po pot orig patch diff
  json jsonl jsonc json5 geojson csv tsv xml svg lock map snap webmanifest plist
  tscn tres import uid godot toc`.split(/\s+/),
)
const NOT_CODE_NAMES = new Set(
  `license notice version copied_from codeowners .gitignore gitignore .gitattributes .dockerignore .distignore
  .gitkeep .editorconfig .npmrc .nvmrc .prettierignore .env .env.example
  pnpm-lock.yaml bun.lockb pyproject.toml pipfile cargo.toml go.mod go.sum gemfile`.split(/\s+/),
)
const GENERATED_PATH =
  /(?:^|\/)(?:node_modules|vendor|third_party|dist|coverage|__snapshots__|generated|\.next|wiki\/(?:html|export))\/|\.min\.(?:js|css)$|\.generated\.|_pb2\.py$|\.g\.dart$/i
const GENERATED_MARK =
  /@generated\b|\bauto-?generated\b|\bgenerated (?:by|from)\b.*\bdo not edit\b|\bdo not edit\b.*\bgenerated\b/i
const DOCS_PAGE = /(?:^|\/)docs?\/.*\.html?$/i
const TEST_PATH =
  /(?:^|\/)(?:tests?|__tests__|spec|fixtures?|__fixtures__|testdata|mocks?|__mocks__)\/|(?:^|\/)(?:test_|conftest\.)[^/]*$|[._-](?:test|tests|spec)\.[^/]+$/i
const SENSITIVE_WORDS = new Set(
  `auth oauth oauth2 authn authz authentication authorization login logout signin signup password passwords passwd
  heslo hesla credential credentials secret secrets jwt csrf crypto encrypt encryption decrypt
  payment payments platba platby billing checkout stripe
  migration migrations migrate rls permission permissions acl security sql`.split(/\s+/),
)
// What Claude may do, and the scripts that watch over it
const CLAUDE_SETTINGS = /^(?:(?:.*\/)?\.claude\/)?settings(?:\.local)?\.json$/
const CLAUDE_HOOK = /^(?:(?:.*\/)?\.claude\/)?hooks\//

/** `generated` holds the paths whose first lines say that a tool wrote them (generatedIn). */
export const isCode = (path: string, generated: ReadonlySet<string>): boolean => {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const dot = name.lastIndexOf('.')
  return !(
    NOT_CODE_NAMES.has(name) ||
    (dot > 0 && NOT_CODE.has(name.slice(dot + 1))) ||
    GENERATED_PATH.test(path) ||
    DOCS_PAGE.test(path) ||
    generated.has(path)
  )
}

export const isSensitive = (path: string, generated: ReadonlySet<string>): boolean => {
  if (TEST_PATH.test(path)) return false
  if (!isCode(path, generated)) return CLAUDE_SETTINGS.test(path)
  const words = path.replace(/([a-z0-9])(?=[A-Z])/g, '$1 ').toLowerCase().split(/[^a-z0-9]+/)
  // `sql` counts as an ending only: a folder of that name says little
  return CLAUDE_HOOK.test(path) || words.some((w, i) => SENSITIVE_WORDS.has(w) && (w !== 'sql' || i === words.length - 1))
}

/** Reads `git diff --numstat -z`; a renamed file goes by its new path, a binary one has 0 lines. */
export const parseNumstat = (text: string): Changed[] => {
  const fields = text.split('\0')
  const files: Changed[] = []
  for (let i = 0; i < fields.length; i++) {
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(fields[i] ?? '')
    if (!m) continue
    const path = m[3] || (fields[(i += 2)] ?? '')
    files.push({ path, lines: (Number(m[1]) || 0) + (Number(m[2]) || 0) })
  }
  return files
}

/** What a `git diff --full-index` changes in a file: the blob it starts from, and its hunks with their context but without line numbers. */
export type Own = { from: string; hunks: string }

export const ownIn = (patch: string): Map<string, Own> => {
  const found = new Map<string, Own>()
  for (const part of patch.split(/(?<=\n)(?=diff --git )/)) {
    const at = part.indexOf('\n@@')
    const head = part.slice(0, at)
    const path = (/^\+\+\+ b\/(.*?)\t?$/m.exec(head) ?? /^--- a\/(.*?)\t?$/m.exec(head))?.[1]
    const from = /^index ([\da-f]+)/m.exec(head)?.[1]
    if (at >= 0 && path && from) found.set(path, { from, hunks: part.slice(at).replace(/\n@@ [^@\n]*@@/g, '\n@@') })
  }
  return found
}

/** Whether a file that changed did so only where the base did: it starts from another blob, and the branch's own part is as it was. */
export const isOnlyBase = (then: Own | undefined, now: Own | undefined): boolean => !!then && !!now && then.from !== now.from && then.hunks === now.hunks

/** The files of a `git diff -U0` whose changed lines among the first five say that they are generated. */
export const generatedIn = (patch: string): Set<string> => {
  const found = new Set<string>()
  let path = ''
  let line = 0
  let isBody = false
  for (const text of patch.split('\n')) {
    if (text.startsWith('diff --git ')) isBody = false
    else if (text.startsWith('@@')) {
      isBody = true
      line = Number(/\+(\d+)/.exec(text)?.[1] ?? 0)
    } else if (!isBody) path = /^(?:---|\+\+\+) [ab]\/(.*?)\t?$/.exec(text)?.[1] ?? path
    else if (/^[+-]/.test(text)) {
      if (line <= 5 && GENERATED_MARK.test(text.slice(1, 301))) found.add(path)
      if (text.startsWith('+')) line++
    }
  }
  return found
}

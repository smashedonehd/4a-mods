type Node = string | { type?: string; props?: Record<string, any>; children?: Node[] }
const kids = (n: Node | undefined): Node[] => (typeof n === 'object' && n ? (n.children ?? []).filter(Boolean) : [])
const altIn = (n: Node | undefined): string | undefined => {
  if (typeof n !== 'object' || !n) return undefined
  if (n.type === 'Svg') return String(n.props?.alt ?? '')
  for (const c of kids(n)) {
    const alt = altIn(c)
    if (alt !== undefined) return alt
  }
  return undefined
}

// A foreign text on its way into the picture and its label: the app refuses the whole band for one control character in the label, and spaces
// in a row would be measured as words. "Your turn: " at the beginning belongs to the kit, which puts such a line on its yellow tag
export const clean = (t: unknown) => String(t ?? '').replace(/[\s\p{Cc}\p{Cs}\ufffe\uffff]+/gu, ' ').trim().replace(/^(Your turn: )+/, '')

export type Plan = { done: number; total: number; next: string }

// The plan as Plan Keeper's row tells it, undefined without that row. Null when a row holds more than its figures (a handoff card, an
// open menu): then nothing may be hidden
export const planIn = (rows: readonly { plugin: string; tree: unknown }[]): Plan | null | undefined => {
  const treeOf = (name: string) => rows.find(r => r.plugin.split('@')[0] === name)?.tree as Node | undefined
  const cache = treeOf('cache-keeper')
  if (cache) {
    const [only, ...more] = kids(cache)
    if (more.length || typeof only !== 'object' || only.props?.key !== 'cards') return null
  }
  const tree = treeOf('plan-keeper')
  if (!tree) return undefined
  const m = /^[\s\S]*: (\d+) of (\d+)[^,]*(?:, next: ([\s\S]*))?$/.exec(altIn(tree) ?? '')
  return m ? { done: Number(m[1]), total: Number(m[2]), next: clean(m[3]) } : null
}

import type { IconState, StyleId, Subject } from '../../types'

// One style of icons: `icon` draws an svg whose classes `css` styles and moves. The pane shows it
// as an isolated image, so `iconSvg` puts the css inside.
export type IconArgs = { subject: Subject; state: IconState; from: number; to: number }
export type IconStyle = { css: string; icon: (a: IconArgs) => string }

export const STYLE_IDS: StyleId[] = ['orbs', 'neon', 'blocks', 'signs']
export const SUBJECTS: Subject[] = ['cabin', 'van', 'sheet', 'terminal']

const placeholder: IconStyle = {
  css: '',
  icon: a => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="${(12 + 30 * a.to).toFixed(1)}" fill="#888"/></svg>`,
}
const STYLES: Record<StyleId, IconStyle> = { orbs: placeholder, neon: placeholder, blocks: placeholder, signs: placeholder }

// The same arguments give the same text, so an icon keeps moving while the rest of the pane redraws.
export const iconSvg = ({ style, ...a }: IconArgs & { style: StyleId }): string => {
  const { css, icon } = STYLES[style]
  return icon(a).replace('>', `><style>${css}</style>`)
}

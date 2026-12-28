import type { IconState, StyleId, Subject } from '../../types'

import { blocks } from './blocks'
import { neon } from './neon'
import { orbs } from './orbs'
import { signs } from './signs'

// One style of icons: `icon` draws an svg whose classes `css` styles and moves. The pane shows it
// as an isolated image, so `iconSvg` puts the css inside.
type IconArgs = { subject: Subject; state: IconState; from: number; to: number }
export type IconStyle = { css: string; icon: (a: IconArgs) => string }

export const STYLE_IDS: StyleId[] = ['orbs', 'neon', 'blocks', 'signs']
export const SUBJECTS: Subject[] = ['cabin', 'van', 'sheet', 'terminal']

const STYLES: Record<StyleId, IconStyle> = { orbs, neon, blocks, signs }

const STILL = '*{animation:none!important}'
// The still picture for people who ask for less motion
export const CALM = `@media (prefers-reduced-motion:reduce){${STILL}}`

// The same arguments give the same text, so an icon keeps moving while the rest of the pane redraws.
export const iconSvg = ({ style, isStill, ...a }: IconArgs & { style: StyleId; isStill?: boolean }): string => {
  const { css, icon } = STYLES[style]
  return icon(a).replace('>', `><style>${css}${isStill ? STILL : CALM}</style>`)
}

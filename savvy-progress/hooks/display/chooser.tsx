import type { State } from './facts'
import { THUMB } from './skins.mjs'
import type { Skin } from './skins.mjs'
import type { WORDS } from './words'

type Tile = Pick<Skin, 'id' | 'name' | 'thumb'>
// One picture. The app itself takes 131072 characters, the engine then drops the whole section
export const PICTURE = 6_000
// The choice of no skin: the band as the mods draw it
const BAR = (y: number, w: number) => `<rect x="20" y="${y}" width="260" height="6" rx="3" fill="#88888855"/><rect x="20" y="${y}" width="${w}" height="6" rx="3" fill="#D97757"/>`
export const NO_SKIN: Tile = { id: 'none', name: 'No skin', thumb: () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${THUMB[0]} ${THUMB[1]}">${BAR(12, 170)}${BAR(25, 90)}${BAR(38, 210)}</svg>` }

// A drawing that fails costs its own picture, not the section
const pictureOf = (skin: Tile, state: State) => {
  try {
    const svg = skin.thumb(state)
    return svg.length <= PICTURE ? svg : ''
  } catch {
    return ''
  }
}

type Choice = { skins: readonly Tile[]; chosen: string; state: State; columns: number; cell: number; words: (typeof WORDS)['en']; isRtl: boolean; choose: (id: string) => unknown }

// `columns`: what the pane's body is wide, in cells of `cell` px. Two tiles to a row in the narrowest pane, more as it grows
export function chooser({ Box, Button, Svg, Text }: any, { skins, chosen, state, columns, cell, words, isRtl, choose }: Choice) {
  const across = Math.max(2, Math.floor((columns - 1) / 19))
  const wide = Math.floor((columns - 1 - across) / across)
  // A drawing that may be stretched has no height of its own to the app: without this one it is 150 px high
  const high = Math.round(((wide * cell - 10) * THUMB[1]) / THUMB[0]) // 10: the edge and `padding`, both sides
  return (
    <Box flexDirection="column" rowGap="xs" alignItems={isRtl ? 'flex-end' : undefined}>
      <Text dimColor>{words.about}</Text>
      <Box flexDirection={isRtl ? 'row-reverse' : 'row'} flexWrap="wrap" gap={1}>
        {skins.map(k => {
          const isChosen = k.id === chosen
          const name = k.id === NO_SKIN.id ? words.none : (words.skins[k.id] ?? k.name)
          const picture = pictureOf(k, state)
          return (
            <Button key={`skin-${k.id}`} label={isChosen ? words.chosen(name) : name} plain onPress={() => choose(k.id)}>
              <Box flexDirection="column" width={wide} borderStyle="round" borderColor={isChosen ? 'claude' : 'promptBorder'} padding="xs" overflow="hidden">
                {picture && <Svg source={picture} alt="" width={4096} height={high} />}
                <Text bold={isChosen} dimColor={!isChosen} wrap="truncate-end">{isChosen ? `✓ ${name}` : name}</Text>
              </Box>
            </Button>
          )
        })}
      </Box>
    </Box>
  )
}

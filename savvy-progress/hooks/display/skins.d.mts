import type { State } from './facts'
// What can be clicked, in the units of the drawing
type Zone = { key: string; label: string; x: number; y: number; w: number; h: number }

export type Face = 'main' | 'handoff' | 'cache' | 'more' | 'ask'
// What the faces show as set now. `offer`: '' when not known; `until`: the end of the warm time, '' when it is off; `auto` and `until` are
// undefined while nobody tells them; `hours`: how many were asked for, 0 when not known; `rows`: those of the mods stand under the display
export type Settings = { options: readonly string[]; offer: string; auto?: boolean; until?: string; hours: number; cli: boolean; rows: boolean; question: string }
export type Draw = (s: State, w: number, o?: { face?: Face; set?: Settings; clock?: number; low?: boolean }) => {
  svg: string; high: number; zones: Zone[]
  // The picture that lies over the first one while the pointer is on a zone: only what shines, and nothing in it moves
  light: (key: string) => string
  // The same picture as three that lie one over the other, with all that moves in `frame`; nothing when it shows 3 new images a second or fewer
  parts: () => { under: string; frame: string; over: string } | undefined
}
export type Skin = {
  id: string
  name: string
  draw: Draw
  // A still picture of a few KB, THUMB large, for a list of skins: its scene close by, in the colours of the state, without words
  thumb: (s: State) => string
}
export const SKINS: readonly Skin[]
// An id nobody knows counts as the first skin
export const skinOf: (id: unknown) => Skin
export const THUMB: readonly [width: number, height: number]

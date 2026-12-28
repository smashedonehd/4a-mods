import type { State } from './facts'

export const altOf: (s: State) => string
export const em: (t: string, font: string) => number
export const wordsOf: (s: State) => { label: string; head: string; sub: string }

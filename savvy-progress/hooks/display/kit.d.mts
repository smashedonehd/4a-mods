import type { State } from './facts'

export const altOf: (s: State) => string
export const wordsOf: (s: State) => { label: string; head: string; sub: string }

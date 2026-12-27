// The desktop app presents its whole window anew for each frame in which a picture of it changes, whatever little that is.
// So all that moves without end in one picture changes in the same frames, on a beat of 8 a second: periods and delays are
// whole beats, and what lies between two keyframes goes in steps of one beat. Where something travels far enough for that
// to look choppy, the picture has a beat of 16.
// A loop that runs there and back (`alternate`) needs `jump-none`, or it never shows its far end.

/** `selector` goes through `keys` over and over: at which beat it is what, from 0 to the length of the loop. Each key names the same properties. `isHeld` jumps from one to the next. */
export const moves = (selector: string, name: string, keys: Record<number, string>, { fps = 8, delay = 0, isHeld = false } = {}): string => {
  const beats = Object.keys(keys).map(Number)
  const end = beats.at(-1) ?? 1
  const frames = beats.map((at, i) => {
    const next = beats[i + 1]
    return `${+((at / end) * 100).toFixed(3)}%{${keys[at]}${next ? `;animation-timing-function:${isHeld ? 'step-end' : `steps(${next - at})`}` : ''}}`
  })
  return `${selector}{animation:${name} ${end / fps}s ${delay / fps}s infinite}@keyframes ${name}{${frames.join('')}}`
}

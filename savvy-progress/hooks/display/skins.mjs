// The skins of the display, in the order in which they are offered. `n`: the number on the design page
import { ferris } from './skins/ferris.mjs'
import { numbers } from './skins/numbers.mjs'
import { sentence } from './skins/sentence.mjs'
import { metro } from './skins/metro.mjs'
import { rings } from './skins/rings.mjs'
import { flaps } from './skins/flaps.mjs'
import { lcd } from './skins/lcd.mjs'
import { hero } from './skins/hero.mjs'
import { cockpit } from './skins/cockpit.mjs'
import { board } from './skins/board.mjs'
import { wayfinding } from './skins/wayfinding.mjs'
import { tide } from './skins/tide.mjs'
import { lighthouse } from './skins/lighthouse.mjs'
import { daylight } from './skins/daylight.mjs'
import { frontPage } from './skins/frontPage.mjs'
import { chessClock } from './skins/chessClock.mjs'
import { lift } from './skins/lift.mjs'
import { player } from './skins/player.mjs'
import { neon } from './skins/neon.mjs'
import { stainedGlass } from './skins/stainedGlass.mjs'
import { hourglass } from './skins/hourglass.mjs'
import { stage } from './skins/stage.mjs'
import { pinball } from './skins/pinball.mjs'
import { radio } from './skins/radio.mjs'
import { constellation } from './skins/constellation.mjs'

export { THUMB } from './base.mjs'
export const SKINS = [
  { id: 'ferris', n: 20, name: 'Ferris wheel', ...ferris },
  { id: 'numbers', n: 1, name: 'Big numbers', ...numbers },
  { id: 'sentence', n: 2, name: 'One sentence', ...sentence },
  { id: 'metro', n: 3, name: 'Metro line', ...metro },
  { id: 'rings', n: 4, name: 'Rings', ...rings },
  { id: 'flaps', n: 5, name: 'Departure board', ...flaps },
  { id: 'lcd', n: 6, name: 'Alarm clock', ...lcd },
  { id: 'hero', n: 7, name: 'One big thing', ...hero },
  { id: 'cockpit', n: 8, name: 'Cockpit', ...cockpit },
  { id: 'board', n: 9, name: 'Light board', ...board },
  { id: 'wayfinding', n: 10, name: 'Airport sign', ...wayfinding },
  { id: 'tide', n: 11, name: 'Tide', ...tide },
  { id: 'lighthouse', n: 12, name: 'Lighthouse', ...lighthouse },
  { id: 'daylight', n: 13, name: 'Day and night', ...daylight },
  { id: 'frontPage', n: 14, name: 'Front page', ...frontPage },
  { id: 'chessClock', n: 15, name: 'Chess clock', ...chessClock },
  { id: 'lift', n: 16, name: 'Lift', ...lift },
  { id: 'player', n: 17, name: 'Music player', ...player },
  { id: 'neon', n: 18, name: 'Neon', ...neon },
  { id: 'stainedGlass', n: 19, name: 'Stained glass', ...stainedGlass },
  { id: 'hourglass', n: 21, name: 'Hourglass', ...hourglass },
  { id: 'stage', n: 22, name: 'Theatre', ...stage },
  { id: 'pinball', n: 23, name: 'Pinball', ...pinball },
  { id: 'radio', n: 24, name: 'Old radio', ...radio },
  { id: 'constellation', n: 25, name: 'Constellation', ...constellation },
]
export const skinOf = id => SKINS.find(k => k.id === id) ?? SKINS[0]

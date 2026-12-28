// The skins of the display, in the order in which they are offered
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
  { id: 'ferris', name: 'Ferris wheel', ...ferris },
  { id: 'numbers', name: 'Big numbers', ...numbers },
  { id: 'sentence', name: 'One sentence', ...sentence },
  { id: 'metro', name: 'Metro line', ...metro },
  { id: 'rings', name: 'Rings', ...rings },
  { id: 'flaps', name: 'Departure board', ...flaps },
  { id: 'lcd', name: 'Alarm clock', ...lcd },
  { id: 'hero', name: 'One big thing', ...hero },
  { id: 'cockpit', name: 'Cockpit', ...cockpit },
  { id: 'board', name: 'Light board', ...board },
  { id: 'wayfinding', name: 'Airport sign', ...wayfinding },
  { id: 'tide', name: 'Tide', ...tide },
  { id: 'lighthouse', name: 'Lighthouse', ...lighthouse },
  { id: 'daylight', name: 'Day and night', ...daylight },
  { id: 'frontPage', name: 'Front page', ...frontPage },
  { id: 'chessClock', name: 'Chess clock', ...chessClock },
  { id: 'lift', name: 'Lift', ...lift },
  { id: 'player', name: 'Music player', ...player },
  { id: 'neon', name: 'Neon', ...neon },
  { id: 'stainedGlass', name: 'Stained glass', ...stainedGlass },
  { id: 'hourglass', name: 'Hourglass', ...hourglass },
  { id: 'stage', name: 'Theatre', ...stage },
  { id: 'pinball', name: 'Pinball', ...pinball },
  { id: 'radio', name: 'Old radio', ...radio },
  { id: 'constellation', name: 'Constellation', ...constellation },
]
export const skinOf = id => SKINS.find(k => k.id === id) ?? SKINS[0]

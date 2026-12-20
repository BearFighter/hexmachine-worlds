/**
 * The Campaign Gazette: how the engine's facts are told.
 *
 * Presentation only. Every function here takes facts the engine already holds (who, where, the weather,
 * what changed) and returns a headline, a sentence of story and the plain effect. Nothing here decides
 * anything, and the story never claims a loss or an event the engine does not record.
 *
 * The map is random (Damon, 2026-12-19), so the copy uses Iron Kingdoms things (warjacks, mechaniks,
 * coal, reeves) and the players' own names, never real place names. Faction-voiced copy and settlement
 * names wait on Damon's ruling (docs/CRITIQUE.md section 4).
 */
import { PACKS, SETTLEMENTS, WEATHER_NAMES } from './data'
import { legendaryOf } from './map'
import type { Campaign, Hex, Player, Story, WeatherKind } from './types'
import type { Calendar } from './weather'
import { toWorld } from '../world/hexgrid'

/** A stable pick from a pool: the same entry always tells the same story. */
function pickBy<T>(pool: readonly T[], salt: number): T {
  const h = Math.imul(salt ^ 0x9e3779b9, 2654435761) >>> 0
  return pool[(h ^ (h >>> 15)) % pool.length]
}

const hasSettlement = (h: Hex) => h.settlement !== 'none' && h.settlement !== 'barren'

/** "fortress", "ruins of the village", "river valley", or a legendary site's own name. */
export function placeKind(hex: Hex): string {
  const site = legendaryOf(hex)
  if (site) return site
  if (hex.razed && hasSettlement(hex)) return `ruins of the ${SETTLEMENTS[hex.settlement].label.toLowerCase()}`
  if (hasSettlement(hex)) return SETTLEMENTS[hex.settlement].label.toLowerCase()
  return PACKS[hex.pack].label.toLowerCase()
}

const COMPASS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east']

/** Which way `hex` lies from `from`, as a compass word (north is up the table). */
export function compassFrom(from: Hex, hex: Hex): string {
  const a = toWorld(from)
  const b = toWorld(hex)
  const angle = Math.atan2(-(b.z - a.z), b.x - a.x)
  return COMPASS[((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8]
}

/**
 * A place as the gazette names it, without coordinates: "the fortress east of Vlad's capital". Named
 * from the capital of `realm` (a player id) when given, else of the hex's owner, else of the nearest realm.
 */
export function placeName(c: Campaign, hex: Hex, realm?: string | null): string {
  const site = legendaryOf(hex)
  if (site) return site
  const kind = placeKind(hex)
  const players = c.players.filter((p) => p.capitalHexId)
  let owner = players.find((p) => p.id === (realm ?? hex.owner ?? hex.razed?.from))
  if (owner?.capitalHexId === hex.id) return `${owner.name}'s capital`
  if (hex.settlement === 'capital') return 'the capital'
  if (!owner) {
    // nearest capital
    let best = Infinity
    for (const p of players) {
      const cap = c.hexes.find((h) => h.id === p.capitalHexId)
      if (!cap) continue
      const d = Math.hypot(toWorld(cap).x - toWorld(hex).x, toWorld(cap).z - toWorld(hex).z)
      if (d < best) {
        best = d
        owner = p
      }
    }
  }
  const cap = owner && c.hexes.find((h) => h.id === owner!.capitalHexId)
  if (!cap) return `the ${kind}`
  return `the ${kind} ${compassFrom(cap, hex)} of ${owner!.name}'s capital`
}

/** A short form for headlines: "THE FORTRESS", "CASTLE GRAVENHOF". */
function headlinePlace(hex: Hex): string {
  const site = legendaryOf(hex)
  return site ? site : `the ${placeKind(hex)}`
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// ---- the calendar

const MONTH_CARDS: Record<number, { headline: string; story: string }> = {
  1: { headline: 'The Thaw', story: 'The roads are mud to the axle, but the boilers are lit. The campaign season opens.' },
  2: { headline: 'The Roads Dry', story: 'Supply wagons roll again and the coal trains run to the forward depots.' },
  3: { headline: 'High Spring', story: 'Long days and firm ground. The columns can march from first light.' },
  4: { headline: 'Midsummer', story: 'Heat on the plate and dust on the roads. The foundries work with their doors open.' },
  5: { headline: 'High Summer', story: 'The rivers run low and the fords are open. No one will get a better month for a war.' },
  6: { headline: 'The Last Month', story: 'The first cold mornings. Whatever is to be taken this year must be taken now.' },
}

export function monthStory(cal: Calendar): Story {
  const card = MONTH_CARDS[cal.month ?? 1]
  return { headline: card.headline, story: card.story, effect: cal.label }
}

export function autumnStory(year: number): Story {
  return {
    headline: 'The Campaign Season Ends',
    story: 'The passes are closing. The armies go into winter quarters and the foundries work double shifts.',
    effect: `Autumn Equinox, year ${year}. No campaign turns until the spring.`,
    source: 'Mighty Empires p16, p35',
  }
}

export function winterStory(cal: Calendar): Story {
  return {
    headline: 'Winter Closes In',
    story: 'Snow on the north roads and ice in the harbours. The war waits on the weather.',
    effect: cal.label,
    source: 'Mighty Empires p35',
  }
}

export function springStory(year: number): Story {
  return {
    headline: 'The Spring Equinox',
    story: 'Meltwater in the rivers and smoke from every chimney. The armies break camp.',
    effect: `The campaign season of year ${year} opens.`,
    source: 'Mighty Empires p16',
  }
}

export function campaignOverStory(rounds: number): Story {
  return {
    headline: 'The War Is Over',
    story: 'The guns are silent. The maps are rolled up and the reckoning begins.',
    effect: `The campaign ends after ${rounds} rounds.`,
  }
}

// ---- founding and marching

export function foundingStory(p: Player, capital: Hex, tiles: number): Story {
  return {
    headline: `${p.name} Raises a Capital`,
    story: pickBy(
      [
        `Surveyors staked the walls at dawn and the first furnace was lit by nightfall. ${p.name}'s banner flies over a new capital.`,
        `The banner went up over the ${PACKS[capital.pack].label.toLowerCase()} and the garrison swore to it. ${p.name} has a seat of power.`,
        `Masons, mechaniks and a column of wagons: ${p.name} has chosen the ground, and a capital rises on it.`,
      ],
      capital.q * 31 + capital.r,
    ),
    effect: `${p.name} founds a capital in the ${PACKS[capital.pack].label.toLowerCase()}: a realm of ${tiles} tiles.`,
    source: 'Mighty Empires p13',
  }
}

const TAKE_STORIES: Record<string, readonly string[]> = {
  village: [
    'The column came down the road at dawn behind its warjacks. By noon a new flag was over the mill.',
    'The reeve handed over the tally sticks without a shot fired. The granaries have a new master.',
    'Outriders took the bridge and the market square before the bells could ring.',
  ],
  fortress: [
    'The gates stood open and the walls were bare. The garrison flag came down and another went up.',
    'Engineers walked the ramparts by lamplight and found them sound. The fortress changes hands.',
    'The keep was taken at a march. Its guns now point the other way.',
  ],
  city: [
    'The city fathers met the vanguard at the gate with the keys on a cushion. The wharves and foundries are taken whole.',
    'Warjacks stood in the squares by evening and the mint was under guard. A city has a new flag.',
    'The column marched in under the smoke of a hundred chimneys. The guilds are already asking who pays them now.',
  ],
  capital: [
    'The palace guard laid down its arms on the steps. A capital has fallen.',
    'The banner over the citadel was struck at noon. A throne stands empty.',
  ],
  land: [
    'Pickets and boundary stakes: the line on the map moves a day\'s march.',
    'Scouts report the country quiet. The quartermasters follow with the stakes and the flag.',
    'The vanguard made camp unopposed and sent the surveyors forward.',
  ],
}

export function conquestStory(c: Campaign, p: Player, hex: Hex, from: Player | null, salt: number): Story {
  const settled = hasSettlement(hex) && !hex.razed
  const pool = TAKE_STORIES[settled ? hex.settlement : 'land']
  const where = placeName(c, hex, from?.id ?? p.id)
  const worth = settled && SETTLEMENTS[hex.settlement].revenue ? ` Worth ${SETTLEMENTS[hex.settlement].revenue} crown${SETTLEMENTS[hex.settlement].revenue > 1 ? 's' : ''} a round.` : ''
  return {
    headline: settled || legendaryOf(hex) ? `${p.name} Takes ${cap(headlinePlace(hex))}` : `${p.name} Advances`,
    story: pickBy(pool, salt),
    effect: `${p.name} takes ${where}${from ? ` from ${from.name}` : ''}.${worth}`,
  }
}

// ---- battles

/** "The Battle of the River Valley", "The Second Battle of Castle Gravenhof": from recorded facts only. */
export function battleName(c: Campaign, hex: Hex): string {
  const before = c.log.filter((e) => e.kind === 'battle' && e.hexId === hex.id && e.battle?.winnerId).length
  const ordinal = ['', 'Second ', 'Third ', 'Fourth ', 'Fifth ', 'Sixth '][before] ?? `${before + 1}th `
  const site = legendaryOf(hex)
  const place = site ?? `the ${hasSettlement(hex) ? SETTLEMENTS[hex.settlement].label : PACKS[hex.pack].label}`
  return `The ${ordinal}Battle of ${place}`
}

const CALLED: Record<WeatherKind, readonly string[]> = {
  clear: [
    'Pickets sighted smoke stacks on the skyline at first light. Both commanders are ordered to the field.',
    'The scouts came in at a gallop: the enemy is drawn up across the road. There will be a battle.',
  ],
  rain: [
    'Rain on the plate and mud to the knee. The lines can barely see each other, and neither will give the ground.',
    'The columns met in a downpour, boilers hissing. Both commanders are ordered to the field.',
  ],
  storm: [
    'Thunder was rolling down the valley before the first gun spoke. Both commanders are ordered to the field.',
    'Lightning over the lines and every cortex on the field restless with it. There will be a battle.',
  ],
  snow: [
    'Snow is falling on the field and settling on cold iron. Both commanders are ordered to the field.',
    'The armies found each other across a white field, breath and boiler steam rising together.',
  ],
  blizzard: [
    'The blizzard hid each army from the other until they were a bowshot apart. There will be a battle.',
    'Snow driving flat across the field and no sight past the nearest \'jack. Neither side will turn back.',
  ],
}

export function battleCalledStory(
  c: Campaign,
  attacker: Player,
  defender: Player,
  hex: Hex,
  weather: WeatherKind,
  level: string,
  points: number,
  salt: number,
): Story {
  return {
    headline: `Battle Joined at ${cap(headlinePlace(hex))}`,
    story: pickBy(CALLED[weather], salt),
    effect: `${attacker.name} marches on ${defender.name} at ${placeName(c, hex, defender.id)}. ${level}, ${points} points. ${WEATHER_NAMES[weather]}.`,
  }
}

const WON: Record<WeatherKind, readonly string[]> = {
  clear: [
    'By evening the field was quiet and one banner stood on it.',
    'The line held, then went forward. The other army is on the road home.',
  ],
  rain: [
    'When the rain lifted there was one army on the field and one on the road.',
    'The mud took the speed out of both lines. The steadier one kept the ground.',
  ],
  storm: [
    'The storm broke over both lines. When it passed, one banner still stood.',
    'Thunder covered the guns. When the sky cleared the field had a master.',
  ],
  snow: [
    'The snow was trampled black by nightfall, and one army held the field.',
    'Cold iron and a long day. The victors made camp where they stood.',
  ],
  blizzard: [
    'The blizzard closed over the field. When it opened again, one army had gone.',
    'Nobody saw the whole of it through the snow. The side that held together holds the ground.',
  ],
}

export function battleWonStory(
  c: Campaign,
  winner: Player,
  loser: Player,
  hex: Hex,
  weather: WeatherKind,
  name: string,
  change: { winnerPoints: number; winnerGain: number; loserPoints: number; loserLoss: number; retreat: Hex | null | 'destroyed' },
  salt: number,
): Story {
  const fell =
    change.retreat === 'destroyed'
      ? ` With no land of its own to fall back to, ${loser.name}'s army is destroyed.`
      : change.retreat
        ? ` ${loser.name} falls back to ${placeName(c, change.retreat, loser.id)}.`
        : ''
  return {
    headline: `The Field Is ${winner.name}'s`,
    story: pickBy(WON[weather], salt),
    effect:
      `${name}: ${winner.name} over ${loser.name}${weather === 'clear' ? '' : `, in ${WEATHER_NAMES[weather].toLowerCase()}`}. ` +
      `${winner.name} +${change.winnerGain} points (${change.winnerPoints}). ` +
      `${loser.name} ${change.loserLoss > 0 ? `−${change.loserLoss} points (${change.loserPoints})` : `holds at ${change.loserPoints} points`}.${fell}`,
  }
}

// ---- recovery of razed settlements (p46)

export function recoveryStory(c: Campaign, hex: Hex, owner: Player | undefined): Story {
  return {
    headline: 'Smoke from New Chimneys',
    story: 'The survivors came back with the thaw and raised the first roof beams.',
    effect: `${cap(placeName(c, hex))} is rebuilt and ${owner ? `joins ${owner.name}` : 'stands independent'}.`,
    source: 'Mighty Empires p46',
  }
}

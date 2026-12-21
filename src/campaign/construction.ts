/**
 * Mighty Empires p46, Construction (Winter phase 8): "a player may spend revenue on the construction of ...
 * cities and fortresses within the boundaries of their empires".
 *
 *  - "A tile containing a village may be converted into a fortress at a cost of 5 gold crowns."
 *  - "Building a fortress in a previously barren hex costs 10 gold crowns."
 *  - "A village may be built up into a city at the cost of 15 gold crowns."
 *  - "New cities may not be constructed in barren tiles."
 *  - Construction Limits: "The maximum number of ships and fortresses which may be constructed is limited by
 *    the availability of timber": one per forest tile in the empire (buildLimit, shared with Fleets and
 *    Foundries F5, which counts its works against the same limit). Cities are not limited by timber.
 *
 * In the Fleets and Foundries campaign only (FLEETS-AND-FOUNDRIES.md lists p46 construction among its sources,
 * and a realm there holds one fleet for each city, F3). A city raised next to a city of the same realm joins
 * it: one city over several tiles, its walls round the whole (src/world/citylayout.ts). That is how a capital
 * grows. A city is built only where its walls can close and no other city's walls are opened (ADAPTATIONS.md
 * A10): the Epic Cities walls are drawn whole or not at all.
 */
import { wallsClose } from '../world/citylayout'
import { buildLimit } from './fleets'
import type { Campaign, Hex } from './types'

export type Raise = 'fortress' | 'city'

export const RAISE_COST = { fortressFromVillage: 5, fortressFromBarren: 10, city: 15 } as const

export function raiseCost(h: Hex, to: Raise): number | null {
  if (to === 'city') return h.settlement === 'village' ? RAISE_COST.city : null
  if (h.settlement === 'village') return RAISE_COST.fortressFromVillage
  if (h.settlement === 'barren') return RAISE_COST.fortressFromBarren
  return null
}

/** Why `playerId` may not raise `to` on `h` in this Winter's construction phase, or null if they may. */
export function cannotRaise(c: Campaign, playerId: string, h: Hex, to: Raise): string | null {
  if (c.economy !== 'fleets') return 'Cities and fortresses are built in a Fleets and Foundries campaign.'
  if (c.status !== 'active' || c.winter !== 'winter') return 'Built in the Winter (p46).'
  const player = c.players.find((p) => p.id === playerId)
  if (!player) return 'No such realm.'
  if (h.owner !== playerId) return 'Built within your own empire (p46).'
  if (h.razed) return 'Razed ground must recover first (p46).'
  const cost = raiseCost(h, to)
  if (cost === null)
    return to === 'city'
      ? h.settlement === 'barren'
        ? 'New cities may not be built in barren tiles (p46).'
        : 'A city is built up from a village (p46).'
      : 'A fortress is built on a village or a barren tile (p46).'
  if (player.warChest < cost) return `It costs ${cost} gc.`
  if (to === 'city' && !wallsClose(c.hexes, c.sea, h.id, playerId)) return 'A city is built where its walls can close: a river, a fortress or another city is in the way here.'
  if (to === 'fortress' && (player.buildsThisYear ?? 0) >= buildLimit(c, playerId))
    return `The empire's forests allow ${buildLimit(c, playerId)} fortress${buildLimit(c, playerId) === 1 ? '' : 'es'} or ships a year (p46).`
  return null
}

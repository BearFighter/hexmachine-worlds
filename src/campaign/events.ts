/**
 * Random events: Mighty Empires' Winter Events table (p40) as archetypes, told with Iron Kingdoms flavour,
 * in place of Oblivion's Omen cards (Damon, 2026-12-19).
 *
 * Damon's rulings: the system rolls each round, applies an event when it can, throws away events that
 * cannot apply, and has a chance each round that nothing happens. Results that change "this year's revenue"
 * apply to each round's revenue until the next Winter.
 *
 * Claude's choices (Damon: "whatever seems fun", "figure it out"; listed in docs/rules/ADAPTATIONS.md):
 * - every realm rolls a D6 each round; on 1-2 an event happens (2D6 on the table), otherwise nothing. The
 *   book rolls once a year per player; this is about three times as often.
 * - "troops wiped out" / "banner destroyed" puts the army on its 30-point floor (the interim loop never
 *   removes an army); "loses troops" costs 10 points, the interim loop's loss for a lost battle.
 * - Dragons that would leave the map turn back (the direction is rolled again).
 * - A rebellious fortress's troops are removed (p40 as printed; Damon, 2026-12-19: "Use the book's rule").
 */
import { MIN_POINTS } from './constants'
import { destroyArmy, isSettlement } from './armies'
import { SETTLEMENTS } from './data'
import { landNeighbors } from './map'
import type { Campaign, Hex, Player, Story } from './types'
import { placeName, recoveryStory } from './gazette'
import { TILES } from '../world/catalog'
import { key, neighbor } from '../world/hexgrid'

/** A D6 of 1..EVENT_ON (inclusive) brings an event this round. */
export const EVENT_ON = 2
const DRAGON_LOSS = 10

/** What an event did: the gazette story, where it struck, and one plain sentence for the table record. */
export interface EventResult extends Story {
  hexId?: string
  text: string
}
const ME = 'Mighty Empires p40'
const ev = (headline: string, story: string, effect: string, table: string, hexId?: string): EventResult => ({
  headline,
  story,
  effect,
  source: `${ME}: ${table}`,
  hexId,
  text: `${headline}. ${effect}`,
})
type Log = (p: Player, e: EventResult) => void
const d6 = () => 1 + Math.floor(Math.random() * 6)
const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)]


function realmOf(c: Campaign, p: Player): Hex[] {
  return c.hexes.filter((h) => h.owner === p.id)
}

function addMod(p: Player, label: string, perRound: number): void {
  p.revenueMods = [...(p.revenueMods ?? []), { label, perRound }]
}

/** Raze a settlement (p32): it belongs to no empire and yields nothing until it recovers. */
export function raze(h: Hex): void {
  h.razed = { from: h.owner }
  h.owner = null
}

/** Roll for every realm at the start of a round. */
export function rollEvents(c: Campaign, log: Log): void {
  for (const p of c.players) {
    if (!p.capitalHexId) continue
    if (d6() > EVENT_ON) continue
    const a = d6()
    const b = d6()
    const roll = a + b
    const result = applyEvent(c, p, roll)
    if (result) log(p, result)
  }
}

/** Apply table result `roll` (2-12) to the realm of `p`; null when it cannot apply (thrown away). */
export function applyEvent(c: Campaign, p: Player, roll: number): EventResult | null {
  const byId = new Map(c.hexes.map((h) => [h.id, h]))
  const realm = realmOf(c, p)
  // a Fleets and Foundries realm may have several fleets: the plague strikes one garrisoned in a settlement
  const army = c.economy
    ? c.armies.find((x) => {
        const h = byId.get(x.hexId)
        return x.playerId === p.id && !!h && h.owner === p.id && isSettlement(h) && h.settlement !== 'capital'
      })
    : c.armies.find((x) => x.playerId === p.id)
  const enemyBorder = (h: Hex) =>
    landNeighbors(byId, h).some((n) => (n.owner && n.owner !== p.id) || (!n.owner && isSettlement(n)))

  switch (roll) {
    case 2:
    case 12:
      return dragons(c, byId)
    case 3: {
      // Peasant Revolt
      const lost = d6()
      addMod(p, 'Tithe riots', -lost)
      return ev('Tithe Riots', 'Farmers and dockhands turned the reeves back at the gates with pitchforks and a stolen labourjack.', `${p.name}'s revenue −${lost} each round until the Winter.`, 'Peasant Revolt', p.capitalHexId)
    }
    case 4: {
      // Rebellion
      const forts = realm.filter((h) => h.settlement === 'fortress' && !h.razed)
      if (!forts.length) return null
      const f = pick(forts)
      const where = placeName(c, f, p.id)
      f.owner = null
      // p40: "Any troops in the tile are removed" (Damon, 2026-12-19: use the book's rule)
      const inside = c.armies.find((x) => x.playerId === p.id && x.hexId === f.id)
      const removed = !!inside
      // nobody destroyed it, so it comes back allied to nobody (PROPOSALS.md P5); a fleet is simply lost
      if (inside && c.economy) c.armies = c.armies.filter((x) => x !== inside)
      else if (removed) destroyArmy(c, p.id, null)
      return ev('A Turncoat Castellan', 'The commander of the fortress sold his loyalty to the highest bidder and shut the gates on his own relief column.', `${where.charAt(0).toUpperCase() + where.slice(1)} is independent now${removed ? `; ${p.name}'s army inside is put to the sword` : ''}.`, 'Rebellion', f.id)
    }
    case 5: {
      // Plague
      if (!army) return null
      const h = byId.get(army.hexId)
      if (!h || h.owner !== p.id || !isSettlement(h) || h.settlement === 'capital') return null
      army.points = MIN_POINTS
      h.noRevenue = true
      return ev('Fever in the Garrison', 'A wasting sickness out of the marsh went through the barracks in a week. The chirurgeons burned the bedding and half the stores.', `${p.name}'s army is reduced to ${MIN_POINTS} points. ${placeName(c, h, p.id).replace(/^the/, 'The')} pays nothing until the Winter.`, 'Plague', h.id)
    }
    case 6: {
      // Raids
      const exposed = realm.filter((h) => isSettlement(h) && enemyBorder(h))
      if (!exposed.length) return null
      const hit = exposed.filter(() => d6() >= 4)
      hit.forEach((h) => (h.noRevenue = true))
      return hit.length
        ? ev('Brigands on the Border', 'Bandit companies and mercenary deserters are on the border roads, and nothing with wheels gets through.', `${hit.length === 1 ? 'One' : hit.length} of ${p.name}'s settlements pay${hit.length > 1 ? '' : 's'} nothing until the Winter.`, 'Raids', hit[0].id)
        : ev('Brigands Driven Off', 'Bandits probed the border, but the patrols were waiting for them.', `No effect on ${p.name}'s realm.`, 'Raids', exposed[0].id)
    }
    case 7: {
      // Increased Revenue
      const cities = realm.filter((h) => (h.settlement === 'city' || h.settlement === 'capital') && !h.razed).length
      if (!cities) return null
      addMod(p, 'Trade fair', cities)
      return ev('The Wharves Are Full', 'Coal barges three abreast on the river and not a berth free in the city.', `${p.name}'s revenue +${cities} each round until the Winter.`, 'Increased Revenue', p.capitalHexId)
    }
    case 8: {
      // Plentiful Harvest
      const villages = realm.filter((h) => h.settlement === 'village' && !h.razed).length
      const gain = Math.floor(villages / 3)
      if (!gain) return null
      addMod(p, 'Plentiful harvest', gain)
      return ev('A Plentiful Harvest', 'The granaries are full to the rafters and the millers are turning carts away.', `${p.name}'s revenue +${gain} each round until the Winter.`, 'Plentiful Harvest', p.capitalHexId)
    }
    case 9: {
      // Special Tribute
      const gain = d6()
      addMod(p, 'Special tribute', gain)
      return ev('A War Levy', 'By order of the crown: one part in ten of all iron, coal and coin, for the foundries.', `${p.name}'s revenue +${gain} each round until the Winter.`, 'Special Tribute', p.capitalHexId)
    }
    case 10: {
      // Famine
      const ruins = c.hexes.some((h) => h.razed?.from === p.id)
      if (!ruins) return null
      p.famine = true
      return ev('Blighted Fields', 'Rot in the granaries and black stalks in the fields. There is no grain to spare for rebuilding.', `${p.name}'s razed settlements will not be rebuilt this Winter.`, 'Famine', p.capitalHexId)
    }
    case 11: {
      // Treachery
      const border = realm.filter((h) => (h.settlement === 'city' || h.settlement === 'fortress' || h.settlement === 'capital') && !h.razed && enemyBorder(h))
      if (!border.length) return null
      const turned: Hex[] = []
      const names: string[] = []
      for (const h of border) {
        if (d6() !== 6) continue
        names.push(placeName(c, h, p.id))
        const rivals = landNeighbors(byId, h).filter((n) => n.owner && n.owner !== p.id)
        h.owner = rivals.length ? pick(rivals).owner : null
        turned.push(h)
      }
      return turned.length
        ? ev('Treachery', 'Gold and whispers from across the border. A garrison woke under another flag.', `${names.join('; ').replace(/^the/, 'The')} change${turned.length === 1 ? 's' : ''} allegiance.`, 'Treachery', turned[0].id)
        : ev('Spies Hanged', 'Agents of a rival crown were caught in the border towns before they could turn them.', `No effect on ${p.name}'s realm.`, 'Treachery', border[0].id)
    }
  }
  return null
}

/**
 * Dragon Rage (p41): 2D6+3 dragons leave a lair in the mountains (a tile that is mountain on every side,
 * as the book's "entirely mountainous" tiles), leaving one in each tile they cross; then each tile with a
 * dragon rolls a D6. In the Iron Kingdoms: blighted dragonspawn on the wing.
 */
function dragons(c: Campaign, byId: Map<string, Hex>): EventResult | null {
  const lairs = c.hexes.filter((h) => TILES[h.tile]?.edges.every((e) => e === 'Mountain'))
  if (!lairs.length) return null
  let at = pick(lairs)
  let count = d6() + d6() + 3
  const visited: Hex[] = []
  while (count > 0) {
    visited.push(at)
    count--
    if (!count) break
    let next: Hex | undefined
    for (let tries = 0; tries < 20 && !next; tries++) {
      const n = neighbor(at, d6() - 1)
      next = byId.get(key(n.q, n.r))
    }
    if (!next) break
    at = next
  }
  const struck: string[] = []
  let first: Hex | undefined
  for (const h of new Set(visited)) {
    const r = d6()
    if (r === 1) continue
    const army = c.armies.find((x) => x.hexId === h.id)
    if (army) army.points = r >= 5 ? MIN_POINTS : Math.max(MIN_POINTS, army.points - DRAGON_LOSS)
    if (isSettlement(h)) {
      const where = placeName(c, h)
      raze(h)
      struck.push(where)
      first ??= h
    } else if (army) {
      struck.push(`${c.players.find((x) => x.id === army.playerId)?.name}'s army`)
      first ??= h
    }
  }
  return ev(
    "The Dragon's Shadow",
    'A flight of blighted dragonspawn poured out of the mountains and burned a trail across the land.',
    struck.length ? `Laid waste: ${struck.join('; ')}.` : 'The flight wheeled away before it struck.',
    'Dragon Rage',
    (first ?? visited[0]).id,
  )
}

/** p46 Recovery, in the Winter: each razed settlement rolls a D6. */
export function recover(c: Campaign, log: (e: EventResult) => void): void {
  const byId = new Map(c.hexes.map((h) => [h.id, h]))
  const rank: Record<string, number> = { capital: 3, city: 3, fortress: 2, village: 1 }
  for (const h of c.hexes) {
    if (!h.razed) continue
    const from = h.razed.from ? c.players.find((p) => p.id === h.razed!.from) : undefined
    if (from?.famine) continue
    const r = d6()
    const back = r === 6 || (r >= 4 && h.settlement === 'village')
    if (!back) continue
    h.razed = undefined
    // p46 rules 3-5: allegiance to the bordering empire with the strongest adjoining settlement
    const claims = new Map<string, number>()
    for (const n of landNeighbors(byId, h)) {
      if (!n.owner) continue
      claims.set(n.owner, Math.max(claims.get(n.owner) ?? 0, rank[n.settlement] ?? 0.5))
    }
    const best = Math.max(0, ...claims.values())
    const top = [...claims].filter(([, v]) => v === best)
    h.owner = top.length === 1 ? top[0][0] : null
    const story = recoveryStory(c, h, c.players.find((p) => p.id === h.owner))
    log({ ...story, hexId: h.id, text: story.effect })
  }
  for (const p of c.players) p.famine = false
}

/** The Winter ends "this year": event effects on revenue lapse. */
export function endYear(c: Campaign): void {
  for (const p of c.players) p.revenueMods = []
  for (const h of c.hexes) h.noRevenue = false
}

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
 * - A rebellious fortress's troops are "removed": the army there falls back to its capital.
 */
import { MIN_POINTS } from './constants'
import { SETTLEMENTS } from './data'
import { landNeighbors } from './map'
import type { Campaign, Hex, Player } from './types'
import { TILES } from '../world/catalog'
import { key, neighbor } from '../world/hexgrid'

/** A D6 of 1..EVENT_ON (inclusive) brings an event this round. */
export const EVENT_ON = 2
const DRAGON_LOSS = 10

type Log = (text: string) => void
const d6 = () => 1 + Math.floor(Math.random() * 6)
const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)]

const isSettlement = (h: Hex) =>
  !h.razed && (h.settlement === 'village' || h.settlement === 'fortress' || h.settlement === 'city' || h.settlement === 'capital')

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
    const text = applyEvent(c, p, roll)
    if (text) log(`${p.name} · ${text}`)
  }
}

/** Apply table result `roll` (2-12) to the realm of `p`; null when it cannot apply (thrown away). */
export function applyEvent(c: Campaign, p: Player, roll: number): string | null {
  const byId = new Map(c.hexes.map((h) => [h.id, h]))
  const realm = realmOf(c, p)
  const army = c.armies.find((x) => x.playerId === p.id)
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
      return `Tithe riots (Peasant Revolt): farmers and dockhands refuse the crown's levy and the reeves come home empty-handed. Revenue −${lost} each round until the Winter.`
    }
    case 4: {
      // Rebellion
      const forts = realm.filter((h) => h.settlement === 'fortress' && !h.razed)
      if (!forts.length) return null
      const f = pick(forts)
      f.owner = null
      const fellBack = !!army && army.hexId === f.id
      if (fellBack) army!.hexId = p.capitalHexId
      return `A turncoat castellan (Rebellion): the commander of the fortress at ${f.id} sells his loyalty to the highest bidder and shuts the gates. It is independent now${fellBack ? '; the army there falls back to the capital' : ''}.`
    }
    case 5: {
      // Plague
      if (!army) return null
      const h = byId.get(army.hexId)
      if (!h || h.owner !== p.id || !isSettlement(h) || h.settlement === 'capital') return null
      army.points = MIN_POINTS
      h.noRevenue = true
      return `Wasting sickness (Plague): a fever out of the swamps sweeps the garrison at ${h.id}. The army is broken to ${MIN_POINTS} points and the town pays nothing until the Winter.`
    }
    case 6: {
      // Raids
      const exposed = realm.filter((h) => isSettlement(h) && enemyBorder(h))
      if (!exposed.length) return null
      const hit = exposed.filter(() => d6() >= 4)
      hit.forEach((h) => (h.noRevenue = true))
      return hit.length
        ? `Brigands and deserters (Raids): bandit companies and mercenary deserters harry the border. ${hit.length} settlement${hit.length > 1 ? 's pay' : ' pays'} nothing until the Winter.`
        : 'Brigands and deserters (Raids): bandits probe the border, but the patrols drive them off.'
    }
    case 7: {
      // Increased Revenue
      const cities = realm.filter((h) => (h.settlement === 'city' || h.settlement === 'capital') && !h.razed).length
      if (!cities) return null
      addMod(p, 'Trade fair', cities)
      return `River trade booms (Increased Revenue): barges and merchant caravans crowd the city wharves. Revenue +${cities} each round until the Winter.`
    }
    case 8: {
      // Plentiful Harvest
      const villages = realm.filter((h) => h.settlement === 'village' && !h.razed).length
      const gain = Math.floor(villages / 3)
      if (!gain) return null
      addMod(p, 'Plentiful harvest', gain)
      return `Plentiful harvest (Plentiful Harvest): the granaries overflow. Revenue +${gain} each round until the Winter.`
    }
    case 9: {
      // Special Tribute
      const gain = d6()
      addMod(p, 'Special tribute', gain)
      return `War tax (Special Tribute): the crown raises a levy for its warjacks and statues of the sovereign. Revenue +${gain} each round until the Winter.`
    }
    case 10: {
      // Famine
      const ruins = c.hexes.some((h) => h.razed?.from === p.id)
      if (!ruins) return null
      p.famine = true
      return 'Blighted fields (Famine): rot in the granaries; the burned settlements of the realm will not be rebuilt this Winter.'
    }
    case 11: {
      // Treachery
      const border = realm.filter((h) => (h.settlement === 'city' || h.settlement === 'fortress' || h.settlement === 'capital') && !h.razed && enemyBorder(h))
      if (!border.length) return null
      const turned: string[] = []
      for (const h of border) {
        if (d6() !== 6) continue
        const rivals = landNeighbors(byId, h).filter((n) => n.owner && n.owner !== p.id)
        h.owner = rivals.length ? pick(rivals).owner : null
        turned.push(h.id)
      }
      return turned.length
        ? `Treachery (Treachery): gold and whispers from across the border; ${turned.join(', ')} change${turned.length === 1 ? 's' : ''} allegiance.`
        : 'Treachery (Treachery): agents of a rival crown are caught in the border towns and hanged before they can turn them.'
    }
  }
  return null
}

/**
 * Dragon Rage (p41): 2D6+3 dragons leave a lair in the mountains (a tile that is mountain on every side,
 * as the book's "entirely mountainous" tiles), leaving one in each tile they cross; then each tile with a
 * dragon rolls a D6. In the Iron Kingdoms: blighted dragonspawn on the wing.
 */
function dragons(c: Campaign, byId: Map<string, Hex>): string | null {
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
  for (const h of new Set(visited)) {
    const r = d6()
    if (r === 1) continue
    const army = c.armies.find((x) => x.hexId === h.id)
    if (army) army.points = r >= 5 ? MIN_POINTS : Math.max(MIN_POINTS, army.points - DRAGON_LOSS)
    if (isSettlement(h)) {
      raze(h)
      struck.push(`${SETTLEMENTS[h.settlement].label.toLowerCase()} at ${h.id}`)
    } else if (army) struck.push(`the army at ${h.id}`)
  }
  return `The Dragon's Shadow (Dragon Rage): a flight of blighted dragonspawn pours out of the mountains and burns a trail across the land${struck.length ? `: ${struck.join(', ')} ${struck.length === 1 ? 'is' : 'are'} laid waste` : ', but wheels away before it strikes'}.`
}

/** p46 Recovery, in the Winter: each razed settlement rolls a D6. */
export function recover(c: Campaign, log: Log): void {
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
    log(`The ${SETTLEMENTS[h.settlement].label.toLowerCase()} at ${h.id} is rebuilt (p46)${h.owner ? ` and joins ${c.players.find((p) => p.id === h.owner)?.name}` : ' and stands independent'}.`)
  }
  for (const p of c.players) p.famine = false
}

/** The Winter ends "this year": event effects on revenue lapse. */
export function endYear(c: Campaign): void {
  for (const p of c.players) p.revenueMods = []
  for (const h of c.hexes) h.noRevenue = false
}

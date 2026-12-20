/**
 * Destroyed armies and the allies they come back as.
 *
 * Destruction is the book's: Mighty Empires p27 (a beaten defender with no adjacent tile of its own empire)
 * and p40 Rebellion ("any troops in the tile are removed"). Damon, 2026-12-19: "Use the book's rule."
 *
 * Coming back is PROPOSALS.md P5, approved by Damon 2026-12-19 ("a destroyed army can come back as an ally
 * of the person who destroyed them at half strength"; the details were Claude's, approved as written):
 * - half the army's points when it was destroyed, rounded up to the 5-point step, never below 30;
 * - on any later turn of the destroyed player's, at their choice;
 * - in a free settlement of their own, the capital first (p47 Deployment); with none, in a free settlement of
 *   their ally's realm; with none of those, not yet;
 * - allied with whoever destroyed it, as the book's temporary alliance (p43): neither attacks the other, each
 *   marches through the other's land without taking it, an ally's army bars the hex it stands on;
 * - the alliance ends at the next Winter (p43 rule 7), or when this army is destroyed again;
 * - an army with no destroyer (Rebellion) comes back allied to nobody.
 */
import { MIN_POINTS } from './constants'
import type { Campaign, Hex } from './types'

/** A settlement a banner can stand in (p47: not barren, and not a razed ruin). */
export const isSettlement = (h: Hex) =>
  !h.razed && (h.settlement === 'village' || h.settlement === 'fortress' || h.settlement === 'city' || h.settlement === 'capital')

/** Remove a player's army from the map; `by` is the player who destroyed it, or null (an event). */
export function destroyArmy(c: Campaign, playerId: string, by: string | null): void {
  const army = c.armies.find((a) => a.playerId === playerId)
  if (!army) return
  c.armies = c.armies.filter((a) => a !== army)
  const p = c.players.find((x) => x.id === playerId)!
  p.fallen = { by, points: army.points }
  // P5: a destroyed army's old alliance ends
  delete p.allyOf
}

/** P5: half strength, rounded up to the app's 5-point step, never below the 30-point floor. */
export function returningPoints(points: number): number {
  return Math.max(MIN_POINTS, Math.ceil(points / 2 / 5) * 5)
}

/** P5: two players in a temporary alliance (p43) because one destroyed the other's army. */
export function pactAllied(c: Campaign, a: string, b: string): boolean {
  if (a === b) return false
  const pa = c.players.find((p) => p.id === a)
  const pb = c.players.find((p) => p.id === b)
  return pa?.allyOf === b || pb?.allyOf === a
}

/** P5: where a destroyed army may be raised again; empty when it cannot be raised now. */
export function raiseSites(c: Campaign, playerId: string): string[] {
  const p = c.players.find((x) => x.id === playerId)
  if (!p?.fallen || c.armies.some((a) => a.playerId === playerId)) return []
  const occupied = new Set(c.armies.map((a) => a.hexId))
  const free = (owner: string) => c.hexes.filter((h) => h.owner === owner && isSettlement(h) && !occupied.has(h.id))
  const own = free(p.id)
  const capital = own.find((h) => h.id === p.capitalHexId)
  if (capital) return [capital.id]
  if (own.length) return own.map((h) => h.id)
  return p.fallen.by ? free(p.fallen.by).map((h) => h.id) : []
}

/** P5: every alliance ends at the Winter (p43 rule 7); the names of the pairs that ended. */
export function endAlliances(c: Campaign): [string, string][] {
  const ended: [string, string][] = []
  for (const p of c.players)
    if (p.allyOf) {
      ended.push([p.id, p.allyOf])
      delete p.allyOf
    }
  return ended
}

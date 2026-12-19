// PROPOSALS.md P1: legendary sites per set, spaced from capital tiles, land all round.
import { generateMap, legendaryOf } from '../../src/campaign/map'
import { TILES, edgeAt } from '../../src/world/catalog'
import { edgesFit } from '../../src/world/mapgen'
import { key, neighbor, opposite } from '../../src/world/hexgrid'
let total = 0
let short = 0
for (let seed = 1; seed <= 40; seed++)
  for (const sets of [1, 2, 4, 7]) {
    const { hexes, sea } = generateMap(seed, sets)
    const cells = new Map<string, { tile: string; rot: number }>([...hexes.map((h) => [h.id, h] as const), ...sea.map((s) => [key(s.q, s.r), s] as const)])
    const sites = hexes.filter((h) => legendaryOf(h))
    total += sites.length
    if (sites.length < sets) short++
    for (const h of sites) {
      for (const c of hexes.filter((x) => x.capitalSite)) {
        const d = Math.max(Math.abs(c.q - h.q), Math.abs(c.r - h.r), Math.abs(c.q + c.r - h.q - h.r))
        if (d < 3) throw new Error(`legendary ${h.id} too near capital ${c.id}`)
      }
      for (let d = 0; d < 6; d++) {
        const n = neighbor(h, d)
        const cell = cells.get(key(n.q, n.r))
        if (cell && !edgesFit(edgeAt(TILES[h.tile], h.rot, d), edgeAt(TILES[cell.tile], cell.rot, opposite(d))))
          throw new Error(`legendary ${h.id} edge ${d} mismatched`)
      }
      if (h.showTile !== h.tile) throw new Error('show tile')
    }
  }
console.log(`ok: ${total} legendary sites over 160 maps; ${short} maps had fewer than one per set (no suitable spot)`)

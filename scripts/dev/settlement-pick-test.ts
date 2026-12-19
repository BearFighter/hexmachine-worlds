import { generateMap, pickSettlementTile } from '../../src/campaign/map'
let checked = 0
let swapped = 0
for (const seed of [1, 2, 3, 42, 777, 9001]) {
  for (const sets of [1, 3]) {
    const { hexes } = generateMap(seed, sets)
    for (const h of hexes)
      for (const s of ['village', 'fortress', 'city', 'capital'] as const) {
        const p = pickSettlementTile(h, s, s.length)
        if (!p || typeof p.tile !== 'string') throw new Error(`no pick for ${h.id} ${s} seed ${seed}`)
        checked++
        if (p.tile !== h.tile) swapped++
      }
  }
}
console.log(`ok: ${checked} picks, ${swapped} shown as settlement tiles`)

import { TILES, edgeAt, edgeClass } from '../../src/world/catalog'
import { layMap } from '../../src/world/mapgen'
import { key, neighbor, opposite } from '../../src/world/hexgrid'
const ok = (a: string, b: string) => {
  if (a === 'R' || b === 'R') return (a === 'R' || a === 'W') && (b === 'R' || b === 'W')
  if (a === 'a') return b === 'b'
  if (a === 'b') return b === 'a'
  if (b === 'a' || b === 'b') return false
  if (a === 'S' || b === 'S') return a === 'S' && b === 'S'
  return true
}
let bad = 0, pairs = 0, shoreFill = 0, coastPairs = 0, profileBad = 0
for (const seed of [1, 2, 3, 42, 777, 9001]) {
  for (const sets of [1, 3]) {
    const m = layMap(seed, { packCopies: sets, capitalTiles: 6 * sets })
    const all = new Map([...m.land, ...m.sea].map((t) => [key(t.q, t.r), t]))
    shoreFill += m.sea.filter((t) => t.tile !== 'AO01').length
    for (const f of [...m.land, ...m.sea])
      for (let d = 0; d < 6; d++) {
        const n = all.get(key(neighbor(f, d).q, neighbor(f, d).r))
        if (!n) continue
        const pa = TILES[f.tile].coastProfile[(((d - f.rot) % 6) + 6) % 6]
        const pb = TILES[n.tile].coastProfile[(((opposite(d) - n.rot) % 6) + 6) % 6]
        if (!pa || !pb) continue
        coastPairs++
        if (pa.some((h, k) => Math.abs(h - pb[pb.length - 1 - k]) > 1.0)) profileBad++
      }
    for (const f of m.sea)
      for (let d = 0; d < 6; d++) {
        const n = all.get(key(neighbor(f, d).q, neighbor(f, d).r))
        if (!n) continue
        pairs++
        const a = edgeClass(edgeAt(TILES[f.tile], f.rot, d))
        const b = edgeClass(edgeAt(TILES[n.tile], n.rot, opposite(d)))
        if (!ok(a, b)) { bad++; if (bad < 5) console.log('mismatch', seed, f.tile, a, n.tile, b) }
      }
  }
}
console.log(`fill edges checked: ${pairs}, mismatched: ${bad}, shore tiles used to close coasts: ${shoreFill}`)
console.log(`coast-to-coast joins: ${coastPairs}, profiles off by more than 1 mm: ${profileBad}`)

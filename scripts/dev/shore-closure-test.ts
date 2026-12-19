/**
 * Measures how well the continent is closed round by coast tiles: counts tile edges that face a cell with
 * no tile and are not open sea (a raw land, river or coast edge against open water).
 */
import { edgeAt, TILES } from '../../src/world/catalog'
import { key, neighbor } from '../../src/world/hexgrid'
import { DEFAULT_MAPGEN, layMap } from '../../src/world/mapgen'

let raw = 0
let maps = 0
let worst = 0
const kinds: Record<string, number> = {}
let tiles = 0
const SEEDS = Number(process.argv[2] ?? 40)
for (const sets of [1, 2, 4, 7])
  for (let seed = 1; seed <= SEEDS; seed++) {
    const m = layMap(seed * 7919, { ...DEFAULT_MAPGEN, packCopies: sets, capitalTiles: 6 * sets })
    const all = [...m.land, ...m.sea]
    const at = new Set(all.map((t) => key(t.q, t.r)))
    let here = 0
    for (const t of all)
      for (let d = 0; d < 6; d++) {
        const n = neighbor(t, d)
        if (at.has(key(n.q, n.r))) continue
        const e = edgeAt(TILES[t.tile], t.rot, d)
        if (e !== 'Sea') {
          here++
          kinds[e] = (kinds[e] ?? 0) + 1
        }
      }
    raw += here
    worst = Math.max(worst, here)
    tiles += m.sea.length
    maps++
  }
// Before the coast was closed round (2026-12-19) this was 154 a map. It cannot reach 0 with the present
// tiles: some cliff coast ends match no other tile within the 1 mm profile rule (docs/rules/ADAPTATIONS.md).
const perMap = raw / maps
console.log(`${perMap <= 90 ? 'ok' : 'FAIL'}: ${maps} maps, ${perMap.toFixed(0)} edges a map face open water without being sea (worst map ${worst})`, kinds, `coast and sea tiles a map ${(tiles / maps).toFixed(0)}`)
if (perMap > 90) process.exit(1)

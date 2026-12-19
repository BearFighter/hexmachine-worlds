import { TILES } from '../../src/world/catalog'
import { layMap } from '../../src/world/mapgen'
for (const t of Object.values(TILES)) t.built = true
for (const seed of [1, 2, 3, 42, 777]) {
  const m = layMap(seed)
  const byPack: Record<string, number> = {}
  for (const t of m.land) { const p = TILES[t.tile].pack ?? 'none'; byPack[p] = (byPack[p] ?? 0) + 1 }
  console.log(seed, 'land', m.land.length, 'sea', m.sea.length, 'capitals', m.capitalSites.length, JSON.stringify(byPack))
}
// ascii render seed 42
const m = layMap(42)
const sym: Record<string,string> = {highland:'M', lowland:'.', riverValley:'~', coastal:'c'}
const cells = new Map<string,string>()
for (const t of m.land) cells.set(`${t.q},${t.r}`, TILES[t.tile].special==='swamp'?'w':sym[TILES[t.tile].pack!])
for (const t of m.sea) cells.set(`${t.q},${t.r}`, ' ')
for (const k of m.capitalSites) cells.set(k, '@')
let qs = [...cells.keys()].map(k=>+k.split(',')[0]); let ys=[...cells.keys()].map(k=>{const [q,r]=k.split(',').map(Number);return r+q/2})
for (let y=Math.max(...ys); y>=Math.min(...ys); y-=0.5){ let line=''; for(let q=Math.min(...qs);q<=Math.max(...qs);q++){ const r=y-q/2; const c=Number.isInteger(r)?cells.get(`${q},${r}`):undefined; line+= c===undefined?(Number.isInteger(r)?'  ':'  '):(c===' '?'≈ ':c+' ') } console.log(line)}

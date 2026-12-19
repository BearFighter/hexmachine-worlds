/**
 * Flat-top axial hex grid matching the Hexton tile meshes.
 *
 * Tile GLBs have circumradius 1 with corners on the x axis (flat top). Edge i faces 30 + 60 i degrees,
 * counter-clockwise, measured in the map plane with x right and -z up the screen (the pipeline's
 * convention: source +Y becomes glTF -Z). Rotating a tile by k steps (rotation.y = k * 60 deg) moves its
 * edge i to world edge i + k.
 */

export interface Axial {
  q: number
  r: number
}

export const SQRT3 = Math.sqrt(3)

/** Neighbour offsets in edge order 0..5 (30, 90, 150, 210, 270, 330 degrees). */
export const DIRECTIONS: ReadonlyArray<Axial> = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
]

export function key(q: number, r: number): string {
  return `${q},${r}`
}

export function parseKey(k: string): Axial {
  const [q, r] = k.split(',').map(Number)
  return { q, r }
}

export function neighbor(a: Axial, dir: number): Axial {
  const d = DIRECTIONS[((dir % 6) + 6) % 6]
  return { q: a.q + d.q, r: a.r + d.r }
}

export function neighbors(a: Axial): Axial[] {
  return DIRECTIONS.map((d) => ({ q: a.q + d.q, r: a.r + d.r }))
}

export function distance(a: Axial, b: Axial): number {
  const dq = a.q - b.q
  const dr = a.r - b.r
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2
}

/** Centre of a hex in world units (circumradius 1): x right, z toward the viewer. */
export function toWorld(a: Axial): { x: number; z: number } {
  return { x: 1.5 * a.q, z: -SQRT3 * (a.r + a.q / 2) }
}

/** The hex containing a world point. */
export function fromWorld(x: number, z: number): Axial {
  const q = x / 1.5
  const r = -z / SQRT3 - q / 2
  return round(q, r)
}

function round(qf: number, rf: number): Axial {
  const sf = -qf - rf
  let q = Math.round(qf)
  let r = Math.round(rf)
  const s = Math.round(sf)
  const dq = Math.abs(q - qf)
  const dr = Math.abs(r - rf)
  const ds = Math.abs(s - sf)
  if (dq > dr && dq > ds) q = -r - s
  else if (dr > ds) r = -q - s
  return { q, r }
}

export const opposite = (dir: number): number => (dir + 3) % 6

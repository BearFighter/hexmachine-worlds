import catalogJson from './tile-catalog.json'

/** Mighty Empires edge terrains (rulebook p6). Coast carries which end of the edge is sea. */
export type EdgeKind =
  | 'Mountain'
  | 'Hill'
  | 'Plain'
  | 'Forest'
  | 'River'
  | 'Coast:a'
  | 'Coast:b'
  | 'Sea'
  | 'Swamp'

/** Mighty Empires tile packs (p4), plus open sea used only to fill water around the land. */
export type Pack = 'highland' | 'lowland' | 'riverValley' | 'coastal' | 'sea'

export type Special = 'lake' | 'swamp' | 'fork' | 'riverEnd' | null

export type SettlementKind = 'village' | 'fortress' | 'city'

export interface TileDef {
  code: string
  name: string
  /** Hexton set the tile comes from, and its tile-guide category (null when no guide lists it). */
  set: string
  category: string | null
  pack: Pack | null
  special: Special
  settlement: SettlementKind[]
  edges: EdgeKind[]
  heightMaxMm: number
  /** Per edge: ground height (mm) at 20 points along a coast edge, counter-clockwise; null for other edges. */
  coastProfile: (number[] | null)[]
  built: boolean
  /** A legendary site (PROPOSALS.md P1), placed on the map after laying. */
  legendary: boolean
}

export const TILES: Record<string, TileDef> = (catalogJson as unknown as { tiles: Record<string, TileDef> })
  .tiles

/** Edge terrain of a tile placed with rotation `rot`, facing world direction `dir`. */
export function edgeAt(tile: TileDef, rot: number, dir: number): EdgeKind {
  return tile.edges[(((dir - rot) % 6) + 6) % 6]
}

/** Coarse class used to compare edges: water features must line up, land edges may differ. */
export function edgeClass(e: EdgeKind): string {
  switch (e) {
    case 'River':
      return 'R'
    case 'Coast:a':
      return 'a'
    case 'Coast:b':
      return 'b'
    case 'Sea':
      return 'S'
    case 'Swamp':
      return 'W'
    default:
      return 'L'
  }
}

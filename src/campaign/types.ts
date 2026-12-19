// Campaign data model.
// Map and realms follow Mighty Empires (1990): the map is laid from tile packs (pp. 7-12), each player
// founds a capital on a capital tile and rolls the Tile Type chart for the realm around it (p13).
// MK4 rules decide battles. Oblivion (Agendas, scenario tree, Omen cards) is not wired in yet.
import type { Pack, Special } from '../world/catalog'

/** Tile Type chart results (p13), plus the capital city. */
export type Settlement = 'none' | 'barren' | 'village' | 'fortress' | 'city' | 'capital'

export interface Hex {
  /** Axial key "q,r". */
  id: string
  q: number
  r: number
  /** The Hexton tile laid here and its rotation in 60-degree steps. */
  tile: string
  rot: number
  /** Mighty Empires pack the tile came from: the column used on the Tile Type chart. */
  pack: Exclude<Pack, 'sea'>
  special: Special
  settlement: Settlement
  /** Tile drawn when a settlement stands here (a Hexton village/fort/city with the same water edges). */
  showTile: string
  showRot: number
  owner: string | null
  /** A capital tile (p7) that no player chose. */
  capitalSite: boolean
}

export interface SeaCell {
  q: number
  r: number
  tile: string
  rot: number
}

export interface Player {
  id: string
  name: string
  faction: string
  warChest: number
  battlesWon: number
  capitalHexId: string
}

export interface Army {
  playerId: string
  hexId: string
  points: number
  movedThisTurn: boolean
}

export type LogKind = 'system' | 'move' | 'conquest' | 'battle' | 'income' | 'reinforce'

export interface LogEntry {
  id: number
  round: number
  turn: number
  kind: LogKind
  text: string
}

export interface PendingBattle {
  hexId: string
  attackerId: string
  defenderId: string
  turnIndex: number
  round: number
}

/** 'capitals': players choose capital tiles in dice order (p13). 'play': the campaign runs. */
export type CampaignPhase = 'capitals' | 'play'

export interface Campaign {
  version: 3
  id: string
  createdAt: number
  seed: number
  rounds: number
  round: number
  /** Monotonic counter, incremented for every player turn. */
  turnIndex: number
  firstPlayerIndex: number
  activePlayerIndex: number
  phase: CampaignPhase
  /** Player indices in the order they choose capitals (p13: highest roll first). */
  capitalOrder: number[]
  /** p13 rule 6: unused capital tiles become independent cities, or stay unexplored. */
  unusedCapitals: 'unexplored' | 'independent'
  players: Player[]
  hexes: Hex[]
  sea: SeaCell[]
  armies: Army[]
  log: LogEntry[]
  nextLogId: number
  pendingBattle: PendingBattle | null
  status: 'active' | 'finished'
}

export interface SetupConfig {
  player1Name: string
  player1Faction: string
  player2Name: string
  player2Faction: string
  rounds: number
  unusedCapitals: 'unexplored' | 'independent'
  seed?: number
}

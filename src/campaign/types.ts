// Campaign data model.
// Territory follows Mighty Empires: a realm is a capital plus the tiles
// around it, and ownership follows occupation. MK4 rules decide battles.
// NOTE: Oblivion's Agendas and the physical Omen cards will be integrated later.

export type TerrainType = 'field' | 'forest' | 'hillside' | 'town' | 'keep'

export interface Hex {
  id: string
  col: number
  row: number
  terrain: TerrainType
  owner: string | null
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

export interface Campaign {
  version: 2
  id: string
  createdAt: number
  seed: number
  cols: number
  rows: number
  rounds: number
  round: number
  /** Monotonic counter, incremented for every player turn. */
  turnIndex: number
  firstPlayerIndex: number
  activePlayerIndex: number
  players: Player[]
  hexes: Hex[]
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
  seed?: number
}

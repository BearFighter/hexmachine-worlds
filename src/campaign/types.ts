// Campaign data model.
// Map and realms follow Mighty Empires (1990): the map is laid from tile packs (pp. 7-12), each player
// founds a capital on a capital tile and rolls the Tile Type chart for the realm around it (p13).
// MK4 rules decide battles. With two players the campaign is Oblivion's scenario tree, played on the
// map (campaign/oblivion.ts).
import type { Pack, Special } from '../world/catalog'
import type { IslandChainSettings } from '../world/islandgen'
import type { SiteKind } from './sites'
import type { Agenda, Mission, OblivionState } from './oblivion'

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
  /** Razed (p32): no owner, no revenue, until it recovers in a Winter (p46). The realm it was taken from. */
  razed?: { from: string | null }
  /** An island-chain map: which island the hex is on, and whether it is a neutral island (no capitals). */
  island?: { index: number; neutral: boolean }
  /** A site already built here (campaign/sites.ts), known to every player from the start. */
  site?: SiteKind
  /** An event stops this settlement's revenue until the next Winter. */
  noRevenue?: boolean
  /** Fleets and Foundries (docs/rules/FLEETS-AND-FOUNDRIES.md F5): what has been built here. */
  works?: Works
}

/**
 * Fleets and Foundries F5: the works a player builds, in the Winter's construction phase (p46). A mine pays
 * from the first round after it is built (ruling 14): `paysFrom` is that round.
 */
export interface Works {
  foundry?: boolean
  yard?: boolean
  skyport?: boolean
  mine?: { paysFrom: number }
}

export interface SeaCell {
  q: number
  r: number
  tile: string
  rot: number
}

/**
 * A campaign hex of open sea, on an island-chain map (docs/rules/ISLAND-CHAIN-MAPS.md). It can be selected
 * and held like a land hex, but it is never drawn as a tile: the one ocean sheet shows it, and the water
 * shader draws its holder's colour, frontier and selection. What a sea hex does in the campaign (naval
 * movement, fleets, Dystopian Wars battles) is UNDECIDED: open questions for Damon.
 */
export interface SeaHex {
  /** Axial key "q,r", as a land hex. */
  id: string
  q: number
  r: number
  /** The catalogue tile it stands for: AO01, open sea. Ocean feature tiles (AO02-AO09) are unapproved (PROPOSALS P4). */
  tile: string
  rot: number
  owner: string | null
}

/** A player's heraldry: flag field, charge colour and a game-icons.net icon ("author/name"). */
export interface Heraldry {
  primary: string
  secondary: string
  icon: string
}

export interface Player {
  id: string
  name: string
  faction: string
  heraldry: Heraldry
  /** Event effects on each round's revenue until the next Winter (Winter Events archetypes, p40). */
  revenueMods?: { label: string; perRound: number }[]
  /** Famine (p40, 10): no recovery roll for this realm's razed settlements this Winter. */
  famine?: boolean
  warChest: number
  battlesWon: number
  capitalHexId: string
  /** The army was destroyed and has not been raised again: who destroyed it (null: an event), and its points then. */
  fallen?: { by: string | null; points: number }
  /** Allied with this player until the next Winter, having come back after they destroyed this army (PROPOSALS.md P5). */
  allyOf?: string
  /** Fleets and Foundries F12: the Dystopian Wars navy this player fields. */
  navy?: string
  /** Fleets and Foundries F5: works built this campaign year, against the forest limit (p46). */
  buildsThisYear?: number
}

/**
 * An army on the map. In a Fleets and Foundries campaign it is a fleet (F2): `points` is its battlegroup
 * (Warmachine) and `dw` its battlefleet (Dystopian Wars); a player may have up to four, each with an `id`.
 */
export interface Army {
  playerId: string
  hexId: string
  points: number
  movedThisTurn: boolean
  /** Fleets and Foundries: the fleet's id ("p1-f2"). */
  id?: string
  /** Fleets and Foundries: the battlefleet's Dystopian Wars points. */
  dw?: number
  /** Fleets and Foundries F10: Warmachine points of mercenaries hired until the Winter (counted in `points`). */
  mercs?: number
  /** Fleets and Foundries F4: the fleet has bought this turn, which ends its move. */
  mustered?: boolean
}

export type LogKind = 'system' | 'move' | 'conquest' | 'battle' | 'income' | 'reinforce' | 'event'

/** A gazette entry: the story as the broadsheet prints it, and the plain effect underneath. */
export interface Story {
  headline: string
  story: string
  /** What changed, in plain words. */
  effect: string
  /** Rulebook citation, shown apart from the story ("Mighty Empires p40: Plague"). */
  source?: string
}

/** The record of a battle: who, where, in what weather, and what the players wrote down about it. */
export interface BattleRecord {
  name: string
  attackerId: string
  defenderId: string
  /** Unset while the battle is still to be fought. */
  winnerId?: string
  weather: WeatherKind
  /** MK4 encounter level the battle was called at. */
  level: string
  points: number
  scenario?: string
  mission?: Mission
  /** Free text from the players: who led each side, and a line of notes. No effect on anything. */
  attackerCaster?: string
  defenderCaster?: string
  notes?: string
}

export interface LogEntry {
  id: number
  round: number
  turn: number
  kind: LogKind
  /** One plain sentence; the table record and anything without a story shows this. */
  text: string
  /** Where it happened, when it happened somewhere. */
  hexId?: string
  /** The realms it concerns (player ids). */
  players?: string[]
  /** The calendar when it happened ("Year 1 · Month 5 · Summer"). */
  date?: string
  /** Set on entries the gazette prints. */
  story?: Story
  battle?: BattleRecord
  /** Conquests: who held the hex before (player id, or null). */
  from?: string | null
}

/** Who held each hex at one moment: one entry per hex in Campaign.hexes order, a player index or -1. */
export interface TimelineFrame {
  round: number
  winter: Campaign['winter']
  date: string
  owners: number[]
}

export interface PendingBattle {
  hexId: string
  attackerId: string
  defenderId: string
  turnIndex: number
  round: number
  /** The battle's name for the gazette, pre-filled from where it is fought; the players may rename it. */
  name?: string
  /** The weather on the hex when the battle was joined (campaign/weather.ts). */
  weather?: WeatherReport
  /** On a legendary site in the open war: the Oblivion scenario rolled for it. */
  scenario?: string
  /** An Oblivion campaign (two players): the scenario of the tree this battle is. */
  mission?: Mission
  /** Fleets and Foundries: the two fleets, and which game is fought (F7). */
  attackerArmyId?: string
  defenderArmyId?: string
  /**
   * 'naval': a Dystopian Wars battle at sea. 'land': a Warmachine battle. 'sea' then 'shore': an attack
   * from the sea on a coastal tile, the water first (F7).
   */
  stage?: 'naval' | 'land' | 'sea' | 'shore'
  /** The hex the attacker came from (it goes back there if beaten). */
  fromHexId?: string
  /**
   * F9: one fleet is half as strong again as the other. The weaker defender has still to choose
   * (`choosing`); once fought, the stronger side fields at most `cap` points of the game played.
   */
  underdog?: { playerId: string; choosing: boolean; cap?: number }
}

/** 'capitals': players choose capital tiles in dice order (p13). 'play': the campaign runs. */
export type CampaignPhase = 'capitals' | 'play'

export interface Campaign {
  version: 4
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
  /** An island-chain map: its campaign sea hexes (left out on every other map). */
  waters?: SeaHex[]
  armies: Army[]
  log: LogEntry[]
  nextLogId: number
  /** Who held what at the start of each round and winter step, oldest first (for the replay). */
  timeline: TimelineFrame[]
  pendingBattle: PendingBattle | null
  /** An Oblivion campaign: a claim declared on a tile, waiting for those whose land touches it to contest it or let it go. */
  pendingClaim?: { hexId: string; claimantId: string; challengers: string[] } | null
  /**
   * Mighty Empires p16/p35: six monthly campaign turns from the spring to the autumn equinox, then the
   * Winter season, when play ceases. Null while a campaign season runs; otherwise the winter's step
   * (the Autumn Equinox phase, then the winter itself until the Spring Equinox).
   */
  winter: null | 'autumn' | 'winter'
  status: 'active' | 'finished'
  /** Two players: the Oblivion campaign played on this map (campaign/oblivion.ts). */
  oblivion?: OblivionState
  /** A Fleets and Foundries campaign (docs/rules/FLEETS-AND-FOUNDRIES.md), on an island-chain map. */
  economy?: 'fleets'
}

export type WeatherKind = 'clear' | 'rain' | 'storm' | 'snow' | 'blizzard'

export interface WeatherReport {
  kind: WeatherKind
  /** 0..1 */
  intensity: number
}

export interface SetupConfig {
  /** 2-20 players. */
  players: { name: string; faction: string; heraldry: Heraldry; agenda?: Agenda; navy?: string }[]
  rounds: number
  unusedCapitals: 'unexplored' | 'independent'
  seed?: number
  /**
   * Two players choose between an Oblivion campaign and the open war (Damon, 2026-12-19: "open war mode
   * should be an option at 2 players as well"). More players always play the open war. Left out: Oblivion
   * where the player count allows it.
   */
  mode?: 'oblivion' | 'open' | 'islands' | 'fleets'
  /**
   * PROTOTYPE, mode 'islands': an island-chain map (docs/rules/ISLAND-CHAIN-MAPS.md). Every number is the
   * players' to give; none is decided. Land play runs the open war unchanged until Damon rules on the mode.
   */
  islandChain?: IslandChainSettings
}

import type { Hex, Settlement } from './types'
import { TILES } from '../world/catalog'

type LandPack = Hex['pack']

export interface PackDef {
  label: string
  /** Mighty Empires p4-5 description of the pack. */
  description: string
  /** Mighty Empires p52 Terrain Table column used to set up a tabletop battle on this tile. */
  terrainTableColumn: string
}

/** Mighty Empires tile packs (p4-5). */
export const PACKS: Record<LandPack, PackDef> = {
  lowland: {
    label: 'Lowland',
    description: 'Open plains, forests and low hills.',
    terrainTableColumn: 'Lowland',
  },
  highland: {
    label: 'Highland',
    description: 'Hills and mountains, with areas of plain or forest.',
    terrainTableColumn: 'Highland',
  },
  riverValley: {
    label: 'River Valley',
    description: 'A stretch of river running from one edge to another.',
    terrainTableColumn: 'River',
  },
  coastal: {
    label: 'Coastal',
    description: 'A stretch of coast.',
    terrainTableColumn: 'Coastal',
  },
}

export interface SettlementDef {
  label: string
  /** Revenue value in crowns (Mighty Empires p42). */
  revenue: number
  description: string
}

/** Tile Type chart results (p13) and their revenue values (p42). */
export const SETTLEMENTS: Record<Settlement, SettlementDef> = {
  none: { label: 'Unclaimed', revenue: 0, description: 'Unexplored by any realm.' },
  barren: { label: 'Barren', revenue: 0, description: 'Windswept, infertile, sparsely inhabited if at all (p13).' },
  village: {
    label: 'Village',
    revenue: 1,
    description: 'Fertile, productive land: villages, farms and small market towns (p13).',
  },
  fortress: {
    label: 'Fortress',
    revenue: 1,
    description: 'A great castle built to defend the realm, with villages and farms around it (p13).',
  },
  city: { label: 'City', revenue: 2, description: 'A city with outlying villages and communities (p13).' },
  capital: { label: 'Capital City', revenue: 4, description: 'The very heart of the realm (p13).' },
}

/** 2D6 Tile Type chart (p13): index = roll - 2. */
export const TILE_TYPE_CHART: Record<LandPack, Array<Exclude<Settlement, 'none' | 'capital'>>> = {
  lowland: ['barren', 'barren', 'barren', 'barren', 'village', 'village', 'village', 'fortress', 'fortress', 'city', 'city'],
  highland: ['barren', 'barren', 'barren', 'barren', 'barren', 'barren', 'village', 'village', 'fortress', 'fortress', 'city'],
  riverValley: ['barren', 'barren', 'barren', 'village', 'village', 'village', 'village', 'fortress', 'city', 'city', 'city'],
  coastal: ['barren', 'barren', 'barren', 'barren', 'barren', 'village', 'village', 'village', 'fortress', 'city', 'city'],
}

/** Oblivion: Stygian Prophecies scenarios (pp94-111), as printed. */
export const OBLIVION_SCENARIOS = [
  'Doomed Patrol (p94)', 'Rising Tensions (p95)', 'Border War (p96)', 'A War for Peace (p97)',
  'Fueling the Fire (p98)', 'Seeds of Hope (p99)', 'The Sanguine Trail (p100)', 'Reckless Assault (p101)',
  'Burial at Sea (p102)', 'Toward the Light (p104)', 'Left Behind (p105)', 'Dark Days (p106)',
  'The End is Nigh (p107)', 'Clouded Visions (p108)', 'The Last Ride (p109)', 'Gateway to Oblivion (pp110-111)',
]

/** `plain`: an Oblivion campaign, where the tree's scenarios have their own tiles and this is not one of them. */
export function battlefieldText(hex: Hex, scenario?: string, plain = false): string {
  const site = TILES[hex.tile]
  // PROPOSALS.md P1; Damon: "branching narrative path for 2 players, more and it's random"
  if (site?.legendary && !plain)
    return scenario
      ? `${site.name}, a legendary site: fight the Oblivion scenario ${scenario}, rolled at random.`
      : `${site.name}, a legendary site: fight the next scenario on Oblivion's scenario tree (p88).`
  return `Roll the battlefield on the Mighty Empires Terrain Table (p52), ${PACKS[hex.pack].terrainTableColumn} column.`
}

// Ink colors, warm enough to sit on parchment.
// The first four are the original inks; the rest are from Kelly's 22 colours of maximum contrast,
// leaving out orange (independent settlements, Mighty Empires p13), white and black.
export const PLAYER_COLORS = [
  '#8a2c1e', '#23585e', '#5a652c', '#573a68',
  '#f3c300', '#875692', '#a1cAf1', '#be0032',
  '#c2b280', '#008856', '#e68fac', '#0067a5',
  '#f99379', '#604e97', '#b3446c', '#dcd300',
  '#8db600', '#654522', '#848482', '#2b3d26',
]

// Extend as MK4 releases continue.
export const FACTIONS = [
  'Cygnar',
  'Khador',
  'Protectorate of Menoth',
  'Retribution of Scyrah',
  'Cryx',
  'Circle Orboros',
  'Legion of Everblight',
  'Skorne',
  'Trollbloods',
  'Convergence of Cyriss',
  'Crucible Guard',
  'Grymkin',
  'Infernals',
  'Dusk House Kallyss',
  'Orgoth Sea Raiders',
  'Khymaera',
  'Mercenaries',
  'Minions',
] as const

export interface EncounterLevel {
  name: string
  points: number
  note: string
}

export const ENCOUNTER_LEVELS: EncounterLevel[] = [
  { name: 'Recon', points: 30, note: 'No battle engines, colossals or gargantuans.' },
  { name: 'Skirmish', points: 50, note: 'No battle engines, colossals or gargantuans.' },
  { name: 'Pitched Battle', points: 75, note: '' },
  { name: 'Grand Melee', points: 100, note: '' },
]

/** Nearest MK4 encounter level for an army of the given size. */
export function encounterForPoints(points: number): EncounterLevel {
  if (points < 40) return ENCOUNTER_LEVELS[0]
  if (points < 62.5) return ENCOUNTER_LEVELS[1]
  if (points < 87.5) return ENCOUNTER_LEVELS[2]
  return ENCOUNTER_LEVELS[3]
}

// ---- Heraldry (looks only). Icons are from game-icons.net (CC BY 3.0, see public/game-icons/LICENSE.txt).
/** Icons offered first, and handed out as defaults so no two new players share one. */
export const DEFAULT_ICONS = [
  'lorc/crossed-swords', 'delapouite/bear-head', 'lorc/eagle-emblem', 'lorc/dragon-head',
  'lorc/wolf-head', 'lorc/lion', 'delapouite/fleur-de-lys', 'lorc/stag-head',
  'lorc/anvil', 'lorc/sun', 'lorc/crown', 'delapouite/horse-head',
  'lorc/trident', 'lorc/rose', 'lorc/skull-crossed-bones', 'lorc/tree-branch',
  'lorc/hammer-drop', 'delapouite/tower-flag', 'lorc/castle', 'lorc/crenulated-shield',
]

/** A charge colour that reads on the given field: parchment on dark fields, near-black on light ones. */
export function contrastColor(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? '#1c1711' : '#f4ead2'
}

/** A realm's colour as text or a border on parchment: pale colours fall back to dark ink so they stay readable. */
export function inkFor(hex: string): string {
  return contrastColor(hex) === '#1c1711' ? '#3a342d' : hex
}

export function defaultHeraldry(i: number): import('./types').Heraldry {
  const primary = PLAYER_COLORS[i % PLAYER_COLORS.length]
  return { primary, secondary: contrastColor(primary), icon: DEFAULT_ICONS[i % DEFAULT_ICONS.length] }
}

// ---- Weather in battle
/**
 * What each kind of weather does to an MK4 battle fought in it. null = NOT YET DECIDED (Damon to rule):
 * the dialog then says no rule exists. All five ruled by Damon, 2026-12-19.
 */
export const WEATHER_BATTLE_EFFECTS: Record<import('./types').WeatherKind, string | null> = {
  clear: 'No effect.',
  rain:
    'Rain: at the beginning of each round, during the Maintenance Phase, in the resolve triggers step, roll a ' +
    'D6. 1-3: LOS is 24". 4-6: no effect.',
  storm:
    'Thunderstorm: at the beginning of each round, during the Maintenance Phase, in the resolve triggers ' +
    'step, roll a D6. 1: LOS is 24" and each player selects a warjack of their own to suffer ' +
    'Disruption for one round. 2-3: LOS is 24". 4-6: no effect.',
  snow: 'Snow: no effect (scenery only).',
  blizzard:
    'Blizzard: at the beginning of each round, during the Maintenance Phase, in the resolve triggers step, ' +
    'roll a D6. 1-2: ranged attacks fire at -1 and LOS is 12". 3-4: LOS is 24". 5-6: light snow, no effect.',
}

export const WEATHER_NAMES: Record<import('./types').WeatherKind, string> = {
  clear: 'Clear',
  rain: 'Rain',
  storm: 'Thunderstorm',
  snow: 'Snow',
  blizzard: 'Blizzard',
}

/**
 * The same rulings as WEATHER_BATTLE_EFFECTS, laid out as the D6 table they are, for the battle orders'
 * roll aid. Each row: the D6 faces it covers and Damon's words for the result. Nothing here is new.
 */
export const WEATHER_ROLLS: Partial<Record<import('./types').WeatherKind, { on: number[]; result: string }[]>> = {
  rain: [
    { on: [1, 2, 3], result: 'LOS is 24".' },
    { on: [4, 5, 6], result: 'No effect.' },
  ],
  storm: [
    { on: [1], result: 'LOS is 24" and each player selects a warjack of their own to suffer Disruption for one round.' },
    { on: [2, 3], result: 'LOS is 24".' },
    { on: [4, 5, 6], result: 'No effect.' },
  ],
  blizzard: [
    { on: [1, 2], result: 'Ranged attacks fire at -1 and LOS is 12".' },
    { on: [3, 4], result: 'LOS is 24".' },
    { on: [5, 6], result: 'Light snow, no effect.' },
  ],
}

/**
 * Starting colours for a faction when it is picked in setup (looks only; players can change them).
 * Approximations of the studio paint schemes from docs/CRITIQUE.md 1.7, for Damon to correct.
 */
export const FACTION_HERALDRY: Record<string, { primary: string; secondary: string; icon: string }> = {
  Cygnar: { primary: '#1f4e9c', secondary: '#e0b93a', icon: 'delapouite/griffin-symbol' },
  Khador: { primary: '#a3161a', secondary: '#d8c06a', icon: 'lorc/anvil' },
  'Protectorate of Menoth': { primary: '#e6dcc0', secondary: '#7d1a2a', icon: 'lorc/barbed-sun' },
  Cryx: { primary: '#1c241a', secondary: '#8fd13a', icon: 'lorc/broken-skull' },
  'Retribution of Scyrah': { primary: '#dfe5e3', secondary: '#2f8f86', icon: 'lorc/sun' },
  'Circle Orboros': { primary: '#3d5a2a', secondary: '#b98a4a', icon: 'lorc/stag-head' },
  'Legion of Everblight': { primary: '#aac3d6', secondary: '#4a2f5a', icon: 'lorc/dragon-head' },
  Skorne: { primary: '#8a1f1a', secondary: '#c9a23a', icon: 'lorc/crossed-swords' },
  Trollbloods: { primary: '#3f6f8f', secondary: '#c9b48a', icon: 'lorc/hammer-drop' },
  'Convergence of Cyriss': { primary: '#8a6a2f', secondary: '#d9dde2', icon: 'lorc/gears' },
  'Crucible Guard': { primary: '#c79a1e', secondary: '#2a2a2e', icon: 'lorc/fizzing-flask' },
  Grymkin: { primary: '#5a2f6b', secondary: '#e58a2b', icon: 'lorc/evil-moon' },
  Infernals: { primary: '#1a1418', secondary: '#b0527f', icon: 'lorc/horned-skull' },
  'Dusk House Kallyss': { primary: '#3a2f5c', secondary: '#c9ccd6', icon: 'lorc/moon' },
  'Orgoth Sea Raiders': { primary: '#5c1616', secondary: '#b07a3a', icon: 'lorc/trident' },
  Mercenaries: { primary: '#5c4a36', secondary: '#c9c2b0', icon: 'lorc/crown-coin' },
  Minions: { primary: '#4f5a3a', secondary: '#c9c2b0', icon: 'lorc/animal-skull' },
}

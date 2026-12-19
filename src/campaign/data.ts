import type { TerrainType } from './types'

export interface TerrainDef {
  type: TerrainType
  label: string
  /** Paper-map wash color for this terrain. */
  color: string
  /** War Chest income per round while controlled. */
  income: number
  description: string
  /** Suggested MK4 battlefield setup for a battle fought on this hex. */
  battlefield: string
}

export const TERRAIN: Record<TerrainType, TerrainDef> = {
  field: {
    type: 'field',
    label: 'Field',
    color: '#c9b784',
    income: 1,
    description: 'Open farmland.',
    battlefield:
      'Open farmland: mostly open terrain. Scatter Tall Grass, one patch of Rough Terrain and a Shallow Water feature.',
  },
  forest: {
    type: 'forest',
    label: 'Forest',
    color: '#93a478',
    income: 1,
    description: 'Dense woodland.',
    battlefield:
      'Dense woodland: several Forests cover the battlefield. Forests grant concealment and can block line of sight.',
  },
  hillside: {
    type: 'hillside',
    label: 'Hillside',
    color: '#bfa67f',
    income: 1,
    description: 'Broken high ground.',
    battlefield:
      'Broken high ground: place two or three Hills. Watch elevation for line of sight and charges.',
  },
  town: {
    type: 'town',
    label: 'Town',
    color: '#c9ac85',
    income: 2,
    description: 'A bustling settlement.',
    battlefield:
      'Built-up ground: several Buildings plus Rubble and Obstacles such as walls and fences.',
  },
  keep: {
    type: 'keep',
    label: 'Keep',
    color: '#a3a7a3',
    income: 2,
    description: 'A fortified stronghold.',
    battlefield:
      'Fortified stronghold: a large Building or fortification as the centerpiece, with Obstructions and Trenches around it. The defender holds the keep.',
  },
}

// Ink colors, warm enough to sit on parchment.
export const PLAYER_COLORS = ['#8a2c1e', '#23585e', '#5a652c', '#573a68']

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

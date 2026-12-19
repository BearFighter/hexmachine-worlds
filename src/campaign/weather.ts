/**
 * Calendar and weather.
 *
 * Calendar: Mighty Empires p16. A campaign season runs from the spring to the autumn equinox in six
 * monthly campaign turns; then comes the Winter (p35), when play ceases. Here months 1-3 run from the
 * spring equinox to midsummer and months 4-6 from midsummer to the autumn equinox; the Winter step
 * shows the Autumn Equinox phase first, then the winter itself.
 *
 * Weather: a simulation of passing weather systems, Claude's own (Damon asked for one, 2026-12-19; the
 * numbers below are not from any rulebook). Each campaign turn, fronts are drawn from the campaign seed
 * and the turn: more of them in the wet seasons, drifting with a westerly wind. A hex under a front gets
 * rain, or snow where it is cold enough; the heaviest falls are thunderstorms and blizzards. The same
 * campaign turn always gives the same weather, so every player sees the same sky and a battle records the
 * weather it was fought in. What weather does to a battle is not decided (data.ts WEATHER_BATTLE_EFFECTS).
 */
import { toWorld } from '../world/hexgrid'
import { mulberry32 } from './rng'
import type { Campaign, Hex, WeatherKind, WeatherReport } from './types'

/** p16: the campaign season is six turns of one month. */
export const MONTHS_PER_SEASON = 6

export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

export interface Calendar {
  year: number
  /** 1-6 during a campaign season; null in the Winter. */
  month: number | null
  season: Season
  /** 0 at the spring equinox, 0.25 midsummer, 0.5 autumn equinox, 0.75 midwinter. */
  phase: number
  /** Counts every campaign turn and winter step; the weather is drawn per step. */
  step: number
  label: string
}

export function calendarOf(c: Pick<Campaign, 'round' | 'winter'>): Calendar {
  if (c.winter) {
    // the round counter has already moved on to the first month of the next year
    const year = Math.max(1, Math.floor((c.round - 1) / MONTHS_PER_SEASON))
    const autumn = c.winter === 'autumn'
    return {
      year,
      month: null,
      season: autumn ? 'autumn' : 'winter',
      phase: autumn ? 0.58 : 0.8,
      step: (year - 1) * 8 + (autumn ? 6 : 7),
      label: `Year ${year} · ${autumn ? 'Autumn Equinox' : 'Winter'}`,
    }
  }
  const year = Math.floor((c.round - 1) / MONTHS_PER_SEASON) + 1
  const month = ((c.round - 1) % MONTHS_PER_SEASON) + 1
  return {
    year,
    month,
    season: month <= 3 ? 'spring' : 'summer',
    phase: (month - 0.5) / 12,
    step: (year - 1) * 8 + (month - 1),
    label: `Year ${year} · Month ${month} · ${month <= 3 ? 'Spring' : 'Summer'}`,
  }
}

/** How far the season moves temperatures (0 frozen .. 1 hot scale), warmest a month after midsummer. */
export function seasonalAnomaly(phase: number): number {
  return 0.3 * Math.sin(2 * Math.PI * (phase - 0.08))
}

/** Weight of each season's look at this point of the year (0..1, smooth over the turn of the seasons). */
export function seasonWeights(phase: number): Record<Season, number> {
  const bump = (centre: number) => {
    const d = Math.min(Math.abs(phase - centre), 1 - Math.abs(phase - centre))
    return Math.exp(-(d * d) / (2 * 0.085 * 0.085))
  }
  const w = { spring: bump(0.1), summer: bump(0.36), autumn: bump(0.6), winter: bump(0.82) }
  const sum = w.spring + w.summer + w.autumn + w.winter
  return { spring: w.spring / sum, summer: w.summer / sum, autumn: w.autumn / sum, winter: w.winter / sum }
}

export interface Front {
  x: number
  z: number
  /** half-length along the wind and half-width across it, world units */
  rx: number
  rz: number
  angle: number
  intensity: number
}

export interface HexWeather extends WeatherReport {
  /** 0..1 cloud cover */
  cloud: number
  /** 0..1 fresh snow lying on the ground */
  snowCover: number
}

const WETNESS: Record<Season, number> = { spring: 1.0, summer: 0.6, autumn: 1.25, winter: 1.1 }

interface Cell {
  q: number
  r: number
}

function extent(cells: Cell[]) {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const h of cells) {
    const w = toWorld(h)
    minX = Math.min(minX, w.x)
    maxX = Math.max(maxX, w.x)
    minZ = Math.min(minZ, w.z)
    maxZ = Math.max(maxZ, w.z)
  }
  return { minX, maxX, minZ, maxZ }
}

/** The weather systems over the map during one campaign turn or winter step. */
export function frontsAt(c: Pick<Campaign, 'seed' | 'hexes' | 'sea'>, cal: Calendar): Front[] {
  const cells: Cell[] = [...c.hexes, ...c.sea]
  if (!cells.length) return []
  const e = extent(cells)
  const rand = mulberry32((c.seed ^ Math.imul(cal.step + 1, 0x9e3779b1)) >>> 0)
  const count = Math.max(2, Math.round((c.hexes.length / 16) * WETNESS[cal.season] * (0.7 + 0.6 * rand())))
  const fronts: Front[] = []
  for (let i = 0; i < count; i++) {
    const rx = 2.2 + 3.4 * rand()
    fronts.push({
      x: e.minX - 1 + (e.maxX - e.minX + 2) * rand(),
      z: e.minZ - 1 + (e.maxZ - e.minZ + 2) * rand(),
      rx,
      rz: rx * (0.45 + 0.3 * rand()),
      // westerlies, give or take
      angle: (rand() - 0.5) * 0.9,
      intensity: 0.3 + 0.7 * rand() * rand() + 0.2 * rand(),
    })
  }
  return fronts
}

/** Map-wide frame for temperature: the south and north edge of the land. */
function northFrame(hexes: Cell[]): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const h of hexes) {
    const n = -toWorld(h).z
    lo = Math.min(lo, n)
    hi = Math.max(hi, n)
  }
  return [lo - 1, hi + 1]
}

/**
 * Coarse temperature of a hex, on the terrain shader's scale (terrainMaterial.ts): colder toward the
 * north edge and on the highlands, shifted by the season.
 */
export function hexTemperature(h: Cell & { pack?: Hex['pack'] }, frame: [number, number], cal: Calendar): number {
  const north = Math.min(1, Math.max(0, (-toWorld(h).z - frame[0]) / Math.max(frame[1] - frame[0], 1)))
  return 0.95 - 0.8 * north - (h.pack === 'highland' ? 0.15 : 0) + seasonalAnomaly(cal.phase)
}

/** Snow instead of rain below this temperature. */
const SNOW_BELOW = 0.32
/** Precipitation needs at least this much of a front overhead. */
const FALL_FROM = 0.18
/** The heaviest falls are storms and blizzards. */
const HEAVY_FROM = 0.72

/** The weather on every land and sea cell, keyed "q,r". */
export function weatherMap(c: Pick<Campaign, 'seed' | 'hexes' | 'sea' | 'round' | 'winter'>): Map<string, HexWeather> {
  const cal = calendarOf(c)
  const fronts = frontsAt(c, cal)
  const frame = northFrame(c.hexes)
  const out = new Map<string, HexWeather>()
  const cells: (Cell & { pack?: Hex['pack'] })[] = [...c.hexes, ...c.sea]
  for (const h of cells) {
    const w = toWorld(h)
    let fall = 0
    let cloud = 0
    for (const f of fronts) {
      const dx = w.x - f.x
      const dz = w.z - f.z
      const ca = Math.cos(f.angle)
      const sa = Math.sin(f.angle)
      const u = (dx * ca + dz * sa) / f.rx
      const v = (-dx * sa + dz * ca) / f.rz
      const d2 = u * u + v * v
      fall = Math.max(fall, f.intensity * Math.max(0, 1 - d2))
      cloud = Math.max(cloud, Math.min(1, f.intensity * 1.4) * Math.max(0, 1 - d2 / 1.8))
    }
    const temp = hexTemperature(h, frame, cal)
    let kind: WeatherKind = 'clear'
    if (fall >= FALL_FROM) {
      const heavy = fall >= HEAVY_FROM
      kind = temp < SNOW_BELOW ? (heavy ? 'blizzard' : 'snow') : heavy ? 'storm' : 'rain'
    }
    const snowing = kind === 'snow' || kind === 'blizzard'
    out.set(`${h.q},${h.r}`, {
      kind,
      intensity: kind === 'clear' ? 0 : Math.min(1, fall),
      cloud,
      snowCover: snowing ? Math.min(1, 0.35 + fall * 1.2) : 0,
    })
  }
  return out
}

/** The weather on one hex now, as recorded on a battle. */
export function weatherOnHex(c: Campaign, hexId: string): WeatherReport {
  const w = weatherMap(c).get(hexId)
  return w ? { kind: w.kind, intensity: Math.round(w.intensity * 100) / 100 } : { kind: 'clear', intensity: 0 }
}

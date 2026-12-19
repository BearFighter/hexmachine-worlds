/** What the table remembers between visits about how it is shown (not part of any campaign). */
export interface TablePrefs {
  /** Names lettered on the map. */
  labels: boolean
  /** The cloud banks of the weather fronts. Rain, snow and their effect on battles are unaffected. */
  clouds: boolean
}

const KEY = 'hexmachine-table-v1'
const DEFAULTS: TablePrefs = { labels: true, clouds: true }

export function loadTablePrefs(): TablePrefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<TablePrefs>) }
  } catch {
    return DEFAULTS
  }
}

export function saveTablePrefs(p: TablePrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // storage unavailable: the switches still work for this visit
  }
}


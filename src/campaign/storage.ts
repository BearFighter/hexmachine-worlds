import { defaultHeraldry } from './data'
import type { Campaign } from './types'

const KEY = 'hexmachine-campaign-v3'

export function loadCampaign(): Campaign | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Campaign
    const version = (parsed as { version?: number } | null)?.version
    if (!parsed || (version !== 3 && version !== 4) || !Array.isArray(parsed.hexes)) return null
    // version 3 had no timeline; its log entries keep their text only
    parsed.version = 4
    parsed.timeline ??= []
    // campaigns saved before heraldry and the calendar existed
    parsed.players.forEach((p, i) => {
      p.heraldry ??= defaultHeraldry(i)
    })
    parsed.winter ??= null
    // Oblivion campaigns saved before each pair of opponents had its own neutral zone: one shared set of
    // prologue tiles
    const o = parsed.oblivion as (Campaign['oblivion'] & { zones?: unknown }) | undefined
    if (o && !o.zones) {
      const hexes = ['doomed-patrol', 'rising-tensions', 'border-war'].map((id) => o.sites[id])
      const ids = parsed.players.map((p) => p.id)
      const g = ids.filter((id) => o.players[id].agenda === 'guardian')
      const k = ids.filter((id) => o.players[id].agenda === 'corruptor')
      const pairs: [string, string][] =
        g.length === 1 ? k.map((c) => [g[0], c]) : k.length === 1 ? g.map((x) => [x, k[0]]) : [[g[0], k[0]], [g[1], k[1]]]
      o.zones = pairs.map((players) => ({ players, hexes }))
      for (const id of ['doomed-patrol', 'rising-tensions', 'border-war']) delete o.sites[id]
    }
    return parsed
  } catch {
    return null
  }
}

export function saveCampaign(campaign: Campaign): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(campaign))
  } catch {
    // Storage may be unavailable (private mode, quota); the campaign keeps
    // running in memory.
  }
}

export function clearCampaign(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Ignore.
  }
}

const HELP_KEY = 'hexmachine-seen-help'

export function hasSeenHelp(): boolean {
  try {
    return localStorage.getItem(HELP_KEY) === '1'
  } catch {
    return true
  }
}

export function markHelpSeen(): void {
  try {
    localStorage.setItem(HELP_KEY, '1')
  } catch {
    // Ignore.
  }
}

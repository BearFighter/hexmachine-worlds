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

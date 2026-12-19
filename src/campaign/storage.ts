import { defaultHeraldry } from './data'
import type { Campaign } from './types'

const KEY = 'hexmachine-campaign-v3'

export function loadCampaign(): Campaign | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Campaign
    if (!parsed || parsed.version !== 3 || !Array.isArray(parsed.hexes)) return null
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

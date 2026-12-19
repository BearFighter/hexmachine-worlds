import { useSyncExternalStore } from 'react'
import { audio, type AudioChannelOrMaster, type AudioSettings } from './bus'

export interface AudioSettingsApi {
  /** `settings.music.volume`, `settings.effects.muted`, ... for master, ambience, effects, music. */
  settings: AudioSettings
  setVolume: (channel: AudioChannelOrMaster, volume: number) => void
  setMuted: (channel: AudioChannelOrMaster, muted: boolean) => void
  toggleMuted: (channel: AudioChannelOrMaster) => void
}

const setVolume = (channel: AudioChannelOrMaster, volume: number): void => audio.setVolume(channel, volume)
const setMuted = (channel: AudioChannelOrMaster, muted: boolean): void => audio.setMuted(channel, muted)
const toggleMuted = (channel: AudioChannelOrMaster): void => audio.toggleMuted(channel)

/** Live volume and mute settings for the sound controls. Setters are stable references. */
export function useAudioSettings(): AudioSettingsApi {
  const settings = useSyncExternalStore(audio.subscribe, audio.getSettings, audio.getSettings)
  return { settings, setVolume, setMuted, toggleMuted }
}

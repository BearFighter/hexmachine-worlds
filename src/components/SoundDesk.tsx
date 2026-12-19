import { useAudioSettings } from '../audio'
import type { AudioChannelOrMaster } from '../audio'

const CHANNELS: Array<{ id: AudioChannelOrMaster; label: string }> = [
  { id: 'master', label: 'All' },
  { id: 'music', label: 'Music' },
  { id: 'ambience', label: 'Ambience' },
  { id: 'effects', label: 'Effects' },
]

/** The sound desk in the table's drawer: a slider and a mute for each channel (Damon's ruling). */
export default function SoundDesk() {
  const { settings, setVolume, toggleMuted } = useAudioSettings()
  return (
    <div className="desk">
      {CHANNELS.map(({ id, label }) => {
        const ch = settings[id]
        return (
          <div className="desk-row" key={id}>
            <label htmlFor={`vol-${id}`}>{label}</label>
            <input
              id={`vol-${id}`}
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={ch.volume}
              onChange={(e) => setVolume(id, Number(e.target.value))}
              style={{ opacity: ch.muted ? 0.4 : 1 }}
            />
            <button type="button" className={`btn desk-mute${ch.muted ? ' btn-danger' : ''}`} aria-pressed={ch.muted} onClick={() => toggleMuted(id)}>
              {ch.muted ? 'Muted' : 'Mute'}
            </button>
          </div>
        )
      })}
    </div>
  )
}

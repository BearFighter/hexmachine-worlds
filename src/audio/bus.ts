/**
 * The sound system: one AudioContext, a master gain and three channels (ambience, effects,
 * music), each with its own volume and mute. Plain Web Audio API, following MDN:
 *
 * - Autoplay policy (Web Audio API best practices): the context is created inside a user
 *   gesture, and resumed if `state === 'suspended'`. Call `audio.unlock()` from a
 *   pointerdown/keydown handler (or use `audio.attachUnlock()`).
 * - Short sounds are fetched and decoded with `decodeAudioData` and played through
 *   AudioBufferSourceNodes (one new node per play: a source node plays once).
 * - Full-length music is streamed through an HTMLAudioElement routed into the graph with
 *   `createMediaElementSource`.
 * - Fades use AudioParam scheduling: `setTargetAtTime` with a time constant of one third
 *   of the fade length (about 95% of the way there in that time), as MDN describes.
 *
 * Everything may be called before unlock: settings, the ambience state and the music mood
 * are remembered and applied once the context exists. One-shot effects requested before
 * unlock are dropped (a queue of stale clicks and thunder would all fire at once).
 * A file that fails to load logs one console warning and is skipped; nothing throws.
 */
import {
  AMBIENCE,
  EFFECTS,
  MUSIC,
  SEASON_BED,
  WEATHER_MIX,
  audioUrl,
  type AmbienceId,
  type AmbienceState,
  type EffectId,
  type MusicMood,
  type MusicTrackDef,
} from './manifest'

export type AudioChannel = 'ambience' | 'effects' | 'music'
export type AudioChannelOrMaster = AudioChannel | 'master'

export interface ChannelSettings {
  /** 0..1 */
  volume: number
  muted: boolean
}

export type AudioSettings = Readonly<Record<AudioChannelOrMaster, Readonly<ChannelSettings>>>

export interface PlayOptions {
  /** Multiplies the effect's own gain. Default 1. */
  volume?: number
  /** Start this many milliseconds from now. */
  delayMs?: number
  /** Playback rate (also shifts pitch). Default 1. */
  rate?: number
}

export const AUDIO_STORAGE_KEY = 'hexmachine-audio-v1'

const CHANNELS: readonly AudioChannelOrMaster[] = ['master', 'ambience', 'effects', 'music']

const DEFAULT_SETTINGS: AudioSettings = {
  master: { volume: 0.8, muted: false },
  ambience: { volume: 0.6, muted: false },
  effects: { volume: 0.8, muted: false },
  music: { volume: 0.5, muted: false },
}

/** Ambience cross-fade length, seconds. */
const AMBIENCE_FADE = 2
/** Music cross-fade length (mood changes and between tracks), seconds. */
const MUSIC_FADE = 3
/** Volume and mute changes glide over this time constant so they do not click. */
const SETTING_GLIDE = 0.03

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

function loadSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<Record<AudioChannelOrMaster, Partial<ChannelSettings>>>
    const out = {} as Record<AudioChannelOrMaster, ChannelSettings>
    for (const ch of CHANNELS) {
      const p = parsed?.[ch]
      out[ch] = {
        volume: typeof p?.volume === 'number' ? clamp01(p.volume) : DEFAULT_SETTINGS[ch].volume,
        muted: typeof p?.muted === 'boolean' ? p.muted : DEFAULT_SETTINGS[ch].muted,
      }
    }
    return out
  } catch {
    return DEFAULT_SETTINGS
  }
}

function shuffled<T>(items: readonly T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

interface AmbienceLayer {
  gain: GainNode
  source: AudioBufferSourceNode | null
  /** A fetch/decode for this layer is in flight. */
  loading: boolean
  /** Bumped whenever the layer is started or stopped, so stale loads and timers do nothing. */
  token: number
  stopTimer: ReturnType<typeof setTimeout> | null
}

interface MusicDeck {
  el: HTMLAudioElement
  gain: GainNode
  track: MusicTrackDef | null
  stopTimer: ReturnType<typeof setTimeout> | null
}

class AudioBus {
  private settings: AudioSettings = loadSettings()
  private listeners = new Set<() => void>()

  private ctx: AudioContext | null = null
  private gains: Record<AudioChannelOrMaster, GainNode> | null = null

  private warned = new Set<string>()
  private buffers = new Map<string, Promise<AudioBuffer | null>>()

  private ambienceState: AmbienceState | null = null
  private layers = new Map<AmbienceId, AmbienceLayer>()

  private mood: MusicMood | 'none' = 'none'
  private decks: [MusicDeck, MusicDeck] | null = null
  private liveDeck = 0
  private queue: MusicTrackDef[] = []
  private lastTrack: MusicTrackDef | null = null
  private musicFailures = 0
  /** A play() the browser refused; tried again on the next unlock(). */
  private musicBlocked = false

  // ------------------------------------------------------------ settings

  getSettings = (): AudioSettings => this.settings

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  setVolume(channel: AudioChannelOrMaster, volume: number): void {
    const v = clamp01(volume)
    if (this.settings[channel].volume === v) return
    this.updateSettings(channel, { ...this.settings[channel], volume: v })
  }

  setMuted(channel: AudioChannelOrMaster, muted: boolean): void {
    if (this.settings[channel].muted === muted) return
    this.updateSettings(channel, { ...this.settings[channel], muted })
  }

  toggleMuted(channel: AudioChannelOrMaster): void {
    this.setMuted(channel, !this.settings[channel].muted)
  }

  private updateSettings(channel: AudioChannelOrMaster, next: ChannelSettings): void {
    this.settings = { ...this.settings, [channel]: next }
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings))
    } catch {
      // storage unavailable (private mode, quota): the setting still applies for this visit
    }
    this.applyChannelGain(channel, SETTING_GLIDE)
    for (const l of this.listeners) l()
  }

  private applyChannelGain(channel: AudioChannelOrMaster, timeConstant: number): void {
    if (!this.ctx || !this.gains) return
    const s = this.settings[channel]
    const target = s.muted ? 0 : s.volume
    const param = this.gains[channel].gain
    if (timeConstant <= 0) param.value = target
    else param.setTargetAtTime(target, this.ctx.currentTime, timeConstant)
  }

  // ------------------------------------------------------------ unlock

  /** True once the AudioContext exists and is running. */
  get unlocked(): boolean {
    return this.ctx?.state === 'running'
  }

  /**
   * Create (first call) or resume the AudioContext. Must be called from inside a user
   * gesture handler (pointerdown, keydown, click) to satisfy the autoplay policy.
   * Safe to call on every gesture.
   */
  unlock(): void {
    try {
      if (!this.ctx) {
        this.createGraph()
      } else if (this.ctx.state !== 'running' && this.ctx.state !== 'closed' && !document.hidden) {
        void this.ctx.resume().catch(() => {})
      }
      if (this.musicBlocked) {
        this.musicBlocked = false
        this.resumeMusicElements()
      }
    } catch (err) {
      this.warnOnce('context', `[audio] could not start the AudioContext: ${String(err)}`)
    }
  }

  /**
   * Listen for the first gestures on `target` and unlock on them. Returns a function that
   * removes the listeners. The listeners stay attached (cheap) so a context the browser
   * suspended later is resumed by the next gesture.
   */
  attachUnlock(target: Window | HTMLElement = window): () => void {
    const handler = (): void => this.unlock()
    const events = ['pointerdown', 'keydown', 'touchend'] as const
    for (const e of events) target.addEventListener(e, handler, { passive: true })
    return () => {
      for (const e of events) target.removeEventListener(e, handler)
    }
  }

  private createGraph(): void {
    const ctx = new AudioContext()
    const master = ctx.createGain()
    master.connect(ctx.destination)
    const mk = (): GainNode => {
      const g = ctx.createGain()
      g.connect(master)
      return g
    }
    this.ctx = ctx
    this.gains = { master, ambience: mk(), effects: mk(), music: mk() }
    for (const ch of CHANNELS) this.applyChannelGain(ch, 0)

    // Created outside a gesture the context starts suspended (MDN): resume it.
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})

    this.createDecks(ctx)
    document.addEventListener('visibilitychange', this.onVisibility)

    // Apply what was asked for before the context existed.
    if (this.ambienceState) this.applyAmbience()
    if (this.mood !== 'none') this.startNextTrack()
  }

  private onVisibility = (): void => {
    const ctx = this.ctx
    if (!ctx || ctx.state === 'closed') return
    if (document.hidden) {
      for (const d of this.decks ?? []) if (d.track) d.el.pause()
      void ctx.suspend().catch(() => {})
    } else {
      void ctx.resume().catch(() => {})
      this.resumeMusicElements()
    }
  }

  private warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) return
    this.warned.add(key)
    console.warn(message)
  }

  // ------------------------------------------------------------ buffers

  private loadBuffer(file: string, cache: boolean): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(file)
    if (cached) return cached
    const ctx = this.ctx
    if (!ctx) return Promise.resolve(null)
    const p = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(audioUrl(file))
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return await ctx.decodeAudioData(await res.arrayBuffer())
      } catch (err) {
        this.warnOnce(file, `[audio] could not load ${file}: ${String(err)}`)
        return null
      }
    })()
    if (cache) this.buffers.set(file, p)
    return p
  }

  /** Fetch and decode effects ahead of time (optional; `play` loads lazily). */
  preload(ids: readonly EffectId[]): void {
    if (!this.ctx) return
    for (const id of ids) void this.loadBuffer(EFFECTS[id].file, true)
  }

  // ------------------------------------------------------------ effects

  /** Play a one-shot effect. Does nothing before unlock or if the file cannot be loaded. */
  play(id: EffectId, opts: PlayOptions = {}): void {
    const ctx = this.ctx
    const def = EFFECTS[id]
    if (!ctx || !this.gains || !def || ctx.state !== 'running') return
    const requestedAt = ctx.currentTime
    const delay = Math.max(0, (opts.delayMs ?? 0) / 1000)
    void this.loadBuffer(def.file, true).then((buffer) => {
      if (!buffer || !this.gains || this.ctx !== ctx) return
      // A first play waits for the download: drop it if it would now be badly late.
      const lateBy = ctx.currentTime - (requestedAt + delay)
      if (lateBy > 1.5) return
      try {
        const source = ctx.createBufferSource()
        source.buffer = buffer
        const rate = opts.rate ?? 1
        if (Number.isFinite(rate) && rate > 0) source.playbackRate.value = rate
        const gain = ctx.createGain()
        gain.gain.value = Math.max(0, def.gain * (opts.volume ?? 1))
        source.connect(gain)
        gain.connect(this.gains.effects)
        source.onended = () => {
          source.disconnect()
          gain.disconnect()
        }
        source.start(requestedAt + delay)
      } catch (err) {
        this.warnOnce(`play:${id}`, `[audio] could not play ${id}: ${String(err)}`)
      }
    })
  }

  // ------------------------------------------------------------ ambience

  /** Set what the world sounds like; layers cross-fade over about two seconds. */
  setAmbience(state: AmbienceState): void {
    this.ambienceState = { season: state.season, weather: state.weather, industry: clamp01(state.industry) }
    if (this.ctx) this.applyAmbience()
  }

  /** Target gain for every ambience layer under the current state. */
  private ambienceTargets(): Map<AmbienceId, number> {
    const targets = new Map<AmbienceId, number>()
    const s = this.ambienceState
    if (!s) return targets
    const mix = WEATHER_MIX[s.weather] ?? WEATHER_MIX.clear
    const bed = mix.bedOverride ?? SEASON_BED[s.season] ?? SEASON_BED.summer
    targets.set(bed, mix.bed * AMBIENCE[bed].gain)
    for (const [id, level] of Object.entries(mix.layers) as [AmbienceId, number][]) {
      targets.set(id, Math.max(targets.get(id) ?? 0, level * AMBIENCE[id].gain))
    }
    if (s.industry > 0) targets.set('foundry', s.industry * AMBIENCE.foundry.gain)
    return targets
  }

  private applyAmbience(): void {
    const ctx = this.ctx
    if (!ctx || !this.gains) return
    const targets = this.ambienceTargets()
    const ids = new Set<AmbienceId>([...targets.keys(), ...this.layers.keys()])
    for (const id of ids) {
      const target = targets.get(id) ?? 0
      let layer = this.layers.get(id)
      if (!layer) {
        if (target <= 0) continue
        const gain = ctx.createGain()
        gain.gain.value = 0
        gain.connect(this.gains.ambience)
        layer = { gain, source: null, loading: false, token: 0, stopTimer: null }
        this.layers.set(id, layer)
      }
      if (layer.stopTimer) {
        clearTimeout(layer.stopTimer)
        layer.stopTimer = null
      }
      const now = ctx.currentTime
      layer.gain.gain.cancelScheduledValues(now)
      layer.gain.gain.setTargetAtTime(target, now, AMBIENCE_FADE / 3)

      if (target > 0) {
        if (!layer.source && !layer.loading) this.startLayer(id, layer)
      } else if (layer.source || layer.token) {
        // Faded out: stop the loop and let its decoded buffer go (tens of MB each).
        const l = layer
        l.stopTimer = setTimeout(() => {
          l.stopTimer = null
          l.token++
          l.loading = false
          try {
            l.source?.stop()
          } catch {
            // never started
          }
          l.source?.disconnect()
          l.source = null
        }, AMBIENCE_FADE * 2000)
      }
    }
  }

  private startLayer(id: AmbienceId, layer: AmbienceLayer): void {
    const ctx = this.ctx
    if (!ctx) return
    const def = AMBIENCE[id]
    const token = ++layer.token
    layer.loading = true
    // Not cached: a loop's decoded buffer is released when its layer stops.
    void this.loadBuffer(def.file, false).then((buffer) => {
      if (layer.token !== token) return
      layer.loading = false
      if (!buffer || this.ctx !== ctx || layer.source) return
      try {
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.loopStart = def.loopStart
        source.loopEnd = Math.min(def.loopEnd, buffer.duration)
        source.connect(layer.gain)
        // Start somewhere inside the loop so layers do not always open on the same second.
        const span = Math.max(0, source.loopEnd - source.loopStart)
        source.start(0, def.loopStart + Math.random() * span)
        layer.source = source
      } catch (err) {
        this.warnOnce(`amb:${id}`, `[audio] could not start ambience ${id}: ${String(err)}`)
      }
    })
  }

  // ------------------------------------------------------------ music

  /** The mood currently asked for. */
  getMusic(): MusicMood | 'none' {
    return this.mood
  }

  /** Play the shuffled playlist for a mood, cross-fading from whatever plays now. */
  setMusic(mood: MusicMood | 'none'): void {
    if (mood === this.mood) return
    this.mood = mood
    this.queue = []
    this.musicFailures = 0
    if (!this.ctx) return
    if (mood === 'none') this.fadeOutDeck(this.decks?.[this.liveDeck] ?? null)
    else this.startNextTrack()
  }

  /** Skip to the next track of the current mood. */
  nextTrack(): void {
    if (this.ctx && this.mood !== 'none') this.startNextTrack()
  }

  private createDecks(ctx: AudioContext): void {
    if (!this.gains) return
    const make = (): MusicDeck => {
      const el = new Audio()
      el.preload = 'auto'
      const gain = ctx.createGain()
      gain.gain.value = 0
      // From here the element's sound goes only through the graph (MDN: playback is
      // "re-routed into the processing graph of the AudioContext").
      ctx.createMediaElementSource(el).connect(gain)
      gain.connect(this.gains!.music)
      const deck: MusicDeck = { el, gain, track: null, stopTimer: null }
      el.addEventListener('timeupdate', () => this.onDeckTime(deck))
      el.addEventListener('ended', () => this.onDeckEnded(deck))
      el.addEventListener('error', () => this.onDeckError(deck))
      return deck
    }
    this.decks = [make(), make()]
  }

  private isLive(deck: MusicDeck): boolean {
    return !!this.decks && this.decks[this.liveDeck] === deck && deck.track !== null && this.mood !== 'none'
  }

  private onDeckTime(deck: MusicDeck): void {
    if (!this.isLive(deck)) return
    const { duration, currentTime } = deck.el
    // Begin the next track while this one has MUSIC_FADE seconds left.
    if (Number.isFinite(duration) && duration > MUSIC_FADE * 2 && duration - currentTime <= MUSIC_FADE) {
      this.startNextTrack()
    }
  }

  private onDeckEnded(deck: MusicDeck): void {
    if (this.isLive(deck)) this.startNextTrack()
  }

  private onDeckError(deck: MusicDeck): void {
    const track = deck.track
    if (!track) return
    this.warnOnce(track.file, `[audio] could not load ${track.file}`)
    if (!this.isLive(deck)) return
    deck.track = null
    this.musicFailures++
    const available = MUSIC.filter((t) => t.mood === this.mood).length
    if (this.musicFailures < available) this.startNextTrack()
  }

  private pickNext(): MusicTrackDef | null {
    if (this.mood === 'none') return null
    if (this.queue.length === 0) {
      const tracks = MUSIC.filter((t) => t.mood === this.mood)
      if (tracks.length === 0) return null
      this.queue = shuffled(tracks)
      // Do not open a reshuffled list with the track that just played.
      if (this.queue.length > 1 && this.queue[0] === this.lastTrack) this.queue.push(this.queue.shift()!)
    }
    return this.queue.shift() ?? null
  }

  private startNextTrack(): void {
    const ctx = this.ctx
    if (!ctx || !this.decks) return
    const track = this.pickNext()
    const outgoing = this.decks[this.liveDeck]
    if (!track) {
      this.fadeOutDeck(outgoing)
      return
    }
    // Use the other deck while this one is playing or still fading out.
    const incomingIndex = outgoing.track || outgoing.stopTimer ? 1 - this.liveDeck : this.liveDeck
    const incoming = this.decks[incomingIndex]
    if (incoming !== outgoing) this.fadeOutDeck(outgoing)

    if (incoming.stopTimer) {
      clearTimeout(incoming.stopTimer)
      incoming.stopTimer = null
    }
    this.liveDeck = incomingIndex
    this.lastTrack = track
    incoming.track = track
    incoming.el.src = audioUrl(track.file)
    const now = ctx.currentTime
    incoming.gain.gain.cancelScheduledValues(now)
    incoming.gain.gain.setValueAtTime(0, now)
    incoming.gain.gain.setTargetAtTime(1, now, MUSIC_FADE / 3)
    this.playElement(incoming)
  }

  private playElement(deck: MusicDeck): void {
    if (document.hidden) return // started when the page is shown again
    void deck.el
      .play()
      .then(() => {
        this.musicFailures = 0
      })
      .catch((err: unknown) => {
        // NotAllowedError: autoplay refused; the next unlock() gesture tries again.
        if (err instanceof DOMException && err.name === 'NotAllowedError') this.musicBlocked = true
        // AbortError (src changed mid-load) and load failures (reported by 'error') need nothing here.
      })
  }

  private resumeMusicElements(): void {
    if (this.mood === 'none') return
    for (const d of this.decks ?? []) if (d.track && d.el.paused) this.playElement(d)
  }

  private fadeOutDeck(deck: MusicDeck | null): void {
    const ctx = this.ctx
    if (!ctx || !deck || !deck.track) return
    const now = ctx.currentTime
    deck.gain.gain.cancelScheduledValues(now)
    deck.gain.gain.setTargetAtTime(0, now, MUSIC_FADE / 3)
    deck.track = null
    if (deck.stopTimer) clearTimeout(deck.stopTimer)
    deck.stopTimer = setTimeout(() => {
      deck.stopTimer = null
      if (deck.track) return // reused in the meantime
      deck.el.pause()
      deck.el.removeAttribute('src')
      deck.el.load()
    }, MUSIC_FADE * 2000)
  }

  // ------------------------------------------------------------ teardown

  /** Stop everything and close the context (hot reload, tests). Settings are kept. */
  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibility)
    for (const l of this.layers.values()) {
      if (l.stopTimer) clearTimeout(l.stopTimer)
      l.token++
      try {
        l.source?.stop()
      } catch {
        // never started
      }
    }
    this.layers.clear()
    for (const d of this.decks ?? []) {
      if (d.stopTimer) clearTimeout(d.stopTimer)
      d.track = null
      d.el.pause()
      d.el.removeAttribute('src')
    }
    this.decks = null
    this.buffers.clear()
    void this.ctx?.close().catch(() => {})
    this.ctx = null
    this.gains = null
  }
}

export const audio = new AudioBus()
export type { AudioBus }

if (import.meta.hot) {
  import.meta.hot.dispose(() => audio.dispose())
}

/**
 * Every sound file shipped in public/audio. Sources and licences: public/audio/LICENSE.txt
 * and docs/AUDIO.md. All files are MP3 (44.1 kHz stereo), the one format MDN lists as
 * supported by Chrome, Edge, Firefox and Safari alike.
 */
import { asset } from '../campaign/assets'

// ---------------------------------------------------------------- effects (one-shots)

export type EffectId =
  | 'thunderCrash'
  | 'thunderRoll'
  | 'thunderDistant'
  | 'tileClack'
  | 'piecesScatter'
  | 'clothSnap'
  | 'battleHorn'
  | 'victoryBell'
  | 'tickerTick'
  | 'tickerCarriage'
  | 'paperPull'
  | 'paperRustle'
  | 'pageTurn'
  | 'leverClunk'
  | 'ironThud'
  | 'uiTick'
  | 'toggleClick'
  | 'furnaceWhoosh'

export interface EffectDef {
  /** Path under public/. */
  file: string
  /** Default playback gain 0..1 (files are peak-normalised, so this sets the role's loudness). */
  gain: number
  /** What the sound is for. */
  use: string
}

export const EFFECTS: Record<EffectId, EffectDef> = {
  thunderCrash: { file: 'audio/effects/thunder-crash.mp3', gain: 0.9, use: 'Thunder: close crack and boom (14 s)' },
  thunderRoll: { file: 'audio/effects/thunder-roll.mp3', gain: 0.85, use: 'Thunder: long building roll (17.6 s)' },
  thunderDistant: { file: 'audio/effects/thunder-distant.mp3', gain: 0.8, use: 'Thunder: distant, over rain (9 s)' },
  tileClack: { file: 'audio/effects/tile-clack.mp3', gain: 0.6, use: 'A tile or playing piece set down on the table' },
  piecesScatter: { file: 'audio/effects/pieces-scatter.mp3', gain: 0.6, use: 'Several wooden pieces moved at once (board reset)' },
  clothSnap: { file: 'audio/effects/cloth-snap.mp3', gain: 0.6, use: 'Flag raised: canvas flip' },
  battleHorn: { file: 'audio/effects/battle-horn.mp3', gain: 0.75, use: 'Battle called: low war horn (9.5 s)' },
  victoryBell: { file: 'audio/effects/victory-bell.mp3', gain: 0.7, use: 'Battle result recorded: tower bells, last strokes ringing out (11 s)' },
  tickerTick: { file: 'audio/effects/ticker-tick.mp3', gain: 0.35, use: 'Gazette ticker: one key strike per printed letter or word' },
  tickerCarriage: { file: 'audio/effects/ticker-carriage.mp3', gain: 0.4, use: 'Gazette ticker: carriage movement at the end of a headline (4.1 s)' },
  paperPull: { file: 'audio/effects/paper-pull.mp3', gain: 0.6, use: 'Gazette: paper drawn out of the machine (2.9 s)' },
  paperRustle: { file: 'audio/effects/paper-rustle.mp3', gain: 0.55, use: 'Gazette: page opened / closed' },
  pageTurn: { file: 'audio/effects/page-turn.mp3', gain: 0.55, use: 'Gazette: turn to another entry' },
  leverClunk: { file: 'audio/effects/lever-clunk.mp3', gain: 0.9, use: 'End Turn: deep latch thunk' },
  ironThud: { file: 'audio/effects/iron-thud.mp3', gain: 0.6, use: 'Heavy iron hit with a low ring (3.5 s); layer under leverClunk' },
  uiTick: { file: 'audio/effects/ui-tick.mp3', gain: 0.15, use: 'Hover over a control: faint mechanical tick' },
  toggleClick: { file: 'audio/effects/toggle-click.mp3', gain: 0.5, use: 'Toggle switch or button press' },
  furnaceWhoosh: { file: 'audio/effects/furnace-whoosh.mp3', gain: 0.7, use: 'Furnace door / fire whoosh (2.5 s)' },
}

/** The three thunder variants, for picking one at random on a lightning flash. */
export const THUNDER: readonly EffectId[] = ['thunderCrash', 'thunderRoll', 'thunderDistant']

// ---------------------------------------------------------------- ambience (loops)

export type AmbienceId = 'meadow' | 'autumnWind' | 'winterWind' | 'blizzard' | 'rain' | 'storm' | 'foundry'

export interface AmbienceDef {
  file: string
  /**
   * Loop region in seconds. Each file is [last 0.5 s of the loop][the loop][first 0.5 s of
   * the loop], so looping between these points is seamless whatever padding the MP3
   * encoder and decoder add at the file's ends.
   */
  loopStart: number
  loopEnd: number
  /** Layer gain when the mix asks for it at full strength. */
  gain: number
  use: string
}

export const AMBIENCE: Record<AmbienceId, AmbienceDef> = {
  meadow: { file: 'audio/ambience/meadow.mp3', loopStart: 0.5, loopEnd: 78.5, gain: 0.8, use: 'Spring and summer: meadow birds, insects, wind in grass' },
  autumnWind: { file: 'audio/ambience/autumn-wind.mp3', loopStart: 0.5, loopEnd: 90.5, gain: 0.6, use: 'Autumn: strong wind in trees' },
  winterWind: { file: 'audio/ambience/winter-wind.mp3', loopStart: 0.5, loopEnd: 85.5, gain: 0.8, use: 'Winter and snow: hollow wind, gusting then calm' },
  blizzard: { file: 'audio/ambience/blizzard.mp3', loopStart: 0.5, loopEnd: 90.5, gain: 0.6, use: 'Blizzard: steady extreme wind' },
  rain: { file: 'audio/ambience/rain.mp3', loopStart: 0.5, loopEnd: 81.5, gain: 0.8, use: 'Rain: steady garden rain' },
  storm: { file: 'audio/ambience/storm.mp3', loopStart: 0.5, loopEnd: 85.5, gain: 0.9, use: 'Storm: heavy rain with far-off rumbles' },
  foundry: { file: 'audio/ambience/foundry.mp3', loopStart: 0.5, loopEnd: 56.9, gain: 0.5, use: 'Industry: low heavy-machinery room tone' },
}

export type AmbienceSeason = 'spring' | 'summer' | 'autumn' | 'winter'
export type AmbienceWeather = 'clear' | 'rain' | 'storm' | 'snow' | 'blizzard'

export interface AmbienceState {
  season: AmbienceSeason
  weather: AmbienceWeather
  /** 0..1 strength of the foundry rumble. */
  industry: number
}

/** The bed that plays for each season in clear weather. */
export const SEASON_BED: Record<AmbienceSeason, AmbienceId> = {
  spring: 'meadow',
  summer: 'meadow',
  autumn: 'autumnWind',
  winter: 'winterWind',
}

/**
 * Sound-mix table (not game rules): for each weather, how loud the season's bed stays and
 * which weather layers play over it, 0..1 before each layer's own gain.
 * `bedOverride` swaps the season bed (snow silences the meadow birds whatever the season).
 */
export const WEATHER_MIX: Record<AmbienceWeather, { bed: number; bedOverride?: AmbienceId; layers: Partial<Record<AmbienceId, number>> }> = {
  clear: { bed: 1, layers: {} },
  rain: { bed: 0.35, layers: { rain: 1 } },
  storm: { bed: 0.2, layers: { storm: 1 } },
  snow: { bed: 0.8, bedOverride: 'winterWind', layers: {} },
  blizzard: { bed: 0.4, bedOverride: 'winterWind', layers: { blizzard: 1 } },
}

// ---------------------------------------------------------------- music (streamed)

export type MusicMood = 'map' | 'battle'

export type MusicTrackId =
  | 'medievalKingdom'
  | 'medievalDublin'
  | 'medievalJustice'
  | 'epicBrave'
  | 'epicCoalition'
  | 'metalTempestOfTheGods'
  | 'metalCelestialForge'

export interface MusicTrackDef {
  id: MusicTrackId
  file: string
  mood: MusicMood
  title: string
}

/** Empty this list (or a mood's entries) and the player simply plays nothing for that mood. */
export const MUSIC: readonly MusicTrackDef[] = [
  { id: 'medievalKingdom', file: 'audio/music/map-medieval-kingdom.mp3', mood: 'map', title: 'Medieval Kingdom' },
  { id: 'medievalDublin', file: 'audio/music/map-medieval-dublin.mp3', mood: 'map', title: 'Medieval Dublin' },
  { id: 'medievalJustice', file: 'audio/music/map-medieval-justice.mp3', mood: 'map', title: 'Medieval Justice' },
  { id: 'epicBrave', file: 'audio/music/battle-epic-brave.mp3', mood: 'battle', title: 'Epic - Brave' },
  { id: 'epicCoalition', file: 'audio/music/battle-epic-coalition.mp3', mood: 'battle', title: 'Epic - Coalition' },
  { id: 'metalTempestOfTheGods', file: 'audio/music/battle-metal-tempest-of-the-gods.mp3', mood: 'battle', title: 'Symphonic Metal - Tempest of the Gods' },
  { id: 'metalCelestialForge', file: 'audio/music/battle-metal-celestial-forge.mp3', mood: 'battle', title: 'Symphonic Metal - Celestial Forge' },
]

/** Every shipped file, for checks. */
export const ALL_AUDIO_FILES: readonly string[] = [
  ...Object.values(EFFECTS).map((e) => e.file),
  ...Object.values(AMBIENCE).map((a) => a.file),
  ...MUSIC.map((m) => m.file),
]

export function audioUrl(file: string): string {
  return asset(file)
}

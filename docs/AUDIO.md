# Sound

Code: `src/audio/` (plain Web Audio API, no dependency). Files: `public/audio/` (32 MP3s, 33.9 MB).
Sources and licences per file: `public/audio/LICENSE.txt`.

## Using it

```ts
import { audio, useAudioSettings, THUNDER } from '../audio'

audio.attachUnlock()                         // once at startup: unlocks on the first pointerdown/keydown
audio.setAmbience({ season: 'winter', weather: 'storm', industry: 0.4 })
audio.setMusic('map')                        // 'map' | 'battle' | 'none'
audio.play('leverClunk')
audio.play(THUNDER[i], { delayMs: 1200, volume: 0.6, rate: 0.95 })

const { settings, setVolume, setMuted, toggleMuted } = useAudioSettings()
settings.music.volume; settings.ambience.muted   // channels: master, ambience, effects, music
```

| Call | What it does |
|---|---|
| `audio.unlock()` | Creates the AudioContext (first call) or resumes it. Must run inside a user-gesture handler. Safe on every gesture. |
| `audio.attachUnlock(target = window)` | Adds pointerdown/keydown/touchend listeners that call `unlock()`; returns a remover. |
| `audio.unlocked` | True while the context is running. |
| `audio.getSettings()` / `audio.subscribe(fn)` | Snapshot (stable reference until changed) and change listener; `subscribe` returns the unsubscribe function. |
| `audio.setVolume(channel, 0..1)`, `setMuted(channel, bool)`, `toggleMuted(channel)` | `channel` is `'master' \| 'ambience' \| 'effects' \| 'music'`. Saved to localStorage key `hexmachine-audio-v1`. |
| `audio.play(effectId, { volume?, delayMs?, rate? })` | One-shot. Decoded once and cached; first play of a file waits for its download (dropped if that makes it more than 1.5 s late). |
| `audio.preload(effectIds)` | Optional: fetch and decode effects ahead of time (after unlock). |
| `audio.setAmbience({ season, weather, industry })` | Cross-fades the looping layers over about 2 s. |
| `audio.setMusic(mood)`, `audio.getMusic()`, `audio.nextTrack()` | Shuffled playlist per mood, 3 s cross-fade on mood change and between tracks. |
| `audio.dispose()` | Stops everything and closes the context (used on hot reload). |

Before unlock: settings, the last `setAmbience` state and the last `setMusic` mood are remembered and applied
when the context is created. `play()` before unlock does nothing (queued one-shots would all fire at once on
the first click). A file that fails to load logs one `console.warn` and is skipped; nothing throws.

Defaults (my choice, change in `bus.ts` `DEFAULT_SETTINGS`): master 0.8, ambience 0.6, effects 0.8, music 0.5,
nothing muted.

## What follows which documentation

- Autoplay: MDN "Web Audio API best practices": "Create or resume context from inside a user gesture"; a
  context created outside one has `state` "suspended" and "will need to be started after user interaction"
  with `resume()`. `unlock()` does exactly this.
- Short sounds through `fetch` + `decodeAudioData` and buffer source nodes, full-length tracks through a media
  element: same page ("more common to use the former when you are working with full-length tracks, and the
  latter when working with shorter, more sample-like tracks"). "An AudioBufferSourceNode can only be played
  once", so each `play()` makes a new node.
- Music uses `createMediaElementSource`; per MDN the element's playback "will be re-routed into the processing
  graph of the AudioContext", so music volume is the music channel's gain.
- Fades use `AudioParam.setTargetAtTime(target, now, duration / 3)`: MDN: "you could set timeConstant to one
  third of the desired duration" to be about 95% there in that time. It starts from the current value, so a
  fade can be redirected mid-way without a jump.
- Format: MP3. MDN audio codec guide: "MP3 (MPEG-1 Audio Layer III) is supported by all major browsers"
  (table: Chrome, Edge, Firefox yes; Safari 3.1+), and the container guide names MP3 as the single format to
  pick for the broadest support. Ogg Vorbis was not used: MDN lists Safari support only from 18.4
  (iPadOS 18.4).
- Encoder: ffmpeg `libmp3lame`, constant bitrate (`-b:a`), 128 kbps for ambience and effects, 112 kbps for
  music, 44.1 kHz stereo.

### Not tested on real hardware

Checked in the Browser pane (Chromium) only: every file fetches and decodes, ambience and music start after a
key press, cross-fades and stops behave, settings persist. Not checked on an iPad or in Firefox. One known
risk on iPad Safari: a new music track starts with `element.play()` outside a gesture (track changes, mood
changes). If Safari refuses it (`NotAllowedError`), the bus remembers and plays it on the next tap or key
press. Nothing was built to get around the browser's policy.

Nobody has listened to these files. They were chosen from the catalogue by filename and measured loudness
envelopes. Damon should listen to each and say which to swap.

## Ids

### Effects (`EffectId`, `EFFECTS`)

| id | file | for |
|---|---|---|
| `thunderCrash` | effects/thunder-crash.mp3 | thunder, close crack and boom (14 s) |
| `thunderRoll` | effects/thunder-roll.mp3 | thunder, slow building roll (17.6 s) |
| `thunderDistant` | effects/thunder-distant.mp3 | thunder, far off, with rain under it (9 s) |
| `tileClack` | effects/tile-clack.mp3 | tile or piece set down |
| `piecesScatter` | effects/pieces-scatter.mp3 | several wooden pieces moved at once |
| `clothSnap` | effects/cloth-snap.mp3 | flag raised (canvas flip) |
| `battleHorn` | effects/battle-horn.mp3 | battle called (low horn, 9.5 s) |
| `victoryBell` | effects/victory-bell.mp3 | result recorded (tower bells ringing out, 11 s) |
| `tickerTick` | effects/ticker-tick.mp3 | gazette ticker key strike |
| `tickerCarriage` | effects/ticker-carriage.mp3 | ticker carriage movement (4.1 s) |
| `paperPull` | effects/paper-pull.mp3 | paper drawn from the machine (2.9 s) |
| `paperRustle` | effects/paper-rustle.mp3 | gazette page opened or closed |
| `pageTurn` | effects/page-turn.mp3 | next gazette entry |
| `leverClunk` | effects/lever-clunk.mp3 | End Turn latch |
| `ironThud` | effects/iron-thud.mp3 | heavy iron hit with low ring (3.5 s), to layer under `leverClunk` |
| `uiTick` | effects/ui-tick.mp3 | hover tick (default gain 0.15) |
| `toggleClick` | effects/toggle-click.mp3 | toggle switch / button |
| `furnaceWhoosh` | effects/furnace-whoosh.mp3 | furnace door, fire whoosh (2.5 s) |

`THUNDER` is the list of the three thunder ids.

### Ambience (`AmbienceId`, `AMBIENCE`)

| id | file | plays when |
|---|---|---|
| `meadow` | ambience/meadow.mp3 | spring, summer |
| `autumnWind` | ambience/autumn-wind.mp3 | autumn |
| `winterWind` | ambience/winter-wind.mp3 | winter; also under snow and blizzard in any season |
| `rain` | ambience/rain.mp3 | weather `rain` (season bed drops to 35%) |
| `storm` | ambience/storm.mp3 | weather `storm` (season bed drops to 20%) |
| `blizzard` | ambience/blizzard.mp3 | weather `blizzard` (over `winterWind` at 40%) |
| `foundry` | ambience/foundry.mp3 | gain follows `industry` 0..1 |

The mix is the `SEASON_BED` and `WEATHER_MIX` tables in `manifest.ts`. It is a sound mix only, not a game
rule; edit the numbers freely.

Memory: a decoded 90 s stereo loop is about 30 MB. The bus keeps only the layers that are sounding
(normally two or three) and releases a layer's buffer 4 s after it fades out.

### Music (`MUSIC`)

| mood | tracks |
|---|---|
| `map` | Medieval Kingdom, Medieval Dublin, Medieval Justice |
| `battle` | Epic - Brave, Epic - Coalition, Symphonic Metal - Tempest of the Gods, Symphonic Metal - Celestial Forge |

Each mood's list is shuffled, played through, then reshuffled (never the same track twice in a row).

## Wanted but not in the library

- Crows for autumn: none. Autumn is strong wind in trees only. That recording is from a Berlin park and its
  filename says "Traffic Wash", so some distant traffic may be audible.
- Army march (boots) and steam chuff: none. No id was made for it.
- Steam whistle and war drum for "battle called": none. `battleHorn` is a cinematic horn "braam".
- Telegraph key: none. The ticker uses antique typewriter sounds.
- Snow has no sound of its own; `snow` plays the winter wind bed.
- Rain and storm are back-garden recordings; the storm loop contains its own distant rumbles.
- `Basic Spell Impacts.zip` was not used (no licence file).

## Licence findings

### Sonniss (effects and ambience): allowed

Read `F:\Game Assets\Soniss\License - GDC Game Audio.pdf` and `Readme.txt`.

- "the Licensor grants the Licensee, a worldwide, non-exclusive, royalty-free license to use all or any of the
  sound effects"
- "Licensee may use and modify the licensed sound effects for personal and commercial projects without
  attribution to the original creator."
- "Licensee may use the licensed sound effects for the purposes of synchronization with audio and visual
  projects the Licensee is involved with, which includes but is not limited to: games, films, television &
  interactive projects."
- Restriction: "Licensee may not sell any of the sound effects as they come. (Although the sound effects may
  be sold as incorporated into the licensee project)."
- "the Licensee is expressly prohibited from using any sound effects licensed under this Agreement for the
  purpose of training artificial intelligence technologies."
- Readme: "Use them personally or commercially without attribution." "LICENSE: ROYALTY-FREE"

Using them inside a game/interactive project is the stated use. The licence does not mention web hosting
specifically.

### Music (INeedMusic.Co): allowed for games; one point it does not address

Read https://ineedmusic.co/policies/terms-of-service on 2026-12-19 (the packs' PDFs only link there;
`/pages/license` is a 404).

- "Upon accessing our collection, you're granted a non-exclusive, everlasting license to utilize the music
  tracks for both personal and commercial media projects. No restrictions on usage frequency apply, and
  attribution is not required. While modifications of the tracks for derivative media are permissible,
  claiming copyright of modified tracks is prohibited."
- Permitted: "Integration within video games across any platform to enhance the gaming experience." and
  "Integration into visual media, including streaming videos, films, TV, ads, video games, or live
  presentations. Both personal and commercial use. You may charge for a product that uses our music."
- Prohibited: "Selling as standalone media, whether individually or in collections."; "Distribution as
  individual tracks or inclusion in music albums on revenue-generating platforms such as Spotify, Amazon
  Music, Apple Music, SoundCloud, YouTube, and similar services."; "Distributing in any such way that causes
  false copyright claims for other license holders."
- "we explicitly forbid the use of our music for training AI systems or algorithms."
- "This license is non-transferrable and non-resalable."

I shipped the music on the strength of "video games across any platform". What the terms do not say anything
about: a web game necessarily serves each track as a plain MP3 at a public URL, and if the repository is
public the files sit in it too. That is not "selling" and not a "revenue-generating platform", but the page
is silent on it. If Damon wants no doubt, ask INeedMusic.Co, or keep the repository private. To pull the
music, delete `public/audio/music/` and empty the `MUSIC` array in `manifest.ts`; the player then plays
nothing and nothing else changes.

## Adding or replacing a file

1. Convert with ffmpeg to MP3, 44.1 kHz stereo (`-ar 44100 -ac 2 -c:a libmp3lame -b:a 128k -map_metadata -1`),
   into `public/audio/effects|ambience|music/`.
2. Add it to `manifest.ts`: effects need an id in the `EffectId` union and an `EFFECTS` entry; music needs an
   id in `MusicTrackId` and a `MUSIC` entry with its mood; ambience needs an `AmbienceId`, an `AMBIENCE` entry
   with loop points, and a place in `SEASON_BED` or `WEATHER_MIX`.
3. Add a line to `public/audio/LICENSE.txt`.

### How the shipped files were made

Effects: cut `start`/`length` from the source, leading silence removed (short sounds only), short fade in and
out, peak set to -1..-3 dBFS. Role loudness is the `gain` in `EFFECTS`.

| file | cut from source |
|---|---|
| thunder-crash | 2.9 s to 16.9 s, 4 s fade out |
| thunder-roll | 1.0 s to end |
| thunder-distant | 124 s to 133 s of StormAmbience13, 3 s fade out |
| battle-horn | first 9.5 s, 2.5 s fade out |
| victory-bell | 35.9 s to 46.9 s (last three strokes and decay), 4.5 s fade out |
| iron-thud | first 3.5 s, 1.5 s fade out |
| all others | whole file |

Ambience loops: take `length` seconds at `start`; cross-fade the last X seconds into the first X seconds
(`acrossfade`, equal power) so the result repeats seamlessly; set its mean level; then write
`[last 0.5 s][loop][first 0.5 s]`. Looping between 0.5 s and (0.5 + loop length) is then seamless regardless
of the padding MP3 adds at the ends of a file; those two numbers are `loopStart`/`loopEnd` in `AMBIENCE`.
Checked after decoding in the browser: the audio around `loopStart` and around `loopEnd` correlates at
0.993 to 1.000 for all seven.

| file | start | length | cross-fade | mean level |
|---|---|---|---|---|
| meadow | 2 s | 82 s | 4 s | -30 dB (+16 dB gain: the recording is very quiet) |
| autumn-wind | 10 s | 95 s | 5 s | -26 dB |
| winter-wind | 6 s | 90 s | 5 s | -28 dB |
| blizzard | 10 s | 95 s | 5 s | -22 dB |
| rain | 26 s | 86 s | 5 s | -28 dB |
| storm | 84 s | 90 s | 5 s | -24 dB |
| foundry | 0.2 s | 58.4 s | 2 s | -24 dB |

Music: the "No Loop" version of each track, whole, with one fixed gain per track to bring it to -16 LUFS
integrated (they measured -10.3 to -13.2 LUFS), no compression or other processing.

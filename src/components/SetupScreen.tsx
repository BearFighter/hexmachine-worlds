import { useEffect, useRef, useState } from 'react'
import { defaultHeraldry, FACTION_HERALDRY, FACTIONS } from '../campaign/data'
import { AGENDAS, agendaSplitError, defaultAgenda, OBLIVION_MAX_PLAYERS, oblivionLand, type Agenda } from '../campaign/oblivion'
import type { Heraldry, SetupConfig } from '../campaign/types'
import { HeraldryEditor, Shield } from './Heraldry'
import { Furnace, RailModel } from './Rail'
import { asset } from '../campaign/assets'
import { WorldRenderer } from '../world/renderer'
import { boardShapeExists } from '../world/mapgen'
import { islandChainDefaults, type IslandChainSettings } from '../world/islandgen'
import { DEFAULT_NAVY, NAVIES } from '../campaign/fleets'

interface Props {
  onStart: (config: SetupConfig) => void
}

const ROUND_OPTIONS = [
  { value: 6, label: 'Short · 6 rounds' },
  { value: 10, label: 'Standard · 10 rounds' },
  { value: 14, label: 'Long · 14 rounds' },
]

const MIN_PLAYERS = 2
const MAX_PLAYERS = 20

interface PlayerRow {
  name: string
  faction: string
  heraldry: Heraldry
  /** Oblivion Agenda, used with 2 to 4 players. */
  agenda: Agenda
  /** The player chose this heraldry by hand: changing faction leaves it alone. */
  custom?: boolean
  /** Fleets and Foundries F12: the navy chosen; unset, the faction's default. */
  navy?: string
}

/** A faction's starting colours; if another row already flies them, the numbered default instead. */
function heraldryFor(faction: string, i: number, others: PlayerRow[]): Heraldry {
  const f = FACTION_HERALDRY[faction]
  if (f && !others.some((o) => o.heraldry.primary === f.primary)) return { ...f }
  return defaultHeraldry(i)
}

const defaultRow = (i: number, others: PlayerRow[] = []): PlayerRow => {
  const faction = FACTIONS[i % FACTIONS.length]
  return { name: '', faction, heraldry: heraldryFor(faction, i, others), agenda: defaultAgenda(i) }
}

export default function SetupScreen({ onStart }: Props) {
  const [players, setPlayers] = useState<PlayerRow[]>(() => {
    const a = defaultRow(0)
    return [a, defaultRow(1, [a])]
  })
  const [rounds, setRounds] = useState(10)
  /** Two players only: Oblivion or the open war. */
  const [mode, setMode] = useState<'oblivion' | 'open' | 'islands' | 'fleets'>('oblivion')
  /**
   * PROTOTYPE island chain (docs/rules/ISLAND-CHAIN-MAPS.md). The fields start at islandChainDefaults for
   * the player count; the players may change any of them.
   */
  const chainFor = (n: number): Record<keyof IslandChainSettings, string> => {
    const d = islandChainDefaults(n)
    return { islands: String(d.islands), landPerIsland: String(d.landPerIsland), neutralIslands: String(d.neutralIslands), neutralLandPerIsland: String(d.neutralLandPerIsland), seaGap: String(d.seaGap), seaReach: String(d.seaReach), coastIsSea: d.coastIsSea ? 'yes' : 'no' }
  }
  // filled in from the player count; a new player count fills them in again, so home islands never fall
  // behind the players
  const [chain, setChain] = useState(() => chainFor(2))
  const chainEdited = JSON.stringify(chain) !== JSON.stringify(chainFor(players.length))
  const [seed, setSeed] = useState('')
  const [editing, setEditing] = useState<number | null>(null)

  function setCount(n: number) {
    setChain(chainFor(n))
    setPlayers((rows) => {
      const next = rows.slice(0, n)
      while (next.length < n) next.push(defaultRow(next.length, next))
      return next
    })
  }
  function setRow(i: number, patch: Partial<PlayerRow>) {
    setPlayers((rows) => rows.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  }

  /** With two players one must take each Agenda (Oblivion p88), so choosing one settles the other. */
  function setAgenda(i: number, agenda: Agenda) {
    setPlayers((rows) =>
      rows.map((r, k) => (k === i ? { ...r, agenda } : rows.length === 2 ? { ...r, agenda: agenda === 'guardian' ? 'corruptor' : 'guardian' } : r)),
    )
  }
  const oblivion = players.length <= OBLIVION_MAX_PLAYERS && mode === 'oblivion'
  // Fleets and Foundries is played on an island-chain map, its coast cells always sea hexes (Mighty Empires p33)
  const fleets = mode === 'fleets'
  const islands = mode === 'islands' || fleets
  const navyOf = (p: PlayerRow) => p.navy ?? DEFAULT_NAVY[p.faction]
  const whole = (v: string, min: number) => (/^\d+$/.test(v.trim()) && Number(v) >= min ? Number(v) : null)
  const neutralCount = whole(chain.neutralIslands, 0)
  const chainSettings: IslandChainSettings | null =
    whole(chain.islands, 1) !== null && whole(chain.landPerIsland, 1) !== null && neutralCount !== null && (neutralCount === 0 || whole(chain.neutralLandPerIsland, 1) !== null) &&
    whole(chain.seaGap, 0) !== null && whole(chain.seaReach, 0) !== null && (fleets || chain.coastIsSea !== '')
      ? {
          islands: Number(chain.islands),
          landPerIsland: Number(chain.landPerIsland),
          neutralIslands: neutralCount,
          neutralLandPerIsland: neutralCount ? Number(chain.neutralLandPerIsland) : 0,
          seaGap: Number(chain.seaGap),
          seaReach: Number(chain.seaReach),
          coastIsSea: fleets || chain.coastIsSea === 'yes',
        }
      : null
  const chainError = !islands
    ? null
    : !chainSettings
      ? 'Fill in every island-chain setting.'
      : !boardShapeExists(chainSettings.landPerIsland)
        ? `No compact island has ${chainSettings.landPerIsland} land tiles. Possible: 7, 10, 12, 13, 14, 16, or 18 and up.`
        : chainSettings.islands * chainSettings.landPerIsland < players.length
          ? 'Fewer land tiles than players: every player needs a capital.'
          : fleets && players.some((p) => !navyOf(p))
            ? `Choose a navy for ${players.filter((p) => !navyOf(p)).map((p) => p.name || `Player ${players.indexOf(p) + 1}`).join(', ')}: their faction has no default (F12).`
            : null
  const splitError = oblivion ? agendaSplitError(players.map((p) => p.agenda)) : chainError

  function start() {
    if (splitError) return
    const parsedSeed = seed.trim() ? Number(seed) : undefined
    onStart({
      players: players.map((p, i) => ({
        name: p.name || `Player ${i + 1}`,
        faction: p.faction,
        heraldry: p.heraldry,
        agenda: oblivion ? p.agenda : undefined,
        navy: fleets ? navyOf(p) : undefined,
      })),
      rounds,
      // every capital tile is assigned to a player now, so none is left over
      unusedCapitals: 'unexplored',
      mode: oblivion ? 'oblivion' : fleets ? 'fleets' : islands ? 'islands' : 'open',
      islandChain: islands && chainSettings ? chainSettings : undefined,
      seed: parsedSeed !== undefined && Number.isFinite(parsedSeed) ? parsedSeed : undefined,
    })
  }

  // The muster is taken at the table itself (docs/CRITIQUE-2.md, section c 1): the dark hall, the bare
  // table with its working barely lit, the roll lying on it, and each player's shield set on the rim.
  const stageRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<WorldRenderer | null>(null)
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const world = new WorldRenderer(el)
    worldRef.current = world
    world.bareTable()
    ;(window as unknown as { __hexWorld?: WorldRenderer }).__hexWorld = world
    const observer = new ResizeObserver(() => world.resize())
    observer.observe(el)
    world.resize()
    return () => {
      observer.disconnect()
      world.dispose()
      worldRef.current = null
    }
  }, [])

  return (
    <div className="table setup">
      <div className="hex-world" ref={stageRef} />
      <div className="table-lip" />
      <RailModel world={worldRef} />
      <div className="rail">
        <div className="rail-top">
          <span className="cap">The muster · {players.length} at the table</span>
        </div>
        <div className="rail-row">
          <div className={`realms well${players.length > 8 ? ' many' : ''}`}>
            {players.map((p, i) => (
              <button
                type="button"
                key={i}
                className="rs"
                title={`${p.name || `Player ${i + 1}`} · ${p.faction} · colours and icon`}
                onClick={() => setEditing(i)}
                data-primary={p.heraldry.primary}
                data-secondary={p.heraldry.secondary}
                data-icon={asset(`game-icons/${p.heraldry.icon}.svg`)}
              >
                <Shield heraldry={p.heraldry} size={players.length > 8 ? 24 : 30} />
                <b>{i + 1}</b>
              </button>
            ))}
          </div>
          <Furnace lines={['Begin', 'the war']} caption={splitError ? 'The roll is not ready' : 'Lay the map'} mood={splitError ? 'dark' : 'fire'} disabled={!!splitError} onPress={start} />
        </div>
      </div>
      <div className="setup-screen">
      <div className="setup-card paper">
        <header className="setup-header">
          <div className="eyebrow">Warmachine MK4 · the muster roll</div>
          <h1>HexMachine: Worlds</h1>
          <p className="setup-subtitle">
            A Warmachine MK4 campaign for 2 to 20 players. Every campaign lays a new Mighty Empires
            map from Hexton Hills tiles; the battles are fought on the tabletop. Two players may instead
            play an Oblivion campaign, Stygian Prophecies, played out across the map.
          </p>
          <div className="ornament">◆ ◆ ◆</div>
        </header>

        <section className="panel setup-players">
          <div className="setup-players-head">
            <h2 className="panel-title">Players</h2>
            <label className="field field-inline">
              <span>Number of players</span>
              <select value={players.length} onChange={(e) => setCount(Number(e.target.value))}>
                {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="setup-player-list">
            {players.map((p, i) => (
              <div className={`setup-player-row${oblivion || fleets ? ' with-agenda' : ''}`} key={i}>
                <button
                  type="button"
                  className="setup-player-banner"
                  title="Colours and icon"
                  aria-label={`Player ${i + 1} colours and icon`}
                  onClick={() => setEditing(i)}
                >
                  <Shield heraldry={p.heraldry} size={30} />
                </button>
                <input
                  aria-label={`Player ${i + 1} name`}
                  value={p.name}
                  onChange={(e) => setRow(i, { name: e.target.value })}
                  placeholder={`Player ${i + 1}`}
                />
                <select
                  aria-label={`Player ${i + 1} faction`}
                  value={p.faction}
                  onChange={(e) =>
                    setRow(i, {
                      faction: e.target.value,
                      ...(p.custom ? {} : { heraldry: heraldryFor(e.target.value, i, players.filter((_, k) => k !== i)) }),
                    })
                  }
                >
                  {FACTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                {fleets && (
                  <select aria-label={`Player ${i + 1} navy`} title="Dystopian Wars navy (F12: the faction's default, or any other)" value={navyOf(p) ?? ''} onChange={(e) => setRow(i, { navy: e.target.value })}>
                    {!navyOf(p) && <option value="">Choose a navy</option>}
                    {NAVIES.map((n) => (
                      <option key={n} value={n}>
                        {n}
                        {DEFAULT_NAVY[p.faction] === n ? ' (default)' : ''}
                      </option>
                    ))}
                  </select>
                )}
                {oblivion && (
                  <select aria-label={`Player ${i + 1} Agenda`} value={p.agenda} onChange={(e) => setAgenda(i, e.target.value as Agenda)}>
                    <option value="guardian">{AGENDAS.guardian.label}</option>
                    <option value="corruptor">{AGENDAS.corruptor.label}</option>
                  </select>
                )}
              </div>
            ))}
          </div>
          {oblivion ? (
            <p className="muted setup-sets">
              Oblivion, two players: Guardians try to repel the infernal invasion, Corruptors aid it (p87). Any
              player may field any Faction. Map: {oblivionLand(players.length)} tiles. Each realm starts as four tiles round a
              neutral centre tile; nobody marches, tiles are claimed and contested.
            </p>
          ) : fleets ? (
            <p className="muted setup-sets">
              Fleets and Foundries: Warmachine ashore and Dystopian Wars at sea, on an island chain. Each realm starts with one
              fleet, a 30-point battlegroup and a 600-point battlefleet, and grows to 100 and 2000. One crown buys 4 Warmachine
              or 80 Dystopian Wars points; where a fleet stands decides what it can buy.
            </p>
          ) : islands ? (
            <p className="muted setup-sets">
              Island chain (prototype): a map of islands with campaign sea hexes between them, for the planned
              Dystopian Wars and Warmachine campaign. The sea has no rules yet; on land the open war is played.
            </p>
          ) : (
            <p className="muted setup-sets">
              Open war: realms fight over territory. Map: {4 * players.length} tiles, a capital each.
            </p>
          )}
          {splitError && <p className="setup-error">{splitError}</p>}
        </section>

        <section className="panel setup-options">
          <h2 className="panel-title">Campaign</h2>
          <label className="field">
            <span>Campaign</span>
            <select aria-label="Campaign" value={mode === 'oblivion' && players.length > OBLIVION_MAX_PLAYERS ? 'open' : mode} onChange={(e) => setMode(e.target.value as 'oblivion' | 'open' | 'islands' | 'fleets')}>
              {players.length <= OBLIVION_MAX_PLAYERS && <option value="oblivion">Oblivion · the scenario tree</option>}
              <option value="open">Open war · fight over territory</option>
              <option value="islands">Island chain · prototype map</option>
              <option value="fleets">Fleets and Foundries · Warmachine and Dystopian Wars</option>
            </select>
          </label>
          {islands && (
            <div className="field island-chain-fields">
              <span>
                Island chain map (set for {players.length} players; change any)
                {chainEdited && (
                  <>
                    {' '}
                    <button type="button" className="readout-link" onClick={() => setChain(chainFor(players.length))}>
                      Reset to the defaults
                    </button>
                  </>
                )}
              </span>
              <label className="field field-inline"><span>Home islands (capitals)</span><input aria-label="Islands" inputMode="numeric" value={chain.islands} onChange={(e) => setChain({ ...chain, islands: e.target.value })} /></label>
              <label className="field field-inline"><span>Land tiles an island</span><input aria-label="Land tiles an island" inputMode="numeric" value={chain.landPerIsland} onChange={(e) => setChain({ ...chain, landPerIsland: e.target.value })} /></label>
              <label className="field field-inline"><span>Neutral islands (no capital)</span><input aria-label="Neutral islands" inputMode="numeric" value={chain.neutralIslands} onChange={(e) => setChain({ ...chain, neutralIslands: e.target.value })} /></label>
              <label className="field field-inline"><span>Land tiles a neutral island</span><input aria-label="Land tiles a neutral island" inputMode="numeric" value={chain.neutralLandPerIsland} onChange={(e) => setChain({ ...chain, neutralLandPerIsland: e.target.value })} /></label>
              <label className="field field-inline"><span>Sea between islands (tiles)</span><input aria-label="Sea between islands" inputMode="numeric" value={chain.seaGap} onChange={(e) => setChain({ ...chain, seaGap: e.target.value })} /></label>
              <label className="field field-inline"><span>Sea in play past the coast (tiles)</span><input aria-label="Sea in play past the coast" inputMode="numeric" value={chain.seaReach} onChange={(e) => setChain({ ...chain, seaReach: e.target.value })} /></label>
              {fleets ? (
                <p className="muted">Coast tiles are sea hexes too: fleets reach the land from them (Mighty Empires p33).</p>
              ) : (
              <label className="field field-inline">
                <span>Coast tiles are sea hexes too</span>
                <select aria-label="Coast tiles are sea hexes too" value={chain.coastIsSea} onChange={(e) => setChain({ ...chain, coastIsSea: e.target.value })}>
                  <option value="">Choose</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </label>
              )}
            </div>
          )}
          {oblivion ? (
            <div className="field">
              <span>Length</span>
              <p className="muted setup-length">
                The five tiers of the scenario tree, ending with Gateway to Oblivion: {players.length === 3
                  ? 'about eight games each for the two who share an Agenda, sixteen for the one alone on theirs.'
                  : 'ten games a player.'}
              </p>
            </div>
          ) : (
            <label className="field">
              <span>Length</span>
              <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
                {ROUND_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Map seed (optional)</span>
            <input
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder="Random"
              inputMode="numeric"
            />
          </label>
        </section>

        {editing !== null && (
          <HeraldryEditor
            title={players[editing].name || `Player ${editing + 1}`}
            heraldry={players[editing].heraldry}
            onClose={() => setEditing(null)}
            onSave={(h) => {
              setRow(editing, { heraldry: h, custom: true })
              setEditing(null)
            }}
          />
        )}


        <footer className="setup-footer muted">
          {fleets
            ? 'Fleets are fought with the MK4 rules ashore and the Dystopian Wars rules at sea. The full rules are in docs/rules/FLEETS-AND-FOUNDRIES.md.'
            : oblivion
            ? 'Each scenario of the tree sets its own army size, from 20 points in the prologue to 100 an Agenda in the finale. Battles are played with the MK4 rules.'
            : 'Armies start at 30 points (Recon) and can grow to 100 (Grand Melee). Battles are played with the MK4 rules on the battlefield the hex provides.'}
        </footer>
      </div>
      </div>
    </div>
  )
}

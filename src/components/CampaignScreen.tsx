import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch } from 'react'
import type { Action } from '../campaign/engine'
import { allied, fleetPlace, raiseSites, returningPoints } from '../campaign/engine'
import { blockadedBy, cellAt, fleetsOf, isLanding, isSea, stepsFrom, WORKS, type Work } from '../campaign/fleets'
import FleetsPanel from './FleetsPanel'
import type { Campaign, Hex, Player } from '../campaign/types'
import { calendarOf, weatherMap } from '../campaign/weather'
import { battlefieldText, PACKS, SETTLEMENTS, WEATHER_NAMES } from '../campaign/data'
import { placeKind } from '../campaign/gazette'
import { hexDistance, isMineSite, legendaryOf } from '../campaign/map'
import { builtSiteOf } from '../campaign/sites'
import { AGENDAS, challengers, claimTargets, missionAt, objectiveOf, SCENARIO, siteOf } from '../campaign/oblivion'
import OblivionBar from './OblivionBar'
import OpenWarBar from './OpenWarBar'
import { hasSeenHelp, markHelpSeen } from '../campaign/storage'
import { TILES } from '../world/catalog'
import type { WorldRenderer } from '../world/renderer'
import HexWorld from './HexWorld'
import BattleOrders from './BattleOrders'
import Gazette, { gazetteEntries } from './Gazette'
import HowToPlay from './HowToPlay'
import Menu from './Menu'
import { HeraldryEditor, Shield } from './Heraldry'
import { Furnace, Switch, Ticker, RailModel } from './Rail'
import type { FurnaceMood } from './Rail'
import { loadTablePrefs, saveTablePrefs } from '../ui/prefs'
import { audio, THUNDER } from '../audio'
import type { AmbienceWeather } from '../audio'
import SoundDesk from './SoundDesk'
import DispatchCards from './Dispatch'
import PrintGazette, { gazetteText } from './PrintGazette'
import type { LogEntry } from '../campaign/types'

interface Props {
  campaign: Campaign
  dispatch: Dispatch<Action>
  /** War Room display: the same map with the controls put away; it follows the table and takes no orders. */
  display?: boolean
}

const NONE: ReadonlySet<string> = new Set()

export default function CampaignScreen({ campaign, dispatch, display }: Props) {
  const [selectedHexId, setSelectedHexId] = useState<string | null>(null)
  const [showHelp, setShowHelp] = useState(() => !display && !hasSeenHelp())
  const [editing, setEditing] = useState<Player | null>(null)
  const [gazetteOpen, setGazetteOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [holdArmed, setHoldArmed] = useState(false)
  // Fleets and Foundries: the fleet picked to move or muster, and the fleets panel
  const [fleetId, setFleetId] = useState<string | null>(null)
  const [fleetsOpen, setFleetsOpen] = useState(true)
  const [prefs, setPrefs] = useState(loadTablePrefs)
  const worldRef = useRef<WorldRenderer | null>(null)

  // The chronicle: look back through the campaign's timeline and watch the world change hands. Read-only.
  const [replay, setReplay] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const frames = campaign.timeline
  useEffect(() => {
    if (!playing || replay === null) return
    if (replay >= frames.length - 1) {
      setPlaying(false)
      return
    }
    const t = window.setTimeout(() => setReplay(replay + 1), 1100)
    return () => window.clearTimeout(t)
  }, [playing, replay, frames.length])
  const shown = useMemo(() => {
    const f = replay === null ? null : frames[replay]
    if (!f) return campaign
    return {
      ...campaign,
      round: f.round,
      winter: f.winter,
      armies: [],
      pendingBattle: null,
      log: campaign.log.filter((e) => e.round <= f.round),
      hexes: campaign.hexes.map((h, i) => ({ ...h, owner: f.owners[i] >= 0 ? (campaign.players[f.owners[i]]?.id ?? null) : null })),
    }
  }, [campaign, frames, replay])
  // back after a break: the gazette comes out, so the table opens on the story so far
  useEffect(() => {
    const KEY = 'hexmachine-last-played'
    const last = Number(localStorage.getItem(KEY) ?? 0)
    if (last && Date.now() - last > 8 * 3600 * 1000 && campaign.log.some((e) => e.story)) setGazetteOpen(true)
    localStorage.setItem(KEY, String(Date.now()))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // the battle at the table: is its sheet out, and the weather dice rolled so far
  // a Fleets and Foundries landing is two battles on one hex: each stage gets its own sheet (F7)
  const battleKey = campaign.pendingBattle ? `${campaign.pendingBattle.hexId}|${campaign.pendingBattle.turnIndex}|${campaign.pendingBattle.stage ?? ''}` : ''
  const [ordersOpen, setOrdersOpen] = useState(true)
  const [rolls, setRolls] = useState<number[]>([])
  const [picture, setPicture] = useState<string | null>(null)
  useEffect(() => {
    setOrdersOpen(true)
    setRolls([])
    setPicture(null)
    if (!battleKey) return
    // once the piece has marched in, take the picture of the field for the orders
    const hexId = battleKey.split('|')[0]
    const t = window.setTimeout(() => setPicture(worldRef.current?.snapshot(hexId) ?? null), 1300)
    return () => window.clearTimeout(t)
  }, [battleKey])

  // The round dispatch: when the month or the season turns, what came over the wire is read out card by card.
  const [cards, setCards] = useState<LogEntry[] | null>(null)
  const turnKey = `${campaign.id}|${campaign.round}|${campaign.winter ?? ''}`
  const seen = useRef({ key: turnKey, id: campaign.log[0]?.id ?? 0 })
  useEffect(() => {
    const latest = campaign.log[0]?.id ?? 0
    if (seen.current.key !== turnKey) {
      // the log is kept newest first; the cards are read oldest first
      const fresh = campaign.log.filter((e) => e.id > seen.current.id && e.story && (e.kind === 'system' || e.kind === 'event')).reverse()
      // the season's own card first, then the events
      fresh.sort((a, b) => Number(!!a.hexId || !!a.players?.length) - Number(!!b.hexId || !!b.players?.length))
      if (fresh.length && seen.current.key.split('|')[0] === campaign.id) setCards(fresh)
    }
    seen.current = { key: turnKey, id: latest }
  }, [campaign]) // eslint-disable-line react-hooks/exhaustive-deps

  // Print the gazette: a picture of the map is taken, then the browser's print sheet opens.
  const [printPicture, setPrintPicture] = useState<string | null>(null)
  function printGazette() {
    setPrintPicture(worldRef.current?.snapshot() ?? null)
    setMenuOpen(false)
    window.setTimeout(() => window.print(), 250)
  }

  useEffect(() => saveTablePrefs(prefs), [prefs])

  // ---- sound: the season and the weather over the world, music for the map or the battle, and the
  // table's own noises. Presentation only; every level is on the sound desk in the menu.
  const stepKey = `${campaign.id}|${campaign.round}|${campaign.winter ?? ''}`
  useEffect(() => {
    const cal = calendarOf(campaign)
    const season = campaign.winter === 'autumn' ? 'autumn' : campaign.winter ? 'winter' : cal.season === 'spring' ? 'spring' : 'summer'
    // the weather the table sounds like: the worst kind lying over at least an eighth of the land
    const counts: Record<string, number> = {}
    for (const w of weatherMap(campaign).values()) counts[w.kind] = (counts[w.kind] ?? 0) + 1
    const land = campaign.hexes.length + campaign.sea.length || 1
    const order: AmbienceWeather[] = ['blizzard', 'storm', 'snow', 'rain']
    const weather = order.find((k) => (counts[k] ?? 0) / land >= 0.125) ?? 'clear'
    const works = campaign.hexes.filter((h) => h.owner && !h.razed && (h.settlement === 'city' || h.settlement === 'capital')).length
    audio.setAmbience({ season, weather, industry: Math.min(1, works / 8) })
  }, [stepKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    audio.setMusic(battleKey ? 'battle' : 'map')
    if (battleKey) audio.play('battleHorn')
    return () => {
      if (battleKey) audio.play('victoryBell', { delayMs: 150 })
    }
  }, [battleKey])
  useEffect(() => () => audio.setMusic('none'), [])
  // a turn begins: one soft bell (the scene itself answers in renderer.ts, beats)
  const turnBell = useRef(`${campaign.activePlayerIndex}|${campaign.round}`)
  useEffect(() => {
    const k = `${campaign.activePlayerIndex}|${campaign.round}`
    if (k === turnBell.current) return
    turnBell.current = k
    if (!campaign.pendingBattle) audio.play('victoryBell', { volume: 0.22, rate: 1.5, delayMs: 200 })
  }, [campaign.activePlayerIndex, campaign.round, campaign.pendingBattle])
  const latestStory = campaign.log[0]?.id ?? 0
  const printed = useRef(latestStory)
  useEffect(() => {
    if (latestStory === printed.current) return
    printed.current = latestStory
    audio.play('tickerTick')
    audio.play('tickerCarriage', { delayMs: 420, volume: 0.7 })
    // the War Room display goes to wherever the news is
    const e = campaign.log[0]
    if (display && e?.hexId && e.story) worldRef.current?.flyToHex(e.hexId)
  }, [latestStory])
  useEffect(() => {
    audio.play(gazetteOpen ? 'paperPull' : 'paperRustle', { volume: 0.8 })
  }, [gazetteOpen])
  useEffect(() => {
    if (menuOpen) audio.play('uiTick')
  }, [menuOpen])
  useEffect(() => setHoldArmed(false), [campaign.turnIndex, selectedHexId, campaign.pendingBattle])

  const calendar = calendarOf(campaign)
  // a campaign nobody has moved in yet is new: its map is laid tile by tile, once
  const [isNew] = useState(() => {
    const fresh = campaign.round === 1 && !campaign.log.some((e) => e.kind === 'move' || e.kind === 'battle')
    const key = `hexmachine-laid-${campaign.id}`
    if (!fresh || sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, '1')
    return true
  })
  const activePlayer = campaign.players[campaign.activePlayerIndex]
  const choosingCapitals = campaign.phase === 'capitals'
  // a Fleets and Foundries realm has up to four fleets: the picked one, or the next still to move
  const fleetsMode = campaign.economy === 'fleets'
  const myFleets = fleetsMode ? fleetsOf(campaign, activePlayer.id) : []
  const pickedFleet = myFleets.find((f) => f.id === fleetId)
  const activeArmy = fleetsMode
    ? pickedFleet && !pickedFleet.movedThisTurn
      ? pickedFleet
      : (myFleets.find((f) => !f.movedThisTurn) ?? pickedFleet ?? myFleets[0])
    : campaign.armies.find((a) => a.playerId === activePlayer.id)
  const armyHex = activeArmy ? campaign.hexes.find((h) => h.id === activeArmy.hexId) : undefined
  const canMove = !!activeArmy && !activeArmy.movedThisTurn && !campaign.pendingBattle && !campaign.pendingClaim && !campaign.winter
  // PROPOSALS.md P5: a destroyed army may be raised again on its player's turn
  const raising =
    !fleetsMode && campaign.phase === 'play' && !activeArmy && !!activePlayer.fallen && !campaign.pendingBattle && !campaign.pendingClaim && !campaign.winter

  const reachable = useMemo(() => {
    const set = new Set<string>()
    // a declared claim: its tile stays lit while it waits for an answer
    if (campaign.pendingClaim) return new Set([campaign.pendingClaim.hexId])
    // an Oblivion campaign: nobody marches; the lit tiles are the ones this player may declare a claim on
    if (canMove && campaign.oblivion) return new Set(claimTargets(campaign, activePlayer.id))
    // P5: the lit tiles are the settlements the army may be raised in
    if (raising) return new Set(raiseSites(campaign, activePlayer.id))
    // a fleet steps onto land or sea; its own realm's and allies' fleets bar the way (one fleet to a hex)
    if (canMove && fleetsMode && activeArmy) {
      const barred = new Set(campaign.armies.filter((a) => a.playerId === activePlayer.id || allied(campaign, a.playerId, activePlayer.id)).map((a) => a.hexId))
      return new Set(stepsFrom(campaign, activeArmy.hexId).filter((id) => !barred.has(id)))
    }
    if (canMove && armyHex) {
      // allies never face each other (Oblivion p88; P5, p43), so an ally's army bars the way
      const allies = new Set(campaign.armies.filter((a) => a.playerId !== activePlayer.id && allied(campaign, a.playerId, activePlayer.id)).map((a) => a.hexId))
      for (const hex of campaign.hexes) if (hexDistance(armyHex, hex) === 1 && !allies.has(hex.id)) set.add(hex.id)
    }
    return set
  }, [campaign, canMove, raising, armyHex, activePlayer.id, fleetsMode, activeArmy])
  const capitalSites = useMemo(() => new Set(campaign.hexes.filter((h) => h.capitalSite).map((h) => h.id)), [campaign])
  const stories = useMemo(() => gazetteEntries(campaign), [campaign])

  const selectedHex = selectedHexId ? (campaign.hexes.find((h) => h.id === selectedHexId) ?? null) : null
  const canMarch = selectedHexId !== null && !campaign.pendingClaim && reachable.has(selectedHexId)
  const selectedSea = fleetsMode && selectedHexId && !selectedHex ? cellAt(campaign, selectedHexId) : undefined
  const canFound = choosingCapitals && !!selectedHex?.capitalSite

  const phase = choosingCapitals ? 'capital' : campaign.winter ? 'winter' : campaign.pendingBattle ? 'battle' : campaign.pendingClaim ? 'contest' : raising ? 'raise' : activeArmy && !activeArmy.movedThisTurn ? 'march' : 'end'

  function march(hexId: string) {
    audio.play('tileClack')
    dispatch(raising ? { type: 'RAISE_ARMY', hexId } : { type: 'MOVE', hexId, armyId: fleetsMode ? activeArmy?.id : undefined })
  }
  function found(hexId: string) {
    audio.play('ironThud')
    dispatch({ type: 'CHOOSE_CAPITAL', hexId })
    setSelectedHexId(null)
  }
  function endTurn() {
    setSelectedHexId(null)
    setFleetId(null)
    dispatch({ type: 'END_TURN' })
  }
  function show(hexId: string) {
    setSelectedHexId(hexId)
    worldRef.current?.flyToHex(hexId)
  }

  // the furnace: whatever the turn is waiting on
  let lines: string[]
  let caption: string
  let mood: FurnaceMood = 'fire'
  let press: () => void
  let hint: string
  if (phase === 'capital') {
    lines = canFound ? ['Found', 'capital'] : ['Choose a', 'capital']
    caption = `${activePlayer.name} to choose`
    mood = canFound ? 'fire' : 'dark'
    press = () => selectedHex && canFound && found(selectedHex.id)
    hint = 'Pick one of the gold-ringed capital tiles on the map.'
  } else if (phase === 'winter') {
    lines = campaign.winter === 'autumn' ? ['Into the', 'winter'] : ['Open the', 'spring']
    caption = campaign.winter === 'autumn' ? 'Autumn equinox' : 'Winter quarters'
    mood = 'cold'
    press = () => dispatch({ type: 'ADVANCE_WINTER' })
    hint = 'No campaign turns in the Winter. Razed settlements may recover, and the year\'s events lapse.'
    if (fleetsMode && campaign.winter === 'winter') hint = 'The construction phase (p46): pick a tile and build in the Build panel, then open the spring.'
  } else if (phase === 'battle') {
    lines = ['Fight the', 'battle']
    caption = 'Battle at the table'
    press = () => setOrdersOpen(true)
    hint = 'Fight the battle with the MK4 rules, then record who held the field.'
    if (fleetsMode && (campaign.pendingBattle?.stage === 'naval' || campaign.pendingBattle?.stage === 'sea')) hint = 'Fight the battle with the Dystopian Wars rules, then record who held the water.'
    if (campaign.pendingBattle?.underdog?.choosing) hint = 'The weaker fleet chooses first: stand, or get away.'
  } else if (phase === 'contest') {
    const claim = campaign.pendingClaim!
    const who = (id: string) => campaign.players.find((p) => p.id === id)!.name
    lines = ['Claim', 'declared']
    caption = `${claim.challengers.map(who).join(' or ')} to answer`
    mood = 'dark'
    press = () => show(claim.hexId)
    hint = `${who(claim.claimantId)} has declared a claim. ${claim.challengers.map(who).join(' or ')}: contest it, or let it go.`
  } else if (phase === 'raise') {
    const fallen = activePlayer.fallen!
    const by = fallen.by ? campaign.players.find((p) => p.id === fallen.by) : undefined
    const points = returningPoints(fallen.points)
    if (canMarch && selectedHex) {
      lines = ['Raise', 'the army']
      press = () => march(selectedHex.id)
    } else if (holdArmed) {
      lines = ['Hold?', 'Press again']
      press = endTurn
    } else {
      lines = ['Raise', 'or hold']
      press = () => setHoldArmed(true)
    }
    caption = ''
    hint = reachable.size
      ? `Your army was destroyed. Pick a lit settlement to raise a new one of ${points} points${by ? `, allied with ${by.name} until the Winter` : ''}, or press the furnace twice to stay out this turn.`
      : `Your army was destroyed, and there is no free settlement to raise a new one in this turn. Press the furnace twice to hold.`
  } else if (phase === 'march') {
    if (canMarch && selectedHexId) {
      lines = [campaign.oblivion ? 'Claim' : fleetsMode && isSea(campaign, selectedHexId) ? 'Sail' : 'March']
      press = () => march(selectedHexId)
    } else if (holdArmed) {
      lines = ['Hold?', 'Press again']
      press = endTurn
    } else {
      lines = [campaign.oblivion ? 'Claim' : 'March', 'or hold']
      press = () => setHoldArmed(true)
    }
    // whose move it is is said once, in the readout beside the furnace
    caption = ''
    hint = fleetsMode
      ? 'Pick a fleet, then a lit hex beside it, on land or sea. Each fleet moves once; press the furnace twice to end the turn.'
      : 'Pick a lit hex beside your army to march, or press the furnace twice to hold.'
    if (campaign.oblivion) {
      const next = objectiveOf(campaign, activePlayer.id)
      hint = !next
        ? 'Your scenario for this tier is played. Declare a claim on a lit tile beside your land, or press the furnace twice to hold.'
        : next.hexId
          ? 'Declare your claim on the tile under the light, or press the furnace twice to hold.'
          : 'Declare a claim on a lit tile beside your land: your scenario is fought if the other Agenda stops you there.'
    }
  } else {
    lines = ['End', 'turn']
    caption = ''
    press = endTurn
    hint = campaign.oblivion
      ? 'The claim is settled. End the turn.'
      : activeArmy
        ? fleetsMode
          ? 'Every fleet has moved or mustered. End the turn.'
          : 'The march is done. End the turn.'
        : 'Your army has been destroyed and has not been raised again. End the turn.'
  }

  // the open war's month stands at the top against the campaign's length (OpenWarBar): here, the season
  const seasonText = calendar.season === 'spring' ? 'Spring' : 'Summer'
  const dateText = calendar.month
    ? campaign.oblivion
      ? `Month ${calendar.month} · ${seasonText}`
      : seasonText
    : campaign.winter === 'autumn'
      ? 'Autumn Equinox'
      : 'Winter'

  const pb = campaign.pendingBattle
  // a sheet on the rim (battle orders, a dispatch): the map slides aside so the place stays in view
  const sheetOut = (!!pb && ordersOpen) || (!!cards && !pb && replay === null)
  useEffect(() => {
    const dock = () => worldRef.current?.setDock(sheetOut && window.innerWidth > 900 ? Math.min(500, window.innerWidth * 0.4) : 0)
    dock()
    window.addEventListener('resize', dock)
    return () => window.removeEventListener('resize', dock)
  }, [sheetOut])
  const battleNotice =
    pb && !ordersOpen ? (
      <>
        <b>Battle in progress</b>
        <span>
          {pb.name} · {WEATHER_NAMES[pb.weather?.kind ?? 'clear']}
        </span>
        {rolls.length > 0 && (
          <span>
            <i>···</i>weather dice: {rolls.join(', ')}
          </span>
        )}
      </>
    ) : undefined

  return (
    <div className={`table${display ? ' display' : ''}`}>
      <HexWorld
        campaign={shown}
        selectedHexId={replay === null ? selectedHexId : null}
        reachable={replay === null && !display ? reachable : NONE}
        highlight={choosingCapitals && replay === null ? capitalSites : undefined}
        onSelectHex={(id) => {
          if (replay !== null) return
          setSelectedHexId(id)
          // picking one of your own fleets makes it the one to move
          const own = fleetsMode ? campaign.armies.find((a) => a.hexId === id && a.playerId === activePlayer.id) : undefined
          if (own?.id) setFleetId(own.id)
        }}
        onActivateHex={(id) => {
          if (replay !== null) return
          if (reachable.has(id)) march(id)
          else if (choosingCapitals && capitalSites.has(id)) found(id)
        }}
        options={{ clouds: prefs.clouds, labels: prefs.labels }}
        lay={isNew}
        orbit={display}
        onWorld={(w) => {
          worldRef.current = w
          if (w) w.onTileLaid = () => audio.play('tileClack', { volume: 0.5, rate: 0.9 + Math.random() * 0.3 })
          if (w)
            w.onLightning = () =>
              audio.play(THUNDER[Math.floor(Math.random() * THUNDER.length)], { delayMs: 250 + Math.random() * 1400, volume: 0.55 + Math.random() * 0.3 })
        }}
      />
      <div className="table-lip" />
      {replay === null && <OblivionBar campaign={campaign} onShow={show} />}
      {replay === null && <OpenWarBar campaign={campaign} onShow={show} />}
      {replay !== null && frames[replay] && (
        <div className="chronicle iron">
          <span className="plate brassm engrave">{frames[replay].date}</span>
          <button type="button" className="btn" onClick={() => setPlaying((p) => !p)}>
            {playing ? 'Pause' : 'Play'}
          </button>
          <input
            type="range"
            min={0}
            max={frames.length - 1}
            step={1}
            value={replay}
            aria-label="Chronicle"
            onChange={(e) => {
              setPlaying(false)
              setReplay(Number(e.target.value))
            }}
          />
          <button type="button" className="btn btn-fire" onClick={() => (setPlaying(false), setReplay(null))}>
            Back to now
          </button>
        </div>
      )}

      {fleetsMode && fleetsOpen && !display && replay === null && !pb && (campaign.phase === 'play' || campaign.winter) && (
        <FleetsPanel
          campaign={campaign}
          dispatch={dispatch}
          fleetId={activeArmy?.id ?? null}
          onSelectFleet={(id) => {
            setFleetId(id)
            const f = campaign.armies.find((a) => a.id === id)
            if (f) show(f.hexId)
          }}
          selectedHexId={selectedHexId}
          onClose={() => setFleetsOpen(false)}
        />
      )}
      {gazetteOpen && <Gazette campaign={campaign} onClose={() => setGazetteOpen(false)} onShow={show} />}
      {setupOpen && selectedHex && (
        <div className="slip paper">
          <button type="button" className="paper-close" onClick={() => setSetupOpen(false)} aria-label="Close">
            ✕
          </button>
          <h3>Table setup</h3>
          <p>
            {PACKS[selectedHex.pack].description} {battlefieldText(selectedHex, undefined, !!campaign.oblivion)}
          </p>
          <p className="fx">Hexton tile: {TILES[selectedHex.showTile]?.name ?? selectedHex.showTile}</p>
        </div>
      )}

      <RailModel world={worldRef} />
      <div className="rail">
        <div className="rail-top">
          <Ticker entries={stories} open={gazetteOpen} onToggle={() => setGazetteOpen((o) => !o)} notice={battleNotice} />
          {frames.length > 1 && (
            <button
              type="button"
              className="plate brassm engrave rail-menu"
              title="Watch the world change hands"
              onClick={() => {
                audio.play('leverClunk')
                if (replay === null) {
                  setReplay(0)
                  setPlaying(true)
                  worldRef.current?.showWholeMap()
                } else {
                  setPlaying(false)
                  setReplay(null)
                }
              }}
            >
              Chronicle
            </button>
          )}
          {fleetsMode && !display && (
            <button type="button" className="plate brassm engrave rail-menu" onClick={() => setFleetsOpen((o) => !o)}>
              {campaign.winter === 'winter' ? 'Build' : 'Fleets'}
            </button>
          )}
          <button type="button" className="plate brassm engrave rail-menu" onClick={() => setMenuOpen(true)}>
            Menu
          </button>
        </div>
        <div className="rail-row">
          <div className="dateblock">
            <span
              className="date-plate brassm engrave"
              title={campaign.oblivion ? `${calendar.label} · round ${campaign.round}` : `${calendar.label} · round ${Math.min(campaign.round, campaign.rounds)} of ${campaign.rounds}`}
            >
              {dateText}
              <small>Year {calendar.year}</small>
            </span>
            {/* the tier or the month, and the realms, are told once, at the top (OblivionBar, OpenWarBar) */}
          </div>
          <Readout
            campaign={campaign}
            hex={selectedHex}
            sea={selectedSea ? selectedSea.id : null}
            fleetFrom={fleetsMode ? activeArmy?.hexId : undefined}
            active={activePlayer}
            hint={hint}
            canMarch={canMarch}
            canFound={canFound}
            onMarch={() => selectedHexId && march(selectedHexId)}
            onFound={() => selectedHex && found(selectedHex.id)}
            onSetup={() => setSetupOpen((o) => !o)}
            onContest={(playerId) => (audio.play('ironThud'), dispatch({ type: 'CONTEST', playerId }))}
            onAllow={() => (audio.play('tileClack'), dispatch({ type: 'ALLOW_CLAIM' }))}
          />
          <div className="switches">
            <Switch label="Names" on={prefs.labels} onChange={(labels) => (audio.play('toggleClick'), setPrefs({ ...prefs, labels }))} />
            <Switch label="Clouds" on={prefs.clouds} onChange={(clouds) => (audio.play('toggleClick'), setPrefs({ ...prefs, clouds }))} />
          </div>
          <Furnace
            lines={lines}
            caption={caption}
            mood={mood}
            onPress={() => {
              if (replay !== null) {
                setPlaying(false)
                setReplay(null)
                return
              }
              audio.play(mood === 'dark' ? 'uiTick' : 'leverClunk')
              if (mood !== 'dark') audio.play('furnaceWhoosh', { delayMs: 90, volume: 0.6 })
              press()
            }}
          />
        </div>
      </div>

      {pb && (
        <BattleOrders
          key={battleKey}
          campaign={campaign}
          dispatch={dispatch}
          rolls={rolls}
          onRoll={() => setRolls((r) => [...r, 1 + Math.floor(Math.random() * 6)])}
          onMinimise={() => setOrdersOpen(false)}
          picture={picture}
          hidden={!ordersOpen}
        />
      )}
      {cards && !pb && replay === null && (
        <DispatchCards campaign={campaign} entries={cards} onShow={show} onDone={() => (setCards(null), worldRef.current?.showWholeMap())} auto={display} />
      )}
      <PrintGazette campaign={campaign} picture={printPicture} />
      {menuOpen && (
        <Menu
          campaign={campaign}
          onClose={() => setMenuOpen(false)}
          onEditHeraldry={setEditing}
          onShowRealm={(p) => {
            setMenuOpen(false)
            if (p.capitalHexId) show(p.capitalHexId)
          }}
          onHelp={() => {
            setMenuOpen(false)
            setShowHelp(true)
          }}
          onNewCampaign={() => dispatch({ type: 'RESET' })}
          sound={<SoundDesk />}
          extras={
            <>
              <button type="button" className="btn" onClick={printGazette}>
                Print the gazette
              </button>
              <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(gazetteText(campaign))}>
                Copy it as text
              </button>
              <button type="button" className="btn" title="The same map for a TV at the gaming table" onClick={() => window.open(`${location.pathname}?display=1`, 'hexmachine-war-room')}>
                War Room display
              </button>
            </>
          }
        />
      )}
      {showHelp && (
        <HowToPlay
          onClose={() => {
            setShowHelp(false)
            markHelpSeen()
          }}
        />
      )}
      {editing && (
        <HeraldryEditor
          title={editing.name}
          heraldry={editing.heraldry}
          onClose={() => setEditing(null)}
          onSave={(h) => {
            dispatch({ type: 'SET_HERALDRY', playerId: editing.id, heraldry: h })
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

interface ReadoutProps {
  campaign: Campaign
  hex: Hex | null
  /** Fleets and Foundries: a sea hex picked on the map, and where the fleet to move stands. */
  sea?: string | null
  fleetFrom?: string
  active: Player
  hint: string
  canMarch: boolean
  canFound: boolean
  onMarch: () => void
  onFound: () => void
  onSetup: () => void
  onContest: (playerId: string) => void
  onAllow: () => void
}

/** The readout set into the rail: the selected hex and what marching there does; else whose move it is. */
function Readout({ campaign, hex, sea, fleetFrom, active, hint, canMarch, canFound, onMarch, onFound, onSetup, onContest, onAllow }: ReadoutProps) {
  const claim = campaign.pendingClaim
  if (claim) {
    // a claim waits on the players whose land touches the tile: each may contest it, or it is let go
    const claimant = campaign.players.find((p) => p.id === claim.claimantId)!
    return (
      <div className="readout well">
        <Shield heraldry={claimant.heraldry} size={34} />
        <div className="readout-text">
          <h2>{claimant.name}'s claim</h2>
          <p title={hint}>Contest it, or let it go.</p>
        </div>
        {claim.challengers.map((id) => {
          const foe = campaign.players.find((p) => p.id === id)!
          const mission = missionAt(campaign, claim.hexId, claim.claimantId, id)
          return (
            <button type="button" key={id} className="order brassm" style={{ maxWidth: '34%' }} onClick={() => onContest(id)}>
              <span>
                {foe.name} contests{mission ? ` — ${SCENARIO[mission.scenario].name}` : ''}
              </span>
            </button>
          )
        })}
        <button type="button" className="order brassm" onClick={onAllow}>
          <span>Let it go</span>
        </button>
      </div>
    )
  }
  if (!hex && sea) {
    // Fleets and Foundries: a sea hex is never held (ruling 5); a fleet in it may cut a channel or blockade (F6)
    const fleet = campaign.armies.find((a) => a.hexId === sea)
    const who = fleet ? campaign.players.find((p) => p.id === fleet.playerId) : null
    const ports = campaign.hexes.filter((h) => fleet && blockadedBy(campaign, h)?.id === fleet.id)
    const order = !canMarch ? '' : fleet && who ? `Sail — battle at sea with ${who.name}` : 'Sail here'
    return (
      <div className="readout well">
        <div className="readout-text">
          <h2>The sea</h2>
          <p>
            {fleetPlace(campaign, sea).replace(/^the/, 'The')} · never held
            {fleet && who && (
              <>
                {' '}
                · <b>{who.name}'s fleet</b>, {fleet.points} and {fleet.dw} points
              </>
            )}
          </p>
          {ports.length > 0 && <p className="warn">Blockades {ports.map((h) => fleetPlace(campaign, h.id)).join(', ')}.</p>}
        </div>
        {canMarch && (
          <button type="button" className="order brassm" onClick={onMarch}>
            <span>{order}</span>
          </button>
        )}
      </div>
    )
  }
  if (!hex) {
    return (
      <div className="readout well idle">
        {/* the shields stand at the top: here only whose move it is */}
        {campaign.winter && <span className="readout-frost">❄</span>}
        <div>
          <h2>
            {campaign.winter ? (campaign.winter === 'autumn' ? 'The Autumn Equinox' : 'The Winter') : campaign.phase === 'capitals' ? `${active.name} to choose` : `${active.name} to move`}
          </h2>
          <p>{hint}</p>
        </div>
      </div>
    )
  }
  const settled = hex.settlement !== 'none' && hex.settlement !== 'barren'
  const owner = hex.owner ? campaign.players.find((p) => p.id === hex.owner) : null
  // in an Oblivion campaign nobody marches, so no army stands on the map
  const army = campaign.oblivion ? undefined : campaign.armies.find((a) => a.hexId === hex.id)
  const armyOwner = army ? campaign.players.find((p) => p.id === army.playerId) : null
  const w = weatherMap(campaign).get(hex.id)
  const weather = w && w.kind !== 'clear' ? `${WEATHER_NAMES[w.kind]}${w.intensity > 0.5 ? ', heavy' : ''}` : null
  const built = builtSiteOf(hex)
  const site = legendaryOf(hex) ?? built?.name ?? null
  const title = site ?? (settled ? SETTLEMENTS[hex.settlement].label : PACKS[hex.pack].label)
  const revenue = settled && !hex.razed ? SETTLEMENTS[hex.settlement].revenue : 0

  const scenario = siteOf(campaign, hex.id)
  const mission = army && armyOwner && armyOwner.id !== active.id ? missionAt(campaign, hex.id, active.id, armyOwner.id) : null
  let order = ''
  // P5: the active player has no army and is raising a new one here
  const raising = !campaign.oblivion && !!active.fallen && !campaign.armies.some((a) => a.playerId === active.id)
  if (canMarch && raising) {
    order = `Raise — a new army of ${returningPoints(active.fallen!.points)} points here`
  } else if (canMarch && campaign.oblivion) {
    const against = challengers(campaign, hex.id, active.id)
    const names = against.players.map((id) => campaign.players.find((p) => p.id === id)!.name)
    const fought = against.players.length ? missionAt(campaign, hex.id, active.id, against.players[0]) : null
    if (against.forced) order = `Claim — ${fought ? `fight ${SCENARIO[fought.scenario].name} against` : 'battle with'} ${names[0]}`
    else if (names.length) order = `Claim — ${names.join(' or ')} may contest`
    else order = `Claim — take the ${placeKind(hex)}`
  } else if (canMarch && campaign.economy === 'fleets') {
    const landing = !!fleetFrom && isLanding(campaign, fleetFrom, hex.id)
    const verb = landing ? 'Land' : 'March'
    if (army && armyOwner && armyOwner.id !== active.id) order = landing ? `Land — the water first, then battle with ${armyOwner.name}` : `March — battle with ${armyOwner.name}`
    else if (owner && owner.id !== active.id && allied(campaign, active.id, owner.id)) order = `${verb} — through ${owner.name}'s land`
    else if (hex.owner !== active.id) order = `${verb} — take the ${placeKind(hex)}`
    else order = `${verb} — here`
  } else if (canMarch) {
    if (mission && armyOwner) order = `March — fight ${SCENARIO[mission.scenario].name} against ${armyOwner.name}`
    else if (army && armyOwner && armyOwner.id !== active.id) order = `March — battle with ${armyOwner.name}${weather ? ` (${weather.toLowerCase()})` : ''}`
    else if (owner && owner.id !== active.id && allied(campaign, active.id, owner.id)) order = `March — through ${owner.name}'s land`
    else if (hex.owner !== active.id) order = `March — take the ${placeKind(hex)}`
    else order = 'March — regroup here'
  }

  return (
    <div className="readout well">
      <div className="readout-text">
        <h2>
          {hex.razed ? 'Ruins' : title}
          {(settled || site) && <small>{PACKS[hex.pack].label}</small>}
        </h2>
        <p>
          {owner ? (
            <>
              Held by <b>{owner.name}</b>
            </>
          ) : hex.capitalSite ? (
            <b>Capital tile</b>
          ) : hex.settlement === 'city' && !hex.razed ? (
            <b>Independent</b>
          ) : (
            'Unclaimed'
          )}
          {revenue > 0 && (
            <>
              {' '}
              · <b>{revenue}</b> crown{revenue > 1 ? 's' : ''}
            </>
          )}
          {weather && <> · {weather}</>}
          {army && armyOwner && (
            <>
              {' '}
              · <b>{armyOwner.name}'s {army.dw !== undefined ? 'fleet' : 'army'}</b>, {army.dw !== undefined ? `${army.points} and ${army.dw}` : army.points} points
            </>
          )}
        </p>
        {scenario && (
          <p className="readout-site">
            Oblivion: <b>{scenario.name}</b> ({scenario.page}) is fought here
            {scenario.agenda ? ` · ${AGENDAS[scenario.agenda].label} tier ${scenario.tier}` : scenario.tier === 1 ? ' · tier 1, the prologue' : ' · the finale'} · {scenario.points} points
          </p>
        )}
        {campaign.economy === 'fleets' && (isMineSite(hex) || (hex.works && Object.keys(hex.works).length > 0) || blockadedBy(campaign, hex)) && (
          <p className="readout-site">
            {isMineSite(hex) && !hex.works?.mine ? 'A mine site: a mine can be built here in the Winter. ' : ''}
            {hex.works && Object.keys(hex.works).length > 0 ? `Built: ${(Object.keys(hex.works) as Work[]).map((w) => WORKS[w].label).join(', ')}. ` : ''}
            {blockadedBy(campaign, hex) ? 'Blockaded: pays nothing and buys nothing.' : ''}
          </p>
        )}
        {built && <p className="readout-site">{built.effect}</p>}
        {(hex.razed || hex.noRevenue) && (
          <p className="warn">{hex.razed ? 'Razed: pays nothing until it is rebuilt in a Winter.' : 'Pays nothing until the Winter.'}</p>
        )}
        <button type="button" className="readout-link" onClick={onSetup}>
          Table setup ▸
        </button>
      </div>
      {canFound && (
        <button type="button" className="order brassm" onClick={onFound}>
          <span>Found a capital here</span>
        </button>
      )}
      {canMarch && (
        <button type="button" className="order brassm" onClick={onMarch}>
          <span>{order}</span>
        </button>
      )}
    </div>
  )
}

